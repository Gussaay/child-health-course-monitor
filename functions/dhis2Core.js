// functions/dhis2Core.js
//
// Read-only DHIS2 tools for the MCP connector (Sudan HMIS / eSurv).
//
// Pure: no Firebase here, so the tests can run it with a fake fetch. Where the
// credential comes from and who may call these lives in dhis2Connector.js.
//
// Only HTTP GET is ever sent, and only to the configured DHIS2 server: a path
// that tries to name another host or climb out of /api is refused.

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const MAX_CHARS = 120000;

const METADATA_TYPES = [
  "dataElements", "dataElementGroups", "indicators", "indicatorGroups", "programIndicators",
  "organisationUnits", "organisationUnitLevels", "organisationUnitGroups", "organisationUnitGroupSets",
  "programs", "programStages", "programRules", "trackedEntityTypes", "trackedEntityAttributes",
  "dataSets", "categoryCombos", "categories", "categoryOptions", "categoryOptionCombos",
  "optionSets", "options", "legendSets", "periodTypes",
  "visualizations", "eventVisualizations", "eventReports", "maps", "dashboards",
];

// ============================================================================
// The client
// ============================================================================

function normalizeApiPath(path) {
  if (typeof path !== "string" || !path.trim()) throw invalid("path is required");
  let p = path.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith("//")) throw invalid("Only paths on the configured DHIS2 server are allowed, not full URLs.");
  if (p.includes("..") || p.includes("\\") || /%2e|%2f|%5c/i.test(p)) throw invalid("Path traversal is not allowed.");
  if (p.includes("?") || p.includes("#")) throw invalid("Put query parameters in `params`, not in the path.");
  p = p.replace(/^\/+/, "");
  if (!p.startsWith("api/")) p = `api/${p}`;
  return `/${p}`;
}

function invalid(message) {
  const err = new Error(message);
  err.code = "invalid-argument";
  return err;
}

/** credential: { pat } or { username, password } */
function authHeaderFor(credential) {
  if (credential?.pat) return `ApiToken ${credential.pat}`;
  if (credential?.username && credential?.password) {
    return `Basic ${Buffer.from(`${credential.username}:${credential.password}`).toString("base64")}`;
  }
  throw new Error("The DHIS2 connection has no credential yet.");
}

function createClient({ baseUrl, credential, fetchImpl = globalThis.fetch, timeoutMs = 60000 }) {
  const base = String(baseUrl).replace(/\/+$/, "");
  const authorization = authHeaderFor(credential);

  async function get(path, params = {}) {
    const url = new URL(base + normalizeApiPath(path));
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value === undefined || value === null || value === "") return;
      if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, String(v)));
      else url.searchParams.append(key, String(value));
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetchImpl(url, {
        method: "GET",
        headers: { Authorization: authorization, Accept: "application/json" },
        // A redirect is almost always DHIS2 sending us to its login page.
        redirect: "manual",
        signal: controller.signal,
      });
    } catch (e) {
      if (e.name === "AbortError") throw new Error(`DHIS2 did not answer within ${timeoutMs / 1000} seconds.`);
      throw new Error(`Could not reach DHIS2: ${e.message}`);
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      throw new Error("DHIS2 redirected the request, usually to its login page: the stored DHIS2 credential is not accepted.");
    }
    const text = await res.text();
    if (!res.ok) {
      let message = text.slice(0, 500);
      try { message = JSON.parse(text).message || message; } catch { /* not JSON */ }
      const hint = res.status === 401 ? " (the stored DHIS2 credential is not accepted)"
        : res.status === 403 ? " (the DHIS2 account lacks access to this)" : "";
      throw new Error(`DHIS2 returned ${res.status}: ${message}${hint}`);
    }
    const type = (res.headers.get && res.headers.get("content-type")) || "";
    if (!type.includes("json")) {
      if (/<html/i.test(text)) throw new Error("DHIS2 answered with a web page instead of data, usually its login page: the stored DHIS2 credential is not accepted.");
      return text;
    }
    return JSON.parse(text);
  }

  return { get, baseUrl: base };
}

// ============================================================================
// Shaping answers
// ============================================================================

/** An analytics grid (headers/rows/metaData) as objects, with names next to ids. */
function gridToRows(grid) {
  const headers = grid.headers || [];
  const items = (grid.metaData && grid.metaData.items) || {};
  const rows = (grid.rows || []).map((row) => {
    const obj = {};
    headers.forEach((h, i) => {
      const value = row[i];
      const key = h.column || h.name;
      const name = items[value] && items[value].name;
      if (h.meta && name !== undefined && name !== value) {
        obj[key] = name;
        obj[`${key} id`] = value;
      } else {
        obj[key] = value;
      }
    });
    return obj;
  });
  const out = { columns: headers.map((h) => h.column || h.name), rows };
  if (grid.height !== undefined) out.rowCount = grid.height;
  if (grid.metaData && grid.metaData.pager) out.pager = grid.metaData.pager;
  if (rows.length === 0) {
    out.note = "No data for this selection. Check the periods and org units, and when analytics tables were last generated (dhis2_system_info).";
  }
  return out;
}

/** Text for the MCP reply, trimming a long row list so it stays readable. */
function toText(payload, maxChars = MAX_CHARS) {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload, null, 1);
  if (text.length <= maxChars) return text;
  if (payload && Array.isArray(payload.rows)) {
    const all = payload.rows;
    let lo = 0;
    let hi = all.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (JSON.stringify({ ...payload, rows: all.slice(0, mid) }, null, 1).length <= maxChars - 300) lo = mid;
      else hi = mid - 1;
    }
    return JSON.stringify({
      ...payload,
      rows: all.slice(0, lo),
      truncated: `Showing ${lo} of ${all.length} rows. Narrow the query or use page/pageSize to see the rest.`,
    }, null, 1);
  }
  return `${text.slice(0, maxChars)}\n…[truncated at ${maxChars} characters; ask for fewer fields]`;
}

function compareVersion(version, major, minor) {
  const m = /^(\d+)\.(\d+)/.exec(version || "");
  if (!m) return null;
  return Number(m[1]) !== major ? Number(m[1]) - major : Number(m[2]) - minor;
}

const dims = (pairs) => pairs
  .filter(([, items]) => Array.isArray(items) && items.length)
  .map(([d, items]) => `${d}:${items.join(";")}`);

function eventParams({ stage, ou, pe, startDate, endDate, dimensions = [], filters = [] }) {
  if (!Array.isArray(ou) || !ou.length) throw invalid("ou (org units) is required.");
  if (!(pe && pe.length) && !(startDate && endDate)) throw invalid("Give pe (periods) or both startDate and endDate.");
  const dimension = [`ou:${ou.join(";")}`, ...dimensions];
  if (pe && pe.length) dimension.push(`pe:${pe.join(";")}`);
  return {
    dimension, filter: filters, stage,
    startDate: pe && pe.length ? undefined : startDate,
    endDate: pe && pe.length ? undefined : endDate,
    displayProperty: "NAME",
  };
}

// ============================================================================
// The tools
// ============================================================================

const str = (description) => ({ type: "string", description });
const strs = (description) => ({ type: "array", items: { type: "string" }, description });
const int = (description, maximum) => ({ type: "integer", minimum: 1, ...(maximum ? { maximum } : {}), description });

const PERIOD_HELP = "Periods: fixed (202501, 2025Q1, 2025, 2025W3) or relative (LAST_12_MONTHS, THIS_YEAR, LAST_YEAR, LAST_4_QUARTERS).";
const OU_HELP = "Org units: UIDs, plus keywords USER_ORGUNIT, USER_ORGUNIT_CHILDREN, LEVEL-2 (e.g. [\"LEVEL-2\", \"<rootUid>\"] for every state).";

const EVENT_PROPS = {
  program: str("Program UID"),
  stage: str("Program stage UID (needed for most programs with more than one stage)"),
  ou: strs(OU_HELP),
  pe: strs(`Periods, or use startDate and endDate. ${PERIOD_HELP}`),
  startDate: str("YYYY-MM-DD"),
  endDate: str("YYYY-MM-DD"),
  dimensions: strs("Data element or attribute columns, optionally with a condition, e.g. [\"<deUid>\", \"<deUid>:EQ:Died\"]. For a stage-specific element use \"<stageUid>.<deUid>\"."),
  filters: strs("Conditions that should not become columns, e.g. [\"<deUid>:IN:Sepsis;Asphyxia\"]"),
};

const TOOLS = [
  {
    name: "dhis2_system_info",
    description: "Sudan DHIS2 (eSurv): version, server date and when analytics tables were last generated. Analytics answers only include data up to that time.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "dhis2_search_metadata",
    description: "Sudan DHIS2: find data elements, indicators, org units, programs, data sets and other metadata by name, and get their UIDs for the other dhis2_ tools.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: METADATA_TYPES, description: "Metadata type" },
        query: str("Text to look for in the name (case-insensitive, Arabic or English)"),
        filters: strs("Extra DHIS2 filters, e.g. [\"level:eq:2\"] or [\"parent.id:eq:<uid>\"]"),
        fields: str("Fields to return (default \"id,name,code\")"),
        page: int("Page, from 1"),
        pageSize: int("Default 50", 500),
      },
      required: ["type"],
    },
  },
  {
    name: "dhis2_get_metadata",
    description: "Sudan DHIS2: read one metadata object (data element, indicator, program, data set, org unit, ...) by UID.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: METADATA_TYPES },
        id: str("UID"),
        fields: str("Fields to return (default \"*\"). Nested filters such as \"id,name,dataSetElements[dataElement[id,name]]\" keep it small."),
      },
      required: ["type", "id"],
    },
  },
  {
    name: "dhis2_get_program_structure",
    description: "Sudan DHIS2: a tracker or event program's stages, their data elements (value types and options) and tracked entity attributes. Use before querying events.",
    inputSchema: { type: "object", properties: { program: str("Program UID") }, required: ["program"] },
  },
  {
    name: "dhis2_analytics",
    description: `Sudan DHIS2: aggregated values for data elements, indicators or program indicators by period and org unit, as in pivot tables. ${PERIOD_HELP} ${OU_HELP}`,
    inputSchema: {
      type: "object",
      properties: {
        dx: strs("Data element, indicator or program indicator UIDs (or <dataSetUid>.REPORTING_RATE)"),
        pe: strs("Periods"),
        ou: strs("Org units"),
        extraDimensions: strs("More dimensions as \"dimUid:item1;item2\""),
        filters: strs("Filters as \"dim:items\""),
        peAsFilter: { type: "boolean", description: "One total over the periods instead of a column per period" },
        ouAsFilter: { type: "boolean", description: "One total over the org units instead of a column per org unit" },
        includeNumDen: { type: "boolean", description: "Include numerator and denominator for indicators" },
      },
      required: ["dx", "pe", "ou"],
    },
  },
  {
    name: "dhis2_event_line_list",
    description: "Sudan DHIS2: one row per event (e.g. each neonatal death or sepsis case) with the chosen columns, from the analytics tables, with names rather than UIDs.",
    inputSchema: {
      type: "object",
      properties: { ...EVENT_PROPS, page: int("Page, from 1"), pageSize: int("Default 200", 1000) },
      required: ["program", "ou"],
    },
  },
  {
    name: "dhis2_event_counts",
    description: "Sudan DHIS2: count events grouped by the chosen columns, e.g. neonatal deaths by cause and state, or sepsis cases by month and organism.",
    inputSchema: { type: "object", properties: EVENT_PROPS, required: ["program", "ou"] },
  },
  {
    name: "dhis2_get_events",
    description: "Sudan DHIS2: events as stored now (not waiting for analytics), with data element names. Event data can hold personal details: share only what the task needs.",
    inputSchema: {
      type: "object",
      properties: {
        program: str("Program UID"),
        programStage: str("Program stage UID"),
        orgUnit: str("Org unit UID"),
        ouMode: { type: "string", enum: ["SELECTED", "CHILDREN", "DESCENDANTS"], description: "Default DESCENDANTS" },
        startDate: str("Event date from, YYYY-MM-DD"),
        endDate: str("Event date to, YYYY-MM-DD"),
        status: { type: "string", enum: ["ACTIVE", "COMPLETED", "SCHEDULE", "OVERDUE", "SKIPPED"] },
        page: int("Page, from 1"),
        pageSize: int("Default 100", 500),
      },
      required: ["program", "orgUnit"],
    },
  },
  {
    name: "dhis2_data_values",
    description: "Sudan DHIS2: raw aggregate values entered in a data set (e.g. a monthly NCU report) for given periods and org units, with names.",
    inputSchema: {
      type: "object",
      properties: {
        dataSet: str("Data set UID"),
        orgUnit: str("Org unit UID"),
        children: { type: "boolean", description: "Include all org units below (default true)" },
        period: strs("ISO periods such as 202501, or use startDate and endDate"),
        startDate: str("YYYY-MM-DD"),
        endDate: str("YYYY-MM-DD"),
      },
      required: ["dataSet", "orgUnit"],
    },
  },
  {
    name: "dhis2_api_get",
    description: "Sudan DHIS2: any other read-only GET on the Web API, e.g. path \"organisationUnits/<uid>/children\". Only GET, and only on the DHIS2 server.",
    inputSchema: {
      type: "object",
      properties: {
        path: str("Path under /api, e.g. \"analytics/enrollments/query/<programUid>\""),
        params: { type: "object", description: "Query parameters", additionalProperties: true },
      },
      required: ["path"],
    },
  },
].map((t) => ({ ...t, annotations: READ_ONLY }));

const TOOL_NAMES = new Set(TOOLS.map((t) => t.name));

/** Builds the handlers around one client. A fresh set per request keeps no state between callers. */
function handlersFor(client) {
  let version;
  const getVersion = async () => {
    if (version === undefined) version = (await client.get("system/info", { fields: "version" })).version;
    return version;
  };

  async function programNames(program) {
    const p = await client.get(`programs/${encodeURIComponent(program)}`, {
      fields: "id,name,programStages[id,name,programStageDataElements[dataElement[id,name,optionSet[options[code,name]]]]]",
    });
    const names = {};
    const stages = {};
    const options = {};
    (p.programStages || []).forEach((s) => {
      stages[s.id] = s.name;
      (s.programStageDataElements || []).forEach((x) => {
        names[x.dataElement.id] = x.dataElement.name;
        const opts = x.dataElement.optionSet?.options;
        if (opts?.length) options[x.dataElement.id] = Object.fromEntries(opts.map((o) => [o.code, o.name]));
      });
    });
    return { names, stages, options };
  }

  // Facility name, locality and state for each org unit ID. /api/tracker/events
  // (2.41+) gives only the ID, so names are looked up once per batch.
  const placeCache = new Map();
  async function placeNames(ids) {
    const missing = [...new Set(ids)].filter((id) => id && !placeCache.has(id));
    for (let i = 0; i < missing.length; i += 100) {
      const batch = missing.slice(i, i + 100);
      const res = await client.get("organisationUnits", {
        fields: "id,name,level,ancestors[id,name,level]",
        filter: [`id:in:[${batch.join(",")}]`],
        paging: false,
      });
      (res.organisationUnits || []).forEach((ou) => {
        const at = (lvl) => (ou.level === lvl ? ou.name : (ou.ancestors || []).find((a) => a.level === lvl)?.name);
        placeCache.set(ou.id, { name: ou.name, state: at(2), locality: at(3) });
      });
      batch.forEach((id) => { if (!placeCache.has(id)) placeCache.set(id, null); });
    }
    return placeCache;
  }

  return {
    async dhis2_system_info() {
      const info = await client.get("system/info");
      const pick = ["systemName", "version", "revision", "serverDate", "lastAnalyticsTableGeneration",
        "intervalSinceLastAnalyticsTableGeneration", "calendar", "dateFormat"];
      return Object.fromEntries(pick.filter((k) => info[k] !== undefined).map((k) => [k, info[k]]));
    },

    async dhis2_search_metadata({ type, query, filters = [], fields, page = 1, pageSize = 50 }) {
      if (!METADATA_TYPES.includes(type)) throw invalid(`Unknown metadata type "${type}".`);
      const filter = [...filters];
      if (query) filter.push(`name:ilike:${query}`);
      const res = await client.get(type, { fields: fields || "id,name,code", filter, page, pageSize: Math.min(pageSize, 500), order: "name:asc" });
      return { pager: res.pager, rows: res[type] || [] };
    },

    async dhis2_get_metadata({ type, id, fields }) {
      if (!METADATA_TYPES.includes(type)) throw invalid(`Unknown metadata type "${type}".`);
      if (!id) throw invalid("id is required.");
      return client.get(`${type}/${encodeURIComponent(id)}`, { fields: fields || "*" });
    },

    async dhis2_get_program_structure({ program }) {
      if (!program) throw invalid("program is required.");
      return client.get(`programs/${encodeURIComponent(program)}`, {
        fields: "id,name,programType,trackedEntityType[id,name],"
          + "programTrackedEntityAttributes[trackedEntityAttribute[id,name,valueType]],"
          + "programStages[id,name,repeatable,programStageDataElements[compulsory,"
          + "dataElement[id,name,valueType,optionSet[id,name,options[code,name]]]]]",
      });
    },

    async dhis2_analytics({ dx, pe, ou, extraDimensions = [], filters = [], peAsFilter, ouAsFilter, includeNumDen }) {
      if (!dx?.length || !pe?.length || !ou?.length) throw invalid("dx, pe and ou are all required.");
      const dimension = [
        ...dims([["dx", dx], ...(peAsFilter ? [] : [["pe", pe]]), ...(ouAsFilter ? [] : [["ou", ou]])]),
        ...extraDimensions,
      ];
      const filter = [...dims([...(peAsFilter ? [["pe", pe]] : []), ...(ouAsFilter ? [["ou", ou]] : [])]), ...filters];
      return gridToRows(await client.get("analytics", {
        dimension, filter, displayProperty: "NAME", includeNumDen: includeNumDen ? true : undefined,
      }));
    },

    async dhis2_event_line_list(args) {
      return gridToRows(await client.get(`analytics/events/query/${encodeURIComponent(args.program)}`, {
        ...eventParams(args), page: args.page || 1, pageSize: Math.min(args.pageSize || 200, 1000), outputType: "EVENT",
      }));
    },

    async dhis2_event_counts(args) {
      return gridToRows(await client.get(`analytics/events/aggregate/${encodeURIComponent(args.program)}`, {
        ...eventParams(args), outputType: "EVENT",
      }));
    },

    async dhis2_get_events({ program, programStage, orgUnit, ouMode = "DESCENDANTS", startDate, endDate, status, page = 1, pageSize = 100 }) {
      if (!program || !orgUnit) throw invalid("program and orgUnit are required.");
      const size = Math.min(pageSize, 500);
      const v = await getVersion().catch(() => undefined);
      const cmp = compareVersion(v, 2, 41);
      // /api/events was removed in 2.41; /api/tracker/events took over with new
      // parameter names. Events take one org unit as "orgUnit" (eSurv on 2.42
      // ignores "orgUnits" there and answers 400 "At least one org unit is
      // required"); "orgUnits" is tried once in case a later version renames it.
      let res;
      if (cmp !== null && cmp >= 0) {
        const common = { program, programStage, orgUnitMode: ouMode, occurredAfter: startDate, occurredBefore: endDate, status, page, pageSize: size, totalPages: true };
        try {
          res = await client.get("tracker/events", { ...common, orgUnit });
        } catch (e) {
          if (!/returned 400/.test(e.message) || !/org ?unit/i.test(e.message)) throw e;
          res = await client.get("tracker/events", { ...common, orgUnits: orgUnit });
        }
      } else {
        res = await client.get("events", { program, programStage, orgUnit, ouMode, startDate, endDate, status, page, pageSize: size, totalPages: true });
      }
      const list = res.events || res.instances || [];
      const { names, stages, options } = await programNames(program).catch(() => ({ names: {}, stages: {}, options: {} }));
      const places = await placeNames(list.map((e) => e.orgUnit)).catch(() => new Map());
      const rows = list.map((e) => {
        const place = places.get(e.orgUnit);
        const row = {
          event: e.event,
          stage: stages[e.programStage] || e.programStage,
          orgUnit: place?.name || e.orgUnitName || e.orgUnit,
          orgUnitId: e.orgUnit,
          state: place?.state,
          locality: place?.locality,
          date: e.occurredAt || e.eventDate,
          status: e.status,
        };
        (e.dataValues || []).forEach((dv) => {
          const label = options[dv.dataElement]?.[dv.value];
          row[names[dv.dataElement] || dv.dataElement] = label !== undefined ? label : dv.value;
        });
        Object.keys(row).forEach((k) => { if (row[k] === undefined) delete row[k]; });
        return row;
      });
      const pager = res.pager || (res.page !== undefined
        ? { page: res.page, pageSize: res.pageSize, total: res.total, pageCount: res.pageCount } : undefined);
      return { dhis2Version: v, pager, rows };
    },

    async dhis2_data_values({ dataSet, orgUnit, children = true, period, startDate, endDate }) {
      if (!dataSet || !orgUnit) throw invalid("dataSet and orgUnit are required.");
      if (!period?.length && !(startDate && endDate)) throw invalid("Give period or both startDate and endDate.");
      const res = await client.get("dataValueSets", {
        dataSet, orgUnit, children, period,
        startDate: period?.length ? undefined : startDate,
        endDate: period?.length ? undefined : endDate,
      });
      const values = res.dataValues || [];
      const lookup = async (type, ids) => {
        if (!ids.length || ids.length > 300) return {};
        const r = await client.get(type, { filter: `id:in:[${ids.join(",")}]`, fields: "id,name", paging: false }).catch(() => ({}));
        return Object.fromEntries((r[type] || []).map((x) => [x.id, x.name]));
      };
      const uniq = (key) => [...new Set(values.map((v) => v[key]))];
      const [de, ou, coc] = await Promise.all([
        lookup("dataElements", uniq("dataElement")),
        lookup("organisationUnits", uniq("orgUnit")),
        lookup("categoryOptionCombos", uniq("categoryOptionCombo")),
      ]);
      return {
        rows: values.map((v) => ({
          dataElement: de[v.dataElement] || v.dataElement,
          category: coc[v.categoryOptionCombo] || v.categoryOptionCombo,
          period: v.period,
          orgUnit: ou[v.orgUnit] || v.orgUnit,
          value: v.value,
          lastUpdated: v.lastUpdated,
        })),
      };
    },

    async dhis2_api_get({ path, params }) {
      return client.get(path, params && typeof params === "object" ? params : {});
    },
  };
}

/** Runs one dhis2_ tool and returns the MCP text content. */
async function runDhis2Tool(client, name, args = {}) {
  if (!TOOL_NAMES.has(name)) throw invalid(`Unknown tool "${name}".`);
  const out = await handlersFor(client)[name](args || {});
  return toText(out);
}

module.exports = {
  DHIS2_TOOLS: TOOLS,
  DHIS2_TOOL_NAMES: TOOL_NAMES,
  METADATA_TYPES,
  createClient,
  normalizeApiPath,
  gridToRows,
  toText,
  runDhis2Tool,
  handlersFor,
};
