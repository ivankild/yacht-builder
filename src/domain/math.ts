export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rad = (deg: number) => (deg * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;

/** Root of a monotonic function on [lo, hi]; clamps to the nearer end if there is no sign change. */
export function bisect(f: (x: number) => number, lo: number, hi: number, iterations = 40): number {
  const rising = f(hi) >= f(lo);
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0 === rising) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Signed area and centroid of a polygon given as [u, v] pairs. */
export function polygonProps(pts: readonly (readonly [number, number])[]) {
  let a = 0;
  let cu = 0;
  let cv = 0;
  for (let i = 0; i < pts.length; i++) {
    const [u0, v0] = pts[i];
    const [u1, v1] = pts[(i + 1) % pts.length];
    const c = u0 * v1 - u1 * v0;
    a += c;
    cu += (u0 + u1) * c;
    cv += (v0 + v1) * c;
  }
  a /= 2;
  return Math.abs(a) < 1e-12
    ? { area: 0, u: 0, v: 0 }
    : { area: Math.abs(a), u: cu / (6 * a), v: cv / (6 * a) };
}
