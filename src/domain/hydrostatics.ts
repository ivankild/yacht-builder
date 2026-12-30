import { cosineSpace, halfBreadth, profileZ, waterlineEnds } from './hull';
import type { HullForm, Hydrostatics } from './types';

/** Upright hydrostatics of the canoe body by direct integration of the hull surface. */
export function hydrostatics(f: HullForm, stations = 48, levels = 20): Hydrostatics {
  const [xFwd, xAft] = waterlineEnds(f);
  const lwl = xAft - xFwd;
  const xs = cosineSpace(xFwd, xAft, stations);

  const rows = xs.map((x) => {
    const zk = Math.min(profileZ(f, x), 0);
    let area = 0;
    let momentZ = 0;
    let girth = 0;
    let py = 0;
    let pz = zk;
    for (let j = 1; j <= levels; j++) {
      const z = zk * (1 - (j / levels) ** 2);
      const y = halfBreadth(f, x, z);
      const dA = (y + py) * (z - pz);
      area += dA;
      momentZ += dA * ((z + pz) / 2);
      girth += 2 * Math.hypot(y - py, z - pz);
      py = y;
      pz = z;
    }
    return { x, area, momentZ, girth, y: py };
  });

  let volume = 0;
  let mx = 0;
  let mz = 0;
  let waterplane = 0;
  let wx = 0;
  let inertiaT = 0;
  let wetted = 0;
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1];
    const q = rows[i];
    const dx = q.x - p.x;
    volume += ((p.area + q.area) / 2) * dx;
    mx += ((p.area * p.x + q.area * q.x) / 2) * dx;
    mz += ((p.momentZ + q.momentZ) / 2) * dx;
    waterplane += (p.y + q.y) * dx;
    wx += (p.y * p.x + q.y * q.x) * dx;
    inertiaT += ((p.y ** 3 + q.y ** 3) / 3) * dx;
    wetted += ((p.girth + q.girth) / 2) * dx;
  }
  const midArea = Math.max(...rows.map((r) => r.area));
  const bwl = 2 * Math.max(...rows.map((r) => r.y));
  return {
    xFwd,
    xAft,
    lwl,
    bwl,
    volume,
    lcb: mx / volume,
    kbz: mz / volume,
    waterplane,
    lcf: wx / waterplane,
    inertiaT,
    wetted,
    midArea,
    cp: volume / (midArea * lwl),
    cb: volume / (lwl * bwl * f.tc),
    cm: midArea / (bwl * f.tc),
    cwp: waterplane / (lwl * bwl),
    areas: rows.map((r) => ({ x: r.x, a: r.area })),
  };
}
