import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';

/** Small text button beside a label; shown only when it has something to do. */
export interface Correction {
  text: string;
  /** Full wording for screen readers and the tooltip. */
  hint: string;
  onClick: () => void;
}

function Correct({ text, hint, onClick }: Correction) {
  return <button type="button" className="link correct" aria-label={hint} title={hint} onClick={onClick}>{text}</button>;
}

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  decimals: number;
  /** Spreads small values over more of the slider. */
  log?: boolean;
  correct?: Correction;
  onChange: (v: number) => void;
}

const TICKS = 1000;

/** Slider and typed entry for one dimension. Typed values commit on blur or Enter. */
export function NumberField({ label, value, min, max, step, unit, decimals, log, correct, onChange }: NumberFieldProps) {
  const id = useId();
  const shown = value.toFixed(decimals);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const limit = (v: number) => Math.min(max, Math.max(min, v));
  const commit = () => {
    // Leaving the field untouched must not round the stored value.
    if (text === shown) return;
    const v = Number(text.replace(',', '.'));
    if (text.trim() && Number.isFinite(v)) {
      const next = limit(v);
      onChange(next);
      setText(next.toFixed(decimals));
    } else setText(shown);
  };
  const ratio = Math.log(max / min);
  const snap = (v: number) => limit(Math.round(v / step) * step);
  // On a logarithmic slider the browser's own steps would be uneven, so keys move the value itself.
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowRight: value + step, ArrowUp: value + step, ArrowLeft: value - step, ArrowDown: value - step, PageUp: value + 20 * step, PageDown: value - 20 * step }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onChange(snap(to));
  };
  const slider = log
    ? { min: 0, max: TICKS, step: 1, value: Math.round((Math.log(value / min) / ratio) * TICKS), onChange: (p: number) => onChange(snap(min * Math.exp((p / TICKS) * ratio))) }
    : { min, max, step, value, onChange };
  return (
    <div className="number-field">
      <span className="field-head">
        <label htmlFor={id}>{label}</label>
        {correct && <Correct {...correct} />}
      </span>
      <span className="entry">
        <input id={id} type="text" inputMode="decimal" value={text} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
        <span>{unit}</span>
      </span>
      <input type="range" aria-label={`${label} slider`} aria-valuetext={`${shown} ${unit}`} {...slider} onKeyDown={log ? onKey : undefined} onChange={(e) => slider.onChange(Number(e.target.value))} />
    </div>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  note?: string;
  /** Words under the two ends of the slider. */
  ends?: [string, string];
  /** Shown between those words. */
  picture?: ReactNode;
  correct?: Correction;
  onChange: (v: number) => void;
}

/** Slider with a computed reading beside its label. */
export function SliderField({ label, value, min, max, step, shown, note, ends, picture, correct, onChange }: SliderProps) {
  const id = useId();
  return (
    <div className="tune-field">
      <span className="field-head">
        <label htmlFor={id}>{label}</label>
        {correct && <Correct {...correct} />}
      </span>
      <output htmlFor={id}>
        {shown}{note && <small> {note}</small>}
      </output>
      <input id={id} type="range" aria-valuetext={[shown, note].filter(Boolean).join(', ')} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      {ends && <span className="ends" aria-hidden="true"><span>{ends[0]}</span>{picture}<span>{ends[1]}</span></span>}
    </div>
  );
}

/** Slider for a factor around 1. The percentage appears once it leaves the neutral position. */
export function TuneField({ value, ...rest }: Pick<SliderProps, 'label' | 'value' | 'shown' | 'correct' | 'onChange'>) {
  const pct = Math.round((value - 1) * 100);
  return <SliderField {...rest} value={value} min={0.8} max={1.2} step={0.01} note={pct === 0 ? undefined : `${pct > 0 ? '+' : '−'}${Math.abs(pct)} %`} />;
}

interface SegmentedProps<T extends string | number> {
  legend: string;
  name: string;
  value: T;
  options: { value: T; label: string; picture?: ReactNode }[];
  correct?: Correction;
  onChange: (v: T) => void;
  hideLegend?: boolean;
}

export function Segmented<T extends string | number>({ legend, name, value, options, correct, onChange, hideLegend }: SegmentedProps<T>) {
  const id = useId();
  return (
    <div className="segmented" role="radiogroup" aria-labelledby={id}>
      <span className={hideLegend ? 'sr-only' : 'field-head'}>
        <span id={id}>{legend}</span>
        {correct && <Correct {...correct} />}
      </span>
      <div className="options">
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span className={o.picture ? 'pictured' : undefined}>{o.picture}{o.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

interface PickerProps<T extends string> {
  label: string;
  name: string;
  value: T;
  options: { value: T; card: ReactNode; /** Shown under the card while it is the chosen one in the open list. */ more?: ReactNode }[];
  /** Said above the open list, before anything is chosen. */
  intro?: string;
  correct?: Correction;
  onChange: (v: T) => void;
}

/** A list of cards that folds down to the chosen one. It stays open while the user compares. */
export function Picker<T extends string>({ label, name, value, options, intro, correct, onChange }: PickerProps<T>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const toggled = useRef(false);
  const toggle = (to: boolean) => {
    toggled.current = true;
    setOpen(to);
  };
  // Focus follows from the card to the chosen radio and back, so keyboard users keep their place.
  useEffect(() => {
    if (!toggled.current) return;
    toggled.current = false;
    box.current?.querySelector<HTMLElement>(open ? 'input:checked' : '.chosen')?.focus();
  }, [open]);

  return (
    <div className="picker" ref={box} onKeyDown={(e) => { if (open && e.key === 'Escape') toggle(false); }}>
      <span className="field-head">
        <span id={id}>{label}</span>
        {correct && <Correct {...correct} />}
        {open && <button type="button" className="link done" aria-label={`Close the ${label.toLowerCase()} list`} onClick={() => toggle(false)}>Done</button>}
      </span>
      {open ? (
        <>
          {intro && <p className="hint">{intro}</p>}
          <div className="choices" role="radiogroup" aria-labelledby={id}>
            {options.map((o) => (
              <label key={o.value}>
                <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
                <span className="choice">
                  {o.card}
                  {o.value === value && o.more && <span className="more">{o.more}</span>}
                </span>
              </label>
            ))}
          </div>
        </>
      ) : (
        <button type="button" className="choice chosen" aria-expanded={false} aria-describedby={id} onClick={() => toggle(true)}>
          {options.find((o) => o.value === value)?.card}
          <span className="change">Change</span>
        </button>
      )}
    </div>
  );
}

interface GroupProps {
  title: string;
  /** Current values, readable while the group is closed. */
  summary: string;
  /** The same at a glance; hidden while the group is open and shows it larger. */
  picture: ReactNode;
  changed: boolean;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export function Group({ title, summary, picture, changed, open, onToggle, children }: GroupProps) {
  const id = useId();
  const head = useRef<HTMLHeadingElement>(null);
  const was = useRef(open);
  // Closing a longer group above can carry this heading off the screen.
  useEffect(() => {
    if (open && !was.current) head.current?.scrollIntoView({ block: 'nearest' });
    was.current = open;
  }, [open]);
  return (
    <section className="group">
      <h2 ref={head}>
        <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle}>
          <svg className="chevron" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M4 2l4 4-4 4" /></svg>
          <span className="group-title">{title}{changed && <span className="dot"><span className="sr-only">, changed</span></span>}</span>
          <span className="group-summary">{summary}</span>
          {!open && picture}
        </button>
      </h2>
      {open && <div id={id} className="group-body">{children}</div>}
    </section>
  );
}
