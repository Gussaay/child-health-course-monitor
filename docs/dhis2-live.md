# DHIS2 Live: Sudan DHIS2 (eSurv) in the app

A page in the app (module **DHIS2 Live**, address `/dhis2-live`) that reads Sudan
DHIS2 at `https://sd.hmis.site/esurv` when you press Load. Nothing is copied into
Firestore. By the programme's decision it is **in the app only**: the claude.ai
connector (`claudeMcp`) has no DHIS2 tools.

You pick a program, a state and dates. The page shows:

- **KPIs** for the line list: cases, facilities reporting, deaths and case fatality
  rate, blood culture done and positive, leading organism, low and very low birth
  weight, median birth weight, preterm, early-onset (first 72 hours), sex, and data
  completeness. Each finds its field by name (English or Arabic); one whose field is
  not in the program is left out, and the page lists the fields it used.
- Cases and deaths by month (by week for ranges up to two months), facilities with
  their case fatality rate, organisms, outcomes, causes of death, and completeness
  by field.
- The line list itself, counts by any column, and a CSV download.

Indicators use the records loaded. "Load all" fetches up to 5,000.

## Who and what

- **Federal managers and super users** only (by role, or by their advanced-features
  permission), or a role given `canUseDhis2: true` in `meta/roles`. The function
  `dhis2Live` checks this; the tile only follows it.
- **Patient name and file number never leave the function** (`functions/dhis2Privacy.js`).
  Rows keep only the program's known data elements that are not hidden, so a value
  whose field cannot be named is dropped too. Fields are hidden by name (name, file /
  record / registration / patient number, MRN, in English or Arabic; clinical names
  such as organism, antibiotic or facility stay). For a field the patterns miss, list
  its UID in the functions' environment variable `DHIS2_HIDDEN_DATA_ELEMENTS`
  (comma-separated). The page shows which fields were hidden.
- Only HTTP **GET** reaches DHIS2, and only five fixed reads (system info, programs,
  org units, one program's structure, events).

Code: `functions/dhis2Live.js` (callable), `functions/dhis2Connector.js` (credential
and access), `functions/dhis2Privacy.js`, `functions/dhis2Core.js` (DHIS2 reads),
`src/components/Dhis2LiveView.jsx`, `Dhis2KpiPanel.jsx`, `dhis2Kpis.js`, `dhis2Live.js`.

## Turning it on (once)

Until the credential exists the page says the connection is not set up. Deploying
needs nothing else.

1. In DHIS2, use a read-only user for this and, on DHIS2 2.37 or later, create a
   **personal access token** for it (Profile > Personal access tokens).
2. Google Cloud console, project `imnci-courses-monitor` > **Security > Secret
   Manager > Create secret**: name `DHIS2_PAT`, value the token. (Or, without a token,
   two secrets `DHIS2_USERNAME` and `DHIS2_PASSWORD`.)
3. Open the secret > **Permissions > Grant access**: principal
   `<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`, role **Secret Manager
   Secret Accessor**.
4. Open DHIS2 Live in the app. A changed token is picked up within ten minutes.

## Not tested yet

Tested against a fake DHIS2 only. Not yet tried against `sd.hmis.site` itself, whose
version is unknown here, or whether it accepts requests from Google Cloud's addresses.
