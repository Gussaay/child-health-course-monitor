// The review page: what a review link opens (/public/guideline-review/<id>?k=<key>),
// signed in or not, even while the guideline is a draft. The reviewer reads
// the whole guideline (its topics, forms, flowcharts, calculators and charts)
// and, from any place, sends a comment or a suggested change: the topic they
// are on and any words they selected go with it. Editors see them in the
// guideline's dashboard.
import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Lightbulb, Loader2, MessageSquarePlus, MessageSquare, X } from 'lucide-react';
import { Spinner } from '../CommonComponents';
import { isGuidelineBook, readPlace, PLACE_KEYS } from './guidelinesModel';
import { IS_EMONC_SITE, RH_HOST } from '../../siteMode';
import { guidelineById, isDraft } from './guidelineCatalog';
import { GuidelineCover, StatusBadge, useGuideline } from './GuidelineParts';
import { setTrackContext, trackContext, trackGuideline, useGuidelineSession } from './guidelineTracking';

const NeonatalGuideline = lazy(() => import('./neonatal/NeonatalGuideline'));
const RhGuideline = lazy(() => import('./rh/RhGuideline'));
const Calculators = lazy(() => import('./neonatal/Calculators'));
const Plotters = lazy(() => import('./neonatal/Plotters'));
const ImnciInteractive = lazy(() => import('./ImnciInteractive'));
const ImnciForms = lazy(() => import('./ImnciForms'));

const NAME_KEY = 'pgReviewerName';
const readName = () => { try { return JSON.parse(localStorage.getItem(NAME_KEY) || '{}') || {}; } catch { return {}; } };

// The place inside the guideline, kept in the address next to the key.
function useReviewPlace(div) {
    const [place, setPlace] = useState(() => ({ ...readPlace(window.location.search), div, sec: readPlace(`?div=${encodeURIComponent(div)}&sec=${new URLSearchParams(window.location.search).get('sec') || 'protocol'}`).sec || 'protocol' }));
    useEffect(() => {
        const onPop = () => setPlace((p) => ({ ...p, ...readPlace(window.location.search), div, sec: new URLSearchParams(window.location.search).get('sec') || 'protocol' }));
        window.addEventListener('popstate', onPop);
        return () => window.removeEventListener('popstate', onPop);
    }, [div]);
    const go = useCallback((next, { replace = false, keep = false } = {}) => {
        setPlace((cur) => {
            const merged = keep ? { ...cur, ...next } : { sec: '', part: '', topic: '', form: '', q: '', ...next };
            merged.div = div;
            if (!merged.sec) merged.sec = 'protocol';
            const url = new URL(window.location.href);
            PLACE_KEYS.forEach((k) => url.searchParams.delete(k));
            PLACE_KEYS.forEach((k) => { if (k !== 'div' && merged[k]) url.searchParams.set(k, merged[k]); });
            if (replace) window.history.replaceState(window.history.state || {}, '', url);
            else window.history.pushState(window.history.state || {}, '', url);
            return merged;
        });
        if (!replace) window.scrollTo(0, 0);
    }, [div]);
    return [place, go];
}

export default function GuidelineReview({ guidelineId, reviewKey, user = null }) {
    const { t } = useTranslation();
    const base = guidelineById(guidelineId);
    const [ok, setOk] = useState(null);
    useEffect(() => {
        let alive = true;
        import('./guidelineData').then(({ checkReviewKey }) => checkReviewKey(guidelineId, reviewKey)).then((v) => { if (alive) setOk(!!v); }).catch(() => { if (alive) setOk(false); });
        return () => { alive = false; };
    }, [guidelineId, reviewKey]);

    if (!base) return <Message text={t('guidelines.review.unknown', 'This guideline is not in the app.')} />;
    // The RH guideline is reviewed, like it is read, on the RH site only.
    if (!base.rhOnly && IS_EMONC_SITE) return <Message text={t('rh.not_on_rh_site', 'This guideline is not on the RH site. The RH site holds the reproductive health guidelines only.')} />;
    if (base.rhOnly && !IS_EMONC_SITE) return <Message text={`${t('rh.review_rh_site', 'Open this review link on the RH site')}: https://${RH_HOST}${window.location.pathname}${window.location.search}`} />;
    if (ok === null) return <Spinner />;
    if (!ok) return <Message text={t('guidelines.review.invalid', 'This review link is not valid or was closed. Ask the guideline editors for a new one.')} />;
    return <ReviewReader base={base} reviewKey={reviewKey} user={user} />;
}

function Message({ text }) {
    return <p className="mx-auto mt-10 max-w-lg rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600" data-testid="pg-review-message">{text}</p>;
}

function ReviewReader({ base, reviewKey, user }) {
    const { t } = useTranslation();
    const { guideline } = useGuideline(base.id);
    const [place, go] = useReviewPlace(base.div);
    const [me, setMe] = useState(() => ({ name: user?.displayName || readName().name || '', email: user?.email || readName().email || '' }));
    const [sent, setSent] = useState(0);
    useEffect(() => { try { localStorage.setItem(NAME_KEY, JSON.stringify(me)); } catch { /* private */ } }, [me]);

    // Usage: a reviewer's reading counts in the dashboard as "review link".
    useEffect(() => { setTrackContext({ guidelineId: base.id, entry: 'review', viewer: user ? { name: user.displayName || '' } : null, reviewer: me.name }); }, [base.id, user, me.name]);
    useEffect(() => { trackGuideline('review', { topic: '', topicTitle: '' }); }, []);
    useGuidelineSession(true, 'review link');

    // Each guideline's own sections: the neonatal book has its flowcharts,
    // calculators and charts; a protocol (IMNCI) its chart booklet and forms.
    const neonatal = isGuidelineBook(base.div);
    const rh = !!base.rhOnly;
    const tabs = rh ? [
        ['protocol', t('guidelines.sections.guideline', 'Interactive guideline')],
        ['forms', t('guidelines.sections.forms', 'Forms')],
        ['charts', t('rh.charts', 'Flow charts')],
        ['calc', t('guidelines.sections.calc', 'Calculators')],
    ] : neonatal ? [
        ['protocol', t('guidelines.sections.guideline', 'Interactive guideline')],
        ['forms', t('guidelines.sections.forms', 'Forms')],
        ['charts', t('guidelines.sections.decision', 'Flowchart decision support system')],
        ['calc', t('guidelines.sections.calc', 'Calculators')],
        ['plots', t('guidelines.sections.plots', 'Growth & bilirubin charts')],
    ] : [
        ['protocol', t('guidelines.sections.protocol', 'Interactive protocol')],
        ['forms', t('guidelines.sections.forms', 'Forms')],
    ];
    const sec = tabs.some(([k]) => k === place.sec) ? place.sec : 'protocol';

    return (
        <div className="mx-auto w-full max-w-6xl space-y-4 p-3 md:p-6" data-testid="pg-review">
            <div className="flex gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 sm:p-4">
                <GuidelineCover guideline={guideline} className="h-28 w-20 shrink-0 rounded-lg shadow" />
                <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-800">
                        {t('guidelines.review.copy', 'Review copy')} <StatusBadge guideline={guideline} />
                    </p>
                    <h1 className="text-lg font-bold leading-snug text-slate-900">{guideline.title}</h1>
                    {guideline.years && <p className="text-sm font-semibold text-teal-700">{guideline.years}</p>}
                    <p className="text-sm text-slate-700">{t('guidelines.review.how', 'Read any topic, then press “Comment / suggest” at the bottom of the screen. Select words first to quote them.')}</p>
                    {isDraft(guideline) && <p className="text-xs text-amber-800">{t('guidelines.review.draft_note', 'This guideline is a draft: it is shown to you for review only.')}</p>}
                </div>
            </div>
            <div className="flex flex-wrap gap-2" role="tablist">
                {tabs.map(([k, label]) => (
                    <button key={k} type="button" role="tab" aria-selected={sec === k} onClick={() => go({ sec: k })} data-tab={k}
                        className={`rounded-lg px-3 py-2 text-sm font-bold ${sec === k ? 'bg-sky-700 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-sky-50'}`}>{label}</button>
                ))}
            </div>
            <Suspense fallback={<Spinner />}>
                <div key={sec}>
                    {neonatal && ['protocol', 'forms', 'charts'].includes(sec) && <NeonatalGuideline place={{ ...place, sec }} go={go} />}
                    {neonatal && sec === 'calc' && <Calculators place={{ ...place, sec }} go={go} />}
                    {neonatal && sec === 'plots' && <Plotters place={{ ...place, sec }} go={go} />}
                    {rh && <RhGuideline place={{ ...place, div: base.div, sec }} go={go} />}
                    {!neonatal && !rh && sec === 'protocol' && <ImnciInteractive place={{ ...place, div: base.div, sec }} go={go} />}
                    {!neonatal && !rh && sec === 'forms' && <ImnciForms place={{ ...place, div: base.div, sec }} go={go} />}
                </div>
            </Suspense>
            <ReviewBox guideline={guideline} reviewKey={reviewKey} place={{ ...place, sec }} me={me} setMe={setMe} user={user} sent={sent} onSent={() => setSent((n) => n + 1)} />
        </div>
    );
}

/** What the reviewer is looking at: the topic the guideline last reported (guidelineTracking), in words. */
function placeLabel(place) {
    const ctx = trackContext();
    if (['protocol', 'forms', 'charts'].includes(place.sec) && ctx.topic) return { topic: ctx.topic, title: ctx.topicTitle || ctx.topic };
    if (place.sec === 'protocol') return { topic: '', title: 'Guideline (start / contents)' };
    if (place.sec === 'forms') return { topic: '', title: 'Forms' };
    if (place.sec === 'charts') return { topic: '', title: 'Flowcharts' };
    if (place.sec === 'calc') return { topic: '', title: `Calculators${place.part ? `: ${place.part}` : ''}` };
    return { topic: '', title: `Growth & bilirubin charts${place.part ? `: ${place.part}` : ''}` };
}

export function ReviewBox({ guideline, reviewKey = '', place, me, setMe, user = null, sent = 0, onSent }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [kind, setKind] = useState('comment');
    const [quote, setQuote] = useState('');
    const [text, setText] = useState('');
    const [suggestion, setSuggestion] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const [where, setWhere] = useState({ topic: '', title: '' });
    const start = () => {
        let sel = '';
        try { sel = String(window.getSelection?.() || '').trim().slice(0, 2000); } catch { /* none */ }
        setQuote(sel);
        setWhere(placeLabel(place));
        setMsg(null);
        setOpen(true);
    };
    const send = async () => {
        if (!text.trim() && !suggestion.trim()) { setMsg({ ok: false, text: t('guidelines.review.empty', 'Write your comment or suggestion first.') }); return; }
        if (!me.name.trim()) { setMsg({ ok: false, text: t('guidelines.review.name_needed', 'Write your name, so the editors know who sent it.') }); return; }
        setBusy(true); setMsg(null);
        try {
            const { addReviewComment } = await import('./guidelineData');
            await addReviewComment({
                guidelineId: guideline.id, key: reviewKey, kind, topic: where.topic, topicTitle: where.title,
                place: [place.sec, place.topic, place.part].filter(Boolean).join(' · '),
                quote, text, suggestion, name: me.name.trim(), email: me.email.trim(), uid: user?.uid || '',
            });
            trackGuideline('comment', { topic: where.topic, topicTitle: where.title, detail: kind });
            setText(''); setSuggestion(''); setQuote('');
            setMsg({ ok: true, text: t('guidelines.review.thanks', 'Thank you — sent to the guideline editors.') });
            onSent?.();
        } catch (e) {
            setMsg({ ok: false, text: e?.message || String(e) });
        } finally { setBusy(false); }
    };
    const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none';
    return (
        <>
            {!open && (
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={start} data-testid="pg-review-open"
                    className="fixed bottom-4 end-4 z-40 inline-flex items-center gap-2 rounded-full bg-amber-500 px-5 py-3 text-sm font-bold text-white shadow-xl hover:bg-amber-600">
                    <MessageSquarePlus size={20} /> {t('guidelines.review.button', 'Comment / suggest')}
                    {sent > 0 && <span className="rounded-full bg-white px-2 text-xs text-amber-700">{sent}</span>}
                </button>
            )}
            {open && (
                <div className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-slate-200 bg-white p-4 shadow-2xl sm:inset-x-auto sm:bottom-4 sm:end-4 sm:w-[26rem] sm:rounded-2xl sm:border" data-testid="pg-review-box">
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="font-bold text-slate-900">{t('guidelines.review.title', 'Your review')}</h2>
                        <button type="button" onClick={() => setOpen(false)} aria-label={t('common.close', 'Close')} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
                    </div>
                    <div className="space-y-3">
                        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm"><span className="font-semibold text-slate-700">{t('guidelines.review.about', 'About')}:</span> {where.title}</p>
                        <div className="grid grid-cols-2 gap-2" role="radiogroup">
                            {[['comment', MessageSquare, t('guidelines.dash.comment', 'Comment')], ['suggestion', Lightbulb, t('guidelines.review.suggest', 'Suggest a change')]].map(([k, Icon, label]) => (
                                <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} data-kind={k}
                                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-2 py-2 text-sm font-bold ${kind === k ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-slate-200 text-slate-700'}`}>
                                    <Icon size={16} /> {label}
                                </button>
                            ))}
                        </div>
                        <label className="block text-sm font-semibold text-slate-700">{t('guidelines.review.quote', 'Words it is about (optional)')}
                            <textarea rows={2} className={`${field} mt-1`} value={quote} onChange={(e) => setQuote(e.target.value)} placeholder={t('guidelines.review.quote_hint', 'Select words on the page before opening this box, or paste them here')} />
                        </label>
                        <label className="block text-sm font-semibold text-slate-700">{kind === 'suggestion' ? t('guidelines.review.why', 'Why (optional)') : t('guidelines.review.your_comment', 'Your comment')}
                            <textarea rows={3} className={`${field} mt-1`} value={text} onChange={(e) => setText(e.target.value)} data-field="text" />
                        </label>
                        {kind === 'suggestion' && (
                            <label className="block text-sm font-semibold text-slate-700">{t('guidelines.review.suggested_wording', 'Suggested wording')}
                                <textarea rows={3} className={`${field} mt-1`} value={suggestion} onChange={(e) => setSuggestion(e.target.value)} data-field="suggestion" />
                            </label>
                        )}
                        <div className="grid gap-2 sm:grid-cols-2">
                            <input className={field} value={me.name} onChange={(e) => setMe((m) => ({ ...m, name: e.target.value }))} placeholder={t('guidelines.review.name', 'Your name')} data-field="name" />
                            <input className={field} type="email" value={me.email} onChange={(e) => setMe((m) => ({ ...m, email: e.target.value }))} placeholder={t('guidelines.review.email', 'E-mail (optional)')} />
                        </div>
                        {msg && <p className={`flex items-center gap-1.5 text-sm font-semibold ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.ok && <CheckCircle2 size={16} />}{msg.text}</p>}
                        <button type="button" onClick={send} disabled={busy} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-50" data-testid="pg-review-send">
                            {busy && <Loader2 size={16} className="animate-spin" />} {t('guidelines.review.send_btn', 'Send to the editors')}
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
