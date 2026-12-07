import { describe, it, expect } from 'vitest';
import {
    AGE_GROUPS, BUILTIN_GUIDELINES, ageOfDivision, canOpen, guidelinesOfAge, newReviewKey, parseReviewPath, reviewPath, withSettings,
} from '../src/components/guidelines/guidelineCatalog';
import { readPlace, placePath } from '../src/components/guidelines/guidelinesModel';
import { dailyUse, duration, guidelineKpis, peopleTable, topicTable, commentCounts, filterComments } from '../src/components/guidelines/guidelineStats';

describe('guideline catalog', () => {
    it('has the three age groups and the neonatal guideline under Newborn', () => {
        expect(AGE_GROUPS.map((a) => a.key)).toEqual(['newborn', 'childhood', 'adolescent']);
        expect(guidelinesOfAge('newborn').map((g) => g.id)).toEqual(['ssn']);
        expect(ageOfDivision('Small & Sick Newborn')).toBe('newborn');
        expect(ageOfDivision('IMNCI')).toBe('childhood');
    });
    it('lays saved settings over the defaults and keeps drafts to editors and reviewers', () => {
        const g = withSettings(BUILTIN_GUIDELINES[0], { status: 'draft', editors: [{ name: 'Dr A', role: 'Chief editor' }, { name: ' ' }], description: 'New' });
        expect(g.status).toBe('draft');
        expect(g.editors).toEqual([{ name: 'Dr A', role: 'Chief editor' }]);
        expect(g.title).toBe(BUILTIN_GUIDELINES[0].title);
        expect(canOpen(g)).toBe(false);
        expect(canOpen(g, { canManage: true })).toBe(true);
        expect(canOpen(g, { reviewing: true })).toBe(true);
        expect(canOpen(withSettings(BUILTIN_GUIDELINES[0]))).toBe(true);
    });
    it('makes and reads review links', () => {
        const key = newReviewKey();
        expect(key).toMatch(/^[a-f0-9]{36}$/);
        const path = reviewPath('ssn', key);
        const [pathname, search] = path.split('?');
        expect(parseReviewPath(pathname, `?${search}`)).toEqual({ guidelineId: 'ssn', key });
        expect(parseReviewPath('/public/library', '')).toBeNull();
        expect(parseReviewPath('/public/guideline-review/ssn', '?k=<script>').key).toBe('');
    });
    it('keeps the age group in the address', () => {
        expect(readPlace('?age=newborn').age).toBe('newborn');
        expect(readPlace('?age=nope').age).toBe('');
        expect(placePath({ age: 'childhood' })).toBe('/protocols-guidelines?age=childhood');
        expect(readPlace('?div=Small+%26+Sick+Newborn&sec=dashboard').sec).toBe('dashboard');
    });
    // Settings and Dashboard work the same for every national guideline, IMNCI too;
    // a programme with no guideline has neither, and only the book has its charts.
    it('opens Settings and Dashboard for every guideline', () => {
        ['settings', 'dashboard'].forEach((sec) => {
            expect(readPlace(`?div=IMNCI&sec=${sec}`).sec).toBe(sec);
            expect(readPlace(`?div=Small+%26+Sick+Newborn&sec=${sec}`).sec).toBe(sec);
            expect(readPlace(`?div=Program+Management&sec=${sec}`).sec).toBe('');
        });
        expect(readPlace('?div=IMNCI&sec=calc').sec).toBe('');
    });
});

describe('guideline usage', () => {
    const at = (d) => ({ toMillis: () => Date.parse(d) });
    const a = { uid: 'u1', signedIn: true, name: 'Dr A', deviceId: 'd1' };
    const b = { uid: '', signedIn: false, deviceId: 'd2', entry: 'review', name: 'Rev B' };
    const events = [
        { ...a, type: 'open', at: at('2026-12-01T08:00:00Z') },
        { ...a, type: 'topic', topic: '1.3', topicTitle: '1.3 Resuscitation', at: at('2026-12-01T08:01:00Z') },
        { ...a, type: 'time', topic: '1.3', topicTitle: '1.3 Resuscitation', seconds: 600, last: true, at: at('2026-12-01T08:11:00Z') },
        { ...a, type: 'download', topic: '1.3', at: at('2026-12-01T08:12:00Z') },
        { ...b, type: 'topic', topic: '5.5', topicTitle: '5.5 Jaundice', at: at('2026-12-02T09:00:00Z') },
        { ...b, type: 'topic', topic: '1.3', topicTitle: '1.3 Resuscitation', at: at('2026-12-02T09:05:00Z') },
        { ...b, type: 'whatsapp', topic: '5.5', at: at('2026-12-02T09:06:00Z') },
        { ...b, type: 'time', topic: '5.5', seconds: 120, last: true, at: at('2026-12-02T09:07:00Z') },
    ];
    it('counts users, topics, downloads, WhatsApp and time', () => {
        const k = guidelineKpis(events);
        expect(k).toMatchObject({ users: 2, opens: 1, topics: 3, downloads: 1, whatsapp: 1, seconds: 720, avgSeconds: 360 });
        expect(duration(720)).toBe('12 min');
        expect(duration(3900)).toBe('1 h 5 min');
    });
    it('ranks topics and shows which topics each person opened', () => {
        const topics = topicTable(events);
        expect(topics[0]).toMatchObject({ topic: '1.3', count: 2, people: 2, seconds: 600, downloads: 1 });
        const people = peopleTable(events);
        expect(people[0]).toMatchObject({ who: 'Dr A', seconds: 600, downloads: 1 });
        expect(people[0].topicList).toEqual([expect.objectContaining({ topic: '1.3', count: 1, seconds: 600, downloads: 1 })]);
        expect(people[1].who).toBe('Rev B (review link)');
        expect(people[1].topicList.map((x) => x.topic)).toEqual(['5.5', '1.3']);
        expect(people[1].topicList[0]).toMatchObject({ seconds: 120, whatsapp: 1 });
    });
    it('gives the use per day', () => {
        const days = dailyUse(events, 7, Date.parse('2026-12-03T12:00:00Z'));
        expect(days.find((d) => d.day === '2026-12-01')).toMatchObject({ opens: 1, topics: 1, downloads: 1, minutes: 10 });
    });
    it('counts and filters review comments', () => {
        const list = [{ kind: 'comment', status: 'open', topic: '1.3', at: at('2026-12-01') }, { kind: 'suggestion', status: 'done', topic: '5.5', at: at('2026-12-02') }];
        expect(commentCounts(list)).toMatchObject({ all: 2, open: 1, done: 1, comment: 1, suggestion: 1 });
        expect(filterComments(list, { kind: 'suggestion' })).toHaveLength(1);
        expect(filterComments(list).map((c) => c.topic)).toEqual(['5.5', '1.3']);
    });
});


describe('childhood protocols and reference links', () => {
    it('lists IMNCI under Childhood as a guideline, with no fixed programme tiles', async () => {
        const { AGE_DIVISIONS: ages, guidelineOfDivision } = await import('../src/components/guidelines/guidelineCatalog');
        expect(guidelinesOfAge('childhood').map((g) => g.id)).toEqual(['imnci']);
        expect(ages.childhood).toEqual([]);
        expect(guidelineOfDivision('IMNCI').id).toBe('imnci');
        expect(guidelineOfDivision('ETAT')).toBeFalsy();
    });
    it('gives every reference of the neonatal guideline a link; those not found get searches, never a guess', async () => {
        const links = (await import('../src/components/guidelines/neonatal/referenceLinks.json')).default;
        const all = Object.values(links).flatMap((s) => Object.values(s).flatMap((b) => Object.values(b)));
        expect(all.length).toBeGreaterThan(300);
        all.forEach((l) => expect(l.url).toMatch(/^https?:\/\//));
        const search = all.filter((l) => l.kind === 'search');
        expect(search.length).toBeGreaterThan(0);
        search.forEach((l) => { expect(l.url).toContain('scholar.google.com'); expect(l.query).toBeTruthy(); });
        const sat = links['1.1']['1.1-123']['10'];
        expect(sat).toMatchObject({ kind: 'search' });
        expect(sat.query).toContain('Survive and thrive');
        const { searchLinks } = await import('../src/components/guidelines/neonatal/RefDetails');
        expect(searchLinks(sat).map((x) => x.key)).toEqual(['who', 'scholar', 'pubmed', 'google']);
        expect(searchLinks({ query: 'Weiner GM. Textbook of Neonatal Resuscitation' }).map((x) => x.key)).toEqual(['scholar', 'pubmed', 'google']);
    });
});
