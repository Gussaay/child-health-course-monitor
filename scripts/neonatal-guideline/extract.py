"""Draft structured blocks from pages of the Sudan National Neonatal Guidelines PDF.
usage: extract.py PDF FIRST_PDF_PAGE LAST_PDF_PAGE PAGE_OFFSET > draft.json
Blocks: h2 (section title), h3 (blue numbered sub-heading), h4 (bold line),
p (paragraph), ul (list, items may nest), each with the printed page."""
import sys, json, re, pdfplumber

XTOL = 2.2
MARKERS = {'•': 'disc', 'o': 'circle', '▪': 'square', '': 'disc', '': 'square', '': 'arrow', '➢': 'arrow', '-': 'dash', '': 'check', '✓': 'check'}
def is_bold(fn): return 'Bold' in fn or 'Black' in fn
def color_of(c):
    if not c or len(c) == 1: return 'black' if (not c or c[0] == 0) else 'other'
    return 'blue' if (len(c) == 3 and c[2] > 0.45 and c[0] < 0.4) else 'other'

def page_lines(page):
    words = page.extract_words(extra_attrs=['fontname', 'size', 'non_stroking_color'], keep_blank_chars=False, x_tolerance=XTOL, use_text_flow=False)
    words = [w for w in words if 40 < w['top'] < 775 and w['text'].strip()]
    words.sort(key=lambda w: (round(w['top']), w['x0']))
    lines = []
    for w in words:
        if lines and abs(lines[-1]['top'] - w['top']) < 4:
            lines[-1]['words'].append(w)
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
        if not textw: continue
        bold_all = all(is_bold(w['fontname']) for w in textw)
        parts = []
        cur_b = None
        for w in textw:
            b = is_bold(w['fontname']) and not bold_all
            if b != cur_b:
                if cur_b: parts.append('**')
                if b: parts.append(' **' if parts else '**')
                else: parts.append(' ' if parts else '')
                cur_b = b
            else:
                parts.append(' ')
            parts.append(w['text'])
        if cur_b: parts.append('**')
        text = re.sub(r'\s+', ' ', ''.join(parts)).strip().replace('** **', ' ').replace('****', '')
        text = re.sub(r'\*\* ([.,:;)])', r'**\1', text)
        out.append({
            'top': ln['top'], 'x': textw[0]['x0'], 'mx': marker['x0'] if marker else None,
            'marker': (MARKERS.get(marker['text']) if marker and not num else ('num' if num else None)), 'num': num,
            'size': max(w['size'] for w in textw), 'bold': bold_all, 'color': color_of(textw[0]['non_stroking_color']),
            'text': text,
        })
    return out

def join(a, b):
    if a.endswith('-') and b[:1].islower(): return a + b
    return a + ' ' + b

def build(pdf_path, first, last, offset):
    pdf = pdfplumber.open(pdf_path)
    blocks = []
    last_line = None
    for pn in range(first, last + 1):
        printed = pn - offset
        for ln in page_lines(pdf.pages[pn - 1]):
            t = ln['text']
            prev = blocks[-1] if blocks else None
            gap = (ln['top'] - last_line['top']) if (last_line and last_line['page'] == printed) else 99
            if ln['size'] >= 15:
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
