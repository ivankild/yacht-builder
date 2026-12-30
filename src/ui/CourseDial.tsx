import type { PointerEvent } from 'react';
import type { Conditions } from '../domain/waves';

type Key = 'course' | 'windFrom' | 'wavesFrom';

interface Props {
  value: Conditions;
  onChange: (c: Partial<Conditions>) => void;
}

const R = 74;

/** Compass seen from above, north up. Drag the wind, the waves or the bow; the number fields do the same from the keyboard. */
export function CourseDial({ value, onChange }: Props) {
  const drag = (key: Key) => ({
    onPointerDown: (e: PointerEvent<SVGGElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<SVGGElement>) => {
      const svg = e.currentTarget.ownerSVGElement;
      if (!svg || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const box = svg.getBoundingClientRect();
      const a = (Math.atan2(e.clientX - box.left - box.width / 2, box.top + box.height / 2 - e.clientY) * 180) / Math.PI;
      onChange({ [key]: (Math.round(a / 5) * 5 + 360) % 360 });
    },
  });
  return (
    <svg className="dial" viewBox="-108 -108 216 216" aria-hidden="true">
      <circle className="ring" r={R} />
      {Array.from({ length: 36 }, (_, i) => <path key={i} className="tick" d={`M0 ${-R}v${i % 9 ? (i % 3 ? 4 : 7) : 0}`} transform={`rotate(${i * 10})`} />)}
      {['N', 'E', 'S', 'W'].map((t, i) => <text key={t} x={Math.sin((i * Math.PI) / 2) * (R - 11)} y={-Math.cos((i * Math.PI) / 2) * (R - 11) + 4.5}>{t}</text>)}
      <g className="handle boat" transform={`rotate(${value.course})`} {...drag('course')}>
        <path d="M0 -32C11 -16 12 6 8 27H-8C-12 6 -11 -16 0 -32Z" />
        <path d="M0 -32V-39" />
      </g>
      <g className="handle waves" transform={`rotate(${value.wavesFrom})`} {...drag('wavesFrom')}>
        <circle r={17} cy={-R - 12} className="hit" />
        <path d={`M-15 ${-R - 22}q7.5 -8 15 0t15 0M-15 ${-R - 14}q7.5 -8 15 0t15 0`} />
        <path className="head" d={`M-6 ${-R - 9}h12L0 ${-R + 3}Z`} />
      </g>
      <g className="handle wind" transform={`rotate(${value.windFrom})`} {...drag('windFrom')}>
        <circle r={16} cy={-R + 16} className="hit" />
        <path d={`M0 ${-R + 1}V${-R + 20}`} />
        <path className="head" d={`M-7 ${-R + 18}h14L0 ${-R + 32}Z`} />
      </g>
    </svg>
  );
}
