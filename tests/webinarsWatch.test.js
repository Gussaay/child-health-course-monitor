import { describe, it, expect } from 'vitest';
import {
    youtubeIdOf, recordingsOf, clockTime, lengthLabel, markSeen, seenShare, blocksFromHex, blocksToHex, mergeViews,
    resumePoint, progressShare, videoMetrics, commentError, threadComments, seriesRecord, viewDocId, BLOCK_SEC,
} from '../src/components/webinars/webinarModel';
import { placeFromSearch, searchForPlace, placeUp, placeDepth } from '../src/components/webinars/webinarPlace';
import { SEED_SERIES } from '../src/components/webinars/webinarSeed';

describe('webinar recordings', () => {
    it('reads the YouTube id from every kind of link', () => {
        expect(youtubeIdOf('https://www.youtube.com/watch?v=zaJ4CtBsB2k')).toBe('zaJ4CtBsB2k');
        expect(youtubeIdOf('https://youtu.be/-tn9wfH9Lgc?t=30')).toBe('-tn9wfH9Lgc');
        expect(youtubeIdOf('https://www.youtube.com/live/rplJJXQCsGU?si=x')).toBe('rplJJXQCsGU');
        expect(youtubeIdOf('https://m.youtube.com/embed/abcdefghijk')).toBe('abcdefghijk');
        expect(youtubeIdOf('https://drive.google.com/file/d/x')).toBeNull();
        expect(youtubeIdOf('not a link')).toBeNull();
    });

    it('lists the recordings of the seed series, newest first, each with a length', () => {
        const recs = recordingsOf(SEED_SERIES[0], '2026-12-15');
        expect(recs).toHaveLength(12);
        expect(recs[0]).toMatchObject({ id: 's2026-12-11', videoId: 'fsxZFpD1dSE', duration: 13393 });
        recs.forEach((r) => { expect(r.videoId).toBeTruthy(); expect(r.duration).toBeGreaterThan(0); });
    });

    it('formats times and lengths', () => {
        expect(clockTime(65)).toBe('1:05');
        expect(clockTime(13393)).toBe('3:43:13');
        expect(lengthLabel(1461)).toBe('24 min');
        expect(lengthLabel(7964)).toBe('2 h 13 min');
    });

    it('keeps a session length when the series is saved', () => {
        expect(seriesRecord({ sessions: [{ id: 'a', duration: 61.4 }, { id: 'b' }] }).sessions.map((s) => s.duration)).toEqual([61, undefined]);
    });
});

describe('viewing records', () => {
    it('marks the parts seen once, however often they are replayed', () => {
        let seen = markSeen('', 0, 95); // blocks 0..3
        seen = markSeen(seen, 10, 40); // again
        expect(blocksFromHex(seen).filter(Boolean)).toHaveLength(4);
        expect(seenShare(seen, 10 * BLOCK_SEC)).toBeCloseTo(0.4);
        expect(blocksToHex(blocksFromHex(seen))).toBe(seen);
        expect(seenShare(markSeen('', 0, 600), 600)).toBe(1);
    });

    it('merges the device copy and the saved copy', () => {
        const a = { uid: 'u', position: 100, lastAtMs: 10, firstAtMs: 5, watchedSec: 100, visits: 1, seen: markSeen('', 0, 100), duration: 600 };
        const b = { uid: 'u', position: 300, lastAtMs: 20, firstAtMs: 3, watchedSec: 50, visits: 2, seen: markSeen('', 200, 300), duration: 600 };
        const m = mergeViews(a, b);
        expect(m).toMatchObject({ position: 300, lastAtMs: 20, firstAtMs: 3, watchedSec: 100, visits: 2 });
        expect(seenShare(m.seen, 600)).toBeCloseTo(9 / 20);
    });

    it('picks up where the person stopped, or from the start near the end', () => {
        expect(resumePoint({ position: 754.6, duration: 7000 })).toBe(754);
        expect(resumePoint({ position: 8, duration: 7000 })).toBe(0);
        expect(resumePoint({ position: 6990, duration: 7000 })).toBe(0);
        expect(progressShare({ finished: true })).toBe(1);
        expect(progressShare({ position: 300, duration: 600, seen: '' })).toBe(0.5);
    });

    it('gives each person one record per recording', () => {
        expect(viewDocId('ngia', 's2026-12-11', 'uid1')).toBe('ngia__s2026-12-11__uid1');
    });
});

describe('dashboard numbers', () => {
    it('adds up viewers, watch time, part seen, finishers and retention', () => {
        const dur = 4 * BLOCK_SEC;
        const views = [
            { uid: 'a', name: 'A', watchedSec: 120, visits: 2, seen: markSeen('', 0, dur - 1), lastAtMs: 2 },
            { uid: 'b', name: 'B', watchedSec: 30, visits: 1, seen: markSeen('', 0, 29), lastAtMs: 5 },
        ];
        const m = videoMetrics(views, dur);
        expect(m).toMatchObject({ viewers: 2, visits: 3, watchedSec: 150, avgWatchedSec: 75, finished: 1, finishRate: 0.5, lastAtMs: 5 });
        expect(m.avgShare).toBeCloseTo((1 + 0.25) / 2);
        expect(m.retention).toEqual([1, 0.5, 0.5, 0.5]);
        expect(m.people.map((p) => p.uid)).toEqual(['a', 'b']);
        expect(videoMetrics([], 600)).toMatchObject({ viewers: 0, avgShare: 0, retention: new Array(20).fill(0) });
    });
});

describe('comments', () => {
    it('checks the text and threads replies under their comment', () => {
        expect(commentError(' ')).toBe('comment_empty');
        expect(commentError('x'.repeat(2001))).toBe('comment_long');
        expect(commentError('Good session')).toBe('');
        const th = threadComments([
            { id: '1', createdAtMs: 1 }, { id: '2', createdAtMs: 5 },
            { id: 'r2', parentId: '1', createdAtMs: 9 }, { id: 'r1', parentId: '1', createdAtMs: 3 },
        ]);
        expect(th.map((c) => c.id)).toEqual(['2', '1']);
        expect(th[1].replies.map((r) => r.id)).toEqual(['r1', 'r2']);
    });
});

describe('webinar page address', () => {
    it('reads and writes series, recording, tab and dashboard', () => {
        expect(placeFromSearch('?ws=ngia&wv=s1&wt=95')).toMatchObject({ series: 'ngia', watch: 's1', at: 95 });
        expect(placeFromSearch('?wv=s1')).toMatchObject({ series: null, watch: null });
        expect(placeFromSearch('?ws=ngia&wtab=bogus').tab).toBe('recordings');
        expect(placeFromSearch('?ws=ngia&wtab=about&wi=s1').insight).toBeNull();
        expect(searchForPlace({ series: 'ngia', watch: 's1', at: 95, tab: 'recordings' }, 'other=1')).toBe('other=1&ws=ngia&wv=s1&wt=95');
        expect(searchForPlace({ series: 'ngia', tab: 'insights', insight: 's1' })).toBe('ws=ngia&wtab=insights&wi=s1');
        expect(searchForPlace({ series: null }, 'ws=x&wv=y')).toBe('');
        const p = placeFromSearch('?ws=ngia&wv=s1');
        expect(placeDepth(p)).toBe(2);
        expect(placeUp(p)).toMatchObject({ series: 'ngia', watch: null });
        expect(placeDepth(placeUp(placeUp(p)))).toBe(0);
    });
});
