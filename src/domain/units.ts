export type Units = 'metric' | 'imperial';

const FT = 3.28084;
export const KN = 0.514444;

export function makeFormat(units: Units) {
  const imp = units === 'imperial';
  const n = (v: number, d: number) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  return {
    units,
    lengthUnit: imp ? 'ft' : 'm',
    toLength: (m: number) => (imp ? m * FT : m),
    fromLength: (v: number) => (imp ? v / FT : v),
    length: (m: number, d = 2) => (imp ? `${n(m * FT, 1)} ft` : `${n(m, d)} m`),
    area: (a: number, d = 1) => (imp ? `${n(a * FT * FT, 0)} ft²` : `${n(a, d)} m²`),
    mass: (kg: number) => (imp ? `${n(kg * 2.20462, 0)} lb` : `${n(kg / 1000, 2)} t`),
    volume: (v: number) => (imp ? `${n(v * FT ** 3, 0)} ft³` : `${n(v, 2)} m³`),
    moment: (nm: number) => (imp ? `${n(nm * 0.737562, 0)} lb·ft` : `${n(nm / 1000, 1)} kN·m`),
    num: n,
  };
}
export type Format = ReturnType<typeof makeFormat>;
