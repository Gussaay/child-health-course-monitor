// Small & Sick Newborn: the calculations of the book. Each calculator does only
// what the guideline prints (its formula, or its dose per kg); its printed
// words are shown with it, and the section it comes from is a tap away.
//
// A calculator: { id, title, sec (section), fields, run(values) -> results, printed }
//   field:  { k, label, unit, def, kind: 'number' | 'select', options: [[value, label]] }
//   result: { label, value (number or text), unit, digits, tone: 'warn' }
// The baby's weight is shared by every calculator (field 'wt').

export const num = (x) => {
    const n = typeof x === 'number' ? x : parseFloat(String(x ?? '').replace(',', '.'));
    return Number.isFinite(n) ? n : NaN;
};
const ok = (...xs) => xs.every((x) => Number.isFinite(x));
const pos = (...xs) => ok(...xs) && xs.every((x) => x > 0);

/** A number for the screen: up to `digits` decimals, without trailing zeros. */
export function fmt(x, digits = 1) {
    if (!Number.isFinite(x)) return '—';
    const f = 10 ** digits;
    return String(Math.round(x * f) / f);
}
const range = (lo, hi, digits = 1) => (lo === hi ? fmt(lo, digits) : `${fmt(lo, digits)} – ${fmt(hi, digits)}`);

const WT = { k: 'wt', label: 'Weight', unit: 'kg', kind: 'number' };

// ---- Doses per kg, as printed ------------------------------------------------
// [drug, the dose as printed, section, lo per kg, hi per kg, unit]
export const DOSES = [
    ['Epinephrine 1:10,000 (0.1mg/ml) — UVC / IV (or Intraosseous)', 'UVC / IV (or Intraosseous) dose 0.1- 0.3 ml/kg (0.2ml/kg) follow with a 3ml flush NS', '1.3', 0.1, 0.3, 'ml'],
    ['Epinephrine 1:10,000 (0.1mg/ml) — ETT', 'ETT dose 0.5 – 1 ml/kg', '1.3', 0.5, 1, 'ml'],
    ['Volume expansion', 'Dose = 10 mL/kg · Route = Umbilical vein · Rate = Over 5 to 10 minutes', '1.3', 10, 10, 'ml'],
    ['Survanta®', 'Survanta®: 100mg/kg =4 ml/ Kg, can be repeated in 6 hours.', '2.8', 4, 4, 'ml'],
    ['Curosurf®', 'Curosurf®: 1.25ml/kg, can be repeated in 12 hours', '2.8', 1.25, 1.25, 'ml'],
    ['Infasurf® (Calfactant)', 'Infasurf® (Calfactant) 3ml/kg: can be repeated in 12 hours.', '2.8', 3, 3, 'ml'],
    ['Caffeine citrate — loading', 'Loading dose: 20 mg/kg/dose.', '2.8', 20, 20, 'mg'],
    ['Caffeine citrate — maintenance', 'Maintenance: 10 mg/kg/dose once daily.', '2.8', 10, 10, 'mg'],
    ['Hydrocortisone (refractory hypotension)', 'intravenous hydrocortisone (1 mg/kg/dose every 8 hours)', '2.8', 1, 1, 'mg'],
    ['Sildenafil (PO/NG)', '1–2 mg/kg q6h', '2.9', 1, 2, 'mg'],
    ['Milrinone — loading', 'Loading: 50 mcg/kg over ≥60 min (omit loading if hypotensive/renal compromise)', '2.9', 50, 50, 'mcg'],
    ['Ibuprofen IV (PDA < 7 days) — first dose', 'IV Ibuprofen: 10 mg/kg initial dose, then 5 mg/kg at 24-hour intervals × 2 doses', '3.2', 10, 10, 'mg'],
    ['Ibuprofen IV (PDA < 7 days) — next 2 doses', 'then 5 mg/kg at 24-hour intervals × 2 doses', '3.2', 5, 5, 'mg'],
    ['Ibuprofen oral (PDA ≥ 7 days) — Day 1', 'Oral Ibuprofen: 20 mg/kg on Day 1, then 10 mg/kg daily × 2 days', '3.2', 20, 20, 'mg'],
    ['Ibuprofen oral (PDA ≥ 7 days) — next 2 days', 'then 10 mg/kg daily × 2 days', '3.2', 10, 10, 'mg'],
    ['Paracetamol (PDA)', 'Start Paracetamol 15 mg/kg every 6 hours for 5–7 days', '3.2', 15, 15, 'mg'],
    ['Fluid bolus (shock)', 'Administer 10–20 mL/kg isotonic saline bolus if perfusion poor', '3.3', 10, 20, 'ml'],
    ['Hydrocortisone (shock)', '1 mg/kg IV bolus · 0.5–1 mg/kg IV every 8 hours', '3.3', 1, 1, 'mg'],
    ['Adenosine — first', 'Rapid push of adenosine; 0.2 mg/kg IV', '3.4', 0.2, 0.2, 'mg'],
    ['Adenosine — second', 'Rapid push of adenosine 0.3-0.4 mg/kg IV', '3.4', 0.3, 0.4, 'mg'],
    ['Esmolol — bolus', 'Esmolol 500 mcg/kg IV; 500 mcg/kg rapid IV bolus followed by 50–200 mcg/kg/min', '3.4', 500, 500, 'mcg'],
    ['Amiodarone — loading', 'Amiodarone 5 mg/kg IV; Loading 5 mg/kg over 20–60 min (infusion rate not exceeding 0.25 mg/kg/min)', '3.4', 5, 5, 'mg'],
    ['Calcium gluconate — bolus (symptomatic hypocalcaemia)', 'an initial bolus of Ca gluconate 1 – 2 ml/kg', '4.1', 1, 2, 'ml'],
    ['MgSO4 50% (4mEq/ml) — maintenance', 'MgSo4 50%, (4mEq/ml), in a dose of 0.8 mEq / kg i.e. 0.2 ml/ kg added to the 24 hr fluid', '4.1', 0.2, 0.2, 'ml'],
    ['Frusemide (fluid overload)', 'Frusemide 2-4mg/kg iv, maximum 12mg/kg/day', '4.9', 2, 4, 'mg'],
    ['Iron — treatment (elemental)', 'Start or increase oral elemental iron: 3 mg/kg/dose, 12-hourly', '6.1', 3, 3, 'mg'],
    ['Iron — prophylactic (elemental)', 'prophylactic dose: 1–2 mg/kg/dose once daily', '6.1', 1, 2, 'mg'],
    ['10% dextrose bolus', 'Give IV 10% glucose 2.5ml/kg.', '5.3', 2.5, 2.5, 'ml'],
    ['40% dextrose gel', '40% dextrose gel 200mg/kg massaged into the buccal mucosa', '5.3', 200, 200, 'mg'],
    ['Glucagon IM', 'intramuscular glucagon (200 micrograms/kg)', '5.3', 200, 200, 'mcg'],
    ['Calcium gluconate 10% during exchange', 'Give 10% calcium gluconate (1 mL/kg slow IV) after every ~100 mL of blood exchanged', '5.7', 1, 1, 'ml'],
    ['Packed red cells', 'Transfuse 15 ml/kg Packed Red Blood Cells (RBCs) per transfusion', '6.1', 15, 15, 'ml'],
    ['Fresh frozen plasma (FFP)', 'The standard dose of FFP is 10–20 mL/kg, infused over 30-60 minutes.', '6.3', 10, 20, 'ml'],
    ['Platelets', 'The typical dose of platelet transfusion is 15–20 mL/kg. Transfuse 20 ml/kg for babies with the platelet count < 50 x 109/L, and 15 ml/kg for babies with higher counts.', '6.4', 15, 20, 'ml'],
    ['Phenobarbital — loading', 'Loading dose: 20 mg/kg intravenous (IV) in 10 minutes', '7.1', 20, 20, 'mg'],
    ['Phenobarbital — additional loading', 'additional loading doses of 5 to 10 mg/kg IV in ten minutes may be given.', '7.1', 5, 10, 'mg'],
    ['Phenobarbital — maintenance (per day)', 'Maintenance dose: 3 to 5 mg/kg/day orally (PO) or IV every 12 hours', '7.1', 3, 5, 'mg'],
    ['Levetiracetam — loading', 'Loading dose: 20-40 mg/kg IV', '7.1', 20, 40, 'mg'],
    ['Levetiracetam — maintenance (per day)', 'Maintenance dose: 5-10 mg/kg/day every 12 hours', '7.1', 5, 10, 'mg'],
    ['Phenytoin — loading', 'Loading dose: 15 to 20 mg/kg IV', '7.1', 15, 20, 'mg'],
    ['Phenytoin — maintenance (per day)', 'Maintenance dose: 4 to 8 mg/kg/day every 8 hours', '7.1', 4, 8, 'mg'],
    ['Diazepam', 'Diazepam: 0.25-0.5 mg/kg/dose IV', '7.1', 0.25, 0.5, 'mg'],
    ['Lorazepam', 'Lorazepam: 0.05 to 0.1 mg/kg/dose IV', '7.1', 0.05, 0.1, 'mg'],
    ['Midazolam', 'Midazolam: 0.15 mg/kg/dose IV', '7.1', 0.15, 0.15, 'mg'],
    ['Lidocaine — loading', 'Loading dose: of 2 mg/kg IV over 10 minutes', '7.1', 2, 2, 'mg'],
    ['Ampicillin (first week: every 12 hours; after: every 8 hours)', 'Ampicillin IM/IV 50 mg/kg every 12 hours in the first week of life and every 8 hours after the first week of life', '9.4', 50, 50, 'mg'],
    ['Gentamicin — first week of life (once a day)', 'Gentamicin IM/IV 5 mg/kg once a day in the first week of life', '9.4', 5, 5, 'mg'],
    ['Gentamicin — after the first week (once a day)', '7.5 mg/kg once a day after the first week of life', '9.4', 7.5, 7.5, 'mg'],
    ['Cloxacillin (first week: every 12 hours; after: every 8 hours)', 'cloxacillin IM/IV 50 mg/kg every 12 hours in the first week of life and every 8 hours after the first week of life', '9.4', 50, 50, 'mg'],
    ['Amoxicillin oral', 'Oral amoxicillin 50 mg/kg every 12 hours for at least 7 days', '9.4', 50, 50, 'mg'],
    ['Cefotaxime (first week: every 12 hrs; after: every 6 hrs)', 'Cefotaxime (IM/IV) — 50 mg/kg every 12 hrs (first week) · every 6 hrs (after first week)', '9.4', 50, 50, 'mg'],
    ['Ceftriaxone', 'Ceftriaxone (IM/IV) — 100 mg/kg once daily (any age)', '9.4', 100, 100, 'mg'],
    ['Paracetamol (fever)', 'Paracetamol, orally, 10mg/kg/dose, 6-hourly when needed until fever subsides.', '9.5', 10, 10, 'mg'],
    ['Aciclovir', 'aciclovir IV 20 mg/kg 8-hrly', '9.2', 20, 20, 'mg'],
    ['Cefotaxime single dose', 'Give single dose cefotaxime 100 mg/kg IV', '9.2', 100, 100, 'mg'],
    ['Artesunate IV', 'Artesunate IV 3mg/kg for three days.', '9.1', 3, 3, 'mg'],
    ['Isoniazid (H)', 'Isoniazid (H) | 10–15 mg/kg (Max 300 mg/day)', '9.14', 10, 15, 'mg'],
    ['Rifampicin (R)', 'Rifampicin (R) | 15–20 mg/kg (Max 600 mg/day)', '9.14', 15, 20, 'mg'],
    ['Pyrazinamide (Z)', 'Pyrazinamide (Z) | 30–40 mg/kg (Max 2g/day)', '9.14', 30, 40, 'mg'],
    ['Ethambutol (E)', 'Ethambutol (E) | 20–25 mg/kg (Max 1g/day)', '9.14', 20, 25, 'mg'],
    ['Trimethoprim (night-time)', 'trimethoprim 2 mg/kg as single night-time dose', '11.11', 2, 2, 'mg'],
    ['Sodium chloride 0.9% or HAS 4.5%', 'Infuse either sodium chloride 0.9% or human albumin solution (HAS) 4.5% 20 mL/kg over 1 hr', '11.8', 20, 20, 'ml'],
];

/** The dose of a DOSES row for a weight: '— ' without one. */
export function doseFor(row, wt) {
    const [, , , lo, hi, unit] = row;
    if (!pos(wt)) return '—';
    return `${range(lo * wt, hi * wt, unit === 'mcg' ? 0 : 2)} ${unit}`;
}

// ---- Continuous infusions, as printed ----------------------------------------
// [drug, the dose as printed, section, lowest, highest (mcg/kg/min)]
export const INFUSIONS = [
    ['Dopamine', 'Start 5 mcg/kg/ min · Up to 15 mcg/kg/ min', '3.3', 5, 15],
    ['Dobutamine', 'Start 5 mcg/kg/ min · Up to 20 mcg/kg/ min', '3.3', 5, 20],
    ['Epinephrine', 'Start 0.05 mcg/kg/ min · Up to 1 mcg/kg/ min; titrate by 0.01 mcg/kg/ min increments', '3.3', 0.05, 1],
    ['Norepinephrine', 'Start 0.05–0.1 mcg/kg/ min · Up to 2 mcg/kg/ min', '3.3', 0.05, 2],
    ['Milrinone', 'Maintenance: 0.33 mcg/kg/min, titrate up to 1 mcg/kg/min', '2.9', 0.33, 1],
    ['Prostaglandin E1 (alprostadil)', 'Start 0.05–0.1 mcg/kg/min IV infusion;titrate to lowest effective dose.', '3.1', 0.05, 0.1],
    ['Esmolol', '500 mcg/kg rapid IV bolus followed by 50–200 mcg/kg/min', '3.4', 50, 200],
];

/** ml/h of an infusion: dose (mcg/kg/min), weight (kg), drug (mg) in volume (ml). */
export function infusionRate(dose, wt, mg, ml) {
    if (!pos(dose, wt, mg, ml)) return NaN;
    return (dose * wt * 60) / ((mg * 1000) / ml);
}
/** The dose (mcg/kg/min) that a rate (ml/h) gives. */
export function infusionDose(rate, wt, mg, ml) {
    if (!pos(rate, wt, mg, ml)) return NaN;
    return (rate * ((mg * 1000) / ml)) / (wt * 60);
}

// ---- The calculators ---------------------------------------------------------
/** GIR (mg/kg/min) = % glucose × fluid rate (ml/kg/day) / 144 */
export const gir = (pct, mlKgDay) => (pos(pct, mlKgDay) ? (pct * mlKgDay) / 144 : NaN);
/** Sodium deficit (mEq) = (135 – serum Na) × 0.6 × weight */
export const naDeficit = (na, wt) => (ok(na) && pos(wt) ? (135 - na) * 0.6 * wt : NaN);
/** Volume to be exchanged = blood volume × (observed Hct – desired Hct) / observed Hct */
export const petVolume = (bvPerKg, wt, observed, desired) => (pos(bvPerKg, wt, observed, desired) && observed > desired ? (bvPerKg * wt * (observed - desired)) / observed : NaN);
/** % fluid overload = (total fluid in (L) – total fluid out (L)) × 100 / admission weight (kg) */
export const fluidOverload = (inL, outL, wt) => (ok(inL, outL) && pos(wt) ? ((inL - outL) * 100) / wt : NaN);
/** GFR = height (cm) × k / SCr, k = 0.33 */
export const gfr = (cm, scr, k = 0.33) => (pos(cm, scr) ? (cm * k) / scr : NaN);
/** OI = (mean airway pressure × FiO2 × 100) / PaO2, FiO2 as a fraction */
export const oxygenationIndex = (map, fio2, pao2) => {
    if (!pos(map, fio2, pao2)) return NaN;
    const f = fio2 > 1 ? fio2 / 100 : fio2;
    return (map * f * 100) / pao2;
};
/** Weight change since birth, % (a loss is negative). */
export const weightChange = (birth, now) => (pos(birth, now) ? ((now - birth) * 100) / birth : NaN);
/** 1 mg/dL = 17.1 µmol/L */
export const BILI_FACTOR = 17.1;

/** Gestational age (weeks + days) now, and the age corrected for prematurity. */
export function correctedAge(gaWeeks, gaDays, ageDays) {
    const ga = num(gaWeeks) * 7 + (num(gaDays) || 0);
    const age = num(ageDays);
    if (!pos(ga) || !ok(age) || age < 0) return null;
    const pma = ga + age;
    const early = Math.max(0, 280 - ga);
    const wd = (d) => `${Math.floor(d / 7)} weeks ${Math.round(d % 7)} days`;
    return { pma, pmaText: wd(pma), corrected: age - early, correctedText: age - early >= 0 ? wd(age - early) : `${wd(early - age)} before term (40 weeks)` };
}

const perDay = (mlKgDay, wt) => mlKgDay * wt;

export const CALCS = [
    {
        id: 'fluids', title: 'Daily fluids', sec: '4.1',
        fields: [WT, { k: 'rate', label: 'Fluid', unit: 'ml/kg/day', def: 60 }],
        run: ({ wt, rate }) => (pos(wt, rate) ? [
            { label: 'Total a day', value: fmt(perDay(rate, wt)), unit: 'ml/day' },
            { label: 'Rate', value: fmt(perDay(rate, wt) / 24, 2), unit: 'ml/h' },
            { label: 'Each 3-hourly feed (8 a day)', value: fmt(perDay(rate, wt) / 8), unit: 'ml' },
            ...(rate > 200 ? [{ label: 'Above 200 ml/kg/day', value: 'do not exceed without senior specialist consultation (4.5)', tone: 'warn' }] : []),
        ] : []),
        printed: [
            'The usual start dose for term infant is 60 - 80 ml/kg/day, reaching to 150 ml/kg/day on the 7th day of birth.',
            'Preterm infant needs more fluid, start with 80 – 100 ml/kg/day and reach 160 -180ml/ kg/day on day 7, or even more (up to 200 ml / kg / day)',
            'The daily fluid increment is 10 -20 ml/kg/day',
        ],
    },
    {
        id: 'feeds', title: 'Enteral feeds', sec: '4.5',
        fields: [WT, { k: 'rate', label: 'Feeds', unit: 'ml/kg/day', def: 30 }, { k: 'n', label: 'Feeds a day', kind: 'select', def: '8', options: [['8', '8 (3-hourly)'], ['12', '12 (2-hourly)']] }],
        run: ({ wt, rate, n }) => (pos(wt, rate) ? [
            { label: 'Total a day', value: fmt(perDay(rate, wt)), unit: 'ml/day' },
            { label: 'Each feed', value: fmt(perDay(rate, wt) / (num(n) || 8)), unit: 'ml' },
        ] : []),
        printed: [
            'The starting volume for a term infant is 60mL/kg/24 hours, increased with 30mL/kg/day up to maximum of 150mL/kg/day (4.4)',
            'In babies weighing <1 kg at birth and other high-risk infants, start nutritional feeds at 15–20 mL/kg/day and increase by 15–20 mL/kg/day (trophic feeds).',
            'For babies weighing ≥1 kg at birth, consider starting with nutritional feeds at 30 mL/kg/day and increasing by 30 mL/kg/day,.',
            'Fortification should be started when the infant is tolerating at least 120 mL/kg/day.',
            'Feeding frequency | 3-hourly × 8 feeds in 24 hours. (1.4)',
        ],
    },
    {
        id: 'gir', title: 'Glucose infusion rate (GIR)', sec: '5.4',
        fields: [{ k: 'pct', label: 'Glucose', unit: '%', def: 10 }, { k: 'rate', label: 'Fluid rate', unit: 'ml/kg/day', def: 60 }, { ...WT, optional: true }],
        run: ({ pct, rate, wt }) => {
            const g = gir(pct, rate);
            if (!ok(g)) return [];
            return [
                { label: 'GIR', value: fmt(g, 2), unit: 'mg/kg/min' },
                ...(pos(wt) ? [{ label: 'Rate', value: fmt(perDay(rate, wt) / 24, 2), unit: 'ml/h' }] : []),
                ...(g > 8 ? [{ label: 'GIR > 8 mg/kg/min', value: 'test for hyperinsulinism, contact Endocrinology team (5.3)', tone: 'warn' }] : []),
                ...(g > 10 ? [{ label: 'GIR > 10 mg/kg/min', value: 'Reduce GIR gradually if >10 mg/kg/min', tone: 'warn' }] : []),
            ];
        },
        printed: [
            'Calculate Glucose Infusion Rate (GIR): glucose infusion rate (mg/kg/min) = % glucose x fluid rate (mL/kg/day) / 144',
            'The glucose flow rate is 6 – 8 mg/kg/min (4.1)',
            'Target GIR 4-7 mg/kg/min (hyperglycaemia) · PN: Acceptable GIR is 8–10 mg/kg/min',
            '1 ml D5 = 50 mg glucose · 1 ml D10 = 100 mg glucose · 1 ml D50 = 500 mg glucose. (4.1)',
        ],
    },
    {
        id: 'hypo', title: 'Hypoglycaemia: bolus and infusion', sec: '5.3',
        fields: [WT],
        run: ({ wt }) => (pos(wt) ? [
            { label: '10% glucose bolus (2.5 ml/kg)', value: fmt(2.5 * wt, 2), unit: 'ml' },
            { label: '10% glucose infusion (60 ml/kg/day)', value: `${fmt(60 * wt)} ml/day = ${fmt((60 * wt) / 24, 2)}`, unit: 'ml/h' },
            { label: '40% dextrose gel (200 mg/kg)', value: `${fmt(200 * wt, 0)} mg = ${fmt((200 * wt) / 400, 2)}`, unit: 'ml of 40% gel' },
            { label: 'Glucagon IM (200 micrograms/kg)', value: fmt(200 * wt, 0), unit: 'micrograms' },
        ] : []),
        printed: [
            'Give IV 10% glucose 2.5ml/kg. Start IV infusion of 10% glucose at 60ml/kg/d.',
            '40% dextrose gel 200mg/kg massaged into the buccal mucosa can be given while IV access is obtained OR intramuscular glucagon (200 micrograms/kg).',
            'Increase glucose delivery rate by 2mg/kg/minute by increasing volume and/ or concentration of glucose infusion.',
        ],
    },
    {
        id: 'resus', title: 'Resuscitation drugs', sec: '1.3',
        fields: [WT],
        run: ({ wt }) => (pos(wt) ? [
            { label: 'Epinephrine UVC / IV / IO (0.1–0.3 ml/kg)', value: `${range(0.1 * wt, 0.3 * wt, 2)} (0.2 ml/kg = ${fmt(0.2 * wt, 2)})`, unit: 'ml of 1:10,000' },
            { label: 'Epinephrine ETT (0.5–1 ml/kg)', value: range(0.5 * wt, 1 * wt, 2), unit: 'ml of 1:10,000' },
            { label: 'Volume expansion (10 ml/kg)', value: fmt(10 * wt), unit: 'ml over 5 to 10 minutes' },
        ] : []),
        printed: [
            'Concentration 1:10,000 (0.1mg/ml) · ETT dose 0.5 – 1 ml/kg · UVC / IV (or Intraosseous) dose 0.1- 0.3 ml/kg (0.2ml/kg) follow with a 3ml flush NS · Repeat dose every 3 – 5 minutes',
            'Blood Volume Expansion: Dose = 10 mL/kg · Route = Umbilical vein · Rate = Over 5 to 10 minutes',
        ],
    },
    {
        id: 'sodium', title: 'Sodium deficit', sec: '4.1',
        fields: [WT, { k: 'na', label: 'Serum Na', unit: 'mEq/L' }],
        run: ({ wt, na }) => {
            const d = naDeficit(na, wt);
            if (!ok(d)) return [];
            if (d <= 0) return [{ label: 'Deficit', value: 'none (Na ≥ 135)' }];
            return [
                { label: 'Deficit (135 – Na) × 0.6 × weight', value: fmt(d), unit: 'mEq (mmol)' },
                { label: 'Add ½ of it to the 24 hrs fluid', value: fmt(d / 2), unit: 'mEq' },
                { label: 'As 3% saline (1 ml = 0.5 mEq)', value: fmt(d / 2 / 0.5), unit: 'ml' },
                { label: 'As NS 0.9% (1 ml = 0.154 mEq)', value: fmt(d / 2 / 0.154), unit: 'ml' },
            ];
        },
        printed: [
            'E.g. an infant of 1.4 kg has a serum Na of 118, how would you correct this deficiency? First, determine the deficit by using the above equation: (135–118) x 0.6 x 1.4 = 17 x 0.84 =14.3 mEq or mmol. Then add 1/2 of this (7 mEq) to the 24 hrs fluid.',
            'ml of 3% saline = 0.5 mEq (or mmol). ml of NS (0.9%) = 0.154 mEq (or mmol).',
            'Generally, Na conc % X 0.167 = conc in mEq / ml. The daily Na requirement = 2 -3 mEq / kg/day.',
        ],
    },
    {
        id: 'lytes', title: 'Electrolytes: daily needs', sec: '4.1',
        fields: [WT, { k: 'term', label: 'Baby', kind: 'select', def: 'term', options: [['term', 'Term'], ['preterm', 'Preterm']] }],
        run: ({ wt, term }) => {
            if (!pos(wt)) return [];
            const [klo, khi] = term === 'preterm' ? [2, 3] : [1, 2];
            return [
                { label: 'Sodium (2–3 mEq/kg/day)', value: range(2 * wt, 3 * wt, 2), unit: 'mEq/day' },
                { label: `Potassium (${klo}–${khi} mEq/kg/day)`, value: `${range(klo * wt, khi * wt, 2)} mEq = ${range((klo * wt) / 2, (khi * wt) / 2, 2)}`, unit: 'ml KCl/day' },
                { label: 'Calcium gluconate (6–8 ml/kg/day)', value: range(6 * wt, 8 * wt), unit: 'ml/day' },
                { label: 'MgSO4 50% (0.2 ml/kg)', value: fmt(0.2 * wt, 2), unit: 'ml in the 24 hr fluid' },
            ];
        },
        printed: [
            'The daily Na requirement = 2 -3 mEq / kg/day.',
            'Potassium: The daily requirement is 1 – 2 mEq/kg/day for term infant, and 2-3 mEq / kg /day for preterm infant. Note: 1 ml of KCL = 2 mEq (mmol) of K.',
            'Calcium: The daily requirement in neonate is 6 – 8 ml/kg/day i.e. 600 – 800 mg/kg/day.',
            'MgSo4 50%, (4mEq/ml), in a dose of 0.8 mEq / kg i.e. 0.2 ml/ kg added to the 24 hr fluid.',
        ],
    },
    {
        id: 'weight', title: 'Weight loss since birth', sec: '4.1',
        fields: [{ k: 'birth', label: 'Birth weight', unit: 'kg' }, { ...WT, label: 'Weight today' }],
        run: ({ birth, wt }) => {
            const c = weightChange(birth, wt);
            if (!ok(c)) return [];
            return [{ label: c <= 0 ? 'Loss' : 'Gain', value: fmt(Math.abs(c), 1), unit: `% of birth weight (${fmt(Math.abs(wt - birth) * 1000, 0)} g)` }];
        },
        printed: ['the expected wt loss in the 1st 5 -7 days (normally 10 -15% of birth wt in term infant and 15 -20% in preterm)'],
    },
    {
        id: 'exchange', title: 'Exchange transfusion volume', sec: '5.7',
        fields: [WT],
        run: ({ wt }) => (pos(wt) ? [
            { label: 'Double volume exchange (160–180 ml/kg)', value: range(160 * wt, 180 * wt, 0), unit: 'ml' },
            { label: '10% calcium gluconate (1 ml/kg) after every ~100 ml exchanged', value: fmt(wt, 2), unit: 'ml each time' },
        ] : []),
        printed: [
            'Calculate exchange volume: ≈ 2 × blood volume = 160–180 mL/kg (for term neonates, blood volume ≈ 80– 90 mL/kg).',
            'Give 10% calcium gluconate (1 mL/kg slow IV) after every ~100 mL of blood exchanged to prevent hypocalcaemia (with cardiac monitoring).',
        ],
    },
    {
        id: 'pet', title: 'Partial exchange transfusion (PET)', sec: '6.10',
        fields: [WT, { k: 'bv', label: 'Blood volume', kind: 'select', def: '85', options: [['85', '85 ml/kg (term)'], ['90', '90 ml/kg (preterm)']] }, { k: 'obs', label: 'Observed Hct', unit: '%' }, { k: 'des', label: 'Desired Hct', unit: '%', def: 55 }],
        run: ({ wt, bv, obs, des }) => {
            const v = petVolume(num(bv), wt, obs, des);
            return [
                ...(ok(v) ? [{ label: 'Volume to be exchanged', value: fmt(v, 0), unit: 'ml' }] : []),
                ...(pos(wt) ? [{ label: 'About 20 ml per kg', value: fmt(20 * wt, 0), unit: 'ml' }, { label: '15-20 ml per kg (6.8)', value: range(15 * wt, 20 * wt, 0), unit: 'ml' }] : []),
            ];
        },
        printed: [
            'Volume to be Exchanged = (Blood Volume) x (Observed Hct – Desired Hct) / Observed Hct',
            'Blood Volume is usually estimated as 80–90 mL/kg (most neonatologists use 85 mL/kg for term infants and 90 mls per kg for preterm). Observed Hct = the infant’s current venous haematocrit. Desired or target Hct = typically 50–55%.',
            'The estimated blood volume to be exchanged is approximately 20 ml per kg.',
            'The Target HCT following PET is 50-55%. Exchanged blood volume of 15-20 ml per kg is likely to achieve this target. (6.8)',
        ],
    },
    {
        id: 'blood', title: 'Blood products', sec: '6.11',
        fields: [WT],
        run: ({ wt }) => (pos(wt) ? [
            { label: 'Packed red cells 15 ml/kg (6.1)', value: fmt(15 * wt, 0), unit: 'ml' },
            { label: 'PRBC 10–20 ml/kg (6.11)', value: range(10 * wt, 20 * wt, 0), unit: 'ml' },
            { label: 'FFP 10–20 ml/kg', value: range(10 * wt, 20 * wt, 0), unit: 'ml over 30-60 minutes' },
            { label: 'Platelets 15–20 ml/kg', value: `${fmt(15 * wt, 0)} (count ≥ 50) · ${fmt(20 * wt, 0)} (count < 50)`, unit: 'ml' },
            { label: 'Crystalloid 10–20 ml/kg', value: range(10 * wt, 20 * wt, 0), unit: 'ml' },
        ] : []),
        printed: [
            'Transfuse 15 ml/kg Packed Red Blood Cells (RBCs) per transfusion (6.1)',
            'PRBC: 10–20 mL/kg (for symptomatic anemia/ongoing blood loss) · Platelets: 10–20 mL/kg (for active bleeding with severe thrombocytopenia) · FFP: 10–20 mL/kg (for coagulopathy with bleeding)',
            'The typical dose of platelet transfusion is 15–20 mL/kg. Transfuse 20 ml/kg for babies with the platelet count < 50 x 109/L, and 15 ml/kg for babies with higher counts. (6.4)',
        ],
    },
    {
        id: 'insulin', title: 'Insulin infusion', sec: '5.4',
        fields: [WT, { k: 'dose', label: 'Dose', unit: 'units/kg/hr', def: 0.05 }],
        run: ({ wt, dose }) => (pos(wt, dose) ? [
            { label: 'Rate (5 units in 50 ml = 0.1 units/ml)', value: fmt((dose * wt) / 0.1, 2), unit: 'ml/h' },
            ...(dose > 0.1 ? [{ label: 'Above the printed dose', value: 'IV insulin infusion at 0.05-0.1 units/kg/hr', tone: 'warn' }] : []),
        ] : []),
        printed: [
            'Dilute insulin 5 units to 50 mL with sodium chloride 0.9 % to give 0.1 units/1 mL. Infusion rate 0.1mL/kg/hr will give dose 0.01 units/kg/hr',
            'Give IV insulin infusion at 0.05-0.1 units/kg/hr · Check blood glucose 1 hr from the start, and hrly',
        ],
    },
    {
        id: 'kidney', title: 'Fluid overload and GFR', sec: '4.9',
        fields: [{ ...WT, label: 'Admission weight' }, { k: 'in', label: 'Total fluid in', unit: 'L' }, { k: 'out', label: 'Total fluid out', unit: 'L' }, { k: 'cm', label: 'Height', unit: 'cm' }, { k: 'scr', label: 'Serum creatinine', unit: 'mg/dL' }],
        run: ({ wt, in: fin, out, cm, scr }) => {
            const fo = fluidOverload(fin, out, wt);
            const g = gfr(cm, scr);
            return [
                ...(ok(fo) ? [{ label: '% fluid overload', value: fmt(fo, 1), unit: '%' }] : []),
                ...(ok(fo) && fo > 10 ? [{ label: 'Fluid Overload > 10%', value: 'Urgent indication for Kidney Replacement Therapy — initiate promptly', tone: 'warn' }] : []),
                ...(ok(g) ? [{ label: 'GFR (k = 0.33)', value: fmt(g, 1) }] : []),
            ];
        },
        printed: [
            '% fluid overload = total fluid in(L) - Total fluid out (L) x100 / Admission weight (kg)',
            'GFR= Height (cm) x k/Scr k=0.33 in infant <2.5kg.',
            'Monitor for fluid overload > 10% body weight',
        ],
    },
    {
        id: 'oi', title: 'Oxygenation index and tidal volume', sec: '2.10',
        fields: [{ k: 'map', label: 'Mean airway pressure', unit: 'cm H2O' }, { k: 'fio2', label: 'FiO2', unit: '%' }, { k: 'pao2', label: 'PaO2', unit: 'mmHg' }, { ...WT, optional: true }],
        run: ({ map, fio2, pao2, wt }) => {
            const oi = oxygenationIndex(map, fio2, pao2);
            return [
                ...(ok(oi) ? [{ label: 'OI', value: fmt(oi, 1) }] : []),
                ...(ok(oi) && oi >= 25 ? [{ label: 'OI ≥ 25', value: 'reflect severe hypoxic respiratory failure', tone: 'warn' }] : []),
                ...(pos(wt) ? [{ label: 'Targeted tidal volume 4-6 mL/kg (13.6)', value: `${range(4 * wt, 6 * wt, 1)} (5 mL/kg = ${fmt(5 * wt, 1)})`, unit: 'ml' }] : []),
            ];
        },
        printed: [
            'Severity of MAS and PPHN can be assessed by oxygenation Index (OI) OI = ( Mean Airway Pressure X FiO2 X 100 ) / PaO2',
            'OI ≥ 25 reflect severe hypoxic respiratory failure',
            'A targeted tidal volume [VTe (TTV)] of 4-6 mL/kg is often considered appropriate for a preterm infant with respiratory distress syndrome. Initially choose 5 mL/kg. (13.6)',
        ],
    },
    {
        id: 'age', title: 'Corrected gestational age', sec: '10.2',
        fields: [{ k: 'gaw', label: 'Gestational age at birth', unit: 'weeks' }, { k: 'gad', label: '+ days', unit: 'days', def: 0 }, { k: 'days', label: 'Age now', unit: 'days' }],
        run: ({ gaw, gad, days }) => {
            const a = correctedAge(gaw, gad, days);
            if (!a) return [];
            return [
                { label: 'Postmenstrual (corrected gestational) age', value: a.pmaText },
                { label: 'Age corrected for prematurity', value: a.correctedText },
            ];
        },
        printed: [
            'After discharge, KMC continues until at least 40 weeks corrected gestational age or until the baby reaches 2.5–3 kg. (1.4)',
            'Repeat at 36–40 weeks corrected gestational age for PVL. (10.3)',
            'Non-BPD infants can be considered safe to trial off CPAP if they meet: PMA ≥ 32 weeks if GA ≤ 28 weeks, or ≥ 30 weeks if GA > 28 weeks (2.3)',
        ],
    },
    {
        id: 'bili', title: 'Bilirubin units', sec: '5.5',
        fields: [{ k: 'mg', label: 'Bilirubin', unit: 'mg/dL' }, { k: 'umol', label: 'or', unit: 'µmol/L' }],
        run: ({ mg, umol }) => [
            ...(ok(mg) ? [{ label: `${fmt(mg, 1)} mg/dL`, value: fmt(mg * BILI_FACTOR, 0), unit: 'µmol/L' }] : []),
            ...(ok(umol) ? [{ label: `${fmt(umol, 0)} µmol/L`, value: fmt(umol / BILI_FACTOR, 1), unit: 'mg/dL' }] : []),
        ],
        printed: ['NOTE: NICE uses µmol/L (1 mg/dL = 17.1 µmol/L)'],
    },
];

/** The value of each field: what was typed, else its default; numbers as numbers. */
export function valuesOf(calc, typed = {}) {
    return Object.fromEntries(calc.fields.map((f) => {
        const raw = typed[f.k] ?? (f.def != null ? String(f.def) : '');
        return [f.k, f.kind === 'select' ? raw : num(raw)];
    }));
}
