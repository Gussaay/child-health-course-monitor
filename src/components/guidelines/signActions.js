// The interactive chart: what tapping a sign in the SIGNS column does.
//
// Each printed sign line is tied to what the recording form asks (the same
// keys as form.jsx, so the findings and the classification come from the
// same engine):
//   toggle   a yes / no sign: tapping circles it, tapping again clears it
//   value    a sign read from a number (breaths per minute, days, °C): a
//            pop-up asks for the number and the sign is circled when it fits;
//            `flag` is the form's tick that the number sets (fast breathing)
//   choose   one of several (pallor, malaria test): picks that answer
//   measure  a sign read from the child's measurements (z-score, MUAC):
//            a pop-up asks for weight, length / height or MUAC
//   danger   "any general danger sign": a pop-up lists the danger signs
// A line with no action (headings such as "Two of the following signs:")
// stays plain text.
//
// No React or Firebase here, so the rules can be tested on their own.
import { computeChildFindings, computeInfantFindings, infantAgeInMonths, ruleMatches } from '../imnci/engine';
import { weightForHeight } from '../imnci/whz';

/** The printed words of a line, without "or", "and", bullets and punctuation. */
export const normSign = (text) => String(text || '')
    .toLowerCase()
    .replace(/^[\s•\-–]+/, '')
    .replace(/^(or|and)\s+/, '')
    .replace(/[\s:.,;]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

// The question a page asks first ("Does the child have cough?"): any sign
// tapped on the page answers it yes.
export const PAGE_GATES = {
    child: { cough: 'hasCough', diarrhea: 'hasDiarrhea', fever: 'hasFever', ear: 'hasEarProblem' },
    infant: { jaundice: 'hasJaundice', diarrhea: 'hasDiarrhea' },
};
// Tables shown on a page, so a classification is only picked out once the
// health worker has started on that page.
export const DANGER_SIGNS = ['notAbleToDrink', 'vomitsEverything', 'historyOfConvulsions', 'lethargicUnconscious', 'convulsingNow'];
export const DANGER_LABELS = {
    notAbleToDrink: 'Not able to drink or breastfeed',
    vomitsEverything: 'Vomits everything',
    historyOfConvulsions: 'Has had convulsions',
    lethargicUnconscious: 'Lethargic or unconscious',
    convulsingNow: 'Convulsing now',
};

const T = (key) => ({ type: 'toggle', key });
// The fast-breathing cut-off depends on the age: no age, no decision.
const hasAge = (p) => String(p?.ageMonths ?? '').trim() !== '' && Number(p.ageMonths) > 0;
const V = (key, opts) => ({ type: 'value', key, ...opts });

// English printed line -> action. `part:page:line` wins over `part:line`
// where the same words mean another sign on another page.
const MAP = {
    // ---- Sick child ----
    'child:convulsing now': T('convulsingNow'),
    'child:not able to drink or breastfeed': T('notAbleToDrink'),
    'child:vomits everything': T('vomitsEverything'),
    'child:has had convulsions': T('historyOfConvulsions'),
    'child:lethargic or unconscious': T('lethargicUnconscious'),
    'child:diarrhea:lethargic or unconscious': T('lethargic'),
    'child:any general danger sign': { type: 'danger' },
    'child:stridor in a calm child': T('stridor'),
    'child:chest indrawing': T('chestIndrawing'),
    'child:fast breathing': V('breathRate', { unit: 'breaths / minute', label: 'Breaths in one minute', needsAge: true, flag: 'fastBreathing', on: (n, p) => hasAge(p) && n >= (Number(p.ageMonths) < 12 ? 50 : 40) }),
    'child:sunken eyes': T('sunkenEyes'),
    'child:not able to drink or drinking poorly': T('drinkPoorly'),
    'child:skin pinch goes back very slowly': T('pinchVerySlow'),
    'child:restless, irritable': T('restlessIrritable'),
    'child:drinks eagerly, thirsty': T('drinkEagerly'),
    'child:skin pinch goes back slowly': T('pinchSlow'),
    'child:diarrhoea for 14 days or more': V('diarrheaDays', { unit: 'days', label: 'For how many days?', on: (n) => n >= 14 }),
    'child:blood in the stool': T('bloodInStool'),
    'child:stiff neck': T('neckStiffness'),
    'child:positive malaria test (falciparum or vivax)': { type: 'choose', key: 'malariaTest', value: 'positive' },
    'child:negative malaria test': { type: 'choose', key: 'malariaTest', value: 'negative' },
    'child:clouding of the cornea': T('corneaClouding'),
    'child:deep or extensive mouth ulcers': T('deepExtensiveUlcers'),
    'child:pus draining from the eye': T('pusFromEye'),
    'child:mouth ulcers': T('mouthUlcers'),
    'child:measles now or within the last 3 months': T('measlesRash'),
    'child:tender swelling behind the ear': T('tenderSwelling'),
    'child:ear pain': T('earPain'),
    'child:pus seen draining from the ear and discharge reported for less than 14 days': V('earDischargeDays', { unit: 'days', label: 'Discharge for how many days?', also: { earDischarge: true }, on: (n) => n > 0 && n < 14 }),
    'child:pus seen draining from the ear and discharge reported for 14 days or more': V('earDischargeDays', { unit: 'days', label: 'Discharge for how many days?', also: { earDischarge: true }, on: (n) => n >= 14 }),
    'child:oedema of both feet': T('edema'),
    'child:medical complication present': T('medicalComplication'),
    'child:not able to finish rutf portion': { type: 'choose', key: 'appetiteTest', value: 'failed' },
    'child:and able to finish rutf portion and no medical complication': { type: 'choose', key: 'appetiteTest', value: 'passed' },
    'child:able to finish rutf portion and no medical complication': { type: 'choose', key: 'appetiteTest', value: 'passed' },
    'child:severe palmar pallor': { type: 'choose', key: 'pallor', value: 'severePallor' },
    'child:some palmar pallor': { type: 'choose', key: 'pallor', value: 'somePallor' },
    'child:no palmar pallor': { type: 'choose', key: 'pallor', value: 'noPallor' },
    // ---- Young infant ----
    'infant:not able to feed or not feeding well': T('notFeedingWell'),
    'infant:convulsions': T('convulsions'),
    'infant:movement only when stimulated or no movement at all': T('movementOnlyStimulatedNoMovement'),
    'infant:diarrhea:movement only when stimulated or no movement at all': T('diarrheaMovement'),
    'infant:fast breathing (60 breaths per minute or more)': V('breathRate', { unit: 'breaths / minute', label: 'Breaths in one minute', flag: 'fastBreathing', on: (n) => n >= 60 }),
    'infant:severe chest indrawing': T('severeChestIndrawing'),
    'infant:fever (37.5 °c or above)': { type: 'measure', fields: ['tempC'], on: (p) => Number(p.tempC) >= 37.5 },
    'infant:low body temperature': { type: 'measure', fields: ['tempC'], on: (p) => Number(p.tempC) > 0 && Number(p.tempC) < 35.5 },
    'infant:low body temperature (less than 35.5 °c)': { type: 'measure', fields: ['tempC'], on: (p) => Number(p.tempC) > 0 && Number(p.tempC) < 35.5 },
    'infant:umbilicus red or draining pus': T('umbilicusRedDraining'),
    'infant:skin pustules': T('skinPustules'),
    'infant:pus draining from the eye': T('pusFromEyes'),
    'infant:any jaundice if age less than 24 hours': T('jaundiceFirst24h'),
    'infant:yellow palms and soles at any age': T('jaundiceSolesPalms'),
    'infant:jaundice in an infant weighing less than 2.5 kg': T('jaundiceLowWeight'),
    'infant:jaundice appearing after 24 hours of age': { type: 'choose', key: 'hasJaundice', value: true },
    'infant:no jaundice': { type: 'choose', key: 'hasJaundice', value: false },
    'infant:sunken eyes': T('diarrheaSunkenEyes'),
    'infant:restless, irritable': T('diarrheaRestless'),
    'infant:skin pinch goes back very slowly': T('pinchVerySlow'),
    'infant:skin pinch goes back slowly': T('pinchSlow'),
    'infant:diarrhoea lasting 14 days or more': V('diarrheaDays', { unit: 'days', label: 'For how many days?', on: (n) => n >= 14 }),
    'infant:blood in the stool': T('bloodInStool'),
    'infant:feeding difficulty': { type: 'choose', key: 'diffFeeding', value: 'yes' },
    'infant:less than 8 breastfeeds in 24 hours': V('breastfeedTimes', { unit: 'times', label: 'Breastfeeds in 24 hours', also: { breastfed: 'yes' }, on: (n) => n < 8 }),
    'infant:receives other foods or drinks': { type: 'choose', key: 'otherFoods', value: 'yes' },
    'infant:low weight for age': T('weightForAgeLow'),
    'infant:thrush (ulcers or white patches in mouth)': T('thrush'),
    'infant:not well positioned': { type: 'choose', key: 'wellPositioned', value: 'no' },
    'infant:not well attached to the breast': { type: 'choose', key: 'goodAttachment', value: 'notWell' },
    'infant:not suckling effectively': { type: 'choose', key: 'suckingEffectively', value: 'notEffective' },
};

// Malnutrition lines read from the measurements.
const MEASURE_LINES = [
    { re: /^(or |and )?wfh\/l .*-3 z-?scores? or muac less than 11\.5/, fields: ['weightKg', 'lengthCm', 'muacCm'], on: (p, z) => z === 'Less than -3Z' || (Number(p.muacCm) > 0 && Number(p.muacCm) < 11.5) },
    { re: /wfh\/l less than -3/, fields: ['weightKg', 'lengthCm'], on: (p, z) => z === 'Less than -3Z' },
    { re: /wfh\/l -3 up to -2/, fields: ['weightKg', 'lengthCm'], on: (p, z) => z === 'Between -3 and -2 Z' },
    { re: /wfh\/l -2 z-?scores? or more/, fields: ['weightKg', 'lengthCm'], on: (p, z) => z === '-2 Z or more' },
    { re: /muac less than 11\.5/, fields: ['muacCm'], on: (p) => Number(p.muacCm) > 0 && Number(p.muacCm) < 11.5 },
    { re: /muac 11\.5 up to 12\.5/, fields: ['muacCm'], on: (p) => Number(p.muacCm) >= 11.5 && Number(p.muacCm) < 12.5 },
    { re: /muac 12\.5 cm or more/, fields: ['muacCm'], on: (p) => Number(p.muacCm) >= 12.5 },
];

/** What tapping one printed sign line does, or null when it is plain text. */
export function signAction(part, pageId, line) {
    const n = normSign(line);
    if (!n) return null;
    const hit = MAP[`${part}:${pageId}:${n}`] || MAP[`${part}:${n}`];
    if (hit) return hit;
    if (part === 'child') {
        const m = MEASURE_LINES.find((x) => x.re.test(n));
        if (m) return { type: 'measure', fields: m.fields, on: m.on };
    }
    return null;
}

/** The child's z-score status from the measurements, or null. */
export function zStatusOf(patient = {}) {
    const r = weightForHeight({ sex: patient.sex || 'male', ageMonths: patient.ageMonths, weightKg: patient.weightKg, lengthCm: patient.lengthCm });
    return r.zScore === null || r.zScore === undefined ? null : r.status;
}

/** Is the sign present for this child (circled on the chart)? */
export function signIsOn(action, raw = {}, patient = {}) {
    if (!action) return false;
    switch (action.type) {
    case 'toggle': return raw[action.key] === true;
    case 'choose': return raw[action.key] === action.value;
    case 'danger': return DANGER_SIGNS.some((k) => raw[k] === true);
    case 'value': {
        const v = parseFloat(raw[action.key]);
        return Number.isFinite(v) && action.on(v, patient);
    }
    case 'measure': return !!action.on(patient, zStatusOf(patient));
    default: return false;
    }
}

/** The answers after a plain tap on a toggle / choose line (and the page's question). */
export function tapSign(action, raw = {}, part, pageId) {
    const gate = PAGE_GATES[part]?.[pageId];
    const next = { ...raw };
    if (gate && next[gate] !== false) next[gate] = true;
    if (action.type === 'toggle') next[action.key] = raw[action.key] !== true;
    if (action.type === 'choose') next[action.key] = raw[action.key] === action.value ? (typeof action.value === 'boolean' ? null : '') : action.value;
    // "Jaundice appearing after 24 hours" / "No jaundice" answer the jaundice question itself.
    if (action.key === 'hasJaundice') next.hasJaundice = raw.hasJaundice === action.value ? null : action.value;
    return next;
}

/** The findings the engine classifies with, for the child or the infant. */
export function findingsFor(part, raw = {}, patient = {}) {
    if (part === 'infant') return computeInfantFindings(raw, patient.tempC);
    return computeChildFindings({ ...raw, muacCm: patient.muacCm || raw.muacCm || '' }, zStatusOf(patient) || '');
}

/**
 * The classification row picked out on each table: the first row whose rule
 * the child's findings match (red, then yellow, then green), as the booklet
 * is read. Only for tables on a page the health worker has started.
 * Returns { [catKey]: ruleIndex }.
 */
export function matchedRows(categories = {}, findings = {}, catKeys = []) {
    const out = {};
    catKeys.forEach((k) => {
        const rules = categories[k]?.rules || [];
        const i = rules.findIndex((r) => ruleMatches(r, findings));
        if (i !== -1) out[k] = i;
    });
    return out;
}

/** Age in months for the dose tables: months for a child, from days for an infant. */
export function doseAge(part, patient = {}) {
    if (part === 'infant') {
        const d = parseFloat(patient.ageDays);
        return Number.isFinite(d) && d > 0 ? d / 30.44 : infantAgeInMonths(patient.ageText);
    }
    const m = parseFloat(patient.ageMonths);
    return Number.isFinite(m) ? m : 0;
}
