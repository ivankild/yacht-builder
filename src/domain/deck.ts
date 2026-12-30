import { deckY, sheerZ } from './hull';
import { clamp } from './math';
import type { CockpitId, DeckLayout, HelmId, HullForm } from './types';

/** Cockpit well, coachroof and helm positions. Human-scale items stay human-scale as LOA grows. */
export function deckLayout(cockpit: CockpitId, helm: HelmId, f: HullForm): DeckLayout {
  const L = f.loa;
  const B = f.beam;
  const inside = (x: number, k: number) => deckY(f, x) * k;
  const well = (x0: number, x1: number, halfWidth: number, openTransom: boolean) => ({
    x0,
    x1,
    halfWidth: Math.min(halfWidth, inside(x0, 0.75), inside(x1, 0.82)),
    depth: clamp(sheerZ(f, (x0 + x1) / 2) - 0.2, 0.2, 0.5),
    openTransom,
  });
  const roofHeight = clamp(0.036 * L, 0.26, 0.6);
  const roofHalf = 0.29 * B;
  const camber = 0.03 * B;
  const base = { aftCabin: null, house: null, helm, camber };
  /** Pedestals near the aft end of the well; a tiller needs none. */
  const wheels = (w: DeckLayout['well']): DeckLayout['wheels'] => {
    const x = w.x1 - (w.openTransom ? 1.05 : 0.65);
    if (helm === 'tiller') return [];
    return helm === 'wheel' ? [{ x, y: 0 }] : [-1, 1].map((s) => ({ x, y: s * w.halfWidth * 0.64 }));
  };

  switch (cockpit) {
    case 'aft': {
      const len = clamp(0.2 * L, 1.7, 3.2);
      const w = well(L * 0.945 - len, L * 0.945, 0.27 * B, false);
      return {
        ...base,
        well: w,
        roof: { x0: 0.31 * L, x1: w.x0, halfWidth: roofHalf, height: roofHeight },
        wheels: wheels(w),
      };
    }
    case 'twin': {
      const len = clamp(0.26 * L, 1.9, 4.6);
      const w = well(L - len, L, 0.37 * B, true);
      return {
        ...base,
        well: w,
        roof: { x0: 0.31 * L, x1: w.x0, halfWidth: roofHalf, height: roofHeight },
        wheels: wheels(w),
      };
    }
    case 'racing': {
      const len = 0.34 * L;
      const w = well(L - len, L, 0.34 * B, true);
      return {
        ...base,
        well: w,
        roof: { x0: 0.36 * L, x1: w.x0, halfWidth: roofHalf * 0.85, height: roofHeight * 0.55 },
        wheels: wheels(w),
      };
    }
    case 'centre': {
      const len = clamp(0.165 * L, 1.7, 3.2);
      const w = well(0.53 * L, 0.53 * L + len, 0.25 * B, false);
      return {
        ...base,
        well: w,
        roof: { x0: 0.29 * L, x1: w.x0, halfWidth: roofHalf, height: roofHeight },
        aftCabin: { x0: w.x1, x1: 0.9 * L, halfWidth: Math.min(roofHalf, inside(0.9 * L, 0.7)), height: roofHeight * 0.85 },
        wheels: wheels(w),
      };
    }
    case 'pilothouse': {
      const len = clamp(0.18 * L, 1.7, 3);
      const w = well(L * 0.955 - len, L * 0.955, 0.28 * B, false);
      return {
        ...base,
        well: w,
        roof: { x0: 0.3 * L, x1: w.x0, halfWidth: roofHalf, height: roofHeight },
        house: { x0: Math.max(0.45 * L, w.x0 - 0.27 * L), x1: w.x0 + 0.35, halfWidth: roofHalf * 0.94, height: roofHeight + clamp(0.045 * L, 0.35, 0.75) },
        wheels: wheels(w),
      };
    }
  }
}

/** Forward end of the tiller: long enough to be steered from inside the well. */
export function tillerTip(d: DeckLayout, stockX: number, loa: number): number {
  return Math.min(Math.max(stockX - clamp(0.12 * loa, 0.9, 1.5), d.well.x0 + 0.35), d.well.x1 - 0.7);
}

/** Highest fixed structure above the deck edge at x (coachroof, aft cabin or house). */
export function structureAt(d: DeckLayout, x: number): { halfWidth: number; height: number } | null {
  for (const s of [d.house, d.roof, d.aftCabin]) if (s && x >= s.x0 && x <= s.x1) return s;
  return null;
}
