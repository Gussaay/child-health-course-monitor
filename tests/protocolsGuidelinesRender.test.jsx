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
    const at = (search) => { window.history.replaceState({}, '', `/protocols-guidelines${search}`); };
    it('opens on the age groups: Newborn, Childhood, Adolescent', () => {
        at('');
        const html = renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />);
        ['pg-age-newborn', 'pg-age-childhood', 'pg-age-adolescent', 'pg-div-Program-Management'].forEach((d) => expect(html).toContain(d));
        // No title or subtitle; IPC and Community Midwives are gone.
        expect(html).not.toContain('<h2');
        expect(html).not.toContain('IPC');
        expect(html).not.toContain('Midwives');
    });

    it('opens an age group on its own page: its guidelines (cover, Open, Share) then its programmes', () => {
        at('?age=newborn');
        const nb = renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />);
        expect(nb).toContain('pg-age-home-newborn');
        expect(nb).toContain('Sudan National Neonatal Guidelines for Managing Sick and Small Newborn');
        ['pg-cover', 'pg-guideline-open', 'pg-share'].forEach((x) => expect(nb).toContain(x));
        ['pg-age-childhood', 'EENC', 'EmONC', 'IPC', '<h2', '<h3'].forEach((x) => expect(nb).not.toContain(x));
        at('?age=childhood');
        const ch = renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />);
        // Childhood: the available protocol only, as a guideline card like the neonatal one.
        ['pg-guideline-imnci', 'Integrated Management of Newborn and Childhood Illness', 'pg-cover', 'pg-guideline-open', 'pg-share'].forEach((d) => expect(ch).toContain(d));
        ['ETAT', 'ICCM', 'pg-guideline-ssn'].forEach((d) => expect(ch).not.toContain(d));
        at('?age=adolescent');
        expect(renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />)).toContain('pg-age-empty');
    });

    it('shows the guideline page with its header; Settings and Dashboard for its editors only', () => {
        at('?div=Small+%26+Sick+Newborn');
        const user = renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />);
        // Straight to the list: no title, cover, description or Share (Share is on the cover card).
        ['pg-sec-protocol', 'pg-sec-forms'].forEach((x) => expect(user).toContain(x));
        ['pg-share', 'pg-guideline-header', 'pg-cover', '<h2', 'pg-admin-tabs', 'pg-tab-settings'].forEach((x) => expect(user).not.toContain(x));
        const editor = renderToStaticMarkup(<ProtocolsGuidelines permissions={{ canManageProtocols: true }} />);
        ['pg-admin-tabs', 'pg-tab-guideline', 'pg-tab-settings', 'pg-tab-dashboard', 'pg-tab-manage'].forEach((x) => expect(editor).toContain(x));
        // The role name alone opens nothing: an administrator who denies
        // Protocols and Guidelines > Edit to federal managers is followed.
        const fedManager = renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} userRoles={['federal_manager']} />);
        expect(fedManager).not.toContain('pg-tab-dashboard');
        expect(fedManager).not.toContain('pg-tab-settings');
    });

    it('keeps a draft guideline closed to users but open to its editors', () => {
        localStorage.setItem('pgGuidelineSettings', JSON.stringify({ ssn: { status: 'draft' } }));
        at('?div=Small+%26+Sick+Newborn&sec=protocol');
        expect(renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />)).toContain('pg-draft-wall');
        expect(renderToStaticMarkup(<ProtocolsGuidelines permissions={{ canManageProtocols: true }} />)).not.toContain('pg-draft-wall');
        at('?age=newborn');
        const card = renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />);
        expect(card).toContain('pg-draft');
        expect(card).not.toContain('pg-guideline-open');
        localStorage.removeItem('pgGuidelineSettings');
        at('');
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

    it('reads like a book: age groups, the chapter list, previous / next', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciInteractive place={place({ part: 'child', topic: 'cough' })} go={go} />);
        ['pg-age', 'pg-chapter-select', 'pg-pager'].forEach((id) => expect(html).toContain(id));
        // The chapter list is the only heading: no "Chapter 1 of 11" card, no second contents list.
        expect(html).not.toContain('pg-contents');
        expect(html).not.toContain('pg-chapter-title');
        expect(html).not.toContain('Photograph booklet');
        expect(html).not.toContain('Decision support');
    });

    it('keeps the chart text plain, with one Fill recording form button', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciInteractive place={place({ part: 'child', topic: 'cough' })} go={go} />);
        expect(html.match(/Fill recording form for this chart/g)).toHaveLength(1);
        expect(html).toContain('pg-fill-form');
        ['pg-this-child', 'pg-sign', 'pg-question', 'pg-marked', 'New child'].forEach((id) => expect(html).not.toContain(id));
        // Nothing filled in yet: no child's doses.
        expect(html).not.toContain('pg-dose');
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
        expect(html).toContain('pg-chapter-select');
        expect(html.toLowerCase()).toContain('malnutrition');
    });

    it('falls back to the sick child for an old photos / tools link', () => {
        approveAll();
        const html = renderToStaticMarkup(<ImnciInteractive place={place({ part: 'tools' })} go={go} />);
        expect(html).toContain('pg-chapter-select');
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
