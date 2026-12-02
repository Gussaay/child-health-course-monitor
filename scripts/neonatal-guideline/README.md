# Sudan National Neonatal Guidelines → interactive (Protocols and Guidelines › Small & Sick Newborn)

Source: *Sudan National Neonatal Guidelines for managing Sick and Small Newborn 2026-2030*, first edition June 2026 (737-page PDF, not kept in the repository). Printed page = PDF page − 24.

1. `extract.py`: drafts a section's blocks from the PDF, using fonts for headings (navy 18 pt title, blue numbered sub-headings, bold headings) and indents for lists.
2. `build_sections.py`: applies the general clean-ups and each section's own corrections, which were checked against the page images. It adds the charts that the PDF prints as pictures (`charts.py`, typed from the image) and writes `src/components/guidelines/neonatal/content/<id>.json`.
3. `verify_text.py`: compares, word by word, every word the PDF prints on the section's pages with the built section. It must report 0 differences before release.

```
python3 -I scripts/neonatal-guideline/build_sections.py path/to/guidelines.pdf 1.1 1.2
python3 -I scripts/neonatal-guideline/verify_text.py path/to/guidelines.pdf
npx vitest run tests/neonatalGuideline.test.jsx
```

To add a section, add its page range and corrections to `SECTIONS`, and add any picture chart or flowchart to `charts.py`. Then build, verify, and add its checks to the test.

Built so far: 1.1 (pp. 2-18, with the chart on p. 17) and 1.2 (pp. 19-25). Neither section prints a form.
