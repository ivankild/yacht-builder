import type { Design } from '../domain/design';
import { deckY, halfBreadth, section, sheerZ } from '../domain/hull';
import { houndsZ, spreaderLevels, spreaderReach, tallest } from '../domain/rig';
import type { HullForm } from '../domain/types';
import type { Format } from '../domain/units';
import { DimH, type Frame, type Layers, poly, range } from './svg';

interface Props {
  d: Design;
  f: Frame;
  layers: Layers;
  fmt: Format;
  dimRow: number;
}

/** Widest half breadth at each height, then the sheer rising to the stem, as [y, z]. */
export function silhouette(form: HullForm): { side: [number, number][]; sheer: [number, number][] } {
  const L = form.loa;
  const xs = range(0, L, 80);
  const wide = form.maxBeamAt * L;
  const zEdge = sheerZ(form, wide);
  const side = range(0, 1, 40).map((t): [number, number] => {
    const z = -form.tc + (zEdge + form.tc) * t * t;
    return [Math.max(...xs.map((x) => (z <= sheerZ(form, x) ? halfBreadth(form, x, z) : 0))), z];
  });
  return { side, sheer: range(wide, 0, 40).map((x): [number, number] => [deckY(form, x), sheerZ(form, x)]) };
}

/** View from ahead. With hull lines on, it carries the body plan: aft sections left, forward sections right. */
export function FrontView({ d, f, layers, fmt, dimRow }: Props) {
  const { form, app, deck, rig, hydro } = d;
  const { u, v, s } = f;
  const L = form.loa;

  const { side, sheer } = silhouette(form);
  const half = [...side, ...sheer];
  const closed = (pts: [number, number][]) => poly([...pts.map(([y, z]): [number, number] => [u(y), v(z)]), ...[...pts].reverse().map(([y, z]): [number, number] => [u(-y), v(z)])], true);

  const roof = (b: { x0: number; halfWidth: number; height: number }) => {
    const z = sheerZ(form, b.x0 + 0.1 * L);
    const w = Math.min(b.halfWidth, form.beam / 2 - 0.3);
    return closed([[w, z - 0.1], [w * 0.9, z + b.height * 0.92], [w * 0.55, z + b.height + deck.camber * 0.7], [0, z + b.height + deck.camber]]);
  };

  const zWater = side.filter(([, z]) => z <= 0);
  const mast = tallest(rig.masts);
  const chain = Math.min(deckY(form, mast.x), form.beam / 2) - 0.14;
  const zChain = sheerZ(form, mast.x);
  const capAt = houndsZ(rig, mast);
  const spreaders = spreaderLevels(rig, mast).map((z, i) => ({ z, w: spreaderReach(chain, i) }));
  const cap: [number, number][] = [[chain, zChain], ...spreaders.map((p): [number, number] => [p.w, p.z]), [0, capAt]];
  const t = app.keelThickness / 2;

  return (
    <g>
      <path className="dwl" d={`M${u(-form.beam / 2) - 14} ${v(0)}H${u(form.beam / 2) + 14}`} />

      <g className="rigging">
        {[-1, 1].map((k) => <path key={k} d={poly(cap.map(([y, z]) => [u(k * y), v(z)] as [number, number]))} />)}
        {spreaders.map((p) => <path key={p.z} className="spreader" d={`M${u(-p.w)} ${v(p.z)}L${u(0)} ${v(p.z - 0.12)}L${u(p.w)} ${v(p.z)}`} />)}
        {spreaders.map((p, i) => {
          const base = i === 0 ? { w: chain * 0.93, z: zChain } : spreaders[i - 1];
          return [-1, 1].map((k) => <path key={`${i}${k}`} d={`M${u(k * base.w)} ${v(base.z)}L${u(0)} ${v(p.z - 0.15)}`} />);
        })}
      </g>
      <path className="spar" strokeWidth={Math.max(1.6, 0.007 * mast.hoist * s)} d={`M${u(0)} ${v(mast.zDeck)}V${v(mast.zTop + 0.15)}`} />

      <g className="structure">
        {deck.house && <path d={roof(deck.house)} />}
        <path d={roof(deck.roof)} />
      </g>

      <g className="appendage">
        {app.rudderY.map((y) => {
          const zs = app.rudder.map((p) => p.z);
          return <rect key={y} x={u(y) - Math.max(1, 0.05 * s)} width={Math.max(2, 0.1 * s)} y={v(Math.max(...zs))} height={(Math.max(...zs) - Math.min(...zs)) * s} />;
        })}
        {app.board && <path className="board" d={`M${u(-0.05)} ${v(-app.draft)}V${v(app.board[2].z)}H${u(0.05)}V${v(-app.draft)}`} />}
        <path d={closed([[t * 1.1, -form.tc * 0.8], [t, -form.tc - 0.1], [t * 0.75, -app.draft + 0.05], [0, -app.draft]])} />
        {app.bulb && <circle cx={u(0)} cy={v(app.bulb.cz)} r={(app.bulb.diameter / 2) * s} />}
      </g>

      <path className="topsides" d={closed(half)} />
      <path className="antifoul" d={closed([...zWater, [halfAt(side, 0), 0], [0, 0]])} />
      <path className="hull-line" d={closed(half)} />
      {!layers.lines && (
        <>
          <path className="hull-line thin" d={closed(sheer)} />
          <path className="hull-line thin" d={`M${u(0)} ${v(sheerZ(form, 0))}V${v(-form.tc)}`} />
        </>
      )}

      {layers.lines && (
        <g className="lines">
          {range(0, 10, 10).map((i) => {
            const x = Math.min(hydro.xFwd + (hydro.lwl * i) / 10, L);
            const k = i < 5 ? 1 : -1;
            return (
              <g key={i}>
                <path className="station" d={poly(section(form, x, 24).map(([y, z]) => [u(k * y), v(z)] as [number, number]))} />
                {i === 5 && <path className="station" d={poly(section(form, x, 24).map(([y, z]) => [u(y), v(z)] as [number, number]))} />}
              </g>
            );
          })}
          <path className="station" d={`M${u(0)} ${v(sheerZ(form, 0))}V${v(-form.tc)}`} />
        </g>
      )}

      {layers.dims && (
        <DimH x1={u(-hydro.bwl / 2)} x2={u(hydro.bwl / 2)} y={dimRow} from={[v(0) + 5, v(0) + 5]} label={`BWL ${fmt.length(hydro.bwl)}`} />
      )}
    </g>
  );
}

function halfAt(side: [number, number][], z: number): number {
  const i = side.findIndex((p) => p[1] >= z);
  if (i <= 0) return side[0][0];
  const [y0, z0] = side[i - 1];
  const [y1, z1] = side[i];
  return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
}
