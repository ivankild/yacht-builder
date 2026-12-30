import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createDesign, type Design } from './domain/design';
import { presetById, presetName } from './domain/presets';
import { offsetsCsv } from './domain/offsets';
import { suggestHulls, suggestRigs } from './domain/suggest';
import type { HullId } from './domain/types';
import { makeFormat } from './domain/units';
import { type Conditions, DEFAULT_CONDITIONS } from './domain/waves';
import { BriefPanel } from './ui/BriefPanel';
import { Segmented } from './ui/Controls';
import { history, startHistory } from './ui/history';
import { DEFAULT_PROJECT, detachPreset, download, fileName, fromPreset, loadProject, parseProject, type Project, resetAll, resetField, standaloneSvg, storeProject, withMasts } from './ui/project';
import { ResultsPanel } from './ui/ResultsPanel';
import { Drawing, type ViewMode } from './views/Drawing';
import type { Layers } from './views/svg';

// The 3D library is only fetched when a sea trial is opened.
const SeaTrialModal = lazy(() => import('./ui/SeaTrialModal'));

const LAYERS: { id: keyof Layers; label: string }[] = [
  { id: 'sails', label: 'Sails' },
  { id: 'lines', label: 'Hull lines' },
  { id: 'centres', label: 'Centres' },
  { id: 'dims', label: 'Dimensions' },
];

const UndoIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 2.5L2.5 6 6 9.5M2.5 6h7a4 4 0 0 1 0 8H7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

export function App() {
  const [steps, dispatch] = useReducer(history, undefined, () => startHistory(loadProject()));
  const project = steps.present;
  const setProject = (next: (o: Project) => Project) => dispatch({ type: 'set', next, at: Date.now() });
  const [mode, setMode] = useState<ViewMode>(() => (matchMedia('(max-width: 760px)').matches ? 'side' : 'sheet'));
  const [layers, setLayers] = useState<Layers>({ sails: true, lines: false, centres: false, dims: true });
  const [message, setMessage] = useState<string | null>(null);
  const [trial, setTrial] = useState(false);
  const [conditions, setConditions] = useState<Conditions>(DEFAULT_CONDITIONS);
  const svgRef = useRef<SVGSVGElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => storeProject(project), [project]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || document.querySelector('dialog[open]')) return;
      // Text fields have their own undo.
      if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
      const key = e.key.toLowerCase();
      const type = key === 'z' ? (e.shiftKey ? 'redo' : 'undo') : key === 'y' && e.ctrlKey ? 'redo' : null;
      if (!type) return;
      e.preventDefault();
      dispatch({ type });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Inputs stay immediate; the design follows as fast as it can be computed.
  const live = useDeferredValue(project);
  const { brief, tuning, helm, rudder, stern, square, spreaders } = live;
  const preset = presetById(live.preset);
  const fmt = useMemo(() => makeFormat(project.units), [project.units]);

  const hulls = useMemo(() => suggestHulls(brief, fmt), [brief, fmt]);
  const candidates = useMemo(
    () => Object.fromEntries(hulls.map(({ spec }) => [spec.id, createDesign(brief, spec.id, suggestRigs(brief, spec.id)[0].spec.id)])) as Record<HullId, Design>,
    [brief, hulls],
  );
  const hullId = live.hull ?? hulls[0].spec.id;
  const rigs = useMemo(() => suggestRigs(brief, hullId, fmt), [brief, hullId, fmt]);
  const rigId = live.rig ?? rigs[0].spec.id;
  const design = useMemo(() => createDesign(brief, hullId, rigId, tuning, { helm, rudder, stern, square, spreaders, preset }), [brief, hullId, rigId, tuning, helm, rudder, stern, square, spreaders, preset]);

  const patch = (p: Partial<Project>) => setProject((o) => ({ ...o, ...p }));
  // Set only while the latest step is the one that left a production boat behind.
  const before = steps.past.at(-1);
  const left = before && !project.preset && before.brief === project.brief ? presetById(before.preset) : null;

  const open = async (file: File | undefined) => {
    if (!file) return;
    try {
      const opened = parseProject(await file.text());
      setProject(() => opened);
      setMessage(null);
    } catch {
      setMessage(`${file.name} is not a Yacht Builder project. Choose a .json file saved from this app.`);
    }
  };

  const stats: [string, string][] = [
    ['Displacement', fmt.mass(design.mass.total)],
    ['Draft', fmt.length(design.app.draft)],
    ['Mast above water', fmt.length(design.rig.airDraft, 1)],
    ['Sail area', fmt.area(design.rig.area, 0)],
    ['Hull speed', `${fmt.num(design.ratios.hullSpeed, 1)} kn`],
    ['Vanishing angle', `${design.stability.avs.toFixed(0)}°`],
  ];

  return (
    <div className="app">
      <header>
        <h1>Yacht Builder</h1>
        <input className="name" aria-label="Project name" value={project.name} maxLength={60} onChange={(e) => patch({ name: e.target.value })} />
        <div className="undo" role="group" aria-label="History">
          <button type="button" aria-label="Undo" title="Undo" disabled={!steps.past.length} onClick={() => dispatch({ type: 'undo' })}><UndoIcon /></button>
          <button type="button" className="redo" aria-label="Redo" title="Redo" disabled={!steps.future.length} onClick={() => dispatch({ type: 'redo' })}><UndoIcon /></button>
        </div>
        <div className="actions">
          <Segmented legend="Units" hideLegend name="units" value={project.units} options={[{ value: 'metric', label: 'm' }, { value: 'imperial', label: 'ft' }]} onChange={(units) => patch({ units })} />
          <button type="button" className="primary" onClick={() => setTrial(true)}>Sea trial</button>
          <button type="button" onClick={() => setProject((o) => ({ ...DEFAULT_PROJECT, units: o.units }))}>New</button>
          <button type="button" onClick={() => fileRef.current?.click()}>Open</button>
          <button type="button" onClick={() => download(fileName(project.name, 'json'), JSON.stringify(project, null, 2), 'application/json')}>Save</button>
          <button type="button" onClick={() => svgRef.current && download(fileName(project.name, 'svg'), standaloneSvg(svgRef.current), 'image/svg+xml')}>Export drawing</button>
          <button type="button" onClick={() => download(fileName(`${project.name} offsets`, 'csv'), offsetsCsv(design), 'text/csv')}>Export offsets</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </header>
      {message && (
        <p className="message" role="alert">
          {message} <button type="button" className="link" onClick={() => setMessage(null)}>Dismiss</button>
        </p>
      )}
      <main>
        <BriefPanel
          project={project}
          design={design}
          hulls={hulls}
          rigs={rigs}
          candidates={candidates}
          fmt={fmt}
          dropped={left && presetName(left)}
          onBrief={(b) => setProject((o) => ({ ...o, brief: { ...o.brief, ...b } }))}
          onMasts={(masts) => setProject((o) => withMasts(o, masts))}
          onPreset={(id) => setProject((o) => { const p = presetById(id); return p ? fromPreset(o, p) : detachPreset(o); })}
          onSettings={patch}
          onHull={(hull) => setProject((o) => detachPreset(o, { hull, stern: null, square: null }))}
          onRig={(rig) => patch({ rig, spreaders: null })}
          onTuning={(t) => setProject((o) => ({ ...o, tuning: { ...o.tuning, ...t } }))}
          onReset={(field) => setProject((o) => resetField(o, field))}
          onResetAll={() => setProject(resetAll)}
          onUndo={() => dispatch({ type: 'undo' })}
        />
        <div className="board">
          <div className="toolbar">
            <Segmented legend="View" hideLegend name="view" value={mode} options={[{ value: 'sheet', label: 'All views' }, { value: 'side', label: 'Side' }, { value: 'top', label: 'Top' }, { value: 'front', label: 'Front' }]} onChange={setMode} />
            <div className="layers" role="group" aria-label="Show on drawing">
              {LAYERS.map(({ id, label }) => (
                <label key={id}>
                  <input type="checkbox" checked={layers[id]} onChange={(e) => setLayers((o) => ({ ...o, [id]: e.target.checked }))} /> {label}
                </label>
              ))}
            </div>
          </div>
          <Drawing d={design} name={project.name || 'Untitled yacht'} mode={mode} layers={layers} fmt={fmt} svgRef={svgRef} />
          <dl className="stats">
            {stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </div>
        <ResultsPanel d={design} fmt={fmt} />
      </main>
      {trial && (
        <Suspense fallback={<p className="trial-loading" role="status">Preparing the sea trial…</p>}>
          <SeaTrialModal design={design} name={project.name || 'Untitled yacht'} fmt={fmt} conditions={conditions} onConditions={setConditions} onClose={() => setTrial(false)} />
        </Suspense>
      )}
    </div>
  );
}
