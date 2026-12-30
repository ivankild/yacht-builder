import { type CSSProperties, type RefObject, useMemo, useRef, useState } from 'react';
import { COCKPITS, HELMS } from '../domain/catalog';
import type { Design } from '../domain/design';
import { type Estimate, presetById, presetYears } from '../domain/presets';
import type { Format } from '../domain/units';
import { type Boat, CompareStage, type CompareView } from '../views/CompareStage';
import { poly } from '../views/svg';
import { BoatGallery } from './BoatGallery';
import { Segmented } from './Controls';
import { gzAxes, H, M, useHeel, W } from './GzChart';
import { estimates, type Project } from './project';
import { RUDDER_NAMES } from './ResultsPanel';

/** A boat beside the one being edited. */
export interface Other {
  key: string;
  project: Project;
  /** Read from a saved file, not taken from the gallery. */
  saved: boolean;
}

/** With more, the colours could no longer be told apart where lines cross. */
export const MOST = 3;

interface Props {
  /** The boat being edited comes first. */
  boats: Entry[];
  others: Other[];
  fmt: Format;
  svgRef: RefObject<SVGSVGElement | null>;
  onAdd: (presetId: string) => void;
  onOpen: (file: File | undefined) => void;
  onRemove: (key: string) => void;
}

export interface Entry extends Boat {
  note: string;
  estimated: Estimate[];
}

/** The boat being edited followed by the others, each with its name and colour. `built` holds the designs of `others`. */
export function lineUp(project: Project, design: Design, others: Other[], built: Design[]): Entry[] {
  const own = project.name || 'Untitled yacht';
  return [
    { key: 'own', name: own, note: 'Your boat', d: design, tone: 'tone-0', estimated: estimates(project) },
    ...others.map(({ key, project: p, saved }, i): Entry => {
      const preset = presetById(p.preset);
      const name = p.name || 'Untitled yacht';
      return {
        key,
        name: name === own ? `${name} (${saved ? 'saved' : 'original'})` : name,
        note: saved || !preset ? 'Saved project' : presetYears(preset),
        d: built[i],
        tone: `tone-${i + 1}`,
        estimated: estimates(p),
      };
    }),
  ];
}

interface Row {
  label: string;
  /** Text only when there is no number to compare. */
  value?: (d: Design) => number;
  text: (d: Design) => string;
  /** How a difference is worded; per cent unless the figure already is a share or an angle. */
  in?: 'points' | 'degrees';
  estimate?: Estimate;
}

function sheet(fmt: Format): [string, Row[]][] {
  const row = (label: string, value: (d: Design) => number, show: (v: number) => string, more: Partial<Row> = {}): Row => ({ label, value, text: (d) => show(value(d)), ...more });
  const m = (v: number) => fmt.length(v);
  return [
    ['Size', [
      row('Length', (d) => d.form.loa, m),
      row('Waterline', (d) => d.hydro.lwl, m, { estimate: 'lwl' }),
      row('Beam', (d) => d.form.beam, m),
      row('Stern width', (d) => d.form.beam * d.form.transomWidth, m, { estimate: 'stern' }),
      row('Draft', (d) => d.app.draft, m),
      row('Mast above water', (d) => d.rig.airDraft, m),
      row('Interior height', (d) => d.ratios.headroom, m),
    ]],
    ['Weight', [
      row('Displacement', (d) => d.mass.total, fmt.mass),
      row('Ballast', (d) => d.mass.ballast, fmt.mass, { estimate: 'ballast' }),
      row('Ballast share', (d) => d.ratios.ballast * 100, (v) => `${fmt.num(v, 0)} %`, { in: 'points', estimate: 'ballast' }),
    ]],
    ['Sails', [
      { label: 'Sail plan', text: (d) => d.rig.spec.name },
      row('Sail area', (d) => d.rig.area, (v) => fmt.area(v), { estimate: 'sails' }),
      { label: 'Pairs of spreaders', text: (d) => d.rig.masts.map((q) => q.spreaders).join(' + '), estimate: 'spreaders' },
    ]],
    ['Performance', [
      row('Hull speed', (d) => d.ratios.hullSpeed, (v) => `${fmt.num(v, 1)} kn`),
      row('Sail area / displacement', (d) => d.ratios.sad, (v) => fmt.num(v, 1)),
      row('Displacement / length', (d) => d.ratios.dlr, (v) => fmt.num(v, 0)),
      row('Comfort ratio', (d) => d.ratios.comfort, (v) => fmt.num(v, 0)),
    ]],
    ['Stability', [
      row('Vanishing angle', (d) => d.stability.avs, (v) => `${fmt.num(v, 0)}°`, { in: 'degrees' }),
      row('Righting moment at 30°', (d) => d.stability.rm30, (v) => fmt.moment(v)),
      row('Capsize screening', (d) => d.ratios.capsize, (v) => fmt.num(v, 2)),
    ]],
    ['Hull and deck', [
      { label: 'Hull profile', text: (d) => d.hull.name },
      { label: 'Cockpit', text: (d) => COCKPITS[d.brief.cockpit].name },
      { label: 'Steering', text: (d) => `${HELMS[d.deck.helm]}, ${RUDDER_NAMES[d.hull.rudder]}`, estimate: 'steering' },
    ]],
  ];
}

/** "+12 %" against your boat, or nothing when the shown figures would not differ. */
function difference(row: Row, d: Design, mine: Design): string | null {
  if (!row.value || row.text(d) === row.text(mine)) return null;
  const [v, base] = [row.value(d), row.value(mine)];
  const by = row.in ? v - base : base > 0 ? (v / base - 1) * 100 : NaN;
  if (!Number.isFinite(by)) return null;
  const n = Math.abs(by) < 9.5 && !row.in ? Math.abs(by).toFixed(1).replace(/\.0$/, '') : Math.abs(by).toFixed(0);
  if (Number(n) === 0) return null;
  return `${by > 0 ? '+' : '−'}${n}${row.in === 'degrees' ? '°' : row.in === 'points' ? ' pts' : ' %'}`;
}

function Figures({ boats, fmt, onRemove }: { boats: Entry[]; fmt: Format; onRemove: (key: string) => void }) {
  const groups = useMemo(() => sheet(fmt), [fmt]);
  const mine = boats[0].d;
  return (
    <table className="figures" style={{ '--boats': boats.length } as CSSProperties}>
      <thead>
        <tr>
          <td />
          {boats.map((b, i) => (
            <th key={b.key} scope="col" className={b.tone}>
              <span className="who">
                <span>{b.name}<span className="note">{b.note}</span></span>
                {i > 0 && <button type="button" className="remove" aria-label={`Remove ${b.name} from the comparison`} title="Remove" onClick={() => onRemove(b.key)}><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg></button>}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      {groups.map(([title, rows]) => (
        <tbody key={title}>
          <tr><th className="part" scope="rowgroup" colSpan={boats.length + 1}>{title}</th></tr>
          {rows.map((row) => {
            const top = row.value ? Math.max(...boats.map((b) => row.value!(b.d)), 1e-9) : 0;
            return (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {boats.map((b, i) => {
                  const gap = i > 0 ? difference(row, b.d, mine) : null;
                  return (
                    <td key={b.key} className={b.tone}>
                      <span className="figure">
                        <span>{row.text(b.d)}{row.estimate && b.estimated.includes(row.estimate) && <small> est.</small>}</span>
                        {gap && <small>{gap}</small>}
                      </span>
                      {row.value && <span className="bar" aria-hidden="true"><span style={{ width: `${Math.max(0, (row.value(b.d) / top) * 100)}%` }} /></span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

function RightingArms({ boats, fmt }: { boats: Entry[]; fmt: Format }) {
  const { at, events } = useHeel(boats[0].d.stability.curve.length);
  const { x, y, grid } = gzAxes(boats.flatMap((b) => b.d.stability.curve.map((p) => fmt.toLength(p.gz))), fmt);
  const heel = at === null ? null : boats[0].d.stability.curve[at].heel;
  return (
    <figure className="chart">
      <figcaption>Righting arm GZ ({fmt.lengthUnit}) by heel angle</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} tabIndex={0} role="img" aria-label={`Righting arms. ${boats.map((b) => `${b.name}: peak ${fmt.length(b.d.stability.gzMax.gz)} at ${b.d.stability.gzMax.heel}°, vanishes at ${b.d.stability.avs.toFixed(0)}°`).join('. ')}. Use arrow keys to read values.`} {...events}>
        {grid}
        {heel !== null && <path className="cross" d={`M${x(heel)} ${M.t}V${H - M.b}`} />}
        {[...boats].reverse().map((b) => <path key={b.key} className={`series ${b.tone}`} d={poly(b.d.stability.curve.map((p): [number, number] => [x(p.heel), y(fmt.toLength(p.gz))]))} />)}
        {at !== null && boats.map((b) => <circle key={b.key} className={`mark ${b.tone}`} cx={x(b.d.stability.curve[at].heel)} cy={y(fmt.toLength(b.d.stability.curve[at].gz))} r={4} />)}
      </svg>
      <table className="arms">
        <thead><tr><th scope="col">{heel === null ? 'Point at the chart to read it' : `At ${heel}° heel`}</th><th scope="col">{heel === null ? 'Peak' : 'Arm'}</th><th scope="col">{heel === null ? 'Vanishes' : 'Moment'}</th></tr></thead>
        <tbody>
          {boats.map(({ key, name, tone, d }) => {
            const { curve, gzMax, avs } = d.stability;
            const gz = at === null ? gzMax.gz : curve[at].gz;
            return (
              <tr key={key}>
                <th scope="row"><span className={`key ${tone}`} />{name}</th>
                <td>{fmt.length(gz)}</td>
                <td>{at === null ? `${avs.toFixed(0)}°` : fmt.moment(gz * d.mass.total * 9.81)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </figure>
  );
}

export function ComparePanel({ boats, others, fmt, svgRef, onAdd, onOpen, onRemove }: Props) {
  const [view, setView] = useState<CompareView>('side');
  const [overlay, setOverlay] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const full = others.length >= MOST;

  return (
    <section className="compare" aria-label="Boat comparison">
      <div className="toolbar">
        <Segmented legend="View" hideLegend name="compare-view" value={view} options={[{ value: 'side', label: 'Side' }, { value: 'top', label: 'Top' }, { value: 'front', label: 'Front' }]} onChange={setView} />
        <Segmented legend="Arrangement" hideLegend name="compare-layout" value={overlay ? 'over' : 'beside'} options={[{ value: 'beside', label: 'Side by side' }, { value: 'over', label: 'Overlaid' }]} onChange={(v) => setOverlay(v === 'over')} />
        <div className="compare-add">
          {full && <span className="note">Up to {MOST + 1} boats</span>}
          <button type="button" disabled={full} onClick={() => setChoosing(true)}>Add boat</button>
          <button type="button" disabled={full} onClick={() => file.current?.click()}>Add saved project</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { onOpen(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </div>
      <CompareStage boats={boats} view={view} overlay={overlay} fmt={fmt} svgRef={svgRef} />
      <div className="compare-body">
        <div className="compare-figures">
          <Figures boats={boats} fmt={fmt} onRemove={onRemove} />
          <p className="fine">
            Differences are against your boat. Each bar shows the figure as a share of the largest in its row.
            {boats.some((b) => b.estimated.length > 0) && ' Figures marked est. rest on this app\'s estimate, because no source gives them.'}
          </p>
        </div>
        <div>
          <RightingArms boats={boats} fmt={fmt} />
          <p className="fine">Computed the same way for every boat, from the app's nearest hull shape and not the builder's lines. Use the curves to compare, not to judge a real boat.</p>
        </div>
      </div>
      {choosing && (
        <BoatGallery
          title="Choose a boat to compare with"
          fmt={fmt}
          taken={others.flatMap((o) => (!o.saved && o.project.preset ? [o.project.preset] : []))}
          onPick={(id) => id && onAdd(id)}
          onClose={() => setChoosing(false)}
        />
      )}
    </section>
  );
}
