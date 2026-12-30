import * as THREE from 'three';
import { tillerTip } from '../domain/deck';
import type { Design } from '../domain/design';
import { deckY, halfBreadth, profileZ, sheerZ } from '../domain/hull';
import { clamp, lerp, rad } from '../domain/math';
import { houndsZ, spreaderLevels, spreaderReach } from '../domain/rig';
import type { SeaTrial } from '../domain/seatrial';
import type { Conditions } from '../domain/waves';
import type { Pt } from '../domain/types';

const COLOURS = { topsides: '#f4f6f5', antifoul: '#a8443a', boot: '#1d6a9c', deck: '#e6dfcd', teak: '#b08f61', structure: '#fbfcfb', glass: '#25363f', spar: '#c9d0d3', wire: '#5d6b73', sail: '#fbfaf4', metal: '#9aa5ab' };

type P3 = [number, number, number];

/** Quad mesh through a rectangular net of points. */
function net(rows: P3[][]): THREE.BufferGeometry {
  const w = rows[0].length;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
  const index: number[] = [];
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < w - 1; j++) {
      const a = i * w + j;
      index.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t) });

interface Cloth {
  mesh: THREE.Mesh;
  /** Turns with the sheet. */
  pivot: THREE.Object3D;
  axis: THREE.Vector3;
  kind: 'main' | 'head';
  /** Flat positions relative to the tack, chord and place along it, per vertex. */
  flat: Float32Array;
  chord: Float32Array;
  along: Float32Array;
}

/** The design as a 3D model. Local axes: X forward from the centre of gravity, Y up from the waterline, Z to starboard. */
export class Boat {
  readonly group = new THREE.Group();
  private readonly cloths: Cloth[] = [];
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private sheet = 0.3;
  private side = 1;
  private mainArea = 1;
  private headArea = 1;
  /** Everything above deck that comes down with the mast; turns about the deck. */
  private readonly spars = new THREE.Group();
  private readonly fall = new THREE.Group();
  private readonly rudders: THREE.Group[] = [];
  private readonly helm: THREE.Object3D[] = [];
  private readonly rigging: [THREE.Vector3, THREE.Vector3][] = [];
  private down = 0;

  constructor(d: Design, private readonly xcg: number) {
    this.group.rotation.order = 'YZX';
    const deckAt = Math.min(...d.rig.masts.map((m) => m.zDeck));
    this.fall.position.y = deckAt;
    this.spars.position.y = -deckAt;
    this.fall.add(this.spars);
    this.group.add(this.fall);
    this.hull(d);
    this.deck(d);
    this.appendages(d);
    this.rig(d);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
  }

  private paint(colour: string, roughness = 0.55, metalness = 0): THREE.MeshStandardMaterial {
    const key = `${colour}${roughness}`;
    let m = this.materials.get(key);
    if (!m) this.materials.set(key, (m = new THREE.MeshStandardMaterial({ color: colour, roughness, metalness, side: THREE.DoubleSide })));
    return m;
  }

  /** Design coordinates (aft, starboard, up) to local axes. */
  private at = (x: number, y: number, z: number): P3 => [this.xcg - x, z, y];
  private vec = (x: number, y: number, z: number) => new THREE.Vector3(...this.at(x, y, z));

  private add(g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.group): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m);
    to.add(mesh);
    return mesh;
  }

  private bar(a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, to: THREE.Object3D = this.group, taper = 1) {
    const mesh = this.add(new THREE.CylinderGeometry(r * taper, r, a.distanceTo(b), 10), m, to);
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  }

  private wires(pairs: [THREE.Vector3, THREE.Vector3][], to: THREE.Object3D = this.group) {
    const g = new THREE.BufferGeometry().setFromPoints(pairs.flat());
    to.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: COLOURS.wire })));
  }

  private hull({ form: f }: Design) {
    const L = f.loa;
    const xs = [...steps(0.0008 * L, 0.1 * L, 18), ...steps(0.1 * L, L, 50).slice(1)];
    /** Shell between two heights, clipped to the hull at every station. */
    const band = (lo: number, hi: number, n: number, colour: string) => {
      for (const k of [-1, 1]) {
        const rows = xs.map((x) => {
          const zk = profileZ(f, x);
          const zs = sheerZ(f, x);
          const a = clamp(lo, zk, zs);
          const b = clamp(hi, zk, zs);
          // Rows crowd towards the keel, where the section turns fastest.
          return steps(0, 1, n).map((t) => {
            const z = a + (b - a) * (lo < -1e3 ? t * t : t);
            return this.at(x, k * halfBreadth(f, x, z), z);
          });
        });
        this.add(net(rows), this.paint(colour, 0.35));
      }
    };
    band(-1e4, 0.05, 20, COLOURS.antifoul);
    band(0.05, 0.05 + 0.012 * L, 2, COLOURS.boot);
    band(0.05 + 0.012 * L, 1e4, 16, COLOURS.topsides);
    const zk = profileZ(f, L);
    const zs = sheerZ(f, L);
    this.add(net(steps(0, 1, 14).map((t) => {
      const z = zk + (zs - zk) * t * t;
      const y = halfBreadth(f, L, z);
      return [this.at(L, -y, z), this.at(L, y, z)];
    })), this.paint(COLOURS.topsides, 0.35));
  }

  private deck({ form: f, deck, app, rig }: Design) {
    const L = f.loa;
    const w = deck.well;
    const deckZ = (x: number, y: number) => {
      const b = Math.max(deckY(f, x), 1e-3);
      return sheerZ(f, x) + deck.camber * (b / (f.beam / 2)) * (1 - Math.min(1, (y / b) ** 2));
    };
    const patch = (x0: number, x1: number, from: (x: number) => number, to: (x: number) => number) =>
      this.add(net(steps(x0, x1, Math.max(2, Math.round((60 * (x1 - x0)) / L))).map((x) => steps(from(x), to(x), 10).map((y) => this.at(x, y, deckZ(x, y))))), this.paint(COLOURS.deck, 0.85));
    const edge = (x: number) => deckY(f, x);
    patch(0.001 * L, w.x0, (x) => -edge(x), edge);
    patch(w.x0, w.x1, () => w.halfWidth, (x) => Math.max(edge(x), w.halfWidth));
    patch(w.x0, w.x1, (x) => -Math.max(edge(x), w.halfWidth), () => -w.halfWidth);
    if (w.x1 < L - 0.05) patch(w.x1, L, (x) => -edge(x), edge);

    // Cockpit well: floor, sides, seats.
    const teak = this.paint(COLOURS.teak, 0.8);
    const white = this.paint(COLOURS.structure, 0.5);
    const floor = sheerZ(f, (w.x0 + w.x1) / 2) - w.depth;
    const h = w.halfWidth;
    this.add(net([w.x0, w.x1].map((x) => [this.at(x, -h, floor), this.at(x, h, floor)])), teak);
    for (const k of [-1, 1]) this.add(net(steps(w.x0, w.x1, 8).map((x) => [this.at(x, k * h, floor), this.at(x, k * h, deckZ(x, h) + 0.12)])), white);
    for (const x of w.openTransom ? [w.x0] : [w.x0, w.x1]) this.add(net(steps(-h, h, 6).map((y) => [this.at(x, y, floor), this.at(x, y, deckZ(x, y))])), white);
    const seatEnd = w.openTransom ? w.x1 - Math.min(1.9, (w.x1 - w.x0) * 0.45) : w.x1 - 0.1;
    const seatW = h * 0.46;
    for (const k of [-1, 1]) {
      const seat = this.add(new THREE.BoxGeometry(seatEnd - w.x0, w.depth * 0.75, seatW), teak);
      seat.position.set(...this.at((w.x0 + seatEnd) / 2, k * (h - seatW / 2), floor + w.depth * 0.375));
    }

    // Raised structures: lofted, with a sloping front.
    const block = (b: { x0: number; x1: number; halfWidth: number; height: number }, nose: number, bandLo: number, bandHi: number) => {
      const xs = [...steps(b.x0, b.x0 + nose, 8), ...steps(b.x0 + nose, b.x1, 10).slice(1)];
      const size = (x: number) => {
        const t = clamp((x - b.x0) / nose, 0, 1);
        return { w: Math.max(0.05, Math.min(b.halfWidth, edge(x) - 0.3) * Math.sqrt(1 - (1 - t) ** 2.4)), h: b.height * Math.min(1, 0.04 + 1.3 * t) };
      };
      const ring = (x: number): P3[] => {
        const s = size(x);
        const top = sheerZ(f, x) + s.h;
        const half: [number, number][] = [[s.w, deckZ(x, s.w) - 0.02], [s.w * 0.9, top], [s.w * 0.5, top + deck.camber * 0.7], [0, top + deck.camber]];
        return [...half.map(([y, z]) => this.at(x, -y, z)), ...half.slice(0, -1).reverse().map(([y, z]) => this.at(x, y, z))];
      };
      this.add(net(xs.map(ring)), white);
      const end = ring(b.x1);
      this.add(net([end, end.map((p): P3 => [p[0], deckZ(b.x1, 0) - deck.camber, p[2]])]), white);
      // One long window each side.
      for (const k of [-1, 1])
        this.add(net(steps(b.x0 + nose * 1.05, b.x1 - 0.35, 8).map((x) => {
          const s = size(x);
          const lo = deckZ(x, s.w) - 0.02;
          const hi = sheerZ(f, x) + s.h;
          return [bandLo, bandHi].map((t) => this.at(x, k * (s.w * (1 - 0.1 * t) + 0.012), lerp(lo, hi, t)));
        })), this.paint(COLOURS.glass, 0.15));
    };
    block(deck.roof, Math.min(0.12 * L, 1.8), 0.4, 0.78);
    if (deck.aftCabin) block(deck.aftCabin, 0.4, 0.4, 0.75);
    if (deck.house) block(deck.house, 0.8, 0.55, 0.9);

    // Steering
    const metal = this.paint(COLOURS.metal, 0.35, 0.6);
    const wheelR = deck.wheels.length === 2 ? Math.min(0.5, h * 0.32) : Math.min(0.55, h * 0.55);
    for (const q of deck.wheels) {
      const wheel = this.add(new THREE.TorusGeometry(wheelR, 0.02, 8, 32), metal);
      wheel.rotation.y = Math.PI / 2;
      wheel.position.set(...this.at(q.x, q.y, floor + wheelR + 0.35));
      // Spokes, so that its turning can be seen.
      for (const a of [0, 1, 2]) {
        const spoke = this.add(new THREE.CylinderGeometry(0.01, 0.01, 2 * wheelR, 6), metal, wheel);
        spoke.rotation.z = (a * Math.PI) / 3;
      }
      this.helm.push(wheel);
      this.bar(this.vec(q.x - 0.15, q.y, floor), this.vec(q.x - 0.15, q.y, floor + wheelR + 0.4), 0.06, white);
    }
    if (deck.helm === 'tiller') {
      const x = Math.min(app.stockX, L);
      const root = this.vec(app.stockX, 0, sheerZ(f, x) + deck.camber + 0.06);
      const pivot = new THREE.Group();
      pivot.position.copy(root);
      this.group.add(pivot);
      this.tiller = pivot;
      this.bar(new THREE.Vector3(), this.vec(tillerTip(deck, app.stockX, L), 0, sheerZ(f, x) + 0.35).sub(root), 0.03, teak, pivot);
    }

    // Toe rail, stanchions and lifelines
    const railH = Math.min(0.62, 0.045 * L + 0.18);
    const wires: [THREE.Vector3, THREE.Vector3][] = [];
    for (const k of [-1, 1]) {
      const line = steps(0.004 * L, L, 40).map((x) => this.vec(x, k * edge(x), sheerZ(f, x) + 0.03));
      this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 80, 0.035, 5), teak);
      const posts = steps(0.05 * L, 0.96 * L, Math.max(4, Math.round((0.9 * L) / 2)));
      const post = (x: number, t: number) => this.vec(x, k * Math.max(edge(x) - 0.08, 0), sheerZ(f, x) + railH * t);
      posts.forEach((x, i) => {
        wires.push([post(x, 0), post(x, 1)]);
        if (i) for (const t of [0.52, 1]) wires.push([post(posts[i - 1], t), post(x, t)]);
      });
    }
    // Shrouds, stays
    for (const m of rig.masts) {
      const top = this.vec(m.x + (houndsZ(rig, m) - m.zDeck) * m.rake, 0, houndsZ(rig, m));
      const cx = Math.min(m.x + 0.018 * L, L - 0.1);
      for (const k of [-1, 1]) {
        const chain = Math.max(edge(cx) - 0.14, 0.1);
        let last = this.vec(cx, k * chain, sheerZ(f, cx));
        for (const [i, z] of spreaderLevels(rig, m).entries()) {
          const root = this.vec(m.x + (z - m.zDeck) * m.rake, 0, z);
          const tip = this.vec(m.x + (z - m.zDeck) * m.rake + 0.1, k * spreaderReach(chain, i), z);
          this.bar(root, tip, 0.018, metal, this.spars);
          this.rigging.push([last, tip]);
          last = tip;
        }
        this.rigging.push([last, top]);
      }
    }
    const head = (m: (typeof rig.masts)[number]) => this.vec(m.x + (m.zTop - m.zDeck) * m.rake, 0, m.zTop);
    rig.masts.forEach((m, i) => {
      if (m.forestay.length) this.rigging.push([this.vec(m.forestay[0].x, 0, i ? m.forestay[0].z : sheerZ(f, m.forestay[0].x)), this.vec(m.forestay[1].x, 0, m.forestay[1].z)]);
      if (i) this.rigging.push([head(rig.masts[i - 1]), head(m)]);
    });
    if (rig.backstay) this.rigging.push([head(rig.masts[rig.masts.length - 1]), this.vec(L - 0.05, 0, sheerZ(f, L))]);
    this.wires(wires);
    this.wires(this.rigging, this.spars);
  }

  private appendages({ app }: Design) {
    const red = this.paint(COLOURS.antifoul, 0.6);
    const plate = (pts: Pt[], thick: number, y = 0, pivotX = this.xcg, to: THREE.Object3D = this.group) => {
      const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(pivotX - p.x, p.z)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
      g.translate(0, 0, y - thick / 2);
      this.add(g, red, to);
    };
    plate(app.keel, app.keelThickness);
    if (app.board) plate(app.board, 0.06);
    if (app.skeg) plate(app.skeg, 0.1);
    // Each rudder turns about its own stock.
    for (const y of app.rudderY) {
      const pivot = new THREE.Group();
      pivot.position.set(this.xcg - app.stockX, 0, y);
      this.group.add(pivot);
      this.rudders.push(pivot);
      plate(app.rudder, 0.09, 0, app.stockX, pivot);
    }
    if (app.bulb) {
      const b = this.add(new THREE.SphereGeometry(0.5, 24, 16), red);
      b.scale.set(app.bulb.length, app.bulb.diameter, app.bulb.diameter);
      b.position.set(...this.at(app.bulb.cx, 0, app.bulb.cz));
    }
  }

  private rig({ rig, form: f, hull }: Design) {
    const spar = this.paint(COLOURS.spar, 0.35, 0.4);
    const U = 14;
    const V = 18;
    /** `luff` and `leech` run from foot to head; points are placed relative to `origin`. */
    const cloth = (kind: Cloth['kind'], pivot: THREE.Object3D, axis: THREE.Vector3, origin: Pt, luff: (t: number) => Pt, leech: (t: number) => Pt) => {
      const rows = steps(0, 1, V).map((t) => {
        const a = luff(t);
        const b = leech(t);
        return steps(0, 1, U).map((s): P3 => [origin.x - lerp(a.x, b.x, s), lerp(a.z, b.z, s) - origin.z, 0]);
      });
      const g = net(rows);
      const flat = Float32Array.from(g.getAttribute('position').array);
      const chord = new Float32Array((U + 1) * (V + 1));
      const along = new Float32Array((U + 1) * (V + 1));
      rows.forEach((row, i) => row.forEach((_, j) => {
        chord[i * (U + 1) + j] = Math.hypot(row[U][0] - row[0][0], row[U][1] - row[0][1]);
        along[i * (U + 1) + j] = j / U;
      }));
      const fabric = this.paint(COLOURS.sail, 0.9);
      // Sailcloth lets daylight through, so its shaded side is never dark.
      fabric.emissive.set('#c8cfd0');
      fabric.emissiveIntensity = 0.32;
      const mesh = this.add(g, fabric, pivot);
      mesh.frustumCulled = false;
      this.cloths.push({ mesh, pivot, axis, kind, flat, chord, along });
    };
    const UP = new THREE.Vector3(0, 1, 0);

    rig.masts.forEach((m, i) => {
      const onMast = (z: number): Pt => ({ x: m.x + (z - m.zDeck) * m.rake, z });
      const r = 0.035 + 0.0045 * m.hoist;
      this.bar(this.vec(m.x, 0, m.zDeck - 0.3), this.vec(onMast(m.zTop).x, 0, m.zTop + 0.15), r, spar, this.spars, 0.7);
      const main = rig.sails.find((q) => q.id === `main${i}`);
      if (!main) return;
      const [tack, clew, head] = main.tri;
      const pivot = new THREE.Group();
      pivot.position.set(...this.at(tack.x, 0, tack.z));
      this.spars.add(pivot);
      const rel = (p: Pt) => new THREE.Vector3(tack.x - p.x, p.z - tack.z, 0);
      this.bar(rel({ x: tack.x + 0.08, z: tack.z - 0.08 }), rel({ x: clew.x + 0.1, z: clew.z - 0.08 }), r * 0.75, spar, pivot);
      const foot = clew.x - tack.x;
      const roach = hull.id === 'performance' ? 0.28 : hull.id === 'cruiser' ? 0.18 : 0.1;
      const end = { x: head.x + foot * (roach > 0.25 ? 0.2 : 0.05), z: head.z - 0.05 };
      cloth('main', pivot, UP, tack, (t) => mix(tack, head, t), (t) => {
        const p = mix(clew, end, t);
        return { x: p.x + foot * roach * 4 * t * (1 - t) * (1 - 0.3 * t), z: p.z };
      });
    });

    for (const q of rig.sails) {
      if (q.kind !== 'jib' && q.kind !== 'staysail') continue;
      const [foot, clew, head] = q.tri;
      const stay = q.id === 'jib' ? { x: foot.x, z: sheerZ(f, foot.x) + 0.1 } : foot;
      const a = mix(stay, head, 0.025);
      const h = mix(stay, head, 0.955);
      const lift = q.id === 'jib' ? (rig.spec.id === 'cutter' ? 0.17 : 0.075) : 0.06;
      const c = { x: clew.x - (clew.x - a.x) * 0.05, z: Math.max(clew.z, a.z) + (head.z - clew.z) * lift };
      const pivot = new THREE.Group();
      pivot.position.set(...this.at(a.x, 0, a.z));
      this.spars.add(pivot);
      const axis = new THREE.Vector3(a.x - h.x, h.z - a.z, 0).normalize();
      cloth('head', pivot, axis, a, (t) => mix(a, h, t), (t) => {
        const p = mix(c, h, t);
        return { x: p.x - (c.x - a.x) * 0.12 * 4 * t * (1 - t) * 0.5, z: p.z };
      });
    }

    const sprit = rig.masts[0].forestay[0].x;
    if (sprit < 0) this.bar(this.vec(0.03 * f.loa, 0, sheerZ(f, 0.03 * f.loa) + 0.15), this.vec(sprit, 0, sheerZ(f, sprit)), 0.05 + 0.003 * f.loa, spar, this.group, 0.6);
  }

  private tiller: THREE.Group | null = null;

  /** Pose and sail shape for the current state. */
  update(sim: SeaTrial, c: Conditions, time: number, dt: number) {
    // A heeled hull floats higher and noses down.
    const { up: rise, bow } = sim.lift;
    this.group.position.y = sim.heave + rise;
    this.group.rotation.set(sim.roll, Math.PI / 2 - sim.course, sim.pitch + bow);

    for (const q of this.rudders) q.rotation.y = sim.rudder;
    for (const q of this.helm) q.rotation.z = -sim.rudder * 5;
    if (this.tiller) this.tiller.rotation.y = sim.rudder;
    // A broken mast goes over the leeward side.
    this.down = sim.dismasted ? Math.min(1, this.down + dt / 1.6) : 0;
    this.fall.rotation.x = this.side * 1.75 * this.down ** 2;

    const up = c.propulsion !== 'engine' && !sim.dismasted;
    const ease = Math.min(1, dt * 1.5);
    this.mainArea += ((up ? sim.reef.main : 0) - this.mainArea) * ease;
    this.headArea += ((up ? sim.reef.head : 0) - this.headArea) * ease;
    if (!sim.dismasted) this.side += (sim.leeward - this.side) * Math.min(1, dt * 3);
    // Sheets eased as the wind comes aft.
    const target = up ? clamp((sim.awa - 22) * 0.62, 4, 80) + (1 - sim.trim) * 12 : 0;
    this.sheet += (rad(target) - this.sheet) * Math.min(1, dt * 2);
    const flap = up ? clamp((29 - sim.awa) / 8, 0, 1) * clamp(sim.aws / 4, 0, 1) : 0;

    for (const q of this.cloths) {
      const area = q.kind === 'head' ? this.headArea : this.mainArea;
      q.mesh.visible = area > 0.03;
      q.pivot.quaternion.setFromAxisAngle(q.axis, this.side * (q.kind === 'head' ? Math.min(this.sheet, 0.85) + 0.1 : this.sheet));
      if (!q.mesh.visible) continue;
      const k = Math.sqrt(area);
      const pos = q.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const out = pos.array as Float32Array;
      const depth = (q.kind === 'head' ? 0.13 : 0.1) * (1 - flap) * this.side;
      for (let i = 0; i < q.along.length; i++) {
        const s = q.along[i];
        const belly = 5.2 * s * (1 - s) * (1 - 0.45 * s);
        const ripple = flap * 0.07 * s * Math.sin(time * 17 - s * 9 + q.flat[i * 3 + 1] * 1.3);
        out[i * 3] = q.flat[i * 3] * k;
        out[i * 3 + 1] = q.flat[i * 3 + 1] * k;
        out[i * 3 + 2] = q.chord[i] * k * (depth * belly + ripple);
      }
      pos.needsUpdate = true;
      q.mesh.geometry.computeVertexNormals();
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        if (o instanceof THREE.LineSegments) (o.material as THREE.Material).dispose();
      }
    });
    for (const m of this.materials.values()) m.dispose();
  }
}
