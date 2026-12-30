import { useEffect, useRef } from 'react';
import { createDesign, type Design } from '../domain/design';
import { type Preset, PRESETS, presetName, presetYears } from '../domain/presets';
import type { Format } from '../domain/units';
import { BoatPicture } from './Pictures';

interface Props {
  title: string;
  fmt: Format;
  /** The boat being edited, when going on with it as an own design is one of the choices. */
  own?: Design;
  /** Boats that cannot be picked again. */
  taken?: string[];
  onPick: (id: string | null) => void;
  onClose: () => void;
}

const drawn = new Map<string, Design>();
function original(p: Preset): Design {
  let d = drawn.get(p.id);
  if (!d) {
    d = createDesign({ loa: p.loa, beam: p.beam, cockpit: p.cockpit, masts: p.masts }, p.hull, p.rig, undefined, { preset: p });
    drawn.set(p.id, d);
  }
  return d;
}

const groupOf = (p: Preset) => p.group ?? p.maker;
const GROUPS = [...new Set(PRESETS.map(groupOf))];

export function BoatGallery({ title, fmt, own, taken = [], onPick, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLElement>('[aria-current]')?.focus();
  }, []);
  const current = own && (own.preset?.id ?? null);
  const card = (id: string | null, d: Design, name: string, note: string) => (
    <button key={id} type="button" className="boat" aria-current={id === current || undefined} disabled={id !== null && taken.includes(id)} onClick={() => { if (id !== current) onPick(id); dialog.current?.close(); }}>
      <BoatPicture d={d} w={132} h={104} />
      <strong>{name}</strong>
      <span className="note">{note}</span>
    </button>
  );
  return (
    <dialog ref={dialog} className="gallery" aria-labelledby="gallery-title" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div className="gallery-head">
        <h2 id="gallery-title">{title}</h2>
        <button type="button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <div className="gallery-body">
        {own && (
          <section>
            <h3>Your own</h3>
            <div className="boats">{card(null, own, 'Own design', current ? 'Keep this size, drop the published figures' : 'Your boat as it is now')}</div>
          </section>
        )}
        {GROUPS.map((g) => (
          <section key={g}>
            <h3>{g}</h3>
            <div className="boats">
              {PRESETS.filter((p) => groupOf(p) === g).map((p) => card(p.id, original(p), presetName(p), `${fmt.length(p.loa, 1)}, ${presetYears(p)}`))}
            </div>
          </section>
        ))}
      </div>
    </dialog>
  );
}
