// functions/dhis2Claude.js
//
// Sudan DHIS2 (eSurv) for Claude: the app's chat panel and the claude.ai
// connector (claudeEndpoints.js). The same people as the DHIS2 Live page may
// use it (federal managers and super users, mayUseDhis2), with the same reads
// (dhis2Actions.js), so patient names and file numbers are hidden here too.
// Read-only: only GET reaches DHIS2.

const { ACTIONS, MAX_COUNTED } = require("./dhis2Actions");

const PERIOD = {
  startDate: { type: "string", description: "First day, YYYY-MM-DD." },
  endDate: { type: "string", description: "Last day, YYYY-MM-DD." },
};
const SELECTION = {
  program: { type: "string", description: "Register (program) ID from dhis2_registers." },
  orgUnit: { type: "string", description: "Place ID from dhis2_places: Sudan, a state, a locality or a facility. Places below it are included." },
  programStage: { type: "string", description: "Optional stage ID from dhis2_register_fields." },
  ...PERIOD,
};

const DHIS2_CLAUDE_TOOLS = [
  {
    name: "dhis2_registers",
    description: "Sudan DHIS2 (eSurv), read live: the registers (programs) it holds and the DHIS2 version. Start here for any question about eSurv data.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "dhis2_places",
    description: "Places in Sudan DHIS2, one level at a time. With no parent: Sudan itself. With a parent ID: its states, localities or facilities.",
    inputSchema: { type: "object", properties: { parent: { type: "string", description: "Place ID to list the places under." } } },
  },
  {
    name: "dhis2_register_fields",
    description: "The stages and fields of one register, with each field's type and answer options. Fields hidden for patient privacy are named but not shown.",
    inputSchema: { type: "object", properties: { program: SELECTION.program }, required: ["program"] },
  },
  {
    name: "dhis2_count",
    description: `Count one register's records by state, locality, facility or any field, for a place and dates. Prefer this to dhis2_records for numbers: no records are moved. Counts up to ${MAX_COUNTED} records.`,
    inputSchema: {
      type: "object",
      properties: { ...SELECTION, groupBy: { type: "string", description: "state, locality, facility, or a field name from dhis2_register_fields." } },
      required: ["program", "orgUnit", "startDate", "endDate", "groupBy"],
    },
  },
  {
    name: "dhis2_records",
    description: "Records of one register for a place and dates, 200 a page by default (500 at most). Patient names and file numbers are never included.",
    inputSchema: {
      type: "object",
      properties: { ...SELECTION, page: { type: "number" }, pageSize: { type: "number" } },
      required: ["program", "orgUnit", "startDate", "endDate"],
    },
  },
];

const NAMES = new Set(DHIS2_CLAUDE_TOOLS.map((t) => t.name));
const isDhis2Tool = (name) => NAMES.has(name);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function invalid(message) {
  return Object.assign(new Error(message), { code: "invalid-argument" });
}

/** Runs one DHIS2 tool for `access`. `deps` lets tests stand in for the connector. */
async function runDhis2ClaudeTool(access, name, args = {}, deps = {}) {
  const { mayUseDhis2, clientFor } = deps.connector || require("./dhis2Connector");
  const { handlersFor } = deps.core || require("./dhis2Core");
  if (!mayUseDhis2(access)) {
    throw Object.assign(new Error("Your account does not have access to Sudan DHIS2 data. Federal managers and super users have it."), { code: "permission-denied" });
  }
  if (["dhis2_count", "dhis2_records"].includes(name)) {
    if (!DAY.test(args.startDate || "") || !DAY.test(args.endDate || "")) throw invalid("Give startDate and endDate as YYYY-MM-DD.");
    if (!args.program || !args.orgUnit) throw invalid("Give the register (program) and the place (orgUnit).");
  }
  const h = handlersFor(await clientFor(access));
  switch (name) {
    case "dhis2_registers": {
      const [info, programs] = await Promise.all([ACTIONS.status(h), ACTIONS.programs(h)]);
      return { system: info.systemName, version: info.version, registers: programs.rows || [] };
    }
    case "dhis2_places":
      return args.parent ? ACTIONS.children(h, { parent: args.parent }) : ACTIONS.orgUnits(h, { level: 1 });
    case "dhis2_register_fields":
      return ACTIONS.program(h, { program: args.program });
    case "dhis2_count":
      return ACTIONS.count(h, args);
    case "dhis2_records": {
      const out = await ACTIONS.events(h, args);
      // Only what answers the question: no internal IDs beyond the record's own.
      return { pager: out.pager, rows: out.rows, hidden: out.hidden };
    }
    default:
      throw invalid(`Unknown tool "${name}".`);
  }
}

/** The DHIS2 tools this caller is offered: all of them, or none. */
function dhis2ToolsFor(access, deps = {}) {
  const { mayUseDhis2 } = deps.connector || require("./dhis2Connector");
  return access && mayUseDhis2(access) ? DHIS2_CLAUDE_TOOLS : [];
}

module.exports = { DHIS2_CLAUDE_TOOLS, isDhis2Tool, runDhis2ClaudeTool, dhis2ToolsFor };
