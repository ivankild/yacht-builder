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

/** Runs the sea trial in real time and draws it. */
export class Scene {
  sim: SeaTrial;
  paused = false;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.3, 6000);
  private readonly controls: OrbitControls;
  private readonly boat: Boat;
  private readonly sea: Sea;
  private readonly spray: Spray;
  private readonly sun = new THREE.DirectionalLight('#fff1dc', 3);
  private readonly ambient = new THREE.HemisphereLight('#e6f0f6', '#6f8b93', 2.5);
  private readonly streaks: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly seeds: Float32Array;
  private readonly observer: ResizeObserver;
  private readonly reach: number;
  private frame = 0;
  private last = 0;
  private owed = 0;
  private time = 0;
  private reported = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly design: Design, private conditions: Conditions, private readonly report: (sim: SeaTrial, r: Readout) => void) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    const { loa, beam } = design.brief;
    this.reach = Math.max(loa, design.rig.airDraft);
    this.sim = new SeaTrial(design, conditions);
    this.boat = new Boat(design, this.sim.xcg);
    this.sea = new Sea(loa, beam, this.sim.xcg);
    this.spray = new Spray(loa);
    this.scene.add(this.spray.points, this.sea.group, this.boat.group, this.ambient, this.sun, this.sun.target);

    this.sun.position.copy(SUN).multiplyScalar(3 * this.reach);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    Object.assign(this.sun.shadow.camera, { left: -this.reach, right: this.reach, top: this.reach, bottom: -this.reach, near: 0.5, far: 6 * this.reach });

    this.seeds = Float32Array.from({ length: STREAKS * 3 }, (_, i) => (i % 3 === 1 ? Math.random() ** 1.5 * design.rig.airDraft * 1.1 + 0.8 : (Math.random() - 0.5) * 5 * this.reach));
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3));
    this.streaks = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }));
    this.streaks.frustumCulled = false;
    this.scene.add(this.streaks);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.5 * loa;
    this.controls.maxDistance = 7 * this.reach;
    this.controls.maxPolarAngle = 0.56 * Math.PI;
    this.view('quarter');

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.frame = requestAnimationFrame(this.loop);
  }

  set(c: Conditions) {
    this.conditions = c;
    this.sim.resetRecord();
  }

  restart() {
    this.sim = new SeaTrial(this.design, this.conditions);
    this.reported = 0;
  }

  view(from: Viewpoint) {
    // Angle off the bow; the leeward side shows the deck hidden from the wind by the heel, so look from windward.
    const windward = -this.sim.leeward || 1;
    const angle = { quarter: 142, side: 90, bow: 28 }[from] * windward;
    const a = this.sim.course + rad(angle);
    const portrait = Math.max(1, 0.95 / this.camera.aspect);
    const r = 1.95 * this.reach * portrait;
    this.controls.target.set(0, 0.38 * this.design.rig.airDraft, 0);
    this.camera.position.set(Math.sin(a) * r, 0.42 * this.reach, -Math.cos(a) * r);
    this.controls.update();
  }

  private resize() {
    const box = this.canvas.parentElement;
    if (!box || !box.clientWidth || !box.clientHeight) return;
    this.renderer.setSize(box.clientWidth, box.clientHeight, false);
    this.camera.aspect = box.clientWidth / box.clientHeight;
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
        this.sim.step(STEP, c);
        this.owed -= STEP;
      }
    }
    const moving = this.paused ? 0 : dt;
    const to = rad(c.windFrom + 180);
    const wind = { east: Math.sin(to), north: Math.cos(to) };
    this.sea.update(this.sim, c.wind, wind, this.time, dt);
    this.boat.update(this.sim, c, this.time, moving);
    this.spray.update(this.sim, this.sim.xcg, moving);
    this.sun.intensity = 3 - 2 * this.sea.storm;
    this.ambient.intensity = 2.5 - 0.5 * this.sea.storm;
    this.blow(c, wind, moving);

    this.controls.update();
    const floor = elevation(this.sim.waves, this.camera.position.x, -this.camera.position.z) + 0.8;
    if (this.camera.position.y < floor) this.camera.position.y = floor;
    this.renderer.render(this.scene, this.camera);

    if (now - this.reported > 200) {
      this.reported = now;
      this.report(this.sim, this.sim.read(c));
    }
  };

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
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.boat.dispose();
    this.sea.dispose();
    this.spray.dispose();
    this.streaks.geometry.dispose();
    this.streaks.material.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
  }
}
