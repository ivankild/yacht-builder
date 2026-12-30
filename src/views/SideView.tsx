import { profileProps } from '../domain/appendages';
import { tillerTip } from '../domain/deck';
import type { Design } from '../domain/design';
import { buttockZ, deckY, profileZ, sheerZ, waterlineEnds } from '../domain/hull';
import { houndsZ, spreaderLevels, tallest } from '../domain/rig';
import type { Mast, Pt, Sail } from '../domain/types';
import type { Format } from '../domain/units';
import { Centre, DimH, DimV, type Frame, type Layers, mapPts, poly, range } from './svg';

interface Props {
  d: Design;
  f: Frame;
  layers: Layers;
  fmt: Format;
  /** Pixel columns/rows where outer dimension lines run. */
  dimRow: number;
  dimCol: number;
}

const onMast = (m: Mast, z: number): Pt => ({ x: m.x + (z - m.zDeck) * m.rake, z });
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });

function SailShape({ sail, d, f }: { sail: Sail; d: Design; f: Frame }) {
  const [tack, clew, head] = sail.tri;
  const P = ({ x, z }: Pt) => `${f.u(x).toFixed(2)} ${f.v(z).toFixed(2)}`;
  if (sail.kind === 'main') {
    const foot = clew.x - tack.x;
    const roach = d.hull.id === 'performance' ? 0.3 : d.hull.id === 'cruiser' ? 0.19 : 0.1;
    const board = { x: head.x + foot * (roach > 0.25 ? 0.2 : 0.05), z: head.z - 0.05 };
    const bulge = mix(clew, board, 0.55);
    const ctrl = { x: bulge.x + foot * roach * 2, z: bulge.z };
    const leech = (t: number): Pt => {
      const u = 1 - t;
      return { x: u * u * clew.x + 2 * u * t * ctrl.x + t * t * board.x, z: u * u * clew.z + 2 * u * t * ctrl.z + t * t * board.z };
    };
    return (
      <g>
        <path className="sail" d={`M${P(tack)}L${P(clew)}Q${P(ctrl)} ${P(board)}L${P(head)}Z`} />
        {[0.2, 0.4, 0.6, 0.79].map((t) => {
          const e = leech(t);
          const lz = tack.z + (head.z - tack.z) * Math.min(t * 0.96, 1);
          const luff = { x: tack.x + ((head.x - tack.x) * (lz - tack.z)) / (head.z - tack.z), z: lz };
          return <path key={t} className="batten" d={`M${P(e)}L${P(mix(e, luff, d.hull.id === 'performance' ? 1 : 0.55))}`} />;
        })}
        {[0.13, 0.27].map((t) => {
          const e = leech(t);
          return <path key={t} className="reef" d={`M${P({ x: tack.x + (head.x - tack.x) * t, z: tack.z + (head.z - tack.z) * t + 0.08 })}L${P(e)}`} />;
        })}
      </g>
    );
  }
  // Headsails: set on the stay, clew raised clear of the deck.
  const stay = sail.id === 'jib' ? { x: tack.x, z: sheerZ(d.form, tack.x) } : tack;
  const a = mix(stay, head, 0.025);
  const h = mix(stay, head, sail.id === 'jib' && d.rig.spec.id === 'cutter' ? 0.94 : 0.965);
  const lift = sail.id === 'jib' ? (d.rig.spec.id === 'cutter' ? 0.17 : 0.075) : sail.id.startsWith('stay') && sail.reference ? 0.02 : 0.1;
  const c = { x: clew.x - (clew.x - a.x) * 0.05, z: clew.z + (head.z - clew.z) * lift };
  const m = mix(c, h, 0.5);
  const footMid = mix(a, c, 0.5);
  return <path className="sail jib" d={`M${P(a)}Q${P({ x: footMid.x, z: footMid.z - 0.12 })} ${P(c)}Q${P({ x: m.x - (clew.x - a.x) * 0.06, z: m.z })} ${P(h)}Z`} />;
}

export function SideView({ d, f, layers, fmt, dimRow, dimCol }: Props) {
  const { form, app, deck, rig, hydro } = d;
  const L = form.loa;
  const { u, v, s } = f;
  // Dense near the stem, where the profile turns quickly.
  const xs = [...range(0, 0.1 * L, 30), ...range(0.1 * L, L, 70).slice(1)];
  const sheer = xs.map((x): Pt => ({ x, z: sheerZ(form, x) }));
  const keelLine = xs.map((x): Pt => ({ x, z: profileZ(form, x) }));
  const outline = [...sheer, ...[...keelLine].reverse()];
  const wet = [{ x: hydro.xFwd, z: 0 }, ...keelLine.filter((p) => p.z < 0), { x: hydro.xAft, z: 0 }];
  const stripe = (z: number) => waterlineEnds(form, z);
  const [b0, b1] = stripe(0.09);

  const top = (x: number, h: number) => ({ x, z: sheerZ(form, x) + h });
  const house = (b: { x0: number; x1: number; height: number }, slope: number): Pt[] => [
    top(b.x0, 0),
    top(b.x0 + slope, b.height * 0.8),
    top(b.x0 + slope * 2, b.height),
    top(b.x1 - 0.12, b.height + deck.camber * 0.4),
    top(b.x1, 0),
  ];
  const portlights = (b: { x0: number; x1: number; height: number }, start: number, lo: number, hi: number) => {
    const n = Math.max(2, Math.round((b.x1 - b.x0 - start) / 1.15));
    const w = (b.x1 - b.x0 - start - 0.3) / n;
    return range(0, n - 1, n - 1).map((i) => {
      const a = b.x0 + start + i * w;
      return [top(a + 0.06, b.height * lo), top(a + 0.06, b.height * hi), top(a + w - 0.12, b.height * hi), top(a + w - 0.12, b.height * lo)];
    });
  };
  const railH = Math.min(0.62, 0.045 * L + 0.18);
  const posts = range(0.09 * L, 0.93 * L, Math.max(3, Math.round((0.84 * L) / 2)));
  const coaming = [top(deck.well.x0 - 0.05, 0), top(deck.well.x0 + 0.1, 0.24), top(deck.well.x1 - (deck.well.openTransom ? 0.9 : 0.15), 0.2), top(deck.well.x1 - (deck.well.openTransom ? 0.3 : 0), 0)];

  const fore = rig.masts[0];
  const stayFoot = { x: fore.forestay[0].x, z: sheerZ(form, fore.forestay[0].x) };
  const sprit = -stayFoot.x;
  const highest = tallest(rig.masts);
  const sail0 = rig.sails.find((q) => q.kind === 'main');
  const line = (a: Pt, b: Pt) => poly(mapPts(f, [a, b]));
  const mastW = Math.max(1.6, 0.0085 * highest.hoist * s);

  return (
    <g>
      <path className="dwl" d={`M${u(L) - 26} ${v(0)}H${u(0) + 26}`} />

      {/* appendages sit behind the hull */}
      <g className="appendage">
        {app.board && <path className="board" d={poly(mapPts(f, app.board), true)} />}
        {app.skeg && <path d={poly(mapPts(f, app.skeg), true)} />}
        <path d={poly(mapPts(f, app.rudder), true)} />
        <path d={poly(mapPts(f, app.keel), true)} />
        {app.bulb && <ellipse cx={u(app.bulb.cx)} cy={v(app.bulb.cz)} rx={(app.bulb.length / 2) * s} ry={(app.bulb.diameter / 2) * s} />}
      </g>

      {/* rails and deck structures */}
      <g className="rail">
        <path d={poly(mapPts(f, posts.map((x) => top(x, railH))))} />
        <path d={poly(mapPts(f, posts.map((x) => top(x, railH * 0.52))))} />
        {posts.map((x) => <path key={x} d={line(top(x, 0), top(x, railH))} />)}
        <path className="pulpit" d={poly(mapPts(f, [top(0.09 * L, 0), top(0.09 * L, railH), top(-0.01 * L, railH * 1.05), top(0.02 * L, 0)]))} />
        <path className="pulpit" d={poly(mapPts(f, [top(0.93 * L, 0), top(0.93 * L, railH), top(L, railH), top(L, 0)]))} />
      </g>
      {deck.wheels.slice(0, 1).map((w) => {
        const rw = Math.min(0.5, 0.035 * L);
        const z = sheerZ(form, w.x) - deck.well.depth + 0.95;
        return <ellipse key="w" className="wheel" cx={u(w.x)} cy={v(z)} rx={Math.max(1.5, 0.06 * s)} ry={rw * s} />;
      })}
      {deck.helm === 'tiller' && <path className="wheel" d={line({ x: app.stockX, z: sheerZ(form, Math.min(app.stockX, L)) + 0.08 }, top(tillerTip(deck, app.stockX, L), 0.3))} />}
      <g className="structure">
        <path d={poly(mapPts(f, coaming), true)} />
        {deck.aftCabin && <path d={poly(mapPts(f, house(deck.aftCabin, 0.05)), true)} />}
        <path d={poly(mapPts(f, house(deck.roof, Math.min(0.09 * L, 1.2))), true)} />
        {deck.house && <path d={poly(mapPts(f, house(deck.house, 0.35)), true)} />}
      </g>
      <g className="glass">
        {portlights(deck.roof, Math.min(0.2 * L, 2.4, 0.45 * (deck.roof.x1 - deck.roof.x0)), 0.36, 0.72).map((p, i) => (deck.house && p[2].x > deck.house.x0 ? null : <path key={i} d={poly(mapPts(f, p), true)} />))}
        {deck.aftCabin && portlights(deck.aftCabin, 0.35, 0.36, 0.72).map((p, i) => <path key={i} d={poly(mapPts(f, p), true)} />)}
        {deck.house && portlights(deck.house, 0.85, 0.52, 0.88).map((p, i) => <path key={i} d={poly(mapPts(f, p), true)} />)}
      </g>

      {/* hull */}
      <path className="topsides" d={poly(mapPts(f, outline), true)} />
      <path className="antifoul" d={poly(mapPts(f, wet), true)} />
      <path className="boot" strokeWidth={Math.max(1, 0.05 * s)} d={`M${u(b0)} ${v(0.09)}H${u(b1)}`} />
      <path className="hull-line" d={poly(mapPts(f, outline), true)} />

      {layers.lines && (
        <g className="lines">
          {range(0, 10, 10).map((i) => {
            const x = hydro.xFwd + (hydro.lwl * i) / 10;
            return (
              <g key={i}>
                <path className="station" d={line({ x, z: sheerZ(form, x) }, { x, z: profileZ(form, x) })} />
              </g>
            );
          })}
          {[-0.66, -0.33].map((k) => {
            const [a, b] = waterlineEnds(form, k * form.tc);
            return <path key={k} className="waterline" d={line({ x: a, z: k * form.tc }, { x: b, z: k * form.tc })} />;
          })}
          {[0.35, 0.65].map((k) => {
            const [a, b] = waterlineEnds(form, k * form.freeboard);
            return <path key={k} className="waterline" d={line({ x: a, z: k * form.freeboard }, { x: b, z: k * form.freeboard })} />;
          })}
          {[0.25, 0.5, 0.75].map((k) => {
            const y = (k * form.beam) / 2;
            const pts = range(0, L, 160)
              .filter((x) => deckY(form, x) > y)
              .map((x): Pt => ({ x, z: buttockZ(form, x, y) ?? 0 }));
            return <path key={k} className="buttock" d={poly(mapPts(f, pts))} />;
          })}
        </g>
      )}

      {/* rig */}
      {layers.sails && [...rig.sails].map((q) => <SailShape key={q.id} sail={q} d={d} f={f} />)}
      <g className="rigging">
        <path d={line(stayFoot, fore.forestay[1])} />
        {rig.masts.slice(1).map((m) => m.forestay.length > 0 && <path key={m.name} d={line(m.forestay[0], m.forestay[1])} />)}
        {rig.masts.length > 1 && rig.masts.slice(1).map((m, i) => <path key={m.name} d={line(onMast(rig.masts[i], rig.masts[i].zTop), onMast(m, m.zTop))} />)}
        {rig.backstay && <path d={line(onMast(rig.masts[rig.masts.length - 1], rig.masts[rig.masts.length - 1].zTop), top(L - 0.05, 0.05))} />}
        {rig.masts.map((m) => <path key={m.name} d={line(onMast(m, houndsZ(rig, m)), top(m.x + 0.018 * L, 0))} />)}
        {rig.masts.map((m) => spreaderLevels(rig, m).map((z) => <path key={`${m.name}${z}`} className="spreader" d={line(onMast(m, z), { x: onMast(m, z).x + 0.1 * form.beam, z: z + 0.05 })} />))}
      </g>
      {sprit > 0 && (
        <g className="spar">
          <path strokeWidth={mastW * 0.8} d={line(top(0.03 * L, 0.05), stayFoot)} />
          <path className="bobstay" d={line(stayFoot, { x: hydro.xFwd * 0.6, z: profileZ(form, hydro.xFwd * 0.6) })} />
        </g>
      )}
      {rig.masts.map((m) => {
        const mainW = mastW * Math.max(0.7, m.hoist / highest.hoist);
        return (
          <g key={m.name} className="spar">
            <path strokeWidth={mainW} d={line(onMast(m, m.zDeck), onMast(m, m.zTop + 0.15))} />
            {m.foot > 0 && <path strokeWidth={mainW * 0.95} d={line(onMast(m, m.zBoom - 0.06), { x: onMast(m, m.zBoom).x + m.foot + 0.1, z: m.zBoom - 0.06 })} />}
          </g>
        );
      })}

      {layers.lines &&
        range(0, 10, 10).map((i) => {
          const x = hydro.xFwd + (hydro.lwl * i) / 10;
          return <text key={i} className="tiny" x={u(x)} y={v(sheerZ(form, x) + railH) - 5} textAnchor="middle">{i}</text>;
        })}

      {layers.centres && (
        <g>
          <path className="lead-line" d={`M${u(rig.ce.x)} ${v(rig.ce.z)}V${v(d.clr.z)}`} />
          <Centre x={u(rig.ce.x)} y={v(rig.ce.z)} label="CE" />
          <Centre x={u(d.clr.x)} y={v(d.clr.z)} label="CLR" side="left" />
          <Centre x={u(hydro.lcb)} y={v(hydro.kbz)} label="CB" />
          <Centre x={u(hydro.lcb)} y={v(d.mass.vcg + (Math.abs(d.mass.vcg - hydro.kbz) * s < 13 ? 14 / s : 0))} label="CG" />
        </g>
      )}

      {layers.dims && (
        <g>
          <DimH x1={u(0)} x2={u(L)} y={dimRow + 18} from={[v(profileZ(form, 0)) + 6, v(profileZ(form, L)) + 6]} label={`LOA ${fmt.length(L)}`} />
          <DimH x1={u(hydro.xFwd)} x2={u(hydro.xAft)} y={dimRow} from={[v(0) + 6, v(0) + 6]} label={`LWL ${fmt.length(hydro.lwl)}`} />
          <DimV y1={v(rig.airDraft)} y2={v(0)} x={dimCol} from={[u(highest.x) - 8, u(L) - 4]} label={`Air draft ${fmt.length(rig.airDraft, 1)}`} />
          <DimV y1={v(0)} y2={v(-app.draft)} x={dimCol} from={[u(L) - 4, u(profileProps(app.keel).x) - 10]} label={fmt.length(app.draft)} />
          {sail0 && s > 14 && (
            <>
              <DimV y1={v(sail0.tri[2].z)} y2={v(sail0.tri[0].z)} x={u(sail0.tri[0].x) + 12} side="right" label={`P ${fmt.length(sail0.tri[2].z - sail0.tri[0].z, 1)}`} />
              <DimH x1={u(sail0.tri[0].x)} x2={u(sail0.tri[1].x)} y={v(sail0.tri[0].z) - 9} label={`E ${fmt.length(sail0.tri[1].x - sail0.tri[0].x, 1)}`} />
            </>
          )}
        </g>
      )}
    </g>
  );
}
