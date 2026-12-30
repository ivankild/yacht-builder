import type { Design } from '../domain/design';
import { tillerTip } from '../domain/deck';
import { deckY, halfBreadth, waterlineEnds } from '../domain/hull';
import type { Format } from '../domain/units';
import { DimH, DimV, type Frame, type Layers, poly, range } from './svg';

interface Props {
  d: Design;
  f: Frame;
  layers: Layers;
  fmt: Format;
  dimCol: number;
  showLength: boolean;
}

export function TopView({ d, f, layers, fmt, dimCol, showLength }: Props) {
  const { form, deck, rig, app } = d;
  const L = form.loa;
  const { u, v, s } = f;
  const xs = [...range(0, 0.08 * L, 24), ...range(0.08 * L, L, 60).slice(1)];

  /** Closed symmetric outline from a half-breadth function. */
  const symmetric = (pts: { x: number; y: number }[]) =>
    poly([...pts.map(({ x, y }): [number, number] => [u(x), v(y)]), ...[...pts].reverse().map(({ x, y }): [number, number] => [u(x), v(-y)])], true);

  const edge = xs.map((x) => ({ x, y: deckY(form, x) }));
  const rail = edge.filter((p) => p.y > 0.12 && p.x < L - 0.06).map((p) => ({ x: p.x, y: p.y - 0.07 }));

  /** Structures taper forward and keep a side deck. */
  const block = (b: { x0: number; x1: number; halfWidth: number }, nose: number) =>
    symmetric([
      { x: b.x0, y: 0 },
      ...range(0, 1, 28).map((q) => q * q).map((t) => ({ x: b.x0 + nose * t, y: Math.min(b.halfWidth, deckY(form, b.x0 + nose * t) - 0.3) * Math.sqrt(1 - (1 - t) ** 2.4) })),
      ...range(b.x0 + nose, b.x1, 8).map((x) => ({ x, y: Math.min(b.halfWidth, deckY(form, x) - 0.3) })),
    ].map((p) => ({ x: p.x, y: Math.max(0, p.y) })));

  const rect = (x0: number, x1: number, y0: number, y1: number, r = 0.08) => ({
    x: Math.min(u(x0), u(x1)),
    y: Math.min(v(y0), v(y1)),
    width: Math.abs(u(x1) - u(x0)),
    height: Math.abs(v(y1) - v(y0)),
    rx: r * s,
  });

  const w = deck.well;
  const seat = w.halfWidth * (w.openTransom ? 0.42 : 0.46);
  const seatEnd = w.openTransom ? w.x1 - Math.min(1.9, (w.x1 - w.x0) * 0.45) : w.x1 - 0.1;
  const hatch = Math.min(0.62, 0.052 * L);
  const roofHatch = deck.roof.x0 + (deck.roof.x1 - deck.roof.x0) * 0.32;
  const wheelR = deck.wheels.length === 2 ? Math.min(0.5, w.halfWidth * 0.32) : Math.min(0.55, w.halfWidth * 0.55);
  const keelX = [Math.min(...app.keel.map((p) => p.x)), Math.max(...app.keel.map((p) => p.x))];
  const sheets = rig.sails.filter((q) => q.kind === 'main');

  return (
    <g>
      <path className="centreline" d={`M${u(L) - 18} ${v(0)}H${u(0) + 18}`} />
      {/* rudder blades: hidden below the hull, solid where one hangs outside */}
      {app.rudderY.map((y) => {
        const a = Math.min(...app.rudder.map((p) => p.x));
        const b = Math.max(...app.rudder.map((p) => p.x));
        return d.hull.rudder === 'outboard' && <rect key={y} className="outboard" x={u(b)} width={(b - a) * s} y={v(y) - Math.max(1.5, 0.04 * s)} height={Math.max(3, 0.08 * s)} rx={1} />;
      })}
      <path className="deck" d={symmetric(edge)} />
      <path className="toe-rail" d={symmetric(rail)} />

      <g className="structure">
        <path d={block(deck.roof, Math.min(0.12 * L, 1.8))} />
        {deck.aftCabin && <rect {...rect(deck.aftCabin.x0, deck.aftCabin.x1, -deck.aftCabin.halfWidth, deck.aftCabin.halfWidth, 0.25)} />}
        {deck.house && <path d={block(deck.house, 0.5)} />}
      </g>

      {/* cockpit */}
      <g className="well">
        <rect {...rect(w.x0, w.x1, -w.halfWidth, w.halfWidth, w.openTransom ? 0 : 0.12)} />
        {[-1, 1].map((k) => <rect key={k} className="seat" {...rect(w.x0 + 0.05, seatEnd, k * w.halfWidth, k * (w.halfWidth - seat), 0.06)} />)}
        {L > 10 && w.halfWidth > 0.9 && d.brief.cockpit !== 'racing' && <rect className="seat" {...rect(w.x0 + 0.5, w.x0 + 0.5 + Math.min(1.1, (w.x1 - w.x0) * 0.35), -0.16, 0.16, 0.04)} />}
      </g>
      {deck.wheels.map((h) => (
        <g key={h.y} className="wheel">
          <path strokeWidth={2.4} d={`M${u(h.x)} ${v(h.y - wheelR)}V${v(h.y + wheelR)}`} />
          <path d={`M${u(h.x)} ${v(h.y)}H${u(h.x - 0.22)}`} />
        </g>
      ))}
      {deck.helm === 'tiller' && (
        <g className="wheel">
          {app.rudderY.length > 1 && <path strokeWidth={1.6} d={`M${u(app.stockX)} ${v(app.rudderY[0])}V${v(app.rudderY[1])}`} />}
          <path strokeWidth={2.4} d={`M${u(app.stockX)} ${v(0)}L${u(tillerTip(deck, app.stockX, L))} ${v(0.1)}`} />
        </g>
      )}

      {/* fittings */}
      <g className="glass">
        <rect {...rect(0.17 * L, 0.17 * L + hatch, -hatch / 2, hatch / 2, 0.05)} />
        <rect {...rect(roofHatch, roofHatch + hatch * 0.85, -hatch * 0.42, hatch * 0.42, 0.05)} />
        {deck.house && <rect {...rect(deck.house.x0 + 0.42, deck.house.x0 + 0.72, -deck.house.halfWidth * 0.7, deck.house.halfWidth * 0.7, 0.04)} />}
        {deck.aftCabin && <rect {...rect((deck.aftCabin.x0 + deck.aftCabin.x1) / 2, (deck.aftCabin.x0 + deck.aftCabin.x1) / 2 + hatch, -hatch / 2, hatch / 2, 0.05)} />}
      </g>
      <g className="fitting">
        <rect {...rect(w.x0 - 0.75, w.x0, -0.33, 0.33, 0.03)} />
        <rect {...rect(0.055 * L, 0.055 * L + Math.min(0.8, 0.06 * L), -0.02 * L, 0.02 * L, 0.03)} />
        {[-1, 1].map((k) => <circle key={k} cx={u(w.x0 + (w.x1 - w.x0) * 0.42)} cy={v(k * Math.min(w.halfWidth + 0.14, deckY(form, w.x0) - 0.12))} r={0.085 * s} />)}
        {[-1, 1].map((k) => <circle key={k} cx={u(w.x0 - 0.45)} cy={v(k * deck.roof.halfWidth * 0.72)} r={0.07 * s} />)}
      </g>

      {layers.lines && (
        <g className="lines">
          {[-0.66, -0.33, 0, 0.35, 0.65].map((k) => {
            const z = k < 0 ? k * form.tc : k * form.freeboard;
            const [a, b] = waterlineEnds(form, z);
            const pts = range(0, 1, 70).map((t) => {
              const x = a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * t));
              return [u(x), v(-halfBreadth(form, x, z))] as [number, number];
            });
            return <path key={k} className={k === 0 ? 'dwl-curve' : 'waterline'} d={poly(pts)} />;
          })}
          {[0.25, 0.5, 0.75].map((k) => <path key={k} className="buttock" d={`M${u(L)} ${v((k * form.beam) / 2)}H${u(xs.find((x) => deckY(form, x) > (k * form.beam) / 2) ?? 0)}`} />)}
        </g>
      )}

      <path className="hidden-line" d={`M${u(keelX[0])} ${v(0)}H${u(keelX[1])}`} />
      {d.hull.rudder !== 'outboard' &&
        app.rudderY.map((y) => <path key={y} className="hidden-line rudder" d={`M${u(Math.min(...app.rudder.map((p) => p.x)))} ${v(y)}H${u(Math.min(L, Math.max(...app.rudder.map((p) => p.x))))}`} />)}

      {/* rig */}
      {rig.masts[0].forestay[0].x < 0 && <path className="bowsprit" strokeWidth={Math.max(1.6, 0.008 * L * s)} d={`M${u(0.03 * L)} ${v(0)}H${u(rig.masts[0].forestay[0].x)}`} />}
      {layers.sails && (
        <g>
          <path className="sail-foot" d={`M${u(rig.masts[0].forestay[0].x)} ${v(0)}Q${u(rig.masts[0].x * 0.55)} ${v(form.beam * 0.13)} ${u(rig.masts[0].x * 0.97)} ${v(form.beam * 0.2)}`} />
          {sheets.map((q) => <path key={q.id} className="spar" strokeWidth={Math.max(1.6, 0.1 * s)} d={`M${u(q.tri[0].x)} ${v(0)}L${u(q.tri[1].x)} ${v((q.tri[1].x - q.tri[0].x) * 0.05)}`} />)}
        </g>
      )}
      {rig.masts.map((m) => (
        <g key={m.name}>
          <ellipse className="mast-section" cx={u(m.x)} cy={v(0)} rx={Math.max(3, 0.0085 * m.hoist * s)} ry={Math.max(2, 0.0055 * m.hoist * s)} />
          {[-1, 1].map((k) => <circle key={k} className="chainplate" cx={u(m.x + 0.018 * L)} cy={v(k * (deckY(form, Math.min(m.x + 0.018 * L, L)) - 0.14))} r={2} />)}
        </g>
      ))}

      {layers.dims && (
        <g>
          <DimV y1={v(-form.beam / 2)} y2={v(form.beam / 2)} x={dimCol} from={[u(form.maxBeamAt * L), u(form.maxBeamAt * L)]} label={`Beam ${fmt.length(form.beam)}`} />
          {showLength && <DimH x1={u(0)} x2={u(L)} y={v(form.beam / 2) + 30} from={[v(0) + 6, v(deckY(form, L)) + 6]} label={`LOA ${fmt.length(L)}`} />}
        </g>
      )}
    </g>
  );
}
