import { useEffect, useRef, useState } from 'react';
import type { Design } from '../domain/design';
import { between, type Readout, verdict } from '../domain/seatrial';
import type { Format } from '../domain/units';
import { type Conditions, maxHeight, typicalWaves, waveLength } from '../domain/waves';
import { Scene, type Viewpoint } from '../sim/scene';
import { NumberField, Segmented } from './Controls';
import { CourseDial } from './CourseDial';

interface Props {
  design: Design;
  name: string;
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

export default function SeaTrialModal({ design, name, fmt, conditions: c, onConditions, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const start = useRef(c);
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const startPaused = useRef(paused);
  const [error, setError] = useState(false);
  const [now, setNow] = useState<{ r: Readout; v: ReturnType<typeof verdict> } | null>(null);
  const latest = useRef(c);
  latest.current = c;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (!canvas.current) return;
    let s: Scene;
    try {
      s = new Scene(canvas.current, design, start.current, (sim, r) => setNow({ r, v: verdict(sim, latest.current, r) }));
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
  }, [design]);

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
  const deg = (v: number) => `${Math.abs(v).toFixed(0)}°`;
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
    ['Mast load', r ? (r.dismasted ? 'Broken' : `${(r.mastLoad * 100).toFixed(0)} % of limit`) : '–'],
    ['Water aboard', r ? (metric && r.water < 1000 ? `${r.water.toFixed(0)} kg` : fmt.mass(r.water)) : '–'],
  ];

  return (
    <dialog ref={dialog} className="trial" aria-labelledby="trial-title" onClose={onClose}>
      <div className="trial-head">
        <h2 id="trial-title">Sea trial: {name}</h2>
        <div className="actions">
          <button type="button" onClick={() => setPaused((p) => !p)} disabled={error}>{paused ? 'Resume' : 'Pause'}</button>
          <button type="button" onClick={() => scene.current?.restart()} disabled={error}>Restart</button>
          <button type="button" onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </div>
      <div className="trial-view">
        <canvas ref={canvas} role="img" aria-label={`3D view of the boat in ${c.wind} knots of wind. Drag to look around, scroll to zoom.`} />
        {error && <p className="trial-error" role="alert">This browser cannot show 3D graphics. Turn on hardware acceleration (WebGL) in its settings and open the sea trial again.</p>}
        {!error && (
          <div className="trial-cameras" role="group" aria-label="Look from">
            {([['quarter', 'Behind'], ['side', 'Side'], ['bow', 'Ahead']] as [Viewpoint, string][]).map(([id, label]) => (
              <button key={id} type="button" onClick={() => scene.current?.view(id)}>{label}</button>
            ))}
          </div>
        )}
        {now && <p className={`trial-verdict ${now.v.level}`} role="status">{now.v.text}</p>}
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
        <p className="fine">A concept-stage simulation using this design's hull, righting arm, sails and reefing plan. Slamming, broaching, mast failure and flooding are simplified and not calibrated for a particular boat. Do not use it to decide whether a boat is safe to sail.</p>
      </aside>
      <dl className="stats trial-stats">
        {stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
    </dialog>
  );
}
