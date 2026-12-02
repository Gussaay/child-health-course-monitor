// The interactive chart, from the recording form filled in its pop-up.
//
// The chart itself is the printed booklet and is not typed into. Once the
// health worker fills "Fill recording form for this chart", the chart shows
// for that child:
//   - the classification row the child's findings give, picked out;
//   - a red circle round each ASK / LOOK, LISTEN, FEEL line (and the page's
//     question) whose answer decided that classification;
//   - the dose for the child in every dose tag.
// The findings and the classification come from the same engine as the form,
// with the form's own keys.
//
// No React or Firebase here, so the rules can be tested on their own.
import { computeChildFindings, computeInfantFindings, infantAgeInMonths, ruleMatches } from '../imnci/engine';
import { weightForHeight } from '../imnci/whz';

/** The question a page asks first ("Does the child have cough?"). */
export const PAGE_GATES = {
    child: { cough: 'hasCough', diarrhea: 'hasDiarrhea', fever: 'hasFever', ear: 'hasEarProblem' },
    infant: { jaundice: 'hasJaundice', diarrhea: 'hasDiarrhea' },
};
const GATE_KEYS = new Set(Object.values(PAGE_GATES).flatMap((g) => Object.values(g)));

/** The recording-form section of each chart chapter (the form keeps anaemia with nutrition). */
export const FORM_SECTION = {
    child: { danger: 'danger', cough: 'cough', diarrhea: 'diarrhea', fever: 'fever', ear: 'ear', malnutrition: 'malnutrition', anemia: 'malnutrition' },
    infant: { bacterial_infection: 'bacterial_infection', jaundice: 'jaundice', diarrhea: 'diarrhea', feeding_problem: 'feeding_problem' },
};

const DANGER = ['notAbleToDrink', 'vomitsEverything', 'historyOfConvulsions', 'lethargicUnconscious', 'convulsingNow'];

// A finding the rules use -> the form answers it is worked out from. A key
// not listed is a form answer itself. `whz` stands for weight and length.
// Where an answer can be present without making the finding true (a normal
// MUAC beside oedema, a normal temperature), a [key, test] pair says when it
// counted, so only what decided the classification is circled.
const muac = (a) => parseFloat(a.muacCm);
const hasMuac = (a) => Number.isFinite(muac(a)) && muac(a) > 0;
const SAM_Z = ['whz', (a) => a.whz === 'Less than -3Z'];
const SAM_MUAC = ['muacCm', (a) => hasMuac(a) && muac(a) < 11.5];
const temp = (a) => parseFloat(a.tempC);
const FROM = {
    child: {
        hasDangerSign: DANGER,
        severeDehydration: ['lethargic', 'lethargicUnconscious', 'sunkenEyes', 'drinkPoorly', 'notAbleToDrink', 'pinchVerySlow'],
        someDehydration: ['restlessIrritable', 'sunkenEyes', 'drinkEagerly', 'pinchSlow'],
        dehydrationPresent: ['lethargic', 'lethargicUnconscious', 'restlessIrritable', 'sunkenEyes', 'drinkPoorly', 'notAbleToDrink', 'drinkEagerly', 'pinchVerySlow', 'pinchSlow'],
        diarrhea14Days: ['diarrheaDays'],
        malariaTestPositive: [['malariaTest', (a) => a.malariaTest === 'positive']],
        measlesNowOrRecent: ['measlesRash', 'measles3Months'],
        earDischargeAcute: ['earDischarge'],
        earDischargeChronic: ['earDischarge', 'pusFromEar'],
        samWithComplications: ['edema', SAM_Z, SAM_MUAC, 'medicalComplication', ['appetiteTest', (a) => a.appetiteTest === 'failed']],
        samWithoutComplications: [SAM_Z, SAM_MUAC, ['appetiteTest', (a) => a.appetiteTest === 'passed']],
        moderateAcuteMalnutrition: [['whz', (a) => a.whz === 'Between -3 and -2 Z'], ['muacCm', (a) => hasMuac(a) && muac(a) >= 11.5 && muac(a) < 12.5]],
        noMalnutrition: [['whz', (a) => a.whz === '-2 Z or more'], ['muacCm', (a) => hasMuac(a) && muac(a) >= 12.5]],
        severePalmarPallor: ['pallor'],
        somePalmarPallor: ['pallor'],
        noPalmarPallor: ['pallor'],
    },
    infant: {
        possibleSevereDisease: ['notFeedingWell', 'convulsions', 'convulsingNow', 'movementOnlyStimulatedNoMovement', 'fastBreathing', 'severeChestIndrawing', 'fever38', 'lowTemp35_5', ['tempC', (a) => temp(a) >= 37.5 || (temp(a) > 0 && temp(a) < 35.5)]],
        localBacterialInfection: ['umbilicusRedDraining', 'pusFromEyes', 'skinPustules'],
        jaundiceSevere: ['jaundiceFirst24h', 'jaundiceSolesPalms', 'jaundiceLowWeight'],
        jaundiceAfter24h: ['hasJaundice'],
        noJaundice: ['hasJaundice'],
        severeDehydration: ['diarrheaMovement', 'diarrheaSunkenEyes', 'pinchVerySlow'],
        someDehydration: ['diarrheaRestless', 'diarrheaSunkenEyes', 'pinchSlow'],
        dehydrationPresent: ['diarrheaMovement', 'diarrheaRestless', 'diarrheaSunkenEyes', 'pinchVerySlow', 'pinchSlow'],
        diarrhea14Days: ['diarrheaDays'],
        feedingProblem: ['diffFeeding', 'breastfed', 'breastfeedTimes', 'otherFoods', 'weightForAgeLow', 'thrush', 'wellPositioned', 'goodAttachment', 'suckingEffectively'],
        feedsLessThan8Times: ['breastfeedTimes'],
        notBreastfeeding: ['breastfed'],
        receivesOtherFoods: ['otherFoods'],
        lowWeightForAge: ['weightForAgeLow'],
        notWellPositioned: ['wellPositioned'],
        notWellAttached: ['goodAttachment'],
        notSucklingEffectively: ['suckingEffectively'],
    },
};

// Is this form answer one that counts towards a classification? (A tick, a
// "yes", an abnormal answer; for the measurements, any value.)
const ABNORMAL = {
    diffFeeding: (v) => v === 'yes' || v === true,
    breastfed: (v) => v === 'no',
    breastfeedTimes: (v, a) => a.breastfed === 'yes' && Number.isFinite(parseInt(v, 10)) && parseInt(v, 10) < 8,
    otherFoods: (v) => v === 'yes',
    wellPositioned: (v) => v === 'no',
    goodAttachment: (v) => v === 'notWell',
    suckingEffectively: (v) => v === 'notEffective',
    appetiteTest: (v) => v === 'passed' || v === 'failed',
    hasJaundice: (v) => v === true || v === false,
};
const answered = (key, a) => {
    const v = a[key];
    if (ABNORMAL[key]) return ABNORMAL[key](v, a);
    if (typeof v === 'boolean') return v;
    return v !== null && v !== undefined && String(v).trim() !== '';
};

// The printed ASK / LOOK, LISTEN, FEEL lines (English, as the booklet and
// bookletLayout.js word them) -> the form answers each one records. The first
// pattern that fits a line wins, so the narrower ones come first.
const LINES = {
    child: {
        danger: [[/not able to drink/i, ['notAbleToDrink']], [/vomit/i, ['vomitsEverything']], [/had convulsions/i, ['historyOfConvulsions']], [/lethargic|unconscious/i, ['lethargicUnconscious']], [/convulsing now/i, ['convulsingNow']]],
        cough: [[/count the breaths/i, ['fastBreathing', 'breathRate']], [/chest indrawing/i, ['chestIndrawing']], [/stridor/i, ['stridor']]],
        diarrhea: [[/how long/i, ['diarrheaDays']], [/blood/i, ['bloodInStool']], [/general condition/i, ['lethargic', 'lethargicUnconscious', 'restlessIrritable']], [/sunken eyes/i, ['sunkenEyes']], [/offer fluid|drink/i, ['drinkPoorly', 'notAbleToDrink', 'drinkEagerly']], [/pinch/i, ['pinchVerySlow', 'pinchSlow']]],
        fever: [[/every day/i, ['dailyFever7Days']], [/how long/i, ['feverDays']], [/measles within/i, ['measles3Months']], [/stiff neck/i, ['neckStiffness']], [/mouth ulcers|cornea/i, ['mouthUlcers', 'deepExtensiveUlcers', 'pusFromEye', 'corneaClouding']], [/rash/i, ['measlesRash']], [/malaria test/i, ['malariaTest']]],
        ear: [[/ear pain/i, ['earPain']], [/ear discharge/i, ['earDischarge']], [/pus draining/i, ['pusFromEar']], [/tender swelling/i, ['tenderSwelling']]],
        malnutrition: [[/medical complication|appetite/i, ['medicalComplication', 'appetiteTest']], [/oedema|edema/i, ['edema']], [/z-score|wfh/i, ['whz']], [/muac/i, ['muacCm']]],
        anemia: [[/pallor/i, ['pallor']]],
    },
    infant: {
        bacterial_infection: [[/not able to feed|feeding well/i, ['notFeedingWell']], [/had convulsions/i, ['convulsions']], [/convulsing now/i, ['convulsingNow']], [/movement/i, ['movementOnlyStimulatedNoMovement']], [/count the breaths/i, ['fastBreathing', 'breathRate']], [/chest indrawing/i, ['severeChestIndrawing']], [/temperature/i, ['tempC', 'fever38', 'lowTemp35_5']], [/umbilicus/i, ['umbilicusRedDraining']], [/pustules/i, ['skinPustules']], [/pus draining from the eyes/i, ['pusFromEyes']]],
        jaundice: [[/less than 2\.5/i, ['jaundiceLowWeight']], [/palms|soles/i, ['jaundiceSolesPalms']], [/have jaundice/i, ['hasJaundice', 'jaundiceFirst24h']]],
        diarrhea: [[/how long/i, ['diarrheaDays']], [/blood/i, ['bloodInStool']], [/general condition/i, ['diarrheaMovement', 'diarrheaRestless']], [/sunken eyes/i, ['diarrheaSunkenEyes']], [/pinch/i, ['pinchVerySlow', 'pinchSlow']]],
        feeding_problem: [[/assess breastfeeding/i, ['wellPositioned', 'goodAttachment', 'suckingEffectively']], [/feeding difficulty/i, ['diffFeeding']], [/breastfed/i, ['breastfed', 'breastfeedTimes']], [/other foods/i, ['otherFoods']], [/weight for age/i, ['weightForAgeLow']], [/thrush/i, ['thrush']]],
    },
};

/** The form answers a printed assess line records ([] for a line that records none). */
export function lineKeys(part, pageId, line) {
    const hit = (LINES[part]?.[pageId] || []).find(([re]) => re.test(String(line || '')));
    return hit ? hit[1] : [];
}

/** The child's z-score status from the measurements, or null. */
export function zStatusOf(patient = {}) {
    const r = weightForHeight({ sex: patient.sex || 'male', ageMonths: patient.ageMonths, weightKg: patient.weightKg, lengthCm: patient.lengthCm });
    return r.zScore === null || r.zScore === undefined ? null : r.status;
}

/** The findings the engine classifies with, from the form's answers. */
export function findingsFor(part, assessments = {}, patient = {}) {
    if (part === 'infant') return computeInfantFindings(assessments, patient.tempC);
    return computeChildFindings(assessments, zStatusOf(patient) || '');
}

/**
 * The classification row the child's findings give on each table: the first
 * row whose rule matches (red, then yellow, then green), as the booklet is
 * read. Returns { [catKey]: ruleIndex }.
 */
export function matchedRows(categories = {}, findings = {}, catKeys = Object.keys(categories)) {
    const out = {};
    catKeys.forEach((k) => {
        const rules = categories[k]?.rules || [];
        const i = rules.findIndex((r) => ruleMatches(r, findings));
        if (i !== -1) out[k] = i;
    });
    return out;
}

/**
 * The form answers that decided the classifications picked out on the given
 * tables: the matched rule's conditions that hold, traced back to the answers
 * they come from. The page questions (hasCough...) are returned as such.
 */
export function decidingKeys(part, categories = {}, matched = {}, findings = {}, assessments = {}, patient = {}) {
    const keys = new Set();
    const a = { ...assessments, tempC: patient.tempC, whz: zStatusOf(patient) || '' };
    const add = (k) => {
        if (FROM[part]?.[k]) {
            FROM[part][k].forEach((x) => {
                const [key, counted] = Array.isArray(x) ? x : [x, (v) => answered(x, v)];
                if (counted(a)) keys.add(key);
            });
            return;
        }
        if (GATE_KEYS.has(k)) { if (findings[k] === true) keys.add(k); return; }
        if (answered(k, a)) keys.add(k);
    };
    Object.entries(matched).forEach(([catKey, i]) => {
        const rule = categories[catKey]?.rules?.[i];
        if (!rule) return;
        (rule.requires || []).forEach(add);
        (rule.conditions || []).filter((c) => findings[c] === true).forEach(add);
    });
    return keys;
}

/** Age in months for the dose tables: months for a child, from the typed age for an infant. */
export function doseAge(part, patient = {}) {
    if (part === 'infant') {
        const d = parseFloat(patient.ageDays);
        return Number.isFinite(d) && d > 0 ? d / 30.44 : infantAgeInMonths(patient.ageDaysWeeks);
    }
    const m = parseFloat(patient.ageMonths);
    return Number.isFinite(m) ? m : 0;
}
