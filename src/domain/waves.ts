import { clamp, rad } from './math';

export const G = 9.81;

export interface Conditions {
  /** Compass course of the boat, degrees. */
  course: number;
  /** Direction the wind comes from, degrees, and its speed at 10 m, knots. */
  windFrom: number;
  wind: number;
  wavesFrom: number;
  /** Crest to trough, m; the significant height when the sea is irregular. */
  height: number;
  /** Seconds between crests; the peak period when the sea is irregular. */
  period: number;
  irregular: boolean;
  propulsion: 'auto' | 'full' | 'engine';
  /** Companionway hatch. */
  hatch: 'closed' | 'open';
}

export const DEFAULT_CONDITIONS: Conditions = { course: 0, windFrom: 50, wind: 18, wavesFrom: 40, height: 1.8, period: 6, irregular: true, propulsion: 'auto', hatch: 'closed' };

/** One travelling wave. `phase` is its phase at the boat, 0 at a crest. */
export interface Wave {
  amplitude: number;
  k: number;
  omega: number;
  /** Unit vector the wave travels along: east, north. */
  east: number;
  north: number;
  phase: number;
}

export const WAVES = 14;

/** Deep water: wave length from period. */
export const waveLength = (period: number) => (G * period ** 2) / (2 * Math.PI);

/** Highest wave a period can carry before it collapses: 1/7 of the length for a single wave, about 1/15 for a sea state. */
export const maxHeight = (period: number, irregular: boolean) => waveLength(period) * (irregular ? 1 / 15 : 0.142);

/** Fully developed open-sea waves for a wind (Pierson–Moskowitz). */
export function typicalWaves(windKn: number): { height: number; period: number } {
  const u = windKn * 0.514444;
  return { height: 0.0213 * u ** 2, period: Math.max(2, 0.73 * u) };
}

// Fixed phases and headings, so the same settings always give the same sea.
const noise = (i: number, seed: number) => {
  const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
export const initialPhases = () => Array.from({ length: WAVES }, (_, i) => (i === 0 ? Math.PI : noise(i, 1) * 2 * Math.PI));

/** Target wave train for the conditions. Component 0 is always the main wave. */
export function waveTrain(c: Conditions): Omit<Wave, 'phase'>[] {
  const height = Math.min(c.height, maxHeight(c.period, c.irregular));
  const fp = 1 / c.period;
  const make = (f: number, amplitude: number, fromDeg: number) => {
    const omega = 2 * Math.PI * f;
    const to = rad(fromDeg + 180);
    return { amplitude, k: omega ** 2 / G, omega, east: Math.sin(to), north: Math.cos(to) };
  };
  if (!c.irregular) return Array.from({ length: WAVES }, (_, i) => make(fp * (1 + i * 0.12), i === 0 ? height / 2 : 0, c.wavesFrom));

  // JONSWAP spectrum, scaled so that four standard deviations equal the significant height.
  const ratio = [1, 0.74, 0.83, 0.91, 1.07, 1.16, 1.26, 1.37, 1.49, 1.63, 1.78, 1.95, 2.15, 2.4];
  const sorted = [...ratio].sort((a, b) => a - b);
  const energy = ratio.map((r) => {
    const i = sorted.indexOf(r);
    const width = ((sorted[i + 1] ?? r + 0.25) - (sorted[i - 1] ?? r - 0.09)) / 2;
    const peak = 3.3 ** Math.exp(-((r - 1) ** 2) / (2 * (r > 1 ? 0.09 : 0.07) ** 2));
    return r ** -5 * Math.exp(-1.25 * r ** -4) * peak * width;
  });
  const total = energy.reduce((s, e) => s + e, 0);
  return ratio.map((r, i) => make(fp * r, Math.sqrt((2 * (height / 4) ** 2 * energy[i]) / total), c.wavesFrom + (i === 0 ? 0 : (noise(i, 2) - 0.5) * 60)));
}

/** Second-order Stokes surface: sharper crests and flatter troughs than a sine. The shader in sim/sea.ts repeats this. */
export function elevation(waves: Wave[], east: number, north: number): number {
  let z = 0;
  for (const w of waves) {
    if (w.amplitude < 1e-4) continue;
    const t = w.phase + w.k * (w.east * east + w.north * north);
    z += w.amplitude * (Math.cos(t) + 0.5 * w.amplitude * w.k * Math.cos(2 * t));
  }
  return z;
}

/**
 * How hard the wave breaks at a point, 0 to 1. Crests become unstable when the
 * water there accelerates downwards at roughly 0.3 to 0.42 g.
 */
export function breaking(waves: Wave[], east = 0, north = 0): number {
  let a = 0;
  for (const w of waves) a += w.amplitude * w.k * Math.cos(w.phase + w.k * (w.east * east + w.north * north));
  const t = clamp((a - 0.3) / 0.12, 0, 1);
  return t * t * (3 - 2 * t);
}
