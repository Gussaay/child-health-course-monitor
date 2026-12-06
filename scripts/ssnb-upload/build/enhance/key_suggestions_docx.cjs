// Short Word brief: the most important suggestions for Module 1, ranked.
//   node key_suggestions_docx.cjs <decisions.json> <out.docx>
const fs = require('fs');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ShadingType,
  BorderStyle, AlignmentType, LevelFormat, Footer, PageNumber,
} = require('docx');

const [inp, out] = process.argv.slice(2);
const D = Object.fromEntries(JSON.parse(fs.readFileSync(inp, 'utf8')).map((d) => [d.id, d]));
const FONT = 'Calibri';
const W = 9638;

// Ranked groups. `risk` = what can go wrong if the book stays as it is.
const GROUPS = [
  { title: 'A. Patient safety — fix before the next training', note: 'Wrong or conflicting doses and thresholds. A learner following one page can give a different dose from a learner following another.', items: [
    { d: 'D5', short: '40–60 mg/kg load; 40–60 mg/kg/day maintenance (not 5–10)', risk: 'A baby given 5–10 mg/kg/day gets a fraction of the effective dose; seizures continue.' },
    { d: 'D4', short: 'Calcium gluconate 10% 2 mL/kg; MgSO4 50% 0.2 mL/kg — one dose each', risk: 'Two calcium and two magnesium doses in the same section; half-dose or double-dose depending on the page used.' },
    { d: 'D2', short: '2 mL/kg of 10% dextrose everywhere', risk: 'Four different dextrose volumes (2, 2–5, 2.5 mL/kg) for the same emergency.' },
    { d: 'D6', short: 'Treat below 2.0 (term) / 2.6 (preterm); target, wean and discharge at ≥ 2.6', risk: 'A baby at 2.55 mmol/L is "treat" in one line and "normal" in another; weaning and discharge use a different cut-off.' },
    { d: 'D3', short: 'Term 10–20 mL/kg; preterm or cardiogenic 10 mL/kg slowly; reassess', risk: 'The manual gives 20 mL/kg to every baby; preterm and heart-failure babies risk fluid overload and IVH.' },
    { d: 'D11', short: 'Add "preterm < 37 weeks" to the at-risk row; check the case weight (2700 g → probably 1700 g)', risk: 'A 33-week baby is classified "normal" and moved towards discharge; the exercise teaches the wrong answer.' },
    { d: 'D10', short: 'Danger sign: ≥ 38 °C or < 35.5 °C', risk: 'A hypothermic baby (< 35.5 °C) is not flagged as a danger sign.' },
  ] },
  { title: 'B. Bring the module in line with WHO and national practice', note: 'Outdated or vague content that changes what staff do.', items: [
    { d: 'D12', short: 'KMC for every baby < 2000 g, from birth when stable, 8–24 h a day', risk: 'Small babies miss early, prolonged KMC — the intervention with the largest survival benefit for LBW babies.' },
    { d: 'D13', short: 'Describe the AccuTemp heater, WarmPak and BabyWrap used in Sudan', risk: 'Staff are trained on a device Sudan does not use; the SOP and the manual disagree.' },
    { d: 'D1', short: 'Delay the first bath at least 24 hours (minimum 6)', risk: 'Three different bath times in one module and its video.' },
    { d: 'D9', short: 'At least 90 minutes and until the first breastfeed ends', risk: 'Skin-to-skin is stopped at 60 minutes, often before the first breastfeed is complete.' },
    { d: 'D14', short: "Name the eye ointment and Sudan's cord-care policy", risk: 'Learners cannot act on "apply medicine" or "your health authority" without the national choice.' },
    { d: 'D17', short: '"Drink to thirst; feed more often" instead of extra fluids', risk: 'Mothers are told to drink more instead of feeding more often; supply does not improve.' },
    { d: 'D16', short: 'Remove the untraceable quotation; soften two figures', risk: 'A national manual quoting a source that cannot be traced weakens its credibility.' },
  ] },
];

const MISSING = [
  ['The STOP test (seizure or mimic)', 'Exercise 4 asks learners to "apply STOP", but STOP is only in the facilitator guide. Add the 4-line table and "check glucose before any anticonvulsant".'],
  ['Oxygen calculation for the journey', 'Exercise 6 asks "how much oxygen do you need?" — the formula (litres = 2 × flow in L/min × journey minutes; a transfer cylinder holds about 250 L) is only in the guide.'],
  ['Cold shock and warm shock', 'The guide and the cases use them; the manual only mentions "warm extremities". Add a short comparison table, and note that blood pressure falls late.'],
  ['Stabilise before you leave', 'The guide teaches stabilisation (temperature, airway, breathing, circulation, fluids, medicines) as a table; the manual has only a bullet list.'],
  ['Care during transport', 'Skin-to-skin during the journey, feeding on the way, airway position, minimal handling, and the danger signs parents should watch for — in the video and the guide, not in the manual.'],
  ['Case data restored', 'Several exercises were cut short in the manual (shock cases, Baby Mohammed). Restore them from the facilitator guide so the answers can be worked out.'],
];

const SMALLER = [
  ['D7', 'First glucose check: use one timing (30 minutes after the first feed) in both places.'],
  ['D8', 'Cord clamping: one sentence joining EENC (1–3 minutes) and NRP (≥ 30 seconds).'],
  ['D15', 'Add breast-milk storage times to the discharge lesson, matching the video.'],
  ['Structure', 'Sections 2 and 3 are numbered 1.4–1.16; renumber 2.1–2.4 and 3.1–3.9, add learning objectives and a "key points" box at the end of each topic.'],
  ['Language', 'About 400 spelling, grammar and wording fixes (all in the tracked-changes file; no comments needed).'],
];

// ---------- helpers ----------
const run = (text, o = {}) => new TextRun({ text, font: FONT, size: o.size || 22, bold: o.bold, italics: o.italics, color: o.color });
const P = (children, o = {}) => new Paragraph({ spacing: { after: o.after ?? 100, before: o.before ?? 0 }, heading: o.heading, keepNext: o.keepNext,
  children: typeof children === 'string' ? [run(children, o)] : children });
const border = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
const borders = { top: border, bottom: border, left: border, right: border };
const cell = (children, w, fill) => new TableCell({ width: { size: w, type: WidthType.DXA }, borders,
  shading: fill ? { type: ShadingType.CLEAR, fill, color: 'auto' } : undefined,
  margins: { top: 70, bottom: 70, left: 110, right: 110 }, children });
const bullet = (text, size = 21) => new Paragraph({ numbering: { reference: 'bul', level: 0 }, spacing: { after: 30 }, children: [run(text, { size })] });

function itemTable(n, it) {
  const d = D[it.d];
  const L = 1900, R = W - L;
  const row = (label, kids, fill) => new TableRow({ cantSplit: true, children: [
    cell([P([run(label, { bold: true, size: 20, color: '334155' })], { after: 0 })], L, 'F1F5F9'),
    cell(kids, R, fill),
  ] });
  return [
    P([run(`${n}. ${d.title}`, { bold: true, size: 24, color: '0F3D5E' }), run(`   (${d.id})`, { size: 20, color: '64748B' })], { before: 160, after: 60, keepNext: true }),
    new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [L, R], rows: [
      row('The book says', d.now.map((x) => bullet(x, 20))),
      row('Risk if unchanged', [P([run(it.risk, { size: 20 })], { after: 0 })]),
      row('Suggested', [P([run(d.rec, { size: 20, bold: true })], { after: 0 })], 'ECFDF5'),
      row('Basis', [P([run(d.why, { size: 20, italics: true, color: '475569' })], { after: 0 })]),
      row('Decision', [P([run('☐ Accept     ☐ Keep the book     ☐ Other: ______________________', { size: 20 })], { after: 0 })]),
    ] }),
  ];
}

// ---------- content ----------
const kids = [
  P([run('Module 1: Essential and Emergency Newborn Care', { size: 40, bold: true, color: '0F3D5E' })], { after: 60 }),
  P([run('Most important suggestions for the national review', { size: 28, color: '155E75' })], { after: 60 }),
  P([run('Sudan Training Course on Management of Sick and Small Newborns · draft for discussion · December 2026', { size: 20, italics: true, color: '64748B' })], { after: 200 }),
  P('Summary', { heading: HeadingLevel.HEADING_1 }),
  P('The full review of Module 1 proposes about 500 changes (in the tracked-changes Word file). Most are language. This brief keeps only the changes that affect what a health worker does for a baby, ranked by risk. Each item needs a decision from the national team.'),
];

// summary table
let n = 0;
const sumRows = [new TableRow({ tableHeader: true, children: [
  cell([P([run('#', { bold: true, size: 20 })], { after: 0 })], 500, 'E2E8F0'),
  cell([P([run('Suggestion', { bold: true, size: 20 })], { after: 0 })], 6538, 'E2E8F0'),
  cell([P([run('Priority', { bold: true, size: 20 })], { after: 0 })], 1300, 'E2E8F0'),
  cell([P([run('Decision', { bold: true, size: 20 })], { after: 0 })], 1300, 'E2E8F0'),
] })];
GROUPS.forEach((g, gi) => g.items.forEach((it) => {
  n++;
  sumRows.push(new TableRow({ cantSplit: true, children: [
    cell([P([run(String(n), { size: 20 })], { after: 0 })], 500),
    cell([P([run(D[it.d].title, { size: 20, bold: true }), run(' — ' + it.short, { size: 19, color: '475569' })], { after: 0 })], 6538),
    cell([P([run(gi === 0 ? 'Safety' : 'Practice', { size: 20, bold: gi === 0, color: gi === 0 ? 'B91C1C' : '1D4ED8' })], { after: 0 })], 1300, gi === 0 ? 'FEF2F2' : 'EFF6FF'),
    cell([P([run('☐', { size: 22 })], { after: 0 })], 1300),
  ] }));
}));
kids.push(new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [500, 6538, 1300, 1300], rows: sumRows }));
kids.push(P('Plus: six pieces of teaching content the exercises depend on but the manual does not contain (section C).', { before: 120, italics: true, color: '475569' }));

n = 0;
for (const g of GROUPS) {
  kids.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [run(g.title, { size: 32, bold: true, color: '0F3D5E' })] }));
  kids.push(P(g.note, { italics: true, color: '475569' }));
  for (const it of g.items) kids.push(...itemTable(++n, it));
}

kids.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [run('C. Missing content the exercises need', { size: 32, bold: true, color: '0F3D5E' })] }));
kids.push(P('The exercises ask learners to use these, but they appear only in the facilitator guide or the videos. Proposed text for each is in the tracked-changes file.', { italics: true, color: '475569' }));
kids.push(new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [2600, W - 2600], rows: MISSING.map(([a, b]) => new TableRow({ cantSplit: true, children: [
  cell([P([run(a, { bold: true, size: 20 })], { after: 0 })], 2600, 'F1F5F9'),
  cell([P([run(b, { size: 20 })], { after: 0 })], W - 2600),
] })) }));

kids.push(P('D. Smaller fixes', { heading: HeadingLevel.HEADING_1, before: 300 }));
kids.push(new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [1300, W - 1300], rows: SMALLER.map(([a, b]) => new TableRow({ cantSplit: true, children: [
  cell([P([run(a, { bold: true, size: 20 })], { after: 0 })], 1300, 'F1F5F9'),
  cell([P([run(b, { size: 20 })], { after: 0 })], W - 1300),
] })) }));

kids.push(P('Next steps', { heading: HeadingLevel.HEADING_1, before: 300 }));
['The national team decides items 1–14 (tick the boxes above).',
  'Agreed changes are accepted in the tracked-changes file; rejected ones are rejected there.',
  'The same decisions are applied to the online course lessons and checked against Modules 2 and 3 (KMC and glucose appear there too).',
].forEach((t) => kids.push(bullet(t, 22)));

const doc = new Document({
  creator: 'NCHP review', title: 'Module 1 - most important suggestions',
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    heading1: { run: { font: FONT, size: 32, bold: true, color: '0F3D5E' }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true } },
  },
  numbering: { config: [{ reference: 'bul', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 300, hanging: 220 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [
      run('Module 1 · key suggestions · page ', { size: 16, color: '94A3B8' }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '94A3B8', font: FONT })] })] }) },
    children: kids,
  }],
});
Packer.toBuffer(doc).then((b) => { fs.writeFileSync(out, b); console.log(out); });
