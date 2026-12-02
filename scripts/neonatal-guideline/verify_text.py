"""Text check: every word the PDF prints on a section's pages against the
built section (content/<id>.json), in order. Lists every difference.

usage: python3 -I scripts/neonatal-guideline/verify_text.py PATH/TO/guidelines.pdf [SECTION ...]
Charts printed as pictures have no PDF text; they are checked by eye."""
import difflib, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_sections import SECTIONS, OFFSET, OUT  # noqa: E402


def pdf_words(pdf, first, last):
    words = []
    for p in range(first + OFFSET, last + OFFSET + 1):
        t = subprocess.run(['pdftotext', '-layout', '-f', str(p), '-l', str(p), pdf, '-'], capture_output=True, text=True).stdout
        for line in t.splitlines():
            if 'Sudan National Neonatal Guidelines' in line or re.fullmatch(r'\s{30,}\d+\s*', line):
                continue
            ws = re.sub('[\U000F0000-\U0010FFFF\uE000-\uF8FF]', '▪', line).split()
            # a list marker or list number starting the line is layout, not text
            while ws and (ws[0] in ('•', 'o', '▪') or re.fullmatch(r'\d{1,2}\.', ws[0])):
                ws = ws[1:]
            # a word broken at the end of a line is one word
            if ws and words and words[-1].endswith('-') and ws[0][:1].islower():
                words[-1] += ws.pop(0)
            words += ws
    return words


def built_words(sec):
    out = []
    def items(its):
        for it in its:
            out.extend(it['text'].replace('**', '').split()); items(it.get('items', []))
    for b in sec['blocks']:
        if b['type'] == 'ul': items(b['items'])
        elif b.get('text'): out.extend(b['text'].replace('**', '').split())
    return out


if __name__ == '__main__':
    pdf = sys.argv[1]
    bad = 0
    for sid in (sys.argv[2:] or list(SECTIONS)):
        first, last, _ = SECTIONS[sid]
        sec = json.load(open(os.path.join(OUT, f'{sid}.json'), encoding='utf-8'))
        a, b = pdf_words(pdf, first, last), built_words(sec)
        diffs = [op for op in difflib.SequenceMatcher(a=a, b=b, autojunk=False).get_opcodes() if op[0] != 'equal']
        print(f'{sid}: {len(a)} PDF words, {len(b)} built words, {len(diffs)} differences')
        for op, i1, i2, j1, j2 in diffs:
            print(f'   {op:7} PDF: {" ".join(a[max(0,i1-3):i2+3])!r}\n           app: {" ".join(b[max(0,j1-3):j2+3])!r}')
        bad += len(diffs)
    sys.exit(1 if bad else 0)
