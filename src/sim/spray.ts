import * as THREE from 'three';
import type { SeaTrial } from '../domain/seatrial';
import { G } from '../domain/waves';

const DROPS = 500;

/** Spray thrown up at the bow when the hull slams. World axes, boat at the origin. */
export class Spray {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly pos = new Float32Array(DROPS * 3).fill(-1e4);
  private readonly vel = new Float32Array(DROPS * 3);
  private next = 0;

  constructor(private readonly loa: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ color: '#f4fafc', size: 0.09 + 0.008 * loa, transparent: true, opacity: 0.8, depthWrite: false }));
    this.points.frustumCulled = false;
  }

  update(sim: SeaTrial, xcg: number, dt: number) {
    const e = Math.sin(sim.course);
    const n = Math.cos(sim.course);
    const hit = Math.min(sim.jolt, 2);
    const count = dt > 0 && hit > 0.08 ? Math.ceil(hit * 900 * dt) : 0;
    for (let i = 0; i < count; i++) {
      const j = (this.next = (this.next + 1) % DROPS) * 3;
      const k = Math.random() < 0.5 ? -1 : 1;
      const fwd = xcg - (0.04 + 0.22 * Math.random()) * this.loa;
      const side = k * (0.5 + 0.08 * this.loa * Math.random());
      // Out from the bow and up, in boat directions, then turned to the compass.
      const out = k * (1.5 + 3 * Math.random()) * (0.6 + 0.5 * hit);
      const ahead = 1.5 * Math.random();
      this.pos.set([e * fwd + n * side, sim.heave + 0.4, -(n * fwd - e * side)], j);
      this.vel.set([e * ahead + n * out, (2 + 3.5 * Math.random()) * (0.6 + 0.5 * hit), -(n * ahead - e * out)], j);
    }
    for (let j = 0; j < DROPS * 3; j += 3) {
      if (this.pos[j + 1] < -50) continue;
      this.vel[j + 1] -= G * dt;
      this.pos[j] += (this.vel[j] - e * sim.u) * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += (this.vel[j + 2] + n * sim.u) * dt;
      if (this.pos[j + 1] < sim.heave - 2) this.pos[j + 1] = -1e4;
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
