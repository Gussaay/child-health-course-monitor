// src/components/Dhis2FieldAnalysis.jsx
//
// Full analysis of the loaded register: headline cards, records by state,
// locality or facility, and one card for every field of the program
// (dhis2Kpis.js analyseFields). Computed from the loaded rows; nothing is fetched.

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardBody } from './CommonComponents';
import { analyseFields, overview, byPlace } from './dhis2Kpis';

function Bar({ value, max, tone = 'bg-sky-600' }) {
    return (
        <span className="flex-1 bg-slate-100 rounded h-2.5 min-w-[3rem]">
            <span className={`block ${tone} h-2.5 rounded`} style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} />
        </span>
    );
}

function Stat({ label, value, hint }) {
    return (
        <Card>
            <div className="p-3">
                <p className="text-xs font-medium text-slate-500">{label}</p>
                <p className="text-xl font-bold mt-1 text-slate-800 tabular-nums">{value}</p>
                {hint && <p className="text-[11px] text-slate-500 mt-1">{hint}</p>}
            </div>
        </Card>
    );
}

function Distribution({ items, limit = 8 }) {
    const max = items[0]?.count || 1;
    return (
        <ul className="space-y-1.5">
            {items.slice(0, limit).map((x) => (
                <li key={x.value} className="flex items-center gap-2 text-sm">
                    <span className="w-32 truncate" title={x.value}>{x.value}</span>
                    <Bar value={x.count} max={max} />
                    <span className="w-16 text-end tabular-nums">{x.count} <span className="text-slate-500 text-xs">{x.share}%</span></span>
                </li>
            ))}
        </ul>
    );
}

export default function Dhis2FieldAnalysis({ rows, fields, startDate, endDate }) {
    const { t } = useTranslation();
    const [level, setLevel] = useState('state');
    const o = useMemo(() => overview(rows, startDate, endDate), [rows, startDate, endDate]);
    const places = useMemo(() => byPlace(rows, level, t('dhis2_live.unknown', '(unknown)')), [rows, level, t]);
    const analysis = useMemo(() => analyseFields(rows, fields, { yes: t('dhis2_live.yes', 'Yes'), no: t('dhis2_live.no', 'No') }), [rows, fields, t]);
    const n = (x) => (typeof x === 'number' ? x.toLocaleString() : x);

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <Stat label={t('dhis2_live.ov_records', 'Records')} value={n(o.records)} />
                <Stat label={t('dhis2_live.ov_states', 'States reporting')} value={n(o.states)} />
                <Stat label={t('dhis2_live.ov_localities', 'Localities reporting')} value={n(o.localities)} />
                <Stat label={t('dhis2_live.ov_facilities', 'Facilities reporting')} value={n(o.facilities)} />
                <Stat label={t('dhis2_live.ov_per_day', 'Records per day')} value={n(o.perDay)} hint={t('dhis2_live.ov_per_day_hint', 'Average over the period')} />
                <Stat label={t('dhis2_live.ov_completed', 'Completed records')} value={`${o.completed}%`} hint={t('dhis2_live.ov_completed_hint', 'Marked complete in DHIS2')} />
            </div>

            <Card><CardBody>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="font-semibold text-slate-800">{t('dhis2_live.by_place', 'Records by place')}</h3>
                    <div className="flex gap-1" role="group">
                        {[['state', t('dhis2_live.state', 'State')], ['locality', t('dhis2_live.locality', 'Locality')], ['facility', t('dhis2_live.facility', 'Facility')]].map(([id, label]) => (
                            <button key={id} type="button" aria-pressed={level === id} onClick={() => setLevel(id)}
                                className={`px-3 py-1 rounded-full text-xs border ${level === id ? 'bg-sky-700 text-white border-sky-700' : 'bg-white text-slate-700 border-gray-300'}`}>
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
                <ul className="space-y-1.5">
                    {places.slice(0, 20).map((x) => (
                        <li key={x.place} className="flex items-center gap-2 text-sm">
                            <span className="w-44 truncate" title={x.place}>{x.place}</span>
                            <Bar value={x.count} max={places[0]?.count || 1} />
                            <span className="w-20 text-end tabular-nums">{x.count} <span className="text-slate-500 text-xs">{x.share}%</span></span>
                        </li>
                    ))}
                </ul>
                {places.length > 20 && <p className="text-xs text-slate-500 mt-2">{t('dhis2_live.more_places', '{{count}} more in the table below.', { count: places.length - 20 })}</p>}
            </CardBody></Card>

            {analysis.length > 0 && (
                <>
                    <h3 className="font-semibold text-slate-800">{t('dhis2_live.field_analysis', 'Every field in this register')}</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {analysis.map((f) => (
                            <Card key={f.name} className={f.completeness < 80 ? 'border-amber-300' : ''}>
                                <CardBody className="space-y-2">
                                    <div>
                                        <p className="font-semibold text-slate-800 text-sm" title={f.name}>{f.name}</p>
                                        <p className={`text-xs ${f.completeness < 80 ? 'text-amber-700' : 'text-slate-500'}`}>
                                            {t('dhis2_live.field_filled', 'Filled in {{filled}} of {{total}} records ({{pct}}%)', { filled: f.filled, total: rows.length, pct: f.completeness })}
                                        </p>
                                    </div>
                                    {f.filled === 0 ? null : f.kind === 'number' ? (
                                        <div className="grid grid-cols-4 gap-2 text-center">
                                            {[['mean', t('dhis2_live.mean', 'Mean')], ['median', t('dhis2_live.median', 'Median')], ['min', t('dhis2_live.min', 'Lowest')], ['max', t('dhis2_live.max', 'Highest')]].map(([k, label]) => (
                                                <div key={k}><p className="text-[11px] text-slate-500">{label}</p><p className="font-bold tabular-nums">{n(f[k])}</p></div>
                                            ))}
                                        </div>
                                    ) : f.kind === 'date' ? (
                                        <p className="text-sm tabular-nums">{f.first} → {f.last}</p>
                                    ) : f.kind === 'text' ? (
                                        <p className="text-sm">{t('dhis2_live.distinct', '{{count}} different entries', { count: f.distinct })}</p>
                                    ) : (
                                        <Distribution items={f.values} />
                                    )}
                                </CardBody>
                            </Card>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
