import { appendages, lateralPlane } from './appendages';
import { HULLS, RIGS } from './catalog';
import type { Preset, RigDims } from './presets';
import { deckLayout } from './deck';
import { fullness, waterlineEnds, withFullness } from './hull';
import { hydrostatics } from './hydrostatics';
import { bisect, clamp, rad } from './math';
import { buildRig, setSpreaders } from './rig';
import { gzAt, stability } from './stability';
import type { Appendages, Brief, DeckLayout, HelmId, HullForm, HullId, HullSpec, Hydrostatics, Pt, ReefStep, Rig, RigDetail, RigId, RudderId, RudderKind, Stability, Tuning } from './types';
import { KN } from './units';

export const RHO = 1025;
const G = 9.81;
/** Side-force coefficient of a close-hauled, fully powered rig. */
const CS = 1.3;
const FT = 3.28084;

export const NEUTRAL: Tuning = { mast: 1, draft: 1, ballast: 1 };

export interface Options {
  /** null or absent = follow the suggestion for this hull and cockpit. */
  helm?: HelmId | null;
  rudder?: RudderId | null;
  /** Transom width as a fraction of beam. */
  stern?: number | null;
  /** Share of its bounding box that the midship section fills. */
  square?: number | null;
  /** Spreader pairs on the tallest mast. */
  spreaders?: number | null;
  /** Production boat whose published figures replace the family ratios. */
  preset?: Preset | null;
}

export interface Design {
  preset: Preset | null;
  brief: Brief;
  tuning: Tuning;
  hull: HullSpec;
  form: HullForm;
  hydro: Hydrostatics;
  app: Appendages;
  deck: DeckLayout;
  rig: Rig;
  stability: Stability;
  mass: { total: number; ballast: number; rig: number; rest: number; vcg: number };
  clr: Pt;
  /** CE ahead of CLR as a fraction of LWL. */
  lead: number;
  ratios: {
    dlr: number;
    sad: number;
    ballast: number;
    hullSpeed: number;
    capsize: number;
    comfort: number;
    dellenbaugh: number;
    lwlBwl: number;
    headroom: number;
    immersion: number;
    wetted: number;
    saWs: number;
  };
  reefs: ReefStep[];
}

export const typicalBeam = (hull: HullSpec, loa: number) => hull.beamCoef * loa ** (2 / 3);

/** Freeboard follows headroom up to about 20 m; beyond that one deck is enough and it grows slowly. */
const freeboardFor = (loa: number) => 0.3 + 0.083 * Math.min(loa, 20) + 0.035 * Math.max(loa - 20, 0);

export const rudderIdOf = (kind: RudderKind): RudderId => (kind === 'twin' || kind === 'outboard' ? kind : 'single');

/** Steering that goes with the boat when the user has not chosen any. */
export function suggestedSteering(brief: Brief, hullId: HullId, preset: Preset | null = null): { helm: HelmId; rudder: RudderId } {
  if (preset) return { helm: preset.helm, rudder: rudderIdOf(preset.rudder) };
  const { cockpit, loa } = brief;
  const small = cockpit === 'racing' ? loa <= 13 : cockpit === 'aft' && loa < 9;
  const helm = small ? 'tiller' : cockpit === 'twin' || cockpit === 'racing' ? 'twin' : 'wheel';
  return { helm, rudder: rudderIdOf(HULLS[hullId].rudder) };
}

/** Stern width and squareness that go with the hull when the user has not chosen any. */
export function suggestedShape(hullId: HullId, preset: Preset | null = null): { stern: number; square: number } {
  const { transomWidth, mid } = HULLS[hullId].form;
  return preset ? { stern: preset.stern, square: preset.square } : { stern: transomWidth, square: fullness(mid) };
}

/** `overhang` stretches or shrinks the bow and stern overhangs to reach a known waterline length. */
function makeForm(brief: Brief, hull: HullSpec, tc: number, overhang = 1): HullForm {
  const { freeboardK, ...family } = hull.form;
  const freeboard = freeboardFor(brief.loa) * freeboardK;
  const shape = {
    ...family,
    stem: { ...family.stem, run: Math.min(family.stem.run * overhang, 0.2) },
    transomLift: Math.min(family.transomLift * overhang, 0.1, (0.8 * freeboard) / brief.loa), // stays below the deck edge
  };
  return { ...shape, loa: brief.loa, beam: brief.beam, tc, freeboard };
}

/** Displacement implied by the family's displacement/length ratio, corrected for beam. */
function targetMass(brief: Brief, hull: HullSpec, lwl: number): number {
  const beamK = clamp(Math.sqrt(brief.beam / typicalBeam(hull, brief.loa)), 0.72, 1.35);
  // Large yachts are built relatively lighter than the ratio for mid-size boats suggests.
  const sizeK = Math.min(1, (15 / lwl) ** 0.3);
  return sizeK * hull.dlr * 1016.05 * ((lwl * FT) / 100) ** 3 * beamK;
}

/** With `keep`, the hull holds that waterline length and weight class while its shape differs. */
function solveHull(brief: Brief, hull: HullSpec, tuning: Tuning, preset: Preset | null, keep: { lwl: number } | null = null) {
  const L = brief.loa;
  const ballastRatio = hull.ballastRatio * Math.min(1, (12 / L) ** 0.25);
  // Published figures scale with the boat if the user changes its length or beam.
  const k = preset ? L / preset.loa : 1;
  const known = preset && { mass: k ** 3 * Math.sqrt(brief.beam / (preset.beam * k)), lwl: preset.lwl * k };
  const lwl = known?.lwl ?? keep?.lwl;
  let overhang = 1;
  let form = makeForm(brief, hull, 0.045 * L);
  let hydro = hydrostatics(form);
  let keelVolume = 0;
  let total = 0;
  let ballast = 0;
  let draft = 0;
  for (let i = 0; i < 4; i++) {
    const base = targetMass(brief, hull, keep?.lwl ?? hydro.lwl);
    if (preset && known) {
      ballast = preset.ballast * known.mass * tuning.ballast;
      total = (preset.displacement - preset.ballast) * known.mass + ballast;
    } else {
      ballast = base * ballastRatio * tuning.ballast;
      total = base * (1 - ballastRatio) + ballast;
    }
    const need = total / RHO - keelVolume;
    const tc = bisect((v) => hydrostatics(makeForm(brief, hull, v, overhang), 24, 10).volume - need, 0.008 * L, 0.16 * L, 22);
    if (lwl) {
      const miss = (v: number) => {
        const [a, b] = waterlineEnds(makeForm(brief, hull, tc, Math.exp(v)));
        return b - a - lwl;
      };
      overhang = Math.exp(bisect(miss, -2.5, 3, 24));
    }
    form = makeForm(brief, hull, tc, overhang);
    hydro = hydrostatics(form);
    const line = keep?.lwl ?? hydro.lwl;
    // Draft grows more slowly than length: harbours do not get deeper.
    draft = (preset ? preset.draft * k : hull.draftCoef * line * Math.min(1, (15 / line) ** 0.25)) * tuning.draft;
    keelVolume = appendages(form, hydro, hull, draft, ballast, 0).keelVolume;
  }
  return { form, hydro, total, ballast, draft };
}

const scaleDims = (d: RigDims, k: number): RigDims => ({
  P: d.P * k,
  E: d.E * k,
  I: d.I * k,
  J: d.J * k,
  ...(d.mizzen && { mizzen: { P: d.mizzen.P * k, E: d.mizzen.E * k } }),
});

/** Working sail area of a preset: triangles from its rig measurements, or the published total. */
export function publishedArea({ sails }: Preset): number {
  if ('area' in sails) return sails.area * (sails.inTriangles ?? 1);
  return (sails.P * sails.E + sails.I * sails.J + (sails.mizzen ? sails.mizzen.P * sails.mizzen.E : 0)) / 2;
}

/** Full design for a brief with a chosen hull family and rig. */
export function createDesign(brief: Brief, hullId: HullId, rigId: RigId, tuning: Tuning = NEUTRAL, options: Options = {}): Design {
  // A preset only describes its own hull; with any other family the published figures do not apply.
  const preset = options.preset?.hull === hullId ? options.preset : null;
  const own = preset ?? HULLS[hullId];
  const suggested = suggestedSteering(brief, hullId, preset);
  const helm = options.helm ?? suggested.helm;
  const rudderId = options.rudder ?? suggested.rudder;
  const rudder: RudderKind = rudderId !== 'single' ? rudderId : rudderIdOf(own.rudder) === 'single' ? own.rudder : 'spade';
  const family = HULLS[hullId];
  const shape = { ...family.form, ...preset?.shape };
  const square = options.square ?? preset?.square;
  const form0 = { ...shape, ...(square && withFullness(shape, square)), transomWidth: options.stern ?? preset?.stern ?? shape.transomWidth };
  const hull: HullSpec = { ...family, keel: own.keel, rudder, form: form0 };
  const L = brief.loa;
  // Changing the shape of a suggested hull keeps its waterline, weight and draft, so the sliders do one thing each.
  const reshaped = !preset && (options.stern != null || options.square != null);
  const keep = reshaped ? solveHull(brief, { ...hull, form: family.form }, tuning, null).hydro : null;
  const { form, hydro, total, ballast, draft } = solveHull(brief, hull, tuning, preset, keep);
  const deck = deckLayout(brief.cockpit, helm, form);
  const volume = total / RHO;

  // Helm balance: slide the keel first, then the masts, to bring the lead to the middle of the rig's range.
  const spec = RIGS[rigId];
  const k = preset ? L / preset.loa : 1;
  const dims = preset && preset.rig === rigId && 'P' in preset.sails ? scaleDims(preset.sails, k) : null;
  const sailTarget = preset ? publishedArea(preset) * k * k : hull.sad * volume ** (2 / 3);
  // A published mast height fixes how tall and narrow the plan is for its area.
  const air = preset && preset.rig === rigId && 'area' in preset.sails && preset.sails.air ? preset.sails.air * k : null;
  // The bowsprit belongs to the hull, so it stays under any rig.
  const sprit = preset?.detail?.bowsprit;
  const detail: RigDetail = { bowsprit: sprit && sprit * k };
  const aspectAt = (mastShift: number) => (air ? bisect((v) => buildRig(spec, hull, form, deck, sailTarget, 1, mastShift, null, v, detail).airDraft - air, 0.5, 1.6, 16) : 1);
  let aspectK = aspectAt(0);
  const rigAt = (mastShift: number) => buildRig(spec, hull, form, deck, sailTarget, tuning.mast, mastShift, dims, aspectK, detail);
  const keelAt = (shift: number) => appendages(form, hydro, hull, draft, ballast, shift);
  const leadOf = (a: Appendages, r: Rig) => (lateralPlane(form, hydro, a).x - r.ce.x) / hydro.lwl;
  const aim = (spec.lead[0] + spec.lead[1]) / 2;
  const travel = (hull.keel === 'long' ? 0.03 : 0.1) * hydro.lwl;
  let rig = rigAt(0);
  const app = keelAt(bisect((v) => leadOf(keelAt(v), rig) - aim, -travel, travel, 20));
  const miss = leadOf(app, rig);
  if (!dims && (miss < spec.lead[0] || miss > spec.lead[1])) {
    // Stop just inside the range instead of moving the masts further than needed.
    const edge = miss < aim ? spec.lead[0] + 0.01 : spec.lead[1] - 0.01;
    const shift = bisect((v) => leadOf(app, rigAt(v)) - edge, -0.05 * L, 0.05 * L, 14);
    aspectK = aspectAt(shift);
    rig = rigAt(shift);
  }
  rig = setSpreaders(rig, preset?.rig === rigId ? preset.spreaders : null, options.spreaders ?? null);
  const clr = lateralPlane(form, hydro, app);
  const lead = leadOf(app, rig);

  // Weight estimate: ballast, rig, and everything else at a family-typical height.
  const rigMass = rig.masts.reduce((s, m) => {
    const share = rig.area / rig.masts.length;
    return s + 0.27 * share * (m.zTop - m.zDeck) * m.weightK;
  }, 0);
  const rigZ = rig.masts.reduce((s, m) => s + m.zDeck + 0.42 * (m.zTop - m.zDeck), 0) / rig.masts.length;
  const structure = { aft: 0, twin: 0, racing: -0.03, centre: 0.03, pilothouse: 0.06 }[brief.cockpit];
  const restZ = form.freeboard * (0.3 + structure);
  const rest = Math.max(total - ballast - rigMass, total * 0.2);
  const vcg = (ballast * app.ballastZ + rigMass * rigZ + rest * restZ) / (ballast + rigMass + rest);

  const kb = (hydro.kbz * hydro.volume + app.keelCentroidZ * app.keelVolume) / (hydro.volume + app.keelVolume);
  const gm = kb + hydro.inertiaT / volume - vcg;
  const stab = stability({
    form,
    deck,
    volume,
    keel: { volume: app.keelVolume, z: app.keelCentroidZ, halfSpan: app.keelHalfSpan },
    vcg,
    gm,
    massKg: total,
  });

  const lb = total * 2.20462;
  const arm = rig.ce.z - clr.z;
  const lwlFt = hydro.lwl * FT;
  const midX = 0.45 * L;
  const ratios: Design['ratios'] = {
    dlr: total / 1016.05 / (lwlFt / 100) ** 3,
    sad: rig.area / volume ** (2 / 3),
    ballast: ballast / total,
    hullSpeed: 1.34 * Math.sqrt(lwlFt),
    capsize: (brief.beam * FT) / Math.cbrt(lb / 64),
    comfort: lb / (0.65 * (0.7 * lwlFt + 0.3 * L * FT) * (brief.beam * FT) ** 1.333),
    dellenbaugh: (57.3 * rig.area * arm * 47.88) / (gm * total * G),
    lwlBwl: hydro.lwl / hydro.bwl,
    // Cabin sole sits about 12 cm above the canoe body bottom; deckhead 6 cm thick.
    headroom: form.freeboard + (midX > deck.roof.x0 ? Math.max(deck.roof.height, deck.house?.height ?? 0) : 0) + deck.camber + form.tc - 0.18,
    immersion: (hydro.waterplane * RHO) / 100,
    wetted: hydro.wetted + app.keelWetted,
    saWs: rig.area / (hydro.wetted + app.keelWetted),
  };

  const partial = { preset, brief, tuning, hull, form, hydro, app, deck, rig, stability: stab, clr, lead, ratios, mass: { total, ballast, rig: rigMass, rest, vcg } };
  return { ...partial, reefs: reefPlan(partial) };
}

/** Apparent wind at which each sail combination reaches the hull's design heel angle. */
function reefPlan(d: Omit<Design, 'reefs'>): ReefStep[] {
  const { rig, hull, stability: s, mass, clr } = d;
  const heel = hull.sailingHeel;
  const rm = mass.total * G * Math.max(gzAt(s.curve, heel), 0);
  const ref = rig.sails.filter((q) => q.reference);

  // Area factor per sail; a reefed sail keeps its foot height and shrinks in similar proportion.
  const combo = (name: string, sails: string, main: number, head: number): ReefStep => {
    let area = 0;
    let mom = 0;
    for (const q of ref) {
      const k = q.kind === 'main' ? main : head;
      const base = Math.min(...q.tri.map((p) => p.z));
      area += q.area * k;
      mom += q.area * k * (base + (q.ce.z - base) * Math.sqrt(k) - clr.z);
    }
    return step(name, sails, area, mom, main, head);
  };
  const step = (name: string, sails: string, area: number, mom: number, main: number, head: number): ReefStep => ({
    name,
    sails,
    area,
    awsLimit: Math.sqrt(rm / (0.5 * 1.225 * CS * mom * Math.cos(rad(heel)) ** 2)) / KN,
    main,
    head,
  });

  const cutter = rig.spec.id === 'cutter';
  const split = rig.masts.length > 1;
  const boomed = split ? 'boomed sails' : 'main';
  // Two thirds of the Offshore Special Regulations maxima, which allow more than most crews want.
  const stormJib = 0.66 * 0.05 * rig.I ** 2;
  const trysail = 0.66 * 0.175 * rig.P * rig.E;
  const deckZ = d.form.freeboard;
  return [
    combo('Full sail', cutter ? 'Main, yankee' : split ? 'All working sails' : 'Main, 100 % jib', 1, 1),
    combo('Reef 1', `First reef in ${boomed}, full headsail`, 0.75, 1),
    combo('Reef 2', cutter ? 'Second reef, staysail only' : `Second reef in ${boomed}, headsail to 70 %`, 0.52, cutter ? 0.5 : 0.7),
    combo('Reef 3', cutter ? 'Third reef, staysail reefed' : `Third reef in ${boomed}, headsail to 35 %`, 0.34, 0.35),
    step(
      'Storm',
      'Trysail, storm jib',
      stormJib + trysail,
      stormJib * (deckZ + 0.24 * rig.I - clr.z) + trysail * (deckZ + 1 + 0.2 * rig.P - clr.z),
      0.15,
      0.12,
    ),
  ];
}
