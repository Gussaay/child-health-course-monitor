import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NATIONAL_PROTOCOLS } from '../src/components/imnci/nationalProtocol';
import { NATIONAL_FORMS } from '../src/components/imnci/recordingForms';
import { NATIONAL_GUIDES } from '../src/components/imnci/treatmentGuides';

// Users see only the approved copy (approved_<formType>).
const saved = { ...NATIONAL_PROTOCOLS, ...NATIONAL_FORMS, ...NATIONAL_GUIDES };
let protocols = {};
const approveAll = () => { protocols = { ...saved }; Object.entries(saved).forEach(([k, v]) => { protocols[`approved_${k}`] = { ...v, approvedAt: '2026-11-29' }; }); };

vi.mock('../src/DataContext', () => ({
    useDataCache: () => ({
        protocols, fetchProtocols: async () => protocols, isLoading: {},
        onlineCourses: [
            { id: 'ax1', audience: 'annex', category: 'IMNCI', title: 'IMNCI skills checklist', approvedForUsers: true },
            { id: 'ax2', audience: 'annex', category: 'IMNCI', title: 'Draft SOP' },
        ],
        fetchOnlineCourses: async () => [], onlineCourseItems: [], fetchOnlineCourseItems: async () => [],
    }),
}));

const { default: ImnciInteractive } = await import('../src/components/guidelines/ImnciInteractive');
const { default: ImnciForms } = await import('../src/components/guidelines/ImnciForms');
const { default: ProtocolsGuidelines } = await import('../src/components/guidelines/ProtocolsGuidelines');

const go = () => {};
const place = (p = {}) => ({ div: 'IMNCI', sec: 'protocol', part: '', topic: '', form: '', q: '', ...p });

describe('Protocols and Guidelines pages', () => {
    it('shows the divisions of the library on the first page', () => {
        const html = renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />);
        ['IMNCI', 'ETAT', 'EmONC'].forEach((d) => expect(html).toContain(d));
    });

    it('says so when nothing is approved yet', () => {
        protocols = { ...saved };
        const html = renderToStaticMarkup(<ImnciInteractive place={place()} go={go} />);
        expect(html).toContain('pg-not-approved');
    });

    it('reads an illness tab from the approved copy, read-only', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciInteractive place={place({ part: 'child', topic: 'cough' })} go={go} />);
        expect(html.toLowerCase()).toContain('severe pneumonia');
        expect(html).toContain('pg-search');
        expect(html).not.toContain('<textarea');
    });

    it('reads like a book: age groups, contents, previous / next', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciInteractive place={place({ part: 'child', topic: 'cough' })} go={go} />);
        ['pg-age', 'pg-contents', 'pg-chapter-select', 'pg-pager'].forEach((id) => expect(html).toContain(id));
        expect(html).not.toContain('Photograph booklet');
        expect(html).not.toContain('Decision support');
    });

    it('embeds decision support in the chapter: assess in Classify, doses in Drug doses', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciInteractive place={place({ part: 'child', topic: 'cough' })} go={go} />);
        expect(html).toContain('pg-assess');
        expect(html).toContain('Fill recording form for this chart');
        expect(html).toContain('pg-dose');
        expect(html).toContain('pg-this-child');
        expect(html).toContain('data-testid="pg-sign"');
        expect(html).toContain('pg-question');
    });

    it('has Counsel the mother and Follow-up care chapters', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciInteractive place={place({ part: 'child', topic: '__counsel' })} go={go} />);
        expect(html).toContain('Counsel the mother');
        expect(html).toContain('Follow-up care');
        expect(html).toContain('data-step="counsel"');
    });

    it('shows the growth charts inside the malnutrition chapter', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciInteractive place={place({ part: 'child', topic: 'malnutrition' })} go={go} />);
        expect(html).toContain('pg-chapter-title');
        expect(html.toLowerCase()).toContain('malnutrition');
    });

    it('falls back to the sick child for an old photos / tools link', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciInteractive place={place({ part: 'tools' })} go={go} />);
        expect(html).toContain('pg-contents');
    });

    it('lists both register forms and only approved annexes', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciForms place={place({ sec: 'forms' })} go={go} />);
        expect(html.match(/data-testid="pg-form"/g)).toHaveLength(3);
        expect(html).toContain('IMNCI skills checklist');
        expect(html).not.toContain('Draft SOP');
    });

    it('opens a register form laid out as printed', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciForms place={place({ sec: 'forms', form: 'child' })} go={go} />);
        expect(html).toContain('pg-form-page');
        expect(html).toContain('pg-form-print');
    });
});
