import { expect, it } from 'vitest';
import { COCKPITS, HULLS, LIMITS, RIGS } from './catalog';
import { createDesign, NEUTRAL } from './design';
import type { CockpitId, HullId } from './types';

/** Test helper: every cockpit × hull × rig at one length and three beams. One file per length lets Vitest run them in parallel. */
export function sweep(loa: number) {
  it.each([1.8, 4, 9.5])(`${loa} m × %s m: every combination gives a finite design`, (beam) => {
    for (const cockpit of Object.keys(COCKPITS) as CockpitId[])
      for (const hull of Object.keys(HULLS) as HullId[])
        for (const rig of Object.values(RIGS)) {
          const d = createDesign({ loa, beam, cockpit, masts: rig.masts }, hull, rig.id);
          const values = [d.stability.gm, d.stability.avs, d.rig.area, d.lead, d.mass.total, ...Object.values(d.ratios)];
          if (!values.every(Number.isFinite)) throw new Error(`${loa}×${beam} ${cockpit} ${hull} ${rig.id}: ${values}`);
          expect(d.rig.masts.every((m) => m.foot >= 0)).toBe(true);
        }
    // Corners of the shape settings.
    for (const cockpit of Object.keys(COCKPITS) as CockpitId[])
      for (const hull of Object.keys(HULLS) as HullId[])
        for (const stern of LIMITS.stern)
          for (const square of LIMITS.square) {
            const d = createDesign({ loa, beam, cockpit, masts: 1 }, hull, 'fractional', NEUTRAL, { stern, square, spreaders: LIMITS.spreaders[1] });
            const values = [d.stability.gm, d.stability.avs, d.lead, d.mass.total, d.deck.well.halfWidth, ...Object.values(d.ratios)];
            if (!values.every(Number.isFinite) || d.deck.well.halfWidth <= 0) throw new Error(`${loa}×${beam} ${cockpit} ${hull} stern ${stern} square ${square}: ${values}`);
          }
  }, 30000);
}
