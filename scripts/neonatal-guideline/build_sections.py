"""Build the interactive Sudan National Neonatal Guidelines sections from the PDF.

usage: python3 -I scripts/neonatal-guideline/build_sections.py PATH/TO/guidelines.pdf [SECTION ...]

For each section: extract.py drafts the blocks from the PDF (fonts give the
headings, indents give the lists), the generic clean-ups and the section's
own corrections below are applied (each one checked against the page
image), the charts drawn as pictures in the PDF are added from charts.py,
and the result is written to
src/components/guidelines/neonatal/content/<id>.json.

Printed page = PDF page - 24 (the front matter is i-xxiii plus a cover).
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from extract import build  # noqa: E402
from charts import CHARTS  # noqa: E402

OUT = os.path.join(HERE, '..', '..', 'src', 'components', 'guidelines', 'neonatal', 'content')
OFFSET = 24

# id: (first printed page, last printed page, corrections)
SECTIONS = {
    '1.1': (2, 18, {
        'replace': [],
        'callouts': [],
        'charts_after_page': {16: ['levels-of-care']},
    }),
    '1.2': (19, 25, {
        'replace': [('suction bulb s and', 'suction bulbs and')],
        'callouts': ['This care takes place at home, Health Posts, Health centers and Hospitals.'],
        'charts_after_page': {},
    }),
}

PUA = re.compile('[\U000F0000-\U0010FFFF-]')


def walk_items(items, fn):
    for it in items:
        fn(it)
        walk_items(it.get('items', []), fn)


def clean_text(s, fixes):
    s = re.sub(r'\s*\*\*([.,:;])\*\*', r'\1', s)          # a bold full stop on its own
    s = PUA.sub('▪', s)                                     # Wingdings bullets the PDF could not map
    for a, b in fixes['replace']:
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


def build_section(pdf, sid):
    first, last, fixes = SECTIONS[sid]
    blocks = build(pdf, first + OFFSET, last + OFFSET, OFFSET)
    out = []
    for b in blocks:
        b.pop('x', None)
        if 'text' in b:
            b['text'] = clean_text(b['text'], fixes)
        if b['type'] == 'ul':
            walk_items(b['items'], lambda it: it.update(text=clean_text(it['text'], fixes)))
            b['items'] = flatten_false_nesting(b['items'])
        # a paragraph printed wholly in bold is a heading
        if b['type'] == 'p' and re.fullmatch(r'\*\*[^*]+\*\*[:.]?', b['text']):
            b = {'type': 'h4', 'page': b['page'], 'text': b['text'].replace('**', '')}
        if b['type'] == 'p' and b['text'] in fixes['callouts']:
            b['type'] = 'callout'
        out.append(b)
    # charts printed as pictures, placed where the page holds them
    placed = []
    for i, b in enumerate(out):
        placed.append(b)
        nxt = out[i + 1] if i + 1 < len(out) else None
        for pg, ids in fixes['charts_after_page'].items():
            if b['page'] == pg and (nxt is None or nxt['page'] != pg):
                for cid in ids:
                    placed.append({'type': 'chart', 'page': CHARTS[cid]['page'], 'chart': cid})
    for n, b in enumerate(placed, 1):
        b['id'] = f'{sid}-{n}'
    title = next(b['text'] for b in placed if b['type'] == 'h2')
    charts = [CHARTS[b['chart']] for b in placed if b['type'] == 'chart']
    return {
        'id': sid, 'title': title, 'pages': [first, last],
        'source': 'Sudan National Neonatal Guidelines for managing Sick and Small Newborn 2026-2030, first edition June 2026',
        'blocks': placed, 'charts': charts, 'forms': [],
    }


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
