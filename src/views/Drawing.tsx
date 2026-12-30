import { type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { COCKPITS } from '../domain/catalog';
import type { Design } from '../domain/design';
import { presetName } from '../domain/presets';
import type { Format } from '../domain/units';
import { FrontView } from './FrontView';
import { SideView } from './SideView';
import { TopView } from './TopView';
import type { Frame, Layers } from './svg';

export type ViewMode = 'sheet' | 'side' | 'top' | 'front';

interface Props {
  d: Design;
  name: string;
  mode: ViewMode;
  layers: Layers;
  fmt: Format;
  svgRef: RefObject<SVGSVGElement | null>;
}

/** Below this height the title block would sit on the drawing, so it is left out. */
const LOW = 400;

export function Drawing({ d, name, mode, layers, fmt, svgRef }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 900, h: 760 });
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(320, e.contentRect.width), h: Math.max(200, e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => setView({ k: 1, x: 0, y: 0 }), [mode]);

  const zoomAt = (factor: number, px = size.w / 2, py = size.h / 2) =>
    setView((o) => {
      const k = Math.min(12, Math.max(1, o.k * factor));
      if (k === 1) return { k, x: 0, y: 0 };
      return { k, x: o.x + px / o.k - px / k, y: o.y + py / o.k - py / k };
    });

  // React attaches wheel listeners passively, so preventDefault needs a native listener.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if (view.k === 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const from = drag.current;
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    drag.current = { x: e.clientX, y: e.clientY };
    setView((o) => ({ ...o, x: o.x - dx / o.k, y: o.y - dy / o.k }));
  };

  const { w, h } = size;
  const low = h < LOW;
  const PAD = low ? 14 : 26;
  const L = d.form.loa;
  const B = d.form.beam;
  const up = d.rig.airDraft;
  const down = Math.max(d.app.draft, d.app.draftBoardDown ?? 0);
  const aft = Math.max(0, ...d.rig.sails.map((q) => q.tri[1].x + 0.15 - L), ...d.app.rudder.map((p) => p.x - L));
  const fwd = Math.max(0, -d.rig.masts[0].forestay[0].x);
  /** Everything between boom end and bowsprit. */
  const span = L + aft + fwd;
  const dimW = layers.dims ? (low ? 40 : 30) : 0;
  const dimH = layers.dims ? 52 : 14;

  /** Profile-type frame: bow to the right, z up. */
  const profile = (left: number, dwl: number, s: number): Frame => ({ s, u: (x) => left + (L + aft - x) * s, v: (z) => dwl - z * s });

  let scale: number;
  let content;
  if (mode === 'side') {
    // Keep the title's column free on wide canvases; on narrow ones the title sits above the drawing.
    const column = w > 640 ? 215 : dimW;
    const head = w > 640 ? 0 : low ? 30 : 56;
    scale = Math.min((w - 2 * PAD - column) / span, (h - 2 * PAD - dimH - 10 - head) / (up + down));
    const left = Math.max(PAD + column, (w + dimW - span * scale) / 2);
    const dwl = (h + head - dimH - (up + down) * scale) / 2 + up * scale;
    content = <SideView d={d} f={profile(left, dwl, scale)} layers={layers} fmt={fmt} dimRow={dwl + down * scale + 22} dimCol={left - 16} />;
  } else if (mode === 'top') {
    scale = Math.min((w - 2 * PAD - dimW - 40) / span, (h - 2 * PAD - 60) / B);
    const left = (w + dimW - span * scale) / 2;
    const mid = h / 2;
    const f: Frame = { s: scale, u: (x) => left + (L + aft - x) * scale, v: (y) => mid + y * scale };
    content = <TopView d={d} f={f} layers={layers} fmt={fmt} dimCol={left - 16} showLength />;
  } else if (mode === 'front') {
    scale = Math.min((w - 2 * PAD - 60) / (B + 0.6), (h - 2 * PAD - 40) / (up + down));
    const dwl = (h - 24 - (up + down) * scale) / 2 + up * scale;
    const f: Frame = { s: scale, u: (y) => w / 2 + y * scale, v: (z) => dwl - z * scale };
    content = <FrontView d={d} f={f} layers={layers} fmt={fmt} dimRow={dwl + down * scale + 22} />;
  } else {
    const gapX = 64;
    const gapY = 26;
    const fit = (head: number) => Math.min((w - 2 * PAD - dimW - gapX) / (span + B), (h - 2 * PAD - dimH - gapY - head) / (up + down + B));
    // The masthead in the front view must clear the zoom buttons in the corner.
    const mastX = (w + dimW + (span + B) * fit(0) + gapX - B * fit(0)) / 2;
    const head = w > 640 && mastX < w - 125 ? 0 : 30;
    scale = fit(head);
    const left = Math.max(PAD + dimW, (w + dimW - (span + B) * scale - gapX) / 2);
    const topEdge = (h + head - (up + down + B) * scale - dimH - gapY) / 2;
    const dwl = topEdge + up * scale;
    const planMid = dwl + down * scale + dimH + gapY + (B / 2) * scale;
    const frontMid = left + (span + B / 2) * scale + gapX;
    const f = profile(left, dwl, scale);
    const row = dwl + down * scale + 22;
    content = (
      <>
        <SideView d={d} f={f} layers={layers} fmt={fmt} dimRow={row} dimCol={left - 16} />
        <FrontView d={d} f={{ s: scale, u: (y) => frontMid + y * scale, v: f.v }} layers={layers} fmt={fmt} dimRow={row} />
        <TopView d={d} f={{ s: scale, u: f.u, v: (y) => planMid + y * scale }} layers={layers} fmt={fmt} dimCol={left - 16} showLength={false} />
      </>
    );
  }

  // Scale bar: a round length close to 90 px.
  const unit = fmt.fromLength(1);
  const bar = [1, 2, 5, 10, 20, 50].reduce((best, n) => (Math.abs(n * unit * scale - 90) < Math.abs(best * unit * scale - 90) ? n : best), 1);

  return (
    <div className="drawing" ref={box}>
      <svg
        ref={svgRef}
        width={w}
        height={h}
        viewBox={`${view.x} ${view.y} ${w / view.k} ${h / view.k}`}
        className={view.k > 1 ? 'pannable' : undefined}
        role="img"
        aria-label={`${name}: ${mode === 'sheet' ? 'side, front and top views' : `${mode} view`} of a ${fmt.length(L, 1)} ${d.hull.name.toLowerCase()} rigged as a ${d.rig.spec.name.toLowerCase()}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <rect className="paper" x={0} y={0} width={w} height={h} />
        {content}
        {!low && <g className="title-block" transform={mode === 'sheet' ? `translate(${w - PAD + 8} ${h - 104})` : `translate(${PAD - 8} ${PAD})`} textAnchor={mode === 'sheet' ? 'end' : 'start'}>
          <text className="title" y={2}>{name.length > 26 ? `${name.slice(0, 25)}…` : name}</text>
          <text y={20}>{d.preset && name !== presetName(d.preset) ? `Based on ${presetName(d.preset)}` : d.hull.name}</text>
          <text y={36}>{d.rig.spec.name}</text>
          <text y={52}>{COCKPITS[d.brief.cockpit].name}</text>
        </g>}
        {/* On a low canvas the dimensions need its place, and they give the scale anyway. */}
        {!(low && layers.dims) && <g className="scale-bar" transform={`translate(${w - PAD + 8 - bar * unit * scale} ${h - 14})`}>
          <path d={`M0 -4V0H${bar * unit * scale}V-4M${(bar * unit * scale) / 2} -3V0`} />
          <text x={(bar * unit * scale) / 2} y={-8} textAnchor="middle">{bar} {fmt.lengthUnit}</text>
        </g>}
      </svg>
      <div className="zoom" role="group" aria-label="Zoom">
        <button type="button" onClick={() => zoomAt(1.4)} aria-label="Zoom in">+</button>
        <button type="button" onClick={() => zoomAt(1 / 1.4)} aria-label="Zoom out" disabled={view.k === 1}>−</button>
        <button type="button" onClick={() => setView({ k: 1, x: 0, y: 0 })} disabled={view.k === 1}>Fit</button>
      </div>
    </div>
  );
}
