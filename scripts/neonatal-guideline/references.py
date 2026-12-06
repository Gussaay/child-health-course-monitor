"""Links for the reference lists of the neonatal guideline.

Every reference list of the book (after a heading such as References,
Further reading, Suggested readings or Scientific references) is read from
the built sections (src/components/guidelines/neonatal/content/). The PDF
often breaks one citation over several list items, so the lines are joined
back into citations first. Each citation is then looked up:

  1. a web address printed in it          -> that address
  2. a DOI printed in it                  -> https://doi.org/<doi>, checked on Crossref
  3. a PubMed or PMC number printed in it -> PubMed / PMC
  4. otherwise its text is searched on Crossref, then PubMed and OpenAlex;
     a hit is kept only when its title is in the citation (most of the
     title's words, in the citation's words) and its year, where the
     citation gives one, matches.

The book's text is never changed: the app shows a link beside the citation.
A citation not found gets a search link instead (kind 'search': Google
Scholar, with PubMed and the WHO library in the app's pop-up), so every
reference can be followed; when its printed DOI opens a different work, the
link says so (wrongDoi) for the guideline team.
Writes src/components/guidelines/neonatal/referenceLinks.json:
  { section: { block id: { item: { url, kind, title, how } } } }
where item is the list item's path ("3", or "3.1" for a nested item; "" for
a paragraph) and the link goes on the last line of the citation. Also writes
references-report.tsv beside this script (every citation and what was found).

    python3 scripts/neonatal-guideline/references.py           # look up (cached)
    python3 scripts/neonatal-guideline/references.py --offline # only what is printed
"""
import glob
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CONTENT = os.path.join(ROOT, 'src/components/guidelines/neonatal/content')
OUT = os.path.join(ROOT, 'src/components/guidelines/neonatal/referenceLinks.json')
REPORT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'references-report.tsv')
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.references-cache.json')
OFFLINE = '--offline' in sys.argv

HEAD = re.compile(r'^(\d+(\.\d+)*\s*)?((updated\s+)?(scientific\s+)?references?|further\s+readings?|suggested\s+readings?|bibliography|reference\s+list)\b', re.I)
HEADINGS = ('h2', 'h3', 'h4')

# A line that starts a citation: numbered, an author list ("Volpe JJ.", "Jones KL,",
# "Leppig KA, et al."), or a body that writes guidelines.
AUTHOR = re.compile(r"^(\[?\d{1,3}[.)\]]\s+|[A-Z][A-Za-z'’\-]+(\s(van|de|der|von|el|al)\s?[A-Z][A-Za-z'’\-]+)?(\s[A-Z][a-z'’\-]+)?,?\s+[A-Z]{1,3}\b[.,]?|[A-Z][A-Za-z'’\-]+,\s+[A-Z]|[A-Z][a-z]+ et al\b)")
BODIES = re.compile(r'^(World Health Organi[sz]ation|WHO\b|UNICEF|American |National |Royal |Canadian |British |European |Cochrane|NICE\b|Centers for|Ministry|Federal|Queensland|Clinical practice|Guideline|Kliegman|Nelson|Cloherty|Avery|Fanaroff|Gomella|Neofax|Red Book|Harriet Lane)', re.I)
TERMINAL = re.compile(r'[.)\]\d]\s*$')


def plain(text):
    return re.sub(r'\s+', ' ', re.sub(r'\*\*?|__', '', text or '')).strip()


def fold(text):
    t = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()
    return re.findall(r'[a-z0-9]+', t)


# ---- Reading the lists -------------------------------------------------------------
def lines_of(section):
    """Every line of the section's reference lists: (block id, item path, text)."""
    out = []
    inside = False
    for b in section['blocks']:
        t = plain(b.get('text', '')) if isinstance(b.get('text'), str) else ''
        is_head = HEAD.match(re.sub(r'[^\w\s&.]', '', t)) and len(t) < 70
        if b['type'] in HEADINGS or (b['type'] == 'p' and is_head):
            inside = bool(is_head)
            continue
        if not inside:
            continue
        if b['type'] == 'ul':
            def walk(items, path):
                for i, it in enumerate(items):
                    p = f'{path}.{i}' if path else str(i)
                    out.append((b['id'], p, plain(it.get('text', ''))))
                    walk(it.get('items') or [], p)
            walk(b['items'], '')
        elif b['type'] == 'p':
            out.append((b['id'], '', t))
    return [x for x in out if x[2]]


def citations_of(lines):
    """Lines joined back into citations: [{ lines: [(block, item, text)], text }]."""
    groups = []
    for line in lines:
        text = line[2]
        prev = groups[-1]['lines'][-1][2] if groups else ''
        if not groups:
            new = True
        elif prev.endswith(('/', '-', '_', '=', '&', '?')) and re.search(r'https?://|www\.', prev):
            new = False                      # a web address carried on to the next line
        elif re.search(r'(,|\band|\bIn:|:)\s*$', prev):
            new = False                      # the line before ends on a comma, "and" or "In:"
        elif re.match(r'^([A-Z][A-Za-z]*\.?\s){1,6}(19|20)\d\d\b', text):
            new = False                      # a journal and its year: "Am J Med Genet. 2001;101:26."
        elif AUTHOR.match(text) or BODIES.match(text):
            new = True
        elif not TERMINAL.search(prev):
            new = False                      # the line before stops mid-sentence
        else:
            new = not re.match(r'^[a-z0-9(;:,]', text)
        if new:
            groups.append({'lines': [line]})
        else:
            groups[-1]['lines'].append(line)
    for g in groups:
        parts = [g['lines'][0][2]]
        for _, _, t in g['lines'][1:]:
            parts.append(t if re.search(r'[/\-_=&?]$', parts[-1]) and re.search(r'https?://|www\.', parts[-1]) else ' ' + t)
        g['text'] = ''.join(parts)
    return groups


# ---- Looking up ---------------------------------------------------------------------
def cache_load():
    try:
        return json.load(open(CACHE))
    except (OSError, ValueError):
        return {}


CACHED = cache_load()


def get_json(url):
    if url in CACHED:
        return CACHED[url]
    if OFFLINE:
        return None
    req = urllib.request.Request(url, headers={'User-Agent': 'neonatal-guideline-references/1.0 (reference linking)'})
    data = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                data = json.loads(r.read().decode('utf-8'))
            break
        except urllib.error.HTTPError as e:
            if e.code in (404, 400):
                data = {'_status': e.code}
                break
            time.sleep(2 + attempt * 3)
        except Exception:  # network trouble: try again
            time.sleep(2 + attempt * 3)
    CACHED[url] = data
    time.sleep(0.15)
    return data


STOP = set('the of and in a an for to on with by at from is are as or vs versus its their'.split())


def title_in(title, citation, authors=()):
    """The found title is this citation's: most of its words are in the citation,
    and a short title (under five words) also needs an author's surname in the
    citation, so that a generic title ("Patent Ductus Arteriosus") is not taken
    for another work with the same name."""
    tw = [w for w in fold(title) if w not in STOP]
    if len(tw) < 2:
        return False
    cw = set(fold(citation))
    hit = sum(1 for w in tw if w in cw)
    if hit / len(tw) < 0.85:
        return False
    if len(tw) >= 5:
        return True
    names = [w for a in authors for w in fold(a or '') if len(w) > 2]
    return any(n in cw for n in names)


def years_of(text):
    return set(re.findall(r'\b(19[5-9]\d|20[0-3]\d)\b', text))


def year_ok(year, citation):
    ys = years_of(citation)
    return not ys or not year or str(year) in ys or any(abs(int(y) - int(year)) <= 1 for y in ys)


def crossref_doi(doi):
    d = get_json('https://api.crossref.org/works/' + urllib.parse.quote(doi))
    if not d or d.get('_status'):
        return None
    m = d.get('message', {})
    return {'title': (m.get('title') or [''])[0], 'year': ((m.get('issued') or {}).get('date-parts') or [[None]])[0][0]}


def crossref_search(text):
    q = urllib.parse.urlencode({'query.bibliographic': text[:400], 'rows': 8, 'select': 'DOI,title,issued,type,container-title,author'})
    d = get_json('https://api.crossref.org/works?' + q)
    for it in ((d or {}).get('message') or {}).get('items', []):
        title = (it.get('title') or [''])[0]
        year = ((it.get('issued') or {}).get('date-parts') or [[None]])[0][0]
        authors = [a.get('family', '') for a in (it.get('author') or [])[:4]]
        if title and title_in(title, text, authors) and year_ok(year, text):
            return {'url': 'https://doi.org/' + it['DOI'], 'kind': 'doi', 'title': title, 'how': 'crossref search'}
    return None


def title_guesses(text):
    """The parts of a citation that may be its title: sentences of three or more
    words that are not the author list, longest first."""
    parts = [p.strip(' "“”') for p in re.split(r'\.\s+|\?\s+|"', text)]
    keep = [p for p in parts if len(fold(p)) >= 3 and not re.match(r'^([A-Z][A-Za-z\'’-]+\s[A-Z]{1,3},?\s*)+(et al)?$', p)]
    return sorted(keep, key=len, reverse=True)[:2]


def pubmed_summary(ids, text):
    s = get_json('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?' + urllib.parse.urlencode({'db': 'pubmed', 'id': ','.join(ids), 'retmode': 'json'}))
    res = (s or {}).get('result') or {}
    for pid in ids:
        r = res.get(pid) or {}
        t = r.get('title', '')
        year = (re.findall(r'\d{4}', r.get('pubdate', '')) or [None])[0]
        authors = [a.get('name', '').split(' ')[0] for a in (r.get('authors') or [])[:4]]
        if t and title_in(t, text, authors) and year_ok(year, text):
            return {'url': f'https://pubmed.ncbi.nlm.nih.gov/{pid}/', 'kind': 'pubmed', 'title': t.rstrip('.'), 'how': 'pubmed search'}
    return None


def pubmed_search(text):
    # PubMed's citation matcher takes a whole citation; then the title alone
    terms = [re.sub(r'[\[\]]', ' ', text[:300])] + [f'{t}[Title]' for t in title_guesses(text)]
    for term in terms:
        d = get_json('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?' + urllib.parse.urlencode({'db': 'pubmed', 'term': term, 'retmode': 'json', 'retmax': 3}))
        ids = ((d or {}).get('esearchresult') or {}).get('idlist') or []
        hit = ids and pubmed_summary(ids, text)
        if hit:
            return hit
    return None


def openalex_search(text):
    q = urllib.parse.urlencode({'search': re.sub(r'[,:;()]', ' ', text[:300]), 'per-page': 5, 'select': 'id,doi,title,publication_year,authorships'})
    d = get_json('https://api.openalex.org/works?' + q)
    for it in (d or {}).get('results', []) or []:
        title = it.get('title') or ''
        authors = [((a.get('author') or {}).get('display_name') or '').split(' ')[-1] for a in (it.get('authorships') or [])[:4]]
        if title and title_in(title, text, authors) and year_ok(it.get('publication_year'), text):
            url = it.get('doi') or it.get('id')
            return {'url': url, 'kind': 'doi' if it.get('doi') else 'openalex', 'title': title, 'how': 'openalex search'}
    return None


# Search hits that were checked by hand and are not the cited work (a book
# review, an encyclopedia entry, a comment on the guideline, another chapter).
REJECTED = {
    'https://doi.org/10.1542/neo.15-8-e325',          # McGrath, chapter 19 (1.2)
    'https://doi.org/10.1016/j.siny.2015.06.001',     # Fanaroff and Martin's chapters (1.2, 7.1): a review
    'https://doi.org/10.1007/978-1-349-95810-8_867',  # NICE (12.5): an encyclopedia entry
    'https://doi.org/10.1007/978-1-349-94186-5_836',  # NICE (12.5): another edition of it
    'https://doi.org/10.5005/jp/books/12785_144',     # Silverstone, CHD chest x-ray (2.15)
    'https://doi.org/10.1016/s2214-109x(15)00183-7',  # WHO preterm birth recommendations (2.8): a comment
    'https://doi.org/10.1097/pec.0b013e31820a261e',   # Gomella, Neonatology (4.1): a book review
    'https://doi.org/10.1007/3-211-32317-1_4',        # Wong 2022, reflux guidelines (5.2): an older chapter
}


DOI = re.compile(r'\b(10\.\d{4,9}/[^\s"<>]+)', re.I)
URL = re.compile(r'(https?://[^\s<>"]+|www\.[^\s<>"]+)')


def same_work(title, text):
    """Whether the title Crossref gives for a printed DOI is the work the
    citation names: its first four words, or at least half its words, are in
    the citation (a citation may shorten a long title). A few
    printed DOIs belong to another article; those are left for the search."""
    words = [w for w in fold(title) if len(w) > 3]
    cited = set(fold(text))
    return not words or set(words[:4]) <= cited or len(set(words) & cited) >= len(set(words)) / 2


# Printed web addresses that cannot be mended by rule.
URL_FIX = {
    'https://www.clinicalguidelines.scot.nhs.uk/Quality': 'https://www.clinicalguidelines.scot.nhs.uk/',
    'https://clinicalguidelines.scot.nhs.uk/ggc-paediatric-guidelines/ggc-paediatric-guidelines/neonatology/hypoglycaemia-term-infants-948/Thompson-Branch':
        'https://clinicalguidelines.scot.nhs.uk/ggc-paediatric-guidelines/ggc-paediatric-guidelines/neonatology/hypoglycaemia-term-infants-948/',
    'https://www.uptodate.com/contents/neonatal-shock-etiology-clinical-manifestations':
        'https://www.uptodate.com/contents/neonatal-shock-etiology-clinical-manifestations-and-evaluation',
}


def mend_urls(text):
    """Join web addresses the print broke over a line (after a hyphen, an
    underscore or an ampersand, or inside a query: "...&u sage_type=default"),
    and drop search-engine tracking ("&ved=...")."""
    text = re.sub(r'\s+', ' ', text)
    for _ in range(4):
        text = re.sub(r'(https?://[^\s<>"]*[-_~&=])\s(?=[\w%&?=.~-])', r'\1', text)
        text = re.sub(r'(https?://[^\s<>"]*\?[^\s<>"]*)\s(?=&?\w+=)', r'\1', text)
    text = re.sub(r'(https?://[^\s<>"]*?)\?VersionId=[^\s<>"]*', r'\1', text)
    return re.sub(r'(https?://[^\s<>"]*?)&(?:ved|usg)=[^\s<>"]*', r'\1', text)


WRONG_DOIS = {}  # citation text -> printed DOIs that open a different work


def search_link(text):
    flat = re.sub(r'\s+', ' ', mend_urls(text)).strip()
    query = re.sub(r'^\[?\d{1,3}[.)\]]\s+', '', flat)
    query = re.sub(r'\s*(https?://\S+|doi:?\s*\S+|PMID:?\s*\d+|PMCID:?\s*PMC\d+)', '', query, flags=re.I).strip()[:260]
    link = {'url': 'https://scholar.google.com/scholar?q=' + urllib.parse.quote(query), 'kind': 'search', 'title': '', 'how': 'search', 'query': query}
    if WRONG_DOIS.get(text):
        link['wrongDoi'] = sorted(WRONG_DOIS[text])[0]
    return link


def resolve(text):
    flat = mend_urls(text)
    wrong = set()
    m = DOI.search(flat.replace('doi: ', 'doi:').replace('doi:', ' '))
    if m:
        doi = m.group(1).rstrip('.,;)')
        meta = crossref_doi(doi)
        if OFFLINE or (meta and same_work(meta.get('title', ''), flat)):
            return {'url': 'https://doi.org/' + doi, 'kind': 'doi', 'title': (meta or {}).get('title', ''), 'how': 'printed DOI'}
        wrong.add(doi.lower())
        if not OFFLINE and meta:
            WRONG_DOIS.setdefault(text, set()).add(doi)
    m = re.search(r'\bPMCID:?\s*(PMC\d+)|\b(PMC\d{5,})', flat)
    if m:
        pmc = m.group(1) or m.group(2)
        return {'url': f'https://pmc.ncbi.nlm.nih.gov/articles/{pmc}/', 'kind': 'pmc', 'title': '', 'how': 'printed PMC number'}
    m = re.search(r'\bPMID:?\s*(\d{6,9})', flat)
    if m:
        return {'url': f'https://pubmed.ncbi.nlm.nih.gov/{m.group(1)}/', 'kind': 'pubmed', 'title': '', 'how': 'printed PubMed number'}
    for m in URL.finditer(flat):
        url = m.group(1).rstrip('.,;)')
        url = URL_FIX.get(url, url)
        if any(d in url.lower() for d in wrong):
            continue
        if url.startswith('www.'):
            url = 'https://' + url
        return {'url': url, 'kind': 'web', 'title': '', 'how': 'printed web address'}
    if len(fold(flat)) < 6:
        return None
    for search in (crossref_search, pubmed_search, openalex_search):
        hit = search(flat)
        if hit and hit['url'] not in REJECTED:
            return hit
    return None


def main():
    links = {}
    rows = []
    for path in sorted(glob.glob(os.path.join(CONTENT, '*.json'))):
        sid = os.path.basename(path)[:-5]
        section = json.load(open(path))
        for g in citations_of(lines_of(section)):
            hit = resolve(g['text'])
            block, item, _ = g['lines'][-1]
            rows.append([sid, block, item, str(len(g['lines'])), hit['how'] if hit else 'not found', hit['url'] if hit else '', (hit or {}).get('title', ''), g['text']])
            link = {k: hit[k] for k in ('url', 'kind', 'title', 'how')} if hit else search_link(g['text'])
            if len(g['lines']) > 1:  # printed over several lines: the whole citation, for the pop-up
                link['cite'] = re.sub(r'\s+', ' ', g['text']).strip()
            links.setdefault(sid, {}).setdefault(block, {})[item] = link
        json.dump(CACHED, open(CACHE, 'w'))
    json.dump(links, open(OUT, 'w'), ensure_ascii=False, indent=1, sort_keys=True)
    with open(REPORT, 'w') as f:
        f.write('section\tblock\titem\tlines\tfound by\turl\ttitle found\tcitation\n')
        for r in rows:
            f.write('\t'.join(x.replace('\t', ' ') for x in r) + '\n')
    found = sum(1 for r in rows if r[4] != 'not found')
    print(f'{len(rows)} citations, {found} linked, {len(rows) - found} not found')
    from collections import Counter
    print(Counter(r[4] for r in rows).most_common())


if __name__ == '__main__':
    main()
