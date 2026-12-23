# DHIS2 Live: Sudan DHIS2 (eSurv) in the app

A page in the app (module **DHIS2 Live**, address `/dhis2-live`) that reads Sudan
DHIS2 at `https://sd.hmis.site/esurv` when you press Load. Nothing is copied into
Firestore.

Claude can read it too, in the app's chat panel and on the claude.ai connector
(`claudeMcp`), for the same people (federal managers and super users) and with
the same reads and the same hidden fields (`functions/dhis2Claude.js`). Its tools:
`dhis2_registers`, `dhis2_places`, `dhis2_register_fields`, `dhis2_count` (counts by
state, locality, facility or a field, with no records moved) and `dhis2_records`.
Other people are not offered these tools at all.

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

Until a DHIS2 credential is saved, the page says the connection is not set up.

1. In eSurv, sign in as a read-only DHIS2 user, open **Edit profile > Personal
   access tokens > Generate new token**, choose **Server/script context**, tick
   **GET** only, leave IP addresses and referrers empty, and copy the token
   (`d2p_…` on newer DHIS2, `d2pat_…` on 2.37 to 2.40; shown once). On DHIS2 older than 2.37, use that user's username and
   password instead.
2. In the app, a **super user** opens **DHIS2 Live** and pastes it in the
   **DHIS2 connection** box, then **Check and save**. The function checks it with
   eSurv first, so a wrong one never replaces a working one, then keeps it in
   `serverSecrets/dhis2`, which `firestore.rules` closes to every client and the AI
   tools never list. It is never shown again; **Replace token** swaps it.

Google Secret Manager (`DHIS2_PAT`, or `DHIS2_USERNAME` and `DHIS2_PASSWORD`,
with "Secret Manager Secret Accessor" for the functions' service account) still
works as a fallback when nothing is saved from the app.

## Not tested yet

Tested against a fake DHIS2 only. Not yet tried against `sd.hmis.site` itself, whose
version is unknown here, or whether it accepts requests from Google Cloud's addresses.
