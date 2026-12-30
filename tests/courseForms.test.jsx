// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import i18n from '../src/i18n';

const store = vi.hoisted(() => ({ docs: [], down: false, refuse: false }));
vi.mock('../src/data.js', async (orig) => ({
    ...(await orig()),
    listCourseForms: async () => { if (store.down) throw new Error('offline'); return structuredClone(store.docs); },
    writeCourseForm: async (id, data) => {
        const old = store.docs.find((d) => d.id === id);
        if (store.refuse || data.rev !== (old?.rev || 0) + 1) throw Object.assign(new Error('no'), { code: 'permission-denied' });
        store.docs = [...store.docs.filter((d) => d.id !== id), { id, ...structuredClone(data) }];
    },
}));
vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../src/components/dialogs', async (orig) => ({ ...(await orig()), confirmDialog: async () => true, notify: () => {} }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const F = await import('../src/utils/courseForms.js');
const { monitoringList, emoncChecklist, STANDARD_LISTS } = await import('../src/utils/monitoringLists.js');
const { COURSE_FORMS } = await import('../src/utils/courseFormCatalogue.js');
const T = await import('../src/components/CourseTestForm.jsx');
const { SKILLS_ETAT } = await import('../src/components/constants.js');
const { loadCourseForms, saveCourseForm } = await import('../src/hooks/useCourseForms.jsx');
const { default: Editor } = await import('../src/components/CourseFormsEditor.jsx');

const use = (id, entries) => F.setCourseForms([{ id, entries, rev: 1 }]);
beforeEach(async () => { await i18n.changeLanguage('en'); store.docs = []; store.down = false; store.refuse = false; F.setCourseForms([]); });

describe('the standard lists', () => {
    it('each can be saved unchanged, keeping every id and key', () => {
        expect(new Set(COURSE_FORMS.map((f) => f.id)).size).toBe(COURSE_FORMS.length);
        for (const f of COURSE_FORMS) {
            if (f.type === 'test') {
                const clean = F.cleanQuestions(f.standard);
                expect(clean.map((q) => [q.id, q.correctAnswer]), f.id).toEqual(f.standard.map((q) => [q.id, q.correctAnswer]));
            } else {
                const clean = F.cleanGroups(f.standard);
                expect(clean.map((g) => [g.key, g.items.map((i) => i.key)]), f.id).toEqual(f.standard.map((g) => [g.key, g.items.map((i) => i.key)]));
            }
            expect(JSON.stringify(f.standard).length, f.id).toBeLessThan(500000);
        }
    });
    it('are used exactly as before while nothing is changed', () => {
        expect(F.questionSet('test_IMNCI', T.IMNCI_TEST_QUESTIONS).visible).toBe(T.IMNCI_TEST_QUESTIONS);
        const [part1, part2] = T.getTestSections('EmONC', 'Emergency Maternal Care');
        expect(part1.questions).toBe(T.EMONC_MATERNAL_QUESTIONS);
        expect(part2.questions).toBe(T.EENC_TEST_QUESTIONS);
        expect(monitoringList('obs_ETAT').map((g) => [g.key, g.items.map((i) => i.key)])).toEqual(Object.entries(SKILLS_ETAT));
    });
    it('the EmONC monitors store an EENC group by its name, as they always did', () => {
        const [skills, labels] = STANDARD_LISTS.obs_EENC_breathing;
        expect(emoncChecklist('NEONATAL', 'eenc_breathing', {}).map((g) => g.key)).toEqual(Object.keys(skills).map((k) => labels[k]));
    });
});

describe('an edited test', () => {
    const q = (id, extra) => ({ id, text: `Question ${id}`, type: 'mc', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctAnswer: 'a', hidden: false, ...extra });
    const edited = () => [...F.cleanQuestions(T.EENC_TEST_QUESTIONS).map((x) => (x.id === 'q2' ? { ...x, hidden: true } : x)), q('q_new')];

    it('is numbered without gaps, and part 1 goes on from it', () => {
        use('test_EENC', edited());
        const [newborn, eenc] = T.getTestSections('EmONC', 'Emergency Newborn Care');
        expect(eenc.questions).toHaveLength(12);
        expect(eenc.questions.map((x) => parseInt(x.text, 10))).toEqual([...Array(12).keys()].map((n) => n + 1));
        expect(newborn.questions[0].text).toMatch(/^13\. /);
        use('test_EENC', edited().slice(0, 10));
        expect(T.getTestSections('EmONC', 'Emergency Newborn Care')[0].questions[0].text).toMatch(/^10\. /);
    });
    it('does not change what older results are counted over', () => {
        const answers = Object.fromEntries(T.EENC_TEST_QUESTIONS.map((x) => [x.id, x.correctAnswer]));
        expect(T.scoreEencOnly(answers)).toMatchObject({ score: 12, total: 12 });
        use('test_EENC', edited());
        expect(T.scoreEencOnly(answers)).toMatchObject({ score: 12, total: 12 });
        const { q2, ...rest } = answers; void q2;
        expect(T.scoreEencOnly({ ...rest, q_new: 'b' })).toMatchObject({ score: 11, total: 12 });
    });
    it('is refused when it could not be marked', () => {
        const code = (list) => { try { F.cleanQuestions(list); return null; } catch (e) { return e.code; } };
        expect(code([q('x', { correctAnswer: '' })])).toBe('no_answer');
        expect(code([q('x', { text: ' 3. ' })])).toBe('empty_question');
        expect(code([q('x', { options: [{ id: 'a', text: 'A' }] })])).toBe('options');
        expect(code([q('x', { hidden: true })])).toBe('none_left');
        expect(code([{ id: 'o', type: 'open', text: 'Why', lines: '0' }])).toBe('lines');
    });
    it('going back to the standard list keeps added questions as removed', () => {
        const back = F.backToStandard('test', T.EENC_TEST_QUESTIONS, edited());
        expect(back.filter((x) => !x.hidden)).toHaveLength(12);
        expect(back.at(-1)).toMatchObject({ id: 'q_new', hidden: true });
    });
});

describe('an edited checklist', () => {
    it('keeps the key when reworded, and gives a new item a key nobody has', () => {
        const [group, ...rest] = F.standardGroups({ g: ['Wash hands', 'Dry baby'], h: ['Weigh'] }, { g: 'First' });
        const clean = F.cleanGroups([{ ...group, items: [{ ...group.items[0], label: 'Clean hands' }, { ...group.items[1], hidden: true }, { key: '', label: 'Weigh' }, { key: '', label: 'A | B' }] }, ...rest]);
        expect(clean[0].items.map((i) => [i.key, i.label, i.hidden])).toEqual([
            ['Wash hands', 'Clean hands', false], ['Dry baby', 'Dry baby', true], ['Weigh (2)', 'Weigh', false], ['A / B', 'A | B', false]]);
        expect(F.observationLabel(clean, { domain: 'g', item_recorded: 'Wash hands' })).toBe('Clean hands');
        expect(F.groupsToFill(clean)[0].items).toHaveLength(3);
        expect(F.groupsToFill(clean, { 'g|Dry baby': 0 })[0].items).toHaveLength(4);
        expect(F.groupsToReport(clean, [{ item_recorded: 'Dry baby' }])[0].items).toHaveLength(4);
    });
    it('gives a step that comes twice a mark of its own each time', () => {
        expect(F.standardGroups({ g: ['Gloves', 'Cut', 'Gloves'] })[0].items.map((i) => [i.key, i.label])).toEqual([
            ['Gloves', 'Gloves'], ['Cut', 'Cut'], ['Gloves (2)', 'Gloves']]);
    });
});

describe('saving', () => {
    const entries = () => F.cleanQuestions(T.ETAT_TEST_QUESTIONS);
    it('tells an old copy from a missing permission', async () => {
        await saveCourseForm({ id: 'test_ETAT', type: 'test', entries: entries(), rev: 0 }, {});
        await expect(saveCourseForm({ id: 'test_ETAT', type: 'test', entries: entries(), rev: 0 }, {})).rejects.toMatchObject({ code: 'conflict' });
        store.refuse = true;
        await expect(saveCourseForm({ id: 'test_ETAT', type: 'test', entries: entries(), rev: 1 }, {})).rejects.toMatchObject({ code: 'permission-denied' });
    });
    it('keeps the last lists when they cannot be read', async () => {
        await saveCourseForm({ id: 'test_ETAT', type: 'test', entries: entries(), rev: 0 }, {});
        store.down = true;
        await loadCourseForms({ force: true });
        expect(F.savedForm('test_ETAT').rev).toBe(1);
    });
});

describe('the editor', () => {
    let host; let root;
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const open = async (type) => { host = document.body.appendChild(document.createElement('div')); root = createRoot(host); await act(async () => root.render(<Editor type={type} onBack={() => {}} />)); await settle(); };
    afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
    const button = (name) => [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent) === name);
    const click = async (name) => { await act(async () => button(name).click()); await settle(); };
    const type = (el, value) => act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); });

    it('changes, removes and adds test questions', async () => {
        await open('test');
        await click('Edit: 1');
        await type(host.querySelector('textarea[aria-label="Question"]'), 'Better wording');
        await click('Remove: 2');
        await click('Add multiple-choice question');
        await click('Save');
        expect(host.querySelector('[role=alert]').textContent).toBe('A question has no text.');
        await click('Remove: 20');
        await click('Save');
        expect(host.querySelector('[role=alert]')).toBeNull();
        expect(store.docs[0]).toMatchObject({ id: 'test_IMNCI', type: 'test', rev: 1 });
        expect(store.docs[0].entries).toHaveLength(20);
        expect(store.docs[0].entries[0]).toMatchObject({ id: 'q1', text: 'Better wording' });
        expect(store.docs[0].entries[1]).toMatchObject({ id: 'q2', hidden: true });
        await click('Back to the standard list');
        await click('Save');
        expect(store.docs[0].entries.every((q) => !q.hidden)).toBe(true);
    });

    it('rewords a checklist item and adds one', async () => {
        await open('monitoring');
        const [box] = host.querySelectorAll('li textarea');
        const before = box.value;
        await type(box, 'New wording');
        await click('Add item');
        await type([...host.querySelectorAll('section')[0].querySelectorAll('li textarea')].at(-1), 'Extra');
        await click('Save');
        const { items } = store.docs[0].entries[0];
        expect(items[0]).toEqual({ key: before, label: 'New wording', hidden: false });
        expect(items.at(-1)).toEqual({ key: 'Extra', label: 'Extra', hidden: false });
    });
});
