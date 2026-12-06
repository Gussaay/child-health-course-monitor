# Mark paragraph marks / table rows as inserted or deleted when everything in them is.
#   python3 postmarks.py <in.docx> <out.docx> <author> <date>
import re, sys, zipfile
src, dst, AUTH, DATE = sys.argv[1:5]
z = zipfile.ZipFile(src); xml = z.read('word/document.xml').decode()
nid = [900000]
def mark(kind):
    nid[0] += 1
    return f'<w:{kind} w:id="{nid[0]}" w:author="{AUTH}" w:date="{DATE}"/>'
CHG = re.compile(r'<w:(ins|del) [^>]*>.*?</w:\1>', re.S)
def kind_of(p):
    rest = CHG.sub('', p)
    if re.search(r'<w:t[ >]', rest): return None
    ki = '<w:ins ' in p; kd = '<w:del ' in p
    return 'ins' if ki and not kd else 'del' if kd and not ki else None
def fix_p(m):
    p = m.group(0); k = kind_of(p)
    if not k: return p
    mk = mark(k)
    if '<w:pPr>' in p or re.search(r'<w:pPr[ >]', p):
        pp = re.search(r'<w:pPr>.*?</w:pPr>|<w:pPr/>', p, re.S).group(0)
        if pp == '<w:pPr/>': new = f'<w:pPr><w:rPr>{mk}</w:rPr></w:pPr>'
        elif '<w:rPr>' in pp: new = pp.replace('<w:rPr>', '<w:rPr>' + mk, 1)
        else:
            # rPr goes before sectPr / pPrChange if present, else at the end
            cut = re.search(r'<w:sectPr|<w:pPrChange', pp)
            at = cut.start() if cut else len(pp) - len('</w:pPr>')
            new = pp[:at] + f'<w:rPr>{mk}</w:rPr>' + pp[at:]
        return p.replace(pp, new, 1)
    return re.sub(r'^(<w:p(?: [^>]*)?>)', lambda mm: mm.group(1) + f'<w:pPr><w:rPr>{mk}</w:rPr></w:pPr>', p, 1)
P = re.compile(r'<w:p(?: [^>]*)?>(?:(?!<w:p[ >]).)*?</w:p>', re.S)
xml = P.sub(fix_p, xml)
def fix_tr(m):
    tr = m.group(0)
    ks = {kind_of(p.group(0)) for p in P.finditer(tr) if re.search(r'<w:(t|delText)[ >]', p.group(0))}
    if len(ks) != 1 or None in ks: return tr
    mk = mark(ks.pop())
    if '<w:trPr>' in tr: return tr.replace('<w:trPr>', '<w:trPr>' + mk, 1)
    return re.sub(r'^(<w:tr(?: [^>]*)?>(?:<w:tblPrEx>.*?</w:tblPrEx>)?)', lambda mm: mm.group(1) + f'<w:trPr>{mk}</w:trPr>', tr, 1, flags=re.S)
xml = re.sub(r'<w:tr(?: [^>]*)?>.*?</w:tr>', fix_tr, xml, flags=re.S)
out = zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED)
for it in z.infolist():
    if it.filename.endswith('/'): continue
    out.writestr(it.filename, xml if it.filename == 'word/document.xml' else z.read(it.filename))
out.close(); print(dst, 'marks', nid[0] - 900000)
