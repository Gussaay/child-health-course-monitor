// Webinars: the programme's online webinar series and their sessions.
//
//   first page   one card per series: title, schedule, next session, counts
//   series       what the series is, how to join (registration link), the
//                steps of a session, then upcoming and past sessions with
//                their speaker and recording
//
// Everyone who may open the module reads it. Editors of the module (federal
// managers and super users unless an administrator decides otherwise) add and
// edit series and sessions, and add recording links once a recording is up.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    CalendarDays, Clock, ExternalLink, ListTree, Pencil, PlayCircle, Plus, Presentation, Trash2, Users, Video, VideoOff,
} from 'lucide-react';
import { Button, Card, EmptyState, Input, Modal, PageHeader, Select, SkeletonCard, Textarea, useInPageBack } from '../CommonComponents';
import { notify, confirmDialog } from '../dialogs';
import {
    WEBINAR_AREAS, canManageWebinars, formatSessionDate, mergeSeries, newSeriesId, newSessionId, nextSession,
    hasVisibleGuide, seriesCounts, splitSessions, todayInSudan, validateSeries, validateSession,
} from './webinarModel';
import { hideSeries, listSavedSeries, saveSeries } from './webinarData';

// The session guide (map, summary and questions) loads only when opened.
const SessionGuide = lazy(() => import('./SessionGuide'));

const ERROR_TEXT = {
    title_required: ['webinars.errors.title_required', 'Enter a title.'],
    topic_required: ['webinars.errors.topic_required', 'Enter the topic.'],
    date_required: ['webinars.errors.date_required', 'Choose the date.'],
    time_invalid: ['webinars.errors.time_invalid', 'Enter the time as HH:MM.'],
    link_invalid: ['webinars.errors.link_invalid', 'Enter a full link starting with https://'],
};

function ExtLink({ href, children, className = '' }) {
    return (
        <a href={href} target="_blank" rel="noopener noreferrer"
            className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold shadow-sm ${className}`}>
            {children}
        </a>
    );
}

function SeriesCard({ series, onOpen }) {
    const { t, i18n } = useTranslation();
    const counts = seriesCounts(series);
    const next = nextSession(series);
    return (
        <button type="button" onClick={onOpen} className="text-start w-full group">
            <Card className="p-4 md:p-5 h-full transition group-hover:ring-2 group-hover:ring-sky-200">
                <div className="flex items-start gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700"><Presentation size={22} /></span>
                    <div className="min-w-0">
                        <h3 className="text-lg font-bold text-slate-800">{series.title}</h3>
                        {series.subtitle && <p className="text-sm text-slate-500 mt-0.5">{series.subtitle}</p>}
                    </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                    {series.schedule && <span className="inline-flex items-center gap-1"><Clock size={14} /> {series.schedule}</span>}
                    <span className="inline-flex items-center gap-1"><CalendarDays size={14} /> {t('webinars.count_sessions', '{{n}} sessions', { n: counts.sessions })}</span>
                    {counts.recordings > 0 && <span className="inline-flex items-center gap-1"><Video size={14} /> {t('webinars.count_recordings', '{{n}} recordings', { n: counts.recordings })}</span>}
                </div>
                {next && (
                    <p className="mt-3 text-sm"><span className="font-semibold text-emerald-700">{t('webinars.next', 'Next')}:</span> {formatSessionDate(next.date, i18n.language)}, {next.topic}</p>
                )}
                {series.status === 'ended' && <p className="mt-3 text-xs font-semibold text-slate-500">{t('webinars.ended', 'This series has ended.')}</p>}
            </Card>
        </button>
    );
}

function RecordingAction({ session }) {
    const { t } = useTranslation();
    if (session.recordingUrl) {
        return (
            <ExtLink href={session.recordingUrl} className="bg-sky-600 text-white hover:bg-sky-700">
                <PlayCircle size={16} /> {t('webinars.watch', 'Watch recording')}
            </ExtLink>
        );
    }
    if (session.recording === 'not_recorded') {
        return <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500"><VideoOff size={14} /> {t('webinars.not_recorded', 'Not recorded')}</span>;
    }
    if (session.recording === 'recorded') {
        return <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><Video size={14} /> {t('webinars.recording_pending', 'Recording not online yet')}</span>;
    }
    return null;
}

function SessionRow({ session, upcoming, registrationUrl, canEdit, onEdit, onDelete, onGuide }) {
    const { t, i18n } = useTranslation();
    const joinUrl = session.joinUrl || registrationUrl;
    return (
        <li className="flex flex-col gap-2 border-b border-slate-100 py-3 last:border-b-0 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {formatSessionDate(session.date, i18n.language)}{session.time ? `, ${session.time}` : ''}
                </p>
                <p className="font-semibold text-slate-800">{session.topic}</p>
                {session.speaker && <p className="text-sm text-slate-600">{session.speaker}</p>}
                {session.note && <p className="text-sm text-slate-500">{session.note}</p>}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
                {upcoming
                    ? (joinUrl && <ExtLink href={joinUrl} className="bg-emerald-600 text-white hover:bg-emerald-700"><ExternalLink size={16} /> {t('webinars.register', 'Register to attend')}</ExtLink>)
                    : <RecordingAction session={session} />}
                {!upcoming && hasVisibleGuide(session.id, canEdit) && (
                    <Button variant="secondary" onClick={onGuide}><ListTree size={16} /> {t('webinars.guide.open', 'Session guide')}</Button>
                )}
                {canEdit && (
                    <>
                        <Button variant="ghost" onClick={onEdit} className="!px-2"><Pencil size={14} /><span className="sr-only">{t('webinars.edit_session', 'Edit session')}</span></Button>
                        <Button variant="ghost" onClick={onDelete} className="!px-2"><Trash2 size={14} /><span className="sr-only">{t('webinars.delete_session', 'Delete session')}</span></Button>
                    </>
                )}
            </div>
        </li>
    );
}

function SeriesPage({ series, canEdit, onEditSeries, onAddSession, onEditSession, onDeleteSession, onDeleteSeries, onBack }) {
    const { t } = useTranslation();
    const { upcoming, past } = useMemo(() => splitSessions(series.sessions, todayInSudan()), [series.sessions]);
    const [guideSession, setGuideSession] = useState(null);
    const rowProps = (s) => ({
        session: s, registrationUrl: series.registrationUrl, canEdit,
        onEdit: () => onEditSession(s), onDelete: () => onDeleteSession(s), onGuide: () => setGuideSession(s),
    });
    return (
        <div>
            <PageHeader
                title={series.title}
                subtitle={series.subtitle}
                onBack={onBack}
                backLabel={t('webinars.all_series', 'All webinars')}
                actions={canEdit ? (
                    <>
                        <Button variant="secondary" onClick={onEditSeries}><Pencil size={16} /> {t('webinars.edit_series', 'Edit series')}</Button>
                        <Button onClick={onAddSession}><Plus size={16} /> {t('webinars.add_session', 'Add session')}</Button>
                    </>
                ) : null}
            />
            <Card className="p-4 md:p-6">
                {series.description && <p className="text-slate-700">{series.description}</p>}
                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    {series.schedule && <div><dt className="font-semibold text-slate-500">{t('webinars.when', 'When')}</dt><dd className="text-slate-800">{series.schedule}{series.platform ? ` · ${series.platform}` : ''}</dd></div>}
                    {series.audience && <div><dt className="font-semibold text-slate-500">{t('webinars.for_whom', 'For')}</dt><dd className="text-slate-800">{series.audience}</dd></div>}
                    {series.organiser && <div><dt className="font-semibold text-slate-500">{t('webinars.organiser', 'Organised by')}</dt><dd className="text-slate-800">{series.organiser}</dd></div>}
                </dl>
                {series.format?.length > 0 && (
                    <div className="mt-4">
                        <p className="text-sm font-semibold text-slate-500">{t('webinars.format', 'Each session')}</p>
                        <ol className="mt-2 flex flex-wrap gap-2">
                            {series.format.map((step, i) => (
                                <li key={step} className="rounded-full bg-sky-50 px-3 py-1 text-sm text-sky-800"><span className="font-bold">{i + 1}.</span> {step}</li>
                            ))}
                        </ol>
                    </div>
                )}
                {series.registrationUrl && series.status !== 'ended' && (
                    <div className="mt-5">
                        <ExtLink href={series.registrationUrl} className="bg-emerald-600 text-white hover:bg-emerald-700">
                            <Users size={16} /> {t('webinars.register_series', 'Register for the series')}
                        </ExtLink>
                    </div>
                )}
            </Card>

            <h3 className="mt-6 mb-2 text-lg font-bold text-slate-800">{t('webinars.upcoming', 'Upcoming sessions')}</h3>
            <Card className="px-4 md:px-6">
                {upcoming.length
                    ? <ul>{upcoming.map((s) => <SessionRow key={s.id} upcoming {...rowProps(s)} />)}</ul>
                    : <p className="py-4 text-sm text-slate-500">{t('webinars.no_upcoming', 'The next sessions will be listed here once they are scheduled.')}</p>}
            </Card>

            <h3 className="mt-6 mb-2 text-lg font-bold text-slate-800">{t('webinars.past', 'Past sessions')}</h3>
            <Card className="px-4 md:px-6">
                {past.length
                    ? <ul>{past.map((s) => <SessionRow key={s.id} upcoming={false} {...rowProps(s)} />)}</ul>
                    : <p className="py-4 text-sm text-slate-500">{t('webinars.no_past', 'No sessions yet.')}</p>}
            </Card>

            <Modal isOpen={!!guideSession} onClose={() => setGuideSession(null)} title={guideSession?.topic || ''}>
                {guideSession && (
                    <Suspense fallback={<SkeletonCard />}>
                        <SessionGuide session={guideSession} canManage={canEdit} />
                    </Suspense>
                )}
            </Modal>

            {canEdit && (
                <div className="mt-6 flex justify-end">
                    <Button variant="ghost" onClick={onDeleteSeries}><Trash2 size={16} /> {t('webinars.delete_series', 'Remove series')}</Button>
                </div>
            )}
        </div>
    );
}

const errorText = (t, key) => (key ? t(...ERROR_TEXT[key]) : '');
const FieldErr = ({ children }) => (children ? <p className="text-xs font-semibold text-red-600" role="alert">{children}</p> : null);

function SeriesForm({ initial, onCancel, onSave, saving }) {
    const { t } = useTranslation();
    const [form, setForm] = useState(() => ({ ...initial, formatText: (initial.format || []).join('\n') }));
    const [errors, setErrors] = useState({});
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const submit = () => {
        const next = { ...form, format: String(form.formatText || '').split('\n').map((x) => x.trim()).filter(Boolean) };
        delete next.formatText;
        const errs = validateSeries(next);
        setErrors(errs);
        if (!Object.keys(errs).length) onSave(next);
    };
    return (
        <div className="flex flex-col gap-3">
            <Input label={t('webinars.f.title', 'Title')} name="w-title" value={form.title || ''} onChange={set('title')} />
            <FieldErr>{errorText(t, errors.title)}</FieldErr>
            <Input label={t('webinars.f.subtitle', 'Subtitle')} name="w-subtitle" value={form.subtitle || ''} onChange={set('subtitle')} />
            <Textarea label={t('webinars.f.description', 'Description')} name="w-description" rows={3} value={form.description || ''} onChange={set('description')} />
            <Input label={t('webinars.f.schedule', 'When (for example: Every Friday, 7:00 PM Sudan time)')} name="w-schedule" value={form.schedule || ''} onChange={set('schedule')} />
            <Input label={t('webinars.f.platform', 'Platform')} name="w-platform" value={form.platform || ''} onChange={set('platform')} />
            <Input label={t('webinars.f.audience', 'For')} name="w-audience" value={form.audience || ''} onChange={set('audience')} />
            <Input label={t('webinars.f.organiser', 'Organised by')} name="w-organiser" value={form.organiser || ''} onChange={set('organiser')} />
            <Input label={t('webinars.f.registration', 'Registration or join link')} name="w-registration" type="url" value={form.registrationUrl || ''} onChange={set('registrationUrl')} />
            <FieldErr>{errorText(t, errors.registrationUrl)}</FieldErr>
            <Textarea label={t('webinars.f.format', 'Steps of each session, one per line')} name="w-format" rows={4} value={form.formatText || ''} onChange={set('formatText')} />
            <Select label={t('webinars.f.area', 'Programme area')} name="w-area" value={form.area || 'other'} onChange={set('area')}>
                {WEBINAR_AREAS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </Select>
            <Select label={t('webinars.f.status', 'Status')} name="w-status" value={form.status || 'active'} onChange={set('status')}>
                <option value="active">{t('webinars.f.status_active', 'Running')}</option>
                <option value="ended">{t('webinars.f.status_ended', 'Ended')}</option>
            </Select>
            <div className="mt-2 flex justify-end gap-2">
                <Button variant="secondary" onClick={onCancel} disabled={saving}>{t('webinars.cancel', 'Cancel')}</Button>
                <Button onClick={submit} disabled={saving}>{t('webinars.save', 'Save')}</Button>
            </div>
        </div>
    );
}

function SessionForm({ initial, onCancel, onSave, saving }) {
    const { t } = useTranslation();
    const [form, setForm] = useState(initial);
    const [errors, setErrors] = useState({});
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const submit = () => {
        const errs = validateSession(form);
        setErrors(errs);
        if (!Object.keys(errs).length) onSave(form);
    };
    return (
        <div className="flex flex-col gap-3">
            <Input label={t('webinars.f.topic', 'Topic')} name="s-topic" value={form.topic || ''} onChange={set('topic')} />
            <FieldErr>{errorText(t, errors.topic)}</FieldErr>
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <Input label={t('webinars.f.date', 'Date')} name="s-date" type="date" value={form.date || ''} onChange={set('date')} />
                    <FieldErr>{errorText(t, errors.date)}</FieldErr>
                </div>
                <div>
                    <Input label={t('webinars.f.time', 'Time, Sudan time (optional)')} name="s-time" type="time" value={form.time || ''} onChange={set('time')} />
                    <FieldErr>{errorText(t, errors.time)}</FieldErr>
                </div>
            </div>
            <Input label={t('webinars.f.speaker', 'Speaker')} name="s-speaker" value={form.speaker || ''} onChange={set('speaker')} />
            <Textarea label={t('webinars.f.note', 'Note (optional)')} name="s-note" rows={2} value={form.note || ''} onChange={set('note')} />
            <Select label={t('webinars.f.recording', 'Recording')} name="s-recording" value={form.recording || ''} onChange={set('recording')}>
                <option value="">{t('webinars.f.recording_unknown', 'Not known yet')}</option>
                <option value="recorded">{t('webinars.f.recording_yes', 'Recorded')}</option>
                <option value="not_recorded">{t('webinars.f.recording_no', 'Not recorded')}</option>
            </Select>
            <Input label={t('webinars.f.recording_url', 'Recording link (YouTube or another link)')} name="s-recording-url" type="url" value={form.recordingUrl || ''} onChange={set('recordingUrl')} />
            <FieldErr>{errorText(t, errors.recordingUrl)}</FieldErr>
            <Input label={t('webinars.f.join_url', 'Join link for this session (optional; the series link is used otherwise)')} name="s-join-url" type="url" value={form.joinUrl || ''} onChange={set('joinUrl')} />
            <FieldErr>{errorText(t, errors.joinUrl)}</FieldErr>
            <div className="mt-2 flex justify-end gap-2">
                <Button variant="secondary" onClick={onCancel} disabled={saving}>{t('webinars.cancel', 'Cancel')}</Button>
                <Button onClick={submit} disabled={saving}>{t('webinars.save', 'Save')}</Button>
            </div>
        </div>
    );
}

export default function WebinarsView({ permissions, user, onBack }) {
    const { t } = useTranslation();
    const canEdit = canManageWebinars(permissions);
    const [saved, setSaved] = useState(null);
    const [openId, setOpenId] = useState(null);
    const [editingSeries, setEditingSeries] = useState(null); // series object, or { isNew: true }
    const [editingSession, setEditingSession] = useState(null); // session object, or { isNew: true }
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => setSaved(await listSavedSeries()), []);
    useEffect(() => { load(); }, [load]);

    const series = useMemo(() => mergeSeries(saved || []), [saved]);
    const open = series.find((s) => s.id === openId) || null;
    useInPageBack(() => setOpenId(null), !!open);

    const persist = async (next, message) => {
        setSaving(true);
        try {
            await saveSeries(next, user);
            setSaved((prev) => [...(prev || []).filter((s) => s.id !== next.id), { ...next }]);
            notify(message, 'success');
            return true;
        } catch (error) {
            console.error('[webinars] save failed:', error);
            notify(t('webinars.save_failed', 'Could not save. Check your connection and try again.'), 'error');
            return false;
        } finally {
            setSaving(false);
        }
    };

    const saveSeriesForm = async (form) => {
        const isNew = !!editingSeries?.isNew;
        const id = isNew ? newSeriesId(form.title, series) : open.id;
        const base = isNew ? { sessions: [], order: series.length + 1 } : open;
        const next = { ...base, ...form, id };
        if (await persist(next, t('webinars.saved', 'Saved.'))) {
            setEditingSeries(null);
            if (isNew) setOpenId(id);
        }
    };

    const saveSessionForm = async (form) => {
        const sessions = [...(open.sessions || [])];
        if (editingSession?.isNew) {
            const { isNew: _isNew, ...rest } = form;
            sessions.push({ ...rest, id: newSessionId(sessions, form.date) });
        } else {
            const i = sessions.findIndex((s) => s.id === form.id);
            if (i >= 0) sessions[i] = form;
        }
        if (await persist({ ...open, sessions }, t('webinars.saved', 'Saved.'))) setEditingSession(null);
    };

    const deleteSession = async (session) => {
        const ok = await confirmDialog(t('webinars.confirm_delete_session', 'Delete the session "{{topic}}"?', { topic: session.topic }), { danger: true });
        if (!ok) return;
        await persist({ ...open, sessions: (open.sessions || []).filter((s) => s.id !== session.id) }, t('webinars.deleted', 'Deleted.'));
    };

    const deleteSeries = async () => {
        const ok = await confirmDialog(t('webinars.confirm_delete_series', 'Remove "{{title}}" from Webinars? Its sessions are kept and can be restored.', { title: open.title }), { danger: true });
        if (!ok) return;
        setSaving(true);
        try {
            await hideSeries(open, user);
            setSaved((prev) => [...(prev || []).filter((s) => s.id !== open.id), { ...open, deleted: true }]);
            setOpenId(null);
        } catch (error) {
            console.error('[webinars] remove failed:', error);
            notify(t('webinars.save_failed', 'Could not save. Check your connection and try again.'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const modals = (
        <>
            <Modal isOpen={!!editingSeries} onClose={() => setEditingSeries(null)} title={editingSeries?.isNew ? t('webinars.add_series', 'Add series') : t('webinars.edit_series', 'Edit series')}>
                {editingSeries && <SeriesForm initial={editingSeries.isNew ? { status: 'active', area: 'newborn', format: [] } : editingSeries} saving={saving} onCancel={() => setEditingSeries(null)} onSave={saveSeriesForm} />}
            </Modal>
            <Modal isOpen={!!editingSession} onClose={() => setEditingSession(null)} title={editingSession?.isNew ? t('webinars.add_session', 'Add session') : t('webinars.edit_session', 'Edit session')}>
                {editingSession && <SessionForm initial={editingSession} saving={saving} onCancel={() => setEditingSession(null)} onSave={saveSessionForm} />}
            </Modal>
        </>
    );

    if (open) {
        return (
            <>
                <SeriesPage
                    series={open}
                    canEdit={canEdit}
                    onBack={() => setOpenId(null)}
                    onEditSeries={() => setEditingSeries(open)}
                    onAddSession={() => setEditingSession({ isNew: true, date: '', topic: '', speaker: '', recording: '' })}
                    onEditSession={(s) => setEditingSession({ ...s })}
                    onDeleteSession={deleteSession}
                    onDeleteSeries={deleteSeries}
                />
                {modals}
            </>
        );
    }

    return (
        <div>
            <PageHeader
                title={t('landing.modules.webinars', 'Webinars')}
                subtitle={t('webinars.subtitle', 'Live online sessions and their recordings')}
                onBack={onBack}
                actions={canEdit ? <Button onClick={() => setEditingSeries({ isNew: true })}><Plus size={16} /> {t('webinars.add_series', 'Add series')}</Button> : null}
            />
            {saved === null ? (
                <div className="grid gap-4 md:grid-cols-2"><SkeletonCard /><SkeletonCard /></div>
            ) : series.length ? (
                <div className="grid gap-4 md:grid-cols-2">
                    {series.map((s) => <SeriesCard key={s.id} series={s} onOpen={() => setOpenId(s.id)} />)}
                </div>
            ) : (
                <EmptyState icon={Presentation} title={t('webinars.empty', 'No webinars yet')} />
            )}
            {modals}
        </div>
    );
}
