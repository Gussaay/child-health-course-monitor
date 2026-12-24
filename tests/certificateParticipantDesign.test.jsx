import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const updateDoc = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('firebase/firestore', async (orig) => ({ ...(await orig()), updateDoc, getDoc: async () => ({ exists: () => false }) }));
vi.mock('../src/data.js', async (orig) => ({
    ...(await orig()),
    listAllParticipantsForCourse: async () => [
        { id: 'p1', name: 'Amna Ali', imci_sub_type: 'Doctors' },
        { id: 'p2', name: 'Bakri Omer' },
        { id: 'p3', name: 'Huda Salih' },
    ],
}));

import { applyParticipantDesign, layerCourseWithTemplates, CertificateDesigner } from '../src/components/CertificateGenerator.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} disconnect() {} unobserve() {} };

const course = {
    id: 'c1', course_type: 'IMNCI',
    customCertificate: { titleEn: 'Course title', titleFontSize: 30 },
    customCertificateByParticipant: { p1: { titleEn: 'Certificate of Excellence' } },
};

describe('participant designs', () => {
    it('print on top of the course design, for that participant only', () => {
        const layered = layerCourseWithTemplates(course, {}, null);
        expect(applyParticipantDesign(layered, 'p1').customCertificate)
            .toMatchObject({ titleEn: 'Certificate of Excellence', titleFontSize: 30 });
        expect(applyParticipantDesign(layered, 'p2')).toBe(layered);
        expect(applyParticipantDesign(layered, undefined)).toBe(layered);
    });
});

describe('CertificateDesigner for specific participants', () => {
    beforeEach(() => updateDoc.mockClear());
    const button = (text) => [...document.querySelectorAll('button')].find(b => b.textContent.includes(text));
    const click = (el) => act(async () => { el.click(); });
    const mount = async (props) => {
        const div = document.createElement('div');
        document.body.appendChild(div);
        const root = createRoot(div);
        await act(async () => { root.render(<CertificateDesigner course={course} onBack={() => {}} {...props} />); });
        await act(async () => { await new Promise(r => setTimeout(r, 20)); });
        return async () => { await act(async () => { root.unmount(); }); div.remove(); };
    };

    it('saves only the chosen participants, never the course design', async () => {
        const done = await mount({ initialParticipantIds: ['p1', 'p3'] });
        await click(button('Save draft'));
        const args = updateDoc.mock.calls[0].slice(1);
        const written = Object.fromEntries([0, 2, 4].map(i => [args[i]?._internalPath?.segments?.join('/') ?? args[i], args[i + 1]]));
        expect(Object.keys(written)).toEqual([
            'customCertificateByParticipant/p1', 'customCertificateByParticipant/p3', 'lastUpdatedAt',
        ]);
        expect(written['customCertificateByParticipant/p3']).toEqual({ titleEn: 'Certificate of Excellence' });
        await done();
    });

    it('picks participants from the list', async () => {
        const proto = window.HTMLDialogElement?.prototype;
        if (proto && !proto.showModal) { proto.showModal = function () { this.open = true; }; proto.close = function () { this.open = false; }; }
        const done = await mount({});
        await click(button('Specific participants'));
        const row = [...document.querySelectorAll('label')].find(l => l.textContent.includes('Bakri Omer'));
        await click(row.querySelector('input'));
        await click(button('Design for'));
        // The test setup has no translations loaded, so check the chosen name on the button.
        expect(button('Bakri Omer')).toBeTruthy();
        expect(button('Back to the course design')).toBeTruthy();
        await done();
    });
});
