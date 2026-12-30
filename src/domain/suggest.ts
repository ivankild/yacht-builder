import { COCKPITS, HULLS, RIGS } from './catalog';
import { typicalBeam } from './design';
import { type Format, makeFormat } from './units';
import type { Brief, HullId, HullSpec, RigSpec, Suggestion } from './types';

const fall = (v: number, [lo, hi]: [number, number], soft: number) => {
  const miss = v < lo ? (lo - v) / lo : v > hi ? (v - hi) / hi : 0;
  return Math.exp(-((miss / soft) ** 2));
};

const span = ([lo, hi]: [number, number], fmt: Format) => `${fmt.toLength(lo).toFixed(0)}–${fmt.length(hi, 0)}`;

const mastWord = { 1: 'one mast', 2: 'two masts', 3: 'three masts' } as const;

/** Hull families ranked for the brief. */
export function suggestHulls(brief: Brief, fmt: Format = makeFormat('metric')): Suggestion<HullSpec>[] {
  return Object.values(HULLS)
    .map((spec) => {
      const ratio = brief.beam / typicalBeam(spec, brief.loa);
      const beam = Math.exp(-(((ratio - 1) / 0.16) ** 2));
      const length = fall(brief.loa, spec.lengthRange, 0.25);
      const cockpit = spec.cockpitFit[brief.cockpit];
      const masts = spec.mastFit[brief.masts];
      const pct = Math.round(Math.abs(ratio - 1) * 100);
      const cockpitName = COCKPITS[brief.cockpit].name.toLowerCase();
      const all = [
        { v: beam, good: beam > 0.7, text: pct < 4 ? 'Beam is typical for this hull' : `Beam is ${pct} % ${ratio > 1 ? 'wider' : 'narrower'} than typical` },
        { v: length, good: length > 0.7, text: length > 0.7 ? 'Length suits it' : `Usually built ${span(spec.lengthRange, fmt)} long` },
        { v: cockpit, good: cockpit > 0.7, text: cockpit > 0.7 ? `Works with the ${cockpitName}` : `Awkward with the ${cockpitName}` },
        { v: masts, good: masts > 0.7, text: masts > 0.7 ? `Carries ${mastWord[brief.masts]} well` : `Rarely rigged with ${mastWord[brief.masts]}` },
      ];
      // One poor match should not be hidden by three good ones.
      const mean = 0.4 * beam + 0.2 * length + 0.2 * cockpit + 0.2 * masts;
      const score = Math.round(100 * (0.7 * mean + 0.3 * Math.min(beam, length, cockpit, masts)));
      return { spec, score, reasons: all.map(({ good, text }) => ({ good, text })) };
    })
    .sort((a, b) => b.score - a.score);
}

/** Rigs with the requested number of masts, ranked for the length, hull and cockpit. */
export function suggestRigs(brief: Brief, hull: HullId, fmt: Format = makeFormat('metric')): Suggestion<RigSpec>[] {
  return Object.values(RIGS)
    .filter((r) => r.masts === brief.masts)
    .map((spec) => {
      const length = fall(brief.loa, spec.lengthRange, 0.2);
      const fit = spec.hullFit[hull];
      const reasons = [
        { good: length > 0.7, text: length > 0.7 ? `Sensible at ${fmt.length(brief.loa, 1)}` : `Usually ${span(spec.lengthRange, fmt)}` },
        { good: fit > 0.7, text: fit > 0.7 ? 'Matches the hull' : 'Uncommon on this hull' },
      ];
      let cockpit = 1;
      if (spec.id === 'yawl' && (brief.cockpit === 'twin' || brief.cockpit === 'racing')) {
        cockpit = 0.1;
        reasons.push({ good: false, text: 'Mizzen needs an aft deck' });
      }
      if (spec.id === 'ketch' && brief.cockpit === 'centre') reasons.push({ good: true, text: 'Mizzen steps clear behind the cockpit' });
      return { spec, score: Math.round(100 * (0.4 * length + 0.6 * fit) * cockpit), reasons };
    })
    .sort((a, b) => b.score - a.score);
}
