import { structureAt } from './deck';
import type { Design } from './design';
import { deckY, fullness, profileZ, sheerZ } from './hull';
import { longestPanel, tallest, usualSpreaders } from './rig';
import type { Check } from './types';
import type { Format } from './units';

const f1 = (v: number) => v.toFixed(1);
const f2 = (v: number) => v.toFixed(2);

/** ISO 12217-2 stability thresholds, used as an early indication only. */
export function indicativeCategory(massKg: number, avs: number, areaToAvs: number): 'A' | 'B' | 'C' | 'D' | null {
  const energy = massKg * areaToAvs;
  if (massKg >= 3000 && avs >= Math.max(130 - 0.002 * massKg, 100) && energy >= 172000) return 'A';
  if (massKg >= 1500 && avs >= Math.max(130 - 0.005 * massKg, 95) && energy >= 57000) return 'B';
  if (avs >= 90) return 'C';
  if (avs >= 75) return 'D';
  return null;
}

export function runChecks(d: Design, fmt: Format): Check[] {
  const { brief, hull, rig, stability: s, ratios: r, deck, form, hydro, mass, app } = d;
  const out: Check[] = [];
  const add = (id: string, level: Check['level'], title: string, detail: string) => out.push({ id, level, title, detail });
  const L = brief.loa;

  const cat = indicativeCategory(mass.total, s.avs, s.areaToAvs);
  add(
    'avs',
    cat === 'A' ? 'ok' : cat === 'B' ? 'info' : cat === 'C' ? 'warn' : 'fail',
    cat ? `Stability in the range of design category ${cat}` : 'Not enough stability for any category',
    `Righting arm vanishes at ${s.avs.toFixed(0)}° with ${(r.ballast * 100).toFixed(0)} % ballast.` +
      (cat === 'A' ? '' : ' More draft or ballast raises it.'),
  );

  if (s.gm < 0.6) add('gm', 'fail', 'Tender hull', `GM is ${fmt.length(s.gm)}. Add beam or ballast, or make the hull squarer.`);

  if (r.dellenbaugh > 22 || r.dellenbaugh < 0) add('heel', 'warn', 'Heels early', `Dellenbaugh angle ${r.dellenbaugh > 40 || r.dellenbaugh < 0 ? 'over 40' : f1(r.dellenbaugh)}°. Lower the mast or add ballast; 10–18° is usual.`);
  else if (r.dellenbaugh < 7) add('heel', 'info', 'Very stiff', `Dellenbaugh angle ${f1(r.dellenbaugh)}°. Quick motion and high rig loads; the hull could carry more sail.`);
  else add('heel', 'ok', 'Sail-carrying power fits the sail area', `Dellenbaugh angle ${f1(r.dellenbaugh)}°.`);

  const [lo, hi] = rig.spec.lead;
  if (d.lead < lo - 0.01) add('lead', 'warn', 'Weather helm likely', `Lead is ${f1(d.lead * 100)} % of LWL; a ${rig.spec.name.toLowerCase()} wants ${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)} %. The sail plan sits too far aft.`);
  else if (d.lead > hi + 0.01) add('lead', 'warn', 'Lee helm likely', `Lead is ${f1(d.lead * 100)} % of LWL; a ${rig.spec.name.toLowerCase()} wants ${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)} %. The sail plan sits too far forward.`);
  else add('lead', 'ok', 'Helm balance in range', `Centre of effort leads by ${f1(d.lead * 100)} % of LWL.`);

  if (r.capsize > 2) add('capsize', 'warn', 'Capsize screening above 2.0', `Value ${f2(r.capsize)}: too beamy for its weight for ocean passages. Fine for coastal use.`);

  const slender = hydro.lwl / hydro.bwl;
  if (slender < 2.6) add('slender', 'warn', 'Too beamy for the length', `Waterline length/beam is ${f2(slender)}. Expect poor windward work and a hard helm when heeled.`);
  else if (slender > 5) add('slender', 'warn', 'Very narrow', `Waterline length/beam is ${f2(slender)}. Low form stability and little room below.`);

  // Hull shape
  const full = fullness(form.mid);
  if (form.transomWidth > 0.85 && r.dlr > 220) add('stern', 'warn', 'Wide stern on a heavy boat', `At a displacement/length ratio of ${r.dlr.toFixed(0)} it will not plane, so a ${fmt.length(form.transomWidth * brief.beam)} stern mostly drags water along. Narrow it or save weight.`);
  if (form.transomWidth < 0.5 && r.dlr < 130) add('stern', 'info', 'Narrow stern on a light boat', 'Easy motion in following seas, but it gives up reaching speed and stiffness that a light hull could use.');
  if (full > 0.87) add('square', 'info', 'Boxy hull sections', 'Room and stiffness at small heel angles, but flat floors slam upwind.');
  else if (full < 0.66) add('square', 'info', 'Slack hull sections', 'Soft motion and little slamming, but the boat heels easily at first and has less room low down.');

  // Cockpit
  const transom = 2 * deckY(form, L);
  if (brief.cockpit === 'centre' && L < 11.5) add('cockpit', 'warn', `Centre cockpit is tight below ${fmt.length(11.5, 1)}`, 'The aft cabin loses standing height and the boom ends up high.');
  if (brief.cockpit === 'pilothouse' && L < 9.5) add('cockpit', 'warn', `Pilothouse is top-heavy below ${fmt.length(9.5, 1)}`, 'Raised structure dominates the profile and windage.');
  if (deck.wheels.length === 2) {
    const gap = Math.abs(deck.wheels[0].y - deck.wheels[1].y);
    if (gap < 1.4) add('cockpit', 'warn', 'Not enough width for twin wheels', `Pedestals would be ${fmt.length(gap)} apart with a ${fmt.length(transom)} transom. Use one wheel.`);
  }
  // Steering
  if (deck.helm === 'tiller') {
    if (app.stockX - deck.well.x1 > 1.6 || app.stockX < deck.well.x0) add('tiller', 'fail', 'Tiller cannot reach the cockpit', `The rudder stock is ${fmt.length(Math.abs(app.stockX - deck.well.x1), 1)} from the cockpit. Use a wheel.`);
    else if (L > 12 || mass.total > 8000) add('tiller', 'warn', 'Heavy tiller', `Rudder loads at ${fmt.length(L, 1)} and ${fmt.mass(mass.total)} are tiring by hand. Use a wheel or keep a powerful tiller pilot.`);
  }
  if (hull.rudder === 'twin' && transom < 0.6 * brief.beam) add('rudder', 'warn', 'Stern is narrow for a double rudder', `With a ${fmt.length(transom)} transom a single rudder stays immersed when heeled; two add drag for little gain.`);
  if (hull.rudder !== 'twin' && transom > 0.84 * brief.beam && L > 8) add('rudder', 'info', 'Wide stern on a single rudder', 'When heeled hard the blade lifts partly out of the water. A double rudder keeps its grip.');
  if (hull.rudder === 'outboard') {
    const lift = profileZ(form, L);
    if (lift > 0.3) add('outboard', 'warn', 'Counter stern does not suit an outboard rudder', `The transom ends ${fmt.length(lift)} above the water, so much of the rudder is unsupported and the stock is highly loaded.`);
    if (L > 12) add('outboard-size', 'info', 'Outboard rudder on a large boat', 'It is easy to inspect and repair, but exposed when berthing stern-to.');
  }

  const sole = sheerZ(form, (deck.well.x0 + deck.well.x1) / 2) - deck.well.depth;
  const over = rig.masts.filter((m) => m.foot > 0 && m.x < deck.well.x1 && m.x + m.foot > deck.well.x0 + 0.4);
  if (over.length) {
    const clear = Math.min(...over.map((m) => m.zBoom)) - sole;
    if (clear < 1.9) add('boom', 'warn', 'Boom at head height', `${fmt.length(clear)} from cockpit sole to boom. Sit-down helming only.`);
  }

  // Masts
  if (L < rig.spec.lengthRange[0]) add('masts', L < rig.spec.lengthRange[0] * 0.8 ? 'fail' : 'warn', `${rig.spec.name} needs more length`, `Usually built from ${fmt.length(rig.spec.lengthRange[0], 0)}. Extra spars cost weight and windage without splitting a sail that needs splitting.`);
  const mizzen = rig.masts[rig.masts.length - 1];
  if (rig.spec.id === 'yawl' && deck.well.openTransom) add('mizzen', 'fail', 'Mizzen lands in an open transom', 'A yawl mizzen needs an aft deck. Choose a closed cockpit or a ketch.');
  else if (rig.masts.length > 1 && !structureAt(deck, mizzen.x) && mizzen.x > deck.well.x0 - 0.5 && mizzen.x < deck.well.x0) add('mizzen', 'info', 'Mizzen at the companionway', 'The step lands at the forward end of the cockpit, so the companionway must be offset.');
  if (rig.boomLimited) add('boomlen', 'info', 'Boom shortened to fit', 'Sail area was recovered with a taller mast.');

  const main = tallest(rig.masts);
  const usual = usualSpreaders(main.zTop - main.zDeck);
  // A preset with its original spreaders is what was really built, often with heavy solid spars.
  if (main.spreaders === rig.usualSpreaders) { /* nothing to report */ }
  else if (usual - main.spreaders >= 2 || (main.spreaders === 0 && main.zTop - main.zDeck > 8)) add('spreaders', 'warn', 'Long unsupported mast panels', `The longest is ${fmt.length(longestPanel(rig), 1)}. The mast section must be heavier; ${usual} ${usual === 1 ? 'pair' : 'pairs'} of spreaders is usual at this height.`);
  else if (main.spreaders - usual >= 2) add('spreaders', 'info', 'More spreaders than usual', `${usual} ${usual === 1 ? 'pair' : 'pairs'} is common at this height. The mast can be slimmer, but there is more to tune, inspect and fail.`);

  const biggest = Math.max(...rig.sails.map((q) => q.area));
  if (biggest > 90) add('handling', 'info', 'Powered sail handling needed', `Largest sail is ${fmt.area(biggest, 0)}. Plan electric or hydraulic furling, or split the rig.`);

  if (r.headroom < 1.85) add('headroom', L < 9 ? 'info' : 'warn', 'No standing headroom', `About ${fmt.length(r.headroom)} under the coachroof.`);
  if (rig.airDraft > 19.8) add('air', 'info', `Air draft over ${fmt.length(19.8, 1)}`, `${fmt.length(rig.airDraft, 1)} will not pass 65 ft fixed bridges on the US Intracoastal Waterway.`);
  if (app.draft > 2.4) add('draft', 'info', 'Deep draft', `${fmt.length(app.draft)} rules out many marinas and anchorages.`);

  const rank = { fail: 0, warn: 1, info: 2, ok: 3 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
