import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import s11 from '../src/components/guidelines/neonatal/content/1.1.json';
import s12 from '../src/components/guidelines/neonatal/content/1.2.json';
import s13 from '../src/components/guidelines/neonatal/content/1.3.json';
import s14 from '../src/components/guidelines/neonatal/content/1.4.json';
import s15 from '../src/components/guidelines/neonatal/content/1.5.json';
import s16 from '../src/components/guidelines/neonatal/content/1.6.json';
import { CHAPTERS } from '../src/components/guidelines/neonatal/contents';
import {
    builtIds, buildIndex, searchBook, neighbours, pickSection, chartsOf, formsOf, countLines, blockLines, boldParts, sectionHtml,
    tableGrid, flowOrder, chartLines, formPageHtml,
} from '../src/components/guidelines/neonatal/neonatalModel';
import { interactiveKeyOf } from '../src/components/library/libraryInteractive';
import { readPlace, hasInteractive, isGuidelineBook } from '../src/components/guidelines/guidelinesModel';

const sections = [s11, s12, s13, s14, s15, s16];
const all = (sec) => sec.blocks.flatMap((b) => blockLines(b, sec.charts, sec.forms)).join('\n');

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

    it('has the whole of chapter 1 in the app, and only that so far', () => {
        expect(builtIds()).toEqual(['1.1', '1.2', '1.3', '1.4', '1.5', '1.6']);
        expect(builtIds()).toEqual(CHAPTERS[0].sections.map((x) => x.id));
        expect(pickSection('9.3')).toBe('1.1');
        expect(pickSection('1.4')).toBe('1.4');
        expect(neighbours('1.2').next.id).toBe('1.3');
        expect(neighbours('1.6').next).toBeNull();
    });

    it('covers every printed page of chapter 1 (pp. 2-55) once, in order', () => {
        const pages = sections.flatMap((x) => { const ps = [...new Set(x.blocks.map((b) => b.page))]; expect(ps[0]).toBe(x.pages[0]); expect(ps[ps.length - 1]).toBe(x.pages[1]); return ps; });
        expect(pages).toEqual(Array.from({ length: 54 }, (_, i) => i + 2));
        sections.forEach((x, i) => { if (i) expect(x.pages[0]).toBe(sections[i - 1].pages[1] + 1); });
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
        expect(formsOf([s11, s12])).toEqual([]);
    });

    it('counts lines and blocks as built (count check)', () => {
        expect(sections.map((x) => x.blocks.length)).toEqual([123, 35, 74, 69, 35, 12]);
        expect(s11.blocks).toHaveLength(123);
        expect(s12.blocks).toHaveLength(35);
        expect(countLines(s11)).toBeGreaterThan(250);
        expect(countLines(s12)).toBeGreaterThan(90);
    });
});

describe('Sections 1.3 to 1.6 as printed', () => {
    it('keeps the resuscitation numbers word for word', () => {
        const t = all(s13);
        [
            'For most newborn infants who do not require immediate resuscitation, clamping the umbilical cord should be deferred for at least 60 seconds.',
            '90 compressions to 30 ventilations/minute (120 events)',
            'UVC / IV (or Intraosseous) dose 0.1- 0.3 ml/kg (0.2ml/kg) follow with a 3ml flush NS',
            'Dose = 10 mL/kg',
            'Maximum PIP 30 for Preterm and 40cmH2O for Full Term newborns.',
        ].forEach((line) => expect(t).toContain(line));
        expect(JSON.stringify(s13)).toContain('**Note: Epinephrine is not indicated before adequate ventilation is established**');
    });

    it('has the two tables of 1.3 with their captions and merged cells', () => {
        const tables = s13.blocks.filter((b) => b.type === 'table');
        expect(s13.blocks.filter((b) => b.type === 'caption').map((b) => b.text)).toEqual(['Table 1 Initial Settings for Ventilation', 'Table 2 Endotracheal Tube Size for Babies of Various Weights and Gestational Ages']);
        const g = tableGrid(tables[0]);
        expect(g.header.map((h) => h.colSpan)).toEqual([2, 1]);
        expect(g.rows[0][0]).toMatchObject({ lines: ['**Oxygen concentration**'], rowSpan: 3 });
        expect(tables[0].rows.map((r) => r[2][0])).toEqual(['21%', '21%–30%', '≥ 30%', '10 L/minute', '30–60 breaths/minute', '25 cm H₂O', '5 cm H₂O']);
        expect(tables[1].rows).toEqual([[['< 800 g'], ['22–25 weeks'], ['2.5 mm ID']], [['800–1200 g'], ['26–28 weeks'], ['2.5 mm ID']], [['1201–2200 g'], ['29–34 weeks'], ['3.0 mm ID']], [['> 2200 g'], ['> 34 weeks'], ['3.5 mm ID']]]);
    });

    it('has the seven tables of 1.4, row by row', () => {
        const tables = s14.blocks.filter((b) => b.type === 'table');
        expect(tables.map((b) => b.page)).toEqual([37, 39, 40, 42, 43, 43, 44]);
        expect(tables.map((b) => b.rows.length)).toEqual([5, 8, 8, 11, 3, 2, 4]);
        expect(tables[0].rows[0][1]).toHaveLength(13);
        expect(tables[6].rows[0][1]).toEqual(['Able to breastfeed directly and finish all expressed breast milk given by cup.', 'Normal vital signs and no danger signs.', '**Note:** Almost all small newborns need supplementary cup feeds with expressed breast milk until weight reaches 3 kg.']);
        expect(all(s14)).toContain('Babies ≤1.8 kg | Regained birthweight or reached 1.8 kg. >34 weeks of gestational age. Consistent weight gain for ≥3 days (average 20g/day). Off gastric tube and doing well on breast and cup feeds.');
    });

    it('has the resuscitation charts of pp. 30-33, typed as printed', () => {
        const charts = chartsOf([s13]);
        expect(charts.map((c) => [c.id, c.page, c.kind])).toEqual([
            ['thumb-position', 30, 'figure'], ['epinephrine-indications', 30, 'sum'],
            ['resuscitation-effectiveness', 32, 'tree'], ['sudan-resuscitation-flowchart', 33, 'flow'],
        ]);
        const flow = charts[3];
        // every arrow joins two boxes of the chart, and every box is reached
        flow.edges.forEach((e) => { expect(flow.nodes[e.from]).toBeTruthy(); expect(flow.nodes[e.to]).toBeTruthy(); });
        expect(flowOrder(flow).sort()).toEqual(Object.keys(flow.nodes).sort());
        expect(flow.edges.filter((e) => e.label === 'YES')).toHaveLength(6);
        expect(flow.edges.filter((e) => e.label === 'NO')).toHaveLength(3);
        expect(chartLines(flow)).toEqual(expect.arrayContaining(['Heart rate below 60/min?', 'Targeted preductal SpO2', '10min 85%-85%', '1 min', 'Good Response']));
        expect(flow.check[0]).toContain('follow with a 3ml flush NS');
        expect(chartLines(charts[1])).toEqual(['EPINEPHRINE INDICATIONS', 'DURING RESUSCITATION', '30 SEC ASSISTED VENTILATION', '60 SEC COORDINATED COMPRESSIONS AND VENTILATION', 'TOTAL = 90 SEC']);
    });

    it('has the KMC positioning checklist (p.46) as a fillable form, in English and Arabic', () => {
        const [f] = formsOf(sections);
        expect(f).toMatchObject({ id: 'kmc-positioning-checklist', section: '1.4', page: 46, kind: 'checklist' });
        expect(f.items).toHaveLength(15);
        f.items.forEach((it) => { expect(it.en).toBeTruthy(); expect(it.ar).toMatch(/[\u0600-\u06FF]/); expect(it.photo).toBeTruthy(); });
        expect(new Set(f.items.map((it) => it.id)).size).toBe(15);
        const html = formPageHtml(f, { chest: true }, { base: 'https://example.org/app/' });
        expect(html.match(/☑/g)).toHaveLength(1);
        expect(html.match(/☐/g)).toHaveLength(14);
        expect(html).toContain('https://example.org/app/neonatal-guideline/chest-to-chest.webp');
    });

    it('keeps 1.5 and 1.6 as printed', () => {
        expect(all(s15)).toContain('Check a glucose (if a glucometer is available) and treat with 2-3cc/kg D10% if less than 45 mg/dl');
        expect(all(s15)).toContain('All babies should be transported in Kangaroo care or previously warmed, purpose-built, transport incubator');
        expect(s16.blocks.filter((b) => b.type === 'h3').map((b) => b.text)).toEqual(['1.6.1 Maternal/Pregnancy-Related Conditions (High-Risk Factors)', '1.6.2 Fetal Conditions and Abnormalities', '1.6.3 Purpose of Pediatric Counseling']);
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
        expect(searchBook(index, 'preductal SpO2')[0]).toMatchObject({ kind: 'chart', chart: 'sudan-resuscitation-flowchart', page: 33 });
    });
    it('finds table rows and form items, in English and Arabic', () => {
        expect(searchBook(index, 'endotracheal tube size').map((h) => h.id)).toContain(s13.blocks.find((b) => b.type === 'table' && b.page === 29).id);
        expect(searchBook(index, '1201–2200 g')[0].lines.join(' ')).toContain('3.0 mm ID');
        expect(searchBook(index, 'binder loose')[0]).toMatchObject({ kind: 'form', form: 'kmc-positioning-checklist' });
        expect(searchBook(index, 'الرباط')[0].kind).toBe('form');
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
        const h13 = sectionHtml(s13, { base: 'https://example.org/' });
        expect(h13).toContain('<th colspan="2">');
        expect(h13).toContain('rowspan="3"');
        expect(h13).toContain('SUDAN NEONATAL RESUSCITATION FLOWCHART');
        expect(h13).toContain('https://example.org/neonatal-guideline/thumb-position.webp');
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
        expect(html).toMatch(/<option value="2.1" disabled="">2.1 {2}Oxygen Delivery in Neonates \(coming\)<\/option>/);
        expect(html).toMatch(/<option value="1.3">1.3 {2}Neonatal Resuscitation<\/option>/);
        expect(html).not.toContain('<input type="text"');
    });
    it('shows the charts tab and the forms tab', () => {
        const charts = renderToStaticMarkup(<NeonatalGuideline place={place({ part: 'charts' })} go={go} preloaded={sections} />);
        expect(charts).toContain('ng-charts');
        expect(charts).toContain('Specialised follow-up of infants at high risk (including preterm infants)');
        const forms = renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'forms' })} go={go} preloaded={sections} />);
        expect(forms).toContain('ng-forms');
        expect(forms.match(/type="checkbox"/g)).toHaveLength(15);
        expect(forms).toContain('0 of 15 ticked');
        expect(renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'forms' })} go={go} preloaded={[s11, s12]} />)).toContain('ng-no-forms');
    });
    it('draws the flowchart, tables and the form in the 1.3 and 1.4 text', () => {
        const h3 = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: '1.3' })} go={go} preloaded={sections} />);
        ['ng-table', 'ng-caption', 'data-chart="sudan-resuscitation-flowchart"', 'data-chart="resuscitation-effectiveness"', 'ng-aside', 'ng-check'].forEach((x) => expect(h3).toContain(x));
        expect(h3).toContain('rowSpan="3"'.toLowerCase());
        const h4 = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: '1.4' })} go={go} preloaded={sections} />);
        expect(h4.match(/data-testid="ng-table"/g)).toHaveLength(7);
        expect(h4).toContain('data-form="kmc-positioning-checklist"');
    });
});
