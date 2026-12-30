import { profileZ, sheerZ } from './hull';
import { bisect, clamp, polygonProps } from './math';
import type { Appendages, HullForm, HullSpec, Hydrostatics, Pt } from './types';

const props = (p: Pt[]) => {
  const r = polygonProps(p.map((q) => [q.x, q.z] as const));
  return { area: r.area, x: r.u, z: r.v };
};
export const profileProps = props;

/** The part of a profile polygon below the design waterline. */
const immersed = (p: Pt[]): Pt[] =>
  p.flatMap((a, i) => {
    const b = p[(i + 1) % p.length];
    const out = a.z <= 0 ? [a] : [];
    if (a.z > 0 !== b.z > 0) out.push({ x: a.x + ((b.x - a.x) * a.z) / (a.z - b.z), z: 0 });
    return out;
  });

/** Points along the canoe body bottom from a to b, nudged up so the joint is watertight on screen. */
const along = (f: HullForm, a: number, b: number, n = 8): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const x = a + ((b - a) * i) / n;
    return { x, z: profileZ(f, x) };
  });

/** Keel and rudder. `shift` moves the keel fore and aft to trim the helm balance. */
export function appendages(f: HullForm, h: Hydrostatics, spec: HullSpec, draft: number, ballast: number, shift: number): Appendages {
  const L = h.lwl;
  const T = Math.max(draft, f.tc + 0.2);
  const at = (u: number) => h.xFwd + u * L;
  const bottom = (x: number) => profileZ(f, x);

  /** Trapezoidal fin hung from the hull between two root points. */
  const fin = (xLead: number, root: number, tip: number, sweep: number, depth: number): Pt[] => [
    ...along(f, xLead, xLead + root),
    { x: xLead + sweep + tip, z: -depth },
    { x: xLead + sweep, z: -depth },
  ];

  // Sternpost of a long keel: a full stern pushes it aft, to where the hull leaves room for a rudder.
  let post = 0.86;
  while (post < 0.97 && -bottom(at(post)) > 0.35 * T) post += 0.01;

  let keel: Pt[];
  let board: Pt[] | null = null;
  let bulb: Appendages['bulb'] = null;
  let thickness: number;
  let ballastAt: number;
  const bulbOf = (mass: number, cx: number, slender: number) => {
    // Ellipsoid of lead: V = π/6·d²·l with l = slender·d
    const d = Math.cbrt((mass / 11000) * (6 / Math.PI) / slender);
    return { cx, cz: -T + d / 2, length: slender * d, diameter: d };
  };

  switch (spec.keel) {
    case 'long': {
      const a = at(0.16) + shift;
      const b = at(post) + shift;
      keel = [
        ...along(f, a, b, 16),
        { x: at(post - 0.06) + shift, z: -T },
        { x: at(0.52) + shift, z: -T * 0.95 },
        { x: at(0.36) + shift, z: -f.tc - (T - f.tc) * 0.68 },
        { x: at(0.25) + shift, z: -f.tc - (T - f.tc) * 0.24 },
      ];
      thickness = 0.026 * L;
      ballastAt = 0.62;
      break;
    }
    case 'fin': {
      const root = 0.3 * L;
      keel = fin(at(0.37) + shift, root, root * 0.68, root * 0.24, T);
      thickness = 0.022 * L;
      ballastAt = 0.56;
      break;
    }
    case 'finBulb': {
      const root = 0.165 * L;
      keel = fin(at(0.43) + shift, root, root * 0.72, root * 0.2, T);
      bulb = bulbOf(ballast * 0.5, at(0.43) + shift + root * 0.62, 5.5);
      thickness = 0.13 * root;
      ballastAt = 0.74;
      break;
    }
    case 'tBulb': {
      const root = 0.092 * L;
      keel = fin(at(0.46) + shift, root, root * 0.86, root * 0.08, T - 0.05);
      bulb = bulbOf(ballast * 0.82, at(0.46) + shift + root * 0.56, 7);
      thickness = 0.14 * root;
      ballastAt = 0.89;
      break;
    }
    case 'stubBoard': {
      const root = 0.34 * L;
      const x0 = at(0.34) + shift;
      keel = fin(x0, root, root * 0.86, root * 0.08, T);
      const down = clamp(0.21 * L, T + 0.4, 4);
      const c = 0.1 * L;
      board = [
        { x: x0 + root * 0.3, z: -T },
        { x: x0 + root * 0.3 + c, z: -T },
        { x: x0 + root * 0.42 + c, z: -down },
        { x: x0 + root * 0.42 + c * 0.35, z: -down },
      ];
      thickness = 0.03 * L;
      ballastAt = 0.55;
      break;
    }
  }

  // Rudder: about 10 % of the lateral area rule, sized on LWL·T.
  const deep = Math.max(T, 0.15 * L);
  const area = (spec.rudder === 'keelHung' ? 0.025 : 0.0125) * L * deep;
  let rudder: Pt[];
  let skeg: Pt[] | null = null;
  let rudderY = [0];
  let stockX: number;
  if (spec.rudder === 'keelHung') {
    const topX = at(post) + shift;
    const footX = at(post - 0.06) + shift;
    // The stock follows the sloping sternpost up to deck level.
    const slope = (topX - footX) / (T + bottom(topX));
    stockX = Math.min(topX + slope * (sheerZ(f, topX) - bottom(topX)), f.loa * 0.95);
    const blade = (c: number): Pt[] => [
      { x: topX, z: bottom(topX) },
      { x: topX + c * 0.7, z: bottom(topX + c * 0.7) },
      { x: footX + c * 1.35, z: -T * 0.72 },
      { x: footX + c * 0.9, z: -T * 0.98 },
      { x: footX, z: -T },
    ];
    rudder = blade(bisect((c) => props(immersed(blade(c))).area - area, 0, 0.12 * L));
  } else if (spec.rudder === 'outboard') {
    // Hung on the transom, head above the deck so the tiller clears it.
    const x0 = f.loa + 0.03;
    const tipZ = clamp(T * 0.78, f.tc + 0.25, Math.max(T, f.tc + 0.25));
    const c = clamp(area / tipZ, 0.035 * L, 0.085 * L);
    const head = sheerZ(f, f.loa) + 0.12;
    stockX = x0;
    rudder = [
      { x: x0, z: head },
      { x: x0 + c * 0.5, z: head },
      { x: x0 + c * 0.95, z: 0.1 },
      { x: x0 + c, z: -tipZ * 0.5 },
      { x: x0 + c * 0.85, z: -tipZ },
      { x: x0 + c * 0.2, z: -tipZ },
    ];
  } else {
    const twin = spec.rudder === 'twin';
    const x0 = at(spec.rudder === 'skeg' ? 0.9 : 0.915);
    const tipZ = spec.keel === 'stubBoard' ? T * 1.02 : clamp(T * (twin ? 0.72 : 0.82), f.tc + 0.3, T);
    const span = tipZ + bottom(x0);
    const c = clamp(area / span, 0.028 * L, 0.075 * L) * (twin ? 0.85 : 1);
    stockX = x0 + c * 0.25;
    rudder = [
      { x: x0, z: bottom(x0) },
      { x: x0 + c * 1.1, z: bottom(Math.min(x0 + c * 1.1, f.loa)) },
      { x: x0 + c * 1.12, z: -tipZ },
      { x: x0 + c * 0.32, z: -tipZ },
    ];
    if (spec.rudder === 'skeg') {
      const s0 = x0 - c * 0.9;
      skeg = [...along(f, s0, x0, 4), { x: x0 + c * 0.22, z: -tipZ * 0.8 }, { x: x0 - c * 0.05, z: -tipZ * 0.8 }];
    }
    if (twin) rudderY = [-1, 1].map((s) => s * f.beam * 0.27);
  }

  const k = props(keel);
  const blade = props(immersed(rudder)).area * rudderY.length;
  const bulbVolume = bulb ? (Math.PI / 6) * bulb.diameter ** 2 * bulb.length : 0;
  const finVolume = k.area * thickness * 0.68;
  const span = T - f.tc;
  return {
    keel,
    board,
    bulb,
    rudder,
    skeg,
    rudderY,
    stockX,
    keelThickness: thickness,
    keelVolume: finVolume + bulbVolume,
    keelCentroidZ: (k.z * finVolume + (bulb ? bulb.cz : 0) * bulbVolume) / (finVolume + bulbVolume),
    keelHalfSpan: span / 2,
    ballastZ: -f.tc - span * ballastAt,
    draft: T,
    draftBoardDown: board ? -board[2].z : null,
    keelWetted: 2 * k.area + 2 * blade + (bulb ? Math.PI * bulb.diameter * bulb.length * 0.8 : 0),
    rudderArea: blade,
  };
}

/** Centre of lateral resistance: centroid of the immersed profile (hull + keel + board + rudder). */
export function lateralPlane(f: HullForm, h: Hydrostatics, a: Appendages): Pt & { area: number } {
  const hull = Array.from({ length: 41 }, (_, i) => {
    const x = h.xFwd + (h.lwl * i) / 40;
    return { x, z: Math.min(0, profileZ(f, x)) };
  });
  const parts = [hull, a.keel, immersed(a.rudder), a.board, a.skeg].filter((p): p is Pt[] => p !== null).map(props);
  const area = parts.reduce((s, p) => s + p.area, 0);
  return {
    area,
    x: parts.reduce((s, p) => s + p.x * p.area, 0) / area,
    z: parts.reduce((s, p) => s + p.z * p.area, 0) / area,
  };
}
