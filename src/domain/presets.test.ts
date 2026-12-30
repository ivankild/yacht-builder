import { describe, expect, it } from 'vitest';
import { runChecks } from './checks';
import { createDesign, NEUTRAL, publishedArea, type Options } from './design';
import { fullness, profileZ, sheerZ } from './hull';
import { PRESETS, type Preset } from './presets';
import { usualSpreaders } from './rig';
import type { Brief, HelmId, RudderId } from './types';
import { makeFormat } from './units';

const briefOf = (p: Preset): Brief => ({ loa: p.loa, beam: p.beam, cockpit: p.cockpit, masts: p.masts });
const build = (p: Preset, o: Options = {}, brief = briefOf(p)) => createDesign(brief, p.hull, p.rig, NEUTRAL, { preset: p, ...o });
const fmt = makeFormat('metric');

describe.each(PRESETS)('$id', (p) => {
  const d = build(p);
  it('reproduces the published figures', () => {
    expect(d.mass.total).toBeCloseTo(p.displacement, 0);
    expect(d.mass.ballast).toBeCloseTo(p.ballast, 0);
    expect(d.app.draft).toBeCloseTo(p.draft, 2);
    expect(Math.abs(d.hydro.lwl / p.lwl - 1)).toBeLessThan(0.01);
    expect(Math.abs(d.rig.area / publishedArea(p) - 1)).toBeLessThan(0.02);
    if ('area' in p.sails && p.sails.air) expect(Math.abs(d.rig.airDraft / p.sails.air - 1)).toBeLessThan(0.03);
    // The hull closes below the deck edge right to the stern.
    expect(profileZ(d.form, p.loa)).toBeLessThan(sheerZ(d.form, p.loa));
    expect(d.deck.helm).toBe(p.helm);
    expect(d.hull.rudder).toBe(p.rudder);
    expect(d.form.transomWidth).toBe(p.stern);
    expect(fullness(d.form.mid)).toBeCloseTo(p.square, 3);
    expect(p.spreaders).toHaveLength(p.masts);
    expect(d.rig.masts.map((m) => m.spreaders)).toEqual(p.spreaders);
  });
  it('is a believable boat with no failed checks', () => {
    expect(d.stability.gm).toBeGreaterThan(0.6);
    expect(d.stability.avs).toBeGreaterThan(105);
    expect(runChecks(d, fmt).filter((c) => c.level === 'fail').map((c) => c.id)).toEqual([]);
  });
});

it('gives every keel-hung rudder its full 2.5 % of the lateral plane', () => {
  for (const p of PRESETS.filter((q) => q.rudder === 'keelHung')) {
    const { app, hydro } = build(p);
    expect(app.rudderArea / (hydro.lwl * Math.max(app.draft, 0.15 * hydro.lwl))).toBeCloseTo(0.025, 3);
  }
});

it('keeps the bowsprit under another rig', () => {
  const p = PRESETS.find((q) => q.id === 'finnish-schooner')!;
  expect(build(p).rig.masts[0].forestay[0].x).toBeCloseTo(-8.2, 6);
  expect(createDesign(briefOf(p), p.hull, 'ketch', NEUTRAL, { preset: p }).rig.masts[0].forestay[0].x).toBeLessThan(0);
});

describe('preset behaviour', () => {
  it('the usual-spreader rule is right for most single-masted boats and never off by more than one', () => {
    const off = PRESETS.filter((q) => q.masts === 1).map((p) => {
      const [m] = build(p).rig.masts;
      return Math.abs(usualSpreaders(m.zTop - m.zDeck) - p.spreaders[0]);
    });
    expect(Math.max(...off)).toBeLessThanOrEqual(1);
    expect(off.filter((n) => n === 0).length / off.length).toBeGreaterThan(0.8);
  });
  it('lets the user override stern, squareness and spreaders without touching the published figures', () => {
    const p = PRESETS.find((q) => q.id === 'bavaria-46')!;
    const d = build(p, { stern: 0.5, square: 0.7, spreaders: 3 });
    expect([d.form.transomWidth, d.rig.masts[0].spreaders, d.rig.usualSpreaders]).toEqual([0.5, 3, 2]);
    expect(fullness(d.form.mid)).toBeCloseTo(0.7, 3);
    expect(d.mass.total).toBeCloseTo(p.displacement, 0);
    expect(Math.abs(d.hydro.lwl / p.lwl - 1)).toBeLessThan(0.01);
  });
  const vega = PRESETS[0];
  // Mast heights that are published but not used as input: an independent check on the rig model.
  it.each([
    ['hr-42e', 16.27], ['bavaria-46', 20.75], ['oceanis-350', 13.84], ['j-105', 15.34], ['hanse-370', 17.77], ['oceanis-461', 20.31], ['sun-odyssey-409', 18.42], ['oceanis-341', 15.57],
  ])('%s mast height lands within 4 %% of the published %s m', (id, air) => {
    const p = PRESETS.find((q) => q.id === id)!;
    expect(Math.abs(build(p).rig.airDraft / air - 1)).toBeLessThan(0.04);
  });
  it('scales weight with the cube of length', () => {
    const d = build(vega, {}, { ...briefOf(vega), loa: vega.loa * 1.1, beam: vega.beam * 1.1 });
    expect(d.mass.total / vega.displacement).toBeCloseTo(1.331, 2);
  });
  it('has unique ids and sensible build years', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const { years } of PRESETS) expect(years.to ?? years.from).toBeGreaterThanOrEqual(years.from);
  });
  it('is ignored for a different hull family', () => {
    expect(createDesign(briefOf(vega), 'performance', 'fractional', NEUTRAL, { preset: vega }).preset).toBeNull();
  });
});

describe('steering', () => {
  const brief: Brief = { loa: 11, beam: 3.9, cockpit: 'twin', masts: 1 };
  const make = (helm: HelmId, rudder: RudderId, b = brief, hull: 'cruiser' | 'classic' = 'cruiser') => createDesign(b, hull, 'fractional', NEUTRAL, { helm, rudder });
  it('draws what was chosen', () => {
    expect(make('wheel', 'single').deck.wheels).toHaveLength(1);
    expect(make('twin', 'twin').deck.wheels).toHaveLength(2);
    expect(make('tiller', 'single').deck.wheels).toHaveLength(0);
    expect(make('wheel', 'twin').app.rudderY).toHaveLength(2);
    expect(Math.min(...make('tiller', 'outboard').app.rudder.map((p) => p.x))).toBeGreaterThan(brief.loa);
  });
  it('counts only the immersed blade', () => {
    const a = make('tiller', 'outboard').app;
    const depth = -Math.min(...a.rudder.map((p) => p.z));
    const chord = Math.max(...a.rudder.map((p) => p.x)) - Math.min(...a.rudder.map((p) => p.x));
    expect(a.rudderArea).toBeLessThan(depth * chord);
    expect(a.rudderArea).toBeGreaterThan(0.5 * depth * chord);
  });
  it('flags combinations that do not work', () => {
    const ids = (d: ReturnType<typeof make>) => runChecks(d, fmt).map((c) => c.id);
    expect(ids(make('tiller', 'single', { ...brief, cockpit: 'centre' }))).toContain('tiller');
    expect(ids(make('wheel', 'outboard', { ...brief, beam: 3.1, cockpit: 'aft' }, 'classic'))).toContain('outboard');
    expect(ids(make('wheel', 'twin', { ...brief, beam: 3.1, cockpit: 'aft' }, 'classic'))).toContain('rudder');
    expect(ids(make('tiller', 'single'))).not.toContain('tiller');
  });
});
