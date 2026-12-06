// Guideline usage: what people do in a guideline, for its dashboard.
//
// Each action is one document in `guidelineEvents` (see guidelineStats.js for
// the shape). Recording never throws and never waits: an offline phone
// queues it. The page sets who and where once (setTrackContext); the actions
// deep inside (a PDF saved, a WhatsApp message) then only say what happened.
//
// Time of use is counted while the page is on the screen (not in another tab
// or with the phone locked), per topic, and sent when the topic changes, when
// the page is hidden or left, and every 5 minutes on a long read.
import { useEffect } from 'react';
import { db, auth } from '../../firebase';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { EVENTS } from './guidelineData';

const DEVICE_KEY = 'chLibraryDeviceId'; // the same anonymous device id as the library
const str = (v, n = 200) => String(v ?? '').slice(0, n);

function deviceId() {
    try {
        let id = localStorage.getItem(DEVICE_KEY);
        if (!id) {
            id = (crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`).slice(0, 40);
            localStorage.setItem(DEVICE_KEY, id);
        }
        return id;
    } catch {
        return 'no-storage';
    }
}

function platform() {
    try {
        const p = Capacitor.getPlatform();
        if (p === 'android') return 'Android app';
        if (p === 'ios') return 'iPhone app';
    } catch { /* web */ }
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    if (/Android/i.test(ua)) return 'Android browser';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iPhone browser';
    return 'Computer browser';
}

// Who and where: { guidelineId, viewer: { name, role, state, locality }, entry: 'app' | 'review', reviewer: name }
let ctx = { guidelineId: '', viewer: null, entry: 'app', reviewer: '', topic: '', topicTitle: '' };
export function setTrackContext(next) { ctx = { ...ctx, ...next }; }
export const trackContext = () => ctx;

/** Records one action. `type`: open, topic, download, whatsapp, share, review, time. */
// Free plan: every action is one database write (20,000 a day free), so
// repeats that add nothing are not written: the guideline opened again on the
// same device within 30 minutes (a reload, back and forth) is one visit, the
// same topic opened again within 10 minutes is one reading, and less than 5
// seconds on a topic (scrolling past) is not time of use.
export const REPEAT_MS = { open: 30 * 60 * 1000, topic: 10 * 60 * 1000 };
export const MIN_SECONDS = 5;
const RECENT_KEY = 'pgGuidelineRecent';
/** True when the same action was recorded on this device a moment ago (and notes it if not). */
export function isRepeat(type, guidelineId, topic = '', at = Date.now(), storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    const window_ = REPEAT_MS[type];
    if (!window_ || !storage) return false;
    try {
        const recent = JSON.parse(storage.getItem(RECENT_KEY) || '{}') || {};
        const key = `${type}|${guidelineId}|${topic}`;
        if (recent[key] && at - recent[key] < window_) return true;
        recent[key] = at;
        // Keep the list short: drop what is past every window.
        Object.keys(recent).forEach((k) => { if (at - recent[k] > REPEAT_MS.open) delete recent[k]; });
        storage.setItem(RECENT_KEY, JSON.stringify(recent));
    } catch { /* not kept: recorded */ }
    return false;
}

export function trackGuideline(type, { topic, topicTitle, detail = '', seconds = 0, last = false } = {}) {
    try {
        if (!ctx.guidelineId || typeof window === 'undefined') return;
        if (type === 'time' && seconds < MIN_SECONDS) return;
        if (isRepeat(type, ctx.guidelineId, String(topic ?? ctx.topic ?? ''))) return;
        const user = auth?.currentUser || null;
        const signedIn = !!user;
        const v = ctx.viewer || {};
        const event = {
            type,
            guidelineId: str(ctx.guidelineId, 64),
            topic: str(topic ?? ctx.topic, 40),
            topicTitle: str(topicTitle ?? ctx.topicTitle, 300),
            detail: str(detail, 200),
            seconds: Math.max(0, Math.min(86400, Math.round(Number(seconds) || 0))),
            last: !!last,
            at: serverTimestamp(),
            deviceId: deviceId(),
            signedIn,
            uid: signedIn ? str(user.uid, 128) : '',
            email: signedIn ? str(user.email || '') : '',
            name: signedIn ? str(v.name || user.displayName || '') : str(ctx.reviewer || ''),
            role: signedIn ? str(v.role, 60) : '',
            state: signedIn ? str(v.state, 300) : '',
            locality: signedIn ? str(v.locality, 300) : '',
            entry: ctx.entry === 'review' ? 'review' : 'app',
            platform: platform(),
        };
        addDoc(collection(db, EVENTS), event).catch((e) => console.warn('[guideline] event not saved:', e?.message));
    } catch (e) {
        console.warn('[guideline] event not recorded:', e?.message);
    }
}

// ---- Time of use ---------------------------------------------------------------
let shownSince = 0;      // when the page last came on the screen (0: hidden)
let banked = 0;          // ms shown since the last 'time' event
let timeTopic = { topic: '', topicTitle: '' };

const now = () => Date.now();
function take() {
    const ms = banked + (shownSince ? now() - shownSince : 0);
    banked = 0;
    if (shownSince) shownSince = now();
    return ms;
}
function flush(last = false) {
    const ms = take();
    if (ms >= MIN_SECONDS * 1000) trackGuideline('time', { ...timeTopic, seconds: ms / 1000, last });
}

/** Moves the clock to another topic (what was read so far goes to the one before). */
export function timeTopicChanged(topic = '', topicTitle = '') {
    if (topic === timeTopic.topic) { timeTopic.topicTitle = topicTitle || timeTopic.topicTitle; return; }
    flush();
    timeTopic = { topic, topicTitle };
    setTrackContext({ topic, topicTitle });
}

/**
 * Counts the time a guideline is on the screen while the calling page is
 * mounted, and records that it was opened. `active` false does nothing.
 */
export function useGuidelineSession(active, openDetail = '') {
    useEffect(() => {
        if (!active || typeof document === 'undefined') return undefined;
        trackGuideline('open', { topic: '', topicTitle: '', detail: openDetail });
        shownSince = document.visibilityState === 'hidden' ? 0 : now();
        banked = 0;
        const onVis = () => {
            if (document.visibilityState === 'hidden') {
                if (shownSince) banked += now() - shownSince;
                shownSince = 0;
                flush(true);
            } else if (!shownSince) shownSince = now();
        };
        const onLeave = () => flush(true);
        const timer = setInterval(() => flush(), 5 * 60 * 1000);
        document.addEventListener('visibilitychange', onVis);
        window.addEventListener('pagehide', onLeave);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVis);
            window.removeEventListener('pagehide', onLeave);
            flush(true);
            shownSince = 0;
            timeTopic = { topic: '', topicTitle: '' };
        };
    }, [active, openDetail]);
}
