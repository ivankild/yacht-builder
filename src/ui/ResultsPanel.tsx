import { type ReactNode, useMemo, useState } from 'react';
import { type Estimate, presetName, presetYears } from '../domain/presets';
import { HELMS } from '../domain/catalog';
import { runChecks } from '../domain/checks';
import { type Design, publishedArea } from '../domain/design';
import { fullness } from '../domain/hull';
import { longestPanel } from '../domain/rig';
import type { RudderKind } from '../domain/types';
import type { Format } from '../domain/units';
import { Segmented } from './Controls';
import { GzChart } from './GzChart';

type Tab = 'checks' | 'data' | 'stability' | 'sails';
export const RUDDER_NAMES: Record<RudderKind, string> = { keelHung: 'rudder on the keel', skeg: 'rudder on a skeg', spade: 'spade rudder', twin: 'double rudder', outboard: 'outboard rudder' };
const LEVEL = { ok: ['✓', 'Passed'], info: ['i', 'Note'], warn: ['!', 'Warning'], fail: ['✕', 'Problem'] } as const;

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <table className="rows">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

export function ResultsPanel({ d, fmt }: { d: Design; fmt: Format }) {
  const [tab, setTab] = useState<Tab>('checks');
  const checks = useMemo(() => runChecks(d, fmt), [d, fmt]);
  const issues = checks.filter((c) => c.level === 'fail' || c.level === 'warn').length;
  const { hydro: h, ratios: r, rig, mass, app, form, stability: s } = d;
  const n = fmt.num;
  const IJ = rig.I * rig.J;
  const est = (key: Estimate) => (d.preset?.estimated?.includes(key) ? ' est.' : '');

  return (
    <aside className="panel results" aria-label="Results">
      <Segmented
        legend="Results"
        hideLegend
        name="results"
        value={tab}
        options={[
          { value: 'checks', label: issues ? `Checks (${issues})` : 'Checks' },
          { value: 'data', label: 'Data' },
          { value: 'stability', label: 'Stability' },
          { value: 'sails', label: 'Sails' },
        ]}
        onChange={setTab}
      />

      {tab === 'checks' && (
        <section>
          <h2>{issues ? `${issues} ${issues === 1 ? 'thing needs' : 'things need'} attention` : 'No conflicts in this design'}</h2>
          <ul className="checks">
            {checks.map((c) => (
              <li key={c.id} className={c.level}>
                <span className="mark" role="img" aria-label={LEVEL[c.level][1]}>{LEVEL[c.level][0]}</span>
                <div><strong>{c.title}</strong><p>{c.detail}</p></div>
              </li>
            ))}
          </ul>
          <p className="fine">Concept-stage estimates. Scantlings, weights and certified stability need a naval architect.</p>
        </section>
      )}

      {tab === 'data' && (
        <section>
          {d.preset && (
            <>
              <h2>Against the {presetName(d.preset)}</h2>
              <p className="built">Built {presetYears(d.preset)}</p>
              <table className="compare">
                <thead><tr><th>Figure</th><th>Original</th><th>Yours</th></tr></thead>
                <tbody>
                  {([
                    ['Length', fmt.length(d.preset.loa), fmt.length(form.loa)],
                    ['Waterline', fmt.length(d.preset.lwl) + est('lwl'), fmt.length(h.lwl)],
                    ['Beam', fmt.length(d.preset.beam), fmt.length(form.beam)],
                    ['Draft', fmt.length(d.preset.draft), fmt.length(app.draft)],
                    ['Displacement', fmt.mass(d.preset.displacement), fmt.mass(mass.total)],
                    ['Ballast', fmt.mass(d.preset.ballast) + est('ballast'), fmt.mass(mass.ballast)],
                    ['Sail triangles', fmt.area(publishedArea(d.preset)) + est('sails'), fmt.area(rig.area)],
                    ['Stern width', fmt.length(d.preset.stern * d.preset.beam) + est('stern'), fmt.length(form.transomWidth * form.beam)],
                    ['Squareness', `${n(d.preset.square * 100, 0)} %${est('square')}`, `${n(fullness(form.mid) * 100, 0)} %`],
                    ['Spreaders', d.preset.spreaders.join(' + ') + est('spreaders'), rig.masts.map((m) => m.spreaders).join(' + ')],
                    ['Steering', HELMS[d.preset.helm] + est('steering'), HELMS[d.deck.helm]],
                  ] as const).map(([k, a, b]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td></tr>)}
                </tbody>
              </table>
              <p className="fine">
                {d.preset.estimated?.length ? 'Figures marked est. are this app\'s estimates, not published. ' : ''}Sail triangles leave out roach and overlap, so brochure areas are larger. The hull shape is this app's nearest family, not the builder's lines, so stability figures are indicative.{d.preset.note ? ` ${d.preset.note}` : ''}{' '}
                Sources: {d.preset.sources.map((s, i) => <span key={s}>{i > 0 && ', '}<a href={s} target="_blank" rel="noreferrer">{new URL(s).hostname.replace('www.', '')}</a></span>)}
              </p>
            </>
          )}
          <h2>Dimensions</h2>
          <Rows rows={[
            ['Length overall', fmt.length(form.loa)],
            ['Waterline length', fmt.length(h.lwl)],
            ['Beam', fmt.length(form.beam)],
            ['Stern width', `${fmt.length(form.beam * form.transomWidth)} (${n(form.transomWidth * 100, 0)} % of beam)`],
            ['Midship section, share of box', `${n(fullness(form.mid) * 100, 0)} %`],
            ['Waterline beam', fmt.length(h.bwl)],
            ['Draft', fmt.length(app.draft)],
            ...(app.draftBoardDown ? [['Draft, board down', fmt.length(app.draftBoardDown)] as [string, ReactNode]] : []),
            ['Steering', `${HELMS[d.deck.helm]}, ${RUDDER_NAMES[d.hull.rudder]}`],
            ['Rudder area', fmt.area(app.rudderArea, 2)],
            ['Canoe body draft', fmt.length(form.tc)],
            ['Freeboard amidships', fmt.length(form.freeboard)],
            ['Interior height, sole to deck', fmt.length(r.headroom)],
          ]} />
          <h2>Weight</h2>
          <Rows rows={[
            ['Displacement', fmt.mass(mass.total)],
            ['Ballast', `${fmt.mass(mass.ballast)} (${n(r.ballast * 100, 0)} %)`],
            ['Rig and sails', fmt.mass(mass.rig)],
            ['Centre of gravity', `${fmt.length(Math.abs(mass.vcg))} ${mass.vcg >= 0 ? 'above' : 'below'} DWL`],
            ['Load to sink 1 cm', fmt.units === 'metric' ? `${n(r.immersion, 0)} kg` : `${n(r.immersion * 2.20462, 0)} lb`],
          ]} />
          <h2>Hull form</h2>
          <Rows rows={[
            ['Prismatic coefficient', n(h.cp, 3)],
            ['Block coefficient', n(h.cb, 3)],
            ['Midship coefficient', n(h.cm, 3)],
            ['Waterplane coefficient', n(h.cwp, 3)],
            ['Buoyancy centre from bow', `${n(((h.lcb - h.xFwd) / h.lwl) * 100, 1)} % LWL`],
            ['Waterplane area', fmt.area(h.waterplane)],
            ['Wetted surface', fmt.area(r.wetted)],
          ]} />
          <h2>Performance</h2>
          <Rows rows={[
            ['Hull speed', `${n(r.hullSpeed, 1)} kn`],
            ['Sail area / displacement', n(r.sad, 1)],
            ['Displacement / length', n(r.dlr, 0)],
            ['Sail area / wetted surface', n(r.saWs, 2)],
            ['Comfort ratio (Brewer)', n(r.comfort, 0)],
            ['Capsize screening', n(r.capsize, 2)],
          ]} />
        </section>
      )}

      {tab === 'stability' && (
        <section>
          <h2>Stability</h2>
          <GzChart d={d} fmt={fmt} />
          <Rows rows={[
            ['Metacentric height GM', fmt.length(s.gm)],
            ['Vanishing angle AVS', `${n(s.avs, 0)}°`],
            ['Righting moment at 30°', fmt.moment(s.rm30)],
            ['Dellenbaugh angle', `${n(r.dellenbaugh, 1)}°`],
          ]} />
          <p className="fine">Computed from the drawn hull with deck, coachroof and flooded cockpit. Hatches closed, trim fixed, weights estimated. A raised pilothouse is not counted as buoyancy.</p>
        </section>
      )}

      {tab === 'sails' && (
        <section>
          <h2>Working sails</h2>
          <Rows rows={[
            ...rig.sails.map((q): [string, ReactNode] => [q.reference ? q.name : `${q.name} (not in total)`, fmt.area(q.area)]),
            ['Total', <strong key="t">{fmt.area(rig.area)}</strong>],
          ]} />
          <h2>Rig dimensions</h2>
          <Rows rows={[
            ['Mast height above water', fmt.length(rig.airDraft)],
            ...rig.masts.map((m): [string, ReactNode] => [`${m.name === 'Mast' ? 'Mast' : `${m.name} mast`} above deck`, fmt.length(m.zTop - m.zDeck)]),
            ...rig.masts.map((m): [string, ReactNode] => [m.name === 'Mast' ? 'Pairs of spreaders' : `${m.name} pairs of spreaders`, m.spreaders]),
            ['Longest mast panel', fmt.length(longestPanel(rig))],
            ['Main hoist P', fmt.length(rig.P)],
            ...(rig.E > 0 ? [['Main foot E', fmt.length(rig.E)] as [string, ReactNode]] : []),
            ['Foretriangle height I', fmt.length(rig.I)],
            ['Foretriangle base J', fmt.length(rig.J)],
            ['CE above water', fmt.length(rig.ce.z)],
            ['Lead of CE over CLR', `${n(d.lead * 100, 1)} % LWL`],
          ]} />
          <h2>Extra sails</h2>
          <Rows rows={[
            ['Genoa, 135 %', fmt.area(IJ * 0.5 * 1.35)],
            ['Asymmetric spinnaker', fmt.area(IJ * 1.8, 0)],
            ['Storm jib', fmt.area(0.033 * rig.I ** 2)],
            ['Trysail', fmt.area(0.1155 * rig.P * rig.E)],
          ]} />
          <h2>When to reef</h2>
          <table className="reefs">
            <thead><tr><th>Step</th><th>Area</th><th>Up to</th></tr></thead>
            <tbody>
              {d.reefs.map((q) => (
                <tr key={q.name}>
                  <th scope="row">{q.name}<span className="note">{q.sails}</span></th>
                  <td>{fmt.area(q.area, 0)}</td>
                  <td>{n(q.awsLimit, 0)} kn</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="fine">Apparent wind, close-hauled, that heels the boat to {d.hull.sailingHeel}°. Flat water; gusts and waves lower it.</p>
        </section>
      )}
    </aside>
  );
}
