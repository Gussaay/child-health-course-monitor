# Building inside child-health-course-monitor

Repository: https://github.com/gussaay/child-health-course-monitor (React + Vite + Firebase).

## Where things live

- Page: Protocols & Guidelines, `src/components/guidelines/` (`ProtocolsGuidelines.jsx`, `guidelinesModel.js` for the URL/place, `guidelineCatalog.js` for which guideline belongs to which division).
- Chart booklet (IMNCI): `ImnciInteractive.jsx`, `ImnciForms.jsx`, `RecordFormPopup.jsx`, `chartMarks.js` (red circles), data in Firestore `imnciProtocols`.
- Guideline book (neonatal): `src/components/guidelines/neonatal/` (reader, search, charts, forms, calculators, plotters, offline), content JSON in `neonatal/content/`, pictures in `public/neonatal-guideline/`, build scripts in `scripts/neonatal-guideline/`.
- New Arabic for these pages goes in a lazily loaded file, not `ar.json` (first-load budget).

## Rules every guideline must follow

- Users read only approved copies (`approved_…` / `ng_approved_…` documents); the working copy is for Manage.
- Every guideline gets the same system: Settings, Dashboard and usage tracking (`guidelineTracking.js`: `trackGuideline`, topic changes), not only the neonatal one.
- Public link `/protocols-guidelines?div=…&sec=…` opens the exact place without sign-in; `firestore.rules` lets anonymous users get/list approved copies only. A signed-in user on the same link lands on the same place, not on the home page.
- Patient records are saved under Forms only; forms opened from a protocol are working aids.

## Checks before release

```
npx vitest run
npm run test:rules
npm run lint
```

Add tests for: counts per section, doses for sample children, red-circle mapping, deep links (`tests/qrAppLinks.test.js`), Settings/Dashboard for every guideline (`tests/guidelineCatalog.test.js`), anonymous approved-only reads (`tests/rules/firestore.rules.test.js`).

## Release

Work on a feature branch; push to `main` only when the person asks (main deploys the web app and the APK). Firestore rules changes need their own rules deploy.
