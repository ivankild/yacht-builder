import { describe, expect, it } from 'vitest';
import { COCKPITS, HULLS, RIGS } from './catalog';
import { runChecks } from './checks';
import { createDesign, NEUTRAL, RHO, typicalBeam } from './design';
import { buttockZ, deckY, fullness, halfBreadth, profileZ, sheerZ } from './hull';
import { polygonProps } from './math';
import { spreaderLevels } from './rig';
import { offsetsCsv } from './offsets';
import { suggestHulls, suggestRigs } from './suggest';
import { makeFormat } from './units';
import type { Brief, CockpitId, HullId, MastCount } from './types';

const hullIds = Object.keys(HULLS) as HullId[];
const brief = (loa: number, hull: HullId, over: Partial<Brief> = {}): Brief => ({
  loa,
  beam: typicalBeam(HULLS[hull], loa),
  cockpit: 'aft',
  masts: 1,
  ...over,
});

describe('hull surface', () => {
  it.each(hullIds)('%s: closes at the deck edge and the profile', (id) => {
    const { form } = createDesign(brief(12, id), id, 'masthead');
    for (const x of [1, 4, 7, 10, 11.9]) {
      expect(halfBreadth(form, x, sheerZ(form, x))).toBeCloseTo(deckY(form, x), 6);
      expect(halfBreadth(form, x, profileZ(form, x))).toBe(0);
    }
    expect(Math.max(...Array.from({ length: 200 }, (_, i) => 2 * deckY(form, (i / 199) * 12)))).toBeCloseTo(form.beam, 2);
  });

  it('buttock height inverts half breadth', () => {
    const { form } = createDesign(brief(12, 'cruiser'), 'cruiser', 'fractional');
    const y = halfBreadth(form, 6, -0.2);
    expect(buttockZ(form, 6, y)).toBeCloseTo(-0.2, 6);
  });
});

describe('hydrostatics and stability', () => {
  it.each(hullIds)('%s: floats at its design displacement', (id) => {
    const d = createDesign(brief(13, id), id, 'masthead');
    const displaced = (d.hydro.volume + d.app.keelVolume) * RHO;
    expect(Math.abs(displaced / d.mass.total - 1)).toBeLessThan(0.01);
  });

  // GM comes from waterplane inertia, GZ from heeled-section integration: two independent routes.
  it.each(hullIds)('%s: initial GZ slope agrees with GM', (id) => {
    const d = createDesign(brief(12, id), id, 'masthead');
    const slope = d.stability.curve[1].gz / Math.sin((5 * Math.PI) / 180);
    expect(Math.abs(slope / d.stability.gm - 1)).toBeLessThan(0.08);
  });

  it('more ballast and more draft both raise the vanishing angle', () => {
    const avs = (t = {}) => createDesign(brief(12, 'cruiser'), 'cruiser', 'fractional', { ...NEUTRAL, ...t }).stability.avs;
    expect(avs({ ballast: 1.2 })).toBeGreaterThan(avs());
    expect(avs({ draft: 1.2 })).toBeGreaterThan(avs());
  });

  it('does not credit a raised pilothouse with extra stability', () => {
    const avs = (cockpit: CockpitId) => createDesign(brief(13, 'bluewater', { cockpit }), 'bluewater', 'cutter').stability.avs;
    expect(avs('pilothouse')).toBeLessThanOrEqual(avs('aft') + 1);
  });

  it('polygon centroid is orientation independent', () => {
    const p = [[0, 0], [2, 0], [2, 1], [0, 1]] as const;
    expect(polygonProps(p)).toEqual(polygonProps([...p].reverse()));
    expect(polygonProps(p)).toEqual({ area: 2, u: 1, v: 0.5 });
  });
});

describe('typical 40 ft production cruiser', () => {
  const d = createDesign({ loa: 12, beam: 4.15, cockpit: 'twin', masts: 1 }, 'cruiser', 'fractional');
  it('lands near published boats of that size', () => {
    expect(d.mass.total).toBeGreaterThan(7500);
    expect(d.mass.total).toBeLessThan(10000);
    expect(d.app.draft).toBeCloseTo(2.1, 0);
    expect(d.rig.area).toBeGreaterThan(68);
    expect(d.rig.area).toBeLessThan(88);
    expect(d.rig.airDraft).toBeGreaterThan(17);
    expect(d.rig.airDraft).toBeLessThan(20.5);
    expect(d.stability.avs).toBeGreaterThan(110);
    expect(d.stability.avs).toBeLessThan(135);
  });
});

describe('rig', () => {
  it('meets the target sail area and mast tuning only changes height', () => {
    const b = brief(14, 'bluewater', { masts: 2 });
    const base = createDesign(b, 'bluewater', 'ketch');
    expect(base.rig.area).toBeCloseTo(base.rig.targetArea, 1);
    const tall = createDesign(b, 'bluewater', 'ketch', { ...NEUTRAL, mast: 1.1 });
    expect(tall.rig.P / base.rig.P).toBeCloseTo(1.1, 5);
    expect(tall.ratios.dellenbaugh).toBeGreaterThan(base.ratios.dellenbaugh);
  });

  it('never steps a boomed mast into the next one or into the cockpit', () => {
    const cockpits = Object.keys(COCKPITS) as CockpitId[];
    for (const rig of Object.values(RIGS)) for (const cockpit of cockpits) for (const loa of [10, 15, 26]) {
      const d = createDesign(brief(loa, 'bluewater', { masts: rig.masts, cockpit }), 'bluewater', rig.id);
      // A yawl with an open transom is impossible and is reported by a check instead.
      if (rig.id === 'yawl' && d.deck.well.openTransom) {
        expect(runChecks(d, makeFormat('metric')).some((c) => c.id === 'mizzen' && c.level === 'fail')).toBe(true);
        continue;
      }
      d.rig.masts.forEach((m, i) => {
        const next = d.rig.masts[i + 1];
        if (next) expect(m.x + m.foot).toBeLessThan(next.x);
        expect(m.x > d.deck.well.x0 && m.x < d.deck.well.x1).toBe(false);
      });
    }
  });

  it('wind limits rise with every reef', () => {
    const { reefs } = createDesign(brief(12, 'cruiser'), 'cruiser', 'fractional');
    for (let i = 1; i < reefs.length; i++) expect(reefs[i].awsLimit).toBeGreaterThan(reefs[i - 1].awsLimit);
  });
});

describe('shape settings', () => {
  const b = brief(12, 'cruiser');
  const make = (o = {}) => createDesign(b, 'cruiser', 'fractional', NEUTRAL, o);

  it('measures squareness against known shapes', () => {
    expect(fullness({ a: 1, b: 1 })).toBeCloseTo(0.5, 3);
    expect(fullness({ a: 2, b: 2 })).toBeCloseTo(Math.PI / 4, 3);
  });
  it.each(hullIds)('%s: gives exactly the stern width and squareness asked for, at the same weight', (id) => {
    const base = createDesign(brief(12, id), id, 'masthead');
    for (const stern of [0.1, 0.5, 1]) for (const square of [0.6, 0.78, 0.95]) {
      const d = createDesign(brief(12, id), id, 'masthead', NEUTRAL, { stern, square });
      expect((2 * deckY(d.form, 12)) / d.form.beam).toBeCloseTo(stern, 6);
      expect(fullness(d.form.mid)).toBeCloseTo(square, 4);
      expect(Math.abs(d.mass.total / base.mass.total - 1)).toBeLessThan(0.01);
      expect(Math.abs(d.hydro.lwl / base.hydro.lwl - 1)).toBeLessThan(0.05); // overhangs run out at the extremes
      // A stub keel cannot hide a deep V-shaped body, so the shoal hull may draw more.
      if (id !== 'shoal') expect(Math.abs(d.app.draft / base.app.draft - 1)).toBeLessThan(0.01);
      expect(Math.abs(((d.hydro.volume + d.app.keelVolume) * RHO) / d.mass.total - 1)).toBeLessThan(0.01);
      expect(d.stability.avs).toBeGreaterThan(60);
    }
  });
  it('a squarer or wider-sterned hull is stiffer and draws less in the canoe body', () => {
    expect(make({ square: 0.92 }).stability.gm).toBeGreaterThan(make({ square: 0.7 }).stability.gm);
    expect(make({ square: 0.92 }).form.tc).toBeLessThan(make({ square: 0.7 }).form.tc);
    expect(make({ stern: 0.95 }).stability.gm).toBeGreaterThan(make({ stern: 0.4 }).stability.gm);
  });
  it('sets the spreaders asked for, evenly up the mast, and more of them make a lighter rig', () => {
    for (const n of [0, 1, 4, 6]) {
      const { rig } = make({ spreaders: n });
      const levels = spreaderLevels(rig, rig.masts[0]);
      expect(levels).toHaveLength(n);
      for (const z of levels) expect(z > rig.masts[0].zDeck && z < rig.masts[0].zTop).toBe(true);
    }
    expect(make({ spreaders: 3 }).mass.rig).toBeLessThan(make({ spreaders: 1 }).mass.rig);
    expect(make().rig.masts[0].weightK).toBe(1);
    expect(runChecks(make({ spreaders: 0 }), makeFormat('metric')).some((c) => c.id === 'spreaders' && c.level === 'warn')).toBe(true);
  });
  it('scales the smaller mast along with the main one', () => {
    const { masts } = createDesign(brief(16, 'bluewater', { masts: 2 }), 'bluewater', 'ketch', NEUTRAL, { spreaders: 4 }).rig;
    expect(masts[0].spreaders).toBe(4);
    expect(masts[1].spreaders).toBeLessThanOrEqual(4);
    expect(masts[1].spreaders).toBeGreaterThan(0);
  });
});

describe('suggestions', () => {
  it('ranks sensible hulls first', () => {
    expect(suggestHulls({ loa: 12, beam: 4.15, cockpit: 'twin', masts: 1 })[0].spec.id).toBe('cruiser');
    expect(suggestHulls({ loa: 10, beam: 2.9, cockpit: 'aft', masts: 1 })[0].spec.id).toBe('classic');
    expect(suggestHulls({ loa: 12, beam: 4, cockpit: 'racing', masts: 1 })[0].spec.id).toBe('performance');
    expect(suggestHulls({ loa: 16, beam: 4.6, cockpit: 'centre', masts: 2 })[0].spec.id).toBe('bluewater');
  });
  it('only offers rigs with the requested masts', () => {
    for (const masts of [1, 2, 3] as MastCount[]) {
      const rigs = suggestRigs(brief(24, 'bluewater', { masts }), 'bluewater');
      expect(rigs.length).toBeGreaterThan(1);
      expect(rigs.every((r) => r.spec.masts === masts)).toBe(true);
    }
  });
});

it('exports a rectangular table of offsets', () => {
  const rows = offsetsCsv(createDesign(brief(12, 'classic'), 'classic', 'masthead')).trim().split('\n').map((r) => r.split(',').length);
  expect(new Set(rows).size).toBe(1);
});
