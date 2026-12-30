import { describe, expect, it } from 'vitest';
import { createDesign, NEUTRAL } from './design';
import { deg } from './math';
import { PRESETS } from './presets';
import { type Readout, SeaTrial, verdict } from './seatrial';
import { breaking, type Conditions, elevation, maxHeight, typicalWaves, WAVES, waveLength, waveTrain } from './waves';

const calm: Conditions = { course: 0, windFrom: 0, wind: 0, wavesFrom: 0, height: 0, period: 6, irregular: false, propulsion: 'engine', hatch: 'closed' };
const boat = createDesign({ loa: 12, beam: 4, cockpit: 'aft', masts: 1 }, 'cruiser', 'fractional');
const DT = 1 / 120;
const run = (over: Partial<Conditions>, seconds: number, d = boat, watch?: (s: SeaTrial, t: number) => void) => {
  const c = { ...calm, ...over };
  const s = new SeaTrial(d, c);
  for (let i = 0; i < seconds / DT; i++) {
    s.step(DT, c);
    watch?.(s, i * DT);
  }
  return { s, r: s.read(c) };
};

describe('several boats at once', () => {
  it('start alike in the same sea and part by their own speed', () => {
    const small = createDesign({ loa: 7, beam: 2.5, cockpit: 'aft', masts: 1 }, 'performance', 'fractional');
    const c = { wind: 14, windFrom: 60, wavesFrom: 60, height: 1, propulsion: 'auto' } as const;
    const [a, b] = [new SeaTrial(boat, { ...calm, ...c }), new SeaTrial(small, { ...calm, ...c })];
    expect(a.waves).toEqual(b.waves);
    const made = [boat, small].map((d) => {
      let way = 0;
      const { r } = run(c, 40, d, (q) => (way += q.u * DT));
      expect(r.sailed).toBeCloseTo(way, 1);
      return r.sailed;
    });
    expect(made[0]).toBeGreaterThan(1.1 * made[1]);
  });
});

describe('waves', () => {
  it('follow deep-water dispersion and the breaking limit', () => {
    expect(waveLength(10)).toBeCloseTo(156.1, 1);
    expect(maxHeight(6, false) / waveLength(6)).toBeCloseTo(0.142, 3);
  });
  it('an irregular sea has the requested significant height', () => {
    const w = waveTrain({ ...calm, height: 3, period: 8, irregular: true });
    expect(w).toHaveLength(WAVES);
    expect(4 * Math.sqrt(w.reduce((s, q) => s + q.amplitude ** 2 / 2, 0))).toBeCloseTo(3, 6);
  });
  it('a regular wave measures its height crest to trough and only breaks when steep', () => {
    const at = (height: number, phase: number) => waveTrain({ ...calm, height, period: 6 }).map((q) => ({ ...q, phase }));
    expect(elevation(at(3, 0), 0, 0) - elevation(at(3, Math.PI), 0, 0)).toBeCloseTo(3, 6);
    expect(breaking(at(3, 0))).toBe(0);
    expect(breaking(at(8, 0))).toBe(1);
    expect(breaking(at(8, Math.PI))).toBe(0);
  });
  it('typical open-sea waves for 20 knots are about 2.3 m', () => {
    expect(typicalWaves(20).height).toBeCloseTo(2.25, 1);
  });
});

describe('sea trial', () => {
  it('advises less sail only while there is sail left to take in', () => {
    const say = (over: Partial<Conditions>) => {
      const c = { ...calm, windFrom: 60, ...over };
      const s = new SeaTrial(boat, c);
      const r: Readout = { ...s.read(c), maxHeel: 50 };
      return verdict(s, c, r).text;
    };
    expect(say({ wind: 45, propulsion: 'full' })).toContain('Reduce sail');
    expect(say({ wind: 45, propulsion: 'auto' })).toContain('No sail left');
    expect(say({ wind: 45, propulsion: 'engine' })).toContain('No sail left');
  });
  it('floats level in a calm', () => {
    const { s } = run({ propulsion: 'full' }, 40);
    expect(Math.abs(s.heave)).toBeLessThan(0.02);
    expect(Math.abs(deg(s.pitch))).toBeLessThan(0.3);
    expect(Math.abs(s.u)).toBeLessThan(0.3);
  });
  it('rolls freely at the period its GM predicts', () => {
    const c = { ...calm, propulsion: 'full' as const };
    const s = new SeaTrial(boat, c);
    s.u = 0;
    s.roll = 0.12;
    const zero: number[] = [];
    let last = s.roll;
    for (let i = 0; i < 12 / DT && zero.length < 3; i++) {
      s.step(DT, c);
      if (last > 0 !== s.roll > 0) zero.push(i * DT);
      last = s.roll;
    }
    expect(Math.abs((zero[2] - zero[0]) / s.rollPeriod - 1)).toBeLessThan(0.1);
    expect(s.rollPeriod).toBeGreaterThan(2);
    expect(s.rollPeriod).toBeLessThan(5);
  });
  it('rides a long swell like a cork', () => {
    let worst = 0;
    run({ height: 3, period: 14 }, 60, boat, (s, t) => {
      if (t > 30) worst = Math.max(worst, Math.abs(s.heave - elevation(s.waves, 0, 0)));
    });
    expect(worst).toBeLessThan(0.3);
  });
  it('pitches hardest when the waves are about as long as the boat, not much longer', () => {
    const swing = (period: number) => run({ height: 0.8, period }, 60).r.pitchSwing;
    expect(swing(4)).toBeGreaterThan(2 * swing(12));
  });
  it('heels away from the wind, by a normal amount under full sail', () => {
    const port = run({ propulsion: 'full', wind: 14, windFrom: 270 + 40 }, 60).r;
    const starboard = run({ propulsion: 'full', wind: 14, windFrom: 50 }, 60).r;
    expect(port.heel).toBeGreaterThan(8);
    expect(port.heel).toBeLessThan(35);
    expect(starboard.heel).toBeCloseTo(-port.heel, 0);
  });
  it('reaches near hull speed on a reach, and stalls head to wind', () => {
    const reach = run({ propulsion: 'auto', wind: 18, windFrom: 90 }, 90).r.speed;
    expect(reach).toBeGreaterThan(0.75 * boat.ratios.hullSpeed);
    expect(reach).toBeLessThan(1.3 * boat.ratios.hullSpeed);
    expect(run({ propulsion: 'auto', wind: 18, windFrom: 0 }, 90).r.speed).toBeLessThan(0.5);
    const motor = run({ wind: 18, windFrom: 0 }, 90).r.speed;
    expect(motor).toBeGreaterThan(3);
  });
  it('reefs as the wind rises and so stays on its feet', () => {
    const auto = run({ propulsion: 'auto', wind: 35, windFrom: 55 }, 90);
    const full = run({ propulsion: 'full', wind: 35, windFrom: 55 }, 90);
    expect(auto.r.sails).not.toBe('Full sail');
    expect(Math.abs(auto.r.heel)).toBeLessThan(35);
    expect(full.r.maxHeel).toBeGreaterThan(auto.r.maxHeel + 5);
  });
  // Steepest possible waves of a given height: H = 0.142·gT²/2π.
  const steepest = (h: number) => Math.sqrt((h * 2 * Math.PI) / (0.142 * 9.81));
  it('is rolled by beam-on breakers of 60 % of its length but not 30 %, and not when head-on', () => {
    const roll = (k: number, wavesFrom: number) => run({ height: k * 12, period: steepest(k * 12) * 1.001, wavesFrom }, 90).s.capsizes;
    expect(roll(0.3, 90)).toBe(0);
    expect(roll(0.6, 90)).toBeGreaterThan(0);
    expect(roll(0.6, 0)).toBe(0);
  });
  it('keeps pitch small in beam seas, breaking or not', () => {
    for (const k of [0.1, 0.3]) expect(run({ height: k * 12, period: steepest(k * 12) * 1.001, wavesFrom: 90 }, 90).r.pitchSwing).toBeLessThan(12);
  });
  const shaped = (o: object) => createDesign({ loa: 12, beam: 4, cockpit: 'aft', masts: 1 }, 'cruiser', 'fractional', NEUTRAL, o);
  const head: Partial<Conditions> = { height: 2.5, period: 5.5 };
  it('slams harder the flatter its floors, and not at all in a calm', () => {
    const jolt = (square: number) => run(head, 60, shaped({ square })).r.jolt;
    expect(jolt(0.92)).toBeGreaterThan(3 * jolt(0.8));
    expect(jolt(0.7)).toBeLessThan(0.1);
    expect(run({}, 30, shaped({ square: 0.92 })).r.slams).toBe(0);
  });
  it('answers a change of course, both ways, and settles on it', () => {
    for (const course of [40, 320]) {
      const c = { ...calm };
      const s = new SeaTrial(boat, c);
      for (let i = 0; i < 20 / DT; i++) s.step(DT, c);
      for (let i = 0; i < 40 / DT; i++) s.step(DT, { ...c, course });
      expect(Math.abs(s.read({ ...c, course }).offCourse)).toBeLessThan(2);
    }
  });
  it('carries a few degrees of weather helm when heeled, mirrored on the other tack', () => {
    const port = run({ propulsion: 'full', wind: 14, windFrom: 300 }, 90).r;
    const starboard = run({ propulsion: 'full', wind: 14, windFrom: 60 }, 90).r;
    // Wind from starboard turns the boat to starboard, so the rudder holds to port.
    expect(starboard.rudder).toBeLessThan(-1);
    expect(starboard.rudder).toBeGreaterThan(-15);
    expect(port.rudder).toBeCloseTo(-starboard.rudder, 0);
    expect(Math.abs(starboard.offCourse)).toBeLessThan(3);
  });
  it('broaches with full sail on a windy reach but not when reefed', () => {
    const reach: Partial<Conditions> = { wind: 28, windFrom: 110, wavesFrom: 120, height: 3, period: 6.5, irregular: true };
    expect(run({ ...reach, propulsion: 'full' }, 120).r.broaches).toBeGreaterThan(0);
    expect(run({ ...reach, propulsion: 'auto' }, 120).r.broaches).toBe(0);
  });
  it('lifts a single rudder out of the water sooner under a wide stern', () => {
    const wet = (stern: number) => {
      let least = 1;
      run({ propulsion: 'full', wind: 25, windFrom: 90 }, 60, shaped({ stern, rudder: 'single' }), (s) => (least = Math.min(least, s.rudderWet)));
      return least;
    };
    expect(wet(1)).toBeLessThanOrEqual(wet(0.35));
  });
  it('breaks a mast without spreaders, keeps the usual one, and makes one pair fewer the weaker', () => {
    const load = (spreaders: number | null) => {
      let most = 0;
      const { r } = run({ propulsion: 'auto', wind: 18, windFrom: 50, wavesFrom: 40, height: 1.8, irregular: true }, 60, shaped({ spreaders }), (s) => (most = Math.max(most, s.mastLoad)));
      return { most, broken: r.dismasted };
    };
    expect(load(0).broken).toBe(true);
    expect(load(null).broken).toBe(false);
    expect(load(1).broken).toBe(false);
    expect(load(1).most).toBeGreaterThan(1.5 * load(null).most);
  });
  it('fills and sinks when rolled with the hatch open, stays afloat with it closed', () => {
    const roll = (hatch: 'open' | 'closed') => run({ height: 7.2, period: steepest(7.2) * 1.001, wavesFrom: 90, hatch }, 150).r;
    expect(roll('open').sunk).toBe(true);
    const shut = roll('closed');
    expect(shut.sunk).toBe(false);
    expect(shut.water).toBeLessThan(0.1 * boat.mass.total);
    expect(run({ hatch: 'open', height: 1.5, period: 6 }, 60).r.water).toBe(0);
  });
  it.each(PRESETS.map((p) => [p.id, p] as const))('%s keeps its mast, course and water out in its normal weather', (_, p) => {
    const d = createDesign({ loa: p.loa, beam: p.beam, cockpit: p.cockpit, masts: p.masts }, p.hull, p.rig, NEUTRAL, { preset: p });
    const { r } = run({ propulsion: 'auto', wind: 18, windFrom: 60, wavesFrom: 50, height: 1.5, period: 6, irregular: true }, 90, d);
    expect([r.dismasted, r.sunk, r.broaches, r.capsized]).toEqual([false, false, 0, false]);
    expect(Math.abs(r.offCourse)).toBeLessThan(12);
  });
  it.each(PRESETS.map((p) => [p.id, p] as const))('%s gets moving from rest on a close reach', (_, p) => {
    const d = createDesign({ loa: p.loa, beam: p.beam, cockpit: p.cockpit, masts: p.masts }, p.hull, p.rig, NEUTRAL, { preset: p });
    const c: Conditions = { ...calm, propulsion: 'auto', wind: 18, windFrom: 60 };
    const s = new SeaTrial(d, c);
    s.u = 0;
    for (let i = 0; i < 150 / DT; i++) s.step(DT, c);
    expect(s.read(c).speed / d.ratios.hullSpeed).toBeGreaterThan(0.45);
    expect(s.read(c).speed / d.ratios.hullSpeed).toBeLessThan(1.3);
  });
  it.each(PRESETS.map((p) => [p.id, p] as const))('%s stays finite in a storm from any side', (_, p) => {
    const d = createDesign({ loa: p.loa, beam: p.beam, cockpit: p.cockpit, masts: p.masts }, p.hull, p.rig, NEUTRAL, { preset: p });
    for (const wavesFrom of [0, 90, 180]) {
      const { s } = run({ propulsion: 'full', wind: 60, windFrom: 60, wavesFrom, height: 12, period: 9, irregular: wavesFrom === 90 }, 20, d);
      expect([s.u, s.v, s.heave, s.pitch, s.roll].every(Number.isFinite)).toBe(true);
      expect(Math.abs(s.heave)).toBeLessThan(20);
    }
  });
});
