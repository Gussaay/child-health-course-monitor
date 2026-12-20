# Sudan DHIS2 (eSurv) tools on the claude.ai connector

The connector the team already adds in claude.ai (`/mcp`, function `claudeMcp`)
also offers ten **read-only** tools for the Sudan DHIS2 instance at
`https://sd.hmis.site/esurv`. There is no second connector and no second sign-in.

| Tool | What it reads |
|---|---|
| `dhis2_system_info` | Version, and when analytics tables were last generated |
| `dhis2_search_metadata` | Data elements, indicators, org units, programs, data sets… by name, to get UIDs |
| `dhis2_get_metadata` | One metadata object by UID |
| `dhis2_get_program_structure` | A program's stages, data elements and options |
| `dhis2_analytics` | Aggregate values by period and org unit (as in pivot tables) |
| `dhis2_event_line_list` | One row per event, e.g. each neonatal death or sepsis case |
| `dhis2_event_counts` | Event counts grouped by columns, e.g. deaths by cause and state |
| `dhis2_get_events` | Events as stored now (not waiting for analytics); 2.30 to 2.42 |
| `dhis2_data_values` | Raw values of a data set, e.g. the monthly NCU report |
| `dhis2_api_get` | Any other GET under `/api` on that server |

The app also has a **DHIS2 Live** page (module tile, super users only for now): pick a
program, a state and dates, and it shows the case list, counts by any column and a
CSV download, read from eSurv when you press Load (`functions/dhis2Live.js`,
`src/components/Dhis2LiveView.jsx`). Nothing is copied into Firestore.

Code: `functions/dhis2Core.js` (the tools, no Firebase), `functions/dhis2Connector.js`
(credential and who may use them), tests in `tests/dhis2Core.test.js`.

## Safety

- Only HTTP **GET** is sent, and only to the DHIS2 server: full URLs, `..` and
  encoded slashes are refused.
- DHIS2 is read with **one shared DHIS2 account**. Who may use it:
  - the Claude tools: **every staff account** (any role in `STAFF_ROLES`). Plain
    sign-up accounts do not see them, because anyone can sign up;
  - the **DHIS2 Live** page: **super users only** for now, or a role given
    `canUseDhis2: true` in `meta/roles`.
- Event data can hold personal details. Give the DHIS2 account the least access
  that does the job, ideally a dedicated read-only user.

## Turning it on (once)

Until the credential exists, the tools answer "not set up yet" and the rest of the
connector works as before. Deploying needs nothing else.

1. In DHIS2, make a read-only user for this (or use an existing one) and, on DHIS2
   2.37 or later, create a **personal access token** for it (Profile > Personal
   access tokens; allow it from any IP).
2. In Google Cloud console for project `imnci-courses-monitor`, open
   **Security > Secret Manager > Create secret**:
   - name `DHIS2_PAT`, value the token. Or, without a token, two secrets
     `DHIS2_USERNAME` and `DHIS2_PASSWORD`.
3. Open the new secret > **Permissions > Grant access**, principal
   `<PROJECT_NUMBER>-compute@developer.gserviceaccount.com` (the functions' account),
   role **Secret Manager Secret Accessor**.
4. Open DHIS2 Live in the app to check it connects. In claude.ai, open the connector and ask a question about DHIS2. If the tools do
   not show, disconnect and connect the connector again so claude.ai reloads its list.

The value is read at run time and cached for ten minutes, so a changed token is
picked up within ten minutes without a deploy.

## Not tested yet

The tests run against a fake DHIS2. Not yet tried against `sd.hmis.site` itself,
whose version is unknown here, and whether that server accepts requests from
Google Cloud's addresses.
