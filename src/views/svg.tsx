import type { Pt, Sail } from '../domain/types';

/** Maps metres to drawing pixels. `u` is horizontal, `v` vertical (already flipped). */
export interface Frame {
  u: (m: number) => number;
  v: (m: number) => number;
  s: number;
}

export interface Layers {
  sails: boolean;
  lines: boolean;
  dims: boolean;
  centres: boolean;
}

const r = (n: number) => n.toFixed(2);

export const poly = (pts: readonly (readonly [number, number])[], close = false) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r(x)} ${r(y)}`).join('') + (close ? 'Z' : '');

export const mapPts = (f: Frame, pts: Pt[]): [number, number][] => pts.map((p) => [f.u(p.x), f.v(p.z)]);

/** A sail as a plain outline, for drawings too small or too busy for battens and reefs. */
export function sailPath({ u, v }: Pick<Frame, 'u' | 'v'>, { kind, tri: [tack, clew, head] }: Sail): string {
  const at = (x: number, z: number) => `${r(u(x))} ${r(v(z))}`;
  const belly = kind === 'main' ? 0.3 : -0.06;
  return `M${at(tack.x, tack.z)}L${at(clew.x, clew.z)}Q${at((clew.x + head.x) / 2 + (clew.x - tack.x) * belly, (clew.z + head.z) / 2)} ${at(head.x, head.z)}Z`;
}

export const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

export function DimH({ x1, x2, y, from, label }: { x1: number; x2: number; y: number; from?: [number, number]; label: string }) {
  const [a, b] = x1 < x2 ? [x1, x2] : [x2, x1];
  return (
    <g className="dim">
      {from && <path className="ext" d={`M${r(x1)} ${r(from[0])}V${r(y + (from[0] < y ? 4 : -4))}M${r(x2)} ${r(from[1])}V${r(y + (from[1] < y ? 4 : -4))}`} />}
      <path d={`M${r(a)} ${r(y)}H${r(b)}M${r(a - 3)} ${r(y + 3)}l6 -6M${r(b - 3)} ${r(y + 3)}l6 -6`} />
      <text x={(a + b) / 2} y={y - 4} textAnchor="middle">
        {label}
      </text>
    </g>
  );
}

export function DimV({ y1, y2, x, from, label, side = 'left' }: { y1: number; y2: number; x: number; from?: [number, number]; label: string; side?: 'left' | 'right' }) {
  const [a, b] = y1 < y2 ? [y1, y2] : [y2, y1];
  const mid = (a + b) / 2;
  const turn = b - a > label.length * 6 + 8;
  const tx = side === 'left' ? x - 5 : x + 5;
  return (
    <g className="dim">
      {from && <path className="ext" d={`M${r(from[0])} ${r(y1)}H${r(x + (from[0] < x ? 4 : -4))}M${r(from[1])} ${r(y2)}H${r(x + (from[1] < x ? 4 : -4))}`} />}
      <path d={`M${r(x)} ${r(a)}V${r(b)}M${r(x - 3)} ${r(a + 3)}l6 -6M${r(x - 3)} ${r(b + 3)}l6 -6`} />
      {turn ? (
        <text transform={`translate(${r(side === 'left' ? tx : tx + 8)} ${r(mid)}) rotate(-90)`} textAnchor="middle">
          {label}
        </text>
      ) : (
        <text x={tx} y={mid + 4} textAnchor={side === 'left' ? 'end' : 'start'}>
          {label.split(' ').slice(-2).join(' ')}
        </text>
      )}
    </g>
  );
}

/** Quartered disc, the conventional mark for a centre. */
export function Centre({ x, y, label, side = 'right' }: { x: number; y: number; label: string; side?: 'left' | 'right' }) {
  const k = 6;
  return (
    <g className="centre">
      <circle cx={x} cy={y} r={k} className="centre-bg" />
      <path className="centre-fill" d={`M${r(x)} ${r(y)}V${r(y - k)}A${k} ${k} 0 0 1 ${r(x + k)} ${r(y)}ZM${r(x)} ${r(y)}V${r(y + k)}A${k} ${k} 0 0 1 ${r(x - k)} ${r(y)}Z`} />
      <circle cx={x} cy={y} r={k} className="centre-ring" />
      <text x={side === 'right' ? x + k + 4 : x - k - 4} y={y + 4} textAnchor={side === 'right' ? 'start' : 'end'}>
        {label}
      </text>
    </g>
  );
}
