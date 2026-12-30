/**
 * Coordinate system used by the whole domain layer (metres):
 *   x — aft from the stem head (0) to the transom (LOA)
 *   y — to starboard from the centreline
 *   z — up from the design waterline (DWL)
 */
export interface Pt {
  x: number;
  z: number;
}

export type CockpitId = 'aft' | 'twin' | 'centre' | 'racing' | 'pilothouse';
export type MastCount = 1 | 2 | 3;
export type HullId = 'classic' | 'bluewater' | 'cruiser' | 'performance' | 'shoal';
export type RigId =
  | 'fractional'
  | 'masthead'
  | 'cutter'
  | 'ketch'
  | 'yawl'
  | 'schooner'
  | 'schooner3'
  | 'staysail3';

/** Helm station and rudder arrangement the user can pick; the exact single-rudder type follows the hull. */
export type HelmId = 'wheel' | 'twin' | 'tiller';
export type RudderId = 'single' | 'twin' | 'outboard';

/** What the owner asks for. */
export interface Brief {
  loa: number;
  beam: number;
  cockpit: CockpitId;
  masts: MastCount;
}

/** Designer's multipliers on the suggested values. 1 = as suggested. */
export interface Tuning {
  mast: number;
  draft: number;
  ballast: number;
}

/** Superellipse exponents of a transverse section: y = b·(1-(1-w)^a)^(1/b). */
export interface SectionShape {
  a: number;
  b: number;
}

/** Everything needed to evaluate the canoe body surface at any point. */
export interface HullForm {
  loa: number;
  beam: number;
  /** Canoe body draft, m. */
  tc: number;
  /** Freeboard amidships, m. */
  freeboard: number;
  sheerBow: number;
  sheerStern: number;
  /** Fraction of LOA where the beam / canoe body draft is greatest. */
  maxBeamAt: number;
  maxDraftAt: number;
  bowFull: { p: number; q: number };
  transomWidth: number;
  sternP: number;
  /** Straight part of the stem: length as a fraction of LOA, foot depth as a fraction of tc.
   *  A null foot means the stem and forefoot are one continuous spoon curve. */
  stem: { run: number; foot: number | null };
  forefootN: number;
  runN: number;
  /** Height of the transom's lower edge above DWL as a fraction of LOA. */
  transomLift: number;
  mid: SectionShape;
  bow: SectionShape;
  stern: SectionShape;
}

export type KeelKind = 'long' | 'fin' | 'finBulb' | 'tBulb' | 'stubBoard';
export type RudderKind = 'keelHung' | 'skeg' | 'spade' | 'twin' | 'outboard';

export interface HullSpec {
  id: HullId;
  name: string;
  summary: string;
  /** Typical beam = beamCoef · LOA^(2/3). */
  beamCoef: number;
  lengthRange: [number, number];
  /** Displacement/length ratio (long tons / (LWL ft / 100)^3). */
  dlr: number;
  /** Sail area/displacement target, dimensionless. */
  sad: number;
  ballastRatio: number;
  /** Draft / LWL. */
  draftCoef: number;
  keel: KeelKind;
  rudder: RudderKind;
  /** Mainsail aspect ratio multiplier. */
  aspect: number;
  /** Heel angle the hull likes to be sailed at, degrees. */
  sailingHeel: number;
  cockpitFit: Record<CockpitId, number>;
  mastFit: Record<MastCount, number>;
  form: Omit<HullForm, 'loa' | 'beam' | 'tc' | 'freeboard'> & { freeboardK: number };
}

export interface Hydrostatics {
  /** Forward / aft ends of the waterline, m from the stem head. */
  xFwd: number;
  xAft: number;
  lwl: number;
  bwl: number;
  /** Canoe body volume, m³. */
  volume: number;
  lcb: number;
  /** Vertical centre of buoyancy of the canoe body (negative = below DWL). */
  kbz: number;
  waterplane: number;
  lcf: number;
  inertiaT: number;
  wetted: number;
  midArea: number;
  cp: number;
  cb: number;
  cm: number;
  cwp: number;
  /** Section area curve for plotting: x, area. */
  areas: { x: number; a: number }[];
}

export interface Appendages {
  keel: Pt[];
  /** Retractable board, drawn dashed; null when the keel is fixed. */
  board: Pt[] | null;
  bulb: { cx: number; cz: number; length: number; diameter: number } | null;
  rudder: Pt[];
  skeg: Pt[] | null;
  rudderY: number[];
  /** Rudder stock position; a tiller starts here. */
  stockX: number;
  keelThickness: number;
  keelVolume: number;
  keelCentroidZ: number;
  keelHalfSpan: number;
  ballastZ: number;
  draft: number;
  draftBoardDown: number | null;
  keelWetted: number;
  rudderArea: number;
}

export interface DeckLayout {
  well: { x0: number; x1: number; halfWidth: number; depth: number; openTransom: boolean };
  roof: { x0: number; x1: number; halfWidth: number; height: number };
  aftCabin: { x0: number; x1: number; halfWidth: number; height: number } | null;
  house: { x0: number; x1: number; halfWidth: number; height: number } | null;
  wheels: { x: number; y: number }[];
  helm: HelmId;
  camber: number;
}

export interface Sail {
  id: string;
  name: string;
  kind: 'main' | 'jib' | 'staysail';
  /** Working triangle: tack, clew, head. */
  tri: [Pt, Pt, Pt];
  area: number;
  ce: Pt;
  /** Counts towards the reference sail area (overlapping staysails do not). */
  reference: boolean;
}

export interface Mast {
  name: string;
  x: number;
  /** Deck level, masthead (z above DWL). */
  zDeck: number;
  zBoom: number;
  zTop: number;
  /** Tangent of the aft rake. */
  rake: number;
  hoist: number;
  foot: number;
  /** Pairs of spreaders. */
  spreaders: number;
  /** Rig weight relative to the same mast with its original spreaders. */
  weightK: number;
  forestay: Pt[];
}

export interface RigSpec {
  id: RigId;
  masts: MastCount;
  name: string;
  summary: string;
  /** Acceptable lead of CE over CLR, fraction of LWL. */
  lead: [number, number];
  lengthRange: [number, number];
  hullFit: Record<HullId, number>;
}

/** How a particular boat's rig differs from the standard version of its type. */
export interface RigDetail {
  /** Headstay foot ahead of the stem, m. */
  bowsprit?: number;
}

export interface Rig {
  spec: RigSpec;
  masts: Mast[];
  sails: Sail[];
  area: number;
  ce: Pt;
  /** Main dimensions of the principal mast, m. */
  P: number;
  E: number;
  I: number;
  J: number;
  airDraft: number;
  /** Requested sail area before mast tuning. */
  targetArea: number;
  boomLimited: boolean;
  /** Spreader pairs on the tallest mast before the user changes them. */
  usualSpreaders: number;
  backstay: boolean;
}

export interface GzPoint {
  heel: number;
  gz: number;
}

export interface Stability {
  gm: number;
  kgz: number;
  curve: GzPoint[];
  avs: number;
  gzMax: GzPoint;
  /** Righting moment at 30°, N·m. */
  rm30: number;
  /** Area under GZ to the AVS, m·deg. */
  areaToAvs: number;
}

export interface ReefStep {
  name: string;
  sails: string;
  area: number;
  /** Apparent wind speed at which the design heel angle is reached, knots. */
  awsLimit: number;
  /** Fraction of full area left in boomed sails and in headsails. */
  main: number;
  head: number;
}

export interface Check {
  id: string;
  level: 'ok' | 'info' | 'warn' | 'fail';
  title: string;
  detail: string;
}

export interface Suggestion<T> {
  spec: T;
  score: number;
  reasons: { good: boolean; text: string }[];
}
