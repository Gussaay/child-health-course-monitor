# Sudan National Neonatal Guidelines → interactive (Protocols and Guidelines › Small & Sick Newborn)

Source: *Sudan National Neonatal Guidelines for managing Sick and Small Newborn 2026-2030*, first edition June 2026 (737-page PDF, not kept in the repository). Printed page = PDF page − 24.

1. `extract.py`: drafts a section's blocks from the PDF, using fonts for headings (navy 18 pt title, blue numbered sub-headings, bold headings) and indents for lists.
   Ruled tables are read from the table's own rulings: a row ends where a ruling starts at the left border, and a column at each thin vertical rule. Bold is kept.
2. `build_sections.py`: applies the general clean-ups and each section's own corrections, which were checked against the page images. It places the charts and forms that the PDF prints as pictures where the page has them (`charts.py`, `forms.py`, typed from the image, Arabic read from the image; their photos and drawings are in `public/neonatal-guideline/`) and writes `src/components/guidelines/neonatal/content/<id>.json`.
3. `verify_pictures.py`: reads the words printed inside every picture with OCR (tesseract, English and Arabic). This covers the charts, flowcharts, checklist, signatures, stamp and logos. It compares them with what was typed for that picture and lists every typed word OCR could not find, for checking against the page image. As of the Chapter 1 release, it finds all typed words except the curved stamp lettering and one tiny logo caption, which were checked by eye.
4. `verify_text.py`: compares every word the PDF prints on the section's pages with the built section, reading the PDF independently with pdftotext. Running text is compared in order and each table word for word. It must report `ALL MATCH` before release.

```
python3 -I scripts/neonatal-guideline/build_sections.py path/to/guidelines.pdf
python3 -I scripts/neonatal-guideline/verify_pictures.py path/to/guidelines.pdf
python3 -I scripts/neonatal-guideline/verify_text.py path/to/guidelines.pdf
npx vitest run tests/neonatalGuideline.test.jsx
```

To add a section, add its page range and corrections to `SECTIONS`, and add any picture chart or flowchart to `charts.py`. Then build, verify, and add its checks to the test.

Built so far: the front matter (cover and Declaimer, Preface, Forward, Acknowledgement, Editorial committee, Contributors, Chapter and Section authors, Abbreviations; pp. ii-vi and xii-xxv, with the signatures and stamp as pictures; the printed contents, vii-xi, is the app's contents page) and all of Chapter 1, sections 1.1-1.6 (pp. 2-55), with 9 tables, 5 charts (levels of care; the thumb position drawing; epinephrine indications; resuscitation effectiveness; the Sudan Neonatal Resuscitation Flowchart) and 1 form (KMC positioning checklist, fillable).
