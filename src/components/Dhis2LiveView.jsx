// src/components/Dhis2LiveView.jsx
//
// DHIS2 Live: reads Sudan DHIS2 (eSurv) when the page asks, through the
// dhis2Live function. Nothing is stored in the app. Read-only, and only for
// federal managers and super users (the function checks; the tile follows it).

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Database, Download, RefreshCw } from 'lucide-react';
import { db } from '../firebase';
import { Card, CardBody, Button, PageHeader, Select, Spinner, EmptyState } from './CommonComponents';
import { eventColumns, countBy, groupableColumns, toCsv, isoDay, dataElementNames } from './dhis2Live';
import Dhis2KpiPanel from './Dhis2KpiPanel';
import Dhis2ConnectionPanel from './Dhis2ConnectionPanel';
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
    const [states, setStates] = useState([]);
    const [root, setRoot] = useState(null);
    const [setupError, setSetupError] = useState('');
    const [booting, setBooting] = useState(true);

    const today = new Date();
    const monthAgo = new Date(today.getTime() - 30 * 24 * 3600 * 1000);
    const [programId, setProgramId] = useState('');
    const [program, setProgram] = useState(null);
    const [stageId, setStageId] = useState('');
    const [orgUnit, setOrgUnit] = useState('');
    const [startDate, setStartDate] = useState(isoDay(monthAgo));
    const [endDate, setEndDate] = useState(isoDay(today));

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
            if (!c.configured) return;
            const [s, p, l2, l1] = await Promise.all([
                dhis2('status'), dhis2('programs'), dhis2('orgUnits', { level: 2 }), dhis2('orgUnits', { level: 1 }),
            ]);
            setStatus(s);
            setPrograms(p.rows || []);
            setStates(l2.rows || []);
            const r = (l1.rows || [])[0] || null;
            setRoot(r);
            setOrgUnit((prev) => prev || r?.id || (l2.rows || [])[0]?.id || '');
        } catch (e) {
            setSetupError(errorText(t, e));
        } finally {
            setBooting(false);
        }
    }, [dhis2, t]);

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
        setProgram(null); setStageId(''); setRows([]); setPager(null);
        if (!programId) return;
        let alive = true;
        dhis2('program', { program: programId })
            .then((p) => { if (alive) setProgram(p); })
            .catch((e) => { if (alive) setError(errorText(t, e)); });
        return () => { alive = false; };
    }, [programId, dhis2, t]);

    const fetchPage = (page) => dhis2('events', { program: programId, programStage: stageId, orgUnit, startDate, endDate, page, pageSize: PAGE_SIZE });

    const load = async (page = 1) => {
        if (!programId || !orgUnit) return;
        setBusy(true); setError('');
        try {
            const res = await fetchPage(page);
            setRows((prev) => (page === 1 ? res.rows || [] : [...prev, ...(res.rows || [])]));
            setPager(res.pager || null);
            setHidden(res.hidden || []);
            setLoadedAt(new Date());
        } catch (e) {
            setError(errorText(t, e));
        } finally {
            setBusy(false);
        }
    };

    // Every page in turn, up to MAX_ROWS, so the indicators cover the whole selection.
    const loadAll = async () => {
        setBusy(true); setError('');
        try {
            let page = (pager?.page || 1) + 1;
            let all = rows;
            let last = pager;
            while (all.length < MAX_ROWS) {
                const res = await fetchPage(page);
                const got = res.rows || [];
                all = [...all, ...got];
                last = res.pager || last;
                if (!got.length || got.length < PAGE_SIZE || (last?.pageCount && page >= last.pageCount)) break;
                page += 1;
            }
            setRows(all.slice(0, MAX_ROWS));
            setPager(last ? { ...last, page } : last);
            setLoadedAt(new Date());
        } catch (e) {
            setError(errorText(t, e));
        } finally {
            setBusy(false);
        }
    };

    const columns = useMemo(() => eventColumns(rows, dataElementNames(program, stageId)), [rows, program, stageId]);
    const groupable = useMemo(() => groupableColumns(rows, columns), [rows, columns]);
    const counts = useMemo(() => (groupBy && rows.length ? countBy(rows, groupBy, t('dhis2_live.blank', '(blank)')) : []), [rows, groupBy, t]);
    const total = pager?.total ?? null;
    const moreToLoad = pager && ((pager.pageCount && (pager.page || 1) < pager.pageCount) || (total !== null && rows.length < total));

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

            {connection && (
                <Dhis2ConnectionPanel status={connection} onSave={saveCredential} />
            )}

            {connection && !connection.configured ? null : setupError ? (
                <Card><CardBody><EmptyState icon={<Database className="w-8 h-8" />} title={t('dhis2_live.unavailable', 'DHIS2 is not available')} message={setupError} /></CardBody></Card>
            ) : (
                <>
                    {status && (
                        <p className="text-sm text-slate-500">
                            {t('dhis2_live.status', 'Connected to {{name}} (DHIS2 {{version}}).', { name: status.systemName || 'DHIS2', version: status.version || '?' })}
                        </p>
                    )}

                    <Card>
                        <CardBody>
                            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                                <Select label={t('dhis2_live.program', 'Program')} name="dhis2-program" value={programId} onChange={(e) => setProgramId(e.target.value)}>
                                    <option value="">{t('dhis2_live.pick_program', 'Choose a program')}</option>
                                    {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </Select>
                                {(program?.programStages?.length || 0) > 1 ? (
                                    <Select label={t('dhis2_live.stage', 'Stage')} name="dhis2-stage" value={stageId} onChange={(e) => setStageId(e.target.value)}>
                                        <option value="">{t('dhis2_live.all_stages', 'All stages')}</option>
                                        {program.programStages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </Select>
                                ) : <div className="hidden md:block" />}
                                <Select label={t('dhis2_live.state', 'State')} name="dhis2-state" value={orgUnit} onChange={(e) => setOrgUnit(e.target.value)}>
                                    {root && <option value={root.id}>{t('dhis2_live.all_sudan', 'All of {{name}}', { name: root.name })}</option>}
                                    {states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                </Select>
                                <div className="grid grid-cols-2 gap-2">
                                    <label className="flex flex-col text-sm font-medium text-gray-700">{t('dhis2_live.from', 'From')}
                                        <input type="date" className="border border-gray-300 rounded-md p-2 mt-1" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                                    </label>
                                    <label className="flex flex-col text-sm font-medium text-gray-700">{t('dhis2_live.to', 'To')}
                                        <input type="date" className="border border-gray-300 rounded-md p-2 mt-1" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                                    </label>
                                </div>
                                <Button onClick={() => load(1)} disabled={!programId || !orgUnit || busy}>
                                    {busy ? <Spinner size="sm" /> : <RefreshCw className="w-4 h-4" />}
                                    {t('dhis2_live.load', 'Load live data')}
                                </Button>
                            </div>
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
                                {moreToLoad && rows.length < MAX_ROWS && (
                                    <Button variant="secondary" disabled={busy} onClick={loadAll}>
                                        {busy && <Spinner size="sm" />}{t('dhis2_live.load_all', 'Load all (up to {{max}})', { max: MAX_ROWS.toLocaleString() })}
                                    </Button>
                                )}
                                {rows.length > 0 && (
                                    <Button variant="ghost" onClick={downloadCsv}><Download className="w-4 h-4" />{t('dhis2_live.download', 'Download CSV')}</Button>
                                )}
                            </div>

                            {rows.length === 0 ? (
                                <Card><CardBody><EmptyState message={t('dhis2_live.empty', 'No records for this program, place and dates.')} /></CardBody></Card>
                            ) : (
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

                                    {moreToLoad && rows.length < MAX_ROWS && (
                                        <div className="flex justify-center gap-2">
                                            <Button variant="secondary" disabled={busy} onClick={() => load((pager.page || 1) + 1)}>
                                                {busy && <Spinner size="sm" />}{t('dhis2_live.more', 'Load more')}
                                            </Button>
                                            <Button variant="primary" disabled={busy} onClick={loadAll}>
                                                {t('dhis2_live.load_all', 'Load all (up to {{max}})', { max: MAX_ROWS.toLocaleString() })}
                                            </Button>
                                        </div>
                                    )}
                                </>
                            )}
                        </>
                    )}
                </>
            )}
        </div>
    );
}
