"""Spelling and wording corrections to the printed book, approved for the app.

The book (first edition, June 2026) is otherwise shown exactly as printed. These
corrections fix spelling, typing and wording only: no dose, value, target or
instruction is changed. Where the printed value itself is unclear (for example
"85%-85%", "50ses", "every & hours", "Section 4.5.20"), the text stays as
printed for the guideline committee to decide.

Each entry: (section id, printed page, as printed, corrected). "As printed" is
an exact piece of the built text; it is replaced in every place the section
shows it (text, table cells, chart text, titles, form labels), but never in
`pdfText`, which keeps what the PDF itself prints, for verify_text.py.

apply(sec) is run by build_sections.py after a section is built, and
`python3 -I errata.py` applies the list to the built sections in place.
verify_text.py makes the same corrections to the words it reads from the PDF
before comparing, so it still reports ALL MATCH.
"""
import glob, json, os

DUP = 'printed twice: '   # a list line printed twice in a row: shown once

ERRATA = [
    # ---- front matter
    ('cover', 'ii', 'Declaimer', 'Disclaimer'),
    ('forward', 'iv', 'Forward', 'Foreword'),
    ('contributors', 'xiv', 'Midical City', 'Medical City'),
    # ---- Chapter 1
    ('1.1', 4, 'billirubin', 'bilirubin'),
    ('1.2', 23, 'Macgill', 'Magill'),
    ('1.3', 26, 'INITIAL ASSESMENT', 'INITIAL ASSESSMENT'),
    ('1.3', 33, 'follow with a 3nd flush NK', 'follow with a 3 ml flush NS'),
    ('1.3', 33, 'If HR remains±60/min', 'If HR remains <60/min'),
    ('1.3', 33, 'Gesping or apnona', 'Gasping or apnoea'),
    ('1.3', 33, 'remove wet liven', 'remove wet linen'),
    ('1.3', 33, 'larnygeal', 'laryngeal'),
    ('1.3', 33, 'normoglyceamia', 'normoglycaemia'),
    ('1.3', 33, 'ventitation', 'ventilation'),
    # ---- Chapter 2
    ('2.6', 88, 'fontannel', 'fontanelle'),
    ('2.7', 101, 'intravenouse', 'intravenous'),
    ('2.8', 118, 'Refere to', 'Refer to'),
    ('2.10', 141, 'Airway obstructio ', 'Airway obstruction '),
    ('2.10', 141, '**Airway obstructio**', '**Airway obstruction**'),
    ('2.10', 141, 'Surfactant deactivati ', 'Surfactant deactivation '),
    ('2.10', 141, '**Surfactant deactivati**', '**Surfactant deactivation**'),
    # ---- Chapter 3
    ('3.1', 177, 'Inotrops', 'Inotropes'),
    ('3.1', 180, 'Summery', 'Summary'),
    ('3.3', 192, 'Maintain alrway, breathing, an circulation', 'Maintain airway, breathing, and circulation'),
    ('3.3', 192, 'emplric', 'empiric'),
    ('3.3', 192, 'ambiotics', 'antibiotics'),
    ('3.3', 192, 'antiblotics', 'antibiotics'),
    ('3.3', 192, 'vasopre-sors if neeale', 'vasopressors if needed'),
    ('3.3', 192, 'urine outpot', 'urine output'),
    ('3.3', 192, 'intoropes', 'inotropes'),
    ('3.3', 192, 'reonatal', 'neonatal'),
    ('3.3', 192, 'improvenet', 'improvement'),
    ('3.3', 192, 'intorepe (e.g). clopamine', 'inotrope (e.g. dopamine'),
    ('3.3', 192, 'cardlac', 'cardiac'),
    ('3.3', 192, 'Givc Hydrocortisone 1 mg/kg 1V', 'Give Hydrocortisone 1 mg/kg IV'),
    ('3.3', 192, 'identify infec.', 'identify infection.'),
    ('3.4', 200, 'TACHYARRHYTHIIA', 'TACHYARRHYTHMIA'),
    # ---- Chapter 4
    ('4.1', 205, '½NS = Quarter', '¼NS = Quarter'),
    ('4.1', 205, '½NS = One-Fifth', '⅕NS = One-Fifth'),
    ('4.2', 212, 'Start of Breadfeeding', 'Start of Breastfeeding'),
    ('4.2', 212, 'first hor hour', 'first hour'),
    ('4.2', 212, 'skin-to-stin', 'skin-to-skin'),
    ('4.2', 212, 'antibiodes', 'antibodies'),
    ('4.2', 212, 'nutritents', 'nutrients'),
    ('4.3', 219, 'breasfeeding', 'breastfeeding'),
    ('4.5', 240, 'refere to', 'refer to'),
    ('4.5', 241, 'labeled C kept', 'labeled & kept'),
    # the sections the book has for these (4.5.12 Feeding Intolerance, 4.5.13 its management, 5.1 NEC)
    ('4.5', 252, 'See Section 4.5.20 for', 'See Sections 4.5.12–4.5.13 for'),
    ('4.5', 252, 'Section 4.5.21 for signs of NEC', 'Section 5.1 for signs of NEC'),
    ('4.5', 241, '22, 24, 26 C 30 kcal/oz', '22, 24, 26 & 30 kcal/oz'),
    ('4.9', 267, '30mintues asses urine', '30 minutes, assess urine'),
    ('4.9', 271, 'GFR= Hight (cm)', 'GFR= Height (cm)'),
    ('4.9', 273, 'neonatal acuted kidney', 'neonatal acute kidney'),
    ('4.9', 273, 'A report form the NIDDK', 'A report from the NIDDK'),
    # ---- Chapter 5
    ('5.1', 276, 'metronidazol"', 'metronidazole"'),
    ('5.4', 298, 'mmoll/L', 'mmol/L'),
    ('5.4', 298, 'Hypeglycaemia', 'Hyperglycaemia'),
    ('5.4', 298, 'August2025', 'August 2025'),
    ('5.9', 324, 'fallure', 'failure'),
    ('5.9', 324, 'hepatifis', 'hepatitis'),
    # ---- Chapter 6
    ('6.2', 338, 'Umbilical Venos', 'Umbilical Venous'),
    ('6.7', 365, 'PLATLET', 'PLATELET'),
    ('6.9', 381, 'organ threating', 'organ threatening'),
    # ---- Chapter 7
    ('7.3', 417, 'THERAPUTIC', 'THERAPEUTIC'),
    ('7.4', 432, 'gastrochisis', 'gastroschisis'),
    ('7.4', 445, 'Fentannyl', 'Fentanyl'),
    ('7.4', 445, 'Medazolam', 'Midazolam'),
    # ---- Chapter 8
    ('8.1', 453, 'Capillry', 'Capillary'),
    ('8.1', 453, 'Abnoraml', 'Abnormal'),
    ('8.2', 461, 'INTERVENTTION', 'INTERVENTION'),
    # ---- Chapter 9
    ('9.7', 508, '"Cefotaxim"', '"Cefotaxime"'),
    ('9.7', 508, 'compeletion', 'completion'),
    ('9.8', 514, 'therefor dose', 'therefore dose'),
    ('9.14', 543, 'breastheeding', 'breastfeeding'),
    # ---- Chapter 10
    ('10.2', 559, 'In-situe', 'In-situ'),
    ('10.2', 566, 'american acsdemy', 'american academy'),
    # ---- Chapter 11
    ('11.6', 594, 'Hirschsprung’s s Disease', 'Hirschsprung’s Disease'),
    ('11.6', 594, DUP + '- IV fluids + TPN', '- IV fluids + TPN'),   # the same line printed twice in a row
    ('11.8', 601, 'GASTROSCHESIS', 'GASTROSCHISIS'),
    # ---- Chapter 12
    ('12.2', 635, 'hypotoniaa', 'hypotonia'),
    ('12.3', 656, 'guiodelines', 'guidelines'),
    ('12.3', 656, 'Wison GN', 'Wilson GN'),
    ('12.4', 657, 'Staph aures', 'Staph aureus'),
    # ---- Chapter 13
    ('13.1', 685, 'touching the the incubator', 'touching the incubator'),
    ('13.5', 704, 'SpO_2', 'SpO₂'),
    ('13.5', 704, '\\%', '%'),
    ('13.6', 704, 'FiO_2', 'FiO₂'),
    ('13.6', 704, 'PaO_2', 'PaO₂'),
    ('13.6', 704, 'PaCO_2', 'PaCO₂'),
    ('13.6', 704, 'SpO_2', 'SpO₂'),
    ('13.6', 704, 'cmH_2O', 'cmH₂O'),
    ('13.6', 704, '\\ cm\\ H_2O', ' cmH₂O'),
    ('13.6', 712, 'back to NPCAP', 'back to NPCPAP'),
]

SKIP = ('pdfText', 'id', 'src', 'image', 'file', 'kind', 'type', 'group', 'style', 'region')


def _walk(x, fn):
    if isinstance(x, str):
        return fn(x)
    if isinstance(x, list):
        return [_walk(y, fn) for y in x]
    if isinstance(x, dict):
        return {k: (v if k in SKIP or k == 'corrections' else _walk(v, fn)) for k, v in x.items()}
    return x


def _raw(s):
    """JSON fragments in a list entry (a quote marks a whole value) → plain text."""
    return s.strip('"')


def apply(sec):
    """The section with its corrections made, and the list of them in sec['corrections']."""
    done = []
    out = sec
    for sid, page, was, now in ERRATA:
        if sid != sec['id']:
            continue
        if was.startswith(DUP):
            line = was[len(DUP):]
            n = [0]
            def dedup(x, line=line, n=n):
                if isinstance(x, list):
                    out2 = []
                    for y in x:
                        if y == line and out2 and out2[-1] == line: n[0] += 1; continue
                        out2.append(dedup(y))
                    return out2
                if isinstance(x, dict):
                    return {k: (v if k in SKIP or k == 'corrections' else dedup(v)) for k, v in x.items()}
                return x
            out = dedup(out)
            if n[0]:
                t = line.lstrip('- ')
                done.append({'page': page, 'printed': f'“{t}” printed twice', 'corrected': f'“{t}” once'})
            continue
        if was.startswith('"') and was.endswith('"'):   # a whole value only
            a, b = _raw(was), _raw(now)
            n = [0]
            def fn(s, a=a, b=b, n=n):
                if s == a: n[0] += 1; return b
                return s
        elif was.endswith('"'):   # at the end of a value
            a, b = _raw(was), _raw(now)
            n = [0]
            def fn(s, a=a, b=b, n=n):
                if s.endswith(a): n[0] += 1; return s[:-len(a)] + b
                return s
        else:
            n = [0]
            def fn(s, a=was, b=now, n=n):
                if a in s: n[0] += s.count(a); return s.replace(a, b)
                return s
        out = _walk(out, fn)
        if n[0]:
            done.append({'page': page, 'printed': _raw(was).strip(), 'corrected': _raw(now).strip()})
    if done or 'corrections' in out:
        out = dict(out)
        seen, uniq = set(), []
        for d in (out.get('corrections') or []) + done:
            k = (d['printed'], d['corrected'])
            if k not in seen: seen.add(k); uniq.append(d)
        out['corrections'] = uniq
    return out


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    out_dir = os.path.join(here, '..', '..', 'src', 'components', 'guidelines', 'neonatal', 'content')
    total = 0
    for f in sorted(glob.glob(os.path.join(out_dir, '*.json'))):
        sec = json.load(open(f, encoding='utf-8'))
        new = apply(sec)
        if new != sec:
            with open(f, 'w', encoding='utf-8') as fh:
                json.dump(new, fh, ensure_ascii=False, indent=1)
                fh.write('\n')
        n = len(new.get('corrections', []))
        total += n
        if n: print(sec['id'], n, 'corrections')
    wanted = {(s, w) for s, _, w, _ in ERRATA}
    found = set()
    for f in glob.glob(os.path.join(out_dir, '*.json')):
        sec = json.load(open(f, encoding='utf-8'))
        for d in sec.get('corrections', []):
            for s, _, w, n in ERRATA:
                if s == sec['id'] and ((w.startswith(DUP) and d['printed'].endswith('printed twice') and w[len(DUP):].lstrip('- ') in d['printed'])
                                       or (_raw(w).strip() == d['printed'] and _raw(n).strip() == d['corrected'])):
                    found.add((s, w))
    for s, w in sorted(wanted - found):
        print('NOT FOUND', s, repr(w))
    print(total, 'corrections in all')
