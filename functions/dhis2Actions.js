// functions/dhis2Actions.js
//
// The few DHIS2 (eSurv) reads offered to people: the DHIS2 Live page
// (dhis2Live.js) and Claude, in the app's chat and on the claude.ai connector
// (dhis2Claude.js). Kept free of Firebase so it can be tested alone.
// Every record passes through dhis2Privacy.js first: patient names and file
// numbers never leave here.

const { visibleFields, redactRow, hiddenIdsFromEnv } = require("./dhis2Privacy");

const ACTIONS = {
  status: (h) => h.dhis2_system_info({}),
  programs: (h) => h.dhis2_search_metadata({
    type: "programs", fields: "id,name,programType", pageSize: 200,
  }),
  orgUnits: (h, a) => h.dhis2_search_metadata({
    type: "organisationUnits",
    fields: "id,name,level",
    filters: [`level:eq:${Math.max(1, Math.min(Number(a.level) || 2, 3))}`],
    pageSize: 500,
  }),
  // One level down from a place: Sudan to its states, a state to its
  // localities, a locality to its facilities.
  children: (h, a) => {
    const parent = String(a.parent || "");
    if (!/^[A-Za-z][A-Za-z0-9]{10}$/.test(parent)) {
      throw Object.assign(new Error("That is not a DHIS2 org unit ID."), { code: "invalid-argument" });
    }
    return h.dhis2_search_metadata({
      type: "organisationUnits",
      fields: "id,name,level",
      filters: [`parent.id:eq:${parent}`],
      pageSize: 500,
    });
  },
  program: async (h, a) => {
    const program = await h.dhis2_get_program_structure({ program: a.program });
    const { hidden } = visibleFields(program, hiddenIdsFromEnv());
    // The page only needs stage names and column order; hidden fields are dropped here too.
    return {
      id: program.id, name: program.name, hidden,
      programStages: (program.programStages || []).map((s) => ({
        id: s.id, name: s.name,
        programStageDataElements: (s.programStageDataElements || [])
          .filter((x) => x.dataElement && !hidden.includes(x.dataElement.name))
          .map((x) => ({ dataElement: {
            id: x.dataElement.id,
            name: x.dataElement.name,
            valueType: x.dataElement.valueType,
            options: (x.dataElement.optionSet?.options || []).map((o) => o.name),
          } })),
      })),
    };
  },
  // Patient name and file number never leave here (dhis2Privacy.js): rows keep
  // only the program's known, allowed data elements.
  events: async (h, a) => {
    const program = await h.dhis2_get_program_structure({ program: a.program });
    const { allowed, hidden } = visibleFields(program, hiddenIdsFromEnv());
    const res = await h.dhis2_get_events({
      program: a.program,
      programStage: a.programStage || undefined,
      orgUnit: a.orgUnit,
      ouMode: "DESCENDANTS",
      startDate: a.startDate,
      endDate: a.endDate,
      page: Math.max(1, Number(a.page) || 1),
      pageSize: Math.min(Math.max(1, Number(a.pageSize) || 200), 500),
    });
    return { ...res, rows: (res.rows || []).map((r) => redactRow(r, allowed)), hidden };
  },
};

module.exports = { ACTIONS };

// Counts records by state, locality, facility or one field, over every page of
// a selection (up to MAX_COUNTED records), so a question like "how many per
// state this month" needs no rows moved at all.
const MAX_COUNTED = 5000;
const PLACE_KEYS = { state: "state", locality: "locality", facility: "orgUnit" };

ACTIONS.count = async (h, a) => {
  const key = PLACE_KEYS[a.groupBy] || String(a.groupBy || "");
  if (!key) throw Object.assign(new Error("Say what to count by: state, locality, facility or a field name."), { code: "invalid-argument" });
  const counts = new Map();
  let total = 0;
  let hidden = [];
  let complete = true;
  for (let page = 1; ; page += 1) {
    const res = await ACTIONS.events(h, { ...a, page, pageSize: 500 });
    hidden = res.hidden || hidden;
    if (hidden.includes(key)) {
      throw Object.assign(new Error(`"${key}" is hidden for patient privacy and cannot be counted.`), { code: "invalid-argument" });
    }
    const rows = res.rows || [];
    rows.forEach((r) => {
      const v = r[key] === undefined || r[key] === null || r[key] === "" ? "(blank)" : String(r[key]);
      counts.set(v, (counts.get(v) || 0) + 1);
    });
    total += rows.length;
    const pageCount = res.pager?.pageCount;
    if (rows.length < 500 || (pageCount && page >= pageCount)) break;
    if (total >= MAX_COUNTED) { complete = false; break; }
  }
  return {
    groupBy: a.groupBy,
    total,
    complete,
    counts: [...counts.entries()].map(([value, count]) => ({ value, count })).sort((x, y) => y.count - x.count),
    hidden,
  };
};

module.exports.MAX_COUNTED = MAX_COUNTED;
