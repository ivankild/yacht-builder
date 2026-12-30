import { describe, expect, it } from 'vitest';
import { presetById } from '../domain/presets';
import { type Action, history, type History, startHistory } from './history';
import { createDesign } from '../domain/design';
import { changes, DEFAULT_PROJECT, designOf, detachPreset, estimates, type Field, fromPreset, parseProject, type Project, resetAll, resetField, rivalOf, withMasts } from './project';

const j70 = fromPreset(DEFAULT_PROJECT, presetById('j-70')!);
const ketch = fromPreset(DEFAULT_PROJECT, presetById('nauticat-33')!);
const usual = { hull: 'classic', rig: 'masthead', spreaders: 1 } as const;
const list = (o: Project) => [...changes(o, usual)];

describe('changes', () => {
  it('finds none on a freshly loaded boat, even where the app would suggest something else', () => {
    expect(list(j70)).toEqual([]);
    expect(list(ketch)).toEqual([]);
  });
  it('does not call the brief of an own design a change', () => {
    expect(list({ ...DEFAULT_PROJECT, brief: { loa: 20, beam: 5, cockpit: 'centre', masts: 2 } })).toEqual([]);
    expect(list({ ...DEFAULT_PROJECT, hull: 'performance' })).toEqual(['hull']);
  });
  it('every field can be reset on its own and all at once', () => {
    const edited: Project = {
      ...j70,
      name: 'Mine',
      brief: { loa: 8, beam: 2.6, cockpit: 'centre', masts: 1 },
      rig: 'cutter', helm: 'wheel', rudder: 'single', stern: 0.5, square: 0.7, spreaders: 3,
      tuning: { mast: 1.1, draft: 0.9, ballast: 1.2 },
    };
    const found = list(edited);
    expect(found).toHaveLength(12);
    let o = edited;
    for (const f of found) {
      o = resetField(o, f as Field);
      expect(changes(o, usual).has(f)).toBe(false);
    }
    expect(o).toEqual({ ...j70, name: 'Mine' });
    expect(resetAll(edited)).toEqual({ ...j70, name: 'Mine' });
  });
  it('brings the original sail plan back with the original number of masts', () => {
    const sloop = withMasts(ketch, 1);
    expect(sloop.rig).toBeNull();
    expect(list(sloop)).toEqual(['masts']);
    expect(withMasts(sloop, 2)).toEqual(ketch);
  });
});

describe('comparing', () => {
  it('builds another project as the editor would', () => {
    const p = presetById('nauticat-33')!;
    expect(designOf(ketch).mass).toEqual(createDesign(ketch.brief, p.hull, p.rig, undefined, { preset: p }).mass);
    expect(designOf(DEFAULT_PROJECT).hull.id).toBe('cruiser');
  });
  it('starts with the original of a changed boat, or else a similar one', () => {
    expect(rivalOf(j70, true).id).toBe('j-70');
    expect(rivalOf(j70, false).id).not.toBe('j-70');
    expect(rivalOf(ketch, false).masts).toBe(2);
    expect(Math.abs(rivalOf(DEFAULT_PROJECT, false).loa - 12)).toBeLessThan(0.5);
  });
  it('does not call a figure the user set an estimate', () => {
    expect(estimates(ketch)).toContain('stern');
    expect(estimates({ ...ketch, stern: 0.5 })).not.toContain('stern');
    expect(estimates(DEFAULT_PROJECT)).toEqual([]);
  });
});

describe('parseProject', () => {
  it('brings a saved design with more spreaders than are offered down to the most there are', () => {
    expect(parseProject(JSON.stringify({ ...DEFAULT_PROJECT, spreaders: 6 })).spreaders).toBe(4);
  });
});

describe('undo', () => {
  const run = (h: History, ...steps: [Partial<Project> | 'undo' | 'redo', number?][]) =>
    steps.reduce((s, [p, at = 0]) => history(s, typeof p === 'string' ? ({ type: p } as Action) : { type: 'set', next: (o) => ({ ...o, ...p }), at }), h);

  it('brings back a boat that lost its published figures', () => {
    const h = history(startHistory(j70), { type: 'set', next: (o) => detachPreset(o, { hull: 'classic' }), at: 0 });
    expect(h.present.preset).toBeNull();
    expect(run(h, ['undo']).present).toEqual(j70);
    expect(run(h, ['undo'], ['redo']).present).toEqual(h.present);
  });
  it('makes one step of a drag and separate steps of choices', () => {
    const drag = run(startHistory(j70), [{ stern: 0.5 }, 0], [{ stern: 0.55 }, 100], [{ stern: 0.6 }, 900], [{ stern: 0.7 }, 3000]);
    expect(drag.past.map((p) => p.stern)).toEqual([null, 0.6]);
    expect(run(startHistory(j70), [{ helm: 'wheel' }, 0], [{ helm: 'twin' }, 100]).past).toHaveLength(2);
  });
  it('keeps the units and ignores steps that change nothing', () => {
    const h = run(startHistory(j70), [{ stern: 0.5 }], [{ units: 'imperial' }], [{ stern: 0.5 }]);
    expect(h.past).toHaveLength(1);
    expect(run(h, ['undo']).present).toEqual({ ...j70, units: 'imperial' });
  });
});
