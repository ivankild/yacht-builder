import type { Project } from './project';

export interface History {
  past: Project[];
  present: Project;
  future: Project[];
  /** What the latest step changed and when, so that one drag of a slider is one step. */
  last: { key: string; at: number } | null;
}

export type Action = { type: 'set'; next: (o: Project) => Project; at: number } | { type: 'undo' } | { type: 'redo' };

const DEPTH = 100;
const PAUSE = 1000;
/** Values that change many times in one gesture. Choices from a list are always steps of their own. */
const GRADUAL = new Set(['name', 'loa', 'beam', 'stern', 'square', 'mast', 'draft', 'ballast']);

const flat = ({ brief, tuning, ...rest }: Project): Record<string, unknown> => ({ ...rest, ...brief, ...tuning });

export function changedKeys(a: Project, b: Project): string[] {
  const x = flat(a);
  const y = flat(b);
  return Object.keys(x).filter((k) => x[k] !== y[k]);
}

export const startHistory = (present: Project): History => ({ past: [], present, future: [], last: null });

export function history(h: History, a: Action): History {
  // Units are a way of reading the design, not part of it, so undo leaves them alone.
  const units = h.present.units;
  if (a.type === 'undo') {
    const back = h.past.at(-1);
    return back ? { past: h.past.slice(0, -1), present: { ...back, units }, future: [h.present, ...h.future], last: null } : h;
  }
  if (a.type === 'redo') {
    const [on, ...future] = h.future;
    return on ? { past: [...h.past, h.present], present: { ...on, units }, future, last: null } : h;
  }
  const present = a.next(h.present);
  const keys = changedKeys(h.present, present);
  if (!keys.length) return h;
  if (keys.length === 1 && keys[0] === 'units') return { ...h, present };
  const key = keys.join();
  const drag = h.last?.key === key && a.at - h.last.at < PAUSE && keys.every((k) => GRADUAL.has(k));
  return { past: drag ? h.past : [...h.past, h.present].slice(-DEPTH), present, future: [], last: { key, at: a.at } };
}
