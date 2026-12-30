// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

const store = vi.hoisted(() => ({ docs: [], failOnce: false }));
vi.mock('../src/data.js', async (orig) => ({
    ...(await orig()),
    listSubCourseTypes: async () => [...store.docs],
    writeSubCourseTypes: async (create, update) => {
        if (store.failOnce) { store.failOnce = false; const e = new Error('no'); e.code = 'permission-denied'; throw e; }
        store.docs = [...store.docs.map((d) => ({ ...d, ...update.find((u) => u.id === d.id) })), ...create];
    },
}));
vi.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../src/components/dialogs', async (orig) => ({ ...(await orig()), confirmDialog: async () => true, notify: () => {} }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
HTMLDialogElement.prototype.close = function close() { this.open = false; };

const { CourseForm } = await import('../src/components/Course.jsx');
const { CurrentProfileProvider } = await import('../src/hooks/useCurrentProfile.js');

let root; let host;
beforeEach(() => {
    window.scrollTo = () => {};
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const show = async (role, courseType) => {
    await act(async () => root.render(
    <CurrentProfileProvider value={{ role, roles: [role] }}>
        <CourseForm courseType={courseType} facilitatorsList={[]} fundersList={[]} onCancel={() => {}} onSave={() => {}} />
    </CurrentProfileProvider>,
    ));
    await click(button(STEP));
};
const button = (re) => [...host.querySelectorAll('button')].find((b) => re.test(b.getAttribute('aria-label') || b.textContent));
const offered = () => new Set([...host.querySelectorAll('option')].map((o) => o.value));
const click = (b) => act(async () => { b.click(); });
const type = (el, value, proto = HTMLInputElement, event = 'input') => act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event(event, { bubbles: true }));
});
const addName = async (value) => {
    await type(host.querySelector('dialog input'), value);
    await click(button(/^Add$/));
};
const row = (text) => [...host.querySelectorAll('dialog li')].find((li) => li.textContent.includes(text));
const label = (value) => [...host.querySelectorAll('option')].find((o) => o.value === value)?.textContent;
const STEP = /Facilitators|الميسرين|الميسرون/;
const OPEN = /Add or remove sub-courses|إضافة أو إزالة ورشة فرعية/;

describe('sub-courses in the course form', () => {
    it('lets a federal manager add and remove one, and offers the new list at once', async () => {
        await show('federal_manager', 'ETAT');
        expect(offered().has('ETAT Plus')).toBe(true);
        await click(button(OPEN));
        store.failOnce = true; // someone else changed the list a moment ago
        await addName('ETAT Refresher');
        expect(offered().has('ETAT Refresher')).toBe(true);
        expect(offered().has('ETAT Plus')).toBe(true);
        await addName('etat refresher');
        expect(host.querySelector('[role=alert]').textContent).toMatch(/already/);
        await click(row('ETAT Plus').querySelectorAll('button')[1]);
        expect(offered().has('ETAT Plus')).toBe(false);
        expect(offered().has('ETAT Refresher')).toBe(true);
        await click(row('ETAT Plus').querySelector('button')); // Restore
        expect(offered().has('ETAT Plus')).toBe(true);
    });

    it('renames without changing what is stored, and sets what it works as', async () => {
        await show('federal_manager', 'ETAT');
        await click(button(OPEN));
        await click(row('ETAT Orientation').querySelector('button'));
        const editRow = host.querySelector('dialog li input').closest('li');
        await type(editRow.querySelector('input'), 'ETAT first day');
        await type(editRow.querySelector('select'), 'mentorship', HTMLSelectElement, 'change');
        await click([...editRow.querySelectorAll('button')].find((b) => b.textContent === 'Save'));
        expect(label('ETAT Orientation')).toBe('ETAT first day');
        expect(store.docs.find((d) => d.name === 'ETAT Orientation')).toMatchObject({ label: 'ETAT first day', kind: 'mentorship' });
    });

    it('asks which iCCM sub-course only when there is more than one', async () => {
        await show('federal_manager', 'ICCM');
        expect(offered().has('ICCM Community Module')).toBe(false);
        await click(button(OPEN));
        await addName('ICCM Refresher');
        expect(offered().has('ICCM Community Module')).toBe(true);
        expect(offered().has('ICCM Refresher')).toBe(true);
    });

    it('does not show the tool to a state manager', async () => {
        await show('states_manager', 'ETAT');
        expect(offered().has('ETAT Standard')).toBe(true);
        expect(button(OPEN)).toBeUndefined();
    });
});
