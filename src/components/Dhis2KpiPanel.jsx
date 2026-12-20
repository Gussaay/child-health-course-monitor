// src/components/Dhis2KpiPanel.jsx
//
// The KPI section of the DHIS2 Live page: indicator cards, the trend, facilities
// with their case fatality rate, organisms, outcomes and data completeness.
// Computed from the rows already loaded (dhis2Kpis.js); nothing is fetched here.

import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardBody } from './CommonComponents';
import { computeKpis } from './dhis2Kpis';

const CARD_TEXT = {
    cases: ['Cases', 'Records in this selection'],
    facilities: ['Facilities reporting', 'With at least one record'],
    deaths: ['Deaths', 'Outcome recorded as died'],
    cfr: ['Case fatality rate', 'Deaths of records with an outcome'],
    culture_done: ['Blood culture done', 'Of all records'],
    culture_positive: ['Culture positive', 'Of cultures with a result'],
    top_organism: ['Leading organism', 'Share of identified organisms'],
    lbw: ['Low birth weight', 'Under 2,500 g'],
    vlbw: ['Very low birth weight', 'Under 1,500 g'],
    median_weight: ['Median birth weight', 'Grams'],
    preterm: ['Preterm', 'Under 37 weeks'],
    early_onset: ['Early-onset', 'Onset in the first 72 hours'],
    male: ['Male', 'Of records with sex'],
    completeness: ['Data completeness', 'Average across fields'],
};

function Bar({ value, max, tone = 'bg-sky-600' }) {
    return (
        <span className="flex-1 bg-slate-100 rounded h-2.5">
            <span className={`block ${tone} h-2.5 rounded`} style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} />
        </span>
    );
}

export default function Dhis2KpiPanel({ rows, columns, startDate, endDate, total }) {
    const { t } = useTranslation();
    const days = (new Date(endDate) - new Date(startDate)) / 86400000;
    const byWeek = days > 0 && days <= 62;
    const k = useMemo(() => computeKpis(rows, columns, { byWeek }), [rows, columns, byWeek]);
    const maxTrend = Math.max(1, ...k.trend.map((x) => x.cases));
    const maxFac = Math.max(1, ...k.facilities.map((x) => x.cases));
    const partial = total !== null && total !== undefined && rows.length < total;

    const fmt = (c) => {
        if (typeof c.value === 'string') return c.value;
        const n = c.unit === 'g' ? Math.round(c.value).toLocaleString() : c.value.toLocaleString();
        return c.unit === '%' ? `${n}%` : c.unit === 'g' ? `${n} g` : n;
    };

    return (
        <div className="space-y-4">
            {partial && (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2">
                    {t('dhis2_live.kpi_partial', 'These indicators use the {{shown}} records loaded so far, of {{total}}. Load all for the full picture.', { shown: rows.length, total })}
                </p>
            )}

            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
                {k.cards.map((c) => {
                    const [label, hint] = CARD_TEXT[c.id] || [c.id, ''];
                    const alert = (c.id === 'cfr' && c.value >= 20) || (c.id === 'completeness' && c.value < 80);
                    return (
                        <Card key={c.id} className={alert ? 'border-red-300' : ''}>
                            <div className="p-3">
                                <p className="text-xs font-medium text-slate-500">{t(`dhis2_live.kpi.${c.id}`, label)}</p>
                                <p className={`text-xl font-bold mt-1 ${alert ? 'text-red-700' : 'text-slate-800'} ${typeof c.value === 'string' ? 'text-base truncate' : ''}`} title={typeof c.value === 'string' ? c.value : undefined}>{fmt(c)}</p>
                                <p className="text-[11px] text-slate-500 mt-1">
                                    {c.id === 'top_organism' && c.share !== null
                                        ? t('dhis2_live.kpi_share', '{{share}}% of identified organisms', { share: c.share })
                                        : t(`dhis2_live.kpi_hint.${c.id}`, hint)}
                                    {c.base !== undefined && c.id !== 'cases' ? ` · n=${c.base}` : ''}
                                </p>
                            </div>
                        </Card>
                    );
                })}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {k.trend.length > 0 && (
                    <Card><CardBody>
                        <h3 className="font-semibold text-slate-800 mb-3">{byWeek ? t('dhis2_live.trend_week', 'Cases and deaths by week') : t('dhis2_live.trend_month', 'Cases and deaths by month')}</h3>
                        <ul className="space-y-1.5">
                            {k.trend.map((x) => (
                                <li key={x.period} className="flex items-center gap-3 text-sm">
                                    <span className="w-24 tabular-nums text-slate-600">{x.period}</span>
                                    <span className="flex-1 relative bg-slate-100 rounded h-3">
                                        <span className="absolute inset-y-0 start-0 bg-sky-600 rounded" style={{ width: `${(x.cases / maxTrend) * 100}%` }} />
                                        {k.fields.outcome && <span className="absolute inset-y-0 start-0 bg-red-600 rounded" style={{ width: `${(x.deaths / maxTrend) * 100}%` }} />}
                                    </span>
                                    <span className="w-20 text-end tabular-nums">{x.cases}{k.fields.outcome ? <span className="text-red-700"> / {x.deaths}</span> : null}</span>
                                </li>
                            ))}
                        </ul>
                        {k.fields.outcome && <p className="text-xs text-slate-500 mt-2">{t('dhis2_live.trend_legend', 'Blue: cases. Red: deaths.')}</p>}
                    </CardBody></Card>
                )}

                <Card><CardBody>
                    <h3 className="font-semibold text-slate-800 mb-3">{t('dhis2_live.by_facility', 'Facilities')}</h3>
                    <div className="overflow-x-auto">
                        <table className="min-w-full text-sm">
                            <thead><tr className="text-slate-500 text-xs">
                                <th className="text-start py-1">{t('dhis2_live.col_org_unit', 'Facility')}</th>
                                <th className="py-1" />
                                <th className="text-end py-1">{t('dhis2_live.kpi.cases', 'Cases')}</th>
                                {k.fields.outcome && <th className="text-end py-1">{t('dhis2_live.kpi.deaths', 'Deaths')}</th>}
                                {k.fields.outcome && <th className="text-end py-1">{t('dhis2_live.cfr_short', 'CFR')}</th>}
                            </tr></thead>
                            <tbody>
                                {k.facilities.slice(0, 12).map((x) => (
                                    <tr key={x.facility} className="border-t border-slate-100">
                                        <td className="py-1.5 pe-2 max-w-[12rem] truncate" title={x.facility}>{x.facility}</td>
                                        <td className="py-1.5 w-1/3"><Bar value={x.cases} max={maxFac} /></td>
                                        <td className="py-1.5 text-end tabular-nums">{x.cases}</td>
                                        {k.fields.outcome && <td className="py-1.5 text-end tabular-nums">{x.deaths}</td>}
                                        {k.fields.outcome && <td className={`py-1.5 text-end tabular-nums ${x.cfr >= 20 ? 'text-red-700 font-semibold' : ''}`}>{x.cfr === null ? '–' : `${x.cfr}%`}</td>}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {k.facilities.length > 12 && <p className="text-xs text-slate-500 mt-2">{t('dhis2_live.more_facilities', '{{count}} more facilities in the table below.', { count: k.facilities.length - 12 })}</p>}
                </CardBody></Card>

                {[['organisms', t('dhis2_live.organisms', 'Organisms isolated')], ['outcomes', t('dhis2_live.outcomes', 'Outcomes')], ['causes', t('dhis2_live.causes', 'Causes of death')]]
                    .filter(([key]) => k[key].length > 0)
                    .map(([key, title]) => {
                        const max = k[key][0].count;
                        return (
                            <Card key={key}><CardBody>
                                <h3 className="font-semibold text-slate-800 mb-3">{title}</h3>
                                <ul className="space-y-1.5">
                                    {k[key].map((x) => (
                                        <li key={x.value} className="flex items-center gap-3 text-sm">
                                            <span className="w-40 truncate" title={x.value}>{x.value}</span>
                                            <Bar value={x.count} max={max} tone={key === 'causes' ? 'bg-red-600' : 'bg-sky-600'} />
                                            <span className="w-10 text-end tabular-nums">{x.count}</span>
                                        </li>
                                    ))}
                                </ul>
                            </CardBody></Card>
                        );
                    })}

                {k.completeness.length > 0 && (
                    <Card><CardBody>
                        <h3 className="font-semibold text-slate-800 mb-1">{t('dhis2_live.completeness', 'Data completeness by field')}</h3>
                        <p className="text-xs text-slate-500 mb-3">{t('dhis2_live.completeness_hint', 'Least complete first. Under 80% is shown in red.')}</p>
                        <ul className="space-y-1.5">
                            {k.completeness.slice(0, 12).map((x) => (
                                <li key={x.field} className="flex items-center gap-3 text-sm">
                                    <span className="w-40 truncate" title={x.field}>{x.field}</span>
                                    <Bar value={x.filled || 0} max={100} tone={x.filled < 80 ? 'bg-red-500' : 'bg-emerald-600'} />
                                    <span className="w-12 text-end tabular-nums">{x.filled}%</span>
                                </li>
                            ))}
                        </ul>
                    </CardBody></Card>
                )}
            </div>

            <p className="text-xs text-slate-500">
                {t('dhis2_live.kpi_fields', 'Fields used: {{fields}}. An indicator whose field is not in this program is not shown.', {
                    fields: Object.values(k.fields).join(', ') || t('dhis2_live.kpi_no_fields', 'none recognised'),
                })}
            </p>
        </div>
    );
}
