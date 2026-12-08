# Guideline book track

For a long guideline (chapters of running text, numbered sections, tables, flowcharts, charts, forms). Worked example: the Sudan National Neonatal Guidelines for Sick and Small Newborn (737 pages, 13 chapters, 132 tables, 79 charts and flowcharts, 7 fillable forms), built in child-health-course-monitor under `scripts/neonatal-guideline/`.

## Pipeline (one section at a time)

1. **Page map.** Work out the offset between PDF page and printed page (e.g. printed = PDF − 24) and record it; every block keeps its printed page.
2. **Extract by structure, not by eye** (`extract.py`):
   - Headings from fonts: chapter title, numbered sub-headings, bold headings (size + colour + weight from `pdfplumber`/PyMuPDF chars).
   - Lists from indents and bullets.
   - Ruled tables from the table's own rulings: a row ends where a horizontal rule starts at the left border; columns at each thin vertical rule. Keep bold, merged cells and footnotes.
3. **Build with written corrections** (`build_sections.py`): general clean-ups (hyphenation, ligatures, sub/superscripts such as FiO₂, units) plus a per-section list of corrections, each checked against the page image. Output one JSON file per section (blocks: heading, paragraph, list, table, chart, form, picture, note).
4. **Pictures** (`pictures.py`): cut every raster picture from the page as printed. A chart drawn in the PDF itself, a form, or a side-by-side layout without rulings gets a hand-set REGION. Type every chart, infographic and flowchart from the picture line by line; a table printed as a picture is typed cell by cell and shown as a real table. Photos and X-rays stay pictures. Arabic inside pictures is read from the image.
5. **Verify pictures** (`verify_pictures.py`): OCR (tesseract `eng+ara`) every picture and list every typed word OCR could not find; check those by eye (curved stamp lettering, tiny captions).
6. **Verify text** (`verify_text.py`): read the PDF independently with `pdftotext`, compare running text in order and each table word for word with the built section. It must report `ALL MATCH` before release.
7. **Misprints stay as printed**; collect them in a misprint list for the guideline team instead of fixing them silently.
8. Tests per section: block counts, table counts, a few exact strings, every chart/form present.

## Reader features (phone first)

- Cover card (with the one Share button), start page, contents with chapter shortcuts and a filter; slim sticky top bar; "On this page", reading progress bar, back-to-top, previous/next and swipe.
- Search across the book: suggestions, results grouped by chapter, recent searches, symbol equivalence (FiO_2 = FiO2 = FiO₂), hit highlighted on arrival.
- Zoom in/out at the top, text size A-/A+, night mode; full-screen picture zoom with pinch.
- Bookmarks, recently viewed, quick charts row.
- Clickable cross-references ("see Table 3.2", "Section 5.1"), abbreviation meanings on tap, reference citations clickable with a summary pop-up and the website in a pop-up (open in full).
- Flowcharts: a decision-support tab that walks the printed flowchart one question at a time, using only the printed wording.
- Forms: fillable, dd/mm/yyyy dates, marked "learning only" unless the app stores records; print with the programme name and logo, PDF download, WhatsApp share.
- Calculators and plotters only where the book gives the rule or chart (e.g. fluids, drug doses, growth or bilirubin charts); show the source table next to the result.
- Offline: cache what has been seen automatically, plus one "download all" button.
- Deep link to every section, chapter and form; a public share link opens that exact place without sign-in.

## Managing the book

- Section editor for the guideline team; edits go to a working copy and users read only the approved copy (explicit Approve step, with history: who, role, what, when).
- Settings and a usage Dashboard for the guideline (time per chapter/section, searches, forms, shares), with a nightly summary.
