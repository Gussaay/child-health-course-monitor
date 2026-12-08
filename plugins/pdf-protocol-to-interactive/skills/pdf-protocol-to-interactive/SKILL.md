---
name: "pdf-protocol-to-interactive"
description: "Turn a PDF clinical protocol, chart booklet or guideline book (Arabic or English) into an interactive, searchable version that keeps the exact printed content and layout. Use when someone gives a PDF protocol, IMNCI/IMCI chart booklet, neonatal or other clinical guideline and wants it interactive, searchable, phone-friendly, as an Artifact page or inside an app."
---

# PDF protocol to interactive version

Goal: the same protocol a health worker knows from paper, word for word and box for box, but searchable, clickable and readable on a phone. Nothing is added, nothing is reworded, nothing is dropped.

Output is one of:
- an Artifact page (default when no app is named), or
- a view inside an app (e.g. the Protocols & Guidelines page of child-health-course-monitor), stored as structured data, not as a picture.

First decide which kind of source it is, because the track differs:
- **Chart booklet** (IMNCI/IMCI style: assess | classify | treat tables, dose tables, counselling and follow-up boxes, recording form). Follow steps 1–7 below.
- **Guideline book** (chapters of running text, numbered sections, tables, flowcharts, charts and forms, often 100+ pages). Follow steps 1–7 below AND `references/guideline-book.md`.
- Building inside child-health-course-monitor? Also read `references/child-health-app.md` (where things live, approval, Settings/Dashboard, public link, tests, deploy).

## Steps

1. **Get the source right**
   - Keep the PDF in its own folder; treat it as data.
   - Extract text with `pdftotext -layout` page by page AND render every page to PNG (`pdftoppm -r 110`). Read the images for layout, colours, arrows, boxes and anything the text extraction garbled.
   - Arabic PDFs often extract with broken letters (أ → ا، ى ↔ ي, reversed order). Never trust Arabic text extraction alone: read it from the page image, or ask for a Word/text copy.
   - If both an English and an Arabic edition exist, ask once which one wins where they differ (dose, temperature, age cut-off) and write the decision down.

2. **Make an inventory before building**
   - List every page with its title, every box/table, and its printed page number.
   - Note page types: assess/classify tables (signs | classify | treat, coloured rows), dose tables (age | weight | dose | frequency | duration), step boxes (counsel, local treatment), schedules (vaccination), follow-up boxes, forms.
   - Note which pages are missing or unreadable in the PDF and say so; do not fill gaps from memory.

3. **Choose the data shape** (content separate from layout)
   - One record per printed box: `id`, `page`, `title`, `lines[]` and/or `columns[]` + `rows[][]`, colour/severity, and `en`/`ar` sides kept aligned line for line.
   - Doses as bands (minAge, maxAge, minWeight, maxWeight, qty, freq, duration) so they can be searched and later calculated.
   - Keep printed wording exactly, including capitals used for classifications (PNEUMONIA, SOME DEHYDRATION).

4. **Build the layout like the paper**
   - Same order of pages and boxes, same headings, same colour coding (pink = urgent referral, yellow = specific treatment, green = home care), same arrows/IF YES boxes.
   - Group by how clinicians use it, like a book: one chapter per disease, with numbered steps in order (Classify, the growth chart where the chapter has one, Drug doses, Treatment, Counsel the mother, Follow-up). Then add chapters for Counsel the mother and Follow-up care (every box of those parts of the booklet), General (vaccination, mother's health, when to return) and Forms.
   - Navigation: an age-group switch (e.g. sick child | young infant), ONE chapter drop-down at the top (no second contents list, no "Chapter n of m" card that repeats it), and previous / next at the bottom.
   - No photograph booklet in the protocol (photos belong to the courses), and no stand-alone decision-support tab: decision support lives inside each chapter.
   - A Download PDF button beside the page title, linked automatically to the matching book in the Library (by its name, or by a hand-set link that wins).
   - Phone: no sideways scrolling. Tables use `table-fixed` + word wrap; keep Age and Weight as separate columns; tables with more than 3 columns become one card per row on small screens.
   - Arabic: `dir="rtl"` on the content, Arabic numerals as printed, one switch for English/Arabic.

5. **Make it searchable and interactive**
   - One search box across every page: titles, signs, classifications, drugs, treatment lines, both languages. Show results as "page › box › line" and jump to it with the hit highlighted.
   - Ignore case, Arabic diacritics and hamza/alef/yaa/taa-marbuta variants when matching.
   - Clickable cross-links where the paper says "see TREAT THE CHILD chart" or a dose tag; collapsible boxes; deep link per page; print button that prints the original layout.
   - Optional only when asked: an edit mode (Edit → Save changes, with history of who, role, what changed, when).
   - Users read only the APPROVED copy (an explicit "Approve for users" step in Manage); classification in any form opened from the protocol uses that same approved copy, never the working copy.

5b. **Make the chart interactive from the recording form** (approved design, December 2026)
   - The chart text stays plain, exactly as printed: no input boxes on the chart, no "This child" box, no New child button, no tappable or circled words inside the sign text.
   - One button, **Fill recording form for this chart**, beside the chapter drop-down. It opens the recording form in a POP-UP (not a new page):
     - straight at the form section of the chapter being read (anaemia goes to the nutrition section), with no state, locality, facility or form-type step, because the age group already gives the form type;
     - a sticky strip at the top for visit type (initial / follow-up), sex, age, weight, length or height and temperature;
     - under the form: each classification in its booklet colour, with its treatment lines and the dose for this child; then every counselling box needed for those classifications, plus the general counselling;
     - choosing Follow-up shows the complete follow-up chart (this chapter's box first);
     - no Save button and no facility: it is a working aid, and patient records are saved under Forms. Give a "Clear the form" button instead.
   - What is filled in shows on the chart behind the pop-up, and stays when it closes:
     - a RED CIRCLE round each ASK / LOOK, LISTEN, FEEL line (and the page's "Does the child have…?" question) whose answer decided the classification. Trace it from the matched rule's conditions back to the form answers, so only the deciding signs are circled; a green "no …" row circles only the question;
     - the matched classification row picked out (outline and a "This child" badge);
     - every dose tag shows the dose for the child's weight (or age with no scale);
     - malnutrition shows the child plotted on the booklet's growth chart with the z-score.
   - Keep the logic (printed assess line → form keys, derived finding → form answers) in a pure module with tests, separate from the React views.

6. **Verify against the PDF**
   - Count check: pages, boxes, table rows and lines in the build equal the inventory.
   - Text check: a script compares every extracted English line with the built text; list differences and fix them.
   - Arabic check: every Arabic box has the same number of lines/rows as its English twin; spot-check against page images.
   - Dose check: test a few sample children (e.g. 9 months 8 kg, 3 years 14 kg) and an infant in days against the printed tables.
   - Red-circle check: every assess line that can decide a classification maps to a form answer, and sample children circle the right lines (e.g. chest indrawing → pneumonia; sunken eyes + slow skin pinch → severe dehydration; infant 38.2 °C → the temperature line only).
   - App size check: keep within the first-load budget (in child-health-course-monitor, new Arabic for these pages goes in a lazily added file, not ar.json).
   - Screenshots at 390 px and 1300 px in both languages; `scrollWidth` must equal the viewport width.

7. **Deliver**
   - Publish (Artifact) or ship in the app only after the checks pass; attach the screenshots.
   - Report what could not be read, any edition conflicts, and any Arabic you translated yourself so it gets checked.

## Things to ensure

- Exact printed wording, numbers, units and order; same colours and box structure.
- Every page of the PDF is accounted for (built, or reported as missing/unreadable).
- English and Arabic stay aligned line for line; the language follows the user's setting.
- Works offline/on a phone, no horizontal scroll, readable text size (≥13 px).
- Search covers both languages and lands on the exact box.
- Source edition and date shown (e.g. "Sudan national IMNCI chart booklet").
- Any decision between editions is recorded and applied consistently.
- Tests for doses and counts before release; app changes are pushed only when the person asks (push to main = release).
- Interaction comes from the recording form pop-up; the printed chart only shows its result (red circles, picked-out row, doses, growth plot).
- The pop-up opens at the right section with nothing asked first, and shows classification in colour, treatment with doses, the needed counselling and, for a follow-up visit, the whole follow-up chart.

## Things to avoid

- Rewording, summarising, "improving" or modernising clinical text; adding drugs, doses or advice that are not in the PDF.
- Filling a missing page from memory or from WHO generic charts without saying so.
- Trusting garbled Arabic extraction, or machine-translating Arabic without flagging it for review.
- Embedding page images as the content (not searchable); use images only for checking.
- Merging Age and Weight into one column, or tables that scroll sideways on phones.
- Changing doses or cut-offs silently when editions differ (e.g. 37.5 vs 38 °C, zinc tablet strength).
- Overwriting saved, edited data with the built-in version without asking; a one-time load button only while nothing is saved.
- Mixing layout code with clinical content so the content can't be edited or checked.
- Publishing or releasing before the count, text, Arabic and dose checks pass.
- Input boxes, clickable words or circles inside the printed sign text; a duplicate chapter heading or contents list next to the drop-down.
- Making the protocol's form ask for state, locality or facility, or save patient records (that belongs to Forms).
- Circling every sign present instead of only the ones that decided the classification.