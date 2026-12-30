import { structureAt } from './deck';
import { cosineSpace, section, sheerZ } from './hull';
import { bisect, clamp, rad } from './math';
import type { DeckLayout, GzPoint, HullForm, Stability } from './types';

/**
 * Closed transverse outline at station x as [y0, z0, y1, z1, …]: hull, side deck,
 * then either the open cockpit well (floodable, so excluded) or the superstructure.
 * A raised pilothouse counts only up to coachroof height: large windows are not relied on inverted.
 */
function outline(f: HullForm, d: DeckLayout, x: number): Float64Array {
  const half = section(f, x, 16);
  const zs = sheerZ(f, x);
  const bd = half[half.length - 1][0];
  const inWell = x > d.well.x0 && x < d.well.x1;
  const top = structureAt({ ...d, house: null }, x);
  if (inWell) {
    const w = Math.min(d.well.halfWidth, bd * 0.85);
    half.push([w, zs], [w, zs - d.well.depth], [0, zs - d.well.depth]);
  } else if (top && bd > 0.6) {
    const w = Math.min(top.halfWidth, bd - 0.3);
    const edge = zs + d.camber * (1 - w / bd);
    half.push([w, edge], [w * 0.88, zs + top.height], [0, zs + top.height + d.camber]);
  } else {
    half.push([0, zs + d.camber * (bd / (f.beam / 2))]);
  }
  const port = half.slice(1, -1).reverse().map(([y, z]) => [-y, z] as [number, number]);
  return Float64Array.from([...half, ...port].flat());
}

/** Free-to-heave righting-arm curve (trim fixed) by integrating heeled sections. */
export function stability(o: {
  form: HullForm;
  deck: DeckLayout;
  /** Total displaced volume, including the keel. */
  volume: number;
  keel: { volume: number; z: number; halfSpan: number };
  vcg: number;
  gm: number;
  massKg: number;
}): Stability {
  const { form, deck, volume, keel, vcg, massKg } = o;
  const xs = cosineSpace(0, form.loa, 30);
  const polys = xs.map((x) => outline(form, deck, x));

  /** Immersed volume and its transverse moment, water surface at u = h in the heeled frame. */
  const immersed = (cos: number, sin: number, h: number) => {
    let vol = 0;
    let mom = 0;
    let pa = 0;
    let pm = 0;
    for (let i = 0; i < polys.length; i++) {
      const p = polys[i];
      const n = p.length;
      let a = 0;
      let m = 0;
      let e0 = p[n - 2] * cos + p[n - 1] * sin;
      let d0 = h - (-p[n - 2] * sin + p[n - 1] * cos);
      for (let k = 0; k < n; k += 2) {
        const e1 = p[k] * cos + p[k + 1] * sin;
        const d1 = h - (-p[k] * sin + p[k + 1] * cos);
        // Green's theorem: ∮ max(h-u, 0) de is the area below the water surface.
        if (d0 > 0 || d1 > 0) {
          let ea = e0;
          let eb = e1;
          let da = d0;
          let db = d1;
          if (da < 0) {
            ea = e0 + ((e1 - e0) * d0) / (d0 - d1);
            da = 0;
          } else if (db < 0) {
            eb = e0 + ((e1 - e0) * d0) / (d0 - d1);
            db = 0;
          }
          const de = eb - ea;
          a += ((da + db) / 2) * de;
          m += (de * (2 * ea * da + 2 * eb * db + ea * db + eb * da)) / 6;
        }
        e0 = e1;
        d0 = d1;
      }
      if (i > 0) {
        const dx = xs[i] - xs[i - 1];
        vol += ((a + pa) / 2) * dx;
        mom += ((m + pm) / 2) * dx;
      }
      pa = a;
      pm = m;
    }
    const sign = vol < 0 ? -1 : 1;
    const s = clamp((h - keel.z * cos) / (2 * (keel.halfSpan * Math.abs(cos) + 0.15)) + 0.5, 0, 1);
    return { vol: sign * vol + keel.volume * s, mom: sign * mom + keel.volume * s * keel.z * sin };
  };

  const curve: GzPoint[] = [];
  const reach = form.beam + form.freeboard * 2;
  for (let heel = 0; heel <= 180; heel += 5) {
    const cos = Math.cos(rad(heel));
    const sin = Math.sin(rad(heel));
    const h = bisect((v) => immersed(cos, sin, v).vol - volume, -reach, reach, 24);
    const { vol, mom } = immersed(cos, sin, h);
    curve.push({ heel, gz: heel === 0 || heel === 180 ? 0 : mom / vol - vcg * sin });
  }

  const gzMax = curve.reduce((m, p) => (p.gz > m.gz ? p : m), curve[0]);
  let avs = gzMax.gz > 0 ? 180 : 0;
  let areaToAvs = 0;
  for (let i = 1; i < curve.length; i++) {
    const p = curve[i - 1];
    const q = curve[i];
    if (q.heel > gzMax.heel && p.gz > 0 && q.gz <= 0) {
      if (q.heel < 180) avs = p.heel + (p.gz / (p.gz - q.gz)) * (q.heel - p.heel);
      areaToAvs += (p.gz * (avs - p.heel)) / 2;
      break;
    }
    areaToAvs += ((p.gz + q.gz) / 2) * (q.heel - p.heel);
  }
  return { gm: o.gm, kgz: vcg, curve, avs, gzMax, rm30: massKg * 9.81 * gzAt(curve, 30), areaToAvs };
}

export function gzAt(curve: GzPoint[], heel: number): number {
  const i = clamp(Math.floor(heel / 5), 0, curve.length - 2);
  const t = (heel - curve[i].heel) / 5;
  return curve[i].gz + (curve[i + 1].gz - curve[i].gz) * t;
}
