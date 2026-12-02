"""Picture check: the words printed inside the pictures (charts, flowcharts,
forms, signatures, stamps, logos) against what the app holds for them,
read independently with OCR (tesseract, English and Arabic).

Each typed word must be found in the OCR of its picture (exactly, or close
when OCR misreads a letter), and each word OCR finds must be in the typed
text. Lists what does not match, for a look at the page image; OCR noise
(stray letters, stamp edges, handwriting) is listed apart.

usage: python3 -I scripts/neonatal-guideline/verify_pictures.py PATH/TO/guidelines.pdf"""
import collections, difflib, glob, json, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from charts import CHARTS  # noqa: E402
from forms import FORMS  # noqa: E402
from signatures import SIGNATURES  # noqa: E402

AR = re.compile('[؀-ۿ]')

# picture id -> (PDF page, picture size (w, h) on that page, crop box or None, typed lines)
def typed_chart(c):
    out = [c.get('title', ''), c.get('subtitle', '')]
    if c['kind'] == 'tiers':
        out += c['columns'] + [x for r in c['rows'] for x in (r['level'] + [r['sub'], r['heading']] + r['items'])] + [c['source']]
    if c['kind'] == 'figure': out = c['labels']          # the title is printed above the picture, as text
    if c['kind'] == 'sum': out += c['parts'] + [c['total']]
    if c['kind'] == 'tree':
        out += [l['text'] for l in c['root']['lines']] + [x for b in c['branches'] for x in [b['when']] + [l['text'] for l in b['then']]]
    if c['kind'] == 'flow':
        out += [l for n in c['nodes'].values() for l in n['lines']] + [e['label'] for e in c['edges'] if e.get('label')]
        out += [c['bracket']['label']] + [x for a in c['aside'] for x in [a['title']] + [y for r in a['rows'] for y in r]]
    return [x for x in out if x]

PICTURES = {
    'levels-of-care': (41, (1379, 2068), None, typed_chart(CHARTS['levels-of-care'])),
    'thumb-position': (54, (1029, 713), None, typed_chart(CHARTS['thumb-position'])),
    'epinephrine-indications': (54, (593, 593), None, typed_chart(CHARTS['epinephrine-indications'])),
    'resuscitation-effectiveness': (56, (1344, 1003), None, typed_chart(CHARTS['resuscitation-effectiveness'])),
    'sudan-resuscitation-flowchart': (57, (1078, 1491), None, typed_chart(CHARTS['sudan-resuscitation-flowchart'])),
    'kmc-positioning-checklist': (70, (1378, 1898), None,
        [FORMS['kmc-positioning-checklist'][k] for k in ('title', 'tag', 'brand')] + [x for it in FORMS['kmc-positioning-checklist']['items'] for x in (it['en'], it['ar'])]
        + FORMS['kmc-positioning-checklist']['logos'].split(' · ')),
    'signatures-preface': (2, (1685, 655), None, [x for p in SIGNATURES['signatures-preface']['people'] for x in [p['name']] + p['title']]),
    'stamp-child-health': (4, (314, 310), None, SIGNATURES['signatures-acknowledgement']['people'][1]['stamp']),
}


def norm(w):
    w = w.replace('ـ', '').replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ة', 'ه').replace('ى', 'ي')
    w = re.sub('[ً-ْ]', '', w)
    return re.sub(r'^[^\w%<>≥≤±+]+|[^\w%<>≥≤±+]+$', '', w.lower())


def words(lines):
    return [n for l in lines for n in (norm(w) for w in l.split()) if n]


def picture(pdf, page, size, tmp):
    """The picture of that size on the page, its transparency (soft mask) laid on white."""
    subprocess.run(['pdfimages', '-f', str(page), '-l', str(page), '-png', pdf, os.path.join(tmp, f'p{page}')], check=True)
    from PIL import Image
    files = sorted(glob.glob(os.path.join(tmp, f'p{page}-*.png')))
    for i, f in enumerate(files):
        im = Image.open(f)
        if im.size == size and im.mode != 'L':
            rgb = im.convert('RGB')
            nxt = Image.open(files[i + 1]) if i + 1 < len(files) else None
            if nxt is not None and nxt.size == size and nxt.mode == 'L':
                white = Image.new('RGB', size, 'white')
                white.paste(rgb, (0, 0), nxt)
                rgb = white
            return rgb
    raise SystemExit(f'no picture {size} on PDF page {page}')


def ocr(im, lang, tmp):
    """Words read from several versions of the picture (as is, grey, inverted for white-on-colour text, black and white)."""
    from PIL import Image, ImageOps
    big = im.resize((im.width * 2, im.height * 2), Image.LANCZOS)
    grey = ImageOps.autocontrast(big.convert('L'))
    red = ImageOps.autocontrast(big.getchannel('R'))   # orange and red boxes turn light, their dark text stays dark
    variants = [big, grey, ImageOps.invert(grey), grey.point(lambda v: 255 if v > 150 else 0), ImageOps.invert(grey).point(lambda v: 255 if v > 110 else 0),
                red, red.point(lambda v: 255 if v > 120 else 0)]
    lines = []
    for n, v in enumerate(variants):
        path = os.path.join(tmp, f'ocr{n}.png'); v.save(path)
        for psm in ('11', '6'):
            lines += subprocess.run(['tesseract', path, '-', '-l', lang, '--psm', psm], capture_output=True, text=True).stdout.split('\n')
    return lines


def close(w, pool):
    best = difflib.get_close_matches(w, pool, n=1, cutoff=0.75)
    return best[0] if best else None


if __name__ == '__main__':
    pdf = sys.argv[1]
    total_bad = 0
    with tempfile.TemporaryDirectory() as tmp:
        for pid, (page, size, crop, typed) in PICTURES.items():
            im = picture(pdf, page, size, tmp)
            seen = words(ocr(im, 'eng', tmp))
            if any(AR.search(t) for t in typed):
                seen += [w for w in words(ocr(im, 'ara', tmp)) if AR.search(w)]
            tw = words(typed)
            pool = collections.Counter(seen)
            exact = sum(1 for w in tw if pool[w])
            fuzzy, missing = [], []
            for w in tw:
                if pool[w]: continue
                c = close(w, list(pool))
                (fuzzy if c else missing).append(f'{w}~{c}' if c else w)
            typed_set = set(tw)
            extra = sorted({w for w in seen if w not in typed_set and len(w) > 2 and not close(w, list(typed_set)) and re.search('[a-z؀-ۿ]', w)})
            print(f'{pid} (PDF p.{page}): {len(tw)} typed words, {exact} read exactly, {len(fuzzy)} close, {len(missing)} not read')
            if fuzzy: print('   close (OCR misread a letter):', ', '.join(fuzzy))
            if missing: print('   NOT READ by OCR, look at the image:', ', '.join(missing))
            if extra: print('   OCR found, not typed (stamps, handwriting, noise?):', ', '.join(extra[:40]))
            total_bad += len(missing)
    print('typed words OCR could not find:', total_bad)
