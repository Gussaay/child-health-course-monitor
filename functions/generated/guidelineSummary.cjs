// GENERATED from src/components/guidelines/guidelineSummary.js by scripts/build-dashboards-bundle.mjs. Do not edit.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/components/guidelines/guidelineSummary.js
var guidelineSummary_exports = {};
__export(guidelineSummary_exports, {
  DAY_MS: () => DAY_MS,
  SUMMARY_DAILY: () => SUMMARY_DAILY,
  SUMMARY_PEOPLE: () => SUMMARY_PEOPLE,
  SUMMARY_RUNS: () => SUMMARY_RUNS,
  dailyDocId: () => dailyDocId,
  dayStartMs: () => dayStartMs,
  daysBetween: () => daysBetween,
  groupByGuidelineDay: () => groupByGuidelineDay,
  mergePersonMonth: () => mergePersonMonth,
  monthOf: () => monthOf,
  personDocId: () => personDocId,
  personParts: () => personParts,
  summariseDay: () => summariseDay,
  usageFromSummaries: () => usageFromSummaries,
  utcDay: () => utcDay,
  withRawEvents: () => withRawEvents
});
module.exports = __toCommonJS(guidelineSummary_exports);

// src/components/library/libraryStats.js
function eventMillis(at) {
  if (!at) return 0;
  if (typeof at.toMillis === "function") return at.toMillis();
  if (typeof at.seconds === "number") return at.seconds * 1e3;
  const n = new Date(at).getTime();
  return Number.isFinite(n) ? n : 0;
}
var personKey = (e) => e.uid ? `u:${e.uid}` : `d:${e.deviceId || "?"}`;

// src/components/guidelines/guidelineSummary.js
var SUMMARY_DAILY = "guidelineDaily";
var SUMMARY_PEOPLE = "guidelinePeople";
var SUMMARY_RUNS = "guidelineSummaryRuns";
var DAY_MS = 864e5;
var utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
var dayStartMs = (day) => Date.parse(`${day}T00:00:00Z`);
var monthOf = (day) => String(day).slice(0, 7);
var safe = (s) => String(s || "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120) || "_";
var dailyDocId = (guidelineId, day) => `${safe(guidelineId)}_${day}`;
var personDocId = (guidelineId, month, key) => `${safe(guidelineId)}_${month}_${safe(key)}`;
function daysBetween(fromDay, toDay) {
  const out = [];
  for (let ms = dayStartMs(fromDay); ms <= dayStartMs(toDay); ms += DAY_MS) out.push(utcDay(ms));
  return out;
}
var TOTALS = ["opens", "topics", "downloads", "whatsapp", "shares", "reviews", "seconds", "sessions"];
var blank = () => Object.fromEntries(TOTALS.map((k) => [k, 0]));
var secondsOf = (e) => Math.max(0, Math.min(86400, Number(e.seconds) || 0));
function add(t, e) {
  if (e.type === "open") t.opens += 1;
  else if (e.type === "topic") t.topics += 1;
  else if (e.type === "download") t.downloads += 1;
  else if (e.type === "whatsapp") t.whatsapp += 1;
  else if (e.type === "share") t.shares += 1;
  else if (e.type === "review") t.reviews += 1;
  else if (e.type === "time") {
    t.seconds += secondsOf(e);
    if (e.last) t.sessions += 1;
  }
  return t;
}
var sumInto = (t, x) => {
  TOTALS.forEach((k) => {
    t[k] += Number(x?.[k]) || 0;
  });
  return t;
};
var TOPIC_TYPES = ["topic", "time", "download", "whatsapp"];
var byTopicOrder = (a, b) => b.count - a.count || b.seconds - a.seconds || String(a.topic).localeCompare(String(b.topic), void 0, { numeric: true });
var who = (e) => e.signedIn ? e.name || e.email || "Signed-in user" : e.entry === "review" ? `${e.name || "Reviewer"} (review link)` : "Visitor";
function groupByGuidelineDay(events = []) {
  const map = /* @__PURE__ */ new Map();
  events.forEach((e) => {
    const ms = eventMillis(e.at);
    if (!ms || !e.guidelineId) return;
    const k = `${e.guidelineId}|${utcDay(ms)}`;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(e);
  });
  return map;
}
function summariseDay(events, guidelineId, day) {
  const totals = blank();
  const users = /* @__PURE__ */ new Set();
  const topics = /* @__PURE__ */ new Map();
  const states = /* @__PURE__ */ new Map();
  events.forEach((e) => {
    add(totals, e);
    const person = personKey(e);
    if (e.type !== "time" || secondsOf(e) > 0) users.add(person);
    if (e.topic && TOPIC_TYPES.includes(e.type)) {
      const r = topics.get(e.topic) || { topic: e.topic, title: e.topicTitle || e.topic, count: 0, people: /* @__PURE__ */ new Set(), seconds: 0, downloads: 0, whatsapp: 0 };
      if (e.topicTitle) r.title = e.topicTitle;
      if (e.type === "topic") {
        r.count += 1;
        r.people.add(person);
      }
      if (e.type === "time") r.seconds += secondsOf(e);
      if (e.type === "download") r.downloads += 1;
      if (e.type === "whatsapp") r.whatsapp += 1;
      topics.set(e.topic, r);
    }
    const st = e.state || "";
    const s = states.get(st) || { state: st, users: /* @__PURE__ */ new Set(), opens: 0, seconds: 0 };
    s.users.add(person);
    if (e.type === "open") s.opens += 1;
    if (e.type === "time") s.seconds += secondsOf(e);
    states.set(st, s);
  });
  return {
    guidelineId,
    day,
    ...totals,
    users: users.size,
    events: events.length,
    byTopic: [...topics.values()].map((r) => ({ ...r, people: r.people.size })).sort(byTopicOrder),
    byState: [...states.values()].map((s) => ({ ...s, users: s.users.size })).sort((a, b) => b.users - a.users)
  };
}
function personParts(events, day) {
  const map = /* @__PURE__ */ new Map();
  events.forEach((e) => {
    const key = personKey(e);
    const p = map.get(key) || { key, profile: {}, day: { day, ...blank(), last: 0 }, topics: /* @__PURE__ */ new Map() };
    if (!p.profile.who || e.signedIn || e.name) {
      p.profile = {
        who: who(e),
        email: e.email || p.profile.email || "",
        role: e.role || p.profile.role || "",
        state: e.state || p.profile.state || "",
        locality: e.locality || p.profile.locality || "",
        platform: e.platform || p.profile.platform || "",
        signedIn: !!e.signedIn,
        entry: e.entry || "app"
      };
    }
    add(p.day, e);
    const ms = eventMillis(e.at);
    p.day.last = Math.max(p.day.last, ms);
    if (e.topic && TOPIC_TYPES.includes(e.type)) {
      const tp = p.topics.get(e.topic) || { topic: e.topic, title: e.topicTitle || e.topic, count: 0, seconds: 0, downloads: 0, whatsapp: 0, last: 0 };
      if (e.topicTitle) tp.title = e.topicTitle;
      if (e.type === "topic") tp.count += 1;
      if (e.type === "time") tp.seconds += secondsOf(e);
      if (e.type === "download") tp.downloads += 1;
      if (e.type === "whatsapp") tp.whatsapp += 1;
      tp.last = Math.max(tp.last, ms);
      p.topics.set(e.topic, tp);
    }
    map.set(key, p);
  });
  return [...map.values()].map((p) => ({ ...p, topics: [...p.topics.values()] }));
}
function mergePersonMonth(existing, part, guidelineId, month) {
  const doc = existing ? { ...existing, days: [...existing.days || []], byTopic: (existing.byTopic || []).map((x) => ({ ...x })) } : { guidelineId, month, key: part.key, ...blank(), days: [], byTopic: [], last: 0 };
  if (doc.days.some((d) => d.day === part.day.day)) return null;
  Object.assign(doc, part.profile.signedIn || !existing || !doc.who || doc.who === "Visitor" ? part.profile : {});
  doc.days.push(part.day);
  doc.days.sort((a, b) => a.day.localeCompare(b.day));
  sumInto(doc, part.day);
  doc.last = Math.max(Number(doc.last) || 0, part.day.last);
  part.topics.forEach((tp) => {
    const have = doc.byTopic.find((x) => x.topic === tp.topic);
    if (!have) {
      doc.byTopic.push({ ...tp });
      return;
    }
    if (tp.title) have.title = tp.title;
    ["count", "seconds", "downloads", "whatsapp"].forEach((k) => {
      have[k] = (Number(have[k]) || 0) + tp[k];
    });
    have.last = Math.max(Number(have.last) || 0, tp.last);
  });
  doc.byTopic.sort(byTopicOrder);
  return doc;
}
function withRawEvents({ days = [], people = [] }, rawEvents = []) {
  const outDays = [...days];
  const outPeople = new Map(people.map((p) => [personDocId(p.guidelineId, p.month, p.key), p]));
  groupByGuidelineDay(rawEvents).forEach((list, k) => {
    const [guidelineId, day] = k.split("|");
    if (outDays.some((d) => d.guidelineId === guidelineId && d.day === day)) return;
    outDays.push(summariseDay(list, guidelineId, day));
    personParts(list, day).forEach((part) => {
      const id = personDocId(guidelineId, monthOf(day), part.key);
      const merged = mergePersonMonth(outPeople.get(id) || null, part, guidelineId, monthOf(day));
      if (merged) outPeople.set(id, merged);
    });
  });
  return { days: outDays.sort((a, b) => a.day.localeCompare(b.day)), people: [...outPeople.values()] };
}
function usageFromSummaries({ days = [], people = [] }, { fromDay = "", toDay = "9999-12-31", chartDays = 30, today = utcDay(Date.now()) } = {}) {
  const inPeriod = (day) => (!fromDay || day >= fromDay) && day <= toDay;
  const dayDocs = days.filter((d) => inPeriod(d.day));
  const persons = /* @__PURE__ */ new Map();
  people.forEach((doc) => {
    const active = (doc.days || []).filter((d) => inPeriod(d.day));
    if (!active.length) return;
    const p = persons.get(doc.key) || { key: doc.key, ...blank(), last: 0, topicMap: /* @__PURE__ */ new Map(), lastMonth: "" };
    if (doc.month >= p.lastMonth || !p.who) {
      Object.assign(p, { who: doc.who, email: doc.email || "", role: doc.role || "", state: doc.state || "", locality: doc.locality || "", platform: doc.platform || "", lastMonth: doc.month });
    }
    active.forEach((d) => {
      sumInto(p, d);
      p.last = Math.max(p.last, Number(d.last) || 0);
    });
    (doc.byTopic || []).forEach((tp) => {
      const have = p.topicMap.get(tp.topic) || { topic: tp.topic, title: tp.title, count: 0, seconds: 0, downloads: 0, whatsapp: 0, last: 0 };
      have.title = tp.title || have.title;
      ["count", "seconds", "downloads", "whatsapp"].forEach((k) => {
        have[k] += Number(tp[k]) || 0;
      });
      have.last = Math.max(have.last, Number(tp.last) || 0);
      p.topicMap.set(tp.topic, have);
    });
    persons.set(doc.key, p);
  });
  const peopleList = [...persons.values()].map(({ topicMap: topicMap2, lastMonth: _m, ...p }) => ({
    ...p,
    topicList: [...topicMap2.values()].sort((a, b) => b.seconds - a.seconds || b.count - a.count || String(a.topic).localeCompare(String(b.topic), void 0, { numeric: true }))
  })).sort((a, b) => b.seconds - a.seconds || b.topics - a.topics || b.last - a.last);
  const totals = dayDocs.reduce((t, d) => sumInto(t, d), blank());
  const kpis = {
    users: peopleList.length,
    opens: totals.opens,
    topics: totals.topics,
    downloads: totals.downloads,
    whatsapp: totals.whatsapp,
    shares: totals.shares,
    seconds: totals.seconds,
    avgSeconds: totals.sessions || totals.opens ? Math.round(totals.seconds / (totals.sessions || totals.opens)) : 0
  };
  const topicMap = /* @__PURE__ */ new Map();
  dayDocs.forEach((d) => (d.byTopic || []).forEach((r) => {
    const have = topicMap.get(r.topic) || { topic: r.topic, title: r.title, count: 0, people: 0, seconds: 0, downloads: 0, whatsapp: 0 };
    have.title = r.title || have.title;
    ["count", "seconds", "downloads", "whatsapp"].forEach((k) => {
      have[k] += Number(r[k]) || 0;
    });
    topicMap.set(r.topic, have);
  }));
  peopleList.forEach((p) => p.topicList.forEach((tp) => {
    const have = topicMap.get(tp.topic);
    if (have && tp.count > 0) have.people += 1;
  }));
  const topics = [...topicMap.values()].sort(byTopicOrder);
  const stateMap = /* @__PURE__ */ new Map();
  dayDocs.forEach((d) => (d.byState || []).forEach((s) => {
    const have = stateMap.get(s.state) || { state: s.state, users: 0, opens: 0, seconds: 0 };
    have.opens += Number(s.opens) || 0;
    have.seconds += Number(s.seconds) || 0;
    stateMap.set(s.state, have);
  }));
  peopleList.forEach((p) => {
    const s = stateMap.get(p.state || "");
    if (s) s.users += 1;
  });
  const states = [...stateMap.values()].sort((a, b) => b.users - a.users || b.opens - a.opens);
  const lastDay = toDay < today ? toDay : today;
  const firstDay = utcDay(dayStartMs(lastDay) - (chartDays - 1) * DAY_MS);
  const byDay = new Map(dayDocs.map((d) => [d.day, d]));
  const daily = daysBetween(fromDay && fromDay > firstDay ? fromDay : firstDay, lastDay).map((day) => {
    const d = byDay.get(day) || {};
    return { day, opens: d.opens || 0, topics: d.topics || 0, downloads: d.downloads || 0, whatsapp: d.whatsapp || 0, minutes: Math.round((d.seconds || 0) / 60) };
  });
  return { kpis, daily, topics, people: peopleList, states };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DAY_MS,
  SUMMARY_DAILY,
  SUMMARY_PEOPLE,
  SUMMARY_RUNS,
  dailyDocId,
  dayStartMs,
  daysBetween,
  groupByGuidelineDay,
  mergePersonMonth,
  monthOf,
  personDocId,
  personParts,
  summariseDay,
  usageFromSummaries,
  utcDay,
  withRawEvents
});
