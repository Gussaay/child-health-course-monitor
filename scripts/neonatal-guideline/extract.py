"""Draft structured blocks from pages of the Sudan National Neonatal Guidelines PDF.
usage: extract.py PDF FIRST_PDF_PAGE LAST_PDF_PAGE PAGE_OFFSET > draft.json
Blocks: h2 (section title), h3 (blue numbered sub-heading), h4 (bold line),
p (paragraph), ul (list, items may nest), caption (small table/figure
caption), table (rows from the table's own rulings), each with the printed
page."""
import sys, json, re, pdfplumber

XTOL = 2.2
MARKERS = {'•': 'disc', '●': 'disc', 'o': 'circle', '◦': 'circle', '▪': 'square', '': 'disc', '': 'square', '': 'arrow', '➢': 'arrow', '-': 'dash', '⁃': 'dash', '': 'check', '✓': 'check'}
def is_bold(fn): return 'Bold' in fn or 'Black' in fn
def color_of(c):
    if not c or len(c) == 1: return 'black' if (not c or c[0] == 0) else 'other'
    return 'blue' if (len(c) == 3 and c[2] > 0.45 and c[0] < 0.4) else 'other'

# Characters of symbol fonts the PDF keeps in the private-use area, as printed
# (checked against the page image): SymbolMT < and >, Wingdings ⇨.
GLYPHS = {'\uf03c': '<', '\uf03e': '>', '\uf0f0': '⇨', '\uf02a': '*', '\uf0ad': '↑', '\uf0af': '↓', '\uf0a3': '≤',
          '\uf022': '→', '\uf07d': '▶'}
def fix_glyphs(text):
    return ''.join(GLYPHS.get(ch, ch) for ch in text)


# Colour emoji (Segoe UI Emoji) the PDF keeps as blank characters: told apart by
# their colour layers at one spot (checked against the page images).
def emoji_of(colours):
    cs = {tuple(round(v, 2) for v in (c or ())) for c in colours}
    has = lambda rgb: any(len(c) == 3 and all(abs(a - b) < 0.05 for a, b in zip(c, rgb)) for c in cs)
    if has((1.0, 0.69, 0.18)): return '⚠️'
    if has((0.0, 0.82, 0.42)): return '✅' if any(len(c) == 1 and c[0] > 0.9 for c in cs) else '🟢'
    if has((0.99, 0.84, 0.25)): return '🟡'
    if has((0.97, 0.19, 0.18)): return '🔴'
    if has((0.98, 0.18, 0.38)): return '❌'
    return None


def emoji_words(page):
    spots = {}
    for c in page.chars:
        if 'Emoji' in c['fontname']:
            spots.setdefault((round(c['x0']), round(c['top'])), []).append(c)
    out = []
    for cs in spots.values():
        e = emoji_of([c.get('non_stroking_color') for c in cs])
        if e:
            c = cs[0]
            out.append({'text': e, 'x0': c['x0'], 'x1': c['x1'], 'top': c['top'], 'bottom': c['bottom'], 'fontname': 'Emoji',
                        'size': c['size'], 'non_stroking_color': (0.0,), 'upright': True})
    return out


def page_words(page):
    words = page.extract_words(extra_attrs=['fontname', 'size', 'non_stroking_color'], keep_blank_chars=False, x_tolerance=XTOL, use_text_flow=False)
    # an asterisk the page prints is kept as \* (a pair of * marks bold in the content)
    for w in words: w['text'] = fix_glyphs(w['text']).replace('*', '\\*')
    words += emoji_words(page)
    return [w for w in words if 40 < w['top'] < 775 and w['text'].strip()]


def inside(w, box, pad=1.5):
    cx, cy = (w['x0'] + w['x1']) / 2, (w['top'] + w['bottom']) / 2
    return box[0] - pad <= cx <= box[2] + pad and box[1] - pad <= cy <= box[3] + pad


def table_regions(page):
    """Ruled tables on the page (a table drawn inside another one's cell is part of it)."""
    boxes = [t.bbox for t in page.find_tables()]
    keep = [b for b in boxes if not any(o != b and o[0] - 2 <= b[0] and o[1] - 2 <= b[1] and o[2] + 2 >= b[2] and o[3] + 2 >= b[3] for o in boxes)]
    return sorted(keep, key=lambda b: b[1])


def merge(vals, tol):
    out = []
    for v in sorted(vals):
        if out and v - out[-1] <= tol: continue
        out.append(v)
    return out


def page_pictures(page):
    """Raster pictures on the page body, as boxes (tiny decorations and the running footer left out)."""
    out = []
    for im in page.images:
        b = (im['x0'], im['top'], im['x1'], im['bottom'])
        if b[2] - b[0] < 40 or b[3] - b[1] < 30 or b[3] > 775 or b[1] < 30:
            continue
        if any(abs(b[0] - o[0]) < 2 and abs(b[1] - o[1]) < 2 and abs(b[2] - o[2]) < 2 for o in out):
            continue  # a soft mask drawn twice
        out.append(b)
    return sorted(out, key=lambda b: (round(b[1]), b[0]))


def within(b, box, pad=3):
    return b[0] >= box[0] - pad and b[1] >= box[1] - pad and b[2] <= box[2] + pad and b[3] <= box[3] + pad


def table_block(page, box, words, pics=()):
    x0, top, x1, bot = box
    # a row ends where a ruling starts at the table's left border
    ys = merge([e['top'] for e in page.edges if e['orientation'] == 'h' and top - 2 <= e['top'] <= bot + 2 and e['x0'] <= x0 + 3], 2.5)
    if not ys or ys[0] > top + 3: ys = [top] + ys
    if ys[-1] < bot - 3: ys.append(bot)
    # columns: thin vertical rulings inside the table
    xs = merge([(r['x0'] + r['x1']) / 2 for r in page.rects if r['width'] < 2 and r['height'] > 3 and top - 2 <= r['top'] <= bot + 2 and x0 + 4 < (r['x0'] + r['x1']) / 2 < x1 - 4], 3)
    cols = [x0] + xs + [x1]
    # small pictures in cells: coloured dots and marks that carry meaning
    dots = []
    for im in page.images:
        b = (im['x0'], im['top'], im['x1'], im['bottom'])
        if b[2] - b[0] < 25 and b[3] - b[1] < 25 and x0 - 1 <= b[0] and b[2] <= x1 + 1 and top - 1 <= b[1] and b[3] <= bot + 1 \
                and not any(abs(b[0] - d[0]) < 1 and abs(b[1] - d[1]) < 1 for d in dots):
            dots.append(b)
    # text printed turned a quarter anticlockwise (read bottom to top), as in some label columns
    rot = [c for c in page.chars if abs(c['matrix'][1] - 1) < 0.02 and abs(c['matrix'][2] + 1) < 0.02
           and x0 - 1 <= c['x0'] <= x1 + 1 and top - 1 <= c['top'] <= bot + 1]
    def rotated_phrases(xa, xb):
        """Rotated text of a column as phrases: (top, lines). A label set sideways may run
        across several rows (a merged cell); it belongs to the first row it covers."""
        cs = sorted((c for c in rot if xa <= (c['x0'] + c['x1']) / 2 <= xb), key=lambda c: c['top'])
        groups = []
        for c in cs:   # chars of one label touch vertically (lines of one label sit side by side)
            g = next((g for g in groups if c['top'] - g['bottom'] < 8 and c['bottom'] - g['top'] > -8 * 30), None)
            if g and c['top'] - g['bottom'] < 8:
                g['chars'].append(c); g['bottom'] = max(g['bottom'], c['bottom'])
            else:
                groups.append({'top': c['top'], 'bottom': c['bottom'], 'chars': [c]})
        out = []
        for g in groups:
            cols_ = {}
            for c in g['chars']: cols_.setdefault(round(c['x0'] / 3), []).append(c)
            lines = [re.sub(r'\s+', ' ', ''.join(c['text'] for c in sorted(v, key=lambda c: -c['bottom']))).strip() for _, v in sorted(cols_.items())]
            lines = [l for l in lines if l]
            # a word broken over the sideways lines (INTER / VENTI / ON) is one word
            if len(lines) > 1 and all(re.fullmatch(r'[A-Z]+', l) for l in lines):
                lines = [''.join(lines)]
            if lines: out.append((g['top'], lines))
        return out
    def on_rot(w):
        return any(c['x0'] - 0.5 <= (w['x0'] + w['x1']) / 2 <= c['x1'] + 0.5 and c['top'] - 0.5 <= (w['top'] + w['bottom']) / 2 <= c['bottom'] + 0.5 for c in rot)
    phrases = {i: rotated_phrases(xa, xb) for i, (xa, xb) in enumerate(zip(cols, cols[1:]))} if rot else {}
    def block_start(ci, t):
        """The top of the cell (a merged one) holding a sideways label: the last ruling across that column above it."""
        xa, xb = cols[ci], cols[ci + 1]
        across = [e['top'] for e in page.edges if e['orientation'] == 'h' and e['x0'] <= xa + 3 and e['x1'] >= xb - 3 and e['top'] <= t + 1]
        return max(across) if across else top
    rows = []
    for ya, yb in zip(ys, ys[1:]):
        if yb - ya < 4: continue
        row = []
        for ci, (xa, xb) in enumerate(zip(cols, cols[1:])):
            cw = [w for w in words if inside(w, (xa, ya, xb, yb), 0) and not (rot and on_rot(w))]
            sideways = [l for t, ls in phrases.get(ci, []) if ya - 2 <= block_start(ci, t) < yb - 2 for l in ls]
            cell_dots = [(d, f'{{{{dot:{",".join(str(round(v, 1)) for v in d)}}}}}') for d in dots if within(d, (xa, ya, xb, yb), 1)]
            lines = cell_lines(cw, xb, cell_dots) + sideways
            # pictures printed in this cell, in order, as {{pic:n}} (n: the picture's number on the page)
            cell_pics = [n for n, b in pics if within(b, (xa, ya, xb, yb))]
            lines = [f'{{{{pic:{n}}}}}' for n in cell_pics] + lines if cell_pics else lines
            # the first column holds labels: one phrase, however it wrapped
            if xa == x0 and len(cols) > 2 and lines and not any(l.startswith('• ') for l in lines):
                pics_ = [l for l in lines if l.startswith('{{pic:')]
                text_ = [l for l in lines if not l.startswith('{{pic:')]
                lines = pics_ + ([' '.join(text_).replace('** **', ' ')] if text_ else [])
            row.append(lines)
        if any(row): rows.append(row)
    return {'header': rows[0], 'rows': rows[1:]} if rows else None


def cell_lines(ws, right, dots=()):
    """The lines of a table cell: a wrapped line joins the one before, a bullet starts a new one.
    `dots`: small pictures in the cell (coloured dots), (box, token): each starts the line beside it."""
    out = []
    prev_end = None
    lines = line_texts(ws)
    used = set()
    for ln in lines:
        t = f"**{ln['text']}**" if ln['bold'] else ln['text']
        bullet = ln['marker'] in ('disc', 'square', 'circle')
        dash = ln['marker'] == 'dash'
        if ln['marker'] == 'num': t = f"{ln['num']} {t}"
        if bullet: t = '• ' + t
        if dash: t = '- ' + t
        dot = next((tok for b, tok in dots if tok not in used and abs((b[1] + b[3]) / 2 - (ln['top'] + 5)) < 8), None)
        if dot:
            used.add(dot)
            out.append(f'{dot} {t}')
            prev_end = ln['x1']
            continue
        # wrapped: the first word would not have fitted at the end of the line above
        starts_emoji = ln['text'][:1] in ('⚠', '✅', '❌', '🟢', '🟡', '🔴')
        if out and not bullet and not dash and not starts_emoji and ln['marker'] != 'num' and prev_end is not None and prev_end + 3 + ln['w0'] > right - 4:
            out[-1] = join(out[-1], t)
        else:
            out.append(t)
        prev_end = ln['x1']
    out += [tok for b, tok in dots if tok not in used]   # a dot with no text beside it
    return out


def page_lines(page, words=None):
    return line_texts(page_words(page) if words is None else words)


def line_texts(words):
    words = sorted(words, key=lambda w: (round(w['top']), w['x0']))
    lines = []
    for w in words:
        if lines and abs(lines[-1]['top'] - w['top']) < 4:
            lines[-1]['words'].append(w)
            continue
        # a subscript or superscript (smaller, set a little lower or higher) belongs to its line
        # (only a short mark set right against a word of that line, like the 2 of SpO2)
        host = next((ln for ln in reversed(lines[-3:]) if abs(ln['top'] - w['top']) < 8 and len(w['text']) <= 3
                     and w['size'] < 0.85 * max(x['size'] for x in ln['words'])
                     and any(abs(w['x0'] - x['x1']) < 1.5 for x in ln['words'])), None)
        if host is not None:
            host['words'].append(w)
        else:
            lines.append({'top': w['top'], 'words': [w]})
    out = []
    for ln in lines:
        ws = sorted(ln['words'], key=lambda w: w['x0'])
        marker = None
        if ws[0]['text'] in MARKERS and len(ws) > 1:
            marker = ws[0]; ws = ws[1:]
        # numbered markers like "1." "(1)" "A)"
        num = None
        if not marker and re.fullmatch(r'(\d{1,2}[.)]|\(\d{1,2}\)|[A-Za-z][.)])', ws[0]['text']) and len(ws) > 1 and not re.match(r'\d+\.\d', ws[0]['text']):
            num = ws[0]['text']; marker = ws[0]; ws = ws[1:]
        textw = [w for w in ws if w['text'].strip()]
        # a bullet left at the end of a line (the next bullet's mark, set on the line above) is not text of this line
        trailing_mark = len(textw) > 1 and textw[-1]['text'] in ('•',)
        if trailing_mark: textw = textw[:-1]
        if not textw: continue
        bold_all = all(is_bold(w['fontname']) for w in textw if w['fontname'] != 'Emoji') and any(w['fontname'] != 'Emoji' for w in textw)
        parts = []
        cur_b = None
        prev_x1 = None
        prev_emoji = False
        for w in textw:
            b = is_bold(w['fontname']) and not bold_all if w['fontname'] != 'Emoji' else cur_b
            if b != cur_b:
                glued = prev_x1 is not None and -1.0 < w['x0'] - prev_x1 < 0.8 and not prev_emoji and w['fontname'] != 'Emoji'
                if cur_b: parts.append('**')
                if b: parts.append(('' if glued else ' ') + '**' if parts else '**')
                else: parts.append(('' if glued else ' ') if parts else '')
                cur_b = b
            else:
                parts.append('' if (prev_x1 is not None and -1.0 < w['x0'] - prev_x1 < 0.8 and not prev_emoji and w['fontname'] != 'Emoji') else ' ')
            parts.append(w['text'])
            prev_x1 = w['x1']
            prev_emoji = w['fontname'] == 'Emoji'
        if cur_b: parts.append('**')
        text = re.sub(r'\s+', ' ', ''.join(parts)).strip().replace('** **', ' ').replace('****', '')
        text = re.sub(r'\*\* ([.,:;)])', r'**\1', text)
        out.append({
            'top': ln['top'], 'x': textw[0]['x0'], 'mx': marker['x0'] if marker else None,
            'marker': (MARKERS.get(marker['text']) if marker and not num else ('num' if num else None)), 'num': num,
            'size': max(w['size'] for w in textw), 'bold': bold_all, 'color': color_of(textw[0]['non_stroking_color']),
            'text': text, 'x1': max(w['x1'] for w in textw), 'w0': textw[0]['x1'] - textw[0]['x0'],
        })
    return out

def join(a, b):
    if a.endswith('-') and b[:1].islower(): return a + b
    return a + ' ' + b

def build(pdf_path, first, last, offset, label=None, regions=None, auto_pictures=True, skip_pages=()):
    """`regions(pdf_page)`: hand-set regions [{'box', 'kind', 'id'}] on that page: a chart drawn in the
    PDF, a picture made of several pieces, or a form. Every other raster picture on the page is a region
    of its own (kind 'picture'), or, inside a table, a picture in its cell."""
    pdf = pdfplumber.open(pdf_path)
    blocks = []
    last_line = None
    for pn in range(first, last + 1):
        if pn in skip_pages:   # typed by hand: nothing from its text layer
            last_line = None
            continue
        printed = label(pn) if label else pn - offset
        page = pdf.pages[pn - 1]
        words = page_words(page)
        hand = (regions(pn) if regions else []) or []
        pics = list(enumerate(page_pictures(page), 1))
        tables = [t for t in table_regions(page) if not any(within(t, h['box']) for h in hand)]
        in_table = lambda b: any(within(b, t) for t in tables)
        loose = [(n, b) for n, b in pics if auto_pictures and not in_table(b) and not any(within(b, h['box'], 6) for h in hand)]
        # a short, wide picture with sentences printed on it is a coloured box behind text: its text stays text
        # (also any picture with lines of real text over most of it: a background panel, e.g. the green boxes of p.559)
        def is_panel(b):
            inw = [w for w in words if inside(w, b)]
            if b[3] - b[1] < 90 and len(inw) > 3: return True
            if b[3] - b[1] < 60 and b[2] - b[0] > 300 and inw: return True   # a title bar with its title on it
            lines_on = len({round(w['top'] / 4) for w in inw})
            return lines_on >= 3 and lines_on * 14 > 0.5 * (b[3] - b[1])
        loose = [(n, b) for n, b in loose if not is_panel(b)]
        areas = [dict(h, auto=False) for h in hand] + [{'box': b, 'kind': 'picture', 'pic': n, 'auto': True} for n, b in loose]
        taken = lambda w: any(inside(w, a['box']) for a in areas) or any(inside(w, t) for t in tables)
        flow = [w for w in words if not taken(w)]
        items = [dict(ln, kind='line') for ln in page_lines(page, flow)]
        for t in tables:
            tb = table_block(page, t, [w for w in words if inside(w, t) and not any(inside(w, a['box']) for a in areas)], [(n, b) for n, b in pics if within(b, t)])
            if tb: items.append({'kind': 'table', 'top': t[1], 'box': t, **tb})
        for a in areas:
            aw = [w for w in words if inside(w, a['box'])]
            items.append({'kind': 'region', 'top': a['box'][1], 'region': a,
                          'lines': [('- ' if ln['marker'] == 'dash' else '') + ln['text'] for ln in page_lines(page, aw)],
                          'words': [[w['x0'], w['top'], w['x1'], w['text'], is_bold(w['fontname'])] for w in aw]})
        items.sort(key=lambda it: it['top'])
        for ln in items:
            if ln['kind'] == 'table':
                blocks.append({'type': 'table', 'page': printed, 'header': ln['header'], 'rows': ln['rows'], 'pdf_page': pn,
                               'pics': {n: b for n, b in pics if within(b, ln['box'])}})
                last_line = {'page': printed, 'top': ln['top'] + 999}
                continue
            if ln['kind'] == 'region':
                a = ln['region']
                blocks.append({'type': 'region', 'page': printed, 'pdf_page': pn, 'box': [round(v, 1) for v in a['box']],
                               'kind': a['kind'], 'id': a.get('id'), 'pic': a.get('pic'), 'lines': ln['lines'], 'words': ln['words'],
                               'cols': a.get('cols')})
                last_line = {'page': printed, 'top': ln['top'] + 999}
                continue
            t = ln['text']
            prev = blocks[-1] if blocks else None
            gap = (ln['top'] - last_line['top']) if (last_line and last_line['page'] == printed) else 99
            if ln['size'] <= 10 and not ln['marker']:
                blocks.append({'type': 'caption', 'page': printed, 'text': t})
            elif ln['size'] >= 15:
                if prev and prev['type'] == 'h2' and gap < 40: prev['text'] = join(prev['text'], t)
                else: blocks.append({'type': 'h2', 'page': printed, 'text': t})
            elif ln['color'] == 'blue' and ln['bold'] and not ln['marker']:
                blocks.append({'type': 'h3', 'page': printed, 'text': t})
            elif ln['bold'] and not ln['marker'] and ln['x'] < 85:
                blocks.append({'type': 'h4', 'page': printed, 'text': t})
            elif ln['marker']:
                item = {'text': t, 'mx': ln['mx'], 'x': ln['x'], 'style': ln['marker']}
                if ln['num']: item['num'] = ln['num']
                if prev and prev['type'] == 'ul' and prev['page'] == printed:
                    top = prev['items'][-1]
                    if ln['mx'] > top['mx'] + 8:
                        top.setdefault('items', []).append(item)
                    elif top.get('items') and abs(ln['mx'] - top['items'][-1]['mx']) < 6:
                        top['items'].append(item)
                    else:
                        prev['items'].append(item)
                else:
                    blocks.append({'type': 'ul', 'page': printed, 'items': [item]})
            else:
                # continuation of the last list item?
                if prev and prev['type'] == 'ul':
                    top = prev['items'][-1]
                    tgt = top['items'][-1] if top.get('items') else top
                    if ln['x'] >= tgt['x'] - 6 and (gap < 30 or gap == 99):
                        tgt['text'] = join(tgt['text'], t); last_line = {'page': printed, 'top': ln['top']}; continue
                if prev and prev['type'] == 'p' and (gap < 24 or (gap == 99 and t[:1].islower())):
                    prev['text'] = join(prev['text'], t)
                else:
                    blocks.append({'type': 'p', 'page': printed, 'text': t, 'x': ln['x']})
            last_line = {'page': printed, 'top': ln['top']}
    def clean(it):
        for k in ('mx', 'x'): it.pop(k, None)
        for c in it.get('items', []): clean(c)
        return it
    return [clean(b) for b in blocks]

if __name__ == '__main__':
    p, a, b, off = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
    print(json.dumps(build(p, a, b, off), ensure_ascii=False, indent=1))
