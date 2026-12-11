import { describe, it, expect } from 'vitest';
import {
    canManageWebinars, splitSessions, nextSession, seriesCounts, mergeSeries,
    validateSeries, validateSession, newSessionId, newSeriesId, seriesRecord, todayInSudan,
} from '../src/components/webinars/webinarModel';
import { SEED_SERIES, NGIA_SERIES_ID } from '../src/components/webinars/webinarSeed';
import { MODULES } from '../src/components/moduleRegistry';

const ngia = SEED_SERIES.find((s) => s.id === NGIA_SERIES_ID);

describe('webinars module', () => {
    it('is a home tile everyone signed in can open; federal managers edit it', () => {
        const mod = MODULES.find((m) => m.view === 'webinars');
        expect(mod).toBeTruthy();
        expect(mod.defaultAccess({})).toBe(true);
        expect(mod.editDefault({ canUseFederalManagerAdvancedFeatures: true })).toBe(true);
        expect(mod.editDefault({ canViewCourse: true })).toBe(false);
        expect(canManageWebinars({ modulesEdit: { webinars: true } })).toBe(true);
        expect(canManageWebinars({ modules: { webinars: true } })).toBe(false);
        expect(canManageWebinars(null)).toBe(false);
    });

    it('starts with the Neonatal Guidelines in Action series', () => {
        expect(ngia.title).toBe('Neonatal Guidelines in Action');
        expect(ngia.sessions).toHaveLength(12);
        const ids = new Set(ngia.sessions.map((s) => s.id));
        expect(ids.size).toBe(12);
        ngia.sessions.forEach((s) => expect(validateSession(s)).toEqual({}));
        expect(validateSeries(ngia)).toEqual({});
        expect(ngia.sessions[0]).toMatchObject({ date: '2026-08-14', speaker: 'Prof Eisa Osman' });
    });

    it('splits sessions into upcoming (soonest first) and past (newest first)', () => {
        const sessions = [{ id: 'a', date: '2026-12-04' }, { id: 'b', date: '2026-12-18' }, { id: 'c', date: '2026-12-11' }, { id: 'd', date: '2026-08-14' }];
        const { upcoming, past } = splitSessions(sessions, '2026-12-11');
        expect(upcoming.map((s) => s.id)).toEqual(['c', 'b']);
        expect(past.map((s) => s.id)).toEqual(['a', 'd']);
        expect(nextSession({ sessions }, '2026-12-11').id).toBe('c');
        expect(seriesCounts({ sessions: [{ date: '2026-01-01', recordingUrl: 'https://youtu.be/x' }, { date: '2026-01-08' }] }, '2026-12-11'))
            .toEqual({ sessions: 2, upcoming: 0, past: 2, recordings: 1 });
    });

    it('gives today in Sudan time', () => {
        expect(todayInSudan(new Date('2026-12-10T22:30:00Z'))).toBe('2026-12-11');
    });

    it('lets a saved copy replace the built-in series and hides a removed one', () => {
        const saved = [{ id: NGIA_SERIES_ID, title: 'Edited', sessions: [] }, { id: 'kmc', title: 'KMC talks', order: 5 }];
        const list = mergeSeries(saved);
        expect(list.map((s) => s.title)).toEqual(['Edited', 'KMC talks']);
        expect(list[0]).toMatchObject({ builtIn: true, saved: true, schedule: ngia.schedule });
        expect(mergeSeries([{ id: NGIA_SERIES_ID, deleted: true }])).toEqual([]);
        expect(mergeSeries([])[0]).toMatchObject({ id: NGIA_SERIES_ID, builtIn: true, saved: false });
    });

    it('checks the forms', () => {
        expect(validateSeries({ title: ' ' })).toEqual({ title: 'title_required' });
        expect(validateSeries({ title: 'X', registrationUrl: 'javascript:alert(1)' })).toEqual({ registrationUrl: 'link_invalid' });
        expect(validateSession({ topic: '', date: '14/08/2026', time: '7pm', recordingUrl: 'ftp://x', joinUrl: 'nope' }))
            .toEqual({ topic: 'topic_required', date: 'date_required', time: 'time_invalid', recordingUrl: 'link_invalid', joinUrl: 'link_invalid' });
        expect(validateSession({ topic: 'Sepsis', date: '2026-12-18', time: '19:00', recordingUrl: 'https://youtu.be/abc' })).toEqual({});
    });

    it('makes unique ids and stores only the series fields', () => {
        expect(newSessionId([{ id: 's2026-12-18' }], '2026-12-18')).toBe('s2026-12-18-2');
        expect(newSeriesId('KMC: Talks!', [{ id: 'kmc-talks' }])).toBe('kmc-talks-2');
        const rec = seriesRecord({ title: 'T', builtIn: true, saved: true, format: [' a ', ''], sessions: [{ id: 's1', topic: ' X ', recording: 'maybe' }] });
        expect(rec).not.toHaveProperty('builtIn');
        expect(rec.format).toEqual(['a']);
        expect(rec.sessions[0]).toMatchObject({ topic: 'X', recording: '' });
    });
});
