import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import s11 from '../src/components/guidelines/neonatal/content/1.1.json';
import s12 from '../src/components/guidelines/neonatal/content/1.2.json';
import s13 from '../src/components/guidelines/neonatal/content/1.3.json';
import s14 from '../src/components/guidelines/neonatal/content/1.4.json';
import s15 from '../src/components/guidelines/neonatal/content/1.5.json';
import s16 from '../src/components/guidelines/neonatal/content/1.6.json';
import cover from '../src/components/guidelines/neonatal/content/cover.json';
import preface from '../src/components/guidelines/neonatal/content/preface.json';
import forward from '../src/components/guidelines/neonatal/content/forward.json';
import acknowledgement from '../src/components/guidelines/neonatal/content/acknowledgement.json';
import committee from '../src/components/guidelines/neonatal/content/committee.json';
import contributors from '../src/components/guidelines/neonatal/content/contributors.json';
import chapterAuthors from '../src/components/guidelines/neonatal/content/chapter-authors.json';
import sectionAuthors from '../src/components/guidelines/neonatal/content/section-authors.json';
import abbreviations from '../src/components/guidelines/neonatal/content/abbreviations.json';
import { CHAPTERS, FRONT_MATTER } from '../src/components/guidelines/neonatal/contents';

// Chapters 2 to 13, every section (vite's glob, as the app loads them)
const ch1013 = Object.entries(import.meta.glob('../src/components/guidelines/neonatal/content/1[0-3].*.json', { eager: true }))
    .map(([, m]) => m.default || m)
    .sort((a, b) => { const x = a.id.split('.').map(Number); const y = b.id.split('.').map(Number); return x[0] - y[0] || x[1] - y[1]; });
const ch59all = Object.entries(import.meta.glob('../src/components/guidelines/neonatal/content/[5-9].*.json', { eager: true }))
    .map(([, m]) => m.default || m)
    .sort((a, b) => { const x = a.id.split('.').map(Number); const y = b.id.split('.').map(Number); return x[0] - y[0] || x[1] - y[1]; });
const ch234 = Object.entries(import.meta.glob('../src/components/guidelines/neonatal/content/[234].*.json', { eager: true }))
    .map(([, m]) => m.default || m)
    .sort((a, b) => { const x = a.id.split('.').map(Number); const y = b.id.split('.').map(Number); return x[0] - y[0] || x[1] - y[1]; });
import {
    builtIds, buildIndex, searchBook, neighbours, pickSection, chartsOf, formsOf, countLines, blockLines, boldParts, sectionHtml,
    tableGrid, flowOrder, chartLines, formPageHtml, sectionOutline, findPage, norm, groupByChapter, abbreviationsOf, abbreviationRe, resolveRef, picturesOf, QUICK_CHARTS, pageQuery, chapterNumber, chapterStats, contentsMatches, CONTENTS_ORDER, PARTS,
} from '../src/components/guidelines/neonatal/neonatalModel';
import { interactiveKeyOf } from '../src/components/library/libraryInteractive';
import { readPlace, hasInteractive, isGuidelineBook } from '../src/components/guidelines/guidelinesModel';

const front = [cover, preface, forward, acknowledgement, committee, contributors, chapterAuthors, sectionAuthors, abbreviations];
const sections = [s11, s12, s13, s14, s15, s16];
const book = [...front, ...sections, ...ch234, ...ch59all, ...ch1013];
const all = (sec) => sec.blocks.flatMap((b) => blockLines(b, sec.charts, sec.forms, sec.signatures)).join('\n');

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

    it('has the front matter and all 13 chapters in the app, in book order', () => {
        const ids = [...FRONT_MATTER.sections, ...CHAPTERS.flatMap((c) => c.sections)].map((x) => x.id);
        expect(builtIds()).toEqual(ids);
        expect(book.map((x) => x.id)).toEqual(ids.slice(0, book.length));
        expect(pickSection('1.4')).toBe('1.4');
        expect(neighbours('abbreviations').next.id).toBe('1.1');
        expect(neighbours('1.1').prev.id).toBe('abbreviations');
        expect(neighbours('1.2').next.id).toBe('1.3');
        expect(neighbours('1.6').next.id).toBe('2.1');
        expect(neighbours('4.9').next.id).toBe('5.1');
        expect(neighbours('9.15').next.id).toBe('10.1');
        expect(neighbours('13.6').next).toBeNull();
    });

    it('has the front matter pages ii-vi and xii-xxv (the printed contents, vii-xi, is the contents page)', () => {
        const pages = front.flatMap((x) => [...new Set(x.blocks.map((b) => b.page))]);
        expect(pages).toEqual(['ii', 'iii', 'iv', 'v', 'vi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx', 'xxi', 'xxii', 'xxiii', 'xxiv', 'xxv']);
        expect(all(cover)).toContain('These organizations assume no responsibility'.replace('These', 'these'));
        // 64 contributors (1. is the header row), 13 chapter authors, all abbreviations
        const rows = (x) => x.blocks.filter((b) => b.type === 'table').flatMap((b) => b.rows);
        expect(rows(contributors)).toHaveLength(64);
        expect(rows(contributors).at(-1)[1]).toEqual(['Zeinelabdeen Karar']);
        expect(rows(chapterAuthors)).toHaveLength(13);
        expect(rows(abbreviations).length).toBeGreaterThan(85);
        expect(sectionAuthors.blocks.filter((b) => b.type === 'table' && !b.cont)).toHaveLength(13);
        expect(rows(committee).map((r) => r[1][0])).toContain('**Dr. Qusay Mohamed Osman Hagelsheikh Eltayeb**');
    });

    it('keeps the signatures and stamps as pictures with their names and titles', () => {
        expect(all(preface)).toContain('Dr. Haider Mohamed Abd alnabi\nDirector General of Curative Medicine');
        expect(all(forward)).toContain('Prof Eisa Osman Elamin Abdalla\nHead of the Sudanese neonatal society');
        expect(all(acknowledgement)).toContain('Dr Qusay Mohamed Osman\nNational Child Health Program Manager');
        expect(all(acknowledgement)).toContain('البرنامج القومي لصحة الطفل');
        const imgs = [...preface.signatures, ...forward.signatures, ...acknowledgement.signatures].flatMap((x) => [x.image, ...x.people.map((p) => p.image)]).filter(Boolean);
        expect(imgs).toHaveLength(5);
    });

    it('lists what each section holds and finds a printed page', () => {
        expect(sectionOutline(s13).filter((o) => o.kind !== 'heading').map((o) => [o.kind, o.text, o.page])).toEqual([
            ['chart', 'Positioning of Thumbs or Fingers', 30], ['chart', 'EPINEPHRINE INDICATIONS', 30],
            ['chart', 'RESUSCITATION EFFECTIVENESS ASSESSMENT', 32], ['chart', 'SUDAN NEONATAL RESUSCITATION FLOWCHART', 33],
        ]);
        expect(sectionOutline(s14).find((o) => o.kind === 'form')).toMatchObject({ text: 'KMC positioning checklist', page: 46 });
        expect(sectionOutline(s11).filter((o) => o.kind === 'heading').map((o) => o.text)).toEqual(['1.1.1 At home:', '1.1.2 At the first order health facility:', '1.1.3 At the rural Hospitals:', '1.1.4 At tertiary care level:']);
        expect(findPage('33', book)).toEqual({ section: '1.3', page: 33 });
        expect(findPage('XII', book)).toEqual({ section: 'contributors', page: 'xii' });
        expect(findPage('120', book)).toEqual({ section: '2.8', page: 120 });
        expect(findPage('560', book)).toEqual({ section: '10.2', page: 560 });
        expect(findPage('713', book)).toEqual({ section: '13.6', page: 713 });
        expect(findPage('900', book)).toBeNull();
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

describe('Chapters 2 to 4 as printed', () => {
    const byId = Object.fromEntries(ch234.map((x) => [x.id, x]));
    it('has all 28 sections, every printed page from 57 to 273 once, in order', () => {
        expect(ch234.map((x) => x.id)).toEqual(CHAPTERS.slice(1, 4).flatMap((c) => c.sections.map((x) => x.id)));
        const pages = ch234.flatMap((x) => [...new Set(x.blocks.map((b) => b.page))]);
        const want = Array.from({ length: 273 - 57 + 1 }, (_, i) => 57 + i).filter((p) => p !== 175 && p !== 202);   // 175 and 202: chapter title pages
        expect(pages).toEqual(want);
    });
    it('keeps doses and numbers word for word', () => {
        expect(all(byId['2.8'])).toContain('Survanta®: 100mg/kg =4 ml/ Kg, can be repeated in 6 hours.');
        expect(all(byId['3.2'])).toContain('Ibuprofen IV (if PDA is diagnosed at <7 days of age): 10 mg/kg → 5 mg/kg q24h × 2 doses (3-day course).');
        expect(all(byId['4.5'])).toContain('Ferrous sulphate (150mg in 5 mL = 30mg elemental iron ⇨6mg/1mL).');
        expect(all(byId['2.5'])).toContain('> 20 or OSI ≥ 10.');
    });
    it('types every chart printed as a picture, and tables printed as pictures cell by cell', () => {
        const pics = ch234.flatMap((x) => x.charts).filter((c) => c.kind === 'figure');
        pics.filter((c) => c.group === 'chart').forEach((c) => expect((c.text || []).length + (c.table ? 1 : 0)).toBeGreaterThan(0));
        const fv = pics.find((c) => c.id === 'fig-244-1');
        expect(fv.table.rows).toHaveLength(10);
        expect(fv.table.rows[9].slice(0, 6)).toEqual([['10'], ['**200***'], ['12.5'], ['15'], ['17.5'], ['19']]);
        const g = tableGrid(fv.table);
        expect(g.rows[0].at(-1)).toMatchObject({ rowSpan: 2 });
        expect(g.rows[1]).toHaveLength(10);
        expect(chartLines(pics.find((c) => c.id === 'fig-186-1'))).toEqual(expect.arrayContaining(['IV Ibuprofen: 10 mg/kg initial dose, then 5 mg/kg at 24-hour intervals × 2 doses']));
    });
    it('has the apnoea record of events (p.95) as a fillable form with its printed columns', () => {
        const f = formsOf(ch234).find((x) => x.id === 'apnoea-record');
        expect(f.page).toBe(95);
        expect(f.columns.map((c) => c.label)).toEqual(['Date', 'Time', 'Apnoea Duration in seconds', 'Lowest O2 Saturation', 'Lowest recorded Heart Rate', 'Description of Events', 'Relation to feed', '*Action, Comments and Name of Observant']);
        expect(f.rows).toBe(9);
        const html = formPageHtml(f, { '0.date': '2026-12-02', '0.duration': '25' });
        expect(html).toContain('2026-12-02');
        expect(html.match(/<tr>/g)).toHaveLength(10);
    });
});

describe('Chapters 5 to 9 as printed', async () => {
    const ch59 = Object.entries(import.meta.glob('../src/components/guidelines/neonatal/content/[5-9].*.json', { eager: true }))
        .map(([, m]) => m.default || m)
        .sort((a, b) => { const x = a.id.split('.').map(Number); const y = b.id.split('.').map(Number); return x[0] - y[0] || x[1] - y[1]; });
    const byId = Object.fromEntries(ch59.map((x) => [x.id, x]));
    const { scoreTotal } = await import('../src/components/guidelines/neonatal/FormView');
    it('has all 43 sections, every printed page from 275 to 548 once, in order', () => {
        expect(ch59.map((x) => x.id)).toEqual(CHAPTERS.slice(4, 9).flatMap((c) => c.sections.map((x) => x.id)));
        const pages = ch59.flatMap((x) => [...new Set(x.blocks.map((b) => b.page))]);
        const want = Array.from({ length: 548 - 275 + 1 }, (_, i) => 275 + i).filter((p) => ![328, 398, 448, 475].includes(p));   // chapter title pages
        expect(pages).toEqual(want);
    });
    it('keeps the Arabic parent page (p.285) right to left, typed from the page', () => {
        const ar = byId['5.2'].blocks.filter((b) => b.lang === 'ar');
        expect(ar[0].text).toBe('معلومات للوالدين حول الارتجاع المعدي المريئي');
        expect(ar.every((b) => b.page === 285)).toBe(true);
    });
    it('restores the coloured status marks the PDF keeps as blank characters', () => {
        const cells = (sec) => sec.blocks.filter((b) => b.type === 'table').flatMap((b) => b.rows.flat(2));
        expect(cells(byId['6.4'])).toEqual(expect.arrayContaining(['✅ Safe', '❌ Unsafe']));
        expect(cells(byId['5.5'])).toEqual(expect.arrayContaining(['🟢 Safe → Monitor', '🟡 Risk → Refer', '🔴 Urgent / High risk']));
    });
    it('reads the sideways labels of the 7.4 tables as whole phrases', () => {
        const t = byId['7.4'].blocks.find((b) => b.type === 'table' && b.page === 431);
        expect(t.header[0]).toEqual(['Environmental Stressors']);
        expect(t.rows.map((r) => r[0][0]).filter(Boolean)).toEqual(['Medical Stressors']);
    });
    it('types every chart printed as a picture', () => {
        const pics = ch59.flatMap((x) => x.charts).filter((c) => c.kind === 'figure' && c.group === 'chart');
        expect(pics.length).toBeGreaterThanOrEqual(26);
        pics.forEach((c) => expect((c.text || []).length + (c.table ? 1 : 0)).toBeGreaterThan(0));
        expect(chartLines(pics.find((c) => c.id === 'fig-488-1'))).toEqual(expect.arrayContaining(['**After first week of life**: 7.5 mg/kg once daily'.replace(/\*\*/g, '')]));
    });
    it('has WAT-1 as a scoring form whose total adds up as printed (0-12)', () => {
        const f = formsOf(ch59).find((x) => x.id === 'wat-1');
        expect(f.groups.flatMap((g) => g.items)).toHaveLength(11);
        const all = Object.fromEntries(f.groups.flatMap((g) => g.items).map((it) => [`0.${it.id}`, String(Math.max(...it.options.map((o) => o[1])))]));
        expect(scoreTotal(f, all, 0)).toBe(12);
        expect(scoreTotal(f, { '0.stools': '1', '0.calm': '2' }, 0)).toBe(3);
        expect(scoreTotal(f, {}, 0)).toBe(0);
    });
    it('has the two-page sepsis surveillance case reporting form (pp.508-509) as one fillable form', () => {
        const f = formsOf(ch59).find((x) => x.id === 'case-report');
        expect(f.pages).toEqual([508, 509]);
        expect(f.sections.map((x) => x.title).filter(Boolean)).toEqual(['Please select appropriate suspecting symptom before filling the form', 'Baby Information', 'Admission Information', 'Maternal History', 'Antibiotic History', 'Intervention', 'Signs and Symptoms of Generalized Infection', 'Laboratory Findings of Generalized Infection', 'Blood culture/CSF culture', 'Antibiotic-Sensitivity/Resistant pattern', 'Final Neonatal Sepsis case classification', 'Final clinical diagnosis', 'Final outcome']);
        expect(byId['9.7'].blocks.find((b) => b.page === 509).type).toBe('formcont');
    });
    it('has the two sepsis surveillance culture forms with every printed field', () => {
        const req = formsOf(ch59).find((x) => x.id === 'culture-request');
        expect(req.sections[1].fields[0].options).toHaveLength(12);
        const res = formsOf(ch59).find((x) => x.id === 'culture-result');
        expect(res.sections.find((x) => x.title === 'Antibiotic Sensitivity/Resistant Pattern').fields).toHaveLength(11);
        const html = formPageHtml(res, { name: 'Test baby', ab0: 'Resistant' });
        expect(html).toContain('Test baby');
        expect(html).toContain('☑ Resistant');
    });
});

describe('Chapters 10 to 13 as printed', () => {
    const byId = Object.fromEntries(ch1013.map((x) => [x.id, x]));
    it('has all 27 sections, every printed page from 550 to 713 once, in order', () => {
        expect(ch1013.map((x) => x.id)).toEqual(CHAPTERS.slice(9).flatMap((c) => c.sections.map((x) => x.id)));
        const pages = ch1013.flatMap((x) => [...new Set(x.blocks.map((b) => b.page))]);
        const want = Array.from({ length: 713 - 550 + 1 }, (_, i) => 550 + i).filter((p) => ![571, 629, 684].includes(p));   // chapter title pages
        expect(pages).toEqual(want);
    });
    it('types every chart printed as a picture', () => {
        const pics = ch1013.flatMap((x) => x.charts).filter((c) => c.kind === 'figure' && c.group === 'chart');
        expect(pics.map((c) => c.id)).toEqual(['fig-554-1', 'fig-557-1', 'rop-prevention-levels', 'fig-563-1', 'fig-592-1', 'fig-594-1', 'fig-605-1', 'fig-606-1', 'fig-610-1', 'fig-623-1', 'fig-624-1', 'fig-625-1', 'fig-626-1', 'fig-685-1', 'hand-hygiene']);
        pics.forEach((c) => expect((c.text || []).length + (c.table ? 1 : 0)).toBeGreaterThan(0));
        const ddh = chartLines(pics.find((c) => c.id === 'fig-624-1')).join('\n');
        expect(ddh).toContain('Acetabular index > 25° = abnormal');
        expect(ddh).toContain('Pavlik Harness OR Tübingen hip abduction brace');
    });
    it('has the two-page ROP screening request form (pp.564-565) as one fillable form', () => {
        const f = formsOf([byId['10.2']]).find((x) => x.id === 'rop-request');
        expect(f.pages).toEqual([564, 565]);
        expect(byId['10.2'].blocks.find((b) => b.page === 565).type).toBe('formcont');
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
        expect(readPlace('?div=Small+%26+Sick+Newborn&sec=protocol&part=1.2-4&topic=1.2')).toMatchObject({ div: 'Small & Sick Newborn', sec: 'protocol', part: '1.2-4', topic: '1.2' });
        expect(readPlace('?div=Small+%26+Sick+Newborn&sec=charts').sec).toBe('charts');
        expect(readPlace('?div=IMNCI&sec=charts').sec).toBe('');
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

describe('The division page', async () => {
    const { default: ProtocolsGuidelines } = await import('../src/components/guidelines/ProtocolsGuidelines');
    const at = (search) => { window.history.replaceState({}, '', `/protocols-guidelines${search}`); };
    it('has the guideline, forms, flowcharts, calculators, growth & bilirubin charts, with Manage as a tab for editors', () => {
        at('?div=Small+%26+Sick+Newborn');
        const html = renderToStaticMarkup(<ProtocolsGuidelines permissions={{ canManageOnlineCourses: true }} />);
        const order = ['pg-sec-protocol', 'pg-sec-forms', 'pg-sec-charts', 'pg-sec-calc', 'pg-sec-plots'].map((id) => html.indexOf(id));
        expect(html).toContain('pg-tab-manage');
        expect(html).not.toContain('pg-tab-settings');
        order.forEach((i) => expect(i).toBeGreaterThan(-1));
        expect([...order].sort((a, b) => a - b)).toEqual(order);
        expect(renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />)).not.toContain('pg-tab-manage');
        // the book's buttons are titles only, without descriptions
        expect(html).not.toContain('pg-guideline-chapters');
        expect(html).not.toContain('Every form of the guideline');
        expect(html).not.toContain('Every calculation of the guideline');
        at('?div=IMNCI');
        const imnci = renderToStaticMarkup(<ProtocolsGuidelines permissions={{}} />);
        ['pg-sec-charts', 'pg-sec-calc', 'pg-sec-plots'].forEach((id) => expect(imnci).not.toContain(id));
        at('');
    });
    it('keeps the calculators and the charts to plot on in the address, for the book only', () => {
        expect(readPlace('?div=Small+%26+Sick+Newborn&sec=calc&part=gir')).toMatchObject({ sec: 'calc', part: 'gir' });
        expect(readPlace('?div=Small+%26+Sick+Newborn&sec=plots&part=bilirubin')).toMatchObject({ sec: 'plots', part: 'bilirubin' });
        expect(readPlace('?div=IMNCI&sec=calc').sec).toBe('');
    });
});

describe('The page', async () => {
    const { default: NeonatalGuideline } = await import('../src/components/guidelines/neonatal/NeonatalGuideline');
    const place = (p = {}) => ({ div: 'Small & Sick Newborn', sec: 'protocol', part: '', topic: '', form: '', q: '', ...p });
    const go = () => {};
    it('opens on the contents page: chapter cards with names, counts and pages, the front matter first, no tabs', () => {
        const html = renderToStaticMarkup(<NeonatalGuideline place={place()} go={go} preloaded={book} />);
        ['ng-contents', 'ng-search', 'ng-toc-menu', 'ng-expand-all', 'ng-collapse-all'].forEach((id) => expect(html).toContain(id));
        // the start is the search, then the contents: no chapter number row, no offline card, no quick row, no PDF
        ['ng-chapter-jump', 'ng-offline', 'ng-quick', 'ng-suggestions'].forEach((id) => expect(html).not.toContain(`data-testid="${id}"`));
        expect(html).toContain('Perinatology Issues');
        expect(html).toContain('Chapter 11 · pp. 571');
        expect(html).toContain('6 sections');
        expect(html.indexOf('id="ng-part-0"')).toBeLessThan(html.indexOf('id="ng-part-1"'));
        // every chapter starts folded on a phone (its list is hidden until it opens; shown on a wide screen)
        expect(html.match(/aria-expanded="true"/g) || []).toHaveLength(0);
        expect(html).not.toContain('ng-tabs');
        expect(html).not.toContain('role="tab"');
        expect(html.match(/data-testid="ng-toc-part"/g)).toHaveLength(14);
        ['1.1', '1.2', '1.3', '1.4', '1.5', '1.6'].forEach((id) => expect(html).toContain(`data-toc-section="${id}"`));
        expect(html).not.toContain('6 of 6 in the app');
        expect(html).not.toContain('Not in the app yet');
        expect(html).not.toContain('ng-section"');
    });
    it('reads a section with contents, the drop-down, page marks, print and previous / next', () => {
        const html = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: '1.2' })} go={go} preloaded={book} />);
        ['ng-back-contents', 'ng-search', 'ng-section-select', 'ng-print', 'ng-pager', 'ng-page', 'ng-callout'].forEach((id) => expect(html).toContain(id));
        expect(html).toContain('data-section="1.2"');
        expect(html).toContain('id="ng-p-19"');
        // every section can be chosen
        expect(html).not.toContain('disabled=""');
        expect(html).toMatch(/<option value="10.1">10.1 {2}Neonatal Hearing Screening<\/option>/);
        expect(html).toMatch(/<option value="2.1">2.1 {2}Oxygen Delivery in Neonates<\/option>/);
        expect(html).toMatch(/<option value="1.3">1.3 {2}Neonatal Resuscitation<\/option>/);
        expect(html).toMatch(/<option value="preface">Preface<\/option>/);
        expect(html).not.toContain('<input type="text"');
    });
    it('has the charts and the forms on pages of their own, each linked to its place in the book', () => {
        const charts = renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'charts' })} go={go} preloaded={book} />);
        // a list by chapter: chapter 1 open, each chart folded until opened
        expect(charts).toContain('ng-charts');
        expect(charts.match(/data-testid="ng-list-part"/g)).toHaveLength(13);
        // only the flowcharts that guide a decision: in chapter 1 the resuscitation flowchart and its assessment
        expect(charts).toContain('2 flowcharts');
        expect(charts.match(/data-list-item=/g)).toHaveLength(2);
        expect(charts).not.toContain('Standard Interventions According to Level of Care');
        expect(chartsOf(book).length).toBe(5 + chartsOf(ch234).length + chartsOf(ch59all).length + chartsOf(ch1013).length);
        expect(charts).not.toContain('data-testid="ng-chart"');
        expect(charts).toContain('SUDAN NEONATAL RESUSCITATION FLOWCHART');
        // any chart still opens there by its id (the quick charts)
        expect(renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'charts', part: 'levels-of-care' })} go={go} preloaded={book} />)).toContain('data-chart="levels-of-care"');
        // a chart opens in a pop-up (a link to one chart opens it there)
        const one = renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'charts', part: 'sudan-resuscitation-flowchart' })} go={go} preloaded={book} />);
        expect(one).toContain('data-testid="ng-popup"');
        expect(one).toContain('role="dialog"');
        expect(one.match(/data-testid="ng-chart"/g)).toHaveLength(1);
        expect(one.indexOf('ng-popup')).toBeLessThan(one.indexOf('data-chart="sudan-resuscitation-flowchart"'));
        expect(one).toContain('data-chart="sudan-resuscitation-flowchart"');
        expect(one).toContain('ng-in-book');
        expect(one.replace(/<[^>]+>/g, '')).toContain('Open in the guideline: 1.3 Neonatal Resuscitation · p. 33');
        const forms = renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'forms' })} go={go} preloaded={book} />);
        expect(forms).toContain('ng-forms');
        expect(forms).toContain('>1 form<');
        expect(formsOf(book).map((f) => f.id)).toEqual(['kmc-positioning-checklist', 'apnoea-record', 'wat-1', 'case-report', 'culture-request', 'culture-result', 'rop-request']);
        expect(forms).toContain('KMC positioning checklist');
        expect(forms).not.toContain('ng-popup');
        expect(forms).not.toContain('type="checkbox"');
        const form = renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'forms', part: 'kmc-positioning-checklist' })} go={go} preloaded={book} />);
        expect(form).toContain('data-testid="ng-popup"');
        expect(form.match(/type="checkbox"/g)).toHaveLength(15);
        expect(form).toContain('0 of 15 ticked');
        expect(form).toContain('kmc-logos.webp');
        expect(renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'forms' })} go={go} preloaded={[s11, s12]} />)).toContain('ng-no-forms');
    });
    it('keeps every chart and form in its place in the guideline too', () => {
        const h3 = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: '1.3' })} go={go} preloaded={book} />);
        ['ng-table', 'ng-caption', 'data-chart="sudan-resuscitation-flowchart"', 'data-chart="resuscitation-effectiveness"', 'data-chart="epinephrine-indications"', 'data-chart="thumb-position"', 'ng-decision-open', 'data-testid="ng-decision"'].forEach((x) => expect(h3).toContain(x));
        expect(h3).toContain('rowspan="3"');
        const h4 = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: '1.4' })} go={go} preloaded={book} />);
        expect(h4.match(/data-testid="ng-table"/g)).toHaveLength(7);
        expect(h4).toContain('data-form="kmc-positioning-checklist"');
        const h11 = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: '1.1' })} go={go} preloaded={book} />);
        expect(h11).toContain('data-chart="levels-of-care"');
        const ack = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: 'acknowledgement' })} go={go} preloaded={book} />);
        expect(ack).toContain('ng-signatures');
        expect(ack).toContain('stamp-child-health.webp');
    });
});

describe('Reading tools', async () => {
    const { default: NeonatalGuideline } = await import('../src/components/guidelines/neonatal/NeonatalGuideline');
    const { asDayMonthYear } = await import('../src/components/guidelines/neonatal/FormView');
    const { pushFront, toggleIn } = await import('../src/components/guidelines/neonatal/ngPrefs');
    const fs = await import('node:fs');
    const place = (p = {}) => ({ div: 'Small & Sick Newborn', sec: 'protocol', part: '', topic: '', form: '', q: '', ...p });
    const go = () => {};
    const index = buildIndex(book);

    it('finds a subscript however it is typed (FiO2, FiO_2, FiO₂)', () => {
        expect(norm('FiO_2 and SpO₂ in cmH_2O')).toBe('fio2 and spo2 in cmh2o');
        const sec = (q) => new Set(searchBook(index, q, { limit: 500 }).map((r) => r.id));
        const a = sec('FiO2');
        expect(a.size).toBeGreaterThan(20);
        expect([...sec('FiO_2')]).toEqual([...a]);
        expect([...sec('fio₂')]).toEqual([...a]);
        // 13.6 prints FiO_2: found by "FiO2"
        expect(searchBook(index, 'FiO2', { limit: 500 }).some((r) => r.section === '13.6')).toBe(true);
    });
    it('groups the results by chapter, in book order', () => {
        const groups = groupByChapter(searchBook(index, 'hypoglycaemia', { limit: 500 }));
        expect(groups.length).toBeGreaterThan(1);
        const order = groups.map((g) => CHAPTERS.indexOf(g.chapter));
        expect(order).toEqual([...order].sort((x, y) => x - y));
        expect(groups.reduce((n, g) => n + g.results.length, 0)).toBe(searchBook(index, 'hypoglycaemia', { limit: 500 }).length);
    });
    it('knows the book’s abbreviations and links "Section 4.5.12" to its heading', () => {
        const abbr = abbreviationsOf(book);
        expect(abbr.get('CPAP')).toBe('Continuous positive airway pressure');
        expect(abbr.size).toBeGreaterThan(80);
        const re = abbreviationRe(abbr);
        expect('Use CPAP early; NICU-based.'.match(re)).toEqual(['CPAP']);
        expect(resolveRef('7.4', book)).toEqual({ section: '7.4', part: '' });
        const r = resolveRef('4.5.12', book);
        expect(r).toEqual({ section: '4.5', part: '4.5-54' });
        // the book points to 4.5.20, which 4.5 does not have: the section itself
        expect(resolveRef('4.5.20', book)).toEqual({ section: '4.5', part: '' });
        expect(resolveRef('99.1', book)).toBeNull();
    });
    it('reads a section under a slim bar: contents, sections, on this page, text size, bookmark, print / PDF / WhatsApp', () => {
        const html = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: '2.8' })} go={go} preloaded={book} />);
        ['ng-bar', 'ng-back-contents', 'ng-section-select', 'ng-outline-open', 'ng-zoom-out', 'ng-zoom-in', 'ng-night', 'ng-bookmark', 'ng-menu', 'ng-print', 'ng-send-pdf', 'ng-send-link', 'ng-progress', 'ng-pager'].forEach((id) => expect(html).toContain(`data-testid="${id}"`));
        expect(html).toContain('data-testid="ng-abbr"');
        // "section 7.4 Management of Pain" opens 7.4
        expect(html).toMatch(/data-testid="ng-xref"[^>]*>section 7\.4</);
    });
    it('starts with the search and the contents; suggested searches open under the search box; one search box finds pages and contents too', () => {
        const html = renderToStaticMarkup(<NeonatalGuideline place={place()} go={go} preloaded={book} />);
        expect(html).not.toContain('data-quick=');
        expect(html).not.toContain('data-testid="ng-chapter-jump"');
        expect(html).not.toContain('ng-toc-filter');
        expect(html.match(/type="search"/g)).toHaveLength(1);
        // the suggestions are inside the search: shown only while it is in use
        expect(html).not.toContain('data-testid="ng-suggestions"');
        expect(html.indexOf('ng-search')).toBeLessThan(html.indexOf('ng-contents'));
        const found = renderToStaticMarkup(<NeonatalGuideline place={place({ q: 'resuscitation flowchart' })} go={go} preloaded={book} />);
        expect(found).toContain('data-testid="ng-toc-results"');
        expect(found).toContain('data-testid="ng-toc-hit"');
        const page = renderToStaticMarkup(<NeonatalGuideline place={place({ q: '245' })} go={go} preloaded={book} />);
        expect(page).toContain('data-testid="ng-goto-page"');
        expect(page).toContain('Go to page 245');
        const ids = chartsOf(book).map((c) => c.id);
        QUICK_CHARTS.forEach((c) => expect(ids).toContain(c.id));
    });
    it('puts the quick charts and bookmarks on the division page', async () => {
        const { default: QuickLinks } = await import('../src/components/guidelines/neonatal/QuickLinks');
        const html = renderToStaticMarkup(<QuickLinks go={go} />);
        expect(html.match(/data-quick=/g)).toHaveLength(QUICK_CHARTS.length);
        expect(html).toContain('Resuscitation flowchart');
    });
    it('keeps only decision flowcharts under decision support, and walks the resuscitation flowchart step by step', async () => {
        const { DECISION_CHARTS, isDecisionChart } = await import('../src/components/guidelines/neonatal/neonatalModel');
        const all = chartsOf(book);
        const ids = new Set(all.map((c) => c.id));
        DECISION_CHARTS.forEach((id) => expect(ids.has(id), id).toBe(true));
        expect(all.filter(isDecisionChart).length).toBe(DECISION_CHARTS.length);
        ['levels-of-care', 'thumb-position', 'fig-326-1', 'fig-253-1'].forEach((id) => expect(isDecisionChart({ id })).toBe(false));
        const { flowStep } = await import('../src/components/guidelines/neonatal/ChartView');
        const flow = all.find((c) => c.id === 'sudan-resuscitation-flowchart');
        expect(flowStep(flow, 'term').out).toEqual([{ to: 'routine', label: 'YES' }, { to: 'initial', label: 'NO' }]);
        expect(flowStep(flow, 'adrenaline').out).toEqual([]);
        // every arrow of the printed chart leads to a box of the chart
        flow.edges.forEach((e) => { expect(flow.nodes[e.from]).toBeTruthy(); expect(flow.nodes[e.to]).toBeTruthy(); });
    });
    it('lists every sub-section at the start of a section, right under its title', () => {
        const html = renderToStaticMarkup(<NeonatalGuideline place={place({ topic: '3.1' })} go={go} preloaded={book} />);
        expect(html).toContain('data-testid="ng-section-index"');
        const index = html.slice(html.indexOf('data-testid="ng-section-index"'));
        expect(index.indexOf('3.1.1 Definition')).toBeGreaterThan(-1);
        expect(index.indexOf('3.1.8 Summery')).toBeLessThan(index.indexOf('</nav>'));
        // it comes after the section title and before the first sub-heading in the text
        expect(html.indexOf('ng-section-index')).toBeGreaterThan(html.indexOf('3.1 Initial Management'));
        expect(html).not.toContain('data-testid="ng-source"');
    });
    it('contents helpers: chapter numbers, counts, pages typed in the search, contents matches', () => {
        const byId = Object.fromEntries(book.map((x) => [x.id, x]));
        expect(CONTENTS_ORDER[0].front).toBe(true);
        expect(chapterNumber(PARTS[11])).toBe('11');
        expect(chapterNumber(PARTS[0])).toBe('');
        expect(chapterStats(PARTS[1], byId)).toMatchObject({ sections: 6, from: 1, to: 55, forms: 1 });
        expect(pageQuery('p. 33', book)).toEqual({ section: '1.3', page: 33 });
        expect(pageQuery('xii', book)).toMatchObject({ section: 'contributors' });
        expect(pageQuery('999', book)).toBe(null);
        expect(pageQuery('resuscitation', book)).toBe(null);
        const m = contentsMatches('resuscitation flowchart', book);
        expect(m.find((x) => x.section.id === '1.3').inner.some((o) => o.kind === 'chart')).toBe(true);
        expect(contentsMatches('', book)).toEqual([]);
    });
    it('knows every picture to save for offline use, and each is in the app', () => {
        const pics = picturesOf(book);
        expect(pics.length).toBeGreaterThan(200);
        pics.forEach((p) => expect(fs.existsSync(`public/${p}`), p).toBe(true));
    });
    it('takes dates as dd/mm/yyyy', () => {
        expect(asDayMonthYear('03122026')).toBe('03/12/2026');
        expect(asDayMonthYear('0312')).toBe('03/12');
        expect(asDayMonthYear('3/12/2026x')).toBe('31/22/026');
        const html = renderToStaticMarkup(<NeonatalGuideline place={place({ sec: 'forms', part: 'rop-request' })} go={go} preloaded={book} />);
        expect(html).toContain('placeholder="dd/mm/yyyy"');
        expect(html).not.toContain('type="date" value=""  class="w-full');
        ['ng-form-print', 'ng-form-send', 'ng-form-clear'].forEach((id) => expect(html).toContain(id));
    });
    it('keeps reading lists newest first without repeats', () => {
        expect(pushFront(['1.1', '2.3', '4.5'], '2.3', 3)).toEqual(['2.3', '1.1', '4.5']);
        expect(pushFront(['a', 'b', 'c'], 'd', 3)).toEqual(['d', 'a', 'b']);
        expect(toggleIn(['1.1'], '1.1')).toEqual([]);
        expect(toggleIn([], '1.1')).toEqual(['1.1']);
    });
});

describe('Links to the references', async () => {
    const { BlockView, GuideContext } = await import('../src/components/guidelines/neonatal/BlockView');
    const fs = await import('node:fs');
    const links = JSON.parse(fs.readFileSync('src/components/guidelines/neonatal/referenceLinks.json', 'utf8'));
    const sectionFiles = Object.fromEntries(fs.readdirSync('src/components/guidelines/neonatal/content').map((f) => [f.replace(/\.json$/, ''), f]));
    const itemAt = (block, path) => path.split('.').reduce((list, i, k, all) => (k === all.length - 1 ? list?.[Number(i)] : list?.[Number(i)]?.items), block.items);

    it('points only at citations that are in the book, with a web address', () => {
        let n = 0;
        Object.entries(links).forEach(([sid, blocks]) => {
            expect(sectionFiles[sid], sid).toBeTruthy();
            const section = JSON.parse(fs.readFileSync(`src/components/guidelines/neonatal/content/${sectionFiles[sid]}`, 'utf8'));
            Object.entries(blocks).forEach(([bid, items]) => {
                const block = section.blocks.find((b) => b.id === bid);
                expect(block, bid).toBeTruthy();
                Object.entries(items).forEach(([path, link]) => {
                    n += 1;
                    expect(path === '' ? block.type : itemAt(block, path)?.text, `${bid} ${path}`).toBeTruthy();
                    expect(link.url).toMatch(/^https?:\/\/\S+$/);
                    expect(['doi', 'pubmed', 'pmc', 'web', 'openalex', 'search']).toContain(link.kind);
                });
            });
        });
        expect(n).toBeGreaterThan(150);
    });
    it('shows a link beside a citation found online, and none elsewhere', () => {
        const block = { type: 'ul', id: 'x-1', page: 1, items: [{ text: 'Volpe JJ. Neurology of the newborn.', style: 'disc' }, { text: 'Another book.', style: 'disc' }] };
        const refs = { 'x-1': { 0: { url: 'https://doi.org/10.1/abc', kind: 'doi', title: 'Neurology of the newborn' } } };
        const html = renderToStaticMarkup(<GuideContext.Provider value={{ refs, sections: [] }}><BlockView block={block} /></GuideContext.Provider>);
        expect(html.match(/data-testid="ng-ref-link"/g)).toHaveLength(1);
        expect(html).toContain('href="https://doi.org/10.1/abc"');
        expect(html).toContain('Volpe JJ. Neurology of the newborn.');
        // the citation's own words open the reference too
        expect(html.match(/data-testid="ng-ref-cite"/g)).toHaveLength(1);
        expect(renderToStaticMarkup(<BlockView block={block} />)).not.toContain('ng-ref-link');
    });
    it('describes a work from OpenAlex for the pop-up, and keeps it on the device', async () => {
        const { detailsUrl, abstractText, workDetails, keptDetails } = await import('../src/components/guidelines/neonatal/RefDetails');
        expect(detailsUrl({ kind: 'doi', url: 'https://doi.org/10.1016/s0140-6736(19)32223-8' })).toMatch(/^https:\/\/api\.openalex\.org\/works\/doi:10\.1016\/s0140-6736\(19\)32223-8\?select=/);
        expect(detailsUrl({ kind: 'pubmed', url: 'https://pubmed.ncbi.nlm.nih.gov/35230409/' })).toContain('/works/pmid:35230409?');
        expect(detailsUrl({ kind: 'pmc', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC123456/' })).toContain('/works/pmcid:PMC123456?');
        expect(detailsUrl({ kind: 'web', url: 'https://www.who.int/x' })).toBe('');
        expect(abstractText({ seizures: [1], Neonatal: [0], are: [2], common: [3] })).toBe('Neonatal seizures are common');
        const d = workDetails({ title: 'T', publication_year: 2013, authorships: [{ author: { display_name: 'A B' } }], primary_location: { source: { display_name: 'J Child Neurol' } }, open_access: { is_oa: true, oa_url: 'https://x/oa' }, best_oa_location: { landing_page_url: 'https://x/free', pdf_url: 'https://x/a.pdf' }, ids: { pmid: 'https://pubmed.ncbi.nlm.nih.gov/123' } });
        expect(d).toMatchObject({ title: 'T', year: 2013, journal: 'J Child Neurol', authors: ['A B'], free: 'https://x/free', pdf: 'https://x/a.pdf', pmid: '123' });
        expect(keptDetails('https://doi.org/10.1/none')).toBeNull();
    });
    it('keeps the whole citation when it was printed over several lines', () => {
        expect(Object.values(links).flatMap((b) => Object.values(b).flatMap((i) => Object.values(i))).filter((l) => l.cite).length).toBeGreaterThan(20);
    });
});

describe('Editing the guideline (Manage)', async () => {
    const { withEdits } = await import('../src/components/guidelines/neonatal/NeonatalGuideline');
    const { startingPoint } = await import('../src/components/guidelines/neonatal/GuidelineEditor');
    const printed = { id: '9.9', title: 'Printed', blocks: [{ type: 'p', id: 'a', text: 'printed text', page: 1 }], charts: [], forms: [] };
    it('shows readers an approved section in place of the printed one', () => {
        const [x, y] = withEdits([printed, { id: '9.8', title: 'Other', blocks: [] }], { '9.9': { title: 'Edited', blocks: [{ type: 'p', id: 'a', text: 'new text', page: 1 }], approvedAt: '2026-12-04' } });
        expect(x.title).toBe('Edited');
        expect(x.blocks[0].text).toBe('new text');
        expect(x.edited).toBe('2026-12-04');
        expect(y.title).toBe('Other');
        expect(withEdits([printed])[0]).toBe(printed);
    });
    it('starts the editor from the working copy, else the approved copy, else the printed text', () => {
        expect(startingPoint(printed, null, null).blocks[0].text).toBe('printed text');
        expect(startingPoint(printed, null, { title: 'A', blocks: [{ type: 'p', text: 'approved' }] }).blocks[0].text).toBe('approved');
        expect(startingPoint(printed, { title: 'D', blocks: [{ type: 'p', text: 'draft' }] }, { title: 'A', blocks: [] }).title).toBe('D');
        // a copy: editing it does not change the printed section
        const sp = startingPoint(printed, null, null);
        sp.blocks[0].text = 'changed';
        expect(printed.blocks[0].text).toBe('printed text');
    });
});

describe('Decision support for every flowchart', async () => {
    const { DECISION_FLOWS, walkStep } = await import('../src/components/guidelines/neonatal/decisionFlows');
    const { DECISION_CHARTS, hasDecisionTool } = await import('../src/components/guidelines/neonatal/neonatalModel');
    const { ChartView } = await import('../src/components/guidelines/neonatal/ChartView');
    const all = Object.values(import.meta.glob('../src/components/guidelines/neonatal/content/*.json', { eager: true, import: 'default' }));
    const chart = (id) => all.flatMap((x) => x.charts || []).find((c) => c.id === id);
    it('has a step-by-step walk for every decision flowchart of the book', () => {
        DECISION_CHARTS.forEach((id) => {
            const c = chart(id);
            expect(c, id).toBeTruthy();
            expect(hasDecisionTool(c), id).toBe(true);
        });
        expect(Object.keys(DECISION_FLOWS)).toHaveLength(DECISION_CHARTS.length - 2);
    });
    it('reaches every step of each walk, and every choice leads to a step', () => {
        Object.entries(DECISION_FLOWS).forEach(([id, f]) => {
            const seen = new Set();
            const todo = [walkStep(f).id];
            while (todo.length) {
                const at = todo.pop();
                if (seen.has(at)) continue;
                seen.add(at);
                const step = walkStep(f, at);
                expect(step, `${id} ${at}`).toBeTruthy();
                step.out.forEach((o) => todo.push(o.to));
            }
            expect([...seen].sort(), id).toEqual(Object.keys(f.n).sort());
        });
    });
    it('uses the printed words of the chart', () => {
        const words = (c) => (c.text || []).join(' ') + JSON.stringify(c.table || '');
        const flat = (s) => s.replace(/[*#>~]/g, '').replace(/\s+/g, ' ').trim();
        // e.g. pulse oximetry: the questions and the answers as printed
        const f = DECISION_FLOWS['fig-179-1'];
        expect(walkStep(f).out.map((o) => o.label)).toEqual(['No', 'Yes']);
        const text = flat(words(chart('fig-179-1')));
        Object.values(f.n).flatMap((n) => n.t).forEach((l) => expect(text).toContain(flat(l).replace(/^- /, '')));
    });
    it('opens a flowchart on the step-by-step Decision support, with Picture beside it (no typed text, no whole flow)', () => {
        const html = renderToStaticMarkup(<ChartView chart={chart('fig-306-1')} />);
        expect(html).not.toContain('>Typed<');
        expect(html).not.toContain('Whole flow');
        expect(html).toContain('data-testid="ng-decision-open"');
        expect(html).toContain('data-testid="ng-decision-step"');
        expect(html).toContain('>Picture<');
        expect(html).not.toContain('fig-306-1.webp');
    });
});

describe('Calculators', async () => {
    const calc = await import('../src/components/guidelines/neonatal/calculators');
    const { default: Calculators, CALC_TABS } = await import('../src/components/guidelines/neonatal/Calculators');
    it('calculates as the book does', () => {
        expect(calc.gir(10, 70)).toBeCloseTo(4.86, 2); // 4.1: D10 at 70 ml/kg/day = 4.86 mg/kg/min
        expect(calc.naDeficit(118, 1.4)).toBeCloseTo(14.3, 1); // 4.1: (135-118) x 0.6 x 1.4 = 14.3
        expect(calc.petVolume(85, 3, 70, 55)).toBeCloseTo(54.6, 1);
        expect(calc.petVolume(85, 3, 50, 55)).toBeNaN();
        expect(calc.fluidOverload(0.5, 0.2, 3)).toBeCloseTo(10, 5);
        expect(calc.gfr(45, 0.5)).toBeCloseTo(29.7, 1);
        expect(calc.oxygenationIndex(12, 100, 40)).toBe(30);
        expect(calc.oxygenationIndex(12, 1, 40)).toBe(30);
        expect(calc.correctedAge(30, 0, 28)).toMatchObject({ pmaText: '34 weeks 0 days' });
        expect(calc.infusionRate(5, 2, 30, 50)).toBeCloseTo(1, 5); // 5 mcg/kg/min, 2 kg, 30 mg in 50 ml = 1 ml/h
        expect(calc.infusionDose(1, 2, 30, 50)).toBeCloseTo(5, 5);
        const drug = (n) => calc.DRUGS.find((d) => d.name === n);
        const pheno = drug('Phenobarbital');
        expect(calc.workDose(pheno, pheno.doses[0], 3).dose).toBe('60');
        // a per-day maintenance dose is divided into its doses, with the day total
        expect(calc.workDose(pheno, pheno.doses[2], 3)).toMatchObject({ dose: '4.5 – 7.5', day: '9 – 15 mg/day', freq: expect.stringContaining('every 12 hours') });
        // the age picks the dose: gentamicin 5 mg/kg in the first week, 7.5 after
        const genta = drug('Gentamicin');
        expect(calc.dosesForAge(genta, 3).map((d) => d.lo)).toEqual([5]);
        expect(calc.dosesForAge(genta, 10).map((d) => d.lo)).toEqual([7.5]);
        expect(calc.dosesForAge(genta, '')).toHaveLength(2);
        expect(calc.workDose(drug('Ampicillin'), calc.dosesForAge(drug('Ampicillin'), 10)[0], 2)).toMatchObject({ dose: '100', day: '300 mg/day' });
        // a printed maximum caps the dose
        const inh = drug('Isoniazid (H)');
        expect(calc.workDose(inh, inh.doses[0], 25).warn).toContain('300');
        expect(calc.workDose(inh, inh.doses[0], 25).dose).toBe('250 – 300');
        expect(calc.workDose(pheno, pheno.doses[0], '').dose).toBe('');
    });
    it('cites a section of the book for every calculator and dose', () => {
        const ids = new Set(CHAPTERS.flatMap((c) => c.sections.map((x) => x.id)));
        calc.CALCS.forEach((c) => { expect(ids.has(c.sec), c.id).toBe(true); expect(c.printed.length).toBeGreaterThan(0); });
        calc.DRUGS.forEach((d) => { expect(ids.has(d.sec), d.name).toBe(true); expect(calc.DRUG_GROUPS).toContain(d.group); });
        calc.INFUSIONS.forEach((r) => expect(ids.has(r[2]), r[0]).toBe(true));
    });
    it('opens a calculator by its name in the address, with its printed words', () => {
        const html = renderToStaticMarkup(<Calculators place={{ part: 'gir' }} go={() => {}} />);
        expect(html).toContain('data-calc="gir"');
        expect(html.indexOf('data-testid="ng-calc-baby"')).toBeLessThan(html.indexOf('data-calc="gir"'));
        expect(html).toContain('data-field="age"');
        // without a calculator in the address the grouped menu shows
        const menu = renderToStaticMarkup(<Calculators place={{ part: '' }} go={() => {}} />);
        expect(menu).toContain('data-testid="ng-calc-tabs"');
        expect(menu).not.toContain('data-testid="ng-calc"');
        expect(html).toContain('4.17'); // the defaults: 10% at 60 ml/kg/day
        expect(html).toContain('% glucose x fluid rate (mL/kg/day) / 144');
        expect(CALC_TABS.map((x) => x.id)).toEqual(expect.arrayContaining(['fluids', 'feeds', 'gir', 'sodium', 'exchange', 'pet', 'doses', 'infusions']));
        expect(renderToStaticMarkup(<Calculators place={{ part: 'doses' }} go={() => {}} />)).toContain('data-testid="ng-doses"');
    });
});

describe('Growth & bilirubin charts', async () => {
    const p = await import('../src/components/guidelines/neonatal/plotCharts');
    const { default: Plotters } = await import('../src/components/guidelines/neonatal/Plotters');
    it('places values on the printed charts by their measured axes', () => {
        const f = p.PLOTS['fenton-boys'];
        expect(p.toPx(f, 'x', 40)).toBeCloseTo(866, 0);
        expect(p.toPx(f, 'kg', 3.5)).toBeCloseTo(1017.4, 0);
        expect(p.toPx(f, 'cm', 45)).toBeCloseTo(344, 0);
        expect(p.fromPx(f, 'x', p.toPx(f, 'x', 33.5))).toBeCloseTo(33.5, 5);
        const b = p.PLOTS.bilirubin;
        expect(p.toPx(b, 'y', 10)).toBeCloseTo(409.5, 0);
        expect(p.toPx(b, 'x', 60)).toBeCloseTo(624.5, 0);
    });
    it('tells where a bilirubin is among the printed percentile lines', () => {
        expect(p.lineAt(p.BILI_LINES[0].pts, 18)).toBe(9);
        expect(p.lineAt(p.BILI_LINES[0].pts, 90)).toBe(17);
        expect(p.biliPlace(24, 12).text).toContain('95th percentile line (High risk)');
        expect(p.biliPlace(24, 10).text).toContain('75th');
        expect(p.biliPlace(24, 7).text).toContain('40th');
        expect(p.biliPlace(48, 3).text).toContain('Below the 5th');
        expect(p.biliPlace(-1, 3)).toBeNull();
    });
    it('shows the chart picked in the address', () => {
        const html = renderToStaticMarkup(<Plotters place={{ part: 'bilirubin' }} go={() => {}} />);
        expect(html).toContain('fig-308-1.webp');
        expect(html).toContain('data-plot="bilirubin"');
        expect(renderToStaticMarkup(<Plotters place={{ part: '' }} go={() => {}} />)).toContain('fig-253-1.webp');
    });
});

describe('Neonatal guidelines: safety of the interactive tools (clinical review, December 2026)', async () => {
    const calc = await import('../src/components/guidelines/neonatal/calculators');
    const plot = await import('../src/components/guidelines/neonatal/plotCharts');
    const { EMERGENCIES, DECISION_CHARTS, allSections } = await import('../src/components/guidelines/neonatal/neonatalModel');

    it('never works out a dose for a weight no newborn has, and offers grams for 1500 "kg"', () => {
        const w = calc.weightCheck('1500', 'kg');
        expect(w.state).toBe('invalid');
        expect(w.kg).toBeNaN();
        expect(w.text).toContain('Did you mean 1500 g (1.5 kg)?');
        expect(w.suggest).toMatchObject({ unit: 'g', kg: 1.5 });
        expect(calc.weightCheck('1500', 'g')).toMatchObject({ state: 'ok', kg: 1.5 });
        expect(calc.weightCheck('1.5', 'kg')).toMatchObject({ state: 'ok', kg: 1.5, text: '1500 g (1.5 kg)' });
        expect(calc.weightCheck('0.4', 'kg').state).toBe('unusual');
        expect(calc.weightCheck('6', 'kg').state).toBe('unusual');
        expect(calc.weightCheck('0.1', 'kg').state).toBe('invalid');
        expect(calc.weightCheck('', 'kg').state).toBe('empty');
        // A calculator given a weight out of range shows nothing.
        const resus = calc.CALCS.find((c) => c.id === 'resus');
        expect(resus.run(calc.valuesOf(resus, { wt: '1500' }))).toEqual([]);
        expect(resus.run(calc.valuesOf(resus, { wt: '1.5' }))[0].value).toContain('0.3');
    });

    it('refuses impossible FiO2 and shows the FiO2 it used', () => {
        expect(calc.fio2Fraction(80, 'pct')).toBe(0.8);
        expect(calc.fio2Fraction(0.8, 'frac')).toBe(0.8);
        expect(calc.fio2Fraction(800, 'pct')).toBeNaN();
        expect(calc.fio2Fraction(15, 'pct')).toBeNaN();
        const oi = calc.CALCS.find((c) => c.id === 'oi');
        const run = (typed) => oi.run(calc.valuesOf(oi, typed));
        expect(run({ map: '15', fio2: '80', pao2: '40' }).find((r) => r.label.startsWith('OI ='))?.value).toBe('30');
        expect(run({ map: '15', fio2: '0.8', pao2: '40', fu: 'frac' }).find((r) => r.label.startsWith('OI ='))?.value).toBe('30');
        expect(run({ map: '15', fio2: '800', pao2: '40' }).some((r) => r.label.startsWith('OI ='))).toBe(false);
        expect(run({ map: '15', fio2: '80', pao2: '0' }).some((r) => r.label.startsWith('OI ='))).toBe(false);
        expect(calc.fieldError({ label: 'FiO2', min: 0.21, max: 100 }, '800')).toContain('Not possible');
    });

    it('works out fluid overload in mL, urine output and weight gain as the book prints them', () => {
        const k = calc.CALCS.find((c) => c.id === 'kidney');
        const rows = k.run(calc.valuesOf(k, { wt: '3', in: '500', out: '200', urine: '36', hours: '24' }));
        expect(rows.find((r) => r.label.startsWith('% fluid overload')).value).toBe('10');
        expect(rows.find((r) => r.label === 'Urine output').value).toBe('0.5');
        expect(rows.some((r) => r.tone === 'warn' && String(r.value).includes('Oliguria'))).toBe(true);
        const g = k.run(calc.valuesOf(k, { wt: '2', cm: '45', scr: '44.2', su: 'umol' })).find((r) => r.label.startsWith('GFR'));
        expect(g.value).toBe('29.7');
        expect(calc.weightGain(1.5, 1.71, 7)).toBeCloseTo(20, 1);
        expect(calc.urineOutput(36, 24, 3)).toBeCloseTo(0.5, 5);
    });

    it('converts the bilirubin when its unit is changed, never re-reading the number', () => {
        expect(plot.convertBili('15', 'mg', 'umol')).toBe('257');
        expect(plot.convertBili('257', 'umol', 'mg')).toBe('15');
        expect(plot.convertBili('', 'mg', 'umol')).toBe('');
    });

    it('raises the book’s red flags for early or fast-rising jaundice', () => {
        const early = plot.biliFlags(12, 16);
        expect(early.flags.map((f) => f.title)).toEqual(expect.arrayContaining(['URGENT — jaundice within the first 24 hours', 'Red flag for pathological jaundice (5.5.3)']));
        expect(early.flags[0].lines[0]).toContain('URGENT REFERRAL');
        expect(plot.biliFlags(60, 10).flags).toEqual([]);
        const fast = plot.biliFlags(36, 12, { h: 30, mg: 8 });
        expect(fast.rate).toBeCloseTo(0.667, 2);
        expect(fast.flags.some((f) => f.title === 'Rising fast (5.5)')).toBe(true);
        expect(plot.biliFlags(72, 18).flags.some((f) => f.lines[0].includes('> 17 mg/dL'))).toBe(true);
    });

    it('plots growth at the postmenstrual age and gives the weight gain between points', () => {
        expect(plot.pmaOf(28, 42)).toBe(34);
        expect(plot.gainBetween({ ga: 30, wt: 1.2 }, { ga: 31, wt: 1.326 })).toBeCloseTo(15, 1);
        expect(plot.PLOTS['fenton-boys'].edition).toContain('third-generation');
    });

    it('opens every emergency at a flowchart or section of the book, and numbers the chapters 1 to 13', () => {
        const ids = new Set(allSections().map((x) => x.id));
        EMERGENCIES.forEach((e) => {
            if (e.chart) expect(DECISION_CHARTS, e.name).toContain(e.chart);
            else expect(ids.has(e.section), e.name).toBe(true);
        });
        expect(CHAPTERS.map((c) => c.label)).toEqual(CHAPTERS.map((_, i) => `CHAPTER (${i + 1})`));
    });
});

describe('spelling corrections to the printed book', () => {
    const all = Object.values(import.meta.glob('../src/components/guidelines/neonatal/content/*.json', { eager: true })).map((m) => m.default || m);
    // what a reader sees: everything but the text kept from the PDF for checking
    const shown = (x) => JSON.stringify(x, (k, v) => (k === 'pdfText' || k === 'corrections' ? undefined : v));
    it('no printed misspelling is shown, and each section lists its corrections', () => {
        const text = all.map(shown).join('\n');
        for (const w of ['Declaimer', 'TACHYARRHYTHIIA', 'Capillry', 'Abnoraml', 'INTERVENTTION', 'GASTROSCHESIS', 'Hypeglycaemia', 'Medazolam', 'Fentannyl',
            'Givc Hydrocortisone', 'alrway', 'emplric', 'ambiotics', 'improvenet', 'Breadfeeding', 'skin-to-stin', 'mmoll/L', 'FiO_2', 'cmH_2O', 'Hirschsprung’s s ',
            '3nd flush NK', 'remains±60', 'Gesping', 'normoglyceamia', 'fontannel', 'Macgill', 'billirubin', 'hypotoniaa', 'Staph aures', 'touching the the']) {
            expect(text, w).not.toContain(w);
        }
        const n = all.reduce((s, x) => s + (x.corrections?.length || 0), 0);
        expect(n).toBeGreaterThanOrEqual(85);
        const s33 = all.find((x) => x.id === '3.3');
        expect(s33.corrections.map((c) => c.corrected)).toContain('empiric');
        expect(shown(s33)).toContain('Give Hydrocortisone 1 mg/kg IV repeat every & hours');   // the missing number stays for the committee
        expect(FRONT_MATTER.sections.map((x) => x.title)).toEqual(expect.arrayContaining(['Cover and Disclaimer', 'Foreword']));
    });
    it('clinical values the book leaves unclear stay as printed', () => {
        const s13 = shown(all.find((x) => x.id === '1.3'));
        expect(s13).toContain('85%-85%');
        expect(s13).toContain('50ses');
        expect(s13).toContain('3 ml flush NS');
        // wording and cross-references the book itself answers are corrected
        expect(shown(all.find((x) => x.id === '4.5'))).toContain('See Sections 4.5.12–4.5.13 for');
        expect(shown(all.find((x) => x.id === '4.5'))).not.toContain('4.5.20');
        expect(shown(all.find((x) => x.id === '3.3'))).toContain('identify infection.');
        const ivs = all.find((x) => x.id === '11.6').charts.flatMap((c) => c.text || []).filter((l) => l === '- IV fluids + TPN');
        expect(ivs).toHaveLength(1);
    });
});
