import type { CockpitId, HelmId, HullSpec, HullId, KeelKind, MastCount, RigDetail, RigId, RudderKind } from './types';

/** Published rig measurements, metres. */
export interface RigDims {
  P: number;
  E: number;
  I: number;
  J: number;
  mizzen?: { P: number; E: number };
}

/** Used when only the total sail area is published. */
export interface SailTotal {
  /** Published working (upwind) sail area, m². */
  area: number;
  /** Published mast height above water, m. */
  air?: number;
  /**
   * Share of `area` that lies inside the rig triangles; the rest is roach and overlap.
   * 0.9 for modern full mainsails: both Bavarias here publish areas as well as I, J, P, E, and both give 0.90.
   */
  inTriangles?: number;
}

/** Figures no source gives; the app's own estimate stands in and is marked in the interface. */
export type Estimate = 'lwl' | 'ballast' | 'sails' | 'steering' | 'stern' | 'square' | 'spreaders';

/**
 * An existing boat to start from. Weights and dimensions are published figures (metres, kilograms);
 * `loa` is hull length without bowsprit or pushpit where the source separates them.
 * The hull surface is still the parametric shape of the nearest family, not the builder's lines.
 */
export interface Preset {
  id: string;
  /** Heading in the list; the maker when absent. */
  group?: string;
  /** Empty for one-off yachts known by name. */
  maker: string;
  model: string;
  /** First and last year built; no `to` where the end is unknown or the boat is still made. */
  years: { from: number; to?: number };
  loa: number;
  lwl: number;
  beam: number;
  draft: number;
  displacement: number;
  ballast: number;
  sails: RigDims | SailTotal;
  hull: HullId;
  keel: KeelKind;
  rudder: RudderKind;
  helm: HelmId;
  cockpit: CockpitId;
  masts: MastCount;
  rig: RigId;
  /** Deck width at the transom as a fraction of beam. */
  stern: number;
  /** Share of its bounding box that the midship section fills, canoe body to deck edge. */
  square: number;
  /** Pairs of spreaders on each mast, from the bow. */
  spreaders: number[];
  detail?: RigDetail;
  estimated?: Estimate[];
  /** Departures from the family's hull shape. */
  shape?: Partial<HullSpec['form']>;
  /** What the sources did not settle. */
  note?: string;
  sources: string[];
}

const DECADE = (d: number) => `Popular in the ${d}s`;
const TWO = 'Popular two-masters';
const THREE = 'Popular three-masters';

export const PRESETS: Preset[] = [
  {
    id: 'albin-vega', maker: 'Albin', model: 'Vega', years: { from: 1965, to: 1979 },
    loa: 8.25, lwl: 7.01, beam: 2.46, draft: 1.12, displacement: 2300, ballast: 915,
    sails: { P: 7.9, E: 3.3, I: 9.39, J: 3.1 },
    hull: 'bluewater', keel: 'long', rudder: 'keelHung', helm: 'tiller', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.59, square: 0.83, spreaders: [1],
    estimated: ['square'],
    sources: ['https://en.wikipedia.org/wiki/Albin_Vega', 'https://vegaklubben.se/informationsmaterial/'],
  },
  {
    id: 'albin-ballad', maker: 'Albin', model: 'Ballad', years: { from: 1971, to: 1982 },
    loa: 9.12, lwl: 6.88, beam: 2.95, draft: 1.55, displacement: 3300, ballast: 1550,
    sails: { P: 9.75, E: 2.84, I: 11.3, J: 3.73 },
    hull: 'bluewater', keel: 'fin', rudder: 'skeg', helm: 'tiller', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.51, square: 0.76, spreaders: [1],
    estimated: ['square'],
    sources: ['https://en.wikipedia.org/wiki/Ballad_30', 'https://www.boat-specs.com/sailing/sailboats/albin-marine/albin-ballad', 'https://www.balladklubben.se/filer/En_kort_presentation.pdf', 'https://www.balladklubben.se/filer/balladonedesignrule2012.pdf'],
  },
  {
    id: 'maxi-68', maker: 'Maxi', model: '68', years: { from: 1975, to: 1981 },
    loa: 6.8, lwl: 5.95, beam: 2.4, draft: 1.28, displacement: 1550, ballast: 650,
    sails: { P: 7.5, E: 2.5, I: 7.3, J: 2.67 },
    hull: 'cruiser', keel: 'fin', rudder: 'outboard', helm: 'tiller', cockpit: 'aft', masts: 1, rig: 'fractional',
    stern: 0.6, square: 0.8, spreaders: [1],
    estimated: ['steering', 'square'],
    note: 'Steering was not stated in the sources; tiller is assumed. Swedish Wikipedia gives a lighter 1.35 t.',
    sources: ['https://goodoldboat.com/saildata/boat/maxi-68/', 'https://www.keelindex.com/boat/maxi-68', 'https://sv.wikipedia.org/wiki/Maxi_68', 'https://www.sailguide.com/batfakta/maxi-68'],
  },
  {
    id: 'maxi-77', maker: 'Maxi', model: '77', years: { from: 1972, to: 1982 },
    loa: 7.7, lwl: 6.75, beam: 2.5, draft: 1.45, displacement: 2000, ballast: 800,
    sails: { P: 7.5, E: 2.5, I: 9.17, J: 3.33 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'outboard', helm: 'tiller', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.63, square: 0.82, spreaders: [1],
    estimated: ['square'],
    sources: ['https://goodoldboat.com/saildata/boat/maxi-77/', 'https://en.wikipedia.org/wiki/Maxi_77', 'https://www.sailguide.com/batfakta/maxi-77'],
  },
  {
    id: 'maxi-fenix', maker: 'Maxi', model: 'Fenix', years: { from: 1981, to: 1989 },
    loa: 8.5, lwl: 7.4, beam: 2.85, draft: 1.5, displacement: 2800, ballast: 975,
    sails: { P: 10, E: 3.6, I: 9.1, J: 3.1 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'spade', helm: 'tiller', cockpit: 'aft', masts: 1, rig: 'fractional',
    stern: 0.62, square: 0.81, spreaders: [1],
    estimated: ['steering', 'square'],
    note: 'Also sold as Maxi Fenix 8.5 and 28. Steering was not stated in the sources; tiller is assumed.',
    sources: ['https://goodoldboat.com/saildata/boat/maxi-fenix/', 'https://www.yachtdatabase.com/en/review.jsp?id=Fenix', 'https://www.sailguide.com/batfakta/maxi-fenix'],
  },
  {
    id: 'maxi-95', maker: 'Maxi', model: '95', years: { from: 1974, to: 1982 },
    loa: 9.5, lwl: 7.8, beam: 3.2, draft: 1.55, displacement: 4300, ballast: 1600,
    sails: { P: 10.6, E: 3.4, I: 11.58, J: 3.33 },
    hull: 'bluewater', keel: 'fin', rudder: 'skeg', helm: 'wheel', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.54, square: 0.77, spreaders: [1],
    estimated: ['square'],
    sources: ['https://goodoldboat.com/saildata/boat/maxi-95/', 'https://www.keelindex.com/boat/maxi-95', 'https://www.sailguide.com/batfakta/maxi-95'],
  },
  {
    id: 'hr-monsun-31', maker: 'Hallberg-Rassy', model: 'Monsun 31', years: { from: 1974, to: 1982 },
    loa: 9.36, lwl: 7.5, beam: 2.87, draft: 1.4, displacement: 4200, ballast: 1900,
    sails: { area: 39 },
    hull: 'bluewater', keel: 'long', rudder: 'keelHung', helm: 'tiller', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.59, square: 0.75, spreaders: [1],
    estimated: ['square'],
    note: 'Some boats have a wheel. Mast dimensions are estimated from the published sail area.',
    sources: ['https://www.hallberg-rassy.com/yachts/previous-models/hallberg-rassy-monsun-31', 'https://en.wikipedia.org/wiki/Hallberg-Rassy_Monsun_31', 'https://www.hallberg-rassy.com/fileadmin/data/yachts/hallberg-rassy_monsun_31/downloads/HRMonsun31Deckplan.jpg'],
  },
  {
    id: 'hr-42e', maker: 'Hallberg-Rassy', model: '42E', years: { from: 1980, to: 1991 },
    loa: 12.93, lwl: 10.5, beam: 3.78, draft: 2.05, displacement: 11500, ballast: 4500,
    sails: { P: 13.08, E: 4.47, I: 14.45, J: 5, mizzen: { P: 7.5, E: 2.5 } },
    hull: 'bluewater', keel: 'fin', rudder: 'skeg', helm: 'wheel', cockpit: 'centre', masts: 2, rig: 'ketch',
    stern: 0.58, square: 0.78, spreaders: [2, 1],
    estimated: ['square'],
    sources: ['https://www.hallberg-rassy.com/yachts/previous-models/hallberg-rassy-42e', 'https://www.sailboat-cruising.com/Hallberg-Rassy-42-Enderlein.html', 'https://www.hallberg-rassy.com/fileadmin/data/yachts/hallberg-rassy_42e/downloads/HR42EStandardSpecEng.pdf'],
  },
  {
    id: 'hr-44', maker: 'Hallberg-Rassy', model: '44', years: { from: 2016, to: 2026 },
    loa: 13.68, lwl: 12.88, beam: 4.2, draft: 2.1, displacement: 13300, ballast: 5300,
    sails: { area: 106.5, air: 21.6, inTriangles: 0.9 },
    hull: 'cruiser', keel: 'fin', rudder: 'twin', helm: 'wheel', cockpit: 'centre', masts: 1, rig: 'fractional',
    stern: 0.85, square: 0.82, spreaders: [3],
    estimated: ['square'],
    note: 'Boom and foretriangle are estimated from the published sail area and mast height.',
    sources: ['https://www.hallberg-rassy.com/yachts/hallberg-rassy-44', 'https://uk.boats.com/reviews/hallberg-rassy-44-review/', 'https://www.hallberg-rassy.com/fileadmin/data/yachts/hallberg-rassy_44/downloads/HR44Deckplan.jpg'],
  },
  {
    id: 'najad-343', maker: 'Najad', model: '343', years: { from: 1981, to: 1989 },
    loa: 10.2, lwl: 8.7, beam: 3.33, draft: 1.65, displacement: 6500, ballast: 2500,
    sails: { P: 11.1, E: 4.35, I: 12.45, J: 3.6 },
    hull: 'bluewater', keel: 'fin', rudder: 'skeg', helm: 'wheel', cockpit: 'centre', masts: 1, rig: 'masthead',
    stern: 0.62, square: 0.78, spreaders: [1],
    estimated: ['square'],
    note: 'Sources disagree on ballast (2.5 or 3 t) and on calling the keel long or fin.',
    sources: ['https://goodoldboat.com/saildata/boat/najadvarvet-najad-343/', 'https://theboatdb.com/boat/najad-yachts-n343-1981', 'https://essex.boatshed.com/najad_343-boat-306571.html', 'https://www.devalk.nl/en/brochure_full/202457/NAJAD-343.html', 'https://www.listingsport.com/fr/sailboats/najad/343'],
  },
  {
    id: 'najad-390', maker: 'Najad', model: '390', years: { from: 1984, to: 1995 },
    loa: 11.75, lwl: 10, beam: 3.5, draft: 1.85, displacement: 9500, ballast: 4000,
    sails: { area: 75, air: 18.5 },
    hull: 'bluewater', keel: 'fin', rudder: 'skeg', helm: 'wheel', cockpit: 'centre', masts: 1, rig: 'masthead',
    stern: 0.59, square: 0.78, spreaders: [2],
    estimated: ['square'],
    note: 'Boom and foretriangle are estimated from the published sail area and mast height.',
    sources: ['https://www.sailboat-cruising.com/Najad-390.html', 'https://www.devalk.nl/en/yachtbrokerage/811999/NAJAD-390.html', 'https://www.listingsport.com/nl/sailboats/najad/390'],
  },
  {
    id: 'bavaria-37', maker: 'Bavaria', model: 'Cruiser 37', years: { from: 2014 },
    loa: 10.9, lwl: 10.2, beam: 3.67, draft: 2.02, displacement: 7450, ballast: 2084,
    sails: { P: 13.58, E: 5.1, I: 14.06, J: 3.73 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'spade', helm: 'twin', cockpit: 'twin', masts: 1, rig: 'fractional',
    stern: 0.86, square: 0.85, spreaders: [2],
    estimated: ['square'],
    note: 'The later Farr design, not the Bavaria 37 of the 1990s and 2000s.',
    sources: ['https://www.bavariayachts.com/sailing-yachts/cruiser-37/data-and-options/', 'https://www.boat-specs.com/sailing/sailboats/bavaria-yachts/bavaria-cruiser-37-standard', 'https://farrdesign.com/resources/726M/726M_S6_1202_A_PROMOTION_DECK_AND_SAILPLAN_Letter.pdf'],
  },
  {
    id: 'bavaria-46', maker: 'Bavaria', model: 'Cruiser 46', years: { from: 2014 },
    loa: 13.6, lwl: 12.92, beam: 4.35, draft: 2.18, displacement: 12254, ballast: 3489,
    sails: { P: 17.19, E: 5.55, I: 18, J: 5.51 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'twin', helm: 'twin', cockpit: 'twin', masts: 1, rig: 'fractional',
    stern: 0.86, square: 0.85, spreaders: [2],
    estimated: ['square'],
    sources: ['https://www.bavariayachts.com/sailing-yachts/cruiser-46/equipment', 'https://www.boat-specs.com/sailing/sailboats/bavaria-yachts/bavaria-cruiser-46-standard', 'https://www.boat-specs.com/bavaria-yachtbau/bavaria-cruiser-45-standard'],
  },
  {
    id: 'first-317', maker: 'Beneteau', model: 'First 31.7', years: { from: 1997, to: 2010 },
    loa: 9.5, lwl: 8.8, beam: 3.23, draft: 1.9, displacement: 3750, ballast: 1025,
    sails: { P: 10.8, E: 3.9, I: 11.87, J: 3.44 },
    hull: 'performance', keel: 'finBulb', rudder: 'spade', helm: 'tiller', cockpit: 'aft', masts: 1, rig: 'fractional',
    stern: 0.8, square: 0.82, spreaders: [2],
    estimated: ['square'],
    sources: ['https://boat-specs.com/sailing/sailboats/beneteau/first-31-7-deep-draft', 'https://www.beneteau.com/us/first-1992-2004/first-317'],
  },
  {
    id: 'first-36', maker: 'Beneteau', model: 'First 36', years: { from: 2022 },
    loa: 11, lwl: 10.26, beam: 3.8, draft: 2.25, displacement: 4800, ballast: 1550,
    sails: { area: 80, air: 17.8, inTriangles: 0.9 },
    hull: 'performance', keel: 'tBulb', rudder: 'twin', helm: 'twin', cockpit: 'twin', masts: 1, rig: 'fractional',
    stern: 0.98, square: 0.88, spreaders: [2],
    estimated: ['square'],
    note: 'Boom and foretriangle are estimated from the published sail area and mast height.',
    sources: ['https://www.cruisingworld.com/sailboats/beneteau-first-36-sailboat-review/', 'https://www.yachtingworld.com/yachts-and-gear/first-look-beneteau-first-36-sam-manuard-designed-performer-135142', 'https://www.beneteau.com/en-us/first/first-36', 'https://sailingmagazine.net/article-2399-first-36.html'],
  },
  {
    id: 'oceanis-401', maker: 'Beneteau', model: 'Oceanis 40.1', years: { from: 2020 },
    loa: 11.99, lwl: 11.7, beam: 4.18, draft: 2.17, displacement: 7985, ballast: 2007,
    sails: { area: 69.8, air: 18.33 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'twin', helm: 'twin', cockpit: 'twin', masts: 1, rig: 'fractional',
    stern: 0.96, square: 0.88, spreaders: [2],
    estimated: ['square'],
    note: 'Deep keel, self-tacking jib. Boom and foretriangle are estimated from the published sail area and mast height.',
    sources: ['https://www.beneteau.com/en/oceanis/oceanis-401', 'https://www.sail-world.com/news/226722/Beneteau-launches-Oceanis-401', 'https://www.yacht.de/en/cruising-yachts/oceanis-40-1-cruising-yacht-with-radical-lines-and-plenty-of-volume/'],
  },
  {
    id: 'catalina-34', group: DECADE(1980), maker: 'Catalina', model: '34', years: { from: 1985, to: 1996 },
    loa: 10.52, lwl: 9.09, beam: 3.58, draft: 1.7, displacement: 5420, ballast: 2268,
    sails: { P: 11.73, E: 3.58, I: 13.41, J: 4.11 },
    hull: 'cruiser', keel: 'fin', rudder: 'spade', helm: 'wheel', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.6, square: 0.82, spreaders: [1],
    estimated: ['stern', 'square'],
    note: '1438 built, Mk I and Mk II together; the figures and years are for the Mk I. The rounded stern makes its width a rough reading.',
    sources: ['https://en.wikipedia.org/wiki/Catalina_34', 'https://boat-specs.com/sailing/sailboats/catalina-yachts/catalina-34-mki-fin-keel', 'https://goodoldboat.com/catalina-34/'],
  },
  {
    id: 'hunter-34', group: DECADE(1980), maker: 'Hunter', model: '34', years: { from: 1983, to: 1987 },
    loa: 10.49, lwl: 8.61, beam: 3.53, draft: 1.68, displacement: 5361, ballast: 2268,
    sails: { P: 12.5, E: 3.58, I: 14.45, J: 4.19 },
    hull: 'cruiser', keel: 'fin', rudder: 'spade', helm: 'wheel', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.66, square: 0.8, spreaders: [2],
    estimated: ['stern', 'square'],
    note: 'About 800 built. The rounded stern makes its width a rough reading.',
    sources: ['https://en.wikipedia.org/wiki/Hunter_34', 'https://www.practical-sailor.com/sailboat-reviews/hunter-34/', 'https://www.keelindex.com/boat/hunter-34'],
  },
  {
    id: 'oceanis-350', group: DECADE(1980), maker: 'Beneteau', model: 'Oceanis 350', years: { from: 1986, to: 1993 },
    loa: 10.1, lwl: 9.13, beam: 3.43, draft: 1.56, displacement: 4800, ballast: 1800,
    sails: { P: 10.9, E: 3.5, I: 12.65, J: 3.9 },
    hull: 'cruiser', keel: 'fin', rudder: 'spade', helm: 'wheel', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.68, square: 0.8, spreaders: [2],
    estimated: ['square'],
    note: '751 built. Sources put the first and last years a year apart.',
    sources: ['https://boat-specs.com/sailing/sailboats/beneteau/oceanis-350-deep-draft', 'https://www.boats.com/reviews/perry-design-review-beneteau-oceanis-350/', 'https://www.practical-sailor.com/sailboat-reviews/beneteau-oceanis-350/'],
  },
  {
    id: 'oceanis-411', group: DECADE(1990), maker: 'Beneteau', model: 'Oceanis 411', years: { from: 1997, to: 2005 },
    loa: 12.5, lwl: 11.25, beam: 3.96, draft: 1.7, displacement: 7800, ballast: 2495,
    sails: { P: 12.6, E: 4.5, I: 14.5, J: 5 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'spade', helm: 'wheel', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.75, square: 0.82, spreaders: [2],
    estimated: ['stern', 'square'],
    note: 'Beneteau reports more than 1400 sold. Also sold as the Oceanis Clipper 411 and the Beneteau 411. Brokers list weights up to 8.5 t.',
    sources: ['https://www.beneteau.com/oceanis-40-years-of-icons-landing', 'https://www.sailboat-cruising.com/Beneteau-411.html', 'https://www.devalk.nl/en/brochure_full/810802/BENETEAU-OCEANIS-411-CLIPPER.html', 'https://www.sailingtheweb.com/en/sailboat/beneteau/oceanis+411+clipper'],
  },
  {
    id: 'oceanis-321', group: DECADE(1990), maker: 'Beneteau', model: 'Oceanis 321', years: { from: 1995, to: 2000 },
    loa: 9.74, lwl: 8.95, beam: 3.42, draft: 1.3, displacement: 4400, ballast: 1361,
    sails: { P: 10.95, E: 4.15, I: 12.8, J: 3.75 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'spade', helm: 'wheel', cockpit: 'aft', masts: 1, rig: 'masthead',
    stern: 0.75, square: 0.82, spreaders: [1],
    estimated: ['square'],
    note: '848 built according to Wikipedia; Yachting Monthly says 420. Sources give first years from 1993 to 1995.',
    sources: ['https://en.wikipedia.org/wiki/Beneteau_Oceanis_321', 'https://goodoldboat.com/saildata/boat/beneteau-oceanis-321/', 'https://www.yachtsnet.co.uk/archives/beneteau-oceanis-321/oceanis-321.htm', 'https://www.yachtingmonthly.com/uncategorized/beneteau-oceanis-321-10114'],
  },
  {
    id: 'j-105', group: DECADE(1990), maker: 'J/Boats', model: 'J/105', years: { from: 1991 },
    loa: 10.5, lwl: 8.99, beam: 3.35, draft: 1.98, displacement: 3515, ballast: 1542,
    sails: { P: 12.65, E: 4.45, I: 12.37, J: 4.12 },
    hull: 'performance', keel: 'finBulb', rudder: 'spade', helm: 'tiller', cockpit: 'aft', masts: 1, rig: 'fractional',
    stern: 0.67, square: 0.77, spreaders: [2],
    estimated: ['square'],
    note: '685 built. A wheel was an option.',
    sources: ['https://www.jboats.com/j105-tech-specs', 'https://en.wikipedia.org/wiki/J/105', 'https://www.boat-specs.com/sailing/sailboats/j-boats/j-105-standard', 'https://www.boats.com/reviews/perry-design-review-j105/'],
  },
  {
    id: 'bavaria-30', group: DECADE(2000), maker: 'Bavaria', model: '30 Cruiser', years: { from: 2005, to: 2007 },
    loa: 9.32, lwl: 8.25, beam: 3.29, draft: 1.85, displacement: 4200, ballast: 1000,
    // Main and overlapping genoa.
    sails: { area: 51.6, air: 14.1, inTriangles: 0.85 },
    hull: 'cruiser', keel: 'fin', rudder: 'spade', helm: 'wheel', cockpit: 'aft', masts: 1, rig: 'fractional',
    stern: 0.78, square: 0.83, spreaders: [2],
    estimated: ['square'],
    note: 'Almost 1900 built in three years. The brochure lists two pairs of spreaders; a broker lists one. Boom and foretriangle are estimated from the published sail area and mast height.',
    sources: ['https://www.yacht.de/en/cruising-yachts/bestsellers-the-15-most-popular-cruising-yachts-of-all-time/', 'https://www.hisse-et-oh.com/store/medias/sailing/5dd/235/353/original/5dd2353539819f3668e1e172.pdf', 'https://yachtsnet.co.uk/archives/bavaria-30-cruiser/bavaria-30-cruiser.htm', 'https://www.devalk.nl/en/brochure_full/808096/BAVARIA-30-CRUISER.html'],
  },
  {
    id: 'hanse-370', group: DECADE(2000), maker: 'Hanse', model: '370', years: { from: 2005, to: 2010 },
    loa: 11.25, lwl: 10.05, beam: 3.75, draft: 1.95, displacement: 7200, ballast: 2280,
    sails: { P: 14.4, E: 5.2, I: 15, J: 4.2 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'spade', helm: 'wheel', cockpit: 'aft', masts: 1, rig: 'fractional',
    stern: 0.84, square: 0.83, spreaders: [2],
    estimated: ['square'],
    note: 'Sources count 600 to 950 built. The epoxy version weighs 6.8 t.',
    sources: ['https://www.yacht.de/en/yachts/cruising-yachts/hanse-370-hanses-hammer-with-potential-to-become-a-grp-classic-in-a-used-boat-test/', 'https://sailboat.guide/hanse/370', 'https://mersetbateaux.com/en/hanse-370-an-elegant-and-versatile-sailing-yacht/', 'https://www.pressreader.com/uk/yachting-monthly/20191101/283381948661395'],
  },
  {
    id: 'j-70', group: DECADE(2010), maker: 'J/Boats', model: 'J/70', years: { from: 2012 },
    loa: 6.93, lwl: 6.24, beam: 2.25, draft: 1.45, displacement: 794, ballast: 286,
    sails: { P: 7.97, E: 2.88, I: 8.16, J: 2.34 },
    hull: 'performance', keel: 'finBulb', rudder: 'outboard', helm: 'tiller', cockpit: 'aft', masts: 1, rig: 'fractional',
    stern: 0.8, square: 0.8, spreaders: [1],
    estimated: ['square', 'spreaders'],
    note: '1740 sold by 2023. The keel lifts for the trailer; the figures are with it down and without crew.',
    sources: ['https://www.yacht.de/en/cruising-yachts/bestsellers-the-15-most-popular-cruising-yachts-of-all-time/', 'https://imgs.yachthub.com/3/0/6/9/2/0/J70_Brochure-_GB.pdf', 'https://en.wikipedia.org/wiki/J/70', 'https://www.boat-specs.com/sailing/sailboats/j-boats/j-70'],
  },
  {
    id: 'oceanis-461', group: DECADE(2010), maker: 'Beneteau', model: 'Oceanis 46.1', years: { from: 2018 },
    loa: 13.65, lwl: 13.24, beam: 4.5, draft: 2.35, displacement: 10760, ballast: 2735,
    sails: { P: 16.82, E: 5.63, I: 17.72, J: 5.72 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'twin', helm: 'twin', cockpit: 'twin', masts: 1, rig: 'fractional',
    stern: 0.96, square: 0.87, spreaders: [2],
    estimated: ['square'],
    note: 'Beneteau reports 654 sold. Deep keel.',
    sources: ['https://www.beneteau.com/oceanis-40-years-of-icons-landing', 'https://www.boat-specs.com/sailing/sailboats/beneteau/oceanis-46-1-deep-draft'],
  },
  {
    id: 'sun-odyssey-409', group: DECADE(2010), maker: 'Jeanneau', model: 'Sun Odyssey 409', years: { from: 2010, to: 2015 },
    loa: 11.98, lwl: 11, beam: 3.99, draft: 2.1, displacement: 7860, ballast: 2260,
    sails: { P: 15, E: 4.9, I: 15.5, J: 4.52 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'spade', helm: 'twin', cockpit: 'twin', masts: 1, rig: 'fractional',
    stern: 0.84, square: 0.85, spreaders: [2],
    estimated: ['square'],
    note: 'About 300 built, then continued as the Sun Odyssey 419. Deep keel.',
    sources: ['https://www.boat-specs.com/sailing/sailboats/jeanneau/sun-odyssey-409-deep-draft', 'https://en.wikipedia.org/wiki/Sun_Odyssey_409'],
  },
  {
    id: 'oceanis-341', group: DECADE(2020), maker: 'Beneteau', model: 'Oceanis 34.1', years: { from: 2021 },
    loa: 9.96, lwl: 9.5, beam: 3.57, draft: 2, displacement: 5470, ballast: 1580,
    sails: { P: 12.66, E: 4.15, I: 12.82, J: 3.65 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'twin', helm: 'twin', cockpit: 'twin', masts: 1, rig: 'fractional',
    stern: 0.95, square: 0.88, spreaders: [2],
    estimated: ['square'],
    note: 'Yacht magazine calls her a bestseller; no sales figure is published. Deep keel, classic mast.',
    sources: ['https://www.yacht.de/en/yachts/cruising-yachts/oceanis-34-1-test-cruising-yacht-bestseller-with-many-faces/', 'https://cdn.yachtbroker.org/media/2840960/V12805_Oceanis_34-1_US_light%202025.pdf', 'https://www.simpsonmarine.com/wp-content/uploads/2021/11/BEN_Brochure_8p-Oceanis-34.1_0721_WEB.pdf'],
  },
  {
    id: 'hanse-460', group: DECADE(2020), maker: 'Hanse', model: '460', years: { from: 2021 },
    loa: 13.87, lwl: 13.05, beam: 4.79, draft: 2.25, displacement: 12600, ballast: 3378,
    sails: { area: 106, air: 21.9, inTriangles: 0.9 },
    hull: 'cruiser', keel: 'finBulb', rudder: 'spade', helm: 'twin', cockpit: 'twin', masts: 1, rig: 'fractional',
    stern: 0.96, square: 0.88, spreaders: [2],
    estimated: ['square'],
    note: 'More than 200 sold by early 2023. The first year is approximate. Boom and foretriangle are estimated from the published sail area and mast height.',
    sources: ['https://www.yachtingworld.com/reviews/boat-tests/hanse-460-review-first-in-a-new-range', 'https://www.sailboat-cruising.com/Hanse-460.html', 'https://www.yacht.de/en/cruising-yachts/hanse-460-single-handed-and-unmistakable-cruising-yacht-on-test/'],
  },
  {
    id: 'nauticat-33', group: TWO, maker: 'Nauticat', model: '33', years: { from: 1967, to: 1997 },
    loa: 10.1, lwl: 8.6, beam: 3.25, draft: 1.25, displacement: 7500, ballast: 1850,
    // Measured on the brochure sail plan, which agrees with the published sail areas.
    sails: { P: 9.2, E: 3.5, I: 10.4, J: 3.05, mizzen: { P: 7.8, E: 2.3 } },
    hull: 'bluewater', keel: 'long', rudder: 'keelHung', helm: 'wheel', cockpit: 'pilothouse', masts: 2, rig: 'ketch',
    stern: 0.35, square: 0.84, spreaders: [1, 1],
    estimated: ['sails', 'stern', 'square'],
    note: 'Sources count 1100 to 1500 built. A motorsailer with a second wheel on the aft deck, which the app does not draw. The real stern is rounded to a point. Sail dimensions were measured on the brochure drawing; the published mast height, 12.9 m, is a metre more than they give.',
    sources: ['https://www.boat-specs.com/sailing/sailboats/siltala-yachts/nauticat-33', 'https://www.sailboat-cruising.com/Nauticat-33.html', 'https://www.yachtingmonthly.com/reviews/yacht-reviews/nauticat-33-motorsailer-classic-solidly-built'],
  },
  {
    id: 'out-island-41', group: TWO, maker: 'Morgan', model: 'Out Island 41', years: { from: 1971, to: 1985 },
    loa: 12.57, lwl: 10.36, beam: 4.21, draft: 1.27, displacement: 12247, ballast: 4082,
    sails: { P: 12.88, E: 3.66, I: 14.94, J: 5.18, mizzen: { P: 8.23, E: 2.74 } },
    hull: 'bluewater', keel: 'long', rudder: 'keelHung', helm: 'wheel', cockpit: 'centre', masts: 2, rig: 'ketch',
    stern: 0.57, square: 0.82, spreaders: [1, 1],
    estimated: ['stern', 'square', 'spreaders'],
    note: 'Between 1000 and 1450 built, sloops and the reshaped 1986–91 Classic included. Weights are the later published ones; early brochures say 10.9 t.',
    sources: ['https://en.wikipedia.org/wiki/Morgan_Out_Island_41', 'https://goodoldboat.com/saildata/boat/morgan-41-oi-ketch/', 'https://www.boats.com/reviews/morgan-out-island-41-affordable-and-comfortable', 'https://www.spinsheet.com/boat-reviews/morgan-out-island-41-used-boat-review'],
  },
  {
    id: 'super-maramu', group: TWO, maker: 'Amel', model: 'Super Maramu 2000', years: { from: 1999, to: 2005 },
    loa: 16, lwl: 12.6, beam: 4.6, draft: 2.05, displacement: 16000, ballast: 5500,
    // Published areas: main 35, mizzen 19, genoa 65 m². The genoa overlaps the mast.
    sails: { area: 119, air: 20.02, inTriangles: 0.85 },
    hull: 'bluewater', keel: 'fin', rudder: 'skeg', helm: 'wheel', cockpit: 'centre', masts: 2, rig: 'ketch',
    stern: 0.52, square: 0.79, spreaders: [2, 1],
    estimated: ['square'],
    note: 'Mast dimensions are estimated from the published sail area and mast height. Another source gives 2000–2007 as build years.',
    sources: ['https://www.boat-specs.com/sailing/sailboats/amel/super-maramu-2000', 'https://sailboat-cruising.com/Amel-Super-Maramu-2000.html'],
  },
  {
    id: 'marco-polo', group: THREE, maker: 'Herreshoff', model: 'Marco Polo', years: { from: 1956, to: 1989 },
    loa: 16.76, lwl: 14.8, beam: 3.05, draft: 1.83, displacement: 17900, ballast: 6500,
    sails: { area: 75, air: 13.2 },
    hull: 'classic', keel: 'long', rudder: 'keelHung', helm: 'wheel', cockpit: 'aft', masts: 3, rig: 'schooner3',
    stern: 0.1, square: 0.84, spreaders: [1, 1, 1],
    // Low sides, steep ends and a full, pointed stern, from the sail plan.
    shape: { stem: { run: 0.06, foot: 0.25 }, transomLift: 0.02, forefootN: 2.4, runN: 2.2, freeboardK: 0.62, sternP: 3.2 },
    estimated: ['ballast', 'sails', 'steering', 'stern', 'square'],
    note: 'L. Francis Herreshoff ocean cruiser of 1945, built by several yards and owners: at least six boats, total unknown. Weight is that of a 1989 ferrocement boat; ballast is not published and is assumed at just over a third of it. Sail area, mast height and waterline were measured on the published sail plan.',
    sources: ['https://wavetrain.net/2020/03/03/star-for-sale-unique-three-masted-herreshoff-marco-polo-schooner-available-in-west-indies/', 'https://www.sailingtexas.com/201801/sherreshoff55101.html', 'https://woodenboat.com/register-wooden-boats/granuaile'],
  },
  {
    id: 'finnish-schooner', group: THREE, maker: '', model: 'Zarya-type schooner', years: { from: 1946, to: 1953 },
    loa: 43.3, lwl: 37.5, beam: 8.97, draft: 3.38, displacement: 580000, ballast: 120000,
    // Three boomed sails, 352 m², and the whole triangle ahead of the foremast.
    sails: { area: 572, air: 30.8 },
    hull: 'classic', keel: 'long', rudder: 'keelHung', helm: 'wheel', cockpit: 'aft', masts: 3, rig: 'schooner3',
    stern: 0.5, square: 0.9, spreaders: [1, 1, 1],
    detail: { bowsprit: 8.2 },
    // A cargo hull: a long, straight keel and full ends.
    shape: { forefootN: 4, runN: 3.4 },
    estimated: ['ballast', 'sails', 'steering', 'stern', 'square'],
    note: 'About 91 built in Finland for the Soviet Union as cargo, fishing and training ships, first with gaff sails. The figures are for Zarya (1952) with her later triangular sails. Deck length and sail plan were measured on a published drawing. Ballast lay inside the hull; the app puts it in the keel, so the stability shown is too good.',
    sources: ['https://en.wikipedia.org/wiki/Zarya_(non-magnetic_ship)', 'https://upload.wikimedia.org/wikipedia/commons/3/32/Schooner_Zarya.gif', 'https://en.wikipedia.org/wiki/Finnish_war_reparations_to_the_Soviet_Union'],
  },
];

export const presetYears = ({ years }: Preset) => (years.to === years.from ? `${years.from}` : years.to ? `${years.from}–${years.to}` : `from ${years.from}`);

export const presetName = ({ maker, model }: Preset) => `${maker} ${model}`.trim();

export const presetById = (id: string | null) => PRESETS.find((p) => p.id === id) ?? null;
