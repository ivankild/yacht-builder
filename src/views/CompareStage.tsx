import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import type { Design } from '../domain/design';
import { deckY, profileZ, sheerZ } from '../domain/hull';
import { bisect } from '../domain/math';
import type { Pt } from '../domain/types';
import type { Format } from '../domain/units';
import type { ViewMode } from './Drawing';
import { FrontView, silhouette } from './FrontView';
import { SideView } from './SideView';
import { type Frame, mapPts, poly, range, sailPath } from './svg';
import { TopView } from './TopView';

export type CompareView = Exclude<ViewMode, 'sheet'>;

export interface Boat {
  key: string;
  name: string;
  d: Design;
  /** Class that sets the boat's colour. */
  tone: string;
}

interface Props {
  /** The boat being edited comes first. */
  boats: Boat[];
  view: CompareView;
  overlay: boolean;
  fmt: Format;
  svgRef: RefObject<SVGSVGElement | null>;
}

const PLAIN = { sails: true, lines: false, centres: false, dims: false };
const PAD = 22;

/** Metres a boat takes up in a view, from its reference point: the stem at the waterline, or the centreline seen from ahead. */
function extent(d: Design, view: CompareView, overlay: boolean) {
  const L = d.form.loa;
  const B = d.form.beam;
  // Laid over each other the masts are all one line; without them the hulls can be drawn far larger.
  if (view === 'front' && overlay) return { left: B / 2, right: B / 2, up: sheerZ(d.form, 0), down: d.app.draft };
  if (view === 'front') return { left: B / 2, right: B / 2, up: d.rig.airDraft, down: d.app.draft };
  const fwd = Math.max(0, -d.rig.masts[0].forestay[0].x);
  if (view === 'top') return { left: L + Math.max(0, ...d.app.rudder.map((p) => p.x - L)), right: fwd, up: B / 2, down: B / 2 };
  return {
    left: Math.max(L, ...d.rig.sails.map((q) => q.tri[1].x + 0.15), ...d.app.rudder.map((p) => p.x)),
    right: fwd,
    up: d.rig.airDraft,
    down: Math.max(d.app.draft, d.app.draftBoardDown ?? 0),
  };
}

const measure = (d: Design, view: CompareView, fmt: Format) =>
  view === 'side' ? `${fmt.length(d.form.loa)} long` : view === 'top' ? `${fmt.length(d.form.loa)} × ${fmt.length(d.form.beam)}` : `${fmt.length(d.form.beam)} wide`;

/** Outline of a boat in its colour, for laying several over each other. */
function Trace({ d, view, f }: { d: Design; view: CompareView; f: Frame }) {
  const { form, app, rig, deck } = d;
  const { u, v } = f;
  const L = form.loa;
  const xs = [...range(0, 0.1 * L, 24), ...range(0.1 * L, L, 60).slice(1)];
  const closed = (pts: Pt[]) => poly(mapPts(f, pts), true);
  if (view === 'side') {
    return (
      <>
        {rig.sails.map((q) => <path key={q.id} className="light" d={sailPath(f, q)} />)}
        {rig.masts.map((m) => <path key={m.name} d={poly(mapPts(f, [{ x: m.x, z: m.zDeck }, { x: m.x + (m.zTop - m.zDeck) * m.rake, z: m.zTop }]))} />)}
        <path d={closed(app.keel)} />
        <path d={closed(app.rudder)} />
        {app.board && <path className="light" d={closed(app.board)} />}
        {app.bulb && <ellipse cx={u(app.bulb.cx)} cy={v(app.bulb.cz)} rx={(app.bulb.length / 2) * f.s} ry={(app.bulb.diameter / 2) * f.s} />}
        <path className="body" d={closed([...xs.map((x) => ({ x, z: sheerZ(form, x) })), ...[...xs].reverse().map((x) => ({ x, z: profileZ(form, x) }))])} />
      </>
    );
  }
  if (view === 'top') {
    const edge = xs.map((x): [number, number] => [u(x), deckY(form, x)]);
    const box = (b: { x0: number; x1: number; halfWidth: number }) => `M${u(b.x0)} ${v(-b.halfWidth)}H${u(b.x1)}V${v(b.halfWidth)}H${u(b.x0)}Z`;
    return (
      <>
        <path className="body" d={poly([...edge.map(([x, y]): [number, number] => [x, v(y)]), ...[...edge].reverse().map(([x, y]): [number, number] => [x, v(-y)])], true)} />
        <path className="light" d={box(deck.well)} />
        {rig.masts.map((m) => <circle key={m.name} cx={u(m.x)} cy={v(0)} r={3} />)}
      </>
    );
  }
  const { side, sheer } = silhouette(form);
  const half = [...side, ...sheer];
  return (
    <>
      <path d={`M${u(-app.keelThickness / 2)} ${v(-form.tc)}V${v(-app.draft)}H${u(app.keelThickness / 2)}V${v(-form.tc)}`} />
      <path className="body" d={poly([...half.map(([y, z]): [number, number] => [u(y), v(z)]), ...[...half].reverse().map(([y, z]): [number, number] => [u(-y), v(z)])], true)} />
    </>
  );
}

const cut = (name: string, room: number) => {
  const most = Math.max(6, Math.floor(room / 6.4));
  return name.length > most ? `${name.slice(0, most - 1).trimEnd()}…` : name;
};

/** Several boats to one scale: in a row on a common waterline, or over each other with their bows together. */
export function CompareStage({ boats, view, overlay, fmt, svgRef }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [{ w, h }, setSize] = useState({ w: 900, h: 420 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(280, e.contentRect.width), h: Math.max(220, e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = boats.map((b) => ({ ...b, e: extent(b.d, view, overlay) }));
  const most = (k: 'left' | 'right' | 'up' | 'down') => Math.max(...all.map(({ e }) => e[k]));
  const [up, down] = [most('up'), most('down')];
  const room = w - 2 * PAD;

  let s: number;
  let content;
  if (overlay) {
    // The names go beside the drawing where there is space, above it where there is not.
    const beside = w > 760;
    const head = beside ? 0 : 20 * boats.length;
    s = Math.min((room - (beside ? 220 : 0)) / (most('left') + most('right')), (h - 2 * PAD - head) / (up + down));
    const x0 = (w + (beside ? 180 : 0) + (most('left') - most('right')) * s) / 2;
    const y0 = head + (h - head - (up + down) * s) / 2 + up * s;
    const f: Frame = { s, u: view === 'front' ? (y) => x0 + y * s : (x) => x0 - x * s, v: view === 'top' ? (y) => y0 + y * s : (z) => y0 - z * s };
    content = (
      <>
        {view !== 'top' && <path className="dwl" d={`M${x0 - most('left') * s - 14} ${y0}H${x0 + most('right') * s + 14}`} />}
        {/* Your boat last, so that it lies on top. */}
        {[...all].reverse().map((b) => <g key={b.key} className={`trace ${b.tone}`}><Trace d={b.d} view={view} f={f} /></g>)}
        {all.map((b, i) => (
          <g key={b.key} className={`trace ${b.tone}`}>
            <path className="swatch" d={`M${PAD} ${PAD + i * 20}h18`} />
            <text x={PAD + 26} y={PAD + 4.5 + i * 20}>{cut(b.name, beside ? 190 : room - 30)}</text>
          </g>
        ))}
      </>
    );
  } else {
    const gap = 26;
    const label = 44;
    // Every boat gets room for its name, even one that is drawn narrower, but on a narrow canvas the drawings go first.
    const slot = Math.min(130, (0.6 * (room - gap * (boats.length - 1))) / boats.length);
    const widths = (k: number) => all.map(({ e }) => Math.max(slot, (e.left + e.right) * k));
    const total = (k: number) => widths(k).reduce((a, b) => a + b, gap * (boats.length - 1));
    const tall = (h - 2 * PAD - label) / (up + down);
    s = total(tall) <= room ? tall : bisect((k) => total(k) - room, 0, tall);
    const ws = widths(s);
    const y0 = (h - label - (up + down) * s) / 2 + up * s;
    let left = (w - total(s)) / 2;
    content = (
      <>
        {view !== 'top' && <path className="dwl" d={`M${PAD / 2} ${y0}H${w - PAD / 2}`} />}
        {all.map(({ key, name, d, tone, e }, i) => {
          const mid = left + ws[i] / 2;
          left += ws[i] + gap;
          const x0 = mid + ((e.left - e.right) / 2) * s;
          const f: Frame = { s, u: view === 'front' ? (y) => x0 + y * s : (x) => x0 - x * s, v: view === 'top' ? (y) => y0 + y * s : (z) => y0 - z * s };
          return (
            <g key={key}>
              {view === 'side' && <SideView d={d} f={f} layers={PLAIN} fmt={fmt} dimRow={0} dimCol={0} />}
              {view === 'top' && <TopView d={d} f={f} layers={PLAIN} fmt={fmt} dimCol={0} showLength={false} />}
              {view === 'front' && <FrontView d={d} f={f} layers={PLAIN} fmt={fmt} dimRow={0} />}
              <g className={`trace ${tone}`}><path className="swatch" d={`M${mid - 14} ${h - 46}h28`} /></g>
              <text x={mid} y={h - 27} textAnchor="middle">{cut(name, ws[i] + gap - 8)}</text>
              <text className="tiny" x={mid} y={h - 11} textAnchor="middle">{measure(d, view, fmt)}</text>
            </g>
          );
        })}
      </>
    );
  }

  return (
    <div className="drawing compare-stage" ref={box}>
      <svg ref={svgRef} width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${boats.map((b) => b.name).join(', ')}: ${view} views to the same scale${overlay ? ', laid over each other with the bows together' : ', side by side'}`}>
        <rect className="paper" x={0} y={0} width={w} height={h} />
        {content}
      </svg>
    </div>
  );
}
