import { type KeyboardEvent, type PointerEvent, useState } from 'react';
import type { Design } from '../domain/design';
import type { Format } from '../domain/units';
import { poly } from '../views/svg';

export const W = 316;
export const H = 190;
export const M = { l: 34, r: 16, t: 22, b: 34 };

/** Scales, grid and labels for righting arms already in the shown unit. */
export function gzAxes(values: number[], fmt: Format) {
  const raw = (Math.max(...values, 0.1) - Math.min(...values, 0)) / 4;
  const step = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10].find((n) => n >= raw) ?? 20;
  const lo = Math.floor(Math.min(...values, 0) / step) * step;
  const hi = Math.ceil(Math.max(...values, 0.1) / step) * step;
  const x = (heel: number) => M.l + (heel / 180) * (W - M.l - M.r);
  const y = (v: number) => M.t + ((hi - v) / (hi - lo)) * (H - M.t - M.b);
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const grid = (
    <>
      {ticks.map((t) => (
        <g key={t}>
          <path className={Math.abs(t) < 1e-9 ? 'axis' : 'grid'} d={`M${M.l} ${y(t)}H${W - M.r}`} />
          <text x={M.l - 6} y={y(t) + 4} textAnchor="end">{fmt.num(t, step < 1 ? (step === 0.25 ? 2 : 1) : 0)}</text>
        </g>
      ))}
      {[0, 30, 60, 90, 120, 150, 180].map((h) => <text key={h} x={x(h)} y={H - 16} textAnchor="middle">{h}°</text>)}
    </>
  );
  return { x, y, grid };
}

/** Index into a curve of `n` points at every 5° that the pointer or the arrow keys are on. */
export function useHeel(n: number) {
  const [at, setAt] = useState<number | null>(null);
  const within = (i: number) => Math.max(0, Math.min(n - 1, i));
  const events = {
    onPointerMove: (e: PointerEvent<SVGSVGElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      setAt(within(Math.round(((((e.clientX - r.left) / r.width) * W - M.l) / (W - M.l - M.r)) * 36)));
    },
    onPointerLeave: () => setAt(null),
    onBlur: () => setAt(null),
    onKeyDown: (e: KeyboardEvent) => {
      const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!move) return;
      e.preventDefault();
      setAt((v) => within((v ?? 0) + move));
    },
  };
  return { at, events };
}

/** Righting arm against heel angle: one series, crosshair readout, table underneath. */
export function GzChart({ d, fmt }: { d: Design; fmt: Format }) {
  const { curve, avs, gzMax } = d.stability;
  const { at, events } = useHeel(curve.length);
  const arm = (gz: number) => fmt.toLength(gz);
  const { x, y, grid } = gzAxes(curve.map((p) => arm(p.gz)), fmt);
  const line = curve.map((p): [number, number] => [x(p.heel), y(arm(p.gz))]);
  const positive = [...curve.filter((p) => p.heel < avs && p.gz >= 0).map((p): [number, number] => [x(p.heel), y(arm(p.gz))]), [x(avs), y(0)] as [number, number]];
  const p = at === null ? null : curve[at];

  return (
    <figure className="chart">
      <figcaption>Righting arm GZ ({fmt.lengthUnit}) by heel angle</figcaption>
      <p className="readout" aria-live="polite">
        {p ? <><strong>{fmt.length(p.gz)}</strong> at {p.heel}° heel, righting moment {fmt.moment(p.gz * d.mass.total * 9.81)}</> : 'Point at the curve to read values.'}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} tabIndex={0} role="img" aria-label={`Righting arm peaks at ${fmt.length(gzMax.gz)} at ${gzMax.heel}° and vanishes at ${avs.toFixed(0)}°. Use arrow keys to read values.`} {...events}>
        {grid}
        {avs > 0 && <path className="area" d={`${poly(positive)}Z`} />}
        <path className="series" d={poly(line)} />
        {gzMax.gz > 0 && <circle className="mark" cx={x(gzMax.heel)} cy={y(arm(gzMax.gz))} r={4} />}
        {gzMax.gz > 0 && <text className="direct" x={x(gzMax.heel)} y={y(arm(gzMax.gz)) - 9} textAnchor="middle">max {fmt.length(gzMax.gz)}</text>}
        {avs > 0 && avs < 180 && (
          <>
            <circle className="mark" cx={x(avs)} cy={y(0)} r={4} />
            <text className="direct" x={Math.min(x(avs) + 7, W - 54)} y={y(0) - 8}>AVS {avs.toFixed(0)}°</text>
          </>
        )}
        {p && (
          <>
            <path className="cross" d={`M${x(p.heel)} ${M.t}V${H - M.b}`} />
            <circle className="mark" cx={x(p.heel)} cy={y(arm(p.gz))} r={5} />
          </>
        )}
      </svg>
      <details>
        <summary>Values as a table</summary>
        <table>
          <thead><tr><th>Heel</th><th>GZ</th><th>Righting moment</th></tr></thead>
          <tbody>
            {curve.filter((q) => q.heel % 10 === 0).map((q) => (
              <tr key={q.heel}><td>{q.heel}°</td><td>{fmt.length(q.gz)}</td><td>{fmt.moment(q.gz * d.mass.total * 9.81)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
