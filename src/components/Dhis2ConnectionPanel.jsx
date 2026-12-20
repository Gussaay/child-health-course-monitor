// src/components/Dhis2ConnectionPanel.jsx
//
// DHIS2 connection settings on the DHIS2 Live page. A super user pastes the
// DHIS2 token here once; the dhis2Live function checks it against eSurv and
// keeps it on the server (serverSecrets/dhis2), where no client can read it.
// The token is never shown again, not even to the person who saved it.

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound } from 'lucide-react';
import { Card, CardBody, Button, Spinner } from './CommonComponents';

export default function Dhis2ConnectionPanel({ status, onSave, open: startOpen = false }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(startOpen);
    const [mode, setMode] = useState('token');
    const [pat, setPat] = useState('');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const configured = !!status?.configured;

    if (!status?.canSave) {
        return configured ? null : (
            <Card><CardBody>
                <p className="text-sm text-slate-700">{t('dhis2_live.ask_super_user', 'The DHIS2 connection is not set up yet. A super user can add the DHIS2 token on this page.')}</p>
            </CardBody></Card>
        );
    }

    const save = async () => {
        setBusy(true); setError('');
        try {
            await onSave(mode === 'token' ? { pat: pat.trim() } : { username: username.trim(), password });
            setPat(''); setPassword(''); setOpen(false);
        } catch (e) {
            setError(e?.message || t('dhis2_live.save_failed', 'The token could not be saved.'));
        } finally {
            setBusy(false);
        }
    };

    const savedLine = configured && (status.source === 'app'
        ? t('dhis2_live.saved_by', 'Connected with a {{kind}} saved by {{who}} on {{when}}.', {
            kind: status.kind === 'token' ? t('dhis2_live.kind_token', 'token') : t('dhis2_live.kind_password', 'username and password'),
            who: status.savedBy || t('dhis2_live.someone', 'a super user'),
            when: status.savedAt ? new Date(status.savedAt).toLocaleDateString() : '?',
        })
        : t('dhis2_live.saved_cloud', 'Connected with a credential kept in Google Secret Manager.'));

    return (
        <Card className={configured ? '' : 'border-amber-300'}>
            <CardBody>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <KeyRound className="w-5 h-5 text-slate-500 shrink-0" />
                        <div className="min-w-0">
                            <p className="font-semibold text-slate-800">{t('dhis2_live.connection', 'DHIS2 connection')}</p>
                            <p className="text-sm text-slate-600">{configured ? savedLine : t('dhis2_live.not_connected', 'Not connected yet. Paste the DHIS2 token to start.')}</p>
                        </div>
                    </div>
                    {configured && !open && (
                        <Button variant="ghost" onClick={() => setOpen(true)}>{t('dhis2_live.replace', 'Replace token')}</Button>
                    )}
                </div>

                {(open || !configured) && (
                    <div className="mt-4 space-y-3 max-w-xl">
                        <div className="flex gap-4 text-sm">
                            <label className="flex items-center gap-2"><input type="radio" checked={mode === 'token'} onChange={() => setMode('token')} />{t('dhis2_live.mode_token', 'Personal access token')}</label>
                            <label className="flex items-center gap-2"><input type="radio" checked={mode === 'password'} onChange={() => setMode('password')} />{t('dhis2_live.mode_password', 'Username and password')}</label>
                        </div>
                        {mode === 'token' ? (
                            <input type="password" autoComplete="off" spellCheck={false} placeholder="d2p_… / d2pat_…" value={pat} onChange={(e) => setPat(e.target.value)}
                                className="border border-gray-300 rounded-md p-2 w-full font-mono" aria-label={t('dhis2_live.mode_token', 'Personal access token')} />
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input type="text" autoComplete="off" spellCheck={false} placeholder={t('dhis2_live.username', 'DHIS2 username')} value={username} onChange={(e) => setUsername(e.target.value)} className="border border-gray-300 rounded-md p-2" />
                                <input type="password" autoComplete="new-password" placeholder={t('dhis2_live.password', 'DHIS2 password')} value={password} onChange={(e) => setPassword(e.target.value)} className="border border-gray-300 rounded-md p-2" />
                            </div>
                        )}
                        <p className="text-xs text-slate-500">{t('dhis2_live.save_hint', 'Use a read-only DHIS2 account. The app checks it with eSurv before saving, keeps it on the server, and never shows it again.')}</p>
                        {error && <p className="text-sm text-red-700">{error}</p>}
                        <div className="flex gap-2">
                            <Button onClick={save} disabled={busy || (mode === 'token' ? !pat.trim() : !(username.trim() && password))}>
                                {busy && <Spinner size="sm" />}{t('dhis2_live.check_save', 'Check and save')}
                            </Button>
                            {configured && <Button variant="secondary" onClick={() => { setOpen(false); setError(''); }}>{t('dhis2_live.cancel', 'Cancel')}</Button>}
                        </div>
                    </div>
                )}
            </CardBody>
        </Card>
    );
}
