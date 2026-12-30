import { bisect, clamp, lerp } from './math';
import type { HullForm, Pt, SectionShape } from './types';

/** Sheer height (deck edge) above DWL. */
export function sheerZ(f: HullForm, x: number): number {
  const t = x / f.loa;
  const low = 0.68;
  const s = t < low ? ((low - t) / low) ** 2 * f.sheerBow : ((t - low) / (1 - low)) ** 2 * f.sheerStern;
  return f.freeboard * (1 + s);
}

/** Stem straight-line foot: where the stem ends and the forefoot curve begins. */
function stemFoot(f: HullForm): Pt {
  return f.stem.foot === null
    ? { x: 0, z: sheerZ(f, 0) }
    : { x: f.stem.run * f.loa, z: -f.stem.foot * f.tc };
}

/** Canoe body profile on the centreline. */
export function profileZ(f: HullForm, x: number): number {
  const foot = stemFoot(f);
  if (x < foot.x) return lerp(sheerZ(f, 0), foot.z, x / foot.x);
  const xk = f.maxDraftAt * f.loa;
  if (x <= xk) return -f.tc + (foot.z + f.tc) * ((xk - x) / (xk - foot.x)) ** f.forefootN;
  return -f.tc + (f.transomLift * f.loa + f.tc) * ((x - xk) / (f.loa - xk)) ** f.runN;
}

/** Half breadth at the deck edge. */
export function deckY(f: HullForm, x: number): number {
  const xm = f.maxBeamAt * f.loa;
  const half = f.beam / 2;
  if (x <= xm) return half * (1 - (1 - clamp(x / xm, 0, 1)) ** f.bowFull.p) ** f.bowFull.q;
  return half * (1 - (1 - f.transomWidth) * ((x - xm) / (f.loa - xm)) ** f.sternP);
}

function sectionShape(f: HullForm, x: number): SectionShape {
  const t = x / f.loa;
  const m = 0.52;
  const [end, s] = t < m ? [f.bow, (m - t) / m] : [f.stern, (t - m) / (1 - m)];
  const e = s ** 1.6;
  return { a: lerp(f.mid.a, end.a, e), b: lerp(f.mid.b, end.b, e) };
}

/** Share of its bounding box that a half section fills: 0.5 for a triangle, 0.785 for an ellipse, 1 for a box. */
export function fullness({ a, b }: SectionShape): number {
  const n = 200;
  let s = 0;
  for (let i = 0; i < n; i++) s += (1 - ((i + 0.5) / n) ** a) ** (1 / b);
  return s / n;
}

/** Same hull with its midship section made rounder or squarer; stern sections follow fully, bow sections by half. */
export function withFullness<T extends Pick<HullForm, 'mid' | 'bow' | 'stern'>>(f: T, target: number): T {
  const stretch = (s: SectionShape, k: number): SectionShape => ({ a: 1 + (s.a - 1) * k, b: 1 + (s.b - 1) * k });
  const k = bisect((v) => fullness(stretch(f.mid, v)) - target, 0, 12, 30);
  return { ...f, mid: stretch(f.mid, k), stern: stretch(f.stern, k), bow: stretch(f.bow, Math.sqrt(k)) };
}

/** Half breadth of the hull surface at (x, z); 0 outside the hull. */
export function halfBreadth(f: HullForm, x: number, z: number): number {
  const zk = profileZ(f, x);
  const zs = sheerZ(f, x);
  if (z <= zk || zs - zk < 1e-6) return 0;
  const w = clamp((z - zk) / (zs - zk), 0, 1);
  const s = sectionShape(f, x);
  return deckY(f, x) * (1 - (1 - w) ** s.a) ** (1 / s.b);
}

/** Height of the hull surface at (x, y): the inverse of halfBreadth, used for buttocks. */
export function buttockZ(f: HullForm, x: number, y: number): number | null {
  const bd = deckY(f, x);
  if (y > bd) return null;
  const zk = profileZ(f, x);
  const s = sectionShape(f, x);
  const w = 1 - (1 - (y / bd) ** s.b) ** (1 / s.a);
  return zk + w * (sheerZ(f, x) - zk);
}

/** Half section from keel to deck edge as [y, z], points clustered near the keel. */
export function section(f: HullForm, x: number, n = 24): [number, number][] {
  const zk = profileZ(f, x);
  const zs = sheerZ(f, x);
  const s = sectionShape(f, x);
  const bd = deckY(f, x);
  return Array.from({ length: n + 1 }, (_, i) => {
    const w = (i / n) ** 2;
    return [bd * (1 - (1 - w) ** s.a) ** (1 / s.b), zk + w * (zs - zk)];
  });
}

/** Forward and aft ends of the waterline at height z (|z| small). */
export function waterlineEnds(f: HullForm, z = 0): [number, number] {
  const xk = f.maxDraftAt * f.loa;
  const g = (x: number) => profileZ(f, x) - z;
  return [bisect(g, 0, xk), g(f.loa) <= 0 ? f.loa : bisect(g, xk, f.loa)];
}

/** Station positions clustered towards both ends of [a, b]. */
export function cosineSpace(a: number, b: number, n: number): number[] {
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * (1 - Math.cos((Math.PI * i) / n))) / 2);
}
