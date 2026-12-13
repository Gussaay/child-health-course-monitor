import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import '../src/i18n';

const call = vi.fn(async () => ({ data: { text: '- The speaker said this (12:05).' } }));
vi.mock('../src/firebase', () => ({ db: {} }));
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => call }));

const { default: SessionGuide } = await import('../src/components/webinars/SessionGuide');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const session = { id: 's2026-10-09', topic: 'Floppy infant', recordingUrl: '' };

function mount(el) {
    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);
    act(() => root.render(el));
    return { div, root };
}

describe('session guide', () => {
    it('hides a draft guide from learners', () => {
        const { div, root } = mount(<SessionGuide session={session} canManage={false} />);
        expect(div.textContent).toContain('no guide yet');
        act(() => root.unmount());
    });

    it('shows managers the draft note, map, summary and ask', async () => {
        const { div, root } = mount(<SessionGuide session={session} canManage />);
        expect(div.textContent).toContain('Draft');
        expect(div.querySelectorAll('[role="tab"]')).toHaveLength(3);
        const tab = (name) => [...div.querySelectorAll('[role="tab"]')].find((b) => b.textContent === name);
        act(() => tab('Summary').click());
        expect(div.textContent).toContain('Why this matters');
        act(() => tab('Ask').click());
        const box = div.querySelector('textarea');
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
        act(() => { setter.call(box, 'What is a floppy infant?'); box.dispatchEvent(new Event('input', { bubbles: true })); });
        await act(async () => { box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
        expect(call).toHaveBeenCalledWith(expect.objectContaining({ task: 'webinarAsk', sessionId: 's2026-10-09', question: 'What is a floppy infant?' }));
        expect(div.textContent).toContain('The speaker said this');
        expect(div.textContent).toContain('12:05');
        act(() => root.unmount());
    });
});
