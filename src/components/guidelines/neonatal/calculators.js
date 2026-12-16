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

const WT = { k: 'wt', label: 'Weight', unit: 'kg', kind: 'number', min: 0.3, max: 7 };

// ---- Safe entry ---------------------------------------------------------------
// A newborn's weight is checked before any dose is worked out: a weight in
// grams typed as kilograms (1500 "kg") would give a dose 1,000 times too big.
export const WEIGHT_RANGE = { min: 0.3, max: 7 }; // kg: no newborn is outside this
export const WEIGHT_UNUSUAL = { low: 0.5, high: 5.5 }; // kg: possible, but check it

/**
 * The weight typed at the top, read in its unit ('kg' or 'g').
 * { state: 'empty' | 'invalid' | 'unusual' | 'ok', kg, g, text, suggest: { value, unit } }
 * Only 'ok' (or 'unusual' once confirmed) may be used for a dose.
 */
export function weightCheck(raw, unit = 'kg') {
    const n = num(raw);
    if (String(raw ?? '').trim() === '') return { state: 'empty', kg: NaN, g: NaN, text: '' };
    if (!Number.isFinite(n) || n <= 0) return { state: 'invalid', kg: NaN, g: NaN, text: 'Type the weight as a number.' };
    const kg = unit === 'g' ? n / 1000 : n;
    const both = `${fmt(kg * 1000, 0)} g (${fmt(kg, 3)} kg)`;
    if (kg < WEIGHT_RANGE.min || kg > WEIGHT_RANGE.max) {
        const other = unit === 'g' ? n : n / 1000; // the same number in the other unit
        const asOther = unit === 'g' ? { value: String(n), unit: 'kg', kg: n } : { value: String(n), unit: 'g', kg: n / 1000 };
        const fits = asOther.kg >= WEIGHT_RANGE.min && asOther.kg <= WEIGHT_RANGE.max;
        return {
            state: 'invalid', kg: NaN, g: NaN,
            text: `Invalid neonatal weight: you entered ${fmt(n, 3)} ${unit}.${fits ? ` Did you mean ${fmt(n, 3)} ${asOther.unit} (${fmt(asOther.kg, 3)} kg)?` : ''} No dose is worked out until the weight is between ${fmt(WEIGHT_RANGE.min * 1000, 0)} g and ${fmt(WEIGHT_RANGE.max, 0)} kg.`,
            suggest: fits ? asOther : null, other,
        };
    }
    if (kg < WEIGHT_UNUSUAL.low || kg > WEIGHT_UNUSUAL.high) {
        return { state: 'unusual', kg, g: kg * 1000, text: `${both} is an unusual newborn weight. Check it, then confirm it to see the doses.` };
    }
    return { state: 'ok', kg, g: kg * 1000, text: both };
}

/** The error of a value outside a field's possible range ('' when it is fine or empty). */
export function fieldError(f, raw) {
    if (f.kind === 'select' || String(raw ?? '').trim() === '') return '';
    const n = num(raw);
    if (!Number.isFinite(n)) return 'Type a number.';
    if ((f.min != null && n < f.min) || (f.max != null && n > f.max)) {
        return `Not possible: ${f.label} must be between ${f.min} and ${f.max}${f.unit ? ` ${f.unit}` : ''}.`;
    }
    return '';
}

// ---- Medicines: the doses printed per kg ---------------------------------
// A medicine: { name, group, sec, route, printed, doses: [dose], maxDay (mg/day), maxDayKg (per kg a day) }
// A dose: { age: 'all' | 'week1' (first week of life, 0-7 days) | 'after' (after the first week),
//           label, lo, hi, unit, every (hours) | times (a day) | null, per: 'dose' | 'day', note }
export const DRUG_GROUPS = ['Antibiotics & antimicrobials', 'Anticonvulsants & sedation', 'Heart & circulation', 'Breathing', 'Glucose, fluids & electrolytes', 'Blood & blood products', 'Resuscitation', 'Pain & fever', 'Tuberculosis', 'Metabolic', 'Other'];
const D = (name, group, sec, route, printed, doses, extra = {}) => ({ name, group, sec, route, printed, doses: doses.map((d) => ({ age: 'all', per: 'dose', unit: 'mg', ...d })), ...extra });

export const DRUGS = [
    D('Ampicillin', 'Antibiotics & antimicrobials', '9.4', 'IM / IV', 'Ampicillin intramuscular or intravenous (IM/IV) 50 mg/kg every 12 hours in the first week of life and every 8 hours after the first week of life for a total of at least 10 days', [
        { age: 'week1', lo: 50, hi: 50, every: 12 }, { age: 'after', lo: 50, hi: 50, every: 8 }]),
    D('Gentamicin', 'Antibiotics & antimicrobials', '9.4', 'IM / IV', 'Gentamicin IM/IV 5 mg/kg once a day in the first week of life and 7.5 mg/kg once a day after the first week of life for a total of at least 10 days.', [
        { age: 'week1', lo: 5, hi: 5, every: 24 }, { age: 'after', lo: 7.5, hi: 7.5, every: 24 }]),
    D('Cloxacillin', 'Antibiotics & antimicrobials', '9.4', 'IM / IV', 'cloxacillin IM/IV 50 mg/kg every 12 hours in the first week of life and every 8 hours after the first week of life for a total of at least 10 days', [
        { age: 'week1', lo: 50, hi: 50, every: 12 }, { age: 'after', lo: 50, hi: 50, every: 8 }]),
    D('Cefotaxime', 'Antibiotics & antimicrobials', '9.4', 'IM / IV', 'Cefotaxime (IM/IV) — 50 mg/kg every 12 hrs (first week) · every 6 hrs (after first week)', [
        { age: 'week1', lo: 50, hi: 50, every: 12 }, { age: 'after', lo: 50, hi: 50, every: 6 }]),
    D('Cefotaxime — single dose', 'Antibiotics & antimicrobials', '9.2', 'IV', 'Give single dose cefotaxime 100 mg/kg IV', [{ lo: 100, hi: 100, every: null, note: 'single dose' }]),
    D('Ceftriaxone', 'Antibiotics & antimicrobials', '9.4', 'IM / IV', 'Ceftriaxone (IM/IV) — 100 mg/kg once daily (any age)', [{ lo: 100, hi: 100, every: 24 }]),
    D('Amoxicillin (oral)', 'Antibiotics & antimicrobials', '9.4', 'Oral', 'Oral amoxicillin 50 mg/kg every 12 hours for at least 7 days', [{ lo: 50, hi: 50, every: 12 }]),
    D('Metronidazole', 'Antibiotics & antimicrobials', '11.6', 'IV', 'Metronidazole 7.5 mg/kg/dose IV q12h For anaerobic cover', [{ lo: 7.5, hi: 7.5, every: 12 }]),
    D('Vancomycin — loading', 'Antibiotics & antimicrobials', '9.6', 'IV', 'Loading Dose (e.g., 25–30 mg/kg), then maintenance dose guided by therapeutic drug monitoring (TDM).', [{ lo: 25, hi: 30, every: null, note: 'loading; then by TDM' }]),
    D('Aciclovir', 'Antibiotics & antimicrobials', '9.2', 'IV', 'aciclovir IV 20 mg/kg 8-hrly', [{ lo: 20, hi: 20, every: 8 }]),
    D('Artesunate', 'Antibiotics & antimicrobials', '9.1', 'IV', 'Artesunate IV 3mg/kg for three days.', [{ lo: 3, hi: 3, every: 24, note: 'for three days' }]),
    D('Trimethoprim', 'Antibiotics & antimicrobials', '11.11', 'Oral', 'trimethoprim 2 mg/kg as single night-time dose', [{ lo: 2, hi: 2, every: 24, note: 'single night-time dose' }]),
    D('Phenobarbital', 'Anticonvulsants & sedation', '7.1', 'IV / oral', 'Loading dose: 20 mg/kg intravenous (IV) in 10 minutes · If seizures continue, additional loading doses of 5 to 10 mg/kg IV in ten minutes may be given. · Maintenance dose: 3 to 5 mg/kg/day orally (PO) or IV every 12 hours; should be started 12 to 24 hours after the loading dose.', [
        { label: 'Loading', lo: 20, hi: 20, every: null, note: 'IV in 10 minutes' }, { label: 'Additional loading', lo: 5, hi: 10, every: null, note: 'IV in ten minutes' }, { label: 'Maintenance', lo: 3, hi: 5, per: 'day', every: 12 }]),
    D('Levetiracetam (Keppra®)', 'Anticonvulsants & sedation', '7.1', 'IV', 'Loading dose: 20-40 mg/kg IV · Maintenance dose: 5-10 mg/kg/day every 12 hours; should be started 24 hours after loading dose. Maximum 60mg/kg.', [
        { label: 'Loading', lo: 20, hi: 40, every: null }, { label: 'Maintenance', lo: 5, hi: 10, per: 'day', every: 12 }], { maxDayKg: 60 }),
    D('Phenytoin', 'Anticonvulsants & sedation', '7.1', 'IV', 'Loading dose: 15 to 20 mg/kg IV · Maintenance dose: 4 to 8 mg/kg/day every 8 hours', [
        { label: 'Loading', lo: 15, hi: 20, every: null }, { label: 'Maintenance', lo: 4, hi: 8, per: 'day', every: 8 }]),
    D('Diazepam', 'Anticonvulsants & sedation', '7.1', 'IV', 'Diazepam: 0.25-0.5 mg/kg/dose IV; infusion: 0.7-2.7 mg/h', [{ lo: 0.25, hi: 0.5, every: null }]),
    D('Lorazepam', 'Anticonvulsants & sedation', '7.1', 'IV', 'Lorazepam: 0.05 to 0.1 mg/kg/dose IV', [{ lo: 0.05, hi: 0.1, every: null }]),
    D('Midazolam', 'Anticonvulsants & sedation', '7.1', 'IV', 'Midazolam: 0.15 mg/kg/dose IV; infusion: 0.06-0.4 mg/kg/hr', [{ lo: 0.15, hi: 0.15, every: null }, { label: 'Infusion', lo: 0.06, hi: 0.4, unit: 'mg/h', every: null }]),
    D('Lidocaine', 'Anticonvulsants & sedation', '7.1', 'IV', 'Loading dose: of 2 mg/kg IV over 10 minutes · Maintenance dose: 6mg/kg/h IV To be given after 24 hours followed by decreasing infusion rates every 12 hours of 6,4, and 2 mg/kg/hr', [
        { label: 'Loading', lo: 2, hi: 2, every: null, note: 'over 10 minutes' }, { label: 'Maintenance', lo: 6, hi: 6, unit: 'mg/h', every: null, note: 'then 4, then 2 mg/kg/hr, every 12 hours' }]),
    D('Hydrocortisone', 'Heart & circulation', '3.3', 'IV', '1 mg/kg IV bolus · 0.5–1 mg/kg IV every 8 hours', [{ label: 'Bolus', lo: 1, hi: 1, every: null }, { label: 'Then', lo: 0.5, hi: 1, every: 8 }]),
    D('Adenosine', 'Heart & circulation', '3.4', 'IV rapid push', 'Rapid push of adenosine; 0.2 mg/kg IV · Brief termination with reinitiation of SVT · Rapid push of adenosine 0.3-0.4 mg/kg IV', [{ label: 'First', lo: 0.2, hi: 0.2, every: null }, { label: 'Second', lo: 0.3, hi: 0.4, every: null }]),
    D('Esmolol', 'Heart & circulation', '3.4', 'IV', 'Esmolol 500 mcg/kg IV; 500 mcg/kg rapid IV bolus followed by 50–200 mcg/kg/min', [{ label: 'Bolus', lo: 500, hi: 500, unit: 'mcg', every: null }]),
    D('Amiodarone', 'Heart & circulation', '3.4', 'IV', 'Amiodarone 5 mg/kg IV; Loading 5 mg/kg over 20–60 min (infusion rate not exceeding 0.25 mg/kg/min)', [{ label: 'Loading', lo: 5, hi: 5, every: null, note: 'over 20–60 min' }]),
    D('Propranolol', 'Heart & circulation', '3.4', 'Oral', 'Propranolol 2-4 mg/kg/d', [{ lo: 2, hi: 4, per: 'day', every: null }]),
    D('Digoxin', 'Heart & circulation', '3.4', 'Oral', 'Digoxin 10 mcg/kg/d', [{ lo: 10, hi: 10, unit: 'mcg', per: 'day', every: null }]),
    D('Ibuprofen (PDA)', 'Heart & circulation', '3.2', 'IV / oral', 'If PDA diagnosed at < 7 days of age: IV Ibuprofen: 10 mg/kg initial dose, then 5 mg/kg at 24-hour intervals × 2 doses · If PDA diagnosed at ≥ 7 days of age: Oral Ibuprofen: 20 mg/kg on Day 1, then 10 mg/kg daily × 2 days', [
        { age: 'week1', label: 'IV — first', lo: 10, hi: 10, every: null }, { age: 'week1', label: 'IV — then × 2 doses', lo: 5, hi: 5, every: 24 },
        { age: 'after', label: 'Oral — Day 1', lo: 20, hi: 20, every: null }, { age: 'after', label: 'Oral — then × 2 days', lo: 10, hi: 10, every: 24 }]),
    D('Paracetamol (PDA)', 'Heart & circulation', '3.2', 'Oral / IV', 'Start Paracetamol 15 mg/kg every 6 hours for 5–7 days', [{ lo: 15, hi: 15, every: 6, note: 'for 5–7 days' }]),
    D('Milrinone — loading', 'Heart & circulation', '2.9', 'IV', 'Loading: 50 mcg/kg over ≥60 min (omit loading if hypotensive/renal compromise)', [{ lo: 50, hi: 50, unit: 'mcg', every: null, note: 'over ≥60 min' }]),
    D('Frusemide', 'Heart & circulation', '4.9', 'IV', 'Frusemide 2-4mg/kg iv, maximum 12mg/kg/day', [{ lo: 2, hi: 4, every: null }], { maxDayKg: 12 }),
    D('Sildenafil (PO/NG)', 'Breathing', '2.9', 'Oral / NG', 'Sildenafil (PO/NG) | 1–2 mg/kg q6h', [{ lo: 1, hi: 2, every: 6 }]),
    D('Caffeine citrate', 'Breathing', '2.8', 'IV / oral', 'Dose of Caffeine citrate IV or orally: Loading dose: 20 mg/kg/dose. Maintenance: 10 mg/kg/dose once daily.', [{ label: 'Loading', lo: 20, hi: 20, every: null }, { label: 'Maintenance', lo: 10, hi: 10, every: 24 }]),
    D('Survanta®', 'Breathing', '2.8', 'ETT', 'Survanta®: 100mg/kg =4 ml/ Kg, can be repeated in 6 hours.', [{ lo: 4, hi: 4, unit: 'mL', every: null, note: 'can be repeated in 6 hours' }]),
    D('Curosurf®', 'Breathing', '2.8', 'ETT', 'Curosurf®: 1.25ml/kg, can be repeated in 12 hours', [{ lo: 1.25, hi: 1.25, unit: 'mL', every: null, note: 'can be repeated in 12 hours' }]),
    D('Infasurf® (Calfactant)', 'Breathing', '2.8', 'ETT', 'Infasurf® (Calfactant) 3ml/kg: can be repeated in 12 hours.', [{ lo: 3, hi: 3, unit: 'mL', every: null, note: 'can be repeated in 12 hours' }]),
    D('Hydrocortisone (refractory hypotension)', 'Breathing', '2.8', 'IV', 'intravenous hydrocortisone (1 mg/kg/dose every 8 hours)', [{ lo: 1, hi: 1, every: 8 }]),
    D('10% dextrose bolus', 'Glucose, fluids & electrolytes', '5.3', 'IV', 'Give IV 10% glucose 2.5ml/kg.', [{ lo: 2.5, hi: 2.5, unit: 'mL', every: null }]),
    D('40% dextrose gel', 'Glucose, fluids & electrolytes', '5.3', 'Buccal', '40% dextrose gel 200mg/kg massaged into the buccal mucosa · Repeat glucose gel maximum 2 doses per episode, 6 doses in 48 hours', [{ lo: 200, hi: 200, every: null, note: '= 0.5 ml/kg of 40% gel' }]),
    D('Glucagon', 'Glucose, fluids & electrolytes', '5.3', 'IM', 'intramuscular glucagon (200 micrograms/kg)', [{ lo: 200, hi: 200, unit: 'mcg', every: null }]),
    D('Calcium gluconate — bolus', 'Glucose, fluids & electrolytes', '4.1', 'IV', 'an initial bolus of Ca gluconate 1 – 2 ml/kg', [{ lo: 1, hi: 2, unit: 'mL', every: null }]),
    D('MgSO4 50% (4mEq/ml)', 'Glucose, fluids & electrolytes', '4.1', 'IV', 'MgSo4 50%, (4mEq/ml), in a dose of 0.8 mEq / kg i.e. 0.2 ml/ kg added to the 24 hr fluid', [{ lo: 0.2, hi: 0.2, unit: 'mL', per: 'day', every: null, note: 'added to the 24 hr fluid' }]),
    D('Sodium chloride 0.9% or HAS 4.5%', 'Glucose, fluids & electrolytes', '11.8', 'IV', 'Infuse either sodium chloride 0.9% or human albumin solution (HAS) 4.5% 20 mL/kg over 1 hr', [{ lo: 20, hi: 20, unit: 'mL', every: null, note: 'over 1 hr' }]),
    D('Fluid bolus (shock)', 'Glucose, fluids & electrolytes', '3.3', 'IV', 'Administer 10–20 mL/kg isotonic saline bolus if perfusion poor', [{ lo: 10, hi: 20, unit: 'mL', every: null }]),
    D('Packed red cells', 'Blood & blood products', '6.1', 'IV', 'Transfuse 15 ml/kg Packed Red Blood Cells (RBCs) per transfusion', [{ lo: 15, hi: 15, unit: 'mL', every: null }]),
    D('Fresh frozen plasma (FFP)', 'Blood & blood products', '6.3', 'IV', 'The standard dose of FFP is 10–20 mL/kg, infused over 30-60 minutes.', [{ lo: 10, hi: 20, unit: 'mL', every: null, note: 'over 30-60 minutes' }]),
    D('Platelets', 'Blood & blood products', '6.4', 'IV', 'Transfuse 20 ml/kg for babies with the platelet count < 50 x 109/L, and 15 ml/kg for babies with higher counts.', [{ label: 'Count < 50', lo: 20, hi: 20, unit: 'mL', every: null }, { label: 'Higher counts', lo: 15, hi: 15, unit: 'mL', every: null }]),
    D('Calcium gluconate 10% during exchange', 'Blood & blood products', '5.7', 'IV slow', 'Give 10% calcium gluconate (1 mL/kg slow IV) after every ~100 mL of blood exchanged', [{ lo: 1, hi: 1, unit: 'mL', every: null, note: 'after every ~100 mL exchanged' }]),
    D('Recombinant FVIIa', 'Blood & blood products', '2.12', 'IV push', 'The dose is 90 µ cg/kg / dose, rapid IV push, every 2 hours until the bleeding ceases.', [{ lo: 90, hi: 90, unit: 'mcg', every: 2, note: 'until the bleeding ceases' }]),
    D('Epinephrine 1:10,000 (0.1mg/ml)', 'Resuscitation', '1.3', 'UVC / IV / IO / ETT', 'Concentration 1:10,000 (0.1mg/ml) · ETT dose 0.5 – 1 ml/kg · UVC / IV (or Intraosseous) dose 0.1- 0.3 ml/kg (0.2ml/kg) follow with a 3ml flush NS · Repeat dose every 3 – 5 minutes', [
        { label: 'UVC / IV / IO', lo: 0.1, hi: 0.3, unit: 'mL', every: null, note: '0.2ml/kg; follow with a 3ml flush NS' }, { label: 'ETT', lo: 0.5, hi: 1, unit: 'mL', every: null }]),
    D('Volume expansion', 'Resuscitation', '1.3', 'Umbilical vein', 'Dose = 10 mL/kg · Route = Umbilical vein · Rate = Over 5 to 10 minutes', [{ lo: 10, hi: 10, unit: 'mL', every: null, note: 'over 5 to 10 minutes' }]),
    D('Paracetamol (fever)', 'Pain & fever', '9.5', 'Oral', 'Paracetamol, orally, 10mg/kg/dose, 6-hourly when needed until fever subsides.', [{ lo: 10, hi: 10, every: 6, note: 'when needed' }]),
    D('Paracetamol (dengue)', 'Pain & fever', '9.15', 'Oral', 'Paracetamol: 10–15 mg/kg/dose q6h (max 60 mg/kg/da', [{ lo: 10, hi: 15, every: 6 }], { maxDayKg: 60 }),
    D('Isoniazid (H)', 'Tuberculosis', '9.14', 'PO / IV', 'Isoniazid (H) | 10–15 mg/kg (Max 300 mg/day)', [{ lo: 10, hi: 15, every: 24 }], { maxDay: 300 }),
    D('Rifampicin (R)', 'Tuberculosis', '9.14', 'PO / IV', 'Rifampicin (R) | 15–20 mg/kg (Max 600 mg/day)', [{ lo: 15, hi: 20, every: 24 }], { maxDay: 600 }),
    D('Pyrazinamide (Z)', 'Tuberculosis', '9.14', 'PO / IV', 'Pyrazinamide (Z) | 30–40 mg/kg (Max 2g/day)', [{ lo: 30, hi: 40, every: 24 }], { maxDay: 2000 }),
    D('Ethambutol (E)', 'Tuberculosis', '9.14', 'PO / IV', 'Ethambutol (E) | 20–25 mg/kg (Max 1g/day)', [{ lo: 20, hi: 25, every: 24 }], { maxDay: 1000 }),
    D('Iron (elemental)', 'Other', '6.1', 'Oral', 'Start or increase oral elemental iron: 3 mg/kg/dose, 12-hourly · prophylactic dose: 1–2 mg/kg/dose once daily', [{ label: 'Treatment', lo: 3, hi: 3, every: 12 }, { label: 'Prophylactic', lo: 1, hi: 2, every: 24 }]),
    D('NTBC', 'Metabolic', '8.4', 'Oral', 'NTBC | Tyrosinemia 1-2 mg/kg/once a day', [{ lo: 1, hi: 2, every: 24 }]),
    D('Betaine', 'Metabolic', '8.4', 'Oral', 'Betaine | Homocystinuria 120 mg/kg/d in 3 doses', [{ lo: 120, hi: 120, per: 'day', times: 3 }]),
    D('Sodium benzoate', 'Metabolic', '8.4', 'Oral', 'Sodium benzoate | Urea cycle defects 250 mg/kg/d in 3 doses', [{ lo: 250, hi: 250, per: 'day', times: 3 }]),
    D('Sodium phenylbutyrate', 'Metabolic', '8.4', 'Oral', 'Sodium phenylbutyrate | Urea cycle defects 250 mg/kg/d in 3 doses', [{ lo: 250, hi: 250, per: 'day', times: 3 }]),
    D('Arginine', 'Metabolic', '8.4', 'Oral', 'Arginine | Urea cycle defects 250 mg/kg/d in 3 doses', [{ lo: 250, hi: 250, per: 'day', times: 3 }]),
    D('Biotin', 'Metabolic', '8.4', 'Oral', 'Biotin | Propionic aciduria 15 mg/kg/ once a day', [{ lo: 15, hi: 15, every: 24 }]),
];

/** The doses of a medicine for a baby's age in days ('' = unknown: every dose). */
export function dosesForAge(drug, ageDays) {
    const a = num(ageDays);
    if (!Number.isFinite(a)) return drug.doses;
    const want = a <= 7 ? 'week1' : 'after';
    return drug.doses.filter((d) => d.age === 'all' || d.age === want);
}

const AGE_LABEL = { week1: 'First week of life', after: 'After the first week' };
const freqText = (d) => {
    if (d.times) return `in ${d.times} doses a day`;
    if (!d.every) return d.per === 'day' ? 'a day' : '';
    if (d.every === 24) return 'once a day';
    return `every ${d.every} hours`;
};

/**
 * A dose worked out for a weight: { title, perKg, dose, unit, freq, day, warn }.
 * The dose is per dose (a per-day dose divided by the number of doses); the
 * day total is shown when the book gives how often; a printed maximum caps it.
 */
export function workDose(drug, d, wt) {
    const w = num(wt);
    const unit = d.unit.replace('/h', '');
    const rate = d.unit.endsWith('/h') ? '/h' : '';
    const perKg = `${range(d.lo, d.hi, 3)} ${d.unit.replace('/h', '')}/kg${rate ? '/hour' : d.per === 'day' ? '/day' : ''}`;
    const title = [d.label, AGE_LABEL[d.age]].filter(Boolean).join(' · ');
    const timesADay = d.times || (d.every ? 24 / d.every : 0);
    const freq = freqText(d) + (d.per === 'day' && d.every && d.every !== 24 ? ' (the day’s dose divided)' : '');
    if (!pos(w)) return { title, perKg, dose: '', unit, freq, day: '', warn: '', note: d.note || '' };
    let lo = d.lo * w;
    let hi = d.hi * w;
    let dayLo = d.per === 'day' ? lo : lo * timesADay;
    let dayHi = d.per === 'day' ? hi : hi * timesADay;
    if (d.per === 'day' && timesADay) { lo /= timesADay; hi /= timesADay; }
    let warn = '';
    const cap = drug.maxDay ?? (drug.maxDayKg ? drug.maxDayKg * w : null);
    if (cap != null && timesADay && dayHi > cap) {
        warn = `Maximum ${fmt(cap, 1)} ${unit}/day as printed`;
        dayHi = Math.min(dayHi, cap);
        dayLo = Math.min(dayLo, cap);
        hi = Math.min(hi, cap / timesADay);
        lo = Math.min(lo, hi);
    } else if (cap != null && !timesADay) {
        warn = `Maximum ${fmt(cap, 1)} ${unit} a day as printed`;
    }
    const digits = unit === 'mcg' ? 0 : hi < 1 ? 3 : 2;
    return {
        title, perKg, dose: range(lo, hi, digits), unit: `${unit}${rate ? '/hour' : ''}`, freq,
        day: timesADay && timesADay !== 1 && !rate ? `${range(dayLo, dayHi, digits)} ${unit}/day` : '',
        warn, note: d.note || '',
    };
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
/** FiO2 as a fraction from what was typed, in its unit ('pct' or 'frac'); NaN when not possible. */
export function fio2Fraction(v, unit = 'pct') {
    if (!Number.isFinite(v)) return NaN;
    const f = unit === 'frac' ? v : v / 100;
    return f >= 0.21 && f <= 1 ? f : NaN;
}
/** Urine output (mL/kg/hour) from the urine passed (mL) over some hours. */
export const urineOutput = (ml, hours, wt) => (ok(ml) && ml >= 0 && pos(hours, wt) ? ml / wt / hours : NaN);
/** Weight gain (g/kg/day) between two weights (kg) some days apart, per kg of the earlier weight. */
export const weightGain = (before, now, days) => (pos(before, now, days) ? ((now - before) * 1000) / before / days : NaN);
/** 1 mg/dL creatinine = 88.4 µmol/L */
export const CREAT_FACTOR = 88.4;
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
        id: 'fluids', group: 'Fluids & nutrition', title: 'Daily fluids', sec: '4.1',
        fields: [WT, { k: 'rate', label: 'Fluid', unit: 'mL/kg/day', def: 60, min: 0, max: 250 }],
        run: ({ wt, rate }) => (pos(wt, rate) ? [
            { label: 'Total a day', value: fmt(perDay(rate, wt)), unit: 'mL/day' },
            { label: 'Rate', value: fmt(perDay(rate, wt) / 24, 2), unit: 'mL/hour' },
            { label: 'Each 3-hourly feed (8 a day)', value: fmt(perDay(rate, wt) / 8), unit: 'mL' },
            ...(rate > 200 ? [{ label: 'Above 200 ml/kg/day', value: 'do not exceed without senior specialist consultation (4.5)', tone: 'warn' }] : []),
        ] : []),
        printed: [
            'The usual start dose for term infant is 60 - 80 ml/kg/day, reaching to 150 ml/kg/day on the 7th day of birth.',
            'Preterm infant needs more fluid, start with 80 – 100 ml/kg/day and reach 160 -180ml/ kg/day on day 7, or even more (up to 200 ml / kg / day)',
            'The daily fluid increment is 10 -20 ml/kg/day',
        ],
    },
    {
        id: 'feeds', group: 'Fluids & nutrition', title: 'Enteral feeds', sec: '4.5',
        fields: [WT, { k: 'rate', label: 'Feeds', unit: 'mL/kg/day', def: 30, min: 0, max: 250 }, { k: 'n', label: 'Feeds a day', kind: 'select', def: '8', options: [['8', '8 (3-hourly)'], ['12', '12 (2-hourly)']] }],
        run: ({ wt, rate, n }) => (pos(wt, rate) ? [
            { label: 'Total a day', value: fmt(perDay(rate, wt)), unit: 'mL/day' },
            { label: 'Each feed', value: fmt(perDay(rate, wt) / (num(n) || 8)), unit: 'mL' },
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
        id: 'gir', group: 'Glucose', title: 'Glucose infusion rate (GIR)', sec: '5.4',
        fields: [{ k: 'pct', label: 'Glucose', unit: '%', def: 10, min: 1, max: 50 }, { k: 'rate', label: 'Fluid rate', unit: 'mL/kg/day', def: 60, min: 0, max: 250 }, { ...WT, optional: true }],
        run: ({ pct, rate, wt }) => {
            const g = gir(pct, rate);
            if (!ok(g)) return [];
            return [
                { label: 'GIR', value: fmt(g, 2), unit: 'mg/kg/min' },
                ...(pos(wt) ? [{ label: 'Rate', value: fmt(perDay(rate, wt) / 24, 2), unit: 'mL/hour' }] : []),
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
        id: 'hypo', group: 'Glucose', title: 'Hypoglycaemia: bolus and infusion', sec: '5.3',
        fields: [WT],
        run: ({ wt }) => (pos(wt) ? [
            { label: '10% glucose bolus (2.5 ml/kg)', value: fmt(2.5 * wt, 2), unit: 'mL' },
            { label: '10% glucose infusion (60 ml/kg/day)', value: `${fmt(60 * wt)} mL/day = ${fmt((60 * wt) / 24, 2)}`, unit: 'mL/hour' },
            { label: '40% dextrose gel (200 mg/kg)', value: `${fmt(200 * wt, 0)} mg = ${fmt((200 * wt) / 400, 2)}`, unit: 'mL of 40% gel' },
            { label: 'Glucagon IM (200 micrograms/kg)', value: fmt(200 * wt, 0), unit: 'micrograms' },
        ] : []),
        printed: [
            'Give IV 10% glucose 2.5ml/kg. Start IV infusion of 10% glucose at 60ml/kg/d.',
            '40% dextrose gel 200mg/kg massaged into the buccal mucosa can be given while IV access is obtained OR intramuscular glucagon (200 micrograms/kg).',
            'Increase glucose delivery rate by 2mg/kg/minute by increasing volume and/ or concentration of glucose infusion.',
        ],
    },
    {
        id: 'resus', group: 'Medicines', title: 'Resuscitation drugs', sec: '1.3',
        fields: [WT],
        run: ({ wt }) => (pos(wt) ? [
            { label: 'Epinephrine UVC / IV / IO (0.1–0.3 ml/kg)', value: `${range(0.1 * wt, 0.3 * wt, 2)} (0.2 ml/kg = ${fmt(0.2 * wt, 2)})`, unit: 'mL of 1:10,000' },
            { label: 'Epinephrine ETT (0.5–1 ml/kg)', value: range(0.5 * wt, 1 * wt, 2), unit: 'mL of 1:10,000' },
            { label: 'Volume expansion (10 ml/kg)', value: fmt(10 * wt), unit: 'mL over 5 to 10 minutes' },
        ] : []),
        printed: [
            'Concentration 1:10,000 (0.1mg/ml) · ETT dose 0.5 – 1 ml/kg · UVC / IV (or Intraosseous) dose 0.1- 0.3 ml/kg (0.2ml/kg) follow with a 3ml flush NS · Repeat dose every 3 – 5 minutes',
            'Blood Volume Expansion: Dose = 10 mL/kg · Route = Umbilical vein · Rate = Over 5 to 10 minutes',
        ],
    },
    {
        id: 'sodium', group: 'Fluids & nutrition', title: 'Sodium deficit', sec: '4.1',
        fields: [WT, { k: 'na', label: 'Serum Na', unit: 'mEq/L', min: 90, max: 200 }],
        run: ({ wt, na }) => {
            const d = naDeficit(na, wt);
            if (!ok(d)) return [];
            if (d <= 0) return [{ label: 'Deficit', value: 'none (Na ≥ 135)' }];
            return [
                { label: 'Deficit (135 – Na) × 0.6 × weight', value: fmt(d), unit: 'mEq (mmol)' },
                { label: 'Add ½ of it to the 24 hrs fluid', value: fmt(d / 2), unit: 'mEq' },
                { label: 'As 3% saline (1 ml = 0.5 mEq)', value: fmt(d / 2 / 0.5), unit: 'mL' },
                { label: 'As NS 0.9% (1 ml = 0.154 mEq)', value: fmt(d / 2 / 0.154), unit: 'mL' },
            ];
        },
        printed: [
            'E.g. an infant of 1.4 kg has a serum Na of 118, how would you correct this deficiency? First, determine the deficit by using the above equation: (135–118) x 0.6 x 1.4 = 17 x 0.84 =14.3 mEq or mmol. Then add 1/2 of this (7 mEq) to the 24 hrs fluid.',
            'ml of 3% saline = 0.5 mEq (or mmol). ml of NS (0.9%) = 0.154 mEq (or mmol).',
            'Generally, Na conc % X 0.167 = conc in mEq / ml. The daily Na requirement = 2 -3 mEq / kg/day.',
        ],
    },
    {
        id: 'lytes', group: 'Fluids & nutrition', title: 'Electrolytes: daily needs', sec: '4.1',
        fields: [WT, { k: 'term', label: 'Baby', kind: 'select', def: 'term', options: [['term', 'Term'], ['preterm', 'Preterm']] }],
        run: ({ wt, term }) => {
            if (!pos(wt)) return [];
            const [klo, khi] = term === 'preterm' ? [2, 3] : [1, 2];
            return [
                { label: 'Sodium (2–3 mEq/kg/day)', value: range(2 * wt, 3 * wt, 2), unit: 'mEq/day' },
                { label: `Potassium (${klo}–${khi} mEq/kg/day)`, value: `${range(klo * wt, khi * wt, 2)} mEq = ${range((klo * wt) / 2, (khi * wt) / 2, 2)}`, unit: 'mL KCl/day' },
                { label: 'Calcium gluconate (6–8 ml/kg/day)', value: range(6 * wt, 8 * wt), unit: 'mL/day' },
                { label: 'MgSO4 50% (0.2 ml/kg)', value: fmt(0.2 * wt, 2), unit: 'mL in the 24 hr fluid' },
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
        id: 'weight', group: 'Fluids & nutrition', title: 'Weight loss since birth', sec: '4.1',
        fields: [{ k: 'birth', label: 'Birth weight', unit: 'kg', min: 0.3, max: 7 }, { ...WT, label: 'Weight today' }],
        run: ({ birth, wt }) => {
            const c = weightChange(birth, wt);
            if (!ok(c)) return [];
            return [{ label: c <= 0 ? 'Loss' : 'Gain', value: fmt(Math.abs(c), 1), unit: `% of birth weight (${fmt(Math.abs(wt - birth) * 1000, 0)} g)` }];
        },
        printed: ['the expected wt loss in the 1st 5 -7 days (normally 10 -15% of birth wt in term infant and 15 -20% in preterm)'],
    },
    {
        id: 'gain', group: 'Fluids & nutrition', title: 'Weight gain (g/kg/day)', sec: '4.4',
        fields: [{ k: 'before', label: 'Earlier weight', unit: 'kg', min: 0.3, max: 7 }, { ...WT, label: 'Weight today' }, { k: 'days', label: 'Days between them', unit: 'days', min: 1, max: 60 }],
        run: ({ before, wt, days }) => {
            const g = weightGain(before, wt, days);
            if (!ok(g)) return [];
            return [
                { label: g >= 0 ? 'Gain' : 'Loss', value: fmt(Math.abs(g), 1), unit: `g/kg/day (${fmt(Math.abs(wt - before) * 1000, 0)} g in ${fmt(days, 0)} days)` },
                ...(g < 15 ? [{ label: 'Below 15 g/kg/day', value: 'The book: Weight gain (≥15 g/kg/day once full feeds reached) (4.4)', tone: 'warn' }] : []),
            ];
        },
        printed: [
            'Weight gain (≥15 g/kg/day once full feeds reached) (4.4)',
            'Adequate feeding indicators: ≥6 wet diapers/day by day 5, weight gain of 10–15 g/kg/day, satiety after feeds, and restful sleep. (4.2)',
        ],
    },
    {
        id: 'exchange', group: 'Blood & jaundice', title: 'Exchange transfusion volume', sec: '5.7',
        fields: [WT],
        run: ({ wt }) => (pos(wt) ? [
            { label: 'Double volume exchange (160–180 ml/kg)', value: range(160 * wt, 180 * wt, 0), unit: 'mL' },
            { label: '10% calcium gluconate (1 ml/kg) after every ~100 ml exchanged', value: fmt(wt, 2), unit: 'mL each time' },
        ] : []),
        printed: [
            'Calculate exchange volume: ≈ 2 × blood volume = 160–180 mL/kg (for term neonates, blood volume ≈ 80– 90 mL/kg).',
            'Give 10% calcium gluconate (1 mL/kg slow IV) after every ~100 mL of blood exchanged to prevent hypocalcaemia (with cardiac monitoring).',
        ],
    },
    {
        id: 'pet', group: 'Blood & jaundice', title: 'Partial exchange transfusion (PET)', sec: '6.10',
        fields: [WT, { k: 'bv', label: 'Blood volume', kind: 'select', def: '85', options: [['85', '85 ml/kg (term)'], ['90', '90 ml/kg (preterm)']] }, { k: 'obs', label: 'Observed Hct', unit: '%', min: 20, max: 90 }, { k: 'des', label: 'Desired Hct', unit: '%', def: 55, min: 40, max: 65 }],
        run: ({ wt, bv, obs, des }) => {
            const v = petVolume(num(bv), wt, obs, des);
            return [
                ...(ok(v) ? [{ label: 'Volume to be exchanged', value: fmt(v, 0), unit: 'mL' }] : []),
                ...(pos(wt) ? [{ label: 'About 20 ml per kg', value: fmt(20 * wt, 0), unit: 'mL' }, { label: '15-20 ml per kg (6.8)', value: range(15 * wt, 20 * wt, 0), unit: 'mL' }] : []),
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
        id: 'blood', group: 'Blood & jaundice', title: 'Blood products', sec: '6.11',
        fields: [WT],
        run: ({ wt }) => (pos(wt) ? [
            { label: 'Packed red cells 15 ml/kg (6.1)', value: fmt(15 * wt, 0), unit: 'mL' },
            { label: 'PRBC 10–20 ml/kg (6.11)', value: range(10 * wt, 20 * wt, 0), unit: 'mL' },
            { label: 'FFP 10–20 ml/kg', value: range(10 * wt, 20 * wt, 0), unit: 'mL over 30-60 minutes' },
            { label: 'Platelets 15–20 ml/kg', value: `${fmt(15 * wt, 0)} (count ≥ 50) · ${fmt(20 * wt, 0)} (count < 50)`, unit: 'mL' },
            { label: 'Crystalloid 10–20 ml/kg', value: range(10 * wt, 20 * wt, 0), unit: 'mL' },
        ] : []),
        printed: [
            'Transfuse 15 ml/kg Packed Red Blood Cells (RBCs) per transfusion (6.1)',
            'PRBC: 10–20 mL/kg (for symptomatic anemia/ongoing blood loss) · Platelets: 10–20 mL/kg (for active bleeding with severe thrombocytopenia) · FFP: 10–20 mL/kg (for coagulopathy with bleeding)',
            'The typical dose of platelet transfusion is 15–20 mL/kg. Transfuse 20 ml/kg for babies with the platelet count < 50 x 109/L, and 15 ml/kg for babies with higher counts. (6.4)',
        ],
    },
    {
        id: 'insulin', group: 'Glucose', title: 'Insulin infusion', sec: '5.4',
        fields: [WT, { k: 'dose', label: 'Dose', unit: 'units/kg/hour', def: 0.05, min: 0, max: 1 }],
        run: ({ wt, dose }) => (pos(wt, dose) ? [
            { label: 'Rate (5 units in 50 ml = 0.1 units/ml)', value: fmt((dose * wt) / 0.1, 2), unit: 'mL/hour' },
            ...(dose > 0.1 ? [{ label: 'Above the printed dose', value: 'IV insulin infusion at 0.05-0.1 units/kg/hr', tone: 'warn' }] : []),
        ] : []),
        printed: [
            'Dilute insulin 5 units to 50 mL with sodium chloride 0.9 % to give 0.1 units/1 mL. Infusion rate 0.1mL/kg/hr will give dose 0.01 units/kg/hr',
            'Give IV insulin infusion at 0.05-0.1 units/kg/hr · Check blood glucose 1 hr from the start, and hrly',
        ],
    },
    {
        id: 'kidney', group: 'Breathing & kidney', title: 'Fluid overload, urine output and GFR', sec: '4.9',
        fields: [{ ...WT, label: 'Admission weight' },
            { k: 'in', label: 'Total fluid in', unit: 'mL', min: 0, max: 20000 }, { k: 'out', label: 'Total fluid out', unit: 'mL', min: 0, max: 20000 },
            { k: 'urine', label: 'Urine passed', unit: 'mL', min: 0, max: 5000, optional: true }, { k: 'hours', label: 'over', unit: 'hours', min: 1, max: 72, optional: true },
            { k: 'cm', label: 'Length', unit: 'cm', min: 20, max: 70, optional: true }, { k: 'scr', label: 'Serum creatinine', min: 0.05, max: 1500, optional: true },
            { k: 'su', label: 'Creatinine unit', kind: 'select', def: 'mg', options: [['mg', 'mg/dL'], ['umol', 'µmol/L']] }],
        run: ({ wt, in: fin, out, urine, hours, cm, scr, su }) => {
            const fo = fluidOverload(fin / 1000, out / 1000, wt);
            const uo = urineOutput(urine, hours, wt);
            const scrMg = su === 'umol' ? scr / CREAT_FACTOR : scr;
            const g = gfr(cm, scrMg);
            return [
                ...(ok(fin, out) ? [{ label: 'Fluid balance (in − out)', value: `${fin - out >= 0 ? '+' : ''}${fmt(fin - out, 0)}`, unit: 'mL' }] : []),
                ...(ok(fo) ? [{ label: '% fluid overload = ((in L − out L) × 100) ÷ admission weight (kg)', value: fmt(fo, 1), unit: '%' }] : []),
                ...(ok(fo) && fo > 10 ? [{ label: 'Fluid Overload > 10%', value: 'Urgent indication for Kidney Replacement Therapy — initiate promptly', tone: 'warn' }] : []),
                ...(ok(uo) ? [{ label: 'Urine output', value: fmt(uo, 2), unit: 'mL/kg/hour' }] : []),
                ...(ok(uo) && uo < 1 ? [{ label: 'Urine output < 1 mL/kg/hour', value: 'Oliguria: urine output <1ml/kg/hr. (4.9)', tone: 'warn' }] : []),
                ...(ok(g) ? [{ label: `GFR = length (cm) × 0.33 ÷ creatinine (mg/dL)${su === 'umol' ? ` (${fmt(scrMg, 2)} mg/dL)` : ''}`, value: fmt(g, 1) }] : []),
                ...(ok(g) && pos(wt) && wt >= 2.5 ? [{ label: 'k = 0.33 is printed for infants < 2.5 kg', value: 'this baby weighs 2.5 kg or more: the printed k does not apply', tone: 'warn' }] : []),
                ...(ok(g) ? [{ label: 'Limitation (4.9)', value: 'The diagnosis of AKI in neonate is problem due to difficulty in the interpretation of creatinine level, which can be highly variable.', tone: 'warn' }] : []),
            ];
        },
        printed: [
            '% fluid overload = total fluid in(L) - Total fluid out (L) x100 / Admission weight (kg)',
            'GFR= Height (cm) x k/Scr k=0.33 in infant <2.5kg.',
            'Monitor for fluid overload > 10% body weight',
            'Oliguria: urine output <1ml/kg/hr., or no urine output by 48hr of age.',
            'urine output (normal: 1 – 2ml/kg/hr) (4.1)',
        ],
    },
    {
        id: 'oi', group: 'Breathing & kidney', title: 'Oxygenation index and tidal volume', sec: '2.10',
        fields: [{ k: 'map', label: 'Mean airway pressure', unit: 'cm H2O', min: 1, max: 40 },
            { k: 'fu', label: 'FiO2 typed as', kind: 'select', def: 'pct', options: [['pct', 'percentage (21–100 %)'], ['frac', 'fraction (0.21–1.0)']] },
            { k: 'fio2', label: 'FiO2', min: 0.21, max: 100 }, { k: 'pao2', label: 'PaO2 (arterial blood gas)', unit: 'mmHg', min: 10, max: 700 }, { ...WT, optional: true }],
        run: ({ map, fu, fio2, pao2, wt }) => {
            const f = fio2Fraction(fio2, fu);
            const bad = Number.isFinite(fio2) && !Number.isFinite(f);
            const oi = Number.isFinite(f) ? oxygenationIndex(map, f, pao2) : NaN;
            return [
                ...(bad ? [{ label: 'FiO2 not possible', value: fu === 'frac' ? 'as a fraction FiO2 is 0.21 to 1.0' : 'as a percentage FiO2 is 21 to 100 %', tone: 'warn' }] : []),
                ...(Number.isFinite(f) ? [{ label: 'FiO2 used', value: `${fmt(f, 2)} (${fmt(f * 100, 0)} %)` }] : []),
                ...(ok(oi) ? [{ label: 'OI = (MAP × FiO2 fraction × 100) ÷ PaO2', value: fmt(oi, 1) }] : []),
                ...(ok(oi) && oi >= 25 ? [{ label: 'OI ≥ 25', value: 'reflect severe hypoxic respiratory failure', tone: 'warn' }] : []),
                ...(pos(wt) ? [{ label: 'Targeted tidal volume 4-6 mL/kg (13.6)', value: `${range(4 * wt, 6 * wt, 1)} (5 mL/kg = ${fmt(5 * wt, 1)})`, unit: 'mL' }] : []),
            ];
        },
        printed: [
            'Severity of MAS and PPHN can be assessed by oxygenation Index (OI) OI = ( Mean Airway Pressure X FiO2 X 100 ) / PaO2',
            'OI ≥ 25 reflect severe hypoxic respiratory failure',
            'A targeted tidal volume [VTe (TTV)] of 4-6 mL/kg is often considered appropriate for a preterm infant with respiratory distress syndrome. Initially choose 5 mL/kg. (13.6)',
        ],
    },
    {
        id: 'age', group: 'Age', title: 'Corrected gestational age', sec: '10.2',
        fields: [{ k: 'gaw', label: 'Gestational age at birth', unit: 'weeks', min: 22, max: 44 }, { k: 'gad', label: '+ days', unit: 'days', def: 0, min: 0, max: 6 }, { k: 'age', label: 'Age now', unit: 'days', min: 0, max: 365 }],
        run: ({ gaw, gad, age }) => {
            const a = correctedAge(gaw, gad, age);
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
        id: 'bili', group: 'Blood & jaundice', title: 'Bilirubin units', sec: '5.5',
        fields: [{ k: 'mg', label: 'Bilirubin', unit: 'mg/dL', min: 0, max: 50 }, { k: 'umol', label: 'or', unit: 'µmol/L', min: 0, max: 855 }],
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
        if (f.kind === 'select') return [f.k, raw];
        // A value outside the possible range is never used.
        return [f.k, fieldError(f, raw) ? NaN : num(raw)];
    }));
}
