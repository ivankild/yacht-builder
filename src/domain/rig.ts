import { LIMITS } from './catalog';
import { structureAt } from './deck';
import { sheerZ } from './hull';
import { bisect, clamp, polygonProps } from './math';
import type { RigDims } from './presets';
import type { DeckLayout, HullForm, HullSpec, Mast, Pt, Rig, RigDetail, RigSpec, Sail } from './types';

interface MastPlan {
  name: string;
  /** Step position, fraction of LOA. */
  at: number;
  /** Hoist relative to the principal mast. */
  ratio: number;
  /** Boomed sail on this mast? */
  boomed: boolean;
}

interface RigPlan {
  masts: MastPlan[];
  /** Index of the principal mast. */
  principal: number;
  /** Forestay attachment as a fraction of masthead height above the sheer. */
  stay: number;
  /** Mainsail luff / foot. */
  aspect: number;
  backstay: boolean;
  staysail?: boolean;
}

const one = (name: string, at: number, ratio = 1, boomed = true): MastPlan => ({ name, at, ratio, boomed });

const PLANS: Record<RigSpec['id'], RigPlan> = {
  fractional: { masts: [one('Mast', 0.375)], principal: 0, stay: 0.89, aspect: 2.85, backstay: true },
  masthead: { masts: [one('Mast', 0.4)], principal: 0, stay: 1, aspect: 3.1, backstay: true },
  cutter: { masts: [one('Mast', 0.42)], principal: 0, stay: 1, aspect: 3, backstay: true, staysail: true },
  ketch: { masts: [one('Main', 0.35), one('Mizzen', 0.75, 0.68)], principal: 0, stay: 1, aspect: 2.9, backstay: false },
  yawl: { masts: [one('Main', 0.38), one('Mizzen', 0.93, 0.42)], principal: 0, stay: 1, aspect: 2.9, backstay: false },
  schooner: { masts: [one('Fore', 0.27, 0.86), one('Main', 0.55)], principal: 1, stay: 1, aspect: 2.7, backstay: true },
  // Mast places and heights follow the sail plans of the two three-masters in presets.ts.
  schooner3: { masts: [one('Fore', 0.24, 0.92), one('Main', 0.5), one('Mizzen', 0.79, 0.82)], principal: 1, stay: 1, aspect: 3.4, backstay: false },
  staysail3: { masts: [one('Fore', 0.21, 1, false), one('Main', 0.44, 1, false), one('Mizzen', 0.67)], principal: 2, stay: 1, aspect: 2.9, backstay: false },
};

export const tallest = (masts: Mast[]) => masts.reduce((a, b) => (b.zTop > a.zTop ? b : a));

/** Upper end of the cap shrouds. */
export const houndsZ = (rig: Pick<Rig, 'spec'>, m: Mast) => m.zDeck + (m.zTop - m.zDeck) * (rig.spec.id === 'fractional' ? 0.9 : 0.985);

/** Spreader heights from the deck up. */
export function spreaderLevels(rig: Pick<Rig, 'spec'>, m: Mast): number[] {
  const n = m.spreaders;
  const span = houndsZ(rig, m) - m.zDeck;
  const step = span / (n + 1);
  return Array.from({ length: n }, (_, i) => m.zDeck + step * (i + 1));
}

/** Longest stretch of any mast between deck, spreaders and shroud top. */
export function longestPanel(rig: Pick<Rig, 'spec' | 'masts'>): number {
  return Math.max(...rig.masts.flatMap((m) => {
    const at = [m.zDeck, ...spreaderLevels(rig, m), houndsZ(rig, m)];
    return at.slice(1).map((z, i) => z - at[i]);
  }));
}

/** Half length of spreader pair `i` (0 = lowest) for shrouds landing `chain` from the centreline. */
export const spreaderReach = (chain: number, i: number) => chain * Math.max(0.8 - 0.12 * i, 0.2);

/** Usual spreader pairs for a mast of this height above deck: no panel over 6.2 m, which fits the modern boats in presets.ts, up to the most the app offers. */
export const usualSpreaders = (height: number) => clamp(Math.ceil(height / 6.2) - 1, 1, LIMITS.spreaders[1]);

/** Puts spreaders on the masts: a boat's `own` counts, or the usual ones, scaled to `chosen` pairs on the tallest mast. */
export function setSpreaders(rig: Rig, own: number[] | null, chosen: number | null): Rig {
  const base = own ?? rig.masts.map((m) => m.spreaders);
  const main = base[rig.masts.indexOf(tallest(rig.masts))];
  const masts = rig.masts.map((m, i) => {
    const spreaders = chosen === null ? base[i] : main ? Math.round((base[i] * chosen) / main) : chosen;
    return { ...m, spreaders, weightK: weightFactor(base[i], spreaders) };
  });
  return { ...rig, usualSpreaders: main, masts };
}

/**
 * Rough weight of a mast with `n` spreader pairs relative to the same one with `base`: half the rig weight is
 * taken as mast wall that follows the root of the panel length, and each extra pair adds 3 % in fittings and wire.
 */
const weightFactor = (base: number, n: number) => 0.5 + 0.5 * Math.sqrt((base + 1) / (n + 1)) + 0.03 * (n - base);

/** Boom height above the sheer: headroom over the cockpit, more over raised structures. */
function boomHeight(f: HullForm, d: DeckLayout): number {
  const structure = Math.max(d.roof.height, d.house?.height ?? 0) + d.camber + 0.35;
  return Math.max(0.6 + 0.07 * f.loa, structure);
}

/** Masts never step in the cockpit: move to the nearer end of the well. */
function clearOfWell(x: number, d: DeckLayout, loa: number): number {
  const lo = d.well.x0 - 0.35;
  const hi = d.well.x1 + 0.35;
  if (x <= lo || x >= hi) return x;
  return hi > loa * 0.97 || x - lo < hi - x ? lo : hi;
}

/**
 * Sizes a sail plan of the requested type so that the reference area
 * (Σ P·E/2 + I·J/2) equals `targetArea`, then applies the mast-height tuning.
 * With published `dims` those are used as they are and nothing is solved.
 * `detail` adds a particular boat's bowsprit.
 */
export function buildRig(spec: RigSpec, hull: HullSpec, f: HullForm, d: DeckLayout, targetArea: number, mastTune: number, mastShift = 0, dims: RigDims | null = null, aspectK = 1, detail: RigDetail = {}): Rig {
  const plan = PLANS[spec.id];
  const L = f.loa;
  // On a masthead rig the boom height follows from I and P.
  const bas = dims && plan.stay === 1 ? Math.max(0.5, dims.I - dims.P) : boomHeight(f, d);
  const rake = hull.id === 'performance' ? 0.035 : 0.018;
  const stayX = detail.bowsprit ? -detail.bowsprit : 0.015 * L;
  const stayZ = sheerZ(f, stayX);
  const steps = plan.masts.map((m, i) => (dims && i === 0 ? stayX + dims.J : spec.id === 'yawl' && m.name === 'Mizzen' ? clamp(d.well.x1 + 0.25, m.at * L, 0.975 * L) : clearOfWell(m.at * L + mastShift, d, L)));

  const layout = (p: number, tune: number) => {
    let limited = false;
    const masts: Mast[] = plan.masts.map((m, i) => {
      const x = steps[i];
      const zs = sheerZ(f, x);
      const top = structureAt(d, x);
      const own = dims && (i === 0 ? dims : dims.mizzen);
      const hoist = (own ? own.P : p * m.ratio) * tune;
      const zBoom = zs + bas;
      const next = steps[i + 1];
      // Masts crowded together by the cockpit of a very small boat still get a token boom.
      const room = next !== undefined ? Math.max(next - x - 0.4, 0.2) : plan.backstay && hull.id !== 'performance' ? L - 0.25 - x : L * 1.04 - x;
      const want = (p * m.ratio) / (plan.aspect * hull.aspect * aspectK);
      const cap = m.name === 'Mizzen' && spec.masts === 2 ? L * 1.1 - x : room;
      if (!own && m.boomed && want > cap * 1.08) limited = true;
      return {
        name: m.name,
        x,
        zDeck: zs + (top ? top.height + d.camber : d.camber),
        zBoom,
        zTop: Math.max(zBoom + hoist, dims && i === 0 ? zs + dims.I + dims.P * (tune - 1) : 0),
        rake,
        hoist,
        foot: own ? own.E : m.boomed ? Math.min(want, cap) : 0,
        spreaders: 0,
        weightK: 1,
        forestay: [],
      };
    });
    for (const m of masts) m.spreaders = usualSpreaders(m.zTop - m.zDeck);
    const on = (m: Mast, z: number): Pt => ({ x: m.x + (z - m.zDeck) * m.rake, z });

    const sails: Sail[] = [];
    const add = (id: string, name: string, kind: Sail['kind'], tri: [Pt, Pt, Pt], reference = true) => {
      const { area, u, v } = polygonProps(tri.map((q) => [q.x, q.z] as const));
      sails.push({ id, name, kind, tri, area, ce: { x: u, z: v }, reference });
    };

    // Foretriangle on the foremost mast.
    const fore = masts[0];
    const zs = sheerZ(f, fore.x);
    const I = dims ? dims.I + dims.P * (tune - 1) : (fore.zTop - zs) * plan.stay;
    const J = fore.x - stayX;
    const head = on(fore, zs + I);
    const tack = { x: stayX, z: stayZ };
    masts[0].forestay = [tack, head];
    add('jib', plan.staysail ? 'Yankee' : 'Jib', 'jib', [{ x: stayX, z: zs }, on(fore, zs), head]);
    if (plan.staysail) {
      const sx = stayX + J * 0.42;
      const sh = on(fore, zs + I * 0.66);
      add('staysail', 'Staysail', 'staysail', [{ x: sx, z: sheerZ(f, sx) + 0.1 }, on(fore, zs + 0.6), sh], false);
    }
    masts.forEach((m, i) => {
      if (plan.masts[i].boomed) {
        const t = on(m, m.zBoom);
        add(`main${i}`, masts.length === 1 ? 'Mainsail' : m.name === 'Main' ? 'Mainsail' : m.name === 'Fore' ? 'Foresail' : 'Mizzen', 'main', [t, { x: t.x + m.foot, z: t.z }, on(m, m.zBoom + m.hoist)]);
      } else if (i < masts.length - 1) {
        const n = masts[i + 1];
        const foot = { x: m.x + 0.35, z: m.zDeck + 0.25 };
        const h = on(n, n.zDeck + (n.zTop - n.zDeck) * 0.93);
        n.forestay = [foot, h];
        add(`stay${i}`, `${n.name} staysail`, 'staysail', [foot, { x: n.x - 0.25, z: n.zBoom }, h]);
      }
    });
    const ref = sails.filter((s) => s.reference);
    const area = ref.reduce((s, q) => s + q.area, 0);
    return {
      masts,
      sails,
      area,
      limited,
      I,
      J,
      ce: { x: ref.reduce((s, q) => s + q.area * q.ce.x, 0) / area, z: ref.reduce((s, q) => s + q.area * q.ce.z, 0) / area },
    };
  };

  const p = dims ? dims.P : bisect((v) => layout(v, 1).area - targetArea, 1.5, 3 * L);
  const r = layout(p, mastTune);
  const principal = r.masts[plan.principal];
  return {
    spec,
    masts: r.masts,
    sails: r.sails,
    area: r.area,
    ce: r.ce,
    P: principal.hoist,
    E: principal.foot,
    I: r.I,
    J: r.J,
    airDraft: Math.max(...r.masts.map((m) => m.zTop)) + 0.35,
    targetArea,
    boomLimited: r.limited,
    usualSpreaders: tallest(r.masts).spreaders,
    backstay: plan.backstay,
  };
}
