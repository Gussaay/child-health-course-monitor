import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import {
    toSeconds, timeLabel, recordingAtTime, splitTimes, GUIDES, guideFor, canSeeGuide,
} from '../src/components/webinars/webinarGuides';
import { GUIDE_INDEX, hasVisibleGuide } from '../src/components/webinars/webinarModel';
import { SEED_SERIES, NGIA_SERIES_ID } from '../src/components/webinars/webinarSeed';

const require = createRequire(import.meta.url);
const { loadTranscript, piecesAsPages, SESSION_ID } = require('../functions/webinarText.js');

const ngia = SEED_SERIES.find((s) => s.id === NGIA_SERIES_ID);

const walk = (nodes, out = []) => {
    nodes.forEach((n) => { out.push(n); walk(n.children || [], out); });
    return out;
};

describe('webinar session guides', () => {
    it('reads and writes session times', () => {
        expect(toSeconds('12:05')).toBe(725);
        expect(toSeconds('1:02:03')).toBe(3723);
        expect(timeLabel(725)).toBe('12:05');
        expect(timeLabel(3723)).toBe('1:02:03');
        expect(splitTimes('Look (12:05) and [1:02:03].')).toEqual([
            { text: 'Look ' }, { time: 725, text: '12:05' }, { text: ' and ' }, { time: 3723, text: '1:02:03' }, { text: '.' },
        ]);
    });

    it('links a time only for YouTube recordings', () => {
        expect(recordingAtTime('https://www.youtube.com/watch?v=abc123', 725)).toContain('t=725');
        expect(recordingAtTime('https://youtu.be/abc123', 60)).toContain('t=60');
        expect(recordingAtTime('https://drive.google.com/file/d/x/view', 60)).toBe('');
        expect(recordingAtTime('', 60)).toBe('');
    });

    it('has one guide per indexed session, for real sessions, matching review state', () => {
        const ids = new Set(ngia.sessions.map((s) => s.id));
        expect(Object.keys(GUIDES).sort()).toEqual(Object.keys(GUIDE_INDEX).sort());
        Object.entries(GUIDES).forEach(([id, g]) => {
            expect(ids.has(id)).toBe(true);
            expect(GUIDE_INDEX[id].reviewed).toBe(g.reviewed);
            expect(g.map.length).toBeGreaterThan(0);
            expect(g.summary.length).toBeGreaterThan(0);
        });
    });

    it('keeps every time inside the session transcript', () => {
        Object.entries(GUIDES).forEach(([id, g]) => {
            const pieces = loadTranscript(id)?.pieces;
            expect(pieces && pieces.length).toBeTruthy();
            const end = pieces[pieces.length - 1].t + 600;
            walk(g.map).forEach((n) => { expect(n.t).toBeGreaterThanOrEqual(0); expect(n.t).toBeLessThanOrEqual(end); expect(n.title).toBeTruthy(); });
            g.summary.forEach((s) => {
                expect(s.t).toBeLessThanOrEqual(end);
                s.points.forEach((p) => splitTimes(p).filter((x) => x.time !== undefined).forEach((x) => expect(x.time).toBeLessThanOrEqual(end)));
            });
        });
    });

    it('shows draft guides only to webinar managers', () => {
        const id = Object.keys(GUIDES)[0];
        expect(guideFor(id).reviewed).toBe(false);
        expect(canSeeGuide(guideFor(id), false)).toBe(false);
        expect(canSeeGuide(guideFor(id), true)).toBe(true);
        expect(canSeeGuide(guideFor('s1999-01-01'), true)).toBe(false);
        expect(hasVisibleGuide(id, false)).toBe(false);
        expect(hasVisibleGuide(id, true)).toBe(true);
        expect(hasVisibleGuide('s1999-01-01', true)).toBe(false);
    });
});

describe('webinar transcripts for the Ask chat', () => {
    it('accepts only session ids', () => {
        expect(SESSION_ID.test('s2026-10-09')).toBe(true);
        expect(SESSION_ID.test('../secrets')).toBe(false);
        expect(loadTranscript('../package')).toBeNull();
        expect(loadTranscript('s1999-01-01')).toBeNull();
    });

    it('turns transcript pieces into timed pages', () => {
        const pages = piecesAsPages(loadTranscript('s2026-10-09'));
        expect(pages.length).toBeGreaterThan(10);
        expect(pages[0]).toMatchObject({ page: null });
        expect(pages[0].title).toMatch(/^\d+:\d\d/);
        expect(pages.every((p, i) => i === 0 || p.t >= pages[i - 1].t)).toBe(true);
    });
});
