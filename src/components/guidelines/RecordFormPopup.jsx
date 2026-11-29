// "Fill recording form for this chart": the IMNCI recording form in a pop-up
// over the interactive protocol, not another page.
//
// The form type comes from the age group being read (sick child or young
// infant), the facility from the health worker's work profile or the one used
// last on this device, so neither is asked again. The pop-up asks only:
//   new visit or follow-up, and the measurements the chapter needs
//   (weight or age for the doses, weight and length / height for
//   malnutrition), already filled in when they were typed on the chart.
// Everything found on the chart (circled signs, measurements) is carried
// into the form.
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './arabic';
import { X, Building, FilePlus2, RotateCcw } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { Spinner } from '../CommonComponents';
import { notify } from '../dialogs';
import { auth, db } from '../../firebase';
import { STATE_LOCALITIES } from '../constants';
import { listHealthFacilities } from '../../data';
import { useDataCache } from '../../DataContext';

const ChildForm = lazy(() => import('../imnci/form').then((m) => ({ default: m.ChildForm })));
const InfantForm = lazy(() => import('../imnci/form').then((m) => ({ default: m.InfantForm })));

const FACILITY_KEY = 'pg.imnci.facility';
const readSaved = () => { try { return JSON.parse(localStorage.getItem(FACILITY_KEY) || 'null'); } catch { return null; } };
const save = (f) => { try { localStorage.setItem(FACILITY_KEY, JSON.stringify(f)); } catch { /* private mode */ } };

/** The facility to record in: last used here, else the work profile's. */
function useFacility() {
    const [facility, setFacility] = useState(readSaved);
    const [checked, setChecked] = useState(!!facility);
    useEffect(() => {
        if (facility) return undefined;
        let alive = true;
        const uid = auth?.currentUser?.uid;
        if (!uid) { setChecked(true); return undefined; }
        getDoc(doc(db, 'users', uid)).then((snap) => {
            const wp = snap.exists() ? snap.data()?.workProfile : null;
            if (alive && wp?.facilityId && wp.state && wp.locality) {
                setFacility({ state: wp.state, locality: wp.locality, facilityId: wp.facilityId, name: wp.facilityName || '' });
            }
        }).catch(() => {}).finally(() => alive && setChecked(true));
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const choose = (f) => { save(f); setFacility(f); };
    return { facility, checked, choose, clear: () => setFacility(null) };
}

/** Measurements the chapter needs before the form opens. */
export const neededFields = (part, topic) => {
    if (part === 'infant') return ['ageDays', 'weightKg'];
    if (topic === 'malnutrition') return ['sex', 'ageMonths', 'weightKg', 'lengthCm', 'muacCm'];
    return ['ageMonths', 'weightKg'];
};

/** The chart's findings as the recording form's own fields. */
export function prefillFor(part, patient = {}, raw = {}, visitType = 'initial') {
    if (part === 'infant') {
        const days = parseFloat(patient.ageDays);
        return {
            patientData: { visitType, weightKg: patient.weightKg || '', tempC: patient.tempC || '', ageDaysWeeks: Number.isFinite(days) ? `${days} d` : '' },
            assessments: { ...raw },
        };
    }
    return {
        patientData: { visitType, sex: patient.sex || 'male', ageMonths: patient.ageMonths || '', weightKg: patient.weightKg || '', lengthCm: patient.lengthCm || '', tempC: patient.tempC || '' },
        assessments: { ...raw, muacCm: patient.muacCm || raw.muacCm || '' },
    };
}

export function MeasureFields({ fields, value, onChange, grid = 'grid-cols-2 sm:grid-cols-3' }) {
    const { t } = useTranslation();
    const label = {
        sex: t('guidelines.live.sex', 'Sex'),
        ageMonths: t('guidelines.live.age_months', 'Age (months)'),
        ageDays: t('guidelines.live.age_days', 'Age (days)'),
        weightKg: t('guidelines.live.weight', 'Weight (kg)'),
        lengthCm: t('guidelines.live.length', 'Length / height (cm)'),
        tempC: t('guidelines.live.temp', 'Temperature (°C)'),
        muacCm: t('guidelines.live.muac', 'MUAC (cm)'),
    };
    const cls = 'mt-0.5 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none';
    return (
        <div className={`grid ${grid} gap-2`}>
            {fields.map((f) => (
                <label key={f} className="block text-xs font-semibold text-slate-700">{label[f]}
                    {f === 'sex' ? (
                        <select value={value.sex || 'male'} onChange={(e) => onChange({ sex: e.target.value })} className={cls}>
                            <option value="male">{t('guidelines.live.boy', 'Boy')}</option>
                            <option value="female">{t('guidelines.live.girl', 'Girl')}</option>
                        </select>
                    ) : (
                        <input type="number" inputMode="decimal" min="0" step={f === 'weightKg' || f === 'tempC' || f === 'muacCm' ? '0.1' : f === 'lengthCm' ? '0.5' : '1'}
                            value={value[f] ?? ''} onChange={(e) => onChange({ [f]: e.target.value })} className={cls} data-field={f} />
                    )}
                </label>
            ))}
        </div>
    );
}

/** A pop-up panel over the page (above it, under the form's own save message). */
export function Popup({ title, onClose, wide = false, children, testid }) {
    const { t, i18n } = useTranslation();
    useEffect(() => {
        const esc = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', esc);
        return () => window.removeEventListener('keydown', esc);
    }, [onClose]);
    return (
        <div className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center bg-black/50 sm:p-4" dir={i18n.dir()} role="dialog" aria-modal="true" aria-label={title} data-testid={testid}
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className={`w-full ${wide ? 'sm:max-w-6xl h-[95vh] sm:h-[92vh]' : 'sm:max-w-md max-h-[90vh]'} flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl`}>
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                    <h3 className="font-bold text-slate-900">{title}</h3>
                    <button type="button" onClick={onClose} aria-label={t('shared_ui.common.close', 'Close')} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><X size={20} /></button>
                </div>
                <div className="flex-1 overflow-y-auto p-4">{children}</div>
            </div>
        </div>
    );
}

function FacilityPicker({ onPick }) {
    const { t, i18n } = useTranslation();
    const ar = i18n.language === 'ar';
    const [state, setState] = useState('');
    const [locality, setLocality] = useState('');
    const [list, setList] = useState(null);
    useEffect(() => {
        if (!state || !locality) { setList(null); return undefined; }
        let alive = true;
        setList('loading');
        listHealthFacilities({ state, locality })
            .then((rows) => alive && setList(rows.filter((f) => f.isDeleted !== true && f.isDeleted !== 'true' && f['اسم_المؤسسة']).sort((a, b) => a['اسم_المؤسسة'].localeCompare(b['اسم_المؤسسة']))))
            .catch(() => alive && setList([]));
        return () => { alive = false; };
    }, [state, locality]);
    const cls = 'mt-0.5 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm';
    return (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3" data-testid="pg-facility-picker">
            <p className="text-sm text-amber-900">{t('guidelines.live.pick_facility', 'Choose your health facility once. It is remembered on this device.')}</p>
            <div className="grid gap-2 sm:grid-cols-3">
                <label className="text-xs font-semibold text-slate-700">{t('imci.ui.state', 'State')}
                    <select value={state} onChange={(e) => { setState(e.target.value); setLocality(''); }} className={cls}>
                        <option value="">—</option>
                        {Object.keys(STATE_LOCALITIES).filter((s) => s !== 'Federal').map((s) => <option key={s} value={s}>{(ar ? STATE_LOCALITIES[s]?.ar : STATE_LOCALITIES[s]?.en) || s}</option>)}
                    </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">{t('imci.ui.locality', 'Locality')}
                    <select value={locality} onChange={(e) => setLocality(e.target.value)} disabled={!state} className={cls}>
                        <option value="">—</option>
                        {(STATE_LOCALITIES[state]?.localities || []).map((l) => <option key={l.en} value={l.en}>{ar ? l.ar : l.en}</option>)}
                    </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">{t('imci.ui.facility_name', 'Health facility')}
                    <select value="" disabled={!Array.isArray(list)} onChange={(e) => {
                        const f = list.find((x) => x.id === e.target.value);
                        if (f) onPick({ state, locality, facilityId: f.id, name: f['اسم_المؤسسة'] });
                    }} className={cls}>
                        <option value="">{list === 'loading' ? t('imci.ui.loading', 'Loading...') : '—'}</option>
                        {Array.isArray(list) && list.map((f) => <option key={f.id} value={f.id}>{f['اسم_المؤسسة']}</option>)}
                    </select>
                </label>
            </div>
        </div>
    );
}

export default function RecordFormPopup({ part, topic, patient, raw, onPatient, onClose }) {
    const { t } = useTranslation();
    const { fetchIMNCIPatientRecords } = useDataCache();
    const { facility, checked, choose, clear } = useFacility();
    const [visit, setVisit] = useState(null); // 'initial' | 'followup'
    const fields = neededFields(part, topic);
    const missing = fields.filter((f) => f !== 'sex' && f !== 'muacCm' && !String(patient[f] ?? '').trim());
    // Doses need the weight or, with no scale, the age.
    const ready = facility && visit && (topic === 'malnutrition' ? missing.length === 0 : (patient.weightKg || patient.ageMonths || patient.ageDays));
    const title = part === 'infant'
        ? t('guidelines.live.form_infant', 'Recording form: young infant up to 2 months')
        : t('guidelines.live.form_child', 'Recording form: sick child 2 months up to 5 years');

    const [open, setOpen] = useState(false);
    const start = () => {
        if (!ready) {
            notify(topic === 'malnutrition'
                ? t('guidelines.live.need_measures', 'Enter the weight, length / height and age first.')
                : t('guidelines.live.need_weight', 'Enter the weight (or the age if there is no scale) first.'), 'warning');
            return;
        }
        setOpen(true);
    };
    const Form = part === 'infant' ? InfantForm : ChildForm;
    const prefill = prefillFor(part, patient, raw, visit || 'initial');

    return (
        <Popup title={title} onClose={onClose} wide={open} testid="pg-record-popup">
            {!open ? (
                <div className="space-y-4">
                    {!checked ? <Spinner /> : facility ? (
                        <p className="flex items-center gap-2 text-sm text-slate-700">
                            <Building size={16} className="text-sky-700" />
                            <span className="font-semibold">{facility.name || facility.facilityId}</span>
                            <button type="button" onClick={clear} className="ms-auto text-xs font-semibold text-sky-700 hover:underline">{t('imci.ui.change', 'Change')}</button>
                        </p>
                    ) : <FacilityPicker onPick={choose} />}

                    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('imci.common.visit_type', 'Visit type')}>
                        {[['initial', FilePlus2, t('guidelines.live.new_visit', 'New visit')], ['followup', RotateCcw, t('guidelines.live.follow_up', 'Follow-up visit')]].map(([id, Icon, label]) => (
                            <button key={id} type="button" role="radio" aria-checked={visit === id} onClick={() => setVisit(id)} data-testid={`pg-visit-${id}`}
                                className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 text-sm font-bold ${visit === id ? 'border-sky-700 bg-sky-50 text-sky-900' : 'border-slate-200 text-slate-700 hover:border-sky-300'}`}>
                                <Icon size={18} /> {label}
                            </button>
                        ))}
                    </div>

                    <div className="space-y-1.5">
                        <p className="text-sm font-semibold text-slate-800">
                            {topic === 'malnutrition'
                                ? t('guidelines.live.ask_measures', 'Weight and length / height (for the z-score)')
                                : t('guidelines.live.ask_weight', 'Weight, or age if there is no scale (for the doses)')}
                        </p>
                        <MeasureFields fields={fields} value={patient} onChange={onPatient} />
                    </div>

                    <button type="button" onClick={start} disabled={!facility || !visit} data-testid="pg-open-form"
                        className="w-full rounded-xl bg-sky-700 px-4 py-3 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-50">
                        {t('guidelines.live.open_form', 'Open the form')}
                    </button>
                </div>
            ) : (
                <Suspense fallback={<Spinner />}>
                    <Form selectedState={facility.state} selectedLocality={facility.locality} selectedFacility={facility.facilityId}
                        prefill={prefill} approved onBack={onClose} onSaveSuccess={() => fetchIMNCIPatientRecords?.(true)} />
                </Suspense>
            )}
        </Popup>
    );
}
