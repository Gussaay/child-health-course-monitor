# Builds "Module 1 - enhanced draft for review": the Module 1 manual (sources/m1.json) with the proposed changes in
# m1_edits.py applied and marked, plus a decisions sheet and a list of changes at the front.
#   python3 enhance_m1.py <out.html>          (then render.cjs <out.html> <out.pdf>)
import html, json, os, re, sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import m1_edits as E

SRC = os.path.join(HERE, '..', 'sources', 'm1.json')
FIG = os.path.abspath(os.path.join(HERE, '..', '..', 'figures'))
DECOR = {f'm1-{n:03d}' for n in (3, 5, 8, 13, 20, 21, 26, 27, 28, 29, 43, 44, 45, 46, 47, 48)}
KIND = {'lang': ('Language', 'lang'), 'struct': ('Structure', 'struct'), 'clin': ('Clinical — decide', 'clin'),
        'add': ('Added', 'add'), 'case': ('Case exercise', 'case'), 'delete': ('Removed', 'del')}
esc = lambda s: html.escape(str(s))

def fig(name):
    stem = name.rsplit('.', 1)[0]
    if stem in DECOR: return None
    for ext in ('.jpg', '.jpeg', '.png'):
        p = os.path.join(FIG, stem + ext)
        if os.path.exists(p): return 'file://' + p
    return None

class Doc:
    def __init__(self):
        self.out, self.changes, self.n, self.section = [], [], 0, 'Front'
    def change(self, kind, why, dec=None, src=None, where=None):
        self.n += 1
        cid = f'C{self.n}'
        self.changes.append(dict(id=cid, kind=kind, why=why, dec=dec, src=src, section=self.section, where=where))
        return cid
    def chip(self, cid, kind, dec=None):
        label, cls = KIND[kind]
        d = f' · <a href="#{dec}">{dec}</a>' if dec else ''
        return f'<span class="chip {cls}" id="{cid}">{cid} · {label}{d}</span>'

def para_html(e, text):
    t = text.strip()
    if e.get('head') == 1: return 'h1', t
    if e.get('head') == 2: return 'h2', t
    if re.match(r'^\d+\.\d+\.\d+\s', t): return 'h3', t
    m = e.get('marker')
    if m:
        lvl = e.get('lvl', 0)
        return 'li', (lvl, m, t)
    if len(t) < 70 and not t.endswith(('.', ':', ';', ',')) and not t.startswith(('•', '●', '"', '“', 'e.g', 'E.g')) and len(t.split()) <= 10:
        return 'h4', t
    return 'p', t

def render_para(kind, val, cls=''):
    if kind == 'li':
        lvl, m, t = val
        mk = '' if m in ('•', '●', '') else esc(m)
        bullet = mk or '•'
        return f'<div class="li l{lvl} {cls}"><span class="mk">{bullet}</span><span>{esc(t)}</span></div>'
    if kind in ('h1', 'h2', 'h3', 'h4'):
        return f'<{kind} class="{cls}">{esc(val)}</{kind}>'
    return f'<p class="{cls}">{esc(val)}</p>'

def cell(c):
    return '<br>'.join(esc(x) for x in str(c).split('\n'))

def render_table(rows, cls=''):
    if not rows: return ''
    first = rows[0]
    if len(first) == 1 and re.match(r'^(IMPORTANT|PRACTISE THIS SKILL|CASE EXERCISE)', str(first[0])):
        head = str(first[0])
        kind = re.split(r'\s', head)[0]
        tag = {'IMPORTANT': 'Important', 'PRACTISE': 'Practise this skill', 'CASE': 'Case exercise'}[kind]
        title = re.sub(r'^(IMPORTANT|PRACTISE THIS SKILL|CASE EXERCISE)\s*', '', head)
        if '\n' in title and rows[1:]: title = title.replace('\n', ' ')
        body = ''.join(f'<div>{cell(r[0] if len(r) == 1 else " · ".join(map(str, r)))}</div>' for r in rows[1:])
        if not rows[1:] and '\n' in title:
            title, rest = title.split('\n', 1); body = f'<div>{cell(rest)}</div>'
        return f'<div class="callout {kind.lower()} {cls}"><div class="ctag">{tag}</div>{f"<b>{esc(title)}</b>" if title else ""}{body}</div>'
    ncol = max(len(r) for r in rows)
    out = [f'<table class="{cls}">']
    for i, r in enumerate(rows):
        r = list(r) + [''] * (ncol - len(r))
        tagc = 'th' if i == 0 else 'td'
        out.append('<tr>' + ''.join(f'<{tagc}>{cell(c)}</{tagc}>' for c in r) + '</tr>')
    out.append('</table>')
    return ''.join(out)

def original_text(e):
    if e['k'] == 'para': return e['t']
    if e['k'] == 'table': return ' | '.join(' / '.join(map(str, r)) for r in e['rows'])
    return e.get('name', '')

def render_insert(doc, b):
    cid = doc.change(b['kind'], b.get('why', ''), b.get('dec'), b.get('src'))
    chip = doc.chip(cid, b['kind'], b.get('dec'))
    src = f'<div class="src">Source: {esc(b["src"])}</div>' if b.get('src') else ''
    if b['block'] == 'box':
        lines = ''.join(f'<li>{esc(x)}</li>' for x in b['lines'])
        body = f'<div class="keybox"><b>{esc(b["title"])}</b><ul>{lines}</ul></div>'
    elif b['block'] == 'table':
        body = f'<div class="ttitle">{esc(b["title"])}</div>' + render_table(b['rows'])
    else:
        body = f'<p>{esc(b["text"])}</p>'
    cls = KIND[b['kind']][1]
    return f'<div class="chg {cls}">{chip}{body}{src}</div>'

def build():
    data = json.load(open(SRC))
    doc = Doc()
    body = []
    for e in data:
        i = e['i']
        ed = E.EDITS.get(i)
        if e['k'] == 'para' and e.get('head') == 1:
            doc.section = (ed or {}).get('new') or e['t']
        elif e['k'] == 'para' and e.get('head') == 2:
            doc.section = (ed or {}).get('new') or e['t']
        if ed is None:
            if e['k'] == 'para':
                k, v = para_html(e, e['t']); body.append(render_para(k, v))
            elif e['k'] == 'table':
                body.append(render_table(e['rows']))
            elif e['k'] == 'img':
                src = fig(e['name'])
                if src: body.append(f'<figure><img src="{src}"><figcaption>{esc(e["name"].rsplit(".",1)[0])}</figcaption></figure>')
        else:
            kind = ed['kind']
            cid = doc.change(kind, ed.get('why', ''), ed.get('dec'), ed.get('src'))
            chip = doc.chip(cid, kind, ed.get('dec'))
            cls = KIND[kind][1]
            was = original_text(e)
            if kind == 'delete':
                body.append(f'<div class="chg del">{chip}<p class="struck">{esc(was)}</p><div class="why">{esc(ed["why"])}</div></div>')
            elif 'rows' in ed:
                why = f'<div class="why">{esc(ed["why"])}</div>' if ed.get('why') else ''
                body.append(f'<div class="chg {cls}">{chip}{render_table(ed["rows"])}{why}<details class="was"><div>Was: {esc(was)}</div></details></div>')
            else:
                k, v = para_html(e, ed['new'])
                if e.get('head') in (1, 2): k = 'h1' if e.get('head') == 1 else 'h2'
                if k == 'li' and not e.get('marker'): k, v = 'p', ed['new']
                why = f'<div class="why">{esc(ed["why"])}</div>' if ed.get('why') else ''
                head_cls = ' sec' if k == 'h1' else ''
                body.append(f'<div class="chg {cls}{head_cls}">{chip}{render_para(k, v)}<div class="was">Was: {esc(was)}</div>{why}</div>')
        for b in E.INSERTS.get(i, []):
            body.append(render_insert(doc, b))
    return doc, body

CSS = '''
@page { size: A4; margin: 16mm 15mm 18mm 15mm; }
:root { --ink:#1f2937; --muted:#64748b; --line:#e2e8f0; --lang:#16a34a; --struct:#7c3aed; --clin:#d97706; --add:#2563eb; --case:#0891b2; --del:#dc2626; }
body { font-family: "Calibri", "Carlito", "Liberation Sans", Arial, sans-serif; color: var(--ink); font-size: 10.5pt; line-height: 1.42; }
h1 { font-size: 19pt; color:#0f3d5e; border-bottom: 3px solid #0f3d5e; padding-bottom: 4px; margin: 0 0 10px; break-before: page; }
h2 { font-size: 14pt; color:#0f3d5e; margin: 18px 0 6px; break-after: avoid; }
h3 { font-size: 12pt; color:#155e75; margin: 14px 0 4px; break-after: avoid; }
h4 { font-size: 10.8pt; color:#0f172a; margin: 10px 0 2px; break-after: avoid; }
p { margin: 3px 0 5px; }
.li { display:flex; gap:6px; margin: 1px 0; } .li .mk { min-width: 18px; color:#475569; }
.li.l1 { margin-left: 18px; } .li.l2 { margin-left: 36px; }
table { border-collapse: collapse; width: 100%; margin: 6px 0 10px; font-size: 9.6pt; break-inside: auto; }
th, td { border: 1px solid #cbd5e1; padding: 4px 6px; vertical-align: top; text-align: left; }
th { background: #f1f5f9; }
figure { margin: 8px 0; text-align: center; break-inside: avoid; } figure img { max-width: 78%; max-height: 95mm; }
figcaption { font-size: 7.5pt; color: var(--muted); }
.callout { border: 1px solid #cbd5e1; border-left: 5px solid #0f3d5e; border-radius: 4px; padding: 6px 10px; margin: 8px 0; background:#f8fafc; break-inside: avoid; }
.callout.case { border-left-color: #0891b2; } .callout.important { border-left-color:#b91c1c; background:#fef2f2; }
.ctag { font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); font-weight: bold; }
.chg { position: relative; border-left: 4px solid; padding: 2px 0 2px 9px; margin: 6px 0; break-inside: avoid; }
.chg.lang { border-color: var(--lang); } .chg.struct { border-color: var(--struct); } .chg.clin { border-color: var(--clin); background:#fffbeb; }
.chg.add { border-color: var(--add); background:#eff6ff; } .chg.case { border-color: var(--case); background:#ecfeff; } .chg.del { border-color: var(--del); }
.chg.sec h1 { break-before: auto; }
.chip { display:inline-block; font-size: 7.2pt; font-weight: bold; color: white; border-radius: 3px; padding: 0 5px; margin: 0 0 2px; }
.chip.lang { background: var(--lang); } .chip.struct { background: var(--struct); } .chip.clin { background: var(--clin); }
.chip.add { background: var(--add); } .chip.case { background: var(--case); } .chip.del { background: var(--del); }
.chip a { color: white; }
.was { font-size: 8pt; color: #94a3b8; margin-top: 1px; }
details.was { display:block; }
.why { font-size: 8pt; color: #92400e; font-style: italic; }
.src { font-size: 8pt; color: #1e40af; }
.struck { text-decoration: line-through; color: #94a3b8; }
.keybox { border: 1px solid #93c5fd; border-radius: 4px; padding: 5px 10px; background: white; }
.keybox ul { margin: 3px 0 0 16px; padding: 0; }
.ttitle { font-weight: bold; margin-top: 4px; }
.cover { height: 250mm; display:flex; flex-direction:column; justify-content:center; }
.cover .kick { color:#0891b2; font-weight:bold; letter-spacing:.08em; text-transform:uppercase; font-size:10pt; }
.cover h1.t { border:none; font-size: 28pt; break-before:auto; margin: 6px 0; }
.cover .sub { font-size: 13pt; color:#334155; }
.cover .meta { margin-top: 24mm; font-size: 10pt; color: var(--muted); }
.legend span { margin-right: 10px; }
.front h1 { break-before: page; }
.dec { border:1px solid #fcd34d; border-radius:5px; padding:7px 10px; margin: 0 0 9px; break-inside: avoid; background:#fffdf5; }
.dec h3 { margin: 0 0 3px; color:#92400e; }
.dec .row { display:flex; gap: 8px; margin: 2px 0; } .dec .lab { min-width: 92px; font-weight:bold; color:#475569; font-size:9pt; }
.tick { margin-top: 5px; font-size: 9.5pt; } .tick span { margin-right: 18px; }
table.list td { font-size: 8.6pt; } table.list td:first-child { white-space: nowrap; }
.stats td, .stats th { font-size: 9.5pt; }
'''

def front(doc):
    cnt = Counter(c['kind'] for c in doc.changes)
    by_dec = {}
    for c in doc.changes:
        if c.get('dec'): by_dec.setdefault(c['dec'], []).append(c['id'])
    out = ['<div class="cover"><div class="kick">Sudan Training Course on Management of Sick and Small Newborns · 2026</div>',
           '<h1 class="t">Module 1: Essential and Emergency Newborn Care</h1>',
           '<div class="sub">Enhanced draft for review — every proposed change is marked, with the original text beside it</div>',
           '<div class="meta">Prepared for the National Child Health Program, Federal Ministry of Health, Sudan.<br>'
           'Draft of 2 December 2026. Not for teaching until the decisions on pages 3–6 are made.</div></div>']
    out.append('<div class="front"><h1>How to read this draft</h1>')
    out.append('<p>This is the full text of Module 1 (the "without resuscitation" manual), in the book\'s order. Nothing was left out. '
               'Every change is marked in the margin with a coloured bar and a number (C1, C2 …). Under each changed line, '
               '<span style="color:#94a3b8">"Was:"</span> shows the book\'s original words, so you can compare them on the page.</p>')
    out.append('<table class="stats"><tr><th>Mark</th><th>What it means</th><th>Number</th></tr>' + ''.join(
        f'<tr><td><span class="chip {KIND[k][1]}">{KIND[k][0]}</span></td><td>{d}</td><td>{cnt.get(k, 0)}</td></tr>' for k, d in [
            ('clin', 'A clinical number or rule changed. <b>Needs your decision</b> (D1–D17).'),
            ('add', 'New text, with its source (mostly the facilitator guide, which teaches it but the manual lacks it).'),
            ('case', 'A case exercise completed or corrected (data missing from the manual restored from the facilitator guide).'),
            ('struct', 'Numbering, titles, contents, cross-references.'),
            ('lang', 'Spelling, grammar, clearer wording; meaning unchanged.'),
            ('delete', 'Removed (struck through, with the reason).')]) + '</table>')
    out.append('<h2>The main findings</h2><ul>'
               '<li><b>Different doses for the same drug</b> in different places: 10% dextrose bolus (2, 2.5 and 2–5 mL/kg), calcium gluconate '
               '(1 and 1–2 mL/kg), magnesium sulphate (0.1 and 0.2 mL/kg), and a levetiracetam maintenance dose ten times too low.</li>'
               '<li><b>Different numbers for the same rule</b>: first bath (6–8 h / 24 h), skin-to-skin (60 / 90 min), first glucose check, glucose targets (2.5 / 2.6 / 3.0).</li>'
               '<li><b>Case exercises that cannot be answered</b>: the two shock cases lost most of their findings in the manual; Exercise 4 asks '
               'for the STOP test and Exercise 6 for the oxygen calculation, which are only in the facilitator guide. Both are now added.</li>'
               '<li><b>A 33-week baby classified as "well"</b>: the classification table has no gestational age (D11).</li>'
               '<li><b>Out of date or unclear</b>: KMC eligibility (WHO 2022), the portable warmer described as a different device, eye and cord '
               'care without the national choice, an untraceable quotation.</li>'
               '<li><b>Layout</b>: Section 2 numbered 1.4–1.7 and Section 3 1.8–1.16 (now 2.x and 3.x); contents listing resuscitation topics that '
               'are not in this module; no learning objectives for Sections 2 and 3 (added); a short "Key points" box at the end of each topic.</li></ul>')
    out.append('<h1>Decisions needed (D1–D17)</h1><p>Tick one box for each. The recommended option is already written into the draft '
               '(orange bar); if you choose otherwise, the listed changes are reverted.</p>')
    for d in E.DECISIONS:
        now = ''.join(f'<div>• {esc(x)}</div>' for x in d['now'])
        refs = ', '.join(f'<a href="#{c}">{c}</a>' for c in by_dec.get(d['id'], []))
        out.append(f'<div class="dec" id="{d["id"]}"><h3>{d["id"]}. {esc(d["title"])}</h3>'
                   f'<div class="row"><div class="lab">The module says</div><div>{now}</div></div>'
                   f'<div class="row"><div class="lab">Recommended</div><div><b>{esc(d["rec"])}</b></div></div>'
                   f'<div class="row"><div class="lab">Why</div><div>{esc(d["why"])}</div></div>'
                   f'<div class="row"><div class="lab">Changes</div><div>{refs or "—"}</div></div>'
                   '<div class="tick"><span>☐ Accept</span><span>☐ Keep the book as it is</span><span>☐ Other: ______________________</span></div></div>')
    out.append('<h1>List of changes (all except language)</h1><p>Language changes (green) are marked only in the text.</p>'
               '<table class="list"><tr><th>No.</th><th>Type</th><th>Where</th><th>What and why</th></tr>')
    for c in doc.changes:
        if c['kind'] == 'lang': continue
        extra = (f' Source: {esc(c["src"])}.' if c.get('src') else '') + (f' <a href="#{c["dec"]}">{c["dec"]}</a>' if c.get('dec') else '')
        out.append(f'<tr><td><a href="#{c["id"]}">{c["id"]}</a></td><td><span class="chip {KIND[c["kind"]][1]}">{KIND[c["kind"]][0]}</span></td>'
                   f'<td>{esc(c["section"])}</td><td>{esc(c["why"] or "")}{extra}</td></tr>')
    out.append('</table></div>')
    return ''.join(out)

CLEAN_CSS = '''
.chip, .was, .why, .src, .chg.del { display: none !important; }
.chg { border-left: none !important; background: none !important; padding-left: 0 !important; margin: 0 !important; }
'''

def main(out, clean=False):
    doc, body = build()
    if clean:
        cover = front(doc).split('<div class="front">')[0].replace(
            'Enhanced draft for review — every proposed change is marked, with the original text beside it',
            'Enhanced draft — clean text (all proposed changes applied, recommended options chosen)')
        page = (f'<!doctype html><html><head><meta charset="utf-8"><title>Module 1 enhanced clean</title><style>{CSS}{CLEAN_CSS}</style></head>'
                f'<body>{cover}{"".join(body)}</body></html>')
        open(out, 'w').write(page); print(out, 'clean'); return
    page = (f'<!doctype html><html><head><meta charset="utf-8"><title>Module 1 enhanced draft</title><style>{CSS}</style></head><body>'
            f'{front(doc)}{"".join(body)}</body></html>')
    open(out, 'w').write(page)
    cnt = Counter(c['kind'] for c in doc.changes)
    print(out, dict(cnt), 'total', len(doc.changes))

if __name__ == '__main__':
    main(sys.argv[1], clean='--clean' in sys.argv)
