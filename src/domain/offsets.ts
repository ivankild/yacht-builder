import type { Design } from './design';
import { deckY, halfBreadth, profileZ, sheerZ, waterlineEnds } from './hull';

/** Traditional table of offsets: heights and half breadths at 11 stations, as CSV in metres. */
export function offsetsCsv(d: Design): string {
  const { form, hydro } = d;
  const top = sheerZ(form, 0);
  const step = form.tc / 3;
  const levels: number[] = [];
  for (let z = -step * 3; z < top; z += z < -1e-6 ? step : form.freeboard / 4) levels.push(Math.abs(z) < 1e-9 ? 0 : z);
  const stations = [0, ...Array.from({ length: 11 }, (_, i) => hydro.xFwd + (hydro.lwl * i) / 10), form.loa].filter(
    (x, i, a) => i === 0 || x - a[i - 1] > 1e-6,
  );
  const n = (v: number) => v.toFixed(3);
  const head = ['Station', 'X from stem', 'Keel Z', 'Sheer Z', 'Deck half breadth', ...levels.map((z) => `Half breadth at Z=${n(z)}`)];
  const [a, b] = waterlineEnds(form);
  const rows = stations.map((x, i) => {
    const label = i === 0 ? 'Stem' : Math.abs(x - form.loa) < 1e-6 ? 'Transom' : String(Math.round(((x - a) / (b - a)) * 10));
    const zs = sheerZ(form, x);
    return [
      label,
      n(x),
      n(profileZ(form, x)),
      n(zs),
      n(deckY(form, x)),
      ...levels.map((z) => (z > zs || z < profileZ(form, x) ? '' : n(halfBreadth(form, x, z)))),
    ];
  });
  return [head, ...rows].map((r) => r.join(',')).join('\n') + '\n';
}
