import { cosineSpace, section } from './hull';
import { bisect, clamp, lerp, rad } from './math';
import type { HullForm } from './types';

/** How the hull sits when heeled to starboard, free to rise and trim. */
export interface HeeledPose {
  /** Water level over the heeled hull's axis at the centre of gravity, m; negative when the hull has risen. */
  level: number;
  /** Slope of that level, forward positive: above 0 the bow goes down and the stern lifts. */
  trim: number;
  /** Skew of the immersed body, radians; negative when its axis points to windward, which turns the boat that way. */
  skew: number;
}

const STEP = 15;

/** Poses from 0 to 180 degrees of heel at the hull's own volume and centre of buoyancy. */
export function heeledPoses(f: HullForm, volume: number, xcg: number): HeeledPose[] {
  const xs = cosineSpace(0.002 * f.loa, f.loa, 20);
  const outlines = xs.map((x) => {
    const half = section(f, x, 14);
    return [...half, ...half.slice(1).reverse().map(([y, z]): [number, number] => [-y, z])];
  });

  return Array.from({ length: 180 / STEP + 1 }, (_, i) => {
    const cos = Math.cos(rad(i * STEP));
    const sin = Math.sin(rad(i * STEP));
    // Lateral position and height of every outline point in the heeled frame.
    const turned = outlines.map((o) => o.map(([y, z]): [number, number] => [y * cos + z * sin, z * cos - y * sin]));
    const immersed = (h0: number, trim: number) => turned.map((o, k) => slice(o, h0 + trim * (xcg - xs[k])));
    const sum = (parts: { a: number; m: number }[], pick: (p: { a: number; m: number }, fwd: number) => number) => {
      let t = 0;
      for (let k = 1; k < xs.length; k++) t += ((pick(parts[k], xcg - xs[k]) + pick(parts[k - 1], xcg - xs[k - 1])) / 2) * (xs[k] - xs[k - 1]);
      return t;
    };
    const reach = f.beam + 2 * f.freeboard;
    const levelFor = (trim: number) => bisect((h) => sum(immersed(h, trim), (p) => p.a) - volume, -reach, reach, 18);
    const trim = bisect((t) => sum(immersed(levelFor(t), t), (p, fwd) => p.a * fwd), -0.25, 0.25, 12);
    const level = levelFor(trim);
    const parts = immersed(level, trim);
    // Slope of the line through the section centroids, weighted by area.
    const w = sum(parts, (p) => p.a);
    const mx = sum(parts, (p, fwd) => p.a * fwd) / w;
    const my = sum(parts, (p) => p.m) / w;
    const skew = sum(parts, (p, fwd) => (p.m - p.a * my) * (fwd - mx)) / sum(parts, (p, fwd) => p.a * (fwd - mx) ** 2);
    return { level, trim, skew };
  });
}

/** Area below height h and its lateral moment. */
function slice(o: [number, number][], h: number): { a: number; m: number } {
  let a = 0;
  let m = 0;
  for (let k = 0; k < o.length; k++) {
    let [y0, z0] = o[k];
    let [y1, z1] = o[(k + 1) % o.length];
    let d0 = h - z0;
    let d1 = h - z1;
    if (d0 <= 0 && d1 <= 0) continue;
    if (d0 < 0) {
      y0 += ((y1 - y0) * d0) / (d0 - d1);
      d0 = 0;
    } else if (d1 < 0) {
      y1 = y0 + ((y1 - y0) * d0) / (d0 - d1);
      d1 = 0;
    }
    a += ((d0 + d1) / 2) * (y1 - y0);
    m += ((y1 - y0) * (2 * y0 * d0 + 2 * y1 * d1 + y0 * d1 + y1 * d0)) / 6;
  }
  return a < 0 ? { a: -a, m: -m } : { a, m };
}

/** Pose at any heel in radians; the skew takes the sign of the heel. */
export function poseAt(poses: HeeledPose[], heel: number): HeeledPose {
  const t = clamp((Math.abs(heel) * 180) / Math.PI / STEP, 0, poses.length - 1.001);
  const i = Math.floor(t);
  const mix = (k: keyof HeeledPose) => lerp(poses[i][k], poses[i + 1][k], t - i);
  return { level: mix('level'), trim: mix('trim'), skew: mix('skew') * Math.sign(heel) };
}
