import { COCKPITS, HELMS, HULLS, LIMITS, RIGS, RUDDERS } from '../domain/catalog';
import { createDesign, type Design, NEUTRAL, suggestedShape, suggestedSteering } from '../domain/design';
import { clamp } from '../domain/math';
import { type Estimate, type Preset, presetById, presetName, PRESETS } from '../domain/presets';
import { suggestHulls, suggestRigs } from '../domain/suggest';
import type { Brief, HelmId, HullId, MastCount, RigId, RudderId, Tuning } from '../domain/types';
import type { Units } from '../domain/units';

export interface Project {
  name: string;
  units: Units;
  brief: Brief;
  /** null = follow the top suggestion. */
  hull: HullId | null;
  rig: RigId | null;
  helm: HelmId | null;
  rudder: RudderId | null;
  /** Transom width / beam, midship fullness, spreader pairs on the tallest mast. */
  stern: number | null;
  square: number | null;
  spreaders: number | null;
  /** Production boat the project started from; its published figures drive weights and rig. */
  preset: string | null;
  tuning: Tuning;
}

export const DEFAULT_PROJECT: Project = {
  name: 'Untitled yacht',
  units: 'metric',
  brief: { loa: 12, beam: 4, cockpit: 'aft', masts: 1 },
  hull: null,
  rig: null,
  helm: null,
  rudder: null,
  stern: null,
  square: null,
  spreaders: null,
  preset: null,
  tuning: NEUTRAL,
};

/** Leaves the preset: its figures and, unless the user wrote their own, its name no longer apply. */
export function detachPreset(o: Project, change: Partial<Project> = {}): Project {
  const old = presetById(o.preset);
  return { ...o, name: old && o.name === presetName(old) ? DEFAULT_PROJECT.name : o.name, preset: null, ...change };
}

/** Loads a production boat. The project name is kept if the user has written their own. */
export function fromPreset(o: Project, p: Preset): Project {
  const old = presetById(o.preset);
  const generic = o.name === DEFAULT_PROJECT.name || (old !== null && o.name === presetName(old));
  return {
    ...DEFAULT_PROJECT,
    units: o.units,
    name: generic ? presetName(p) : o.name,
    brief: { loa: p.loa, beam: p.beam, cockpit: p.cockpit, masts: p.masts },
    hull: p.hull,
    rig: p.rig,
    preset: p.id,
  };
}

/** The design of a project that is not the one being edited. */
export function designOf(o: Project): Design {
  const hull = o.hull ?? suggestHulls(o.brief)[0].spec.id;
  const rig = o.rig ?? suggestRigs(o.brief, hull)[0].spec.id;
  return createDesign(o.brief, hull, rig, o.tuning, { helm: o.helm, rudder: o.rudder, stern: o.stern, square: o.square, spreaders: o.spreaders, preset: presetById(o.preset) });
}

/** Figures of a project that rest on this app's estimate because no source gives them; what the user set does not. */
export function estimates(o: Project): Estimate[] {
  const set: Partial<Record<Estimate, boolean>> = {
    ballast: o.tuning.ballast !== 1,
    steering: o.helm !== null || o.rudder !== null,
    stern: o.stern !== null,
    square: o.square !== null,
    spreaders: o.spreaders !== null,
  };
  return (presetById(o.preset)?.estimated ?? []).filter((k) => !set[k]);
}

/** A first boat to compare with: the original of a changed production boat, or else the one closest in length. */
export function rivalOf(o: Project, changed: boolean): Preset {
  const own = presetById(o.preset);
  if (own && changed) return own;
  const far = (p: Preset) => Math.abs(Math.log(p.loa / o.brief.loa)) + (p.masts === o.brief.masts ? 0 : 1);
  return PRESETS.filter((p) => p !== own).reduce((a, b) => (far(b) < far(a) ? b : a));
}

/** A new mast count needs another sail plan; going back to the original count brings back the original one. */
export function withMasts(o: Project, masts: MastCount): Project {
  if (masts === o.brief.masts) return o;
  const p = presetById(o.preset);
  return { ...o, brief: { ...o.brief, masts }, rig: p?.masts === masts ? p.rig : null, spreaders: null };
}

/** What the app would choose for the current brief. */
export interface Suggested {
  hull: HullId;
  rig: RigId;
  spreaders: number;
}

export type Field = 'loa' | 'beam' | 'hull' | 'draft' | 'ballast' | 'stern' | 'square' | 'masts' | 'rig' | 'mast' | 'spreaders' | 'cockpit' | 'helm' | 'rudder';

/**
 * Settings that differ from the production boat, or from the suggestions on an own design.
 * An own design has no original size, cockpit or mast count: those are the brief itself.
 */
export function changes(o: Project, suggested: Suggested): Set<Field> {
  const p = presetById(o.preset);
  const { brief, tuning } = o;
  const hull = o.hull ?? suggested.hull;
  const steering = suggestedSteering(brief, hull, p);
  const shape = suggestedShape(hull, p);
  const off = (v: number | null, to: number) => v !== null && Math.abs(v - to) > 0.004;
  const test: Record<Field, boolean> = {
    loa: p !== null && off(brief.loa, p.loa),
    beam: p !== null && off(brief.beam, p.beam),
    cockpit: p !== null && brief.cockpit !== p.cockpit,
    masts: p !== null && brief.masts !== p.masts,
    hull: p === null && hull !== suggested.hull,
    // With another number of masts the original sail plan is not on offer.
    rig: (o.rig ?? suggested.rig) !== (p?.masts === brief.masts ? p.rig : suggested.rig),
    helm: o.helm !== null && o.helm !== steering.helm,
    rudder: o.rudder !== null && o.rudder !== steering.rudder,
    stern: off(o.stern, shape.stern),
    square: off(o.square, shape.square),
    spreaders: o.spreaders !== null && o.spreaders !== suggested.spreaders,
    mast: off(tuning.mast, 1),
    draft: off(tuning.draft, 1),
    ballast: off(tuning.ballast, 1),
  };
  return new Set((Object.keys(test) as Field[]).filter((k) => test[k]));
}

/** Takes one setting back to the original, or to the suggestion on an own design. */
export function resetField(o: Project, field: Field): Project {
  const p = presetById(o.preset);
  switch (field) {
    case 'loa':
    case 'beam':
    case 'cockpit':
      return p ? { ...o, brief: { ...o.brief, [field]: p[field] } } : o;
    case 'masts':
      return p ? withMasts(o, p.masts) : o;
    case 'rig':
      return { ...o, rig: p?.masts === o.brief.masts ? p.rig : null, spreaders: null };
    case 'hull':
      return { ...o, hull: null, stern: null, square: null };
    case 'mast':
    case 'draft':
    case 'ballast':
      return { ...o, tuning: { ...o.tuning, [field]: 1 } };
    default:
      return { ...o, [field]: null };
  }
}

/** Takes every setting back at once; the name, the units and the brief of an own design stay. */
export function resetAll(o: Project): Project {
  const p = presetById(o.preset);
  return { ...(p ? fromPreset(o, p) : { ...DEFAULT_PROJECT, brief: o.brief }), name: o.name, units: o.units };
}

const KEY = 'yacht-builder.project';
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});

/** Validates untrusted JSON. Throws when the file is not a project at all; repairs out-of-range values. */
export function parseProject(json: string): Project {
  const p = obj(JSON.parse(json));
  const b = obj(p.brief);
  const t = obj(p.tuning);
  if (typeof b.loa !== 'number' || typeof b.beam !== 'number') throw new Error('Not a yacht project');
  const num = (v: unknown, [lo, hi]: readonly [number, number], or: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : or);
  const key = <T extends string>(v: unknown, table: Record<T, unknown>): T | null => (typeof v === 'string' && Object.hasOwn(table, v) ? (v as T) : null);
  const optional = (v: unknown, range: readonly [number, number]) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, ...range) : null);
  const spreaders = optional(p.spreaders, LIMITS.spreaders);
  const masts = b.masts === 2 || b.masts === 3 ? b.masts : 1;
  const rig = key(p.rig, RIGS);
  const hull = key(p.hull, HULLS);
  const preset = typeof p.preset === 'string' ? presetById(p.preset) : null;
  return {
    name: typeof p.name === 'string' ? p.name.slice(0, 60) : DEFAULT_PROJECT.name,
    units: p.units === 'imperial' ? 'imperial' : 'metric',
    brief: { loa: num(b.loa, LIMITS.loa, 12), beam: num(b.beam, LIMITS.beam, 4), cockpit: key(b.cockpit, COCKPITS) ?? 'aft', masts },
    hull,
    helm: key(p.helm, HELMS),
    rudder: key(p.rudder, RUDDERS),
    stern: optional(p.stern, LIMITS.stern),
    square: optional(p.square, LIMITS.square),
    spreaders: spreaders === null ? null : Math.round(spreaders),
    preset: preset && preset.hull === hull ? preset.id : null,
    rig: rig && RIGS[rig].masts === masts ? rig : null,
    tuning: { mast: num(t.mast, LIMITS.tune, 1), draft: num(t.draft, LIMITS.tune, 1), ballast: num(t.ballast, LIMITS.tune, 1) },
  };
}

export function loadProject(): Project {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseProject(raw) : DEFAULT_PROJECT;
  } catch {
    return DEFAULT_PROJECT;
  }
}

export function storeProject(p: Project) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Private mode or full storage: the session still works, it just is not remembered.
  }
}

export const fileName = (name: string, ext: string) => `${name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'yacht'}.${ext}`;

export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PAINT = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-opacity', 'stroke-linejoin', 'stroke-linecap', 'opacity', 'font-family', 'font-size', 'font-weight', 'paint-order'];

/** Standalone SVG with computed styles written in, so CAD and vector editors open it correctly. */
export function standaloneSvg(svg: SVGSVGElement): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const from = svg.querySelectorAll('*');
  copy.querySelectorAll('*').forEach((el, i) => {
    const style = getComputedStyle(from[i]);
    for (const p of PAINT) el.setAttribute(p, style.getPropertyValue(p));
    el.removeAttribute('class');
  });
  copy.setAttribute('viewBox', `0 0 ${svg.getAttribute('width')} ${svg.getAttribute('height')}`);
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.removeAttribute('class');
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(copy)}`;
}
