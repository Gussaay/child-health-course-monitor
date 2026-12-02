// blocks.json (export_tracked.py) → Word file with tracked changes and comments.
//   node tracked_docx.cjs <blocks.json> <out.docx>
const fs = require('fs');
const {
  Document, Packer, Paragraph, TextRun, InsertedTextRun, DeletedTextRun, HeadingLevel, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, ImageRun, AlignmentType, LevelFormat, CommentRangeStart, CommentRangeEnd,
  CommentReference, PageBreak, Footer, PageNumber,
} = require('docx');

const [inp, out] = process.argv.slice(2);
const { blocks, decisions } = JSON.parse(fs.readFileSync(inp, 'utf8'));
const AUTHOR = 'NCHP review';
const DATE = '2026-12-02T00:00:00Z';
const FONT = 'Calibri';
const CONTENT_W = 9638; // A4 minus 2 cm margins, in DXA
let rev = 1;
const comments = [];

function runs(segs, opts = {}) {
  const out = [];
  for (const [k, s] of segs) {
    if (!s) continue;
    const base = { text: s, font: FONT, size: opts.size || 22, bold: opts.bold };
    if (k === 'ins') out.push(new InsertedTextRun({ ...base, id: rev++, author: AUTHOR, date: DATE }));
    else if (k === 'del') out.push(new DeletedTextRun({ ...base, id: rev++, author: AUTHOR, date: DATE }));
    else out.push(new TextRun(base));
  }
  return out;
}

// the kind shared by every changed segment when the whole paragraph is new or removed, else 'eq'
function allKind(segs) {
  const ks = new Set(segs.filter(([, s]) => s && s.trim()).map(([k]) => k));
  return ks.size === 1 && !ks.has('eq') ? [...ks][0] : 'eq';
}

function withComment(children, note) {
  if (!note) return children;
  const id = comments.length;
  comments.push({
    id, author: AUTHOR, date: new Date(DATE),
    children: note.split('\n').map((l) => new Paragraph({ children: [new TextRun({ text: l, size: 18 })] })),
  });
  return [new CommentRangeStart(id), ...children, new CommentRangeEnd(id),
    new TextRun({ children: [new CommentReference(id)] })];
}

const HEAD = { h1: HeadingLevel.HEADING_1, h2: HeadingLevel.HEADING_2, h3: HeadingLevel.HEADING_3, h4: HeadingLevel.HEADING_4 };

function para(b) {
  const segs = b.segs;
  if (HEAD[b.style]) {
    return new Paragraph({ heading: HEAD[b.style], pageBreakBefore: b.style === 'h1', children: withComment(runs(segs), b.comment) });
  }
  if (b.style === 'li') {
    const lvl = Math.min(b.lvl || 0, 2);
    const m = b.marker || '';
    if (m === '•' || m === '●' || m === '') {
      return new Paragraph({ numbering: { reference: 'bul', level: lvl }, spacing: { after: 40 }, children: withComment(runs(segs), b.comment) });
    }
    return new Paragraph({
      indent: { left: 360 + lvl * 360, hanging: 360 }, spacing: { after: 40 },
      children: withComment([...runs([[allKind(segs), m + '\t']]), ...runs(segs)], b.comment),
    });
  }
  return new Paragraph({ spacing: { after: 100 }, children: withComment(runs(segs), b.comment) });
}

function cellParas(segs, header, note) {
  // split each segment on new lines into separate paragraphs, keeping the change kind
  const paras = [[]];
  for (const [k, s] of segs) {
    const parts = String(s).split('\n');
    parts.forEach((p, i) => { if (i > 0) paras.push([]); if (p) paras[paras.length - 1].push([k, p]); });
  }
  return paras.map((ps, i) => new Paragraph({ spacing: { after: 20 },
    children: i === 0 && note ? withComment(runs(ps, { size: 19, bold: header }), note) : runs(ps, { size: 19, bold: header }) }));
}

function table(b) {
  const ncol = Math.max(...b.rows.map((r) => r.length));
  const w = Math.floor(CONTENT_W / ncol);
  const widths = Array(ncol).fill(w);
  widths[ncol - 1] = CONTENT_W - w * (ncol - 1);
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'BFC7D5' };
  const borders = { top: border, bottom: border, left: border, right: border };
  const rows = b.rows.map((r, ri) => new TableRow({
    children: Array.from({ length: ncol }, (_, c) => new TableCell({
      width: { size: widths[c], type: WidthType.DXA }, borders,
      shading: ri === 0 ? { type: ShadingType.CLEAR, fill: 'EEF2F6', color: 'auto' } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: cellParas(r[c] || [['eq', '']], ri === 0, ri === 0 && c === 0 ? b.comment : null),
    })),
  }));
  const t = new Table({ width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: widths, rows });
  const out = [];
  out.push(t, new Paragraph({ spacing: { after: 80 }, children: [] }));
  return out;
}

function img(b) {
  const maxW = 430, maxH = 330; // points-ish (px at 96 dpi)
  const s = Math.min(maxW / b.w, maxH / b.h, 1);
  return new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { after: 120 },
    children: [new ImageRun({ type: b.ext === 'png' ? 'png' : 'jpg', data: fs.readFileSync(b.path),
      transformation: { width: Math.round(b.w * s), height: Math.round(b.h * s) } })],
  });
}

// Front: how to use + decisions sheet (plain text, not tracked — delete before publishing).
const P = (text, o = {}) => new Paragraph({ spacing: { after: o.after ?? 100 }, heading: o.heading,
  children: [new TextRun({ text, font: FONT, size: o.size || 22, bold: o.bold, italics: o.italics, color: o.color })] });
const front = [
  P('Module 1: Essential and Emergency Newborn Care', { heading: HeadingLevel.TITLE }),
  P('Sudan Training Course on Management of Sick and Small Newborns · 2026 · enhanced draft with tracked changes', { italics: true, color: '475569' }),
  P('How to use this file', { heading: HeadingLevel.HEADING_1 }),
  P('Every proposed change is a Word tracked change (Review → Track Changes) by "NCHP review", made word by word against the book\'s '
    + 'text. Accept or reject each one, or use Accept All / Reject All. Rejecting all gives back the original manual; accepting all gives the enhanced text.'),
  P('Changes that need a decision, add new text or fix a case exercise carry a Word comment with the change number (C1 …), the reason and '
    + 'the source. Spelling and wording changes have no comment. The clinical changes follow the recommended option of the decision they '
    + 'belong to (D1–D17 below); if you choose otherwise, reject the changes the comments name with that decision.'),
  P('This front section (to the end of the decisions) is not part of the module: delete it before publishing.', { italics: true, color: 'B45309' }),
  P('Decisions needed (D1–D17)', { heading: HeadingLevel.HEADING_1 }),
];
for (const d of decisions) {
  front.push(P(`${d.id}. ${d.title}`, { heading: HeadingLevel.HEADING_3 }));
  front.push(P('The module says:', { bold: true, after: 20 }));
  d.now.forEach((x) => front.push(new Paragraph({ numbering: { reference: 'bul', level: 0 }, spacing: { after: 20 },
    children: [new TextRun({ text: x, font: FONT, size: 21 })] })));
  front.push(new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: 'Recommended: ', bold: true, font: FONT, size: 22 }), new TextRun({ text: d.rec, font: FONT, size: 22 })] }));
  front.push(new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: 'Why: ', bold: true, font: FONT, size: 21 }), new TextRun({ text: d.why, font: FONT, size: 21 })] }));
  front.push(P('☐ Accept     ☐ Keep the book as it is     ☐ Other: ____________________________', { after: 160 }));
}

const body = [];
for (const b of blocks) {
  if (b.type === 'para') body.push(para(b));
  else if (b.type === 'table') body.push(...table(b));
  else if (b.type === 'img') body.push(img(b));
}

const hs = (size, color, before, after) => ({ run: { font: FONT, size, bold: true, color }, paragraph: { spacing: { before, after }, keepNext: true } });
const doc = new Document({
  creator: AUTHOR, title: 'Module 1 - enhanced draft with tracked changes',
  features: { trackRevisions: true },
  comments: { children: comments },
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [],
    title: { run: { font: FONT, size: 40, bold: true, color: '0F3D5E' }, paragraph: { spacing: { before: 0, after: 120 } } },
    heading1: hs(34, '0F3D5E', 240, 140),
    heading2: hs(28, '0F3D5E', 240, 100),
    heading3: hs(24, '155E75', 200, 80),
    heading4: hs(22, '0F172A', 160, 40),
  },
  numbering: { config: [{ reference: 'bul', levels: [0, 1, 2].map((l) => ({
    level: l, format: LevelFormat.BULLET, text: l === 1 ? '–' : '•', alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 360 + l * 360, hanging: 300 } } } })) }] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: 'Module 1 · enhanced draft · page ', size: 16, color: '94A3B8' }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '94A3B8' })] })] }) },
    children: [...front, ...body],
  }],
});
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(out, buf); console.log(out, comments.length, 'comments', rev - 1, 'revisions'); });
