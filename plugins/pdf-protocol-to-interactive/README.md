# PDF protocol to interactive (Claude skill)

Turns a PDF clinical protocol, chart booklet or guideline book (Arabic or English) into an interactive, searchable version that keeps the exact printed content and layout, verified word for word against the PDF.

Covers two tracks:
- **Chart booklets** (IMNCI/IMCI): assess | classify | treat tables, doses, counselling, follow-up, and a recording-form pop-up that circles the deciding signs on the chart.
- **Guideline books** (e.g. the Sudan National Neonatal Guidelines): chapters, tables, flowcharts with decision support, fillable forms, calculators, charts, search, offline.

## Install from GitHub (Claude Code)

```
/plugin marketplace add gussaay/child-health-course-monitor
```

```
/plugin install pdf-protocol-to-interactive@child-health-sudan
```

Or from a terminal:

```bash
claude plugin marketplace add gussaay/child-health-course-monitor
```

```bash
claude plugin install pdf-protocol-to-interactive@child-health-sudan
```

## Upload to another Claude account (claude.ai)

1. Download `pdf-protocol-to-interactive-skill.zip` (the folder `skills/pdf-protocol-to-interactive/` zipped, with `SKILL.md` at its top).
2. In claude.ai: Settings → Capabilities → Skills → Upload skill, and choose the zip.
3. Turn the skill on. Ask, for example: "Make this IMNCI chart booklet PDF interactive."

To build the zip yourself from this repository:

```bash
cd plugins/pdf-protocol-to-interactive/skills && zip -r pdf-protocol-to-interactive-skill.zip pdf-protocol-to-interactive
```

## Files

- `skills/pdf-protocol-to-interactive/SKILL.md`: the steps, checks and rules.
- `references/guideline-book.md`: the long-guideline pipeline and reader features.
- `references/child-health-app.md`: how to build it inside the child-health-course-monitor app.
