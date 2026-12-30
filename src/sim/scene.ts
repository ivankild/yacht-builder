import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Design } from '../domain/design';
import { rad } from '../domain/math';
import { type Readout, SeaTrial } from '../domain/seatrial';
import { KN } from '../domain/units';
import { type Conditions, elevation } from '../domain/waves';
import { Boat } from './boat';
import { Sea, SUN } from './sea';
import { Spray } from './spray';

export type Viewpoint = 'quarter' | 'side' | 'bow';

const STEP = 1 / 120;
const STREAKS = 90;
const NARROW = 0.95;

/** Columns for `n` equal panes without an empty one, so that the boats are drawn as large as possible. */
export function paneColumns(n: number, width: number, height: number): number {
  // The camera steps back when a pane is narrower than NARROW times its height.
  const size = (cols: number) => Math.min((height * cols) / n, width / cols / NARROW);
  return Array.from({ length: n }, (_, i) => i + 1).filter((cols) => n % cols === 0).reduce((a, b) => (size(b) > size(a) ? b : a));
}

/** One boat with its own water, since each meets the waves in its own time. */
class Pane {
  sim: SeaTrial;
  readonly scene = new THREE.Scene();
  private readonly boat: Boat;
  private readonly sea: Sea;
  private readonly spray: Spray;
  private readonly sun = new THREE.DirectionalLight('#fff1dc', 3);
  private readonly ambient = new THREE.HemisphereLight('#e6f0f6', '#6f8b93', 2.5);
  private readonly streaks: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly seeds: Float32Array;

  /** `reach` is the size of the largest boat shown, `shadow` the side of the shadow map. */
  constructor(private readonly design: Design, conditions: Conditions, private readonly reach: number, shadow: number) {
    const { loa, beam } = design.brief;
    this.sim = new SeaTrial(design, conditions);
    this.boat = new Boat(design, this.sim.xcg);
    this.sea = new Sea(loa, beam, this.sim.xcg);
    this.spray = new Spray(loa);
    this.scene.add(this.spray.points, this.sea.group, this.boat.group, this.ambient, this.sun, this.sun.target);

    const size = Math.max(loa, design.rig.airDraft);
    this.sun.position.copy(SUN).multiplyScalar(3 * size);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadow, shadow);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    Object.assign(this.sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.5, far: 6 * size });

    this.seeds = Float32Array.from({ length: STREAKS * 3 }, (_, i) => (i % 3 === 1 ? Math.random() ** 1.5 * design.rig.airDraft * 1.1 + 0.8 : (Math.random() - 0.5) * 5 * reach));
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3));
    this.streaks = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }));
    this.streaks.frustumCulled = false;
    this.scene.add(this.streaks);
  }

  restart(c: Conditions) {
    this.sim = new SeaTrial(this.design, c);
  }

  /** Moves everything to the state of the simulation; `moving` is 0 while paused. */
  update(c: Conditions, time: number, dt: number, moving: number) {
    const to = rad(c.windFrom + 180);
    const wind = { east: Math.sin(to), north: Math.cos(to) };
    this.sea.update(this.sim, c.wind, wind, time, dt);
    this.boat.update(this.sim, c, time, moving);
    this.spray.update(this.sim, this.sim.xcg, moving);
    this.sun.intensity = 3 - 2 * this.sea.storm;
    this.ambient.intensity = 2.5 - 0.5 * this.sea.storm;
    this.blow(c, wind, moving);
  }

  /** Streaks carried by the wind past the moving boat. */
  private blow(c: Conditions, to: { east: number; north: number }, dt: number) {
    const v = c.wind * KN;
    const e = Math.sin(this.sim.course) * this.sim.u;
    const n = Math.cos(this.sim.course) * this.sim.u;
    const half = 2.5 * this.reach;
    const wrap = (x: number) => ((((x + half) % (2 * half)) + 2 * half) % (2 * half)) - half;
    const out = this.streaks.geometry.getAttribute('position') as THREE.BufferAttribute;
    const tail = 0.12 + 0.16 * v;
    for (let i = 0; i < STREAKS; i++) {
      const j = i * 3;
      this.seeds[j] = wrap(this.seeds[j] + (to.east * v - e) * dt);
      this.seeds[j + 2] = wrap(this.seeds[j + 2] - (to.north * v - n) * dt);
      const y = this.seeds[j + 1] + elevation(this.sim.waves, this.seeds[j], -this.seeds[j + 2]);
      out.setXYZ(i * 2, this.seeds[j], y, this.seeds[j + 2]);
      out.setXYZ(i * 2 + 1, this.seeds[j] - to.east * tail, y, this.seeds[j + 2] + to.north * tail);
    }
    out.needsUpdate = true;
    this.streaks.material.opacity = Math.min(0.55, 0.012 * c.wind);
  }

  dispose() {
    this.boat.dispose();
    this.sea.dispose();
    this.spray.dispose();
    this.streaks.geometry.dispose();
    this.streaks.material.dispose();
    this.sun.shadow.dispose();
  }
}

export interface Report {
  sim: SeaTrial;
  r: Readout;
}

/** Runs the sea trial in real time and draws it: one boat, or several in panes under one camera. */
export class Scene {
  paused = false;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.3, 6000);
  private readonly controls: OrbitControls;
  private readonly panes: Pane[];
  private readonly observer: ResizeObserver;
  private readonly reach: number;
  private readonly height: number;
  private columns = 1;
  private frame = 0;
  private last = 0;
  private owed = 0;
  private time = 0;
  private reported = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    designs: Design[],
    private conditions: Conditions,
    private readonly report: (boats: Report[]) => void,
    private readonly onColumns: (columns: number) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.setScissorTest(designs.length > 1);
    this.height = Math.max(...designs.map((d) => d.rig.airDraft));
    this.reach = Math.max(this.height, ...designs.map((d) => d.brief.loa));
    this.panes = designs.map((d) => new Pane(d, conditions, this.reach, designs.length > 1 ? 1024 : 2048));

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.5 * Math.min(...designs.map((d) => d.brief.loa));
    this.controls.maxDistance = 7 * this.reach;
    this.controls.maxPolarAngle = 0.56 * Math.PI;

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.view('quarter');
    this.frame = requestAnimationFrame(this.loop);
  }

  set(c: Conditions) {
    this.conditions = c;
    for (const p of this.panes) p.sim.resetRecord();
  }

  restart() {
    for (const p of this.panes) p.restart(this.conditions);
    this.owed = 0;
    this.reported = 0;
  }

  view(from: Viewpoint) {
    const { sim } = this.panes[0];
    // Angle off the bow; the leeward side shows the deck hidden from the wind by the heel, so look from windward.
    const windward = -sim.leeward || 1;
    const angle = { quarter: 142, side: 90, bow: 28 }[from] * windward;
    const a = sim.course + rad(angle);
    const portrait = Math.max(1, NARROW / this.camera.aspect);
    const r = 1.95 * this.reach * portrait;
    this.controls.target.set(0, 0.38 * this.height, 0);
    this.camera.position.set(Math.sin(a) * r, 0.42 * this.reach, -Math.cos(a) * r);
    this.controls.update();
  }

  private resize() {
    const box = this.canvas.parentElement;
    if (!box || !box.clientWidth || !box.clientHeight) return;
    const [w, h] = [box.clientWidth, box.clientHeight];
    const n = this.panes.length;
    this.columns = paneColumns(n, w, h);
    this.onColumns(this.columns);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / this.columns / (h / (n / this.columns));
    this.camera.updateProjectionMatrix();
  }

  private loop = (now: number) => {
    this.frame = requestAnimationFrame(this.loop);
    // After a stall (hidden tab, slow machine) time is dropped, not replayed.
    const dt = Math.min((now - (this.last || now)) / 1000, 0.1);
    this.last = now;
    const c = this.conditions;
    if (!this.paused) {
      this.owed += dt;
      this.time += dt;
      while (this.owed >= STEP) {
        for (const p of this.panes) p.sim.step(STEP, c);
        this.owed -= STEP;
      }
    }
    this.controls.update();
    const { x, y, z } = this.camera.position;
    const box = this.renderer.getSize(new THREE.Vector2());
    const rows = this.panes.length / this.columns;
    const [w, h] = [box.x / this.columns, box.y / rows];
    this.panes.forEach((p, i) => {
      p.update(c, this.time, dt, this.paused ? 0 : dt);
      // The camera stays above the water of the pane it is drawing.
      this.camera.position.y = Math.max(y, elevation(p.sim.waves, x, -z) + 0.8);
      const left = (i % this.columns) * w;
      const bottom = (rows - 1 - Math.floor(i / this.columns)) * h;
      this.renderer.setViewport(left, bottom, w, h);
      this.renderer.setScissor(left, bottom, w, h);
      this.renderer.render(p.scene, this.camera);
    });
    if (this.panes.length > 1) this.camera.position.y = y;

    if (now - this.reported > 200) {
      this.reported = now;
      this.report(this.panes.map(({ sim }) => ({ sim, r: sim.read(c) })));
    }
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    for (const p of this.panes) p.dispose();
    this.renderer.dispose();
  }
}
