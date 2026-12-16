import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import doc from '../src/components/guidelines/rh/content/maternal-death.json';
import { buildGuideline } from '../scripts/rh-guideline/build.mjs';
import {
    blocksOfType, buildIndex, search, sectionList, findSection, plain, blockLines,
    meows, meowsScore, shockIndex, sepsisFluids, bpClass, heparin, apttAdjust, lmwhTreatment, lmwhProphylaxis, lmwhTherapeutic, vteRisk, ursodiol,
} from '../src/components/guidelines/rh/rhModel';
import { Block } from '../src/components/guidelines/rh/RhBlocks';
import RhGuideline from '../src/components/guidelines/rh/RhGuideline';
import { BUILTIN_GUIDELINES, RH_GROUP, ageOfDivision, guidelineOfDivision, guidelinesOfAge, isAgeGroup } from '../src/components/guidelines/guidelineCatalog';
import { readPlace, isRhBook } from '../src/components/guidelines/guidelinesModel';
import { interactiveTargetsFor } from '../src/components/library/libraryModel';

const allBlocks = () => {
    const out = [];
    const walk = (bs) => bs.forEach((b) => { out.push(b); if (b.blocks) walk(b.blocks); });
    doc.chapters.forEach((c) => c.sections.forEach((s) => walk(s.blocks)));
    return out;
};

describe('RH guideline content (Maternal Death protocols 2025)', () => {
    it('is what the typed source builds (run node scripts/rh-guideline/build.mjs after editing it)', () => {
        expect(JSON.parse(JSON.stringify(buildGuideline()))).toEqual(doc);
    });
    it('has the chapters of the book in order', () => {
        expect(doc.chapters.map((c) => c.title)).toEqual([
            'About this protocol', 'Post Partum Hemorrhage', 'Sepsis', 'Hypertension in Pregnancy',
            'Acute Venous Thromboembolism (VTE) In Pregnancy & The Puerperium', 'Jaundice In Pregnancy', 'References',
        ]);
    });
    it('accounts for every one of the 89 printed pages', () => {
        const pages = new Set(allBlocks().map((b) => b.page).filter(Boolean));
        Object.keys(doc.notBuilt).forEach((p) => pages.add(Number(p)));
        for (let p = 1; p <= 89; p += 1) expect(pages.has(p), `page ${p}`).toBe(true);
    });
    it('has the 17 numbered tables, 8 flow charts and 3 forms', () => {
        const captions = allBlocks().filter((b) => b.type === 'table').map((b) => plain(b.caption || ''));
        for (let n = 1; n <= 17; n += 1) expect(captions.some((c) => new RegExp(`^Table ${n}\\b`).test(c)), `Table ${n}`).toBe(true);
        expect(blocksOfType(doc, 'flow').map((x) => x.block.id)).toEqual(['fig1', 'fig2', 'fig7', 'fig9', 'fig10', 'fig16', 'fig17', 'fig18']);
        expect(blocksOfType(doc, 'form').map((x) => x.block.id)).toEqual(['fig3', 'fig5', 'fig8']);
    });
    it('gives every form grid row one cell per column', () => {
        blocksOfType(doc, 'form').forEach(({ block }) => block.items.filter((it) => it.kind === 'grid')
            .forEach((g) => g.rows.forEach((r) => expect(r.length, `${block.id} ${JSON.stringify(r)}`).toBe(g.columns.length))));
    });
    it('keeps printed wording, misprints included', () => {
        const text = allBlocks().flatMap(blockLines).map(plain).join('\n');
        expect(text).toContain('Maternal mortality is unacceptably high.');
        expect(text).toContain('[CGI 07]');
    });
    it('renders every block without error', () => {
        allBlocks().forEach((b) => expect(() => renderToStaticMarkup(<Block b={b} />)).not.toThrow());
    });
});

describe('RH guideline search', () => {
    const index = buildIndex(doc);
    it('finds a drug with where it is printed', () => {
        const hits = search(index, 'tranexamic');
        expect(hits.length).toBeGreaterThan(0);
        expect(hits[0].chapter).toBe('Post Partum Hemorrhage');
        expect(hits[0].page).toBeGreaterThan(12);
    });
    it('ignores case and needs every word', () => {
        expect(search(index, 'MAGNESIUM sulphate').length).toBe(search(index, 'magnesium SULPHATE').length);
        expect(search(index, 'magnesium zzzz')).toEqual([]);
    });
    it('opens a section by its topic', () => {
        const list = sectionList(doc);
        const s = findSection(doc, 'vte/treatment');
        expect(s.chapter.id).toBe('vte');
        expect(findSection(doc, 'nope/x')).toEqual(list[0]);
    });
});

describe('RH guideline calculators (printed rules)', () => {
    it('MEOWS (Table 2): one red or two yellow call the doctor', () => {
        expect(meows({ rr: 16, hr: 80 }).trigger).toBe(false);
        expect(meows({ rr: 8 }).trigger).toBe(true);
        expect(meows({ hr: 110, temp: 37.8 }).trigger).toBe(true);
    });
    it('MEOWS score (Figure 8)', () => {
        expect(meowsScore({ rr: 22, hr: 105, oxygen: 'Yes' }).total).toBe(5);
    });
    it('shock index (Table 3)', () => {
        expect(shockIndex(120, 100)).toMatchObject({ value: 1.2, band: { label: 'Moderate Shock' } });
        expect(shockIndex(70, 120).band.label).toBe('No Shock');
    });
    it('sepsis fluids: 30 mL/kg', () => { expect(sepsisFluids(60)).toEqual({ ml: 1800 }); });
    it('blood pressure (Table 7)', () => {
        expect(bpClass(150, 85).level).toBe('hypertension');
        expect(bpClass(130, 112)).toEqual({ level: 'severe', urgent: true });
        expect(bpClass(120, 80).level).toBe('below');
    });
    it('heparin by weight (page 62) and APTT (Table 11)', () => {
        expect(heparin(70)).toMatchObject({ loading: 5600, infusionLow: 1050, infusionHigh: 1750, infusionAverage: 1260, sc12h: 17500 });
        expect(apttAdjust(1.0, 70)[0]).toMatchObject({ change: '+4', bolusUnits: 5600 });
        expect(apttAdjust(1.5, 70).map((r) => r.change)).toEqual(['+2', 'No change']);
        expect(apttAdjust(3.5)[0].action).toBe('Stop infusion 1 hour');
    });
    it('LMWH (Tables 12 and 17)', () => {
        expect(lmwhTreatment(65).enox.dose).toBe('60 mg bd');
        expect(lmwhTreatment(95).enox.dose).toBe('100 mg bd');
        expect(lmwhProphylaxis(45).enox).toBe('20 mg daily');
        expect(lmwhProphylaxis(80).enox).toBe('40 mg daily');
        expect(lmwhProphylaxis(100).enox).toBe('60 mg/day*');
        expect(lmwhTherapeutic(70)).toEqual({ antenatal12h: 70, postnatalDay: 105 });
    });
    it('VTE risk (Tables 14 and 15)', () => {
        expect(vteRisk({ when: 'antenatal', factors: ['a', 'b', 'c'] }).risk).toBe('Intermediate Risk');
        expect(vteRisk({ when: 'antenatal', factors: ['a', 'b'] }).risk).toBe('Lower Risk');
        expect(vteRisk({ when: 'antenatal', factors: ['a', 'b'], admitted: true }).risk).toBe('Intermediate Risk');
        expect(vteRisk({ when: 'postnatal', high: ['x'] }).risk).toBe('High Risk');
        expect(vteRisk({ when: 'postnatal', factors: ['a'] }).risk).toBe('Lower Risk');
    });
    it('ursodeoxycholic acid 10–15 mg/kg/day (page 84)', () => { expect(ursodiol(70)).toEqual({ low: 700, high: 1050 }); });
});

describe('RH guideline in Protocols & Guidelines', () => {
    it('is a draft RH-only guideline under EmONC, in the Reproductive Health group', () => {
        const g = BUILTIN_GUIDELINES.find((x) => x.id === 'rh-maternal-death');
        expect(g).toMatchObject({ div: 'EmONC', ageGroup: 'rh', rhOnly: true, status: 'draft' });
        expect(guidelineOfDivision('EmONC').id).toBe('rh-maternal-death');
        expect(ageOfDivision('EmONC')).toBe('rh');
        expect(guidelinesOfAge(RH_GROUP.key).map((x) => x.id)).toEqual(['rh-maternal-death']);
        expect(isAgeGroup('rh')).toBe(true);
        expect(isRhBook('EmONC')).toBe(true);
    });
    it('keeps its sections in the address', () => {
        expect(readPlace('?div=EmONC&sec=charts&part=fig2')).toMatchObject({ div: 'EmONC', sec: 'charts', part: 'fig2' });
        expect(readPlace('?div=EmONC&sec=calc').sec).toBe('calc');
        expect(readPlace('?div=EmONC&sec=plots').sec).toBe('');
        expect(readPlace('?age=rh').age).toBe('rh');
    });
    it('links the library PDF to it', () => {
        expect(interactiveTargetsFor('EmONC').map((x) => x.key)).toEqual(['EmONC:protocol']);
    });
    it('renders a section, a flow chart, a form and a calculator', () => {
        const go = () => {};
        const html = renderToStaticMarkup(<RhGuideline preloaded={doc} go={go} place={{ div: 'EmONC', sec: 'protocol', topic: 'pph/introduction' }} />);
        expect(html).toContain('Maternal mortality is unacceptably high.');
        expect(html).toContain('data-testid="rh-next"');
        expect(renderToStaticMarkup(<RhGuideline preloaded={doc} go={go} place={{ div: 'EmONC', sec: 'charts', part: 'fig2' }} />)).toContain('rh-flow-fig2');
        expect(renderToStaticMarkup(<RhGuideline preloaded={doc} go={go} place={{ div: 'EmONC', sec: 'forms', part: 'fig3' }} />)).toContain('rh-form-fig3');
        expect(renderToStaticMarkup(<RhGuideline preloaded={doc} go={go} place={{ div: 'EmONC', sec: 'calc', part: 'heparin' }} />)).toContain('rh-calc-heparin');
        const start = renderToStaticMarkup(<RhGuideline preloaded={doc} go={go} place={{ div: 'EmONC', sec: 'protocol' }} />);
        expect(start).toContain('data-testid="rh-contents"');
        expect(start.split('data-testid="rh-toc-chapter"').length - 1).toBe(7);
        expect(start.indexOf('Preface')).toBeLessThan(start.indexOf('Chapter 1'));
        expect(start).toContain('Introduction');
        const forms = renderToStaticMarkup(<RhGuideline preloaded={doc} go={go} place={{ div: 'EmONC', sec: 'forms' }} />);
        expect(forms).toContain('Obstetric Hemorrhage Chart');
    });
});
