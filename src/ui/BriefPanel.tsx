import { type ReactNode, useState } from 'react';
import { COCKPITS, HELMS, HULLS, LIMITS, MAST_COUNTS, RUDDERS } from '../domain/catalog';
import { type Design, rudderIdOf, suggestedShape, typicalBeam } from '../domain/design';
import { clamp } from '../domain/math';
import { presetName, presetYears } from '../domain/presets';
import { tallest } from '../domain/rig';
import type { Brief, CockpitId, HelmId, HullId, HullSpec, MastCount, RigId, RigSpec, RudderId, Suggestion, Tuning } from '../domain/types';
import type { Format } from '../domain/units';
import { range } from '../views/svg';
import { BoatGallery } from './BoatGallery';
import { type Correction, Group, NumberField, Picker, Segmented, SliderField, TuneField } from './Controls';
import { BoatPicture, DeckPicture, HelmPicture, HullPicture, MastsPicture, RigPicture, RudderPicture, SectionPicture, SpreadersPicture, SternPicture } from './Pictures';
import { changes, type Field, type Project } from './project';

interface Props {
  project: Project;
  design: Design;
  hulls: Suggestion<HullSpec>[];
  rigs: Suggestion<RigSpec>[];
  candidates: Record<HullId, Design>;
  fmt: Format;
  /** Name of the production boat whose figures the latest step dropped. */
  dropped: string | null;
  onBrief: (b: Partial<Omit<Brief, 'masts'>>) => void;
  onMasts: (masts: MastCount) => void;
  onPreset: (id: string | null) => void;
  onSettings: (s: Partial<Pick<Project, 'helm' | 'rudder' | 'stern' | 'square' | 'spreaders'>>) => void;
  onHull: (id: HullId) => void;
  onRig: (id: RigId) => void;
  onTuning: (t: Partial<Tuning>) => void;
  onReset: (field: Field) => void;
  onResetAll: () => void;
  onUndo: () => void;
}

const GROUPS = {
  hull: ['hull', 'draft', 'ballast', 'stern', 'square'],
  rig: ['masts', 'rig', 'mast', 'spreaders'],
  deck: ['cockpit', 'helm', 'rudder'],
} satisfies Record<string, Field[]>;

function Reasons({ items }: { items: { good: boolean; text: string }[] }) {
  return (
    <ul className="reasons">
      {items.map((r) => (
        <li key={r.text} className={r.good ? 'good' : 'bad'}>
          <span aria-hidden="true">{r.good ? '✓' : '!'}</span> {r.text}
        </li>
      ))}
    </ul>
  );
}

/** The production boat's own choice goes first; the others keep their ranking. */
const originalFirst = <T extends { id: string }>(list: Suggestion<T>[], id: string | undefined) => [...list].sort((a, b) => Number(b.spec.id === id) - Number(a.spec.id === id));

export function BriefPanel({ project, design, hulls, rigs, candidates, fmt, dropped, onBrief, onMasts, onPreset, onSettings, onHull, onRig, onTuning, onReset, onResetAll, onUndo }: Props) {
  const [open, setOpen] = useState<keyof typeof GROUPS | null>('hull');
  const [choosing, setChoosing] = useState(false);
  const { brief, tuning } = project;
  const { preset, form, rig } = design;
  const changed = changes(project, { hull: hulls[0].spec.id, rig: rigs[0].spec.id, spreaders: rig.usualSpreaders });
  const base = preset ? 'the original' : 'the suggestion';
  const reset = (field: Field, what: string): Correction | undefined =>
    changed.has(field) ? { text: 'Reset', hint: `Reset ${what} to ${base}`, onClick: () => onReset(field) } : undefined;
  const group = (id: keyof typeof GROUPS) => ({ open: open === id, onToggle: () => setOpen(open === id ? null : id), changed: GROUPS[id].some((f) => changed.has(f)) });

  const typical = clamp(preset ? (preset.beam * brief.loa) / preset.loa : typicalBeam(HULLS[design.hull.id], brief.loa), LIMITS.beam[0], LIMITS.beam[1]);
  const useTypical: Correction | undefined =
    Math.abs(typical - brief.beam) > 0.04
      ? {
          text: `${preset ? 'Scale to' : 'Typical:'} ${fmt.length(typical)}`,
          hint: `Use a beam of ${fmt.length(typical)}, ${preset ? 'in proportion to the original' : 'typical for this hull and length'}`,
          onClick: () => onBrief({ beam: Math.round(typical * 100) / 100 }),
        }
      : undefined;
  // With another number of masts the original sail plan is not on offer, so the ranking applies.
  const ownMasts = preset?.masts === brief.masts;
  // Controls show the settings, not the drawing, which may still be catching up: a slider set back to an old value swallows key presses.
  const hull = project.hull ?? design.hull.id;
  const shape = suggestedShape(hull, preset);
  const stern = project.stern ?? shape.stern;
  const square = project.square ?? shape.square;
  const helm = project.helm ?? design.deck.helm;
  const len = fmt.toLength;
  const size = { unit: fmt.lengthUnit, step: fmt.units === 'metric' ? 0.05 : 0.1, decimals: fmt.units === 'metric' ? 2 : 1 };
  const match = (i: number, score: number): ReactNode => <span className="note">{i === 0 ? 'Suggested, ' : ''}{score} % match</span>;

  return (
    <aside className="panel brief" aria-label="Design settings">
      <section className="basics" aria-label="Boat and size">
        <div className="picker">
          <span className="field-head">Start from</span>
          <button type="button" className="choice chosen" aria-haspopup="dialog" onClick={() => setChoosing(true)}>
            <span className="pictured-choice">
              <BoatPicture d={design} w={76} h={54} />
              <span>
                <strong>{preset ? presetName(preset) : 'Own design'}</strong>
                {preset && <span className="note">{presetYears(preset)}</span>}
              </span>
            </span>
            <span className="change">Change</span>
          </button>
        </div>
        {choosing && <BoatGallery title="Choose a boat to start from" own={design} fmt={fmt} onPick={onPreset} onClose={() => setChoosing(false)} />}
        <NumberField label="Length" log value={len(brief.loa)} min={len(LIMITS.loa[0])} max={len(LIMITS.loa[1])} {...size} correct={reset('loa', 'length')} onChange={(v) => onBrief({ loa: fmt.fromLength(v) })} />
        <NumberField label="Beam" value={len(brief.beam)} min={len(LIMITS.beam[0])} max={len(LIMITS.beam[1])} {...size} correct={reset('beam', 'beam') ?? useTypical} onChange={(v) => onBrief({ beam: fmt.fromLength(v) })} />
      </section>

      <Group title="Hull" summary={`${design.hull.name}, ${fmt.length(design.app.draft)} draft`} picture={<HullPicture d={design} />} {...group('hull')}>
        <Picker
          label="Hull profile"
          name="hull"
          value={hull}
          correct={reset('hull', 'hull profile')}
          intro={preset ? `Another hull makes this your own design and drops the published figures of the ${presetName(preset)}. You can undo it.` : undefined}
          onChange={onHull}
          options={originalFirst(hulls, preset?.hull).map(({ spec, score, reasons }, i) => {
            const c = design.hull.id === spec.id ? design : candidates[spec.id];
            return {
              value: spec.id,
              card: (
                <span className="pictured-choice">
                  <HullPicture d={c} />
                  <span>
                    <strong>{spec.name}</strong>
                    {!preset ? match(i, score) : i === 0 && <span className="note">Original</span>}
                    <span className="note">{fmt.mass(c.mass.total)}, AVS {c.stability.avs.toFixed(0)}°</span>
                  </span>
                </span>
              ),
              more: <><span>{spec.summary}</span>{!preset && <Reasons items={reasons} />}</>,
            };
          })}
        />
        <TuneField label="Draft" value={tuning.draft} shown={fmt.length(design.app.draft)} correct={reset('draft', 'draft')} onChange={(draft) => onTuning({ draft })} />
        <TuneField label="Ballast" value={tuning.ballast} shown={fmt.mass(design.mass.ballast)} correct={reset('ballast', 'ballast')} onChange={(ballast) => onTuning({ ballast })} />
        <details className="shape">
          <summary>Shape: stern width, squareness{(changed.has('stern') || changed.has('square')) && <span className="dot"><span className="sr-only">, changed</span></span>}</summary>
          <SliderField label="Stern width" value={stern} min={LIMITS.stern[0]} max={LIMITS.stern[1]} step={0.01} shown={fmt.length(stern * form.beam)} note={`${(stern * 100).toFixed(0)} % of beam`} ends={['Narrow', 'Full beam']} picture={<SternPicture form={form} base={shape.stern} />} correct={reset('stern', 'stern width')} onChange={(v) => onSettings({ stern: v })} />
          <SliderField label="Squareness" value={square} min={LIMITS.square[0]} max={LIMITS.square[1]} step={0.01} shown={`${(square * 100).toFixed(0)} %`} ends={['V-shaped', 'Boxy']} picture={<SectionPicture form={form} base={shape.square} changed={changed.has('square')} />} correct={reset('square', 'squareness')} onChange={(v) => onSettings({ square: v })} />
          <p className="hint">Squareness is how much of the dashed box the widest section fills.</p>
        </details>
      </Group>

      <Group title="Rig" summary={`${brief.masts} ${brief.masts === 1 ? 'mast' : 'masts'}, ${rig.spec.name.toLowerCase()}`} picture={<BoatPicture d={design} w={66} h={46} />} {...group('rig')}>
        <Segmented legend="Masts" name="masts" value={brief.masts} options={MAST_COUNTS.map((n) => ({ value: n, label: String(n), picture: <MastsPicture masts={n} /> }))} correct={reset('masts', 'the number of masts')} onChange={onMasts} />
        <Picker
          label="Sail plan"
          name="rig"
          value={project.rig ?? rig.spec.id}
          correct={reset('rig', 'sail plan')}
          onChange={onRig}
          options={originalFirst(rigs, ownMasts ? preset?.rig : undefined).map(({ spec, score, reasons }, i) => ({
            value: spec.id,
            card: (
              <span className="pictured-choice">
                <RigPicture d={design} rig={spec.id} />
                <span><strong>{spec.name}</strong>{!ownMasts ? match(i, score) : i === 0 && <span className="note">Original</span>}</span>
              </span>
            ),
            more: <><span>{spec.summary}</span>{!ownMasts && <Reasons items={reasons} />}</>,
          }))}
        />
        <TuneField label="Mast height" value={tuning.mast} shown={`${fmt.length(rig.airDraft, 1)} above water`} correct={reset('mast', 'mast height')} onChange={(mast) => onTuning({ mast })} />
        <Segmented legend={brief.masts === 1 ? 'Pairs of spreaders' : 'Spreaders, tallest mast'} name="spreaders" value={project.spreaders ?? tallest(rig.masts).spreaders} options={range(LIMITS.spreaders[0], LIMITS.spreaders[1], LIMITS.spreaders[1]).map((n) => ({ value: n, label: String(n), picture: <SpreadersPicture pairs={n} /> }))} correct={reset('spreaders', 'spreaders')} onChange={(n) => onSettings({ spreaders: n })} />
      </Group>

      <Group title="Deck and steering" summary={`${COCKPITS[brief.cockpit].name}, ${HELMS[design.deck.helm].toLowerCase()}`} picture={<DeckPicture d={design} cockpit={brief.cockpit} />} {...group('deck')}>
        <Picker
          label="Cockpit"
          name="cockpit"
          value={brief.cockpit}
          correct={reset('cockpit', 'cockpit')}
          onChange={(cockpit) => onBrief({ cockpit })}
          options={(Object.keys(COCKPITS) as CockpitId[]).map((id) => ({ value: id, card: <span className="pictured-choice"><DeckPicture d={design} cockpit={id} /><span><strong>{COCKPITS[id].name}</strong><span className="note detail">{COCKPITS[id].summary}</span></span></span> }))}
        />
        <Segmented legend="Steering" name="helm" value={helm} options={(Object.keys(HELMS) as HelmId[]).map((value) => ({ value, label: HELMS[value], picture: <HelmPicture helm={value} /> }))} correct={reset('helm', 'steering')} onChange={(helm) => onSettings({ helm })} />
        <Segmented legend="Rudder" name="rudder" value={project.rudder ?? rudderIdOf(design.hull.rudder)} options={(Object.keys(RUDDERS) as RudderId[]).map((value) => ({ value, label: RUDDERS[value], picture: <RudderPicture d={design} rudder={value} /> }))} correct={reset('rudder', 'rudder')} onChange={(v) => onSettings({ rudder: v })} />
      </Group>

      <div className="footer">
        <div role="status">
          {dropped && (
            <p>
              <span>Now your own design. The published figures of the {dropped} no longer apply.</span>
              <button type="button" onClick={onUndo}>Undo</button>
            </p>
          )}
        </div>
        {!dropped && changed.size > 0 && (
          <p>
            <span>{changed.size} {changed.size === 1 ? 'change' : 'changes'} from {preset ? 'the original' : 'the suggestions'}</span>
            <button type="button" onClick={onResetAll}>Reset all</button>
          </p>
        )}
      </div>
    </aside>
  );
}
