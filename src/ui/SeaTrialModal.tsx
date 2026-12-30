import { useEffect, useRef, useState } from 'react';
import { between, type Readout, verdict } from '../domain/seatrial';
import type { Format } from '../domain/units';
import { type Conditions, maxHeight, typicalWaves, waveLength } from '../domain/waves';
import { type Report, Scene, type Viewpoint } from '../sim/scene';
import { NumberField, Segmented } from './Controls';
import type { Boat } from '../views/CompareStage';
import { CourseDial } from './CourseDial';

interface Props {
  /** One boat, or several to try in the same wind and waves. */
  boats: Boat[];
  fmt: Format;
  conditions: Conditions;
  onConditions: (c: Conditions) => void;
  onClose: () => void;
}

/** "45° off the bow, from starboard" */
function bearing(course: number, from: number): string {
  const off = Math.round(between(course, from));
  if (off < 3) return 'From dead ahead';
  if (off > 177) return 'From dead astern';
  return `${off}° off the bow, from ${(from - course + 720) % 360 < 180 ? 'starboard' : 'port'}`;
}

const deg = (v: number) => `${Math.abs(v).toFixed(0)}°`;
const water = (kg: number, fmt: Format) => (fmt.units === 'metric' && kg < 1000 ? `${kg.toFixed(0)} kg` : fmt.mass(kg));
const mast = (r: Readout) => (r.dismasted ? 'Broken' : `${(r.mastLoad * 100).toFixed(0)} %`);

/** Readings of several boats, a row each. Those with a bar are drawn as a share of the highest. */
const LOG: { label: string; text: (r: Readout, fmt: Format) => string; bar?: (r: Readout) => number }[] = [
  { label: 'Speed', text: (r) => `${r.speed.toFixed(1)} kn`, bar: (r) => r.speed },
  { label: 'Distance', text: (r, fmt) => fmt.length(r.sailed, 0), bar: (r) => r.sailed },
  { label: 'Heel', text: (r) => deg(r.heel), bar: (r) => Math.abs(r.heel) },
  { label: 'Highest heel', text: (r) => deg(r.maxHeel) },
  { label: 'Pitching', text: (r) => `±${r.pitchSwing.toFixed(0)}°`, bar: (r) => r.pitchSwing },
  { label: 'Sails', text: (r) => r.sails },
  { label: 'Rudder', text: (r) => deg(r.rudder) },
  { label: 'Off course', text: (r) => deg(r.offCourse) },
  { label: 'Slams', text: (r) => `${r.slams.toFixed(0)} / min` },
  { label: 'Hardest slam', text: (r) => `${r.jolt.toFixed(1)} g` },
  { label: 'Mast load', text: mast },
  { label: 'Water aboard', text: (r, fmt) => water(r.water, fmt) },
];

export default function SeaTrialModal({ boats, fmt, conditions: c, onConditions, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const start = useRef(c);
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const startPaused = useRef(paused);
  const [error, setError] = useState(false);
  const [seen, setSeen] = useState<{ r: Readout; v: ReturnType<typeof verdict> }[]>([]);
  const [columns, setColumns] = useState(1);
  const many = boats.length > 1;
  const now = many ? undefined : seen[0];
  const latest = useRef(c);
  latest.current = c;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (!canvas.current) return;
    let s: Scene;
    try {
      s = new Scene(
        canvas.current,
        boats.map((b) => b.d),
        start.current,
        (list: Report[]) => setSeen(list.map(({ sim, r }) => ({ r, v: verdict(sim, latest.current, r) }))),
        setColumns,
      );
    } catch {
      setError(true);
      return;
    }
    s.paused = startPaused.current;
    scene.current = s;
    return () => {
      scene.current = null;
      s.dispose();
    };
  }, [boats]);

  useEffect(() => scene.current?.set(c), [c]);
  useEffect(() => {
    if (scene.current) scene.current.paused = paused;
  }, [paused]);

  const set = (p: Partial<Conditions>) => onConditions({ ...c, ...p });
  const direction = (key: 'course' | 'windFrom' | 'wavesFrom', label: string) => (
    <NumberField label={label} value={c[key]} min={0} max={359} step={5} unit="°" decimals={0} onChange={(v) => set({ [key]: Math.round(v) })} />
  );
  const limit = maxHeight(c.period, c.irregular);
  const typical = typicalWaves(c.wind);
  const metric = fmt.units === 'metric';
  const r = now?.r;
  const stats: [string, string][] = [
    ['Speed', r ? `${r.speed.toFixed(1)} kn` : '–'],
    ['Heel', r ? `${deg(r.heel)}${Math.abs(r.heel) < 0.5 ? '' : r.heel > 0 ? ' starboard' : ' port'}` : '–'],
    ['Highest heel', r ? deg(r.maxHeel) : '–'],
    ['Pitching', r ? `±${r.pitchSwing.toFixed(0)}°` : '–'],
    ['Apparent wind', r ? `${r.apparentWind.toFixed(0)} kn, ${deg(r.apparentAngle)}` : '–'],
    ['Sails', r?.sails ?? '–'],
    ['Rudder', r ? `${deg(r.rudder)}${Math.abs(r.rudder) < 0.5 ? '' : r.rudder > 0 ? ' to starboard' : ' to port'}` : '–'],
    ['Off course', r ? deg(r.offCourse) : '–'],
    ['Slams', r ? `${r.slams.toFixed(0)} a minute` : '–'],
    ['Hardest slam', r ? `${r.jolt.toFixed(1)} g` : '–'],
    ['Mast load', r ? `${mast(r)}${r.dismasted ? '' : ' of limit'}` : '–'],
    ['Water aboard', r ? water(r.water, fmt) : '–'],
  ];

  // Over a single boat there is room for these in the picture; over several they would cover a name.
  const cameras = !error && (
    <div className="trial-cameras" role="group" aria-label="Look from">
      {([['quarter', 'Behind'], ['side', 'Side'], ['bow', 'Ahead']] as [Viewpoint, string][]).map(([id, label]) => (
        <button key={id} type="button" onClick={() => scene.current?.view(id)}>{label}</button>
      ))}
    </div>
  );

  return (
    <dialog ref={dialog} className="trial" aria-labelledby="trial-title" onClose={onClose}>
      <div className="trial-head">
        <h2 id="trial-title">Sea trial: {many ? `${boats.length} boats` : boats[0].name}</h2>
        {many && cameras}
        <div className="actions">
          <button type="button" onClick={() => setPaused((p) => !p)} disabled={error}>{paused ? 'Resume' : 'Pause'}</button>
          <button type="button" onClick={() => scene.current?.restart()} disabled={error}>Restart</button>
          <button type="button" onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </div>
      <div className="trial-view">
        <canvas ref={canvas} role="img" aria-label={`3D view of ${boats.map((b) => b.name).join(', ')} in ${c.wind} knots of wind${many ? ', one pane each, to the same scale' : ''}. Drag to look around, scroll to zoom.`} />
        {error && <p className="trial-error" role="alert">This browser cannot show 3D graphics. Turn on hardware acceleration (WebGL) in its settings and open the sea trial again.</p>}
        {!many && cameras}
        {now && <p className={`trial-verdict ${now.v.level}`} role="status">{now.v.text}</p>}
        {many && !error && (
          <div className="trial-panes" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
            {boats.map((b, i) => (
              <div key={b.key}>
                <span className={`trial-name ${b.tone}`}><span className="key" />{b.name}</span>
                {seen[i] && <p className={`trial-verdict ${seen[i].v.level}`}>{seen[i].v.text}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
      <aside className="panel trial-panel" aria-label="Conditions">
        <CourseDial value={c} onChange={set} />
        <section>
          <h3>Wind</h3>
          <NumberField label="Strength" value={c.wind} min={0} max={60} step={1} unit="kn" decimals={0} onChange={(wind) => set({ wind })} />
          {direction('windFrom', 'Coming from')}
          <p className="hint">{bearing(c.course, c.windFrom)}</p>
        </section>
        <section>
          <h3>Waves</h3>
          <NumberField label={c.irregular ? 'Significant height' : 'Height'} value={fmt.toLength(c.height)} min={0} max={fmt.toLength(15)} step={metric ? 0.1 : 0.5} unit={fmt.lengthUnit} decimals={1} onChange={(v) => set({ height: fmt.fromLength(v) })} />
          <NumberField label="Period" value={c.period} min={2} max={18} step={0.5} unit="s" decimals={1} onChange={(period) => set({ period })} />
          {direction('wavesFrom', 'Coming from')}
          <p className="hint">{bearing(c.course, c.wavesFrom)}. {fmt.length(waveLength(c.period), 0)} from crest to crest.</p>
          {c.height > limit + 0.01 && <p className="trial-limit">Waves with a {c.period.toFixed(1)} s period break above {fmt.length(limit, 1)}, so that height is used. Lengthen the period for higher waves.</p>}
          {c.wind >= 5 && (Math.abs(typical.height - c.height) > 0.06 || Math.abs(typical.period - c.period) > 0.06) && (
            <p className="hint">
              <button type="button" className="link" onClick={() => set({ height: Math.round(typical.height * 10) / 10, period: Math.round(typical.period * 10) / 10, wavesFrom: c.windFrom, irregular: true })}>
                Use open-sea waves for {c.wind} kn: {fmt.length(typical.height, 1)}, {typical.period.toFixed(1)} s
              </button>
            </p>
          )}
          <Segmented legend="Pattern" name="sea" value={c.irregular ? 'irregular' : 'regular'} options={[{ value: 'irregular', label: 'Natural sea' }, { value: 'regular', label: 'Even swell' }]} onChange={(v) => set({ irregular: v === 'irregular' })} />
        </section>
        <section>
          <h3>Boat</h3>
          {direction('course', 'Course')}
          <Segmented legend="Power" name="propulsion" value={c.propulsion} options={[{ value: 'auto', label: 'Reef to suit' }, { value: 'full', label: 'Full sail' }, { value: 'engine', label: 'Engine' }]} onChange={(propulsion) => set({ propulsion })} />
          <Segmented legend="Companionway hatch" name="hatch" value={c.hatch} options={[{ value: 'closed', label: 'Closed' }, { value: 'open', label: 'Open' }]} onChange={(hatch) => set({ hatch })} />
        </section>
        <p className="fine">A concept-stage simulation using {many ? 'each' : 'this'} design's hull, righting arm, sails and reefing plan.{many && ' All boats start together; each meets the waves at its own speed.'} Slamming, broaching, mast failure and flooding are simplified and not calibrated for a particular boat. Do not use it to decide whether a boat is safe to sail.</p>
      </aside>
      {many ? (
        <div className="trial-stats trial-log">
          <table>
            <thead><tr><th scope="col">Boat</th>{LOG.map(({ label }) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>
              {boats.map((b, i) => (
                <tr key={b.key} className={b.tone}>
                  <th scope="row"><span className="key" />{b.name}</th>
                  {LOG.map(({ label, text, bar }) => {
                    const top = bar ? Math.max(...seen.map((q) => bar(q.r)), 1e-9) : 0;
                    return (
                      <td key={label}>
                        {seen[i] ? text(seen[i].r, fmt) : '–'}
                        {bar && <span className="bar" aria-hidden="true"><span style={{ width: `${seen[i] ? Math.max(0, (100 * bar(seen[i].r)) / top) : 0}%` }} /></span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <dl className="stats trial-stats">
          {stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
    </dialog>
  );
}
