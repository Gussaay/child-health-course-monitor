// src/components/Dhis2LiveView.jsx
//
// DHIS2 Live: reads Sudan DHIS2 (eSurv) when the page asks, through the
// dhis2Live function. Nothing is stored in the app. Read-only, and only for
// federal managers and super users (the function checks; the tile follows it).

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Database, Download, RefreshCw } from 'lucide-react';
import { db } from '../firebase';
import { Card, CardBody, Button, PageHeader, Select, Spinner, EmptyState } from './CommonComponents';
import {
    eventColumns, countBy, groupableColumns, toCsv, dataElementNames,
    PERIODS, DEFAULT_PERIOD, periodRange, loadSavedChoices, saveChoices,
} from './dhis2Live';
import Dhis2KpiPanel from './Dhis2KpiPanel';
import Dhis2SettingsPanel from './Dhis2SettingsPanel';
import Dhis2PlacePicker from './Dhis2PlacePicker';
import './dhis2LiveArabic';

const PAGE_SIZE = 500;
// "Load all" stops here, so one press cannot pull a whole year of a big program.
const MAX_ROWS = 5000;

function useDhis2() {
    return useCallback(async (action, args = {}) => {
        const call = httpsCallable(getFunctions(db.app), 'dhis2Live', { timeout: 125000 });
        const res = await call({ action, args });
        return res.data;
    }, []);
}

function errorText(t, e) {
    if (e?.code === 'functions/failed-precondition') return t('dhis2_live.not_set_up', 'The DHIS2 connection is not set up yet. A super user can add the DHIS2 token on this page.');
    if (e?.code === 'functions/permission-denied') return t('dhis2_live.no_access', 'Your account does not have access to DHIS2 data.');
    return e?.message || t('dhis2_live.failed', 'DHIS2 could not be read.');
}

export default function Dhis2LiveView() {
    const { t } = useTranslation();
    const dhis2 = useDhis2();

    const [status, setStatus] = useState(null);
    const [programs, setPrograms] = useState([]);
    const [root, setRoot] = useState(null);
    const [setupError, setSetupError] = useState('');
    const [booting, setBooting] = useState(true);

    const firstRange = periodRange(DEFAULT_PERIOD);
    const [programId, setProgramId] = useState('');
    const [program, setProgram] = useState(null);
    const [stageId, setStageId] = useState('');
    // The place, as a path down from Sudan: [state, locality, facility, ...].
    const [path, setPath] = useState([]);
    const [period, setPeriod] = useState(DEFAULT_PERIOD);
    const [startDate, setStartDate] = useState(firstRange.startDate);
    const [endDate, setEndDate] = useState(firstRange.endDate);
    const [ready, setReady] = useState(false);
    const applied = useRef(false);
    // Kept on this device only once the person picks something themselves,
    // so later changes to the shared defaults still reach everyone else.
    const picked = useRef(false);
    const pick = (setter) => (value) => { picked.current = true; setter(value); };
    const [tab, setTab] = useState('dashboard');
    const orgUnit = path.length ? path[path.length - 1] : (root?.id || '');

    // Opens with this device's last choices, or else the defaults a super user set.
    const applyChoices = useCallback((c = {}) => {
        const p = c.period || DEFAULT_PERIOD;
        const r = periodRange(p) || periodRange(DEFAULT_PERIOD);
        setProgramId(c.programId || '');
        setStageId(c.stageId || '');
        setPath(c.path || []);
        setPeriod(p);
        setStartDate(p === 'custom' ? (c.startDate || r.startDate) : r.startDate);
        setEndDate(p === 'custom' ? (c.endDate || r.endDate) : r.endDate);
    }, []);

    const [rows, setRows] = useState([]);
    const [pager, setPager] = useState(null);
    const [loadedAt, setLoadedAt] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [groupBy, setGroupBy] = useState('orgUnit');
    const [hidden, setHidden] = useState([]);

    const [connection, setConnection] = useState(null);

    // First look: how DHIS2 is connected, then whether it answers, which programs and states are there.
    const boot = useCallback(async () => {
        setBooting(true); setSetupError('');
        try {
            const c = await dhis2('connection');
            setConnection(c);
            if (!c.configured) { if (c.canSave) setTab('settings'); return; }
            const [s, p, l1] = await Promise.all([
                dhis2('status'), dhis2('programs'), dhis2('orgUnits', { level: 1 }),
            ]);
            setStatus(s);
            const list = p.rows || [];
            setPrograms(list);
            setRoot((l1.rows || [])[0] || null);
            if (!applied.current) {
                applied.current = true;
                const mine = loadSavedChoices();
                const start = mine.programId || mine.path?.length || mine.period ? mine : (c.defaults || {});
                applyChoices({ ...start, programId: list.some((x) => x.id === start.programId) ? start.programId : '' });
                setReady(true);
            }
        } catch (e) {
            setSetupError(errorText(t, e));
        } finally {
            setBooting(false);
        }
    }, [dhis2, t, applyChoices]);

    useEffect(() => { boot(); }, [boot]);

    const saveCredential = async (cred) => {
        try {
            await dhis2('saveCredential', cred);
        } catch (e) {
            throw new Error(errorText(t, e));
        }
        await boot();
    };

    // The chosen program's stages and data elements, for the stage list and column order.
    useEffect(() => {
        setProgram(null); setRows([]); setPager(null); setLoadedAt(null);
        if (!programId) return;
        let alive = true;
        dhis2('program', { program: programId })
            .then((p) => { if (alive) setProgram(p); })
            .catch((e) => { if (alive) setError(errorText(t, e)); });
        return () => { alive = false; };
    }, [programId, dhis2, t]);

    // The picker also trims a place that is gone; that is not the person's pick.
    const setPlace = useCallback((p) => setPath(p), []);
    const placeError = useCallback((e) => setError(errorText(t, e)), [t]);

    const choosePeriod = (value) => {
        picked.current = true;
        setPeriod(value);
        const r = periodRange(value);
        if (r) { setStartDate(r.startDate); setEndDate(r.endDate); }
    };

    const changeProgram = (id) => { picked.current = true; setProgramId(id); setStageId(''); };

    useEffect(() => {
        if (ready && picked.current) saveChoices({ programId, stageId, path, period, startDate, endDate });
    }, [ready, programId, stageId, path, period, startDate, endDate]);

    // Each selection is loaded whole, page by page up to MAX_ROWS, so the
    // indicators cover all of it. A newer selection makes an older load stop.
    const loadRun = useRef(0);
    const loadAll = useCallback(async () => {
        if (!programId || !orgUnit || !startDate || !endDate) return;
        const run = ++loadRun.current;
        setBusy(true); setError('');
        try {
            let page = 1;
            let all = [];
            let last = null;
            let hiddenFields = [];
            while (all.length < MAX_ROWS) {
                const res = await dhis2('events', { program: programId, programStage: stageId, orgUnit, startDate, endDate, page, pageSize: PAGE_SIZE });
                if (run !== loadRun.current) return;
                const got = res.rows || [];
                all = [...all, ...got];
                last = res.pager || last;
                hiddenFields = res.hidden || hiddenFields;
                setRows(all.slice(0, MAX_ROWS));
                setPager(last ? { ...last, page } : last);
                setHidden(hiddenFields);
                setLoadedAt(new Date());
                if (!got.length || got.length < PAGE_SIZE || (last?.pageCount && page >= last.pageCount)) break;
                page += 1;
            }
        } catch (e) {
            if (run === loadRun.current) setError(errorText(t, e));
        } finally {
            if (run === loadRun.current) setBusy(false);
        }
    }, [dhis2, t, programId, stageId, orgUnit, startDate, endDate]);

    // Dashboard: loads by itself whenever the program, place or period changes.
    // A short wait lets custom dates be typed without a load per key.
    useEffect(() => {
        if (!program || !orgUnit) return undefined;
        const timer = setTimeout(loadAll, period === 'custom' ? 700 : 0);
        return () => clearTimeout(timer);
    }, [program, orgUnit, period, loadAll]);

    const columns = useMemo(() => eventColumns(rows, dataElementNames(program, stageId)), [rows, program, stageId]);
    const groupable = useMemo(() => groupableColumns(rows, columns), [rows, columns]);
    const counts = useMemo(() => (groupBy && rows.length ? countBy(rows, groupBy, t('dhis2_live.blank', '(blank)')) : []), [rows, groupBy, t]);
    const total = pager?.total ?? null;
    const capped = rows.length >= MAX_ROWS && (total === null || total > rows.length);
    const periodLabel = {
        today: t('dhis2_live.period_today', 'Today'), week: t('dhis2_live.period_week', 'This week'),
        month: t('dhis2_live.period_month', 'This month'), quarter: t('dhis2_live.period_quarter', 'This quarter'),
        year: t('dhis2_live.period_year', 'This year'), custom: t('dhis2_live.period_custom', 'Custom dates'),
    };

    const downloadCsv = () => {
        const blob = new Blob([toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        const name = programs.find((p) => p.id === programId)?.name || 'dhis2';
        a.download = `${name} ${startDate} to ${endDate}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };

    const colLabel = (c) => ({
        date: t('dhis2_live.col_date', 'Date'), orgUnit: t('dhis2_live.col_org_unit', 'Facility'),
        stage: t('dhis2_live.col_stage', 'Stage'), status: t('dhis2_live.col_status', 'Status'),
    }[c] || c);

    if (booting) return <div className="p-8 flex justify-center"><Spinner /></div>;

    return (
        <div className="space-y-4">
            <PageHeader
                title={t('landing.modules.dhis2_live', 'DHIS2 Live')}
                subtitle={t('dhis2_live.subtitle', 'Sudan eSurv data, read directly from DHIS2 each time you load. Nothing is copied into the app.')}
            />

            {connection?.canSave && (
                <div className="flex gap-1 border-b border-gray-200" role="tablist">
                    {[['dashboard', t('dhis2_live.tab_dashboard', 'Dashboard')], ['settings', t('dhis2_live.tab_settings', 'Settings')]].map(([id, label]) => (
                        <button
                            key={id}
                            type="button"
                            role="tab"
                            aria-selected={tab === id}
                            onClick={() => setTab(id)}
                            className={`px-4 py-2 text-sm font-medium -mb-px border-b-2 ${tab === id ? 'border-sky-700 text-sky-800' : 'border-transparent text-slate-600 hover:text-slate-800'}`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            )}

            {tab === 'settings' && connection?.canSave ? (
                <Dhis2SettingsPanel
                    dhis2={dhis2}
                    connection={connection}
                    programs={programs}
                    root={root}
                    periodLabel={periodLabel}
                    onSaveCredential={saveCredential}
                    onSaved={async () => setConnection(await dhis2('connection'))}
                />
            ) : connection && !connection.configured ? (
                <Card><CardBody>
                    <p className="text-sm text-slate-700">{connection.canSave
                        ? t('dhis2_live.go_settings', 'The DHIS2 connection is not set up yet. Add the DHIS2 token on the Settings tab.')
                        : t('dhis2_live.ask_super_user', 'The DHIS2 connection is not set up yet. A super user can add the DHIS2 token on this page.')}</p>
                </CardBody></Card>
            ) : setupError ? (
                <Card><CardBody><EmptyState icon={<Database className="w-8 h-8" />} title={t('dhis2_live.unavailable', 'DHIS2 is not available')} message={setupError} /></CardBody></Card>
            ) : (
                <>
                    {status && (
                        <p className="text-sm text-slate-500">
                            {t('dhis2_live.status', 'Connected to {{name}} (DHIS2 {{version}}).', { name: status.systemName || 'DHIS2', version: status.version || '?' })}
                        </p>
                    )}

                    <Card>
                        <CardBody className="space-y-3">
                            <div className="flex flex-wrap gap-2" role="group" aria-label={t('dhis2_live.period', 'Period')}>
                                {PERIODS.map((p) => (
                                    <button
                                        key={p}
                                        type="button"
                                        aria-pressed={period === p}
                                        onClick={() => choosePeriod(p)}
                                        className={`px-3 py-1.5 rounded-full text-sm border ${period === p ? 'bg-sky-700 text-white border-sky-700' : 'bg-white text-slate-700 border-gray-300 hover:bg-slate-50'}`}
                                    >
                                        {periodLabel[p]}
                                    </button>
                                ))}
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-3 items-end">
                                <Select label={t('dhis2_live.program', 'Program')} name="dhis2-program" value={programId} onChange={(e) => changeProgram(e.target.value)}>
                                    <option value="">{t('dhis2_live.pick_program', 'Choose a program')}</option>
                                    {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </Select>
                                {(program?.programStages?.length || 0) > 1 && (
                                    <Select label={t('dhis2_live.stage', 'Stage')} name="dhis2-stage" value={stageId} onChange={(e) => pick(setStageId)(e.target.value)}>
                                        <option value="">{t('dhis2_live.all_stages', 'All stages')}</option>
                                        {program.programStages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </Select>
                                )}
                                <Dhis2PlacePicker dhis2={dhis2} root={root} path={path} onChange={setPlace} onPick={pick(setPath)} onError={placeError} />
                                {period === 'custom' && (
                                    <div className="grid grid-cols-2 gap-2">
                                        <label className="flex flex-col text-sm font-medium text-gray-700">{t('dhis2_live.from', 'From')}
                                            <input type="date" className="border border-gray-300 rounded-md p-2 mt-1" value={startDate} max={endDate} onChange={(e) => pick(setStartDate)(e.target.value)} />
                                        </label>
                                        <label className="flex flex-col text-sm font-medium text-gray-700">{t('dhis2_live.to', 'To')}
                                            <input type="date" className="border border-gray-300 rounded-md p-2 mt-1" value={endDate} min={startDate} onChange={(e) => pick(setEndDate)(e.target.value)} />
                                        </label>
                                    </div>
                                )}
                                {connection?.defaults && (
                                    <Button variant="ghost" onClick={() => { picked.current = false; saveChoices(null); applyChoices(connection.defaults); }} disabled={busy}>
                                        {t('dhis2_live.use_defaults', 'Use defaults')}
                                    </Button>
                                )}
                                <Button variant="secondary" onClick={loadAll} disabled={!programId || !orgUnit || busy}>
                                    {busy ? <Spinner size="sm" /> : <RefreshCw className="w-4 h-4" />}
                                    {t('dhis2_live.refresh', 'Refresh')}
                                </Button>
                            </div>
                            {!programId && (
                                <p className="text-sm text-slate-500">{t('dhis2_live.pick_to_start', 'Choose a program to see its dashboard.')}</p>
                            )}
                        </CardBody>
                    </Card>

                    {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md p-3">{error}</p>}

                    {loadedAt && (
                        <>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="text-sm text-slate-600">
                                    {t('dhis2_live.summary', '{{shown}} of {{total}} records, read from DHIS2 at {{time}}.', {
                                        shown: rows.length, total: total ?? rows.length, time: loadedAt.toLocaleTimeString(),
                                    })}
                                </p>
                                {hidden.length > 0 && (
                                    <p className="w-full text-xs text-slate-500 order-last">
                                        {t('dhis2_live.hidden', 'Hidden for patient privacy: {{fields}}.', { fields: hidden.join(', ') })}
                                    </p>
                                )}
                                {busy && <span className="flex items-center gap-2 text-sm text-slate-500"><Spinner size="sm" />{t('dhis2_live.loading', 'Loading…')}</span>}
                                {capped && !busy && (
                                    <p className="w-full text-xs text-amber-700">
                                        {t('dhis2_live.capped', 'Showing the first {{max}} records. Pick a shorter period or a smaller place to see them all.', { max: MAX_ROWS.toLocaleString() })}
                                    </p>
                                )}
                                {rows.length > 0 && (
                                    <Button variant="ghost" onClick={downloadCsv}><Download className="w-4 h-4" />{t('dhis2_live.download', 'Download CSV')}</Button>
                                )}
                            </div>

                            {rows.length === 0 && !busy ? (
                                <Card><CardBody><EmptyState message={t('dhis2_live.empty', 'No records for this program, place and dates.')} /></CardBody></Card>
                            ) : rows.length === 0 ? null : (
                                <>
                                    <Dhis2KpiPanel rows={rows} columns={columns} startDate={startDate} endDate={endDate} total={total} />

                                    <Card>
                                        <CardBody>
                                            <div className="flex flex-wrap items-end gap-3 mb-3">
                                                <Select label={t('dhis2_live.count_by', 'Count by')} name="dhis2-group" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                                                    {groupable.map((c) => <option key={c} value={c}>{colLabel(c)}</option>)}
                                                </Select>
                                            </div>
                                            <ul className="space-y-1">
                                                {counts.slice(0, 15).map(({ value, count }) => (
                                                    <li key={value} className="flex items-center gap-3 text-sm">
                                                        <span className="w-48 truncate" title={value}>{value}</span>
                                                        <span className="flex-1 bg-slate-100 rounded h-3">
                                                            <span className="block bg-sky-600 h-3 rounded" style={{ width: `${Math.max(2, (count / counts[0].count) * 100)}%` }} />
                                                        </span>
                                                        <span className="w-12 text-end tabular-nums">{count}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </CardBody>
                                    </Card>

                                    <div className="overflow-x-auto border border-gray-200 rounded-lg bg-white">
                                        <table className="min-w-full text-sm divide-y divide-gray-200">
                                            <thead className="bg-gray-100">
                                                <tr>{columns.map((c) => <th key={c} className="px-3 py-2 text-start font-semibold whitespace-nowrap">{colLabel(c)}</th>)}</tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                                {rows.map((r) => (
                                                    <tr key={r.event}>
                                                        {columns.map((c) => <td key={c} className="px-3 py-2 whitespace-nowrap">{c === 'date' && r[c] ? String(r[c]).slice(0, 10) : r[c] ?? ''}</td>)}
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>

                                </>
                            )}
                        </>
                    )}
                </>
            )}
        </div>
    );
}
