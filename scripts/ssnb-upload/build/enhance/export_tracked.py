# Module 1 → blocks for a Word file with tracked changes (word-level insert/delete against the book's text).
#   python3 export_tracked.py <blocks.json>      then  node tracked_docx.cjs <blocks.json> <out.docx>
import difflib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import m1_edits as E
from enhance_m1 import DECOR, FIG, KIND, para_html

SRC = os.path.join(HERE, '..', 'sources', 'm1.json')
TOK = re.compile(r'\s+|\w+|[^\w\s]', re.U)

def diff(old, new):
    """Segments [kind, text] with kind eq/ins/del, word by word."""
    a, b = TOK.findall(old or ''), TOK.findall(new or '')
    out = []
    def add(k, s):
        if not s: return
        if out and out[-1][0] == k: out[-1][1] += s
        else: out.append([k, s])
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == 'equal': add('eq', ''.join(a[i1:i2]))
        else:
            add('del', ''.join(a[i1:i2])); add('ins', ''.join(b[j1:j2]))
    # a run of changes broken only by single spaces reads badly: fold "del x / eq ' ' / del y" together
    merged = []
    for seg in out:
        if (len(merged) >= 2 and seg[0] in ('ins', 'del') and merged[-1][0] == 'eq' and merged[-1][1].isspace()
                and merged[-2][0] in ('ins', 'del')):
            sp = merged.pop()[1]
            # push the space into both sides
            dl = [s for s in merged[-2:] if s[0] == 'del']
            ins = [s for s in merged[-2:] if s[0] == 'ins']
            if dl: dl[-1][1] += sp
            if ins: ins[-1][1] += sp
            if not dl or not ins: merged.append(['eq', sp])
        if merged and merged[-1][0] == seg[0]: merged[-1][1] += seg[1]
        else: merged.append(seg)
    # order: within a changed stretch keep all deletions before insertions
    final = []
    for seg in merged:
        if final and seg[0] == 'del' and final[-1][0] == 'ins':
            ins = final.pop()
            if final and final[-1][0] == 'del': final[-1][1] += seg[1]
            else: final.append(seg)
            final.append(ins)
        elif final and final[-1][0] == seg[0]: final[-1][1] += seg[1]
        else: final.append(seg)
    return final

BOOKNOTE = re.compile(r' \[book: [^\]]*\]')  # the PDF's inline "was" notes; Word shows the deletion itself

def lines_of(rows):
    return [[BOOKNOTE.sub('', str(c)) for c in r] for r in rows]

def table_diff(old_rows, new_rows):
    """Cell-by-cell diff; rows/cells only in one side become wholly inserted or deleted."""
    old, new = lines_of(old_rows or []), lines_of(new_rows)
    ncol = max([len(r) for r in old + new] or [1])
    out = []
    sm = difflib.SequenceMatcher(None, [' '.join(r) for r in old], [' '.join(r) for r in new], autojunk=False)
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == 'equal':
            for r in old[i1:i2]: out.append([[['eq', c]] for c in r + [''] * (ncol - len(r))])
            continue
        o, n = old[i1:i2], new[j1:j2]
        for k in range(max(len(o), len(n))):
            ro = o[k] if k < len(o) else None
            rn = n[k] if k < len(n) else None
            row = []
            for c in range(ncol):
                co = ro[c] if ro and c < len(ro) else ''
                cn = rn[c] if rn and c < len(rn) else ''
                row.append(diff(co, cn) if ro is not None and rn is not None else
                           ([['del', co]] if rn is None else [['ins', cn]]))
            out.append(row)
    return out

def style_of(e, text):
    k, v = para_html(e, text)
    if e.get('head') == 1: return 'h1', None, None
    if e.get('head') == 2: return 'h2', None, None
    if k == 'li': return 'li', v[0], v[1]
    return k, None, None

def comment_for(cid, kind, why=None, dec=None, src=None):
    label = KIND[kind][0]
    bits = [f'{cid} · {label}' + (f' · decision {dec}' if dec else '')]
    if why: bits.append(why)
    if src: bits.append('Source: ' + src)
    return '\n'.join(bits)

def main(out):
    data = json.load(open(SRC))
    blocks, n = [], 0
    def cid():
        nonlocal n; n += 1; return f'C{n}'
    for e in data:
        i = e['i']; ed = E.EDITS.get(i)
        if e['k'] == 'para' and e.get('head') and e.get('marker'):
            e = dict(e, t=f"{e['marker']} {e['t'].strip()}")  # keep the heading number in the tracked text
        if e['k'] == 'img':
            stem = e['name'].rsplit('.', 1)[0]
            if stem not in DECOR:
                for ext in ('.jpg', '.jpeg', '.png'):
                    p = os.path.join(FIG, stem + ext)
                    if os.path.exists(p):
                        from PIL import Image
                        w, h = Image.open(p).size
                        blocks.append(dict(type='img', path=p, w=w, h=h, ext=ext.strip('.').replace('jpeg', 'jpg'))); break
        elif ed is None:
            if e['k'] == 'para':
                st, lvl, mk = style_of(e, e['t'])
                blocks.append(dict(type='para', style=st, lvl=lvl, marker=mk, segs=[['eq', e['t'].strip()]]))
            else:
                blocks.append(dict(type='table', rows=[[[['eq', str(c)]] for c in r] for r in e['rows']]))
        else:
            c = cid(); kind = ed['kind']
            note = comment_for(c, kind, ed.get('why'), ed.get('dec'), ed.get('src')) if (kind != 'lang' or ed.get('why')) else None
            if e['k'] == 'table':
                blocks.append(dict(type='table', rows=table_diff(e['rows'], ed['rows']) if 'rows' in ed else
                                   [[[['del', str(x)]] for x in r] for r in e['rows']], comment=note))
            else:
                old = e['t'].strip()
                st, lvl, mk = style_of(e, old)
                if kind == 'delete': segs = [['del', old]]
                else: segs = [['ins', ed['new']]] if kind == 'add' and not old.rstrip(':').strip() else diff(old, ed['new'])
                if kind == 'add': segs = diff(old, ed['new'])
                blocks.append(dict(type='para', style=st, lvl=lvl, marker=mk, segs=segs, comment=note))
        for b in E.INSERTS.get(i, []):
            c = cid()
            note = comment_for(c, b['kind'], b.get('why'), b.get('dec'), b.get('src'))
            if b['block'] == 'box':
                blocks.append(dict(type='para', style='h4', segs=[['ins', b['title']]], comment=note))
                for x in b['lines']: blocks.append(dict(type='para', style='li', lvl=0, marker='•', segs=[['ins', x]]))
            elif b['block'] == 'table':
                blocks.append(dict(type='para', style='h4', segs=[['ins', b['title']]], comment=note))
                blocks.append(dict(type='table', rows=[[[['ins', str(x)]] for x in r] for r in b['rows']]))
            else:
                blocks.append(dict(type='para', style='p', segs=[['ins', b['text']]], comment=note))
    decisions = E.DECISIONS
    json.dump(dict(blocks=blocks, decisions=decisions, changes=n), open(out, 'w'), ensure_ascii=False)
    print(out, len(blocks), 'blocks', n, 'changes')

if __name__ == '__main__':
    main(sys.argv[1])
