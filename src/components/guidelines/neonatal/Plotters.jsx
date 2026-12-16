// Small & Sick Newborn › Growth & bilirubin charts: the printed charts with
// the baby's values plotted on them. Type a value and it is marked on the
// chart; move over (or tap) the chart to read its scale at that place. The
// points stay on this device, one list per chart, until cleared.
import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, BookOpen, LineChart, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { PLOTS, PLOT_IDS, BILI_LINES, GROWTH_RANGE, biliFlags, biliPlace, convertBili, fromPx, gaOf, gaText, gainBetween, keepPoints, pmaOf, readPoints, toPx } from './plotCharts';
import { BILI_FACTOR, fmt, num } from './calculators';
import { SSN_DIVISION } from './neonatalModel';

const asset = (path) => `${import.meta.env.BASE_URL || '/'}${path}`;
const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200';
const MEASURES = [
    { k: 'wt', label: 'Weight', unit: 'kg', axis: 'kg', color: '#dc2626' },
    { k: 'len', label: 'Length', unit: 'cm', axis: 'cm', color: '#2563eb' },
    { k: 'hc', label: 'Head circumference', unit: 'cm', axis: 'cm', color: '#7c3aed' },
];
const TONE = { red: 'border-red-300 bg-red-50 text-red-900', amber: 'border-amber-300 bg-amber-50 text-amber-900', green: 'border-green-300 bg-green-50 text-green-900', blue: 'border-sky-300 bg-sky-50 text-sky-900' };

const digits = (v) => String(v ?? '').replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0)).replace(/\u066B/g, '.');
const when = (at) => { try { return new Date(at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

function Box({ label, unit, value, onChange, testId, error = '' }) {
    return (
        <label className="block text-sm">
            <span className="mb-1 block font-semibold text-slate-700">{label}{unit ? <span className="font-normal text-slate-500"> ({unit})</span> : null}</span>
            <input type="text" inputMode="decimal" value={value} onChange={(e) => onChange(digits(e.target.value))} className={`${input} ${error ? 'border-red-500 ring-2 ring-red-200' : ''}`} data-testid={testId} aria-invalid={error ? 'true' : undefined} />
            {error && <span className="mt-1 block text-xs font-semibold text-red-700" role="alert">{error}</span>}
        </label>
    );
}

// The printed picture with an SVG on it in the picture's own pixels.
function Canvas({ plot, children, onRead }) {
    const ref = useRef(null);
    const [cursor, setCursor] = useState(null);
    const move = (e) => {
        const box = ref.current?.getBoundingClientRect();
        if (!box) return;
        const pt = e.touches?.[0] || e;
        const px = ((pt.clientX - box.left) / box.width) * plot.w;
        const py = ((pt.clientY - box.top) / box.height) * plot.h;
        const { left, right, top, bottom } = plot.plot;
        if (px < left || px > right || py < top || py > bottom) { setCursor(null); return; }
        setCursor({ px, py });
    };
    return (
        <div className="relative mx-auto w-full max-w-3xl select-none" ref={ref} onMouseMove={move} onMouseLeave={() => setCursor(null)} onClick={move} onTouchStart={move} onTouchMove={move} data-testid="ng-plot-canvas">
            <img src={asset(plot.image)} alt={plot.title} className="block w-full bg-white" draggable={false} />
            <svg viewBox={`0 0 ${plot.w} ${plot.h}`} className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden="true">
                {children}
                {cursor && (
                    <g pointerEvents="none">
                        <line x1={cursor.px} x2={cursor.px} y1={plot.plot.top} y2={plot.plot.bottom} stroke="#0ea5e9" strokeWidth={plot.w / 500} strokeDasharray="6 6" />
                        <line x1={plot.plot.left} x2={plot.plot.right} y1={cursor.py} y2={cursor.py} stroke="#0ea5e9" strokeWidth={plot.w / 500} strokeDasharray="6 6" />
                    </g>
                )}
            </svg>
            {cursor && (
                <div className="pointer-events-none absolute start-2 top-2 rounded-md bg-slate-900/85 px-2 py-1 text-xs font-semibold text-white" data-testid="ng-plot-read">{onRead(cursor)}</div>
            )}
        </div>
    );
}

const Dot = ({ x, y, color, r, label }) => (
    <g>
        <circle cx={x} cy={y} r={r} fill={color} stroke="#fff" strokeWidth={r / 3} />
        {label ? <text x={x + r * 1.4} y={y - r * 1.2} fontSize={r * 2.6} fontWeight="700" fill={color} stroke="#fff" strokeWidth={r / 2.5} paintOrder="stroke">{label}</text> : null}
    </g>
);

function Fenton({ plot, points, setPoints }) {
    const { t } = useTranslation();
    const [v, setV] = useState({ gaw: '', gad: '', age: '', wt: '', len: '', hc: '' });
    const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
    const ga = pmaOf(gaOf(num(v.gaw), num(v.gad) || 0), num(v.age));
    const value = (m) => { const n = num(v[m.k]); return m.k === 'wt' && n > 20 ? n / 1000 : n; };
    const err = (m) => {
        const n = value(m);
        if (String(v[m.k]).trim() === '') return '';
        const [lo, hi] = GROWTH_RANGE[m.k];
        if (!Number.isFinite(n)) return 'Type a number.';
        return n < lo || n > hi ? `Not possible: ${m.label.toLowerCase()} ${m.k === 'wt' ? `${lo * 1000} g to ${hi} kg` : `${lo} to ${hi} cm`}.` : '';
    };
    const gaErr = String(v.gaw).trim() && !(ga >= 22 && ga <= 50) ? 'The chart runs from 22 to 50 weeks.' : '';
    const ready = Number.isFinite(ga) && ga >= 22 && ga <= 50 && MEASURES.some((m) => Number.isFinite(value(m))) && !MEASURES.some((m) => err(m));
    const [ask, setAsk] = useState(false);
    const add = (sure = false) => {
        if (!ready) return;
        if (points.length && !sure) { setAsk(true); return; }
        setAsk(false);
        const p = { ga, at: Date.now() };
        MEASURES.forEach((m) => { const n = value(m); if (Number.isFinite(n)) p[m.k] = n; });
        setPoints([...points, p].sort((a, b) => a.ga - b.ga));
        setV((o) => ({ ...o, wt: '', len: '', hc: '' }));
    };
    const r = plot.w / 110;
    const read = ({ px, py }) => {
        const w = fromPx(plot, 'x', px);
        const cm = fromPx(plot, 'cm', py);
        const kg = fromPx(plot, 'kg', py);
        return `${gaText(w)} weeks · ${cm >= 15 ? `${fmt(cm, 1)} cm · ` : ''}${kg >= 0 && kg <= 6.5 ? `${fmt(kg, 2)} kg` : ''}`;
    };
    return (
        <div className="space-y-3">
            <p className="text-xs text-slate-500" data-testid="ng-plot-edition">{plot.edition}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                <Box label={t('guidelines.neonatal.plot_ga_birth', 'Gestational age at birth')} unit="weeks" value={v.gaw} onChange={set('gaw')} testId="ng-plot-gaw" error={gaErr} />
                <Box label="+" unit="days" value={v.gad} onChange={set('gad')} />
                <Box label={t('guidelines.neonatal.plot_age_days', 'Age since birth')} unit="days" value={v.age} onChange={set('age')} testId="ng-plot-age" />
                {MEASURES.map((m) => <Box key={m.k} label={m.label} unit={m.k === 'wt' ? 'kg or g' : m.unit} value={v[m.k]} onChange={set(m.k)} testId={`ng-plot-${m.k}`} error={err(m)} />)}
            </div>
            {Number.isFinite(ga) && (
                <p className="text-sm font-semibold text-slate-700" data-testid="ng-plot-pma">
                    {t('guidelines.neonatal.plot_pma', 'Plotted at postmenstrual age')} {gaText(ga)} {t('guidelines.neonatal.plot_weeks', 'weeks')}
                    {Number.isFinite(num(v.age)) && num(v.age) > 0 ? ` (${num(v.gaw)}+${num(v.gad) || 0} at birth + ${num(v.age)} days)` : ''}
                    {Number.isFinite(value(MEASURES[0])) && !err(MEASURES[0]) ? ` · weight ${fmt(value(MEASURES[0]) * 1000, 0)} g (${fmt(value(MEASURES[0]), 3)} kg)` : ''}
                </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => add()} disabled={!ready} className="inline-flex items-center gap-1.5 rounded-lg bg-[#13294b] px-4 py-2 text-sm font-bold text-white hover:bg-[#1f497d] disabled:opacity-40" data-testid="ng-plot-add"><Plus size={16} />{t('guidelines.neonatal.plot_add', 'Plot')}</button>
            {ask && <SameBaby onYes={() => add(true)} onNo={() => setAsk(false)} />}
                <span className="text-xs text-slate-500">{t('guidelines.neonatal.plot_ga_note2', 'The chart runs from 22 to 50 weeks. After birth, plot at the postmenstrual age (gestational age at birth + age since birth; “corrected gestational age” in the book).')}</span>
            </div>
            <div className="flex flex-wrap gap-3 text-xs font-semibold">{MEASURES.map((m) => <span key={m.k} className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.label}</span>)}</div>
            <Canvas plot={plot} onRead={read}>
                {MEASURES.map((m) => {
                    const pts = points.filter((p) => Number.isFinite(p[m.k])).map((p) => [toPx(plot, 'x', p.ga), toPx(plot, m.axis, p[m.k])]);
                    return (
                        <g key={m.k} data-measure={m.k}>
                            {pts.length > 1 && <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={m.color} strokeWidth={r / 2.2} />}
                            {pts.map(([x, y]) => <Dot key={`${x}-${y}`} x={x} y={y} r={r} color={m.color} />)}
                        </g>
                    );
                })}
            </Canvas>
            <PointList points={points} setPoints={setPoints} cols={(p, i) => {
                const before = [...points.slice(0, i)].reverse().find((x) => Number.isFinite(x.wt));
                const gain = gainBetween(before, p);
                return [`${gaText(p.ga)} wk`, ...MEASURES.map((m) => (Number.isFinite(p[m.k]) ? `${m.label}: ${m.k === 'wt' ? `${fmt(p.wt * 1000, 0)} g` : `${fmt(p[m.k], 1)} ${m.unit}`}` : null)),
                    Number.isFinite(gain) ? `gain ${fmt(gain, 1)} g/kg/day${gain < 15 ? ' (book: ≥15 g/kg/day once full feeds reached, 4.4)' : ''}` : null, when(p.at)];
            }} />
        </div>
    );
}

function Bilirubin({ plot, points, setPoints }) {
    const { t } = useTranslation();
    const [v, setV] = useState({ h: '', mg: '', unit: 'mg' });
    const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
    // Changing the unit converts the number typed: a value is never read in the other unit.
    const setUnit = (u) => setV((o) => ({ ...o, unit: u, mg: convertBili(o.mg, o.unit, u) }));
    const h = num(v.h);
    const raw = num(v.mg);
    const mg = v.unit === 'umol' ? raw / BILI_FACTOR : raw;
    const hErr = String(v.h).trim() && !(h >= 0 && h <= 96) ? 'The nomogram runs from 0 to 96 hours.' : '';
    const mgErr = String(v.mg).trim() && !(mg >= 0 && mg <= 50) ? `Not possible: bilirubin 0 to ${v.unit === 'umol' ? '855 µmol/L' : '50 mg/dL'}.` : '';
    const place = biliPlace(h, mg);
    const ready = Number.isFinite(h) && h >= 0 && h <= 96 && Number.isFinite(mg) && mg >= 0 && mg <= 50;
    const prev = [...points].filter((p) => p.h < h).pop() || null;
    const { flags, rate } = ready ? biliFlags(h, mg, prev) : { flags: [], rate: NaN };
    const [ask, setAsk] = useState(false);
    const add = (sure = false) => {
        if (!ready) return;
        if (points.length && !sure) { setAsk(true); return; }
        setAsk(false);
        setPoints([...points, { h, mg, at: Date.now() }].sort((a, b) => a.h - b.h));
    };
    const r = plot.w / 90;
    const read = ({ px, py }) => {
        const hh = fromPx(plot, 'x', px);
        const y = fromPx(plot, 'y', py);
        return `${fmt(hh, 0)} hours · ${fmt(y, 1)} mg/dL (${fmt(y * BILI_FACTOR, 0)} µmol/L)`;
    };
    const pts = points.map((p) => [toPx(plot, 'x', p.h), toPx(plot, 'y', Math.min(p.mg, 20))]);
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Box label={t('guidelines.neonatal.plot_hours', 'Postnatal age')} unit="hours" value={v.h} onChange={set('h')} testId="ng-plot-hours" error={hErr} />
                <Box label={t('guidelines.neonatal.plot_tsb', 'Total serum bilirubin')} unit={v.unit === 'umol' ? 'µmol/L' : 'mg/dL'} value={v.mg} onChange={set('mg')} testId="ng-plot-tsb" error={mgErr} />
                <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-700">{t('guidelines.neonatal.plot_unit', 'Unit')}</span>
                    <select value={v.unit} onChange={(e) => setUnit(e.target.value)} className={input} data-testid="ng-plot-unit"><option value="mg">mg/dL</option><option value="umol">µmol/L</option></select>
                </label>
            </div>
            {flags.map((f) => (
                <div key={f.title} className="rounded-lg border-2 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert" data-testid="ng-bili-flag">
                    <p className="flex items-center gap-1.5 font-bold"><AlertTriangle size={16} className="shrink-0" />{f.title}</p>
                    <ul className="mt-1 list-disc space-y-0.5 ps-5 text-xs">{f.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                </div>
            ))}
            {ready && place && (
                <div className={`rounded-lg border px-3 py-2 text-sm ${TONE[place.tone]}`} data-testid="ng-bili-place">
                    <p className="font-semibold">{fmt(mg, 1)} mg/dL ({fmt(mg * BILI_FACTOR, 0)} µmol/L) at {fmt(h, 0)} hours: {place.text}</p>
                    {Number.isFinite(rate) && <p className="text-xs">Since point at {fmt(prev.h, 0)} h: {rate >= 0 ? 'rise' : 'fall'} of {fmt(Math.abs(rate), 2)} mg/dL/hour ({fmt(Math.abs(rate) * BILI_FACTOR, 1)} µmol/L/hour)</p>}
                    <p className="mt-1 text-xs font-semibold">{t('guidelines.neonatal.plot_bili_not_treat', 'The percentile line is a risk zone, not a treatment threshold. Decide treatment by the phototherapy and exchange thresholds (section 5.5).')}</p>
                </div>
            )}
            <button type="button" onClick={() => add()} disabled={!ready} className="inline-flex items-center gap-1.5 rounded-lg bg-[#13294b] px-4 py-2 text-sm font-bold text-white hover:bg-[#1f497d] disabled:opacity-40" data-testid="ng-plot-add"><Plus size={16} />{t('guidelines.neonatal.plot_add', 'Plot')}</button>
            {ask && <SameBaby onYes={() => add(true)} onNo={() => setAsk(false)} />}
            <Canvas plot={plot} onRead={read}>
                {pts.length > 1 && <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#111827" strokeWidth={r / 2.5} />}
                {pts.map(([x, y], i) => <Dot key={`${x}-${y}`} x={x} y={y} r={r} color="#111827" label={String(i + 1)} />)}
            </Canvas>
            <PointList points={points} setPoints={setPoints} cols={(p, i) => {
                const f = biliFlags(p.h, p.mg, points[i - 1]);
                return [`${fmt(p.h, 0)} h`, `${fmt(p.mg, 1)} mg/dL (${fmt(p.mg * BILI_FACTOR, 0)} µmol/L)`, biliPlace(p.h, p.mg)?.text,
                    Number.isFinite(f.rate) ? `${fmt(f.rate, 2)} mg/dL/hour since point ${i}` : null, f.flags.length ? `⚠ ${f.flags.map((x) => x.title).join('; ')}` : null, when(p.at)];
            }} numbered />
            <p className="text-xs text-slate-500">{t('guidelines.neonatal.plot_bili_note', 'The lines are those of the printed nomogram (an example, Bhutani-style). Decide treatment by the phototherapy and exchange thresholds of section 5.5.')}</p>
            <ul className="flex flex-wrap gap-3 text-xs font-semibold">{BILI_LINES.map((l) => <li key={l.key} className="inline-flex items-center gap-1"><span className="inline-block h-1 w-4 rounded" style={{ background: l.color }} />{l.label}</li>)}</ul>
        </div>
    );
}

function SameBaby({ onYes, onNo }) {
    const { t } = useTranslation();
    return (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alertdialog" data-testid="ng-plot-same">
            <span className="min-w-0 flex-1 font-semibold">{t('guidelines.neonatal.plot_same_baby', 'Add this to the same baby’s chart? For another baby, press “New patient” first.')}</span>
            <button type="button" onClick={onYes} className="rounded-md bg-[#13294b] px-3 py-1 font-bold text-white" data-testid="ng-plot-same-yes">{t('guidelines.neonatal.plot_same_yes', 'Yes, same baby')}</button>
            <button type="button" onClick={onNo} className="rounded-md border border-amber-400 px-3 py-1 font-semibold">{t('guidelines.neonatal.cancel', 'Cancel')}</button>
        </div>
    );
}

function PointList({ points, setPoints, cols, numbered = false }) {
    const { t } = useTranslation();
    if (!points.length) return <p className="text-sm text-slate-500">{t('guidelines.neonatal.plot_none2', 'No values plotted yet. Values are kept only on this device (not sent anywhere) until you clear them.')}</p>;
    return (
        <div className="space-y-2">
            <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm" data-testid="ng-plot-points">
                {points.map((p, i) => (
                    <li key={p.at} className="flex items-center gap-2 px-3 py-1.5">
                        {numbered && <span className="font-bold text-slate-500">{i + 1}.</span>}
                        <span className="min-w-0 flex-1">{cols(p, i).filter(Boolean).join(' · ')}</span>
                        <button type="button" onClick={() => setPoints(points.filter((x) => x !== p))} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600" aria-label={t('guidelines.neonatal.plot_remove', 'Remove')}><X size={15} /></button>
                    </li>
                ))}
            </ol>
            <button type="button" onClick={() => setPoints([])} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50" data-testid="ng-plot-clear"><Trash2 size={14} />{t('guidelines.neonatal.plot_clear', 'Clear this chart')}</button>
        </div>
    );
}

export default function Plotters({ place, go }) {
    const { t } = useTranslation();
    const pick = PLOT_IDS.includes(place.part) ? place.part : PLOT_IDS[0];
    const plot = PLOTS[pick];
    const [all, setAll] = useState(readPoints);
    const points = useMemo(() => (Array.isArray(all[pick]) ? all[pick] : []), [all, pick]);
    const setPoints = (list) => setAll((a) => { const next = { ...a, [pick]: list }; keepPoints(next); return next; });
    const hasAny = Object.values(all).some((x) => Array.isArray(x) && x.length);
    const [askNew, setAskNew] = useState(false);
    const newPatient = (sure = false) => {
        if (hasAny && !sure) { setAskNew(true); return; }
        setAskNew(false); keepPoints({}); setAll({});
    };
    const NAMES = { 'fenton-boys': t('guidelines.neonatal.plot_boys', 'Growth — boys'), 'fenton-girls': t('guidelines.neonatal.plot_girls', 'Growth — girls'), bilirubin: t('guidelines.neonatal.plot_bili', 'Bilirubin') };
    return (
        <div className="space-y-3" data-testid="ng-plotters" dir="ltr">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <span>{t('guidelines.neonatal.plot_local', 'The values are stored only on this device, for one baby at a time.')}</span>
                <button type="button" onClick={() => newPatient()} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-bold text-white hover:bg-emerald-800" data-testid="ng-plot-new"><UserPlus size={15} />{t('guidelines.neonatal.plot_new_patient', 'New patient')}</button>
            </div>
            {askNew && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alertdialog" data-testid="ng-plot-new-ask">
                    <span className="min-w-0 flex-1 font-semibold">{t('guidelines.neonatal.plot_new_confirm', 'Start a new patient? Every value plotted on the growth and bilirubin charts on this device is cleared.')}</span>
                    <button type="button" onClick={() => newPatient(true)} className="rounded-md bg-amber-600 px-3 py-1 font-bold text-white hover:bg-amber-700" data-testid="ng-plot-new-yes">{t('guidelines.neonatal.plot_clear_all', 'Clear all')}</button>
                    <button type="button" onClick={() => setAskNew(false)} className="rounded-md border border-amber-400 px-3 py-1 font-semibold">{t('guidelines.neonatal.cancel', 'Cancel')}</button>
                </div>
            )}
            <nav className="flex flex-wrap gap-1.5" data-testid="ng-plot-tabs">
                {PLOT_IDS.map((id) => (
                    <button key={id} type="button" onClick={() => go({ div: SSN_DIVISION, sec: 'plots', part: id }, { replace: true })} aria-pressed={id === pick}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-semibold ${id === pick ? 'border-[#13294b] bg-[#13294b] text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
                        <LineChart size={14} />{NAMES[id]}
                    </button>
                ))}
            </nav>
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-testid="ng-plot" data-plot={pick}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-lg font-bold text-[#13294b]">{plot.title}</h2>
                    <button type="button" onClick={() => go({ div: SSN_DIVISION, sec: 'protocol', topic: plot.sec, part: plot.chart })} className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline"><BookOpen size={13} />{t('guidelines.neonatal.calc_open_section', 'Section {{sec}}', { sec: plot.sec })}</button>
                </div>
                {plot.kind === 'fenton'
                    ? <Fenton key={pick} plot={plot} points={points} setPoints={setPoints} />
                    : <Bilirubin key={pick} plot={plot} points={points} setPoints={setPoints} />}
            </section>
        </div>
    );
}
