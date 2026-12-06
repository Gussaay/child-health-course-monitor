import { describe, it, expect } from 'vitest';
import {
    daysBetween, mergePersonMonth, personDocId, personParts, summariseDay, usageFromSummaries, withRawEvents,
} from '../src/components/guidelines/guidelineSummary';
import { guidelineKpis, topicTable, peopleTable } from '../src/components/guidelines/guidelineStats';

const at = (d) => ({ toMillis: () => Date.parse(d) });
const A = { uid: 'u1', signedIn: true, name: 'Dr A', deviceId: 'd1', state: 'Khartoum', guidelineId: 'ssn' };
const B = { uid: '', signedIn: false, deviceId: 'd2', state: 'Gezira', guidelineId: 'ssn' };
const events = [
    { ...A, type: 'open', at: at('2026-12-01T08:00:00Z') },
    { ...A, type: 'topic', topic: '1.3', topicTitle: '1.3 Resuscitation', at: at('2026-12-01T08:01:00Z') },
    { ...A, type: 'time', topic: '1.3', seconds: 600, last: true, at: at('2026-12-01T08:11:00Z') },
    { ...A, type: 'download', topic: '1.3', at: at('2026-12-01T08:12:00Z') },
    { ...B, type: 'open', at: at('2026-12-02T09:00:00Z') },
    { ...B, type: 'topic', topic: '5.5', topicTitle: '5.5 Jaundice', at: at('2026-12-02T09:00:30Z') },
    { ...B, type: 'topic', topic: '1.3', topicTitle: '1.3 Resuscitation', at: at('2026-12-02T09:05:00Z') },
    { ...B, type: 'whatsapp', topic: '5.5', at: at('2026-12-02T09:06:00Z') },
    { ...B, type: 'time', topic: '5.5', seconds: 120, last: true, at: at('2026-12-02T09:07:00Z') },
    { ...A, type: 'topic', topic: '5.5', topicTitle: '5.5 Jaundice', at: at('2026-12-02T10:00:00Z') },
    { ...A, type: 'share', at: at('2026-12-02T10:01:00Z') },
];
// What the night would store, for the two days.
function night(list) {
    const day1 = list.filter((e) => e.at.toMillis() < Date.parse('2026-12-02'));
    const day2 = list.filter((e) => e.at.toMillis() >= Date.parse('2026-12-02'));
    const people = new Map();
    [['2026-12-01', day1], ['2026-12-02', day2]].forEach(([day, l]) => personParts(l, day).forEach((part) => {
        const id = personDocId('ssn', '2026-12', part.key);
        const merged = mergePersonMonth(people.get(id) || null, part, 'ssn', '2026-12');
        if (merged) people.set(id, merged);
    }));
    return { days: [summariseDay(day1, 'ssn', '2026-12-01'), summariseDay(day2, 'ssn', '2026-12-02')], people: [...people.values()] };
}

describe('nightly guideline summary', () => {
    it('adds up a day: totals, users, topics and states', () => {
        const d = summariseDay(events.slice(4), 'ssn', '2026-12-02');
        expect(d).toMatchObject({ guidelineId: 'ssn', day: '2026-12-02', opens: 1, topics: 3, whatsapp: 1, shares: 1, seconds: 120, sessions: 1, users: 2, events: 7 });
        expect(d.byTopic[0]).toMatchObject({ topic: '5.5', count: 2, people: 2, whatsapp: 1, seconds: 120 });
        expect(d.byState.map((s) => s.state).sort()).toEqual(['Gezira', 'Khartoum']);
    });
    it('keeps a person\'s month and never adds the same day twice', () => {
        const [part] = personParts(events.slice(0, 4), '2026-12-01');
        const once = mergePersonMonth(null, part, 'ssn', '2026-12');
        expect(once).toMatchObject({ who: 'Dr A', opens: 1, topics: 1, downloads: 1, seconds: 600 });
        expect(once.byTopic).toEqual([expect.objectContaining({ topic: '1.3', count: 1, seconds: 600, downloads: 1 })]);
        expect(mergePersonMonth(once, part, 'ssn', '2026-12')).toBeNull();
    });
    it('gives the dashboard the same numbers as reading every action', () => {
        const fromSummary = usageFromSummaries(night(events), { fromDay: '2026-12-01', toDay: '2026-12-02', today: '2026-12-02', chartDays: 7 });
        const k = guidelineKpis(events);
        expect(fromSummary.kpis).toEqual({ users: k.users, opens: k.opens, topics: k.topics, downloads: k.downloads, whatsapp: k.whatsapp, shares: k.shares, seconds: k.seconds, avgSeconds: k.avgSeconds });
        expect(fromSummary.topics).toEqual(topicTable(events));
        const people = peopleTable(events);
        expect(fromSummary.people.map((p) => [p.who, p.seconds, p.topics, p.downloads, p.whatsapp, p.shares]))
            .toEqual(people.map((p) => [p.who, p.seconds, p.topics, p.downloads, p.whatsapp, p.shares]));
        expect(fromSummary.people[0].topicList.map((x) => [x.topic, x.count, x.seconds])).toEqual(people[0].topicList.map((x) => [x.topic, x.count, x.seconds]));
        expect(fromSummary.daily.find((d) => d.day === '2026-12-01')).toMatchObject({ opens: 1, topics: 1, downloads: 1, minutes: 10 });
        expect(fromSummary.daily).toHaveLength(2);
    });
    it('lays today\'s raw actions over the summarised days', () => {
        const stored = night(events.slice(0, 4)); // only 1 December was summarised
        const both = withRawEvents({ days: stored.days.slice(0, 1), people: stored.people }, events.slice(4));
        const u = usageFromSummaries(both, { fromDay: '2026-12-01', today: '2026-12-02' });
        expect(u.kpis).toMatchObject(guidelineKpis(events));
        expect(u.people.find((p) => p.who === 'Dr A').topicList.map((x) => x.topic).sort()).toEqual(['1.3', '5.5']);
    });
    it('keeps only the people and days of the period', () => {
        const u = usageFromSummaries(night(events), { fromDay: '2026-12-02', today: '2026-12-02' });
        expect(u.kpis).toMatchObject({ opens: 1, downloads: 0, users: 2 });
        expect(u.people.find((p) => p.who === 'Dr A')).toMatchObject({ seconds: 0, topics: 1, shares: 1 });
        expect(daysBetween('2026-11-30', '2026-12-02')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
    });
});
