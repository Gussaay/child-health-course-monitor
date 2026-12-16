"""Build the interactive Sudan National Neonatal Guidelines sections from the PDF.

usage: python3 -I scripts/neonatal-guideline/build_sections.py PATH/TO/guidelines.pdf [SECTION ...]

For each section: extract.py drafts the blocks from the PDF (fonts give the
headings, indents give the lists), the generic clean-ups and the section's
own corrections below are applied (each one checked against the page
image), the charts drawn as pictures in the PDF are added from charts.py,
and the result is written to
src/components/guidelines/neonatal/content/<id>.json.

Printed page = PDF page - 24 in the chapters; the front matter (PDF pages
1-24) is numbered ii-xxv in roman numerals.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from extract import build  # noqa: E402
from charts import CHARTS  # noqa: E402
from forms import FORMS  # noqa: E402
from signatures import SIGNATURES  # noqa: E402
from pictures import PICTURES, REGIONS  # noqa: E402
from typed_pages import TYPED  # noqa: E402
from errata import apply as apply_errata  # noqa: E402

PUBLIC = os.path.join(HERE, '..', '..', 'public')
PIC_DIR = 'neonatal-guideline/book'

OUT = os.path.join(HERE, '..', '..', 'src', 'components', 'guidelines', 'neonatal', 'content')
OFFSET = 24

# id: (first printed page, last printed page, corrections). Corrections:
#   replace        text the PDF prints broken (checked against the page image)
#   callouts       paragraphs printed in a coloured box
#   bold           paragraphs printed in bold that the font name does not show
#   after_page     charts / forms (by id) placed after the last block of a page
#   after_text     charts / forms placed after the block starting with a text
#   cells          table cells the line-wrap rule cannot read: (page, nth table
#                  on the page, row, column, lines)
def roman(n):
    out = ''
    for v, r in ((10, 'x'), (9, 'ix'), (5, 'v'), (4, 'iv'), (1, 'i')):
        while n >= v: out += r; n -= v
    return out


def page_label(pdf_page):
    return roman(pdf_page + 1) if pdf_page <= OFFSET else pdf_page - OFFSET


def pdf_range(sid):
    first, last, fixes = SECTIONS[sid]
    return fixes.get('pdf') or (first + OFFSET, last + OFFSET)


SECTIONS = {
    # front matter (pdf: PDF pages); the printed contents (vii-xi) is the app's contents page
    'cover': ('ii', 'ii', {'pdf': (1, 1), 'title': 'Sudan National Neonatal Guidelines'}),
    'preface': ('iii', 'iii', {'auto_pictures': False, 'pdf': (2, 2), 'after_page': {'iii': ['signatures-preface']}}),
    'forward': ('iv', 'iv', {'auto_pictures': False, 'pdf': (3, 3), 'signatures': {'Prof Eisa Osman Elamin Abdalla': 'signatures-forward'}}),
    'acknowledgement': ('v', 'v', {'auto_pictures': False, 'pdf': (4, 4), 'signatures': {'Dr Qusay Mohamed Osman Dr Esmehan Elkheir babiker': 'signatures-acknowledgement'}}),
    'committee': ('vi', 'vi', {'pdf': (5, 5)}),
    'contributors': ('xii', 'xv', {'pdf': (11, 14)}),
    'chapter-authors': ('xvi', 'xvi', {'pdf': (15, 15)}),
    'section-authors': ('xvii', 'xxii', {'pdf': (16, 21)}),
    'abbreviations': ('xxiii', 'xxv', {'pdf': (22, 24)}),
    '1.1': (2, 18, {
        'auto_pictures': False,
        'after_page': {16: ['levels-of-care']},
    }),
    '1.2': (19, 25, {
        'auto_pictures': False,
        'replace': [('suction bulb s and', 'suction bulbs and')],
        'callouts': ['This care takes place at home, Health Posts, Health centers and Hospitals.'],
    }),
    '1.3': (26, 34, {
        'auto_pictures': False,
        'bold': ['Note: Epinephrine is not indicated before adequate ventilation is established'],
        'after_text': [('Positioning of Thumbs or Fingers', ['thumb-position']),
                       ('Note: Epinephrine is not indicated', ['epinephrine-indications']),
                       ('Medication Given & No Improvement', ['resuscitation-effectiveness'])],
        'after_page': {32: ['sudan-resuscitation-flowchart']},
    }),
    '1.4': (35, 48, {
        'auto_pictures': False,
        'after_page': {45: ['kmc-positioning-checklist']},
        'cells': [(44, 0, 0, 1, ['Able to breastfeed directly and finish all expressed breast milk given by cup.', 'Normal vital signs and no danger signs.', '**Note:** Almost all small newborns need supplementary cup feeds with expressed breast milk until weight reaches 3 kg.'])],
    }),
    '1.5': (49, 53, {
        'auto_pictures': False,
        'replace': [('National%20Neonatal%20 Transfer%20Protocol', 'National%20Neonatal%20Transfer%20Protocol')],
    }),
    '1.6': (54, 55, {'auto_pictures': False}),
    '2.1': (57, 61, {}),
    '2.2': (62, 65, {}),
    '2.3': (66, 72, {}),
    '2.4': (73, 81, {}),
    '2.5': (82, 85, {}),
    '2.6': (86, 95, {}),
    '2.7': (96, 103, {}),
    '2.8': (104, 120, {}),
    '2.9': (121, 139, {}),
    '2.10': (140, 145, {}),
    '2.11': (146, 149, {}),
    '2.12': (150, 154, {}),
    '2.13': (155, 160, {}),
    '2.14': (161, 163, {}),
    '2.15': (164, 174, {}),
    '3.1': (176, 182, {}),
    '3.2': (183, 188, {}),
    '3.3': (189, 195, {}),
    '3.4': (196, 201, {}),
    '4.1': (203, 208, {}),
    '4.2': (209, 216, {}),
    '4.3': (217, 224, {}),
    '4.4': (225, 238, {}),
    '4.5': (239, 255, {}),
    '4.6': (256, 257, {}),
    '4.7': (258, 259, {}),
    '4.8': (260, 263, {}),
    '4.9': (264, 273, {}),
    '5.1': (275, 279, {}),
    '5.2': (280, 285, {}),
    '5.3': (286, 294, {}),
    '5.4': (295, 299, {}),
    '5.5': (300, 309, {}),
    '5.6': (310, 311, {}),
    '5.7': (312, 315, {}),
    '5.8': (316, 320, {}),
    '5.9': (321, 327, {}),
    '6.1': (329, 334, {}),
    '6.2': (335, 342, {}),
    '6.3': (343, 347, {}),
    '6.4': (348, 351, {}),
    '6.5': (352, 354, {}),
    '6.6': (355, 359, {}),
    '6.7': (360, 368, {}),
    '6.8': (369, 374, {}),
    '6.9': (375, 388, {}),
    '6.10': (389, 392, {}),
    '6.11': (393, 397, {}),
    '7.1': (399, 406, {}),
    '7.2': (407, 412, {}),
    '7.3': (413, 419, {}),
    '7.4': (420, 447, {}),
    '8.1': (449, 454, {}),
    '8.2': (455, 462, {}),
    '8.3': (463, 467, {}),
    '8.4': (468, 474, {}),
    '9.1': (476, 477, {}),
    '9.2': (478, 480, {}),
    '9.3': (481, 486, {}),
    '9.4': (487, 493, {}),
    '9.5': (494, 497, {}),
    '9.6': (498, 504, {}),
    '9.7': (505, 512, {}),
    '9.8': (513, 518, {}),
    '9.9': (519, 521, {}),
    '9.10': (522, 523, {}),
    '9.11': (524, 526, {}),
    '9.12': (527, 528, {}),
    '9.13': (529, 536, {}),
    '9.14': (537, 545, {}),
    '9.15': (546, 548, {}),
    '10.1': (550, 555, {}),
    '10.2': (556, 566, {}),
    '10.3': (567, 570, {}),
    '11.1': (572, 574, {}),
    '11.2': (575, 579, {}),
    '11.3': (580, 582, {}),
    '11.4': (583, 583, {}),
    '11.5': (584, 588, {}),
    '11.6': (589, 594, {}),
    '11.7': (595, 598, {}),
    '11.8': (599, 602, {}),
    '11.9': (603, 607, {}),
    '11.10': (608, 611, {}),
    '11.11': (612, 618, {}),
    '11.12': (619, 628, {}),
    '12.1': (630, 632, {}),
    '12.2': (633, 652, {}),
    '12.3': (653, 656, {}),
    '12.4': (657, 672, {}),
    '12.5': (673, 675, {}),
    '12.6': (676, 683, {}),
    '13.1': (685, 686, {}),
    '13.2': (687, 692, {}),
    '13.3': (693, 699, {}),
    '13.4': (700, 701, {}),
    '13.5': (702, 704, {}),
    '13.6': (705, 713, {}),
}

PUA = re.compile('[\U000F0000-\U0010FFFF-]')


def walk_items(items, fn):
    for it in items:
        fn(it)
        walk_items(it.get('items', []), fn)


def clean_text(s, fixes):
    s = re.sub(r'\s*\*\*([.,:;])\*\*', r'\1', s)          # a bold full stop on its own
    s = s.replace('-** **', '-').replace('** **', ' ')       # one bold run broken at a line end
    s = PUA.sub('▪', s)                                     # Wingdings bullets the PDF could not map
    for a, b in fixes.get('replace', []):
        s = s.replace(a, b)
    return s


def flatten_false_nesting(items):
    """An item indented by mistake (same bullet, parent not ending in ':') is a sibling."""
    out = []
    for it in items:
        kids = it.get('items', [])
        if kids and not it['text'].rstrip().endswith(':') and all(k.get('style') == it.get('style') for k in kids):
            it = {k: v for k, v in it.items() if k != 'items'}
            out.append(it)
            out.extend(flatten_false_nesting(kids))
        else:
            if kids:
                it['items'] = flatten_false_nesting(kids)
            out.append(it)
    return out


def crop(pdf, pdf_page, box, name, dpi=150, max_w=1400, rotate=0):
    """The printed picture cut from the page as it is printed (pictures, drawn charts, overlays), as webp."""
    import subprocess, tempfile
    from PIL import Image
    pad = 3
    x0, y0, x1, y1 = box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad
    k = dpi / 72
    out = os.path.join(PUBLIC, PIC_DIR, f'{name}.webp')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        base = os.path.join(tmp, 'c')
        subprocess.run(['pdftoppm', '-r', str(dpi), '-f', str(pdf_page), '-l', str(pdf_page), '-x', str(int(x0 * k)), '-y', str(int(y0 * k)),
                        '-W', str(int((x1 - x0) * k)), '-H', str(int((y1 - y0) * k)), '-png', pdf, base], check=True)
        im = Image.open(next(os.path.join(tmp, f) for f in os.listdir(tmp))).convert('RGB')
        if rotate: im = im.rotate(-rotate, expand=True)   # printed turned anticlockwise: turn it back
        if im.width > max_w: im = im.resize((max_w, int(im.height * max_w / im.width)), Image.LANCZOS)
        im.save(out, 'WEBP', quality=72, method=6)
    return f'{PIC_DIR}/{name}.webp'


def grid_table(words, cols, page):
    """A layout of side-by-side columns without rulings, as a table: rows by line, cells by the column bounds given."""
    rows = []
    for w in sorted(words, key=lambda w: (round(w[1]), w[0])):
        if not rows or abs(rows[-1][0] - w[1]) > 4: rows.append([w[1], []])
        rows[-1][1].append(w)
    bounds = list(cols) + [10 ** 6]
    out = []
    for _, ws in rows:
        cells = [[] for _ in cols]
        for w in sorted(ws, key=lambda w: w[0]):
            i = max(j for j, b in enumerate(cols) if w[0] >= b - 2) if any(w[0] >= b - 2 for b in cols) else 0
            cells[i].append(w)
        def text(c):   # words touching each other (a font change inside a word) stay together
            out = ''
            for k, w in enumerate(c):
                t = f'**{w[3]}**' if w[4] else w[3]
                out += ('' if k and w[0] - c[k - 1][2] < 0.8 else (' ' if k else '')) + t
            return out.replace('** **', ' ').replace('****', '')
        out.append([[text(c)] if c else [] for c in cells])
    return {'type': 'table', 'page': page, 'header': [], 'rows': out, 'grid': True}


def thing(xid):
    if xid in CHARTS: return {'type': 'chart', 'page': CHARTS[xid]['page'], 'chart': xid}
    if xid in FORMS: return {'type': 'form', 'page': FORMS[xid]['page'], 'form': xid}
    return {'type': 'signatures', 'page': SIGNATURES[xid]['page'], 'signatures': xid}


def build_section(pdf, sid):
    first, last, fixes = SECTIONS[sid]
    a, b = pdf_range(sid)
    blocks = build(pdf, a, b, OFFSET, page_label, regions=lambda pn: REGIONS.get(pn, []), auto_pictures=fixes.get('auto_pictures', True),
                   skip_pages=set(TYPED))
    # pages typed by hand (Arabic) go where the page is
    for pn in range(a, b + 1):
        if pn in TYPED:
            label = page_label(pn)
            later = lambda x: isinstance(x['page'], int) and isinstance(label, int) and x['page'] > label
            at = next((i for i, x in enumerate(blocks) if later(x)), len(blocks))
            blocks[at:at] = [dict(x, page=label, lang=TYPED[pn]['lang'], typed=True) for x in TYPED[pn]['blocks']]
    local = {}
    out = []
    skip = 0
    seen_tables = {}
    for b in blocks:
        b.pop('x', None)
        if 'text' in b:
            b['text'] = clean_text(b['text'], fixes)
        if b['type'] == 'ul':
            walk_items(b['items'], lambda it: it.update(text=clean_text(it['text'], fixes)))
            b['items'] = flatten_false_nesting(b['items'])
        if skip:
            skip -= 1
            continue
        if b['type'] == 'region':
            reg = {'pdf_page': b['pdf_page'], 'box': b['box']}
            if b['kind'] == 'grid':
                hand = next(h for h in REGIONS.get(b['pdf_page'], []) if h['kind'] == 'grid')
                g = grid_table(b['words'], b['cols'], b['page'])
                for i, j in sorted(hand.get('merge', []), reverse=True):   # a cell that wraps onto the next line
                    g['rows'][i] = [[' '.join(x + y)] if (x or y) else [] for x, y in zip(g['rows'][i], g['rows'][j])]
                    del g['rows'][j]
                if hand.get('header'): g['header'] = g['rows'].pop(0)
                out.append({**g, 'region': reg})
                continue
            if b['kind'] == 'form':
                FORMS[b['id']].update(region=reg, pdfText=b['lines'])
                out.append(thing(b['id']))
                continue
            if b['kind'] == 'formcont':   # a form going on from the page before: a page mark in the text
                out.append({'type': 'formcont', 'page': b['page'], 'form': b['id']})
                continue
            if b['kind'] == 'skip':
                continue
            rid = b['id'] or f"fig-{b['page']}-{b['pic']}"
            meta = PICTURES.get(rid, {})
            if meta.get('skip'):
                continue
            local[rid] = {
                'id': rid, 'section': sid, 'page': b['page'], 'kind': 'figure', 'title': meta.get('title', ''),
                'group': meta.get('group', 'figure'), 'image': crop(pdf, b['pdf_page'], b['box'], rid, rotate=meta.get('rotate', 0), max_w=meta.get('max_w', 1400), dpi=220 if meta.get('max_w', 0) > 1400 else 150),
                'pdfText': [clean_text(x, fixes) for x in b['lines']], 'text': meta.get('text', []), 'region': reg,
                **({'table': meta['table']} if meta.get('table') else {}),
                **({'after': meta['after']} if meta.get('after') else {}),
                **({'labels': meta['labels']} if meta.get('labels') else {}),
            }
            out.append({'type': 'chart', 'page': b['page'], 'chart': rid})
            continue
        # a name line printed under a signature: the signature block holds it (and the title line after it)
        if b.get('text') in fixes.get('signatures', {}):
            out.append(thing(fixes['signatures'][b['text']]))
            skip = 1
            continue
        if b['type'] == 'table':
            # pictures printed in table cells, cut from the page
            pics = b.pop('pics', {}) or {}
            pdf_page = b.pop('pdf_page', None)
            def pic_token(line):
                d = re.match(r'\{\{dot:([\d.,]+)\}\}(.*)$', line)
                if d:   # a small picture (coloured dot) starting the line, cut from the page
                    box = [float(v) for v in d[1].split(',')]
                    name = f"dot-{b['page']}-{round(box[0])}-{round(box[1])}"
                    return '{{dot:' + crop(pdf, pdf_page, box, name, dpi=200, max_w=60) + '}}' + d[2]
                m = re.fullmatch(r'\{\{pic:(\d+)\}\}', line)
                if not m: return line
                n = int(m[1])
                return '{{img:' + crop(pdf, pdf_page, pics[n], f"fig-{b['page']}-{n}", max_w=700) + '}}'
            b['header'] = [[pic_token(x) for x in c] for c in b['header']]
            b['rows'] = [[[pic_token(x) for x in c] for c in r] for r in b['rows']]
            n = seen_tables.get(b['page'], 0); seen_tables[b['page']] = n + 1
            # a table at the top of a page that goes on from the one before has no header of its own
            prev = out[-1] if out else None
            # (a new table starts with its own bold title row; a repeated column-header row goes on)
            filled = [c for c in b['header'] if c]
            own_title = filled and all(all(x.startswith('**') for x in c) for c in filled) and b['header'] not in prev_rows(prev)
            if prev and prev['type'] == 'table' and prev['page'] != b['page'] and len(prev['rows'][0]) == len(b['header']) and not seen_text_on_page(out, b['page']) and not own_title:
                b['rows'] = [b['header']] + b['rows']
                b['header'] = []
                b['cont'] = True
                # the column headings it goes on under (for labels on a phone; not printed again)
                b['headerOf'] = prev.get('headerOf') or prev['header']
            b['header'] = [[clean_text(x, fixes) for x in c] for c in b['header']]
            b['rows'] = [[[clean_text(x, fixes) for x in c] for c in r] for r in b['rows']]
            for pg, nth, ri, ci, lines in fixes.get('cells', []):
                if pg == b['page'] and nth == n: b['rows'][ri][ci] = lines
        # a paragraph printed wholly in bold is a heading
        if b['type'] == 'p' and re.fullmatch(r'\*\*[^*]+\*\*[:.]?', b['text']):
            b = {'type': 'h4', 'page': b['page'], 'text': b['text'].replace('**', '')}
        if b['type'] == 'p' and b['text'] in fixes.get('callouts', []):
            b['type'] = 'callout'
        if b['type'] == 'p' and b['text'] in fixes.get('bold', []):
            b['text'] = f"**{b['text']}**"
        out.append(b)
    placed = []
    for i, b in enumerate(out):
        placed.append(b)
        for prefix, ids in fixes.get('after_text', []):
            if b.get('text', '').replace('**', '').startswith(prefix):
                placed.extend(thing(x) for x in ids)
        nxt = out[i + 1] if i + 1 < len(out) else None
        for pg, ids in fixes.get('after_page', {}).items():
            if b['page'] == pg and (nxt is None or nxt['page'] != pg):
                placed.extend(thing(x) for x in ids)
    for n, b in enumerate(placed, 1):
        b['id'] = f'{sid}-{n}'
    title = fixes.get('title') or next(b['text'] for b in placed if b['type'] == 'h2')
    return {
        'id': sid, 'title': title, 'pages': [first, last],
        'source': 'Sudan National Neonatal Guidelines for managing Sick and Small Newborn 2026-2030, first edition June 2026',
        'blocks': placed,
        'charts': [{**CHARTS, **local}[b['chart']] for b in placed if b['type'] == 'chart'],
        'forms': [FORMS[b['form']] for b in placed if b['type'] == 'form'],
        'signatures': [SIGNATURES[b['signatures']] for b in placed if b['type'] == 'signatures'],
    }


def prev_rows(prev):
    return ([prev['header']] + prev['rows']) if prev and prev.get('type') == 'table' else []


def seen_text_on_page(blocks, page):
    return any(x['page'] == page for x in blocks)


if __name__ == '__main__':
    pdf = sys.argv[1]
    ids = sys.argv[2:] or list(SECTIONS)
    os.makedirs(OUT, exist_ok=True)
    for sid in ids:
        sec = apply_errata(build_section(pdf, sid))   # approved spelling corrections (errata.py)
        path = os.path.join(OUT, f'{sid}.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(sec, f, ensure_ascii=False, indent=1)
            f.write('\n')
        print(sid, len(sec['blocks']), 'blocks', len(sec['charts']), 'charts ->', os.path.relpath(path))
