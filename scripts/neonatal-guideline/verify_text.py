"""Text check: every word the PDF prints on a section's pages against the
built section (content/<id>.json). Lists every difference.

The PDF side is read with pdftotext (poppler), independent of the
extractor: the running text in order, and each ruled table as the words it
holds. Charts and forms printed as pictures have no PDF text; they are
typed from the image and checked by eye.

usage: python3 -I scripts/neonatal-guideline/verify_text.py PATH/TO/guidelines.pdf [SECTION ...]"""
import collections, difflib, html, json, os, re, subprocess, sys

import pdfplumber

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_sections import SECTIONS, OFFSET, OUT, pdf_range, page_label  # noqa: E402
from extract import table_regions  # noqa: E402

PUA = re.compile('[\U000F0000-\U0010FFFF-]')
MARK = ('•', 'o', '▪', '●', '⁃', '◦', '')


def pdf_lines(pdf, page):
    """Lines of the page as pdftotext reads them: [(y, [(x, word)])]."""
    out = subprocess.run(['pdftotext', '-bbox-layout', '-f', str(page), '-l', str(page), pdf, '-'], capture_output=True, text=True).stdout
    lines = []
    for ln in re.findall(r'<line[^>]*>(.*?)</line>', out, re.S):
        ws = [(float(x), float(y), html.unescape(t)) for x, y, t in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>(.*?)</word>', ln)]
        if ws: lines.append(ws)
    return lines


def words_of_page(pdf, plumber, page):
    regions = table_regions(plumber.pages[page - 1])
    flow, tablewords, laststart = [], [[] for _ in regions], {}
    for ws in pdf_lines(pdf, page):
        y = ws[0][1]
        if y > 775 or y < 40:           # running footer
            continue
        inreg = [i for i, r in enumerate(regions) if r[0] - 2 <= ws[0][0] <= r[2] + 2 and r[1] - 2 <= y <= r[3] + 2]
        toks = [PUA.sub('▪', t) for _, _, t in ws]
        if inreg:
            i = inreg[0]
            toks = [t for t in toks if t not in MARK]
            tw = tablewords[i]
            # a word broken at a line end in the same cell (lines start at the same x)
            if toks and tw and len(tw[-1]) > 1 and tw[-1].endswith('-') and toks[0][:1].isalpha() and abs(ws[0][0] - laststart.get(i, -99)) < 15:
                tw[-1] += toks.pop(0)
            laststart[i] = ws[0][0]
            tw += toks
            continue
        # a bullet starting the line is layout; list numbers are kept (the app keeps them too)
        if toks and (toks[0] in MARK or toks[0] == '-'):
            toks = toks[1:]
        if toks and flow and flow[-1].endswith('-') and toks[0][:1].islower():
            flow[-1] += toks.pop(0)
        flow += toks
    return flow, [collections.Counter(t) for t in tablewords]


def split(text):
    return [w for w in text.replace('**', '').split() if w not in ('•',)]


def built_words(sec):
    flow, tables = [], []
    def items(its):
        for it in its:
            if it.get('num'): flow.append(it['num'])
            flow.extend(split(it['text'])); items(it.get('items', []))
    for b in sec['blocks']:
        if b['type'] == 'ul': items(b['items'])
        elif b['type'] == 'table':
            tables.append((b['page'], collections.Counter(w for c in [*b['header'], *(x for r in b['rows'] for x in r)] for line in c for w in split(line))))
        elif b['type'] == 'signatures':
            sig = next(x for x in sec.get('signatures', []) if x['id'] == b['signatures'])
            if sig['layout'] == 'people':   # names and titles printed as text, names line first
                people = [x for x in sig['people'] if x.get('name')]
                for x in people: flow.extend(split(x['name']))
                for x in people:
                    for t in x.get('title', []): flow.extend(split(t))
        elif b.get('text'): flow.extend(split(b['text']))
    return flow, tables


if __name__ == '__main__':
    pdf = sys.argv[1]
    plumber = pdfplumber.open(pdf)
    bad = 0
    for sid in (sys.argv[2:] or list(SECTIONS)):
        sec = json.load(open(os.path.join(OUT, f'{sid}.json'), encoding='utf-8'))
        a, ptables = [], []
        lo, hi = pdf_range(sid)
        for pp in range(lo, hi + 1):
            f, t = words_of_page(pdf, plumber, pp)
            a += f; ptables += [(page_label(pp), c) for c in t]
        # the section's own documented corrections (build_sections.py) apply to the PDF side too
        joined = ' '.join(a)
        for x, y in SECTIONS[sid][2].get('replace', []):
            joined = joined.replace(x, y)
        a = joined.split()
        b, btables = built_words(sec)
        ops = [op for op in difflib.SequenceMatcher(a=a, b=b, autojunk=False).get_opcodes() if op[0] != 'equal']
        # words pdftotext reads in another order on the same line: the same words deleted in one place and inserted in another
        dels = collections.Counter(w for op in ops if op[0] == 'delete' for w in a[op[1]:op[2]])
        ins = collections.Counter(w for op in ops if op[0] == 'insert' for w in b[op[3]:op[4]])
        diffs = [op for op in ops if not (op[0] in ('delete', 'insert') and dels == ins)]
        print(f'{sid}: text {len(a)} PDF words / {len(b)} built, {len(diffs)} differences; tables {len(ptables)} PDF / {len(btables)} built')
        for op, i1, i2, j1, j2 in diffs:
            print(f'   {op:7} PDF: {" ".join(a[max(0,i1-3):i2+3])!r}\n           app: {" ".join(b[max(0,j1-3):j2+3])!r}')
        bad += len(diffs) + (len(ptables) != len(btables))
        for (pp, pc), (bp, bc) in zip(ptables, btables):
            missing, extra = pc - bc, bc - pc
            # a word the PDF breaks at a line end inside a cell ("tube-" / "feeding;") is one word in the app
            for w in list(extra):
                head, sep, tail = w.partition('-')
                if sep and missing.get(head + '-') and missing.get(tail):
                    for k in (head + '-', tail): missing[k] -= 1
                    extra[w] -= 1
            missing, extra = +missing, +extra
            # a word pdftotext splits in two by its letter spacing ("A" "lnazier"), printed as one
            for w in list(extra):
                for k in range(1, len(w)):
                    if extra[w] and missing.get(w[:k]) and missing.get(w[k:]):
                        missing[w[:k]] -= 1; missing[w[k:]] -= 1; extra[w] -= 1
            missing, extra = +missing, +extra
            status = 'same words' if not missing and not extra else f'missing {dict(missing)} extra {dict(extra)}'
            print(f'   table p.{pp}: {sum(pc.values())} words, {status}')
            bad += bool(missing or extra)
    print('ALL MATCH' if not bad else f'{bad} problems')
    sys.exit(1 if bad else 0)
