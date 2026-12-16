"""Text check: every word the PDF prints on a section's pages against the
built section (content/<id>.json). Lists every difference.

The PDF side is read with pdftotext (poppler), independent of the
extractor: the running text in order, and each ruled table as the words it
holds. Charts and forms printed as pictures have no PDF text; they are
typed from the image and checked by eye.

usage: python3 -I scripts/neonatal-guideline/verify_text.py PATH/TO/guidelines.pdf [SECTION ...]"""
import collections, difflib, html, json, os, re, subprocess, sys, unicodedata

import pdfplumber

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_sections import SECTIONS, OFFSET, OUT, pdf_range, page_label  # noqa: E402
from extract import table_regions, fix_glyphs  # noqa: E402
from typed_pages import TYPED  # noqa: E402


def letters(text):
    """The letters and digits of a text, sorted: for pages typed by hand (the PDF keeps Arabic reversed)."""
    t = unicodedata.normalize('NFKC', text)
    t = re.sub('[\u064B-\u065F\u0670\u0640]', '', t)          # Arabic diacritics and tatweel
    return sorted(ch for ch in t if ch.isalnum())

PUA = re.compile('[\U000F0000-\U0010FFFF-]')
MARK = ('•', 'o', '▪', '●', '⁃', '◦', '', '➢', '', '✓', '', '▶')


def pdf_lines(pdf, page):
    """Lines of the page as pdftotext reads them: [(y, [(x, word)])]."""
    out = subprocess.run(['pdftotext', '-bbox-layout', '-f', str(page), '-l', str(page), pdf, '-'], capture_output=True, text=True).stdout
    lines = []
    for ln in re.findall(r'<line[^>]*>(.*?)</line>', out, re.S):
        # x, the middle of the word's height (as the extractor places words), text
        ws = [(float(x), (float(y) + float(y2)) / 2, fix_glyphs(html.unescape(t))) for x, y, y2, t in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">(.*?)</word>', ln)]
        if ws: lines.append(ws)
    return lines


def within(b, box, pad=3):
    return b[0] >= box[0] - pad and b[1] >= box[1] - pad and b[2] <= box[2] + pad and b[3] <= box[3] + pad


def words_of_page(pdf, plumber, page, areas=()):
    """`areas`: [(box, key)]: pictures, drawn charts, forms and grids of the page; their words are kept apart."""
    regions = [t for t in table_regions(plumber.pages[page - 1]) if not any(within(t, b) for b, _ in areas)]
    flow, tablewords, laststart = [], [[] for _ in regions], {}
    areawords = {k: [] for _, k in areas}
    for ws in pdf_lines(pdf, page):
        y = ws[0][1]
        if y > 775 or y < 40:           # running footer
            continue
        # words of a picture, drawn chart, form or grid (pdftotext lines may run across it: word by word)
        rest = []
        for x, wy, t in ws:
            hit = next((k for b, k in areas if b[0] - 2 <= x <= b[2] + 2 and b[1] - 1.5 <= wy <= b[3] + 1.5), None)
            if hit is not None:
                t = unicodedata.normalize('NFKC', PUA.sub('▪', t))
                if t not in MARK: areawords[hit].append(t)
            else: rest.append((x, wy, t))
        ws = rest
        if not ws:
            continue
        inreg = [i for i, r in enumerate(regions) if r[0] - 2 <= ws[0][0] <= r[2] + 2 and r[1] - 2 <= y <= r[3] + 2]
        toks = [unicodedata.normalize('NFKC', PUA.sub('▪', t)) for _, _, t in ws]
        if inreg:
            i = inreg[0]
            if toks and toks[0] in MARK and toks[0] != '-': toks = toks[1:]   # a bullet starting the cell line
            toks = [t for t in toks if t not in ('•', '▪', '●', '')]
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
        if len(toks) > 1 and toks[-1] == '•':   # a bullet left at the end of the line above its item
            toks = toks[:-1]
        if toks and flow and flow[-1].endswith('-') and toks[0][:1].islower():
            flow[-1] += toks.pop(0)
        flow += toks
    return flow, [collections.Counter(t) for t in tablewords], {k: collections.Counter(v) for k, v in areawords.items()}


def split(text):
    text = re.sub(r'\{\{(?:img|dot):[^}]*\}\}', ' ', text)    # a picture in a table cell has no text
    # colour emoji the PDF keeps as blank characters (restored from their colours) have no text there
    return [w for w in unicodedata.normalize('NFKC', text.replace('**', '').replace('\\*', '*')).split() if w not in ('•', '⚠️', '⚠', '✅', '❌', '🟢', '🟡', '🔴')]


def areas_of(sec):
    """(pdf page, box, key, built words) of each picture, drawn chart, form and grid of the section."""
    out = []
    for c in sec.get('charts', []):
        if isinstance(c.get('region'), dict):
            out.append((c['region']['pdf_page'], c['region']['box'], c['id'], collections.Counter(w for l in c.get('pdfText', []) for w in split(l) if w not in MARK)))
    for f in sec.get('forms', []):
        if isinstance(f.get('region'), dict):   # what the form shows: its rules, column headings and footnote
            if f.get('textLayer'):
                # a form printed as text: every word the PDF prints there must be in the form (labels, options,
                # titles), and the form must add no word the PDF does not print (compared as sets of words)
                f_lines = [f.get('tag', ''), f.get('title', ''), f.get('footnote', '')] + [x for sec in f['sections'] for x in
                           [sec.get('title', ''), *(sec.get('eyes') or []), *(t for fl in sec['fields'] for t in [fl.get('label', ''), *(fl.get('options') or []), *(fl.get('rows') or []), *(fl.get('perEye') or [])])]]
                out.append(('textform', f['id'], [p2 for p2 in range(f['pages'][0], f['pages'][-1] + 1)], set(re.sub(r'[^\w%+]', '', w).lower() for l in f_lines for w in split(l)) - {''}))
                continue
            if f.get('kind') in ('score', 'fields'):
                # a form printed as a picture: its typed words are checked by OCR (verify_pictures.py); here,
                # any text the PDF hides behind the picture must be what the builder kept with it (pdfText)
                out.append((f['region']['pdf_page'], f['region']['box'], f['id'], collections.Counter(w for l in f.get('pdfText', []) for w in split(l))))
                continue
            lines = [f.get('rules', {}).get('title', ''), *f.get('rules', {}).get('lines', []), *(c['label'] for c in f.get('columns', [])), f.get('footnote', '')]
            out.append((f['region']['pdf_page'], f['region']['box'], f['id'], collections.Counter(w for l in lines for w in split(l))))
    for b in sec['blocks']:
        if b['type'] == 'table' and b.get('region'):
            out.append((b['region']['pdf_page'], b['region']['box'], b['id'], collections.Counter(w for r in [b['header'], *b['rows']] for c in r for l in c for w in split(l))))
    return out


def blk_text(b):
    if b['type'] == 'ul':
        out = []
        def walk(its):
            for it in its: out.append(it['text']); walk(it.get('items', []))
        walk(b['items']); return ' '.join(out)
    return b.get('text', '')


def built_words(sec):
    flow, tables = [], []
    def items(its):
        for it in its:
            if it.get('num'): flow.append(it['num'])
            flow.extend(split(it['text'])); items(it.get('items', []))
    for b in sec['blocks']:
        if b.get('typed'): continue
        if b['type'] == 'ul': items(b['items'])
        elif b['type'] == 'table' and not b.get('region'):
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
        a, ptables, pareas = [], [], {}
        lo, hi = pdf_range(sid)
        areas = areas_of(sec)
        typed_bad = 0
        tf_pages = {p2 + OFFSET for x in areas if x[0] == 'textform' for p2 in x[2]}
        for pp in range(lo, hi + 1):
            if pp in tf_pages:   # a page holding a form printed as text: checked as the form (below)
                continue
            if pp in TYPED:
                raw = subprocess.run(['pdftotext', '-f', str(pp), '-l', str(pp), pdf, '-'], capture_output=True, text=True).stdout
                raw = '\n'.join(l for l in raw.splitlines() if 'Sudan National Neonatal Guidelines' not in l and not re.fullmatch(r'\s*\d+\s*', l) and 'Chapter (' not in l)
                raw = re.sub('[\u200e\u200f\u202a-\u202e\u2066-\u2069]', '', raw)   # direction marks
                raw = re.sub(rf'(?m)^\s*{page_label(pp)}\s*$', '', raw)
                mine = ' '.join(blk_text(x) for x in sec['blocks'] if x.get('typed') and x['page'] == page_label(pp))
                a_l, b_l = collections.Counter(letters(raw)), collections.Counter(letters(mine))
                miss, extra = +(a_l - b_l), +(b_l - a_l)
                print(f'   typed page p.{page_label(pp)}: {sum(a_l.values())} PDF letters, ' + ('same letters' if not miss and not extra else f'missing {dict(miss)} extra {dict(extra)}'))
                typed_bad += bool(miss or extra)
                continue
            f, t, ar = words_of_page(pdf, plumber, pp, [(x[1], x[2]) for x in areas if x[0] == pp])
            a += f; ptables += [(page_label(pp), c) for c in t]; pareas.update(ar)
        # the section's own documented corrections (build_sections.py) apply to the PDF side too
        joined = ' '.join(a)
        for x, y in SECTIONS[sid][2].get('replace', []):
            joined = joined.replace(x, y)
        # the approved spelling corrections (errata.py) are made to the PDF words too
        nf = lambda t: unicodedata.normalize('NFKC', t)
        for d in sec.get('corrections', []):
            x = nf(d['printed'])
            pat = (r'(?<!\w)' if re.match(r'\w', x) else '') + re.escape(x) + (r'(?!\w)' if re.search(r'\w$', x) else '')
            joined = re.sub(pat, lambda m, d=d: nf(d['corrected']), joined)
        a = joined.split()
        def correct_counter(pc):   # corrections inside table cells and pictures' text
            for d in sec.get('corrections', []):
                was, now = split(nf(d['printed'])), split(nf(d['corrected']))
                if len(was) == 1 and len(now) == 1:
                    for k in [k for k in pc if re.search(r'(?<!\w)' + re.escape(was[0]) + r'(?!\w)', k)]:
                        pc[re.sub(r'(?<!\w)' + re.escape(was[0]) + r'(?!\w)', now[0], k)] += pc.pop(k)
                elif was:
                    while all(pc[w] >= was.count(w) for w in was) and was != now:
                        pc.subtract(collections.Counter(was)); pc.update(collections.Counter(now))
                        for k in [k for k in pc if pc[k] <= 0]: del pc[k]
        for _, pc in ptables: correct_counter(pc)
        for pc in pareas.values(): correct_counter(pc)
        for x in areas:   # a picture's own text (pdfText) keeps the printed words: corrected the same way here
            if x[0] != 'textform': correct_counter(x[3])
        b, btables = built_words(sec)
        ops = [op for op in difflib.SequenceMatcher(a=a, b=b, autojunk=False).get_opcodes() if op[0] != 'equal']
        # words that differ only in spacing ("90 %" / "90%", "SpO 2" / "SpO2") are the same text:
        # within each difference, the letters on both sides must be the same, in the same order
        ops = [op for op in ops if ''.join(a[op[1]:op[2]]) != ''.join(b[op[3]:op[4]])]
        # a lone dash the PDF sets at the start of a wrapped line, read there as a list mark
        ops = [op for op in ops if not (op[0] == 'insert' and b[op[3]:op[4]] == ['-'])]
        if ops:   # a difference may also be split across neighbouring operations: compare the whole stream
            ca, cb = ''.join(a), ''.join(b)
            if ca == cb: ops = []
        # words pdftotext reads in another order on the same line: the same words deleted in one place and inserted in another
        dels = collections.Counter(w for op in ops if op[0] == 'delete' for w in a[op[1]:op[2]])
        ins = collections.Counter(w for op in ops if op[0] == 'insert' for w in b[op[3]:op[4]])
        diffs = [op for op in ops if not (op[0] in ('delete', 'insert') and dels == ins)]
        print(f'{sid}: text {len(a)} PDF words / {len(b)} built, {len(diffs)} differences; tables {len(ptables)} PDF / {len(btables)} built')
        for op, i1, i2, j1, j2 in diffs:
            print(f'   {op:7} PDF: {" ".join(a[max(0,i1-3):i2+3])!r}\n           app: {" ".join(b[max(0,j1-3):j2+3])!r}')
        bad += len(diffs) + (len(ptables) != len(btables)) + typed_bad
        def same_letters(pc, bc):
            return sorted(''.join(w * n for w, n in pc.items())) == sorted(''.join(w * n for w, n in bc.items()))
        for item in [x for x in areas if x[0] == 'textform']:
            _, key, pages_, mine = item
            raw = ' '.join(subprocess.run(['pdftotext', '-f', str(p2 + OFFSET), '-l', str(p2 + OFFSET), pdf, '-'], capture_output=True, text=True).stdout for p2 in pages_)
            raw = '\n'.join(l for l in raw.splitlines() if 'Sudan National Neonatal Guidelines' not in l and 'Chapter (' not in l and not re.fullmatch(r'\s*\d+\s*', l))
            raw = re.sub(r'-\s*\n\s*', '-', raw)   # a word broken at a line end
            printed = set(re.sub(r'[^\w%+]', '', w).lower() for w in raw.split()) - {''}
            lost, added = printed - mine, mine - printed
            print(f'   form {key}: {len(printed)} printed words, ' + ('same words' if not lost and not added else f'not in the form {sorted(lost)} not printed {sorted(added)}'))
            bad += bool(lost or added)
        areas = [x for x in areas if x[0] != 'textform']
        for _, _, key, bc in areas:
            pc = pareas.get(key, collections.Counter())
            if same_letters(pc, bc): continue
            missing, extra = +(pc - bc), +(bc - pc)
            for w in list(extra):
                for k in range(1, len(w)):
                    if extra[w] and missing.get(w[:k]) and missing.get(w[k:]):
                        missing[w[:k]] -= 1; missing[w[k:]] -= 1; extra[w] -= 1
            missing, extra = +missing, +extra
            if missing or extra:
                print(f'   area {key}: {sum(pc.values())} words, missing {dict(missing)} extra {dict(extra)}')
                bad += 1
        for (pp, pc), (bp, bc) in zip(ptables, btables):
            if same_letters(pc, bc):
                print(f'   table p.{pp}: {sum(pc.values())} words, same words'); continue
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
