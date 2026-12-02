# Sudan National Neonatal Guidelines → interactive (Protocols and Guidelines › Small & Sick Newborn)

Source: *Sudan National Neonatal Guidelines for managing Sick and Small Newborn 2026-2030*, first edition June 2026 (737-page PDF, not kept in the repository). Printed page = PDF page − 24.

1. `extract.py`: drafts a section's blocks from the PDF, using fonts for headings (navy 18 pt title, blue numbered sub-headings, bold headings) and indents for lists.
   Ruled tables are read from the table's own rulings: a row ends where a ruling starts at the left border, and a column at each thin vertical rule. Bold is kept.
2. `build_sections.py`: applies the general clean-ups and each section's own corrections, which were checked against the page images. It places the charts and forms that the PDF prints as pictures where the page has them (`charts.py`, `forms.py`, typed from the image, Arabic read from the image; their photos and drawings are in `public/neonatal-guideline/`) and writes `src/components/guidelines/neonatal/content/<id>.json`.
3. `verify_text.py`: compares every word the PDF prints on the section's pages with the built section, reading the PDF independently with pdftotext. Running text is compared in order and each table word for word. It must report `ALL MATCH` before release.

```
python3 -I scripts/neonatal-guideline/build_sections.py path/to/guidelines.pdf 1.1 1.2
python3 -I scripts/neonatal-guideline/verify_text.py path/to/guidelines.pdf
npx vitest run tests/neonatalGuideline.test.jsx
```

To add a section, add its page range and corrections to `SECTIONS`, and add any picture chart or flowchart to `charts.py`. Then build, verify, and add its checks to the test.

Built so far: all of Chapter 1, sections 1.1-1.6 (pp. 2-55), with 9 tables, 5 charts (levels of care; the thumb position drawing; epinephrine indications; resuscitation effectiveness; the Sudan Neonatal Resuscitation Flowchart) and 1 form (KMC positioning checklist, fillable).
