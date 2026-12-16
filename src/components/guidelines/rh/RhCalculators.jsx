// The RH guideline's calculators. Each applies one rule printed in the
// protocol (rhModel.js) and names where it is printed, so the result can be
// checked against the book.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Calculator } from 'lucide-react';
import {
    MEOWS_BANDS, MEOWS_SCORE, MEOWS_SCORE_CHOICES, meows, meowsScore, shockIndex, sepsisFluids, bpClass, heparin, apttAdjust,
    lmwhTreatment, lmwhProphylaxis, lmwhTherapeutic, vteRisk, ursodiol,
    ANTENATAL_FACTORS, POSTNATAL_FACTORS, ANTENATAL_HIGH, ANTENATAL_INTERMEDIATE, POSTNATAL_HIGH, POSTNATAL_INTERMEDIATE,
} from './rhModel';

export const CALCS = {
    meows: { title: 'MEOWS alert (Table 2)', where: 'Table 2, page 22' },
    meowsScore: { title: 'MEOWS score (Figure 8)', where: 'Figure 8, page 33' },
    shockIndex: { title: 'Shock index (Table 3)', where: 'Table 3, page 23' },
    sepsisFluids: { title: 'Sepsis: first IV fluid', where: 'Treatment, page 35' },
    bpClass: { title: 'Blood pressure in pregnancy (Table 7)', where: 'Table 7, page 46 and page 50' },
    heparin: { title: 'Unfractionated heparin by weight', where: 'Page 62' },
    aptt: { title: 'Heparin infusion by APTT (Table 11)', where: 'Table 11, page 63' },
    lmwh: { title: 'LMWH doses by weight (Tables 12 and 17)', where: 'Table 12, page 63; Table 17, page 69; Figure 17, page 72' },
    vteRisk: { title: 'VTE risk assessment (Tables 14 and 15)', where: 'Tables 14 and 15, pages 67–68' },
    ursodiol: { title: 'Ursodeoxycholic acid dose', where: 'Page 84' },
};

const COLOURS = { normal: 'bg-emerald-100 text-emerald-900', yellow: 'bg-amber-200 text-amber-950', red: 'bg-red-600 text-white', green: 'bg-emerald-100 text-emerald-900' };

function NumberField({ label, unit, value, onChange, step = 'any', testId }) {
    return (
        <label className="block text-sm">
            <span className="block font-semibold text-slate-700">{label}{unit ? <span className="font-normal text-slate-500"> ({unit})</span> : null}</span>
            <input type="number" inputMode="decimal" step={step} value={value ?? ''} onChange={(e) => onChange(e.target.value)} data-testid={testId}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-rose-500 focus:outline-none" />
        </label>
    );
}

function Result({ children, tone = 'bg-slate-50 border-slate-200' }) {
    return <div className={`mt-3 rounded-xl border p-3 text-sm ${tone}`} data-testid="rh-calc-result">{children}</div>;
}

export function CalcBlock({ name }) {
    const { t } = useTranslation();
    const meta = CALCS[name];
    if (!meta) return null;
    const Body = BODIES[name];
    return (
        <section className="my-4 rounded-2xl border-2 border-rose-200 bg-rose-50/40 p-4 break-inside-avoid" data-testid={`rh-calc-${name}`} data-print-hide="">
            <h4 className="flex items-center gap-2 font-bold text-rose-900"><Calculator size={18} /> {meta.title}</h4>
            <p className="text-xs text-slate-500">{t('rh.calc.from', 'Applies the printed rule')}: {meta.where}</p>
            <div className="mt-3"><Body /></div>
        </section>
    );
}

function MeowsCalc() {
    const [v, setV] = useState({});
    const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
    const r = meows(v);
    return (
        <div>
            <div className="grid gap-3 sm:grid-cols-3">
                {Object.entries(MEOWS_BANDS).map(([k, b]) => <NumberField key={k} label={b.label} unit={b.unit} value={v[k]} onChange={set(k)} testId={`rh-meows-${k}`} />)}
                <label className="block text-sm">
                    <span className="block font-semibold text-slate-700">Neurological response</span>
                    <select value={v.neuro || ''} onChange={(e) => set('neuro')(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base">
                        <option value="">—</option><option>Alert</option><option>Voice</option><option>Unresponsive, pain</option>
                    </select>
                </label>
            </div>
            {r.rows.length > 0 && (
                <Result tone={r.trigger ? 'bg-red-50 border-red-300' : 'bg-emerald-50 border-emerald-200'}>
                    <ul className="space-y-1">
                        {r.rows.map((row) => (
                            <li key={row.key} className="flex flex-wrap items-center gap-2">
                                <span className={`rounded px-2 py-0.5 text-xs font-bold ${COLOURS[row.colour] || 'bg-slate-200'}`}>{row.colour === 'normal' ? 'Normal' : row.colour === 'yellow' ? 'Yellow alert' : row.colour === 'red' ? 'Red Alert' : '?'}</span>
                                <span>{row.label}: {row.value} {row.unit}</span>
                                {row.border && <span className="text-xs text-slate-500">(on the border of two printed bands; the higher alert is shown)</span>}
                                {row.gap && <span className="text-xs text-amber-700">(not in a printed band of Table 2)</span>}
                            </li>
                        ))}
                    </ul>
                    <p className="mt-2 font-bold" data-testid="rh-meows-trigger">
                        {r.trigger ? 'Contact Doctor for Early Intervention: the patient triggers one red or two yellow score.' : `${r.reds} red and ${r.yellows} yellow: no trigger (Contact Doctor if one red or two yellow).`}
                    </p>
                </Result>
            )}
        </div>
    );
}

function MeowsScoreCalc() {
    const [v, setV] = useState({});
    const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
    const r = meowsScore(v);
    return (
        <div>
            <div className="grid gap-3 sm:grid-cols-3">
                {Object.entries(MEOWS_SCORE).map(([k, p]) => <NumberField key={k} label={p.label} value={v[k]} onChange={set(k)} testId={`rh-ms-${k}`} />)}
                {Object.entries(MEOWS_SCORE_CHOICES).map(([k, p]) => (
                    <label key={k} className="block text-sm">
                        <span className="block font-semibold text-slate-700">{p.label}</span>
                        <select value={v[k] || ''} onChange={(e) => set(k)(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base">
                            <option value="">—</option>{Object.keys(p.options).map((o) => <option key={o}>{o}</option>)}
                        </select>
                    </label>
                ))}
            </div>
            {r.rows.length > 0 && (
                <Result>
                    <ul className="space-y-0.5">{r.rows.map((row) => <li key={row.key}>{row.label}: {row.value} → <b>{row.score ?? 'not in the printed chart'}</b></li>)}</ul>
                    <p className="mt-2 text-base font-bold" data-testid="rh-ms-total">MEOWS score: {r.total}</p>
                    <p className="text-xs text-slate-500">The chart sends you to the Green, Amber or Red Pathway on its page 7, which is not printed in this protocol.</p>
                </Result>
            )}
        </div>
    );
}

function ShockCalc() {
    const [hr, setHr] = useState(''); const [sbp, setSbp] = useState('');
    const r = shockIndex(hr, sbp);
    return (
        <div>
            <div className="grid gap-3 sm:grid-cols-2">
                <NumberField label="Heart rate" unit="beats per minute" value={hr} onChange={setHr} testId="rh-si-hr" />
                <NumberField label="Systolic blood pressure" unit="mmHg" value={sbp} onChange={setSbp} testId="rh-si-sbp" />
            </div>
            {r && (
                <Result tone={r.value >= 1 ? 'bg-red-50 border-red-300' : 'bg-slate-50 border-slate-200'}>
                    <p className="text-base font-bold" data-testid="rh-si-value">Shock Index {r.value}: {r.band.label} ({r.band.range})</p>
                    <p>Blood Products: {r.band.blood}{r.band.mortality ? ` · ${r.band.mortality}` : ''}</p>
                    {r.value > 1 && <p className="mt-1">Figure 6 (page 28): Shock Index HR/SBP &gt;1 is an objective trigger of the massive hemorrhage protocol.</p>}
                </Result>
            )}
        </div>
    );
}

function WeightOnly({ children, label = 'Weight', testId = 'rh-weight' }) {
    const [w, setW] = useState('');
    return (
        <div>
            <div className="max-w-xs"><NumberField label={label} unit="kg" value={w} onChange={setW} testId={testId} /></div>
            {children(w)}
        </div>
    );
}

function SepsisCalc() {
    return (
        <WeightOnly>{(w) => { const r = sepsisFluids(w); return r && <Result><p className="text-base font-bold" data-testid="rh-sepsis-ml">At least {r.ml} mL of IV crystalloid</p><p>“at least 30 mL/kg of IV crystalloid fluid should be given within the first 3 hours of resuscitation and start IV antibiotics within one hour.”</p></Result>; }}</WeightOnly>
    );
}

function BpCalc() {
    const [s, setS] = useState(''); const [d, setD] = useState('');
    const r = bpClass(s, d);
    const text = { severe: 'Severe hypertension: Systolic BP ≥160 mm Hg and/or diastolic BP ≥ 110 mmHg', hypertension: 'Hypertension: Systolic BP ≥ 140 mm Hg and/or diastolic BP ≥ 90 mmHg (confirmed by repeated readings over several hours)', below: 'Below the hypertension threshold of Table 7' };
    return (
        <div>
            <div className="grid gap-3 sm:grid-cols-2">
                <NumberField label="Systolic BP" unit="mmHg" value={s} onChange={setS} testId="rh-bp-s" />
                <NumberField label="Diastolic BP" unit="mmHg" value={d} onChange={setD} testId="rh-bp-d" />
            </div>
            {r && (
                <Result tone={r.urgent ? 'bg-red-50 border-red-300' : 'bg-slate-50 border-slate-200'}>
                    <p className="font-bold" data-testid="rh-bp-class">{text[r.level]}</p>
                    {r.urgent && <p className="mt-1">“Blood pressure ≥160 mmHg SBP or 110 mmHg DBP requires urgent treatment.” See Table 9 (page 51).</p>}
                </Result>
            )}
        </div>
    );
}

function HeparinCalc() {
    return (
        <WeightOnly>{(w) => { const r = heparin(w); return r && (
            <Result>
                <p><b>I.V loading dose</b> (80 units/kg) over 20 minutes: <b data-testid="rh-uh-load">{r.loading} units</b> <span className="text-slate-500">(printed: 5000 I.U)</span></p>
                <p><b>Continuous IV. infusion</b> 15 – 25units/kg/hr: {r.infusionLow}–{r.infusionHigh} units/hr (average 18 units/kg/hr = {r.infusionAverage} units/hr)</p>
                <p><b>OR intermittent subcutaneous injections</b>: 15000 units / 12 hourly Or 250 units/kg/12 hourly = {r.sc12h} units / 12 hourly</p>
                <p className="mt-1 text-xs text-slate-500">Measure APTT 4-6 hours after the loading dose, 6 hours after any dose change, then at least daily (target ratio 1.5-2.5).</p>
            </Result>); }}</WeightOnly>
    );
}

function ApttCalc() {
    const [ratio, setRatio] = useState(''); const [w, setW] = useState('');
    const rows = apttAdjust(ratio, w);
    return (
        <div>
            <div className="grid gap-3 sm:grid-cols-2">
                <NumberField label="APTT ratio" value={ratio} onChange={setRatio} testId="rh-aptt" />
                <NumberField label="Weight (for the re-bolus)" unit="kg" value={w} onChange={setW} />
            </div>
            {rows && (
                <Result>
                    {rows.length > 1 && <p className="mb-1 text-xs text-amber-700">This ratio is on the end of two printed ranges; both rows of Table 11 are shown.</p>}
                    {rows.map((row) => (
                        <p key={row.ratio} data-testid="rh-aptt-row"><b>{row.ratio}</b>: dose change {row.change} u/kg/hour{row.action ? ` · ${row.action}${row.bolusUnits ? ` (= ${row.bolusUnits} units)` : ''}` : ''} · next APTT in {row.next} hours</p>
                    ))}
                </Result>
            )}
        </div>
    );
}

function LmwhCalc() {
    return (
        <WeightOnly testId="rh-lmwh-w">{(w) => {
            const tr = lmwhTreatment(w); const pr = lmwhProphylaxis(w); const th = lmwhTherapeutic(w);
            return tr && (
                <Result>
                    <p className="font-bold text-slate-900">Treatment (Table 12)</p>
                    <p data-testid="rh-lmwh-enox">Enoxaparin (Clexane), weight {tr.enox.band} kg: <b>{tr.enox.dose}</b></p>
                    <p>Tinzaparin (Innohep) 175 units/kg once daily: <b>{tr.tinzaparin} units once daily</b></p>
                    <p className="mt-2 font-bold text-slate-900">Antenatal prophylaxis (Table 17)</p>
                    <p data-testid="rh-lmwh-proph">{pr.band}: Enoxaparin <b>{pr.enox}</b> · Tinzaparin <b>{pr.tinz}</b></p>
                    {pr.high && <p>High prophylactic dose for weight 50-90 kg: Enoxaparin {pr.high.enox} · Tinzaparin {pr.high.tinz}</p>}
                    <p>Therapeutic dose (Table 17): 1 mg/kg/12-hrly antenatal = {th.antenatal12h} mg 12-hrly; 1.5 mg/kg/day postnatal = {th.postnatalDay} mg/day</p>
                    <p className="mt-1 text-xs text-slate-500">The “*” in Table 17 has no footnote in the protocol.</p>
                </Result>
            );
        }}</WeightOnly>
    );
}

function Ticks({ title, items, value, onChange, testId }) {
    return (
        <fieldset className="rounded-lg border border-slate-200 bg-white p-2">
            <legend className="px-1 text-xs font-bold text-slate-600">{title}</legend>
            {items.map((it) => (
                <label key={it} className="flex items-start gap-2 py-0.5 text-sm">
                    <input type="checkbox" className="mt-1" checked={value.includes(it)} data-testid={testId}
                        onChange={(e) => onChange(e.target.checked ? [...value, it] : value.filter((x) => x !== it))} />
                    <span>{it}</span>
                </label>
            ))}
        </fieldset>
    );
}

function VteCalc() {
    const [when, setWhen] = useState('antenatal');
    const [high, setHigh] = useState([]); const [inter, setInter] = useState([]); const [factors, setFactors] = useState([]);
    const [admitted, setAdmitted] = useState(false);
    const ante = when === 'antenatal';
    const r = vteRisk({ when, high, intermediate: inter, factors, admitted });
    const switchTo = (w) => { setWhen(w); setHigh([]); setInter([]); setFactors([]); };
    return (
        <div className="space-y-2">
            <div className="flex gap-2">
                {[['antenatal', 'Antenatal (Table 14)'], ['postnatal', 'Postnatal (Table 15)']].map(([k, l]) => (
                    <button key={k} type="button" onClick={() => switchTo(k)} className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${when === k ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white'}`}>{l}</button>
                ))}
            </div>
            <Ticks title="High Risk" items={ante ? ANTENATAL_HIGH : POSTNATAL_HIGH} value={high} onChange={setHigh} />
            <Ticks title="Intermediate Risk" items={ante ? ANTENATAL_INTERMEDIATE : POSTNATAL_INTERMEDIATE} value={inter} onChange={setInter} />
            <Ticks title="Risk factors" items={ante ? ANTENATAL_FACTORS : POSTNATAL_FACTORS} value={factors} onChange={setFactors} testId="rh-vte-factor" />
            {ante && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={admitted} onChange={(e) => setAdmitted(e.target.checked)} /> Admitted to hospital</label>}
            <Result tone={/High/.test(r.risk) ? 'bg-red-50 border-red-300' : /Intermediate/.test(r.risk) ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'}>
                <p className="font-bold" data-testid="rh-vte-risk">{r.risk ? `${r.risk}${r.why ? ` (${r.why})` : ''}` : ''}</p>
                <p>{r.action}</p>
                <p className="text-xs text-slate-500">{r.table}. Women with previous VTE and/or thrombophilia: see Table 16.</p>
            </Result>
        </div>
    );
}

function UrsoCalc() {
    return <WeightOnly>{(w) => { const r = ursodiol(w); return r && <Result><p className="font-bold" data-testid="rh-urso">{r.low}–{r.high} mg/day in 2–3 divided doses</p><p>Ursodeoxycholic acid (Ursodiol): 10–15 mg/kg/day in 2–3 divided doses.</p></Result>; }}</WeightOnly>;
}

const BODIES = {
    meows: MeowsCalc, meowsScore: MeowsScoreCalc, shockIndex: ShockCalc, sepsisFluids: SepsisCalc, bpClass: BpCalc,
    heparin: HeparinCalc, aptt: ApttCalc, lmwh: LmwhCalc, vteRisk: VteCalc, ursodiol: UrsoCalc,
};
