import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import s11 from '../src/components/guidelines/neonatal/content/1.1.json';
import s12 from '../src/components/guidelines/neonatal/content/1.2.json';
import { CHAPTERS } from '../src/components/guidelines/neonatal/contents';
import {
    builtIds, buildIndex, searchBook, neighbours, pickSection, chartsOf, formsOf, countLines, blockLines, boldParts, sectionHtml,
} from '../src/components/guidelines/neonatal/neonatalModel';
import { interactiveKeyOf } from '../src/components/library/libraryInteractive';
import { readPlace, hasInteractive, isGuidelineBook } from '../src/components/guidelines/guidelinesModel';

const sections = [s11, s12];
const all = (sec) => sec.blocks.flatMap((b) => blockLines(b, sec.charts)).join('\n');

describe('National neonatal guidelines: contents', () => {
    it('lists the 13 chapters and 104 sections of the printed contents, in order', () => {
        expect(CHAPTERS).toHaveLength(13);
        const ids = CHAPTERS.flatMap((c) => c.sections.map((s) => s.id));
        expect(ids).toHaveLength(104);
        expect(ids.slice(0, 3)).toEqual(['1.1', '1.2', '1.3']);
        expect(ids).toContain('8.3');
        expect(ids[ids.length - 1]).toBe('13.6');
        const pages = CHAPTERS.flatMap((c) => c.sections.map((s) => s.page));
        pages.slice(1).forEach((p, i) => expect(p).toBeGreaterThanOrEqual(pages[i]));
    });

    it('has sections 1.1 and 1.2 in the app, and only those so far', () => {
        expect(builtIds()).toEqual(['1.1', '1.2']);
        expect(pickSection('9.3')).toBe('1.1');
        expect(pickSection('1.2')).toBe('1.2');
        expect(neighbours('1.1').next.id).toBe('1.2');
        expect(neighbours('1.2').next).toBeNull();
    });
});

describe('Section 1.1 and 1.2 as printed', () => {
    it('covers the printed pages 2-18 and 19-25, each with a page mark', () => {
        expect(s11.pages).toEqual([2, 18]);
        expect(s12.pages).toEqual([19, 25]);
        const pages = (s) => [...new Set(s.blocks.map((b) => b.page))];
        // p.17 is the chart, printed as a whole page
        expect(pages(s11)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
        expect(pages(s12)).toEqual([19, 20, 21, 22, 23, 24, 25]);
    });

    it('keeps the headings of the book', () => {
        const heads = (s, type) => s.blocks.filter((b) => b.type === type).map((b) => b.text);
        expect(heads(s11, 'h2')).toEqual(['1.1 Infrastructure for a Comprehensive Neonatal Care:']);
        expect(heads(s11, 'h3')).toEqual(['1.1.1 At home:', '1.1.2 At the first order health facility:', '1.1.3 At the rural Hospitals:', '1.1.4 At tertiary care level:']);
        expect(heads(s12, 'h3')).toEqual(['1.2.1 At home:', '1.2.2 At the first order health facility (Health center):', '1.2.3 At the rural Hospital:']);
        expect(heads(s11, 'h4')).toEqual(expect.arrayContaining(['Key points:', 'Ratios:', 'Maternity ward and operating theatre:', 'Further reading:']));
    });

    it('keeps numbers, doses and staffing word for word', () => {
        const t11 = all(s11);
        const t12 = all(s12);
        [
            'Weighing scales with high precision of 10g',
            'Acceptable noise levels should be maintained at 55 to 60 dB and the ambient light levels from 10 to 600 lux. Ambient temperature should be 22° to 26° C and relative humidity should be 30% to 60%.',
            'Nurse to baby ratio should be 1:1 for unstable ventilated baby;',
            '1:4 for nasogastric-fed babies',
            'IV fluids: 10% Dextrose, 5% Dextrose, 50% Dextrose for mixing fluids (D10% ¼ RL), Normal saline and Lactated Ringer’s solution.',
            'Each intensive care space should include 3 oxygen outlets, 3 air outlets, 2 vacuum suction systems, 20-24 electric sockets, a dimmer switch, 4 computer ports and an emergency call-bell.',
        ].forEach((line) => expect(t11).toContain(line));
        [
            'babies with uncontrolled seizures with a maximum dose of 40mg/kg and phenytoin',
            'low birth weight < 2kg',
            'Attendance of at least 3 quality antenatal contacts starting from first trimester',
            'The community health worker should keep clean suction bulbs and if possible, an Ambu bag',
        ].forEach((line) => expect(t12).toContain(line));
    });

    it('nests the sub-list of 1.2.3 under its bullet, as printed', () => {
        const list = s12.blocks.find((b) => b.type === 'ul' && b.items.some((it) => it.text.startsWith('Evaluation of out born babies')));
        const item = list.items.find((it) => it.text.startsWith('Evaluation of out born babies'));
        expect(item.items).toHaveLength(6);
        expect(item.items.every((x) => x.style === 'circle')).toBe(true);
    });

    it('shows the call-out box of 1.2 and the bold words of the page', () => {
        expect(s12.blocks.filter((b) => b.type === 'callout').map((b) => b.text)).toEqual(['This care takes place at home, Health Posts, Health centers and Hospitals.']);
        expect(all(s12)).toContain('Make use of the newly introduced Baby Nesting transport incubators.');
        const bold = JSON.stringify(s12).includes('**Baby Nesting transport incubators**');
        expect(bold).toBe(true);
        expect(boldParts('a **b** c')).toEqual([{ text: 'a ', bold: false }, { text: 'b', bold: true }, { text: ' c', bold: false }]);
    });

    it('has the levels-of-care chart of p.17 with every row and item', () => {
        const [c] = chartsOf(sections);
        expect(c.id).toBe('levels-of-care');
        expect(c.page).toBe(17);
        expect(c.rows.map((r) => r.level.join(' '))).toEqual(['Tertiary Level 3', 'Secondary Level 2', 'Primary Level 1']);
        expect(c.rows.map((r) => r.items.length)).toEqual([7, 18, 11]);
        expect(c.rows.map((r) => r.color)).toEqual(['red', 'orange', 'green']);
        expect(s11.blocks.find((b) => b.type === 'chart').page).toBe(17);
        expect(formsOf(sections)).toEqual([]);
    });

    it('counts lines and blocks as built (count check)', () => {
        expect(s11.blocks).toHaveLength(123);
        expect(s12.blocks).toHaveLength(35);
        expect(countLines(s11)).toBeGreaterThan(250);
        expect(countLines(s12)).toBeGreaterThan(90);
    });
});

describe('Search', () => {
    const index = buildIndex(sections);
    it('finds a line and says where it is', () => {
        const [hit] = searchBook(index, 'bilirubinometer');
        expect(hit.section).toBe('1.1');
        expect(hit.heading).toContain('1.1.3 At the rural Hospitals:');
        expect(hit.page).toBe(5);
        expect(searchBook(index, 'Transcutaneous bilirubinometer').map((h) => h.section)).toEqual(expect.arrayContaining(['1.1', '1.2']));
    });
    it('finds chart lines and opens the chart', () => {
        const hits = searchBook(index, 'necrotising enterocolitis');
        expect(hits[0].kind).toBe('chart');
        expect(hits[0].chart).toBe('levels-of-care');
    });
    it('needs every word, ignores case', () => {
        expect(searchBook(index, 'KANGAROO ratio').length).toBeGreaterThan(0);
        expect(searchBook(index, 'zzqx')).toEqual([]);
        expect(searchBook(index, '')).toEqual([]);
    });
});

describe('Place in the app and the library link', () => {
    it('is an interactive division with its own address', () => {
        expect(hasInteractive('Small & Sick Newborn')).toBe(true);
        expect(isGuidelineBook('Small & Sick Newborn')).toBe(true);
        expect(isGuidelineBook('IMNCI')).toBe(false);
        expect(readPlace('?div=Small+%26+Sick+Newborn&sec=protocol&part=charts&topic=1.2')).toMatchObject({ div: 'Small & Sick Newborn', sec: 'protocol', part: 'charts', topic: '1.2' });
    });
    it('links the library book of the guidelines to it by name', () => {
        const book = (name) => ({ name, service: 'Small & Sick Newborn', category: 'guidelines' });
        expect(interactiveKeyOf(book('Sudan National Neonatal Guidelines 2026-2030'))).toBe('Small & Sick Newborn:protocol');
        expect(interactiveKeyOf({ name: 'IMNCI Chart Booklet', service: 'IMNCI', category: 'guidelines' })).toBe('IMNCI:protocol');
    });
    it('prints a section as its own page', () => {
        const html = sectionHtml(s11);
        expect(html).toContain('<h2>1.1 Infrastructure for a Comprehensive Neonatal Care:</h2>');
        expect(html).toContain('Standard Interventions According to Level of Care');
        expect(html).toContain('p. 17');
    });
});

describe('The page', async () => {
    const { default: NeonatalGuideline } = await import('../src/components/guidelines/neonatal/NeonatalGuideline');
    const place = (p = {}) => ({ div: 'Small & Sick Newborn', sec: 'protocol', part: '', topic: '', form: '', q: '', ...p });
    const go = () => {};
    it('reads a section with the contents drop-down, page marks, print and previous / next', () => {
        const html = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: '1.2' })} go={go} preloaded={sections} />);
        ['ng-tabs', 'ng-search', 'ng-section-select', 'ng-print', 'ng-pager', 'ng-page', 'ng-callout'].forEach((id) => expect(html).toContain(id));
        expect(html).toContain('data-section="1.2"');
        expect(html).toContain('1.2 Essential Newborn Care');
        // sections not in the app yet are listed but cannot be chosen
        expect(html).toMatch(/<option value="1.3" disabled="">1.3 {2}Neonatal Resuscitation \(coming\)<\/option>/);
        expect(html).not.toContain('<input type="text"');
    });
    it('shows the charts tab and the forms tab', () => {
        const charts = renderToStaticMarkup(<NeonatalGuideline place={place({ part: 'charts' })} go={go} preloaded={sections} />);
        expect(charts).toContain('ng-charts');
        expect(charts).toContain('Specialised follow-up of infants at high risk (including preterm infants)');
        const forms = renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'forms' })} go={go} preloaded={sections} />);
        expect(forms).toContain('ng-no-forms');
    });
});
