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
    'preface': ('iii', 'iii', {'pdf': (2, 2), 'after_page': {'iii': ['signatures-preface']}}),
    'forward': ('iv', 'iv', {'pdf': (3, 3), 'signatures': {'Prof Eisa Osman Elamin Abdalla': 'signatures-forward'}}),
    'acknowledgement': ('v', 'v', {'pdf': (4, 4), 'signatures': {'Dr Qusay Mohamed Osman Dr Esmehan Elkheir babiker': 'signatures-acknowledgement'}}),
    'committee': ('vi', 'vi', {'pdf': (5, 5)}),
    'contributors': ('xii', 'xv', {'pdf': (11, 14)}),
    'chapter-authors': ('xvi', 'xvi', {'pdf': (15, 15)}),
    'section-authors': ('xvii', 'xxii', {'pdf': (16, 21)}),
    'abbreviations': ('xxiii', 'xxv', {'pdf': (22, 24)}),
    '1.1': (2, 18, {
        'after_page': {16: ['levels-of-care']},
    }),
    '1.2': (19, 25, {
        'replace': [('suction bulb s and', 'suction bulbs and')],
        'callouts': ['This care takes place at home, Health Posts, Health centers and Hospitals.'],
    }),
    '1.3': (26, 34, {
        'bold': ['Note: Epinephrine is not indicated before adequate ventilation is established'],
        'after_text': [('Positioning of Thumbs or Fingers', ['thumb-position']),
                       ('Note: Epinephrine is not indicated', ['epinephrine-indications']),
                       ('Medication Given & No Improvement', ['resuscitation-effectiveness'])],
        'after_page': {32: ['sudan-resuscitation-flowchart']},
    }),
    '1.4': (35, 48, {
        'after_page': {45: ['kmc-positioning-checklist']},
        'cells': [(44, 0, 0, 1, ['Able to breastfeed directly and finish all expressed breast milk given by cup.', 'Normal vital signs and no danger signs.', '**Note:** Almost all small newborns need supplementary cup feeds with expressed breast milk until weight reaches 3 kg.'])],
    }),
    '1.5': (49, 53, {
        'replace': [('National%20Neonatal%20 Transfer%20Protocol', 'National%20Neonatal%20Transfer%20Protocol')],
    }),
    '1.6': (54, 55, {}),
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


def thing(xid):
    if xid in CHARTS: return {'type': 'chart', 'page': CHARTS[xid]['page'], 'chart': xid}
    if xid in FORMS: return {'type': 'form', 'page': FORMS[xid]['page'], 'form': xid}
    return {'type': 'signatures', 'page': SIGNATURES[xid]['page'], 'signatures': xid}


def build_section(pdf, sid):
    first, last, fixes = SECTIONS[sid]
    a, b = pdf_range(sid)
    blocks = build(pdf, a, b, OFFSET, page_label)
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
        # a name line printed under a signature: the signature block holds it (and the title line after it)
        if b.get('text') in fixes.get('signatures', {}):
            out.append(thing(fixes['signatures'][b['text']]))
            skip = 1
            continue
        if b['type'] == 'table':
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
        'charts': [CHARTS[b['chart']] for b in placed if b['type'] == 'chart'],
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
        sec = build_section(pdf, sid)
        path = os.path.join(OUT, f'{sid}.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(sec, f, ensure_ascii=False, indent=1)
            f.write('\n')
        print(sid, len(sec['blocks']), 'blocks', len(sec['charts']), 'charts ->', os.path.relpath(path))
