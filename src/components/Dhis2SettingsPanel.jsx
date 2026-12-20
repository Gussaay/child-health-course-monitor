// src/components/Dhis2SettingsPanel.jsx
//
// The DHIS2 Live page's Settings tab, for super users: the dashboard's
// defaults for everyone, and the DHIS2 token (Dhis2ConnectionPanel).

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardBody, Button, Select, Spinner } from './CommonComponents';
import Dhis2ConnectionPanel from './Dhis2ConnectionPanel';
import Dhis2PlacePicker from './Dhis2PlacePicker';
import { DASHBOARD_PERIODS } from './dhis2Live';

export default function Dhis2SettingsPanel({ dhis2, connection, programs, root, periodLabel, onSaveCredential, onSaved }) {
    const { t } = useTranslation();
    const start = connection?.defaults || {};
    const [programId, setProgramId] = useState(start.programId || '');
    const [stages, setStages] = useState([]);
    const [stageId, setStageId] = useState(start.stageId || '');
    const [path, setPath] = useState(start.path || []);
    const [period, setPeriod] = useState(start.period || 'month');
    const [tabs, setTabs] = useState(start.tabs || []);
    const toggleTab = (id) => setTabs((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        setStages([]);
        if (!programId) { setStageId(''); return undefined; }
        let alive = true;
        dhis2('program', { program: programId })
            .then((p) => { if (alive) setStages(p.programStages || []); })
            .catch(() => { if (alive) setStages([]); });
        return () => { alive = false; };
    }, [programId, dhis2]);

    const save = async () => {
        setBusy(true); setError(''); setNote('');
        try {
            await dhis2('saveDefaults', { programId, stageId, path, period, tabs });
            setNote(t('dhis2_live.defaults_saved', 'Saved. Dashboards open with these choices until a person picks others on their device.'));
            onSaved?.();
        } catch (e) {
            setError(e?.message || t('dhis2_live.failed', 'DHIS2 could not be read.'));
        } finally {
            setBusy(false);
        }
    };

    const configured = !!connection?.configured;

    return (
        <div className="space-y-4">
            {configured && (
                <Card>
                    <CardBody className="space-y-3">
                        <div>
                            <p className="font-semibold text-slate-800">{t('dhis2_live.defaults', 'Dashboard defaults')}</p>
                            <p className="text-sm text-slate-600">{t('dhis2_live.defaults_hint', 'What everyone\'s dashboard shows when they open it for the first time, or press "Use defaults".')}</p>
                            {connection?.defaults?.savedAt && (
                                <p className="text-xs text-slate-500">{t('dhis2_live.defaults_by', 'Last saved by {{who}} on {{when}}.', {
                                    who: connection.defaults.savedBy || t('dhis2_live.someone', 'a super user'),
                                    when: new Date(connection.defaults.savedAt).toLocaleDateString(),
                                })}</p>
                            )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                            <Select label={t('dhis2_live.program', 'Program')} name="dhis2-default-program" value={programId} onChange={(e) => { setProgramId(e.target.value); setStageId(''); }}>
                                <option value="">{t('dhis2_live.no_default_program', 'No default program')}</option>
                                {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </Select>
                            {stages.length > 1 && (
                                <Select label={t('dhis2_live.stage', 'Stage')} name="dhis2-default-stage" value={stageId} onChange={(e) => setStageId(e.target.value)}>
                                    <option value="">{t('dhis2_live.all_stages', 'All stages')}</option>
                                    {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                </Select>
                            )}
                            <Select label={t('dhis2_live.period', 'Period')} name="dhis2-default-period" value={period} onChange={(e) => setPeriod(e.target.value)}>
                                {DASHBOARD_PERIODS.map((p) => <option key={p} value={p}>{periodLabel[p]}</option>)}
                            </Select>
                            <Dhis2PlacePicker dhis2={dhis2} root={root} path={path} onChange={setPath} namePrefix="dhis2-default-place" />
                        </div>
                        <fieldset className="space-y-1">
                            <legend className="text-sm font-medium text-gray-700">{t('dhis2_live.tabs_pick', 'Registers shown as tabs')}</legend>
                            <p className="text-xs text-slate-500">{t('dhis2_live.tabs_hint', 'Tick the registers to show as tabs, in the order you tick them. With none ticked, every register gets a tab. The rest stay under "Other registers".')}</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 max-h-64 overflow-y-auto border border-gray-200 rounded-md p-2">
                                {programs.map((p) => (
                                    <label key={p.id} className="flex items-center gap-2 text-sm">
                                        <input type="checkbox" checked={tabs.includes(p.id)} onChange={() => toggleTab(p.id)} />
                                        <span className="truncate" title={p.name}>{p.name}</span>
                                        {tabs.includes(p.id) && <span className="text-xs text-slate-500">#{tabs.indexOf(p.id) + 1}</span>}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        {error && <p className="text-sm text-red-700">{error}</p>}
                        {note && <p className="text-sm text-emerald-700">{note}</p>}
                        <Button onClick={save} disabled={busy}>{busy && <Spinner size="sm" />}{t('dhis2_live.save_defaults', 'Save defaults')}</Button>
                    </CardBody>
                </Card>
            )}
            <Dhis2ConnectionPanel status={connection} onSave={onSaveCredential} />
        </div>
    );
}
