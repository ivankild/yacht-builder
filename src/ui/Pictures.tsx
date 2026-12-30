import { type ReactNode, useMemo } from 'react';
import { deckLayout, tillerTip } from '../domain/deck';
import { createDesign, type Design, rudderIdOf } from '../domain/design';
import { deckY, profileZ, section, sheerZ, withFullness } from '../domain/hull';
import type { CockpitId, HelmId, HullForm, MastCount, RigId, RudderId } from '../domain/types';
import { poly, range } from '../views/svg';

/**
 * Small pictures for the controls. Boats are drawn from the geometry of a design, bow to the right
 * as on the drawing sheet. All are decorative: the text beside them says the same.
 */
function Picture({ w, h, className = '', children }: { w: number; h: number; className?: string; children: ReactNode }) {
  return <svg className={`picture ${className}`} viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">{children}</svg>;
}

type Map1 = (m: number) => number;
const mirrored = (pts: [number, number][], u: Map1, v: Map1) => poly([...pts.map(([a, b]): [number, number] => [u(a), v(b)]), ...[...pts].reverse().map(([a, b]): [number, number] => [u(a), v(-b)])], true);
/** The same for a section, where the half breadth comes first and lies across. */
const fromBehind = (pts: [number, number][], u: Map1, v: Map1) => poly([...pts.map(([y, z]): [number, number] => [u(y), v(z)]), ...[...pts].reverse().map(([y, z]): [number, number] => [u(-y), v(z)])], true);

function Profile({ d, u, v, s }: { d: Design; u: Map1; v: Map1; s: number }) {
  const L = d.form.loa;
  const xs = [...range(0, 0.1 * L, 12), ...range(0.1 * L, L, 24).slice(1)];
  const hull = poly([...xs.map((x): [number, number] => [u(x), v(sheerZ(d.form, x))]), ...[...xs].reverse().map((x): [number, number] => [u(x), v(profileZ(d.form, x))])], true);
  const shape = (p: { x: number; z: number }[]) => poly(p.map((q) => [u(q.x), v(q.z)]), true);
  return (
    <>
      {d.app.board && <path className="faint" d={shape(d.app.board)} />}
      <path d={shape(d.app.keel)} />
      <path d={shape(d.app.rudder)} />
      {d.app.bulb && <ellipse cx={u(d.app.bulb.cx)} cy={v(d.app.bulb.cz)} rx={(d.app.bulb.length / 2) * s} ry={(d.app.bulb.diameter / 2) * s} />}
      <path d={hull} />
    </>
  );
}

export function HullPicture({ d }: { d: Design }) {
  const L = d.form.loa;
  const s = 88 / L;
  return <Picture w={92} h={40}><Profile d={d} u={(x) => 2 + (L - x) * s} v={(z) => 15 - z * s} s={s} /></Picture>;
}

/** The whole boat under sail, fitted into the box. */
export function BoatPicture({ d, w, h }: { d: Design; w: number; h: number }) {
  const { form, app, rig } = d;
  const L = form.loa;
  const aft = Math.max(0, ...rig.sails.map((q) => q.tri[1].x - L), ...app.rudder.map((p) => p.x - L));
  const fore = Math.max(0, -rig.masts[0].forestay[0].x);
  const span = L + aft + fore;
  const s = Math.min((w - 4) / span, (h - 4) / (rig.airDraft + app.draft));
  const left = (w - span * s) / 2;
  const u = (x: number) => left + (L + aft - x) * s;
  const v = (z: number) => h - 2 - (app.draft + z) * s;
  const at = (x: number, z: number) => `${u(x).toFixed(1)} ${v(z).toFixed(1)}`;
  return (
    <Picture w={w} h={h}>
      {rig.sails.map(({ id, kind, tri: [tack, clew, head] }) => {
        const belly = kind === 'main' ? 0.3 : -0.06;
        const mid = { x: (clew.x + head.x) / 2 + (clew.x - tack.x) * belly, z: (clew.z + head.z) / 2 };
        return <path key={id} className="sail" d={`M${at(tack.x, tack.z)}L${at(clew.x, clew.z)}Q${at(mid.x, mid.z)} ${at(head.x, head.z)}Z`} />;
      })}
      {rig.masts.map((m) => <path key={m.name} className="line" d={`M${at(m.x, m.zDeck)}L${at(m.x + (m.zTop - m.zDeck) * m.rake, m.zTop)}`} />)}
      {fore > 0 && <path className="line" d={`M${at(0.05 * L, sheerZ(form, 0.05 * L))}L${at(-fore, sheerZ(form, 0))}`} />}
      <Profile d={d} u={u} v={v} s={s} />
    </Picture>
  );
}

/** The current boat with another sail plan. Computed only while it is on screen. */
export function RigPicture({ d, rig }: { d: Design; rig: RigId }) {
  const shown = useMemo(
    () => (d.rig.spec.id === rig ? d : createDesign(d.brief, d.hull.id, rig, d.tuning, { helm: d.deck.helm, rudder: rudderIdOf(d.hull.rudder), preset: d.preset })),
    [d, rig],
  );
  return <BoatPicture d={shown} w={76} h={68} />;
}

/** Deck from above with one cockpit on the current hull. */
export function DeckPicture({ d, cockpit }: { d: Design; cockpit: CockpitId }) {
  const { form, app } = d;
  const L = form.loa;
  const deck = deckLayout(cockpit, d.deck.helm, form);
  const s = Math.min(88 / L, 40 / form.beam);
  const u = (x: number) => 46 + (L / 2 - x) * s;
  const v = (y: number) => 22 + y * s;
  const block = (b: { x0: number; x1: number; halfWidth: number }, className: string, rx: number) => (
    <rect className={className} x={u(b.x1)} width={(b.x1 - b.x0) * s} y={v(-b.halfWidth)} height={2 * b.halfWidth * s} rx={rx} />
  );
  const w = deck.well;
  const r = Math.max(2.5, w.halfWidth * s * (deck.wheels.length > 1 ? 0.32 : 0.6));
  return (
    <Picture w={92} h={44}>
      <path className="deck" d={mirrored(range(0, 1, 40).map((t): [number, number] => [L * t * t, deckY(form, L * t * t)]), u, v)} />
      {block(deck.roof, 'roof', 3)}
      {deck.aftCabin && block(deck.aftCabin, 'roof', 2)}
      {block(w, 'well', w.openTransom ? 0 : 1.5)}
      {deck.house && block(deck.house, 'glass', 3)}
      {deck.wheels.map((h) => <path key={h.y} className="line thick" d={`M${u(h.x)} ${v(h.y) - r}v${2 * r}`} />)}
      {deck.helm === 'tiller' && <path className="line thick" d={`M${u(Math.min(app.stockX, L))} ${v(0)}L${u(tillerTip(deck, app.stockX, L))} ${v(0) - 1}`} />}
    </Picture>
  );
}

/** Rudders seen from behind, below the real transom and widest section. */
export function RudderPicture({ d, rudder }: { d: Design; rudder: RudderId }) {
  const { form, app } = d;
  const L = form.loa;
  const deep = Math.min(...app.rudder.map((p) => p.z), -form.tc);
  const s = Math.min(48 / form.beam, 30 / (sheerZ(form, L) + 0.3 - deep));
  const u = (y: number) => 26 + y * s;
  const v = (z: number) => 32 + (deep - z) * s;
  const width = Math.max(3, 0.12 * s);
  const top = rudder === 'outboard' ? sheerZ(form, L) + 0.2 : profileZ(form, 0.95 * L);
  const at = rudder === 'twin' ? 0.3 * form.beam * form.transomWidth : 0;
  return (
    <Picture w={52} h={34}>
      <path className="faint" d={fromBehind(section(form, form.maxBeamAt * L), u, v)} />
      <path className="deck" d={fromBehind(section(form, L), u, v)} />
      {(at ? [-1, 1] : [0]).map((k) => <path key={k} className="blade" strokeWidth={width} d={`M${u(k * at)} ${v(top)}L${u(k * at * 1.25)} ${v(deep)}`} />)}
    </Picture>
  );
}

function Wheel({ x, r }: { x: number; r: number }) {
  return (
    <g className="line">
      <circle cx={x} cy={13} r={r} strokeWidth={2} />
      {[0, 60, 120].map((a) => <path key={a} d={`M${x - r} 13h${2 * r}`} transform={`rotate(${a} ${x} 13)`} />)}
      <path className="thick" d={`M${x} ${13 + r}V31`} />
    </g>
  );
}

export function HelmPicture({ helm }: { helm: HelmId }) {
  return (
    <Picture w={52} h={34}>
      {helm === 'wheel' && <Wheel x={26} r={11} />}
      {helm === 'twin' && <><Wheel x={13} r={9} /><Wheel x={39} r={9} /></>}
      {helm === 'tiller' && <><path d="M7 13h5v18H7z" /><path className="line" strokeWidth={3.5} d="M9 14Q22 15 45 6" /></>}
    </Picture>
  );
}

/** Mast positions and heights on a 60 by 36 picture, bow to the right. */
const MASTS: Record<MastCount, [number, number][]> = { 1: [[35, 26]], 2: [[17, 17], [36, 26]], 3: [[17, 19], [28, 25], [40, 22]] };

export function MastsPicture({ masts }: { masts: MastCount }) {
  const [bowX, bowH] = MASTS[masts][MASTS[masts].length - 1];
  return (
    <Picture w={60} h={36}>
      <path d="M6 30H55L49 35H9Z" />
      <path className="sail" d={`M${bowX + 1.5} 27L54 28.5L${bowX + 1.5} ${31 - bowH}Z`} />
      {MASTS[masts].map(([x, height], i) => {
        const foot = masts === 1 ? 20 : i === 0 ? 10 : x - MASTS[masts][i - 1][0] - 2;
        return (
          <g key={x}>
            <path className="sail" d={`M${x} 27H${x - foot}Q${x - foot * 0.75} ${27 - height * 0.55} ${x} ${30 - height}Z`} />
            <path className="line" d={`M${x} 30V${29 - height}`} />
          </g>
        );
      })}
    </Picture>
  );
}

export function SpreadersPicture({ pairs }: { pairs: number }) {
  return (
    <Picture w={24} h={36}>
      <path className="line thick" d="M12 35V2" />
      <path className="line fine" d={`M12 3L${pairs ? 4 : 3} ${pairs ? 35 - 32 * (pairs / (pairs + 1)) : 35}L3 35M12 3L${pairs ? 20 : 21} ${pairs ? 35 - 32 * (pairs / (pairs + 1)) : 35}L21 35`} />
      {Array.from({ length: pairs }, (_, i) => i + 1).map((i) => <path key={i} className="line" d={`M4 ${35 - (32 * i) / (pairs + 1)}H20`} />)}
    </Picture>
  );
}

/** Deck outline with the transom marked; the starting width stays as a dashed line. */
export function SternPicture({ form, base }: { form: HullForm; base: number }) {
  const L = form.loa;
  const s = Math.min(136 / L, 44 / form.beam);
  const u = (x: number) => 70 + (L / 2 - x) * s;
  const v = (y: number) => 24 + y * s;
  const outline = (f: HullForm) => mirrored(range(0, 1, 50).map((t): [number, number] => [L * t * t, deckY(f, L * t * t)]), u, v);
  const half = deckY(form, L);
  return (
    <Picture w={140} h={48}>
      <path className="deck" d={outline(form)} />
      {base !== form.transomWidth && <path className="ghost" d={outline({ ...form, transomWidth: base })} />}
      <path className="mark" d={`M${u(L)} ${v(-half)}V${v(half)}`} />
    </Picture>
  );
}

/** Widest section inside its bounding box; the starting shape stays as a dashed line. */
export function SectionPicture({ form, base, changed }: { form: HullForm; base: number; changed: boolean }) {
  const x = form.maxBeamAt * form.loa;
  const top = sheerZ(form, x);
  const deep = profileZ(form, x);
  const s = Math.min(136 / form.beam, 44 / (top - deep));
  const u = (y: number) => 70 + y * s;
  const v = (z: number) => 2 + (top - z) * s;
  return (
    <Picture w={140} h={48}>
      <rect className="box" x={u(-form.beam / 2)} y={v(top)} width={form.beam * s} height={(top - deep) * s} />
      <path className="deck" d={fromBehind(section(form, x), u, v)} />
      {changed && <path className="ghost" d={fromBehind(section({ ...form, ...withFullness(form, base) }, x), u, v)} />}
    </Picture>
  );
}
