// Small & Sick Newborn: the step-by-step "Decision support" of the book's
// picture-only flowcharts. Every line and every choice is the printed words of
// the chart (as typed in the chart's text), only split into the steps a reader
// walks through. Nothing is added.
//
// A flow: { start, n: { id: { t: [markdown lines], o: [[choice, next id], ...] } } }
// - a step with one choice whose label is '' shows "Next";
// - a step with no choices ends the walk.
// The first key of `n` is the start unless `start` is given.

export const DECISION_FLOWS = {
    // 10.1 Universal Newborn Hearing Screening
    'fig-554-1': {
        n: {
            risk: { t: ['# Universal Newborn Hearing Screening Algorithm'], o: [['Universal Newborn Hearing Screening', 'oae'], ['High-Risk Infant Pathway — NICU Graduates, Cytomegalovirus (CMV), and Other Risk Factors', 'hr']] },
            oae: { t: ['**Universal Newborn Hearing Screening — Otoacoustic Emissions (OAE)**'], o: [['Pass — both ears', 'routine'], ['Refer — fail in one or both ears', 'oae2']] },
            oae2: { t: ['**Repeat OAE Within 2 Weeks**'], o: [['Pass', 'routine'], ['Fail', 'aabr']] },
            aabr: { t: ['**Automated Auditory Brainstem Response (ABR)**'], o: [['Pass', 'routine'], ['Fail', 'dabr']] },
            dabr: { t: ['**Diagnostic ABR — Performed by Audiologist**'], o: [['Confirmed hearing loss', 'ent'], ['No hearing loss', 'reassure']] },
            ent: { t: ['**ENT Referral and Early Intervention —** before 6 months of age'] },
            reassure: { t: ['**Reassure and monitor** — ongoing surveillance if risk factors present'] },
            routine: { t: ['**Routine Care**'] },
            hr: { t: ['- Proceed directly to Diagnostic ABR by 3 months of age', '- Continue periodic audiological surveillance regardless of initial result'], o: [['', 'dabr']] },
        },
    },
    // 10.2 ROP screening
    'fig-563-1': {
        n: {
            who: { t: ['# Who to Screen?', 'Any infant admitted to the Neonatal Intensive Care Unit (NICU), plus:', '- Gestational Age (GA) ≤ 34 weeks', '- GA > 34 weeks with contributing risk factors', '- GA unknown and birth weight ≤ 2000 grams', '- Other infants at paediatrician or neonatologist\'s discretion'], o: [['', 'when']] },
            when: { t: ['# When to Screen First?', '- Before discharge from NICU, OR', '- Within 30 days of life', '- Whichever comes sooner'], o: [['', 'how']] },
            how: { t: ['# How to Screen?', '- Binocular Indirect Ophthalmoscopy (BIO) using 20–30 diopter lens with scleral indenter — performed by trained ophthalmologist', '- Wide-field fundus camera (RetCam) — performed by trained and competent personnel', '- Screener should visit the NICU on the same day each week to guarantee continuity and efficacy of repeated examination'], o: [['', 'where']] },
            where: { t: ['# Where to Screen?', '- Infants not yet discharged from NICU — examined within the unit', '- Discharged preterm infants — examined in the outpatient clinic'], o: [['', 'dec']] },
            dec: { t: ['# Screening Decisions'], o: [['Retina fully vascularised with mature vessels', 'mature'], ['Partial vascular maturity', 'partial'], ['Sight-threatening ROP identified', 'rop']] },
            mature: { t: ['No further screening required'] },
            partial: { t: ['Repeat screening within 1 or 2 weeks depending on findings'], o: [['', 'dec']] },
            rop: { t: ['Urgent transfer and treatment required'] },
        },
    },
    // 11.10 Lung sequestration
    'fig-610-1': {
        n: {
            a: { t: ['① **Clinical Suspicion**', '- Respiratory distress', '- Recurrent pulmonary infections', '- Prenatal echogenic lung mass'], o: [['', 'b']] },
            b: { t: ['② **Initial Imaging**', '- Chest X-Ray (CXR)', '- Ultrasound — identify echogenic mass and systemic feeding vessel'], o: [['', 'c']] },
            c: { t: ['③ **Confirmatory Imaging**', '- CT Angiography (CTA) — gold standard', '- MRI (if indicated)'], o: [['', 'd'], ['if indicated → Optional Tests', 'opt']] },
            opt: { t: ['**Optional Tests**', '- Echocardiography (if cardiac anomalies suspected)', '- Pulmonary scintigraphy'], o: [['', 'd']] },
            d: { t: ['④ **Differential Diagnosis**', '- Congenital Cystic Adenomatoid Malformation (CCAM)', '- Bronchogenic cyst', '- Pulmonary hypoplasia'], o: [['', 'e']] },
            e: { t: ['⑤ **Definitive Diagnosis**', 'Surgical exploration and histopathological examination'], o: [['Type 1', 't1'], ['Type 2', 't2']] },
            t1: { t: ['**Intralobar Sequestration**', '- Surrounded by normal lung tissue', '- No separate pleural covering', '- Surgical lobectomy indicated'] },
            t2: { t: ['**Extralobar Sequestration**', '- Separate pleural covering', '- May be associated with other anomalies', '- Surgical excision indicated'] },
        },
    },
    // 11.12 DDH birth to 6 weeks
    'fig-623-1': {
        n: {
            a: { t: ['**Age Group: Birth to 6 Weeks**', '❶ **Screening**', '- Identify and assess known risk factors for DDH'], o: [['', 'b']] },
            b: { t: ['❷ **Physical Examination**', 'Perform structured clinical assessment — four parallel evaluation paths below'], o: [['COLUMN A: Observation', 'ca'], ['COLUMN B: Ortolani Test', 'cb'], ['COLUMN C: Barlow Test', 'cc'], ['COLUMN D: Ultrasound', 'cd']] },
            ca: { t: ['**Observation**', '- Restricted hip abduction', '- Asymmetrical skin folds'] },
            cb: { t: ['**Ortolani Test**', '- Test for dislocated hip that can be reduced'], o: [['Positive Ortolani’s Test', 'cb2']] },
            cb2: { t: ['**Positive Ortolani’s Test**', 'Dislocated hip (reducible)', '→ Immediate referral to orthopaedist', '→ Pavlik harness application'] },
            cc: { t: ['**Barlow Test**', '- Test for dislocatable (unstable) hip'], o: [['Positive Barlow’s Test', 'cc2']] },
            cc2: { t: ['**Positive Barlow’s Test**', 'Dislocatable (unstable) hip', '→ Re-evaluate in 2 weeks', '→ If persistent: prescribe Pavlik harness'] },
            cd: { t: ['**Ultrasound**', '- After 4 weeks', '- Mandatory screening'], o: [['Mild Instability on Ultrasound', 'cd2']] },
            cd2: { t: ['**Mild Instability on Ultrasound**', '→ Observe closely', '→ Advise wide-nappy (double-diapering) positioning', '→ Over 90% resolve within 2 months'] },
        },
    },
    // 11.12 DDH 6 weeks to 6 months
    'fig-624-1': {
        n: {
            a: { t: ['**Age Group:** 6 Weeks to 6 Months', '**STEP 1: PHYSICAL EXAMINATION**', '① **Physical Examination**', 'Three key clinical findings — **any one** indicates further investigation', '- LEFT: **Restriction in Hip Abduction**', '- CENTER: **Asymmetric Skin Folds**', '- RIGHT: **Positive Galeazzi Sign**'], o: [['', 'b']] },
            b: { t: ['**STEP 2: INVESTIGATIONS**', '② **Investigations**', 'Select imaging modality based on ossification centre maturity', '**Ultrasound + X-Ray**', '- Choice depends on appearance of ossification centre', '- Ultrasound preferred in younger infants', '- X-ray when ossification centre is visible', '**Radiological Findings**', '- Acetabular index > 25° = abnormal', '- Disrupted Shenton’s line'], o: [['', 'c']] },
            c: { t: ['**STEP 3: MANAGEMENT**', '③ **Management — Unstable Hips**', 'Two pathways based on severity and response to initial treatment'], o: [['Harness / Brace Treatment', 'h'], ['Follow-Up & Escalation', 'f']] },
            h: { t: ['**Harness / Brace Treatment**', '- Pavlik Harness OR Tübingen hip abduction brace', '- Duration: 6–12 weeks', '- Worn 23 hours per day, gradually tapered', '⚠️ Avoid over-abduction — risk of Avascular Necrosis of femoral head'] },
            f: { t: ['**Follow-Up & Escalation**', '- Repeat Ultrasound + X-ray every 3 weeks', '- If no improvement detected:', '-- → Reduction under General Anaesthesia', '-- → Hip plaster Spica cast application'] },
        },
    },
    // 11.12 DDH 6 to 18 months
    'fig-625-1': {
        n: {
            a: { t: ['Age Group: 6 – 18 Months', '**STEP 1: PHYSICAL EXAMINATION**', '① **Physical Examination**', 'Any of the following findings indicates further investigation:', '- **Delayed Walking**: Delayed motor milestone', '- **Trendelenburg Gait**: Abnormal pelvis tilt on weight-bearing', '- **Limb-Length Discrepancy**: Apparent or true shortening of limb'], o: [['Any finding present', 'b']] },
            b: { t: ['**STEP 2: INVESTIGATIONS**', '② **Investigations**', 'Select imaging modality based on ossification centre maturity:', '- **Ultrasound** — preferred when ossification centre is not yet visible', '- **X-Ray** — preferred when ossification centre has appeared'], o: [['', 'c']] },
            c: { t: ['**STEP 3: MANAGEMENT**', '③ **Management — Unstable / Dislocated Hip**', 'Four parallel management considerations:', '**Closed Reduction + Spica Cast**', '- Hip positioned at 90° flexion and 60° abduction', '- Spica cast applied and maintained', '**Precautions**', '- Avoid excessive abduction', '⚠️ Guard against Avascular Necrosis of the Femoral Head (AVN)', '**Follow-Up Imaging**', '- Arthrography may be required at 12 weeks', '- Assess reduction adequacy'], o: [['If Joint Remains Dislocated', 'd']] },
            d: { t: ['**If Joint Remains Dislocated**', '- Re-evaluate reduction', '- Consider escalation of treatment'], o: [['Persistent Dislocation', 'e']] },
            e: { t: ['⚠️ **Persistent Dislocation**', '- Open Reduction under General Anaesthesia', '- Reassess and repeat Spica casting'] },
        },
    },
    // 11.12 DDH 18 months and above
    'fig-626-1': {
        n: {
            a: { t: ['Age Group: 18 Months and Above', '**STEP 1: PHYSICAL EXAMINATION**', '① **Physical Examination**', 'Key clinical findings on examination:', '- **Trendelenburg Gait**: Abnormal pelvic tilt during single-leg stance — indicates hip abductor weakness', '- **Limb-Length Discrepancy**: Apparent or true shortening of the affected limb'], o: [['Proceed to investigations', 'b']] },
            b: { t: ['**STEP 2: INVESTIGATIONS**', '② **Investigations**', '- X-Ray — Anteroposterior (AP) Pelvis view', '- Assess acetabular index, femoral head position, and Shenton’s line continuity'], o: [['', 'c']] },
            c: { t: ['**STEP 3: MANAGEMENT**', '③ **Management**', 'Surgical intervention required at this age group — select osteotomy type:'], o: [['Salter Osteotomy', 's'], ['Pemberton / Dega Osteotomy', 'p'], ['Derotation Femoral Osteotomy', 'd']] },
            s: { t: ['**Salter Osteotomy**', '- Indicated for young children', '- Redirects the acetabulum to improve femoral head coverage', '- Combined with open reduction if needed'] },
            p: { t: ['**Pemberton / Dega Osteotomy**', '- Indicated for neglected or late-presenting cases', '- Reshapes the acetabulum for improved coverage', '- Dega osteotomy: alternative technique'] },
            d: { t: ['**Derotation Femoral Osteotomy**', '- Corrects femoral anteversion', '- Performed with femoral shortening', '- Reduces tension on soft tissues after reduction'] },
        },
    },
    // 11.6 Intestinal obstruction
    'fig-592-1': {
        n: {
            a: { t: ['① **Clinical Presentation**', '- Bilious vomiting', '- Failure to pass meconium'], o: [['', 'b']] },
            b: { t: ['② **Stabilization**', '- Nil Per Os (NPO)', '- Nasogastric (NG) tube insertion', '- IV fluids administration', '- Correct electrolyte imbalances'], o: [['', 'c']] },
            c: { t: ['③ **Abdominal X-Ray**', 'Interpret findings to determine pathway'], o: [['', 'q']] },
            q: { t: ['**X-Ray Findings?**'], o: [['Double bubble', 'd1'], ['Soap bubble', 'd2'], ['Air-fluid levels (distal)', 'd3'], ['Volvulus suspected', 'd4']] },
            d1: { t: ['**Duodenal Atresia** → **Surgery**'] },
            d2: { t: ['**Meconium Ileus** → **Contrast Enema ± Surgery**'] },
            d3: { t: ['**Consider Hirschsprung’s Disease** → **Rectal Biopsy**'] },
            d4: { t: ['**Suspected Volvulus** → Urgent Ultrasound → **Urgent Surgery**'] },
        },
    },
    // 11.6 Suspected GI obstruction
    'fig-594-1': {
        n: {
            a: { t: ['① **Initial Assessment**', '- Antenatal & postnatal history', '- Abdominal examination', '- Perineal examination'], o: [['', 'b']] },
            b: { t: ['② **Immediate Stabilization**', '- Airway, IV access, O₂', '- NPO + NG decompression', '- IV fluids, correct electrolytes', '- Broad-spectrum antibiotics'], o: [['', 'c']] },
            c: { t: ['③ **Investigations**', '- CBC, electrolytes, blood gases', '- X-ray abdomen (supine/erect)', '- Contrast studies', '- Ultrasound'], o: [['', 'd']] },
            d: { t: ['④ **Suspected GIT Obstruction**', '~ Bilious vomiting · Abdominal distension · Failure to pass meconium'], o: [['Esophageal Atresia', 'e1'], ['Pyloric Stenosis', 'e2'], ['Duodenal Atresia', 'e3'], ['Jejunoileal / Colonic Atresia', 'e4'], ['Meconium Ileus', 'e5'], ['Hirschsprung’s s Disease', 'e6'], ['Anorectal Malformation', 'e7']] },
            e1: { t: ['**Esophageal Atresia** → Surgical repair'], o: [['', 'f']] },
            e2: { t: ['**Pyloric Stenosis** → Ramstedt pyloromyotomy'], o: [['', 'f']] },
            e3: { t: ['**Duodenal Atresia** → Duodenoduodenostomy'], o: [['', 'f']] },
            e4: { t: ['**Jejunoileal / Colonic Atresia** → Resection + Anastomosis'], o: [['', 'f']] },
            e5: { t: ['**Meconium Ileus** → Contrast enema / Surgery'], o: [['', 'f']] },
            e6: { t: ['**Hirschsprung’s s Disease** → Decompression → Pull-through'], o: [['', 'f']] },
            e7: { t: ['**Anorectal Malformation** → Colostomy → Primary repair'], o: [['', 'f']] },
            f: { t: ['⑤ **Postoperative & Supportive Care**', '- Monitor vitals, NG output, urine output', '- Pain management', '- IV fluids + TPN', '- IV fluids + TPN', '- Gradual enteral feeding', '- Watch for complications'] },
        },
    },
    // 11.9 CDH prenatal
    'fig-605-1': {
        n: {
            a: { t: ['① **Routine Anomaly Scan**', 'Gestational age: 18–22 weeks'], o: [['', 'b']] },
            b: { t: ['② **Suspected CDH**', '- Abdominal organs herniated into thorax', '- Mediastinal shift', '- Polyhydramnios'], o: [['', 'c']] },
            c: { t: ['③ **Detailed Fetal Ultrasound Scan**', '- Laterality (left vs. right CDH)', '- Organs involved', '- Liver position', '- Associated structural anomalies'], o: [['', 'd']] },
            d: { t: ['④ **Fetal Echocardiography**', 'Assess cardiac anatomy and function'], o: [['', 'e']] },
            e: { t: ['⑤ **Fetal MRI**', '- If available', '- Assess total fetal lung volume (TFLV)', '- Guide prognosis and intervention planning'], o: [['', 'f']] },
            f: { t: ['⑥ **Genetic Testing**', '- Indicated if additional structural anomalies detected', '- Chromosomal microarray / karyotype'], o: [['', 'g']] },
            g: { t: ['⑦ **Multidisciplinary Counseling & Delivery Planning**', '- Neonatology, pediatric surgery, obstetrics', '- Parental counseling on prognosis', '- Plan delivery at specialist center', '- Antenatal corticosteroids if indicated'] },
        },
    },
    // 11.9 CDH postnatal
    'fig-606-1': {
        n: {
            a: { t: ['① **Clinical Presentation**', '- Newborn in respiratory distress', '- Scaphoid (sunken) abdomen'], o: [['', 'b']] },
            b: { t: ['② **Immediate Stabilization**', '- NO bag-mask ventilation (underline NO)', '- Nasogastric (NG) tube insertion', '- Gentle endotracheal intubation if needed'], o: [['', 'c']] },
            c: { t: ['③ **Chest X-Ray (CXR)**', '- Bowel loops visible in thoracic cavity', '- Mediastinal shift', '- NG tube in thoracic stomach position'], o: [['', 'd'], ['If diagnosis unclear', 'us']] },
            us: { t: ['**Bedside Ultrasound**: Clarify diagnosis if CXR findings are equivocal (adjunct step)'], o: [['', 'd']] },
            d: { t: ['④ **Echocardiography**', '- Assess for pulmonary hypertension', '- Identify associated cardiac anomalies'], o: [['', 'e']] },
            e: { t: ['⑤ **Confirm Diagnosis**', 'Integrate clinical, radiological, and echocardiographic findings to confirm CDH'], o: [['', 'f']] },
            f: { t: ['⑥ **Refer to Pediatric Surgery**', '- After stabilization is achieved', '- Urgent referral for surgical repair planning'] },
        },
    },
    // 2.3 CPAP weaning
    'fig-71-1': {
        n: {
            a: { t: ['# WEANING CRITERIA', '- **FiO₂ ≤ 30%**', '- No distress (RR < 60/min, minimal retractions)', '- No sepsis, significant apnea or bradycardia/PDA treatment ongoing'], o: [['', 'b']] },
            b: { t: ['# NON-BPD INFANTS', '- Non-BPD infants can be considered safe to trial off CPAP if they meet:', '-- PMA ≥ 32 weeks if GA ≤ 28 weeks, or ≥ 30 weeks if GA > 28 weeks'], o: [['', 'c']] },
            c: { t: ['# WEANING PROCESS', '1. **Process:** Reduce CPAP by 1 cm H₂O every 12-24 hrs', '2. Stop CPAP once stable at 5 cm H₂O with FiO₂ ≤ 30%', '3. Transition to nasal cannula if required'], o: [['', 'd']] },
            d: { t: ['# KEY SAFETY POINTS', '- Ensure equipment function and oxygen blending', '- Always insert OGT to prevent gastric distension', '- Escalate to mechanical ventilation if:', '-- FiO₂ > 40% required', '-- Severe apnea persists', '-- Hypercapnia and acidosis worse', '-- Hemodynamic instability develops'] },
        },
    },
    // 2.4 Desaturation in ventilated newborns
    'desaturation-ventilated': {
        n: {
            a: { t: ['- Acute Clinical Deterioration', '- sudden onset of hypoxia followed by bradycardia'], o: [['', 'b']] },
            b: { t: ['Disconnect from the ventilator, suction and bagging'], o: [['Improvement', 'yes'], ['No improvement', 'no']] },
            yes: { t: ['**Do:**', '- Clinical assessment (air entry and chest movement).', '- Chest X-ray, blood gas.', '- Review the ventilator graphics (Pressure-Volume Loop).', '- Adjust the ventilator setting'] },
            no: { t: ['**Rule Out:**', '- D: Displacement of ETT.', '- O: Obstruction of ETT e.g. sticky secretion.', '- P: Pneumothorax.', '- E: Equipment (Ventilator) Failure.', '**Do:**', '- Clinical assessment (Air entry and chest movement)', '- Suction of ETT.', '- Transillumination test or needling of the Chest.', '- Urgent Chest X-ray.', '- Check by CO2 detector.', '- Consider Extubation and re-intubation. After ruling out pulmonary haemorrhage and pneumothorax.'] },
        },
    },
    // 2.6 Apnoea of prematurity
    'apnoea-flowchart': {
        n: {
            a: { t: ['**Preterm Baby Identified as Fulfilling Apnoea of Prematurity Definition**', '**Other causes of Apnoea excluded**'], o: [['Any of', 'a2']] },
            a2: { t: ['- Cessation of breathing for ≥20 seconds', '- Cessation of breathing for ≥10 seconds with a heart rate < 100 bpm', '- Cessation of breathing for ≥10 seconds with SpO2 < 90 %'], o: [['Follow steps', 'b']] },
            b: { t: ['- **Step1** Ensure neck and head are in neutral position', '- **Step 2** Remove secretions from mouth or nose if present', '- **Step 3** Start Tactile Stimulation'], o: [['', 'c']] },
            c: { t: ['Assess Response after 10-15 Seconds of starting Intervention'], o: [['O₂ Sat ≥ 90 % and Heart rate > 100 bpm and Effective breathing.', 'ok'], ['No Effective breathing or O₂ Sat < 90% longer than 10 seconds or HR< 100 bpm', 'o2']] },
            ok: { t: ['**Continue to monitor.**', '**Record in Apnoea Chart.**', '- Is escalation required? CPAP, LFNC, HFNC, NIPPV, Ventilation?'] },
            o2: { t: ['**Start free flow oxygen (100 %) or increase oxygen if on nasal cannula or CPAP.**', 'Assess Response after 10-15 Seconds of starting'], o: [['O₂ Sat ≥ 90% or rising and Heart rate > 100 bpm and Effective breathing.', 'ok'], ['No Effective breathing or O₂ Sat < 90% or HR< 100 bpm', 'ppv']] },
            ppv: { t: ['**Start PPV 16/5, 30% O₂.**', '**Doctor to assess the baby.**', '**Consider mechanical ventilation**'] },
        },
    },
    // 2.9 PPHN
    'fig-138-1': {
        n: {
            a: { t: ['Confirm PPHN and rule out structural heart disease by ECHO'], o: [['', 'b']] },
            b: { t: ['Trial of HHHFNC, CPAP and Non invasive ventilation'], o: [['', 'c']] },
            c: { t: ['Intubated Neonates - Lung recruitment with optimal PEEP / MAP', 'Parenchymal lung disease (MAS) – Administer Surfactant', 'Suspected Sepsis - Initiate antibiotics'], o: [['Normal Blood Pressure + Good cardiac function', 'g'], ['Normal Blood Pressure + Cardiac dysfunction', 'cd'], ['Low Blood Pressure + Good Cardiac function', 'lg'], ['Low Blood Pressure + Cardiac dysfunction', 'lc']] },
            g: { t: ['**Normal Blood Pressure + Good cardiac function**'], o: [['Neonates with Sepsis', 'g1'], ['Neonates without Sepsis', 'g2']] },
            g1: { t: ['Milrinone (IV)'], o: [['No response', 'g3']] },
            g2: { t: ['Sildenafil oral or (IV) (If Available) Milrinone (IV)'], o: [['No response', 'g3']] },
            g3: { t: ['Add Milrinone or sildenafil (Whichever is not added in previous step)'], o: [['No response', 'g4']] },
            g4: { t: ['No response'], o: [['Restrictive ductus RV Dysfunction', 'rd'], ['Oral Bosentan', 'ob']] },
            rd: { t: ['Restrictive ductus RV Dysfunction'], o: [['', 'pg']] },
            pg: { t: ['Inj Prostaglandin E1'], o: [['No response', 'g5']] },
            ob: { t: ['Oral Bosentan'], o: [['Restrictive ductus RV Dysfunction', 'rd'], ['No response', 'g5']] },
            g5: { t: ['Refer to Centre with facility of iNO / ECMO'] },
            cd: { t: ['Milrinone (IV)'], o: [['', 'g3']] },
            lg: { t: ['Fluid bolus (10ml/kg) (Up to 2 bolus )'], o: [['', 'lg2']] },
            lg2: { t: ['Dopamine'], o: [['', 'lg3']] },
            lg3: { t: ['Norepinephrine/ Vasopressin'] },
            lc: { t: ['Epinephrine Dobutamine'] },
        },
    },
    // 3.1 Cyanosis / apnoea
    'fig-178-1': {
        n: {
            a: { t: ['① **Neonate with Cyanosis or Apnoea**', 'Initial clinical presentation requiring urgent assessment'], o: [['', 'b']] },
            b: { t: ['② **Exclude Sepsis / Respiratory Causes**', 'Assess for infectious, pulmonary, and metabolic aetiology'], o: [['Sepsis / Respiratory cause identified', 'abc'], ['No sepsis / respiratory cause — cardiac suspected', 'chd']] },
            abc: { t: ['③ **Stabilise — ABC**', '- Airway management', '- Breathing support', '- Circulation stabilisation'] },
            chd: { t: ['③ **Congenital Heart Disease (CHD) Suspected**', 'Proceed with cardiac workup and urgent management'], o: [['', 'w']] },
            w: { t: ['**Basic Cardiac Workup**', '- Arterial Blood Gas (ABG)', '- Chest X-Ray (CXR)', '- Electrocardiogram (ECG)', '- Four-limb blood pressure measurement', '**Start Prostaglandin E1 (PGE1) Infusion**', '- Maintain ductal patency', '- Simultaneously stabilise Airway, Breathing, Circulation', '**Urgent Echocardiography (ECHO)**', '- Confirm structural cardiac defect', '- Define anatomy for management planning'], o: [['', 'nicu']] },
            nicu: { t: ['④ **Transfer to NICU & Cardiology Referral**', '- Neonatal Intensive Care Unit (NICU) admission', '- Urgent paediatric cardiology referral', '- Ongoing haemodynamic monitoring'] },
        },
    },
    // 3.1 Pulse oximetry screening
    'fig-179-1': {
        n: {
            a: { t: ['**Birth**', '**Off supplemental oxygen?**'], o: [['No', 'defer'], ['Yes', 'b']] },
            defer: { t: ['(defer screening)'] },
            b: { t: ['**Age ≥ 24 hours OR pending discharge?**'], o: [['No', 'wait'], ['Yes', 's1']] },
            wait: { t: ['(repeat when criteria met)'] },
            s1: { t: ['**Pulse Oximetry — Screen 1**', '- Right hand (pre-ductal)', '- One foot (post-ductal)', '**SpO₂ < 90% in right hand OR foot?**'], o: [['Yes', 'fail'], ['No', 's1b']] },
            s1b: { t: ['**SpO₂ ≥ 95% at BOTH sites AND saturation difference ≤ 3%?**'], o: [['Yes', 'pass'], ['No', 's2']] },
            s2: { t: ['**Retest in 1 Hour**', '- Pulse Oximetry — Screen 2', '- Right hand **AND** one foot', '**SpO₂ ≥ 95% at BOTH sites AND saturation difference ≤ 3%?**'], o: [['Yes', 'pass'], ['No', 'fail']] },
            pass: { t: ['# ✓ Pass', '- Do **NOT** repeat pulse oximetry', '- Provide routine newborn care'] },
            fail: { t: ['# ✕ Fail', '- Do **NOT** repeat pulse oximetry', '- Proceed with immediate clinical assessment'] },
        },
    },
    // 3.2 PDA
    'fig-186-1': {
        n: {
            a: { t: ['**PDA confirmed by Echocardiography**', 'Preterm infant ≤ 28 weeks gestation'], o: [['PATHWAY A HEMODYNAMICALLY INSIGNIFICANT PDA', 'a1'], ['PATHWAY B HEMODYNAMICALLY SIGNIFICANT PDA, MEDICAL TREATMENT', 'b1']] },
            a1: { t: ['**A1** Hemodynamically Insignificant PDA'], o: [['', 'a2']] },
            a2: { t: ['**A2** **Conservative Management**', '- Consider fluid restriction', '- Optimise haematocrit (HCT)', '- Optimise ventilation including PEEP (Positive End-Expiratory Pressure)'], o: [['', 'a3']] },
            a3: { t: ['**A3** **Scheduled Follow-Up Echocardiography**'] },
            b1: { t: ['**B1** Hemodynamically Significant PDA'], o: [['Medical Treatment Indicated', 'b2'], ['PATHWAY C CONTRAINDICATION TO MEDICAL TREATMENT', 'c1']] },
            b2: { t: ['**B2** Medical Treatment Indicated'], o: [['', 'b3']] },
            b3: { t: ['**B3** **Ibuprofen Course**'], o: [['If PDA diagnosed at < 7 days of age', 'b3a'], ['If PDA diagnosed at ≥ 7 days of age', 'b3b']] },
            b3a: { t: ['IV Ibuprofen: 10 mg/kg initial dose, then 5 mg/kg at 24-hour intervals × 2 doses'], o: [['Failure of Second Ibuprofen Course', 'b4']] },
            b3b: { t: ['Oral Ibuprofen: 20 mg/kg on Day 1, then 10 mg/kg daily × 2 days'], o: [['Failure of Second Ibuprofen Course', 'b4']] },
            b4: { t: ['**B4** **Failure of Second Ibuprofen Course**', '- Start Paracetamol 15 mg/kg every 6 hours for 5–7 days', '- Re-evaluate with echocardiography', '- Consider resuming conservative management'], o: [['', 'surg']] },
            c1: { t: ['**C1** **Contraindication to Ibuprofen**', '- Start Paracetamol 15 mg/kg every 6 hours for 5–7 days'], o: [['Persistent Contraindication to Medical Treatment', 'c2']] },
            c2: { t: ['**C2** **Persistent Contraindication to Medical Treatment**', 'Proceed to definitive intervention'], o: [['', 'surg']] },
            surg: { t: ['**Surgical / Device Closure**', '- Surgical ligation of PDA', '- Or transcatheter device closure', '- After failure of medical treatment or when medical treatment is contraindicated'] },
        },
    },
    // 3.3 Shock: initial evaluation
    'fig-192-1': {
        n: {
            a: { t: ['**Initial Stabilization**', '- Maintain alrway, breathing, an circulation (provide oxygen, start ventilation if needed)', '- Monitor HR. BP, spO , and urine output', '- Secure IV/umbilical access', '- Administer 10–20 mL/kg isotonic saline bolus if perfusion poor', '- Start emplric ambiotics (sepsis is common cause)'], o: [['', 'b']] },
            b: { t: ['**Initial Investigations**', '- CBC, electrolytes, glucose, lactate, CRP', '- Blood culture, possibly CSE if sepsis suspected', '- Chest/abdominal X-ray', '- Consider bedside ECHO (if cardiac cause suspected)'], o: [['', 'c']] },
            c: { t: ['**Assess Response to Initial Fluid Bolus**'], o: [['If improved:', 'ok'], ['If poor response:', 'poor'], ['Targeted Management (Based on Type of Shock)', 'tm']] },
            ok: { t: ['**If improved:**', '- Continue supportive care, monitor clos-ely'] },
            poor: { t: ['**If poor response:**', '- Give 2nd bolus (10–20 mL/kg)', '- If still no improvenet + start vasopressor/ intorepe (e.g). clopamine, epinephrine)', '- Evaluate for cause of shock (cardlac, septic, adrenal, or other)'] },
            tm: { t: ['**Targeted Management** (Based on Type of Shock)'], o: [['Cardlogenic', 't1'], ['Septic', 't2'], ['Adrenal / Cortisol Deficiency', 't3']] },
            t1: { t: ['- Oxygen cautious fluids. monitor closely'], o: [['', 'mon']] },
            t2: { t: ['- Continue antiblotics. fluid resuscitation, start vasopre-sors if neeale, identify infec.'], o: [['', 'mon']] },
            t3: { t: ['- Givc Hydrocortisone 1 mg/kg 1V repeat every & hours if responsive'], o: [['', 'mon']] },
            mon: { t: ['**Ongoing Monitoring**', '- Reassess vitals, perfusion, lactate, urine outpot. +, glucose.', '- Adjust fluids and intoropes based on response', '- Repeat ECHO/labs if shock persists to improve reonatal survival.'] },
        },
    },
    // 3.3 Causes of shock
    'fig-194-1': {
        n: {
            a: { t: ['# Management of the Different Causes of Shock'], o: [['① Suspected Cardiac Disease', 'c'], ['② Septic Shock', 's'], ['③ Evidence of Acute Blood Loss Anemia', 'b'], ['④ Suspected Adrenal Insufficiency (Primary or Secondary)', 'ad'], ['⑤ Other or Uncertain Aetiology', 'o']] },
            c: { t: ['- Obtain / Review Chest X-Ray (CXR)', '- Obtain Electrocardiogram (ECG)', '- Measure Four-Extremity Blood Pressure (BP)', '- Measure Pre- and Post-Ductal Oxygen (O₂) Saturation', '- Consult Cardiology', '- Perform Echocardiography', '**What Cardiac Problem Is Suspected?**'], o: [['Structural Heart Disease / Cardiomyopathy', 'c1'], ['Arrhythmia', 'c2']] },
            c1: { t: ['- Start Prostaglandin E1 (PGE1) Infusion if ductal-dependent lesion is identified or suspected', '- Provide additional interventions in consultation with cardiologist'] },
            c2: { t: ['- Provide treatment for arrhythmia in consultation with cardiologist'] },
            s: { t: ['- Continue supportive care as needed (see footnote)', '- Consider Hydrocortisone for shock refractory to fluid resuscitation and vasopressor therapy', '- Address focal sources of infection (e.g., remove central venous catheter if possible)', '- Consider broadening antimicrobial coverage if neonate is not improving – consult Infectious Disease (ID)', '- Additional evaluation may include: Echocardiography, Lumbar Puncture, and/or Abdominal Imaging', '~ * Additional fluid resuscitation, respiratory support, vasopressor support, and antimicrobial therapy'] },
            b: { t: ['- Provide additional volume as needed with Red Blood Cell (RBC) Transfusion and isotonic crystalloid', '- Identify source of bleeding'] },
            ad: { t: ['- Administer Hydrocortisone'] },
            o: { t: ['- Continue supportive care as needed (see footnote)', '- Consider Hydrocortisone for shock refractory to fluid resuscitation and vasopressor therapy', '- Continue close monitoring', '- Additional evaluation may include: Echocardiography, Abdominal Imaging, Lumbar Puncture, and/or Head Ultrasonography', '~ * Additional fluid resuscitation, respiratory support, vasopressor support, and antimicrobial therapy'] },
        },
    },
    // 3.4 SVT
    'fig-199-2': {
        n: {
            a: { t: ['Attempt vagal maneuvers* and obtain IV access', '* Place a bag of iced water over an infant\'s eyes and forehead and hold for 15-30 seconds. Do not cover the infant\'s nose or mouth'], o: [['', 'b'], ['Termination with sustained sinus rhythm', 'e']] },
            b: { t: ['Rapid push of adenosine; 0.2 mg/kg IV'], o: [['Brief termination with reinitiation of SVT', 'bt'], ['Rapid push of adenosine 0.3-0.4 mg/kg IV', 'c'], ['Termination with sustained sinus rhythm', 'e']] },
            bt: { t: ['Brief termination with reinitiation of SVT'], o: [['', 'd']] },
            c: { t: ['Rapid push of adenosine 0.3-0.4 mg/kg IV'], o: [['', 'd'], ['Termination with sustained sinus rhythm', 'e']] },
            d: { t: ['Esmolol 500 mcg/kg IV; 500 mcg/kg rapid IV bolus followed by 50–200 mcg/kg/min', 'Amiodarone 5 mg/kg IV; Loading 5 mg/kg over 20–60 min (infusion rate not exceeding 0.25 mg/kg/min)'], o: [['Termination with sustained sinus rhythm', 'e']] },
            e: { t: ['Termination with sustained sinus rhythm'], o: [['No preexcitation', 'np'], ['Preexcitation', 'p']] },
            np: { t: ['Propranolol 2-4 mg/kg/d OR Digoxin 10 mcg/kg/d'] },
            p: { t: ['Propranolol 2-4 mg/kg/d'] },
        },
    },
    // 3.4 Tachy- and bradyarrhythmia
    'fig-200-1': {
        n: {
            a: { t: ['# 3.4.6 Management Algorithm: Tachyarrhythmia and Bradyarrhythmia'], o: [['TACHYARRHYTHIIA', 'tachy'], ['BRADYARRHYTHMIA', 'brady']] },
            tachy: { t: ['# TACHYARRHYTHIIA'], o: [['NARROW-QRS', 'nq'], ['WIDE-QRS', 'wq']] },
            nq: { t: ['# NARROW-QRS'], o: [['Stable', 'nqs'], ['Unstable', 'nqu']] },
            nqs: { t: ['Vagal maneuvers adenosine, propranolol or digoxin'] },
            nqu: { t: ['Synchronized Cardioversion'] },
            wq: { t: ['# WIDE-QRS'], o: [['Stable', 'wqs'], ['Unstable', 'wqu']] },
            wqs: { t: ['Procainamide. lidocaine In VT'] },
            wqu: { t: ['Synchronizeıd cardioversion'], o: [['no response', 'wqu2']] },
            wqu2: { t: ['asynchronous mode'] },
            brady: { t: ['# BRADYARRHYTHMIA'], o: [['Unstable', 'bu']] },
            bu: { t: ['A B C;* atropine & isoproterenol. temporary transvenous pacing.', '* A B C, airway, breathing, circulation'] },
        },
    },
    // 4.3 Insufficient breast milk
    'fig-219-1': {
        n: {
            s1: { t: ['# STEP 1 Counselling on Breastfeeding Technique', '- Assess and correct attachment and positioning', '- Encourage frequent breasfeeding (8–12 times daily)', '- Provide skin-to-skin contact', '- Reassure mother'], o: [['', 's2']] },
            s2: { t: ['# STEP 2 Expressed Breast Milk (EBM)', '- Teach hand expression or pump use', '- Collect and store EBM safely', '- Offer EBM by cup, spoon, or IG tube'], o: [['', 's3']] },
            s3: { t: ['# STEP 3 Wet nurse Feeding', '- Identify a healthy wet nurse', '- Conduct medical screening for safety'], o: [['', 's4']] },
            s4: { t: ['# STEP 4 Alternative Milk (BMS', '- Use only if none of the above options are available', '- Requires physician approval'] },
        },
    },
    // 4.5 Feeding intolerance approach
    'feeding-intolerance-approach': {
        n: {
            a: { t: ['**Suspected feeding intolerance**', '- Vomiting', '- GRV > 50% of previous 4 hours’ feed volume', '- Persistent or increasing GRV', '- Abdominal distension/increasing abdominal girth', '- Abdominal tenderness', '- Presence, absence or poorer quality of bowel sounds', '- Presence of abnormal stools', '**Signs of necrotising enterocolitis**', '- Bile-stained or bloody vomitus and/or aspirates', '- Severe abdominal distention', '- Visual bowel loops or abdominal discolouration', '- Severe abdominal tenderness', '- Abnormal stools, either watery or macroscopically bloody', '- Quick decline in infant’s clinical condition'], o: [['', 'b']] },
            b: { t: ['Aspirate stomach and assess the nature, volume of GRV'], o: [['Clear/digested/partially digested; no blood or bile-stained residuals', 'c'], ['Blood or bile-stained, or if clinical condition is not reassuring together with residuals', 'bad']] },
            c: { t: ['**Assess gastric residual volume**'], o: [['<50% of feeding volume', 'lo'], ['>50% of feeding volume', 'hi']] },
            lo: { t: ['Assess clinically and if reassuring → Continue feeding → **Evaluate at next feed**'] },
            hi: { t: ['Assess clinically and if reassuring → Stop 2-4 feeds & investigate'], o: [['', 'bad']] },
            bad: { t: ['- Assess clinically', '- Stop feeds', '- Septic work-up', '- Imaging', '- Consider gastric free drainage if abdomen very distended', '**Manage accordingly**', 'GRV = gastric residual volume'] },
        },
    },
    // 4.5 Feeding intolerance risk
    'feeding-intolerance-risk': {
        n: {
            a: { t: ['**Feeding intolerance risk assessment**'], o: [['Large volume gastric residuals (GR) — Bloody/Blood-stained — Greenish (persistent) — Abdominal distension — Abnormal abdominal examination — Systemic manifestations', 'hi'], ['Small volume GR — Clear / digested / semi-digested — Not bloody or bile-stained — Benign abdominal examination — No systemic manifestations', 'lo']] },
            hi: { t: ['# Higher risk', '- More serious', '- More concerning', '- Higher risk of subsequent NEC', 'GR = gastric residuals; NEC = necrotising enterocolitis'] },
            lo: { t: ['# Lower risk', '- Less serious', '- Less concerning', '- Lower risk of subsequent NEC', 'GR = gastric residuals; NEC = necrotising enterocolitis'] },
        },
    },
    // 4.9 Kidney injury
    'fig-266-1': {
        n: {
            a: { t: ['① **Renal Ultrasound**', 'Initial imaging to guide diagnostic classification of kidney injury'], o: [['Dilated pelvicalyceal system or calculi', 'd'], ['Large, echo-bright kidneys', 'l'], ['Small kidney or cyst', 's']] },
            d: { t: ['**Dilated Pelvicalyceal System or Calculi**', 'Obstruction or stone disease identified on ultrasound', '② **Urological Referral**', '- Refer to urology for further evaluation', '- Assess for urinary tract obstruction or nephrolithiasis'] },
            l: { t: ['**Large, Echo-Bright Kidneys**', 'Bilateral enlarged and hyperechoic kidneys on ultrasound', '② **Acute Kidney Injury (AKI)**', '- Investigate precipitating cause', '- Optimise fluid balance and renal perfusion', '- Monitor renal function closely'] },
            s: { t: ['**Small Kidney or Renal Cyst**', 'Small or atrophic kidney, or cystic lesion identified', '② **Chronic Kidney Disease (CKD)**', '- Nephrology referral', '- Long-term monitoring of renal function', '- Manage complications of CKD'] },
        },
    },
    // 4.9 Oliguria
    'fig-268-1': {
        n: {
            a: { t: ['① **Oliguria**', 'Urine output below expected threshold — initiate assessment and first-line management'], o: [['', 'b']] },
            b: { t: ['② **First-Line Management**', '- Fluid therapy to restore intravascular volume', '- Restoration of cardiac output', '- Correct precipitating factors', '- Correct acid-base imbalances', '- Correct electrolyte disturbances'], o: [['', 'q1']] },
            q1: { t: ['**Oliguria resolved?**'], o: [['Yes — Diuresis achieved', 'd1'], ['No — persists', 'c']] },
            d1: { t: ['✓ **Diuresis**: Urine output restored — continue monitoring'] },
            c: { t: ['③ **Furosemide Trial**', '- Administer Furosemide (loop diuretic)', '- Reassess urine output response'], o: [['', 'q2']] },
            q2: { t: ['**Oliguria resolved after Furosemide?**'], o: [['Yes — Diuresis achieved', 'd2'], ['No — persists', 'k']] },
            d2: { t: ['✓ **Diuresis after Furosemide**: Maintain diuresis — monitor fluid balance'] },
            k: { t: ['④ **Kidney Replacement Therapy (KRT)**', '- Indicated for refractory oliguria', '- Options: peritoneal dialysis or haemodialysis', '- Monitor for fluid overload > 10% body weight'], o: [['', 'ckd'], ['Fluid Overload > 10%', 'fo']] },
            fo: { t: ['⚠ **Fluid Overload > 10%**: Urgent indication for Kidney Replacement Therapy — initiate promptly'], o: [['', 'ckd']] },
            ckd: { t: ['⑤ **Chronic Kidney Disease (CKD)**', '- Long-term sequela of persistent acute kidney injury', '- Nephrology follow-up essential', '- Monitor GFR, blood pressure, and electrolytes'], o: [['Recovery', 'rec']] },
            rec: { t: ['✓ **Recovery**: Resolution of acute episode — ongoing renal surveillance'] },
        },
    },
    // 5.2 Vomiting and regurgitation
    'fig-283-1': {
        n: {
            a: { t: ['**Neonate with Vomiting or Regurgitation**'], o: [['', 'ah']] },
            ah: { t: ['**Assess History & Examination**'], o: [['Red flags present', 'red'], ['No red flags', 'gor']] },
            red: { t: ['**Urgent Referral & Investigation**', '- Bilious vomiting or blood in vomit', '- Forceful projectile vomiting', '- Failure to thrive or weight loss', '- Fever or abdominal distension'] },
            gor: { t: ['**Likely Physiological Gastro-Oesophageal Reflux (GOR)**'], o: [['', 'cm']] },
            cm: { t: ['**Conservative Management**', '- Reassure parents', '- Small and frequent feeds', '- Upright positioning after feeds', '- Supine for sleep', '- Continue breastfeeding — thickeners if bottle-fed'], o: [['', 'q1']] },
            q1: { t: ['**? Persistent symptoms or suspected GERD?**'], o: [['No', 'mon'], ['Yes', 'fm']] },
            mon: { t: ['Continue Monitoring — review if symptoms change'] },
            fm: { t: ['**Feeding Modifications**', '- Thickened feeds', '- Cow’s milk protein elimination if allergy suspected', '- Short course of alginate therapy'], o: [['', 'q2']] },
            q2: { t: ['**? Severe or complicated GERD?**'], o: [['No', 'rm'], ['Yes', 'ph']] },
            rm: { t: ['Reassure and Monitor'] },
            ph: { t: ['**Pharmacological Therapy**', '- Proton Pump Inhibitor (PPI): Omeprazole — first line', '- Histamine-2 Receptor Antagonist (H2RA): if PPI unsuitable', '- Use minimum effective dose', '- Review therapy regularly'], o: [['', 'esc']] },
            esc: { t: ['**Refractory or Severe Disease — escalate**'], o: [['', 'sp']] },
            sp: { t: ['**Specialist Referral and Investigation**', '- pH-impedance monitoring', '- Upper gastrointestinal (GI) contrast study', '- Endoscopy', '- Consider surgical fundoplication if indicated'] },
        },
    },
    // 5.3 Hypoglycaemia management
    'hypoglycaemia-management': {
        n: {
            a: { t: ['≥1 Hypoglycaemia Risk Factor Present', '≥1 hypoglycaemia clinical sign / diagnosis present'], o: [['', 'b']] },
            b: { t: ['Check glucose 2-4 hours after birth'], o: [['', 'c']] },
            c: { t: ['If Hypoglycaemia confirmed'], o: [['Asymptomatic baby≥37 weeks Blood glucose < 2 mmol L', 'gel'], ['Asymptomatic baby <37 weeks Blood glucose < 2.6 mmol L', 'gel'], ['Symptomatic or severe (Blood Glucose <1 mmol L or clinical signs)', 'iv']] },
            gel: { t: ['- Initiate feeding and / or oral 40% glucose gel then', '- Check blood glucose after 30 minutes', '- Repeat glucose gel maximum 2 doses per episode, 6 doses in 48 hours'], o: [['If hypoglycaemia persists →', 'iv']] },
            iv: { t: ['- I/V Dextrox 10 % 2.5ml / kg bolus followed by 60 ml / kg /day 1', '- Check glucose pre each feed (2-3 hourly approximately'], o: [['If hypoglycaemia persists', 'endo']] },
            endo: { t: ['- Refer to endocrinology', '- Consider hypoglycaemia screening', '- Consider hyperinsulinism'] },
        },
    },
    // 5.3 Hypoglycaemia flowchart 2
    'hypoglycaemia-flowchart-2': {
        n: {
            a: { t: ['**Flowchart2: Blood glucose <1.0mmol/l and/ or clinical signs consistent with hypoglycaemia.**', '**Obtain intravenous (IV access).**', '- Collect blood sample for laboratory confirmation of blood glucose and hypoglycaemia screening tests', '- Consider screening and treatment for sepsis.', '- **Admit to Neonatal Unit.**'], o: [['', 'b'], ['Unable to obtain immediate IV access.', 'noiv']] },
            noiv: { t: ['**Unable to obtain immediate IV access.** → 40% dextrose gel 200mg/kg massaged into the buccal mucosa can be given while IV access is obtained OR intramuscular glucagon (200 micrograms/kg).'], o: [['', 'b']] },
            b: { t: ['- Give IV 10% glucose 2.5ml/kg.', '- Start IV infusion of 10% glucose at 60ml/kg/d.'], o: [['', 'b2']] },
            b2: { t: ['- Continue to feed orally if no contraindication (breast or formula).', '- **Recheck blood glucose after 30 minutes.**'], o: [['Blood glucose <1.0mmol/l or abnormal clinical signs.', 'lo'], ['Is the blood glucose 1.0-2.5mmol/l and no abnormal clinical signs?', 'mid'], ['Blood glucose >2.5mmol/l.', 'ok']] },
            lo: { t: ['- Give IV 10% glucose 2.5ml/kg.', '- Increase glucose delivery rate by 2mg/kg/minute by increasing volume and/ or concentration of glucose infusion*.', '- Recheck BG after 30 minutes.', '- **Repeat cycle if BG <1.0mmol/l or there are abnormal clinical signs.**'], o: [['Blood glucose <1.0mmol/l or abnormal clinical signs.', 'lo'], ['Is the blood glucose 1.0-2.5mmol/l and no abnormal clinical signs?', 'mid'], ['Blood glucose >2.5mmol/l.', 'ok']] },
            mid: { t: ['- Increase glucose delivery rate by 2mg/kg/minute by increasing volume and/ or concentration of glucose infusion*.', '- Continue to feed if no contraindication.', '- Recheck blood glucose after 30 minutes.', '- IV 10% dextrose bolus not indicated.'], o: [['Blood glucose <1.0mmol/l or abnormal clinical signs.', 'lo'], ['Is the blood glucose 1.0-2.5mmol/l and no abnormal clinical signs?', 'mid'], ['Blood glucose >2.5mmol/l.', 'ok']] },
            ok: { t: ['- Slow wean of IV infusion.', '- Continue enteral feeds.', '- Continue to monitor blood glucose until infant is on full enteral feeds and blood glucose values are >2.5mmol/l or 3.0mmol/l in cases of hyperinsulinism over several fast feed cycles for at least 24 hours.'] },
        },
    },
    // 5.4 Hyperglycaemia
    'hyperglycaemia-guideline': {
        n: {
            a: { t: ['Blood Glucose ≥12mmol/L'], o: [['', 'a2']] },
            a2: { t: ['Identify Hyperglycaemia', 'Check for clinical signs(dehydration, poor feeding)', 'Glycosuria (dipstix ≥2+)'], o: [['', 'b']] },
            b: { t: ['Review medications and fluids', 'Calculate GIR.', 'Target GIR 4-7 mg/kg/min)'], o: [['', 'c']] },
            c: { t: ['If GTR high ⟹ reduce by 1-2mg/kg/min, depending on glucose level', 'If fluid needs remain high ⟹ Switch to 5% Dextrose'], o: [['', 'd']] },
            d: { t: ['Recheck Blood Sugar level every 2 hrs', 'Continue until 2 consecutive readings are between **3–6 mmol/L**'], o: [['', 'd2']] },
            d2: { t: ['If hyperglycaemia and glycosuria persist despite GIR reduction,Consider IV insulin'], o: [['', 'e']] },
            e: { t: ['Cive IV insuth infusion at 0.05-0.1 units/kg/hr', 'Check blood glucose 1 hr from the start, and hrly'], o: [['', 'q']] },
            q: { t: ['**Blood Glucose level stable?**'], o: [['YES', 'yes'], ['NO', 'no']] },
            yes: { t: ['Discontinue insulin infusion', 'Check blood gGlucose 4hrly'] },
            no: { t: ['Consider insulin dependence', 'Refer to Endocrinology for further Management'], o: [['', 'dep']] },
            dep: { t: ['**Baby considered to have insulin dependence if:**', '-BG levels persistently exceeds 10-15mmoll/L despite GIR reduced to 4-7mg/kg/hr', '- Secondary causes addressed (Sepsis, Stress, Medications)', '-Glycosuria remains > +2 or +3', '-Clinical signs of:', '-- Osmotic diuresis', '-- Electrolytes imbalance', '-- Failure to thrive'] },
        },
    },
    // 5.5 Jaundice
    'fig-306-1': {
        n: {
            a: { t: ['**Any Neonate with Jaundice?**'], o: [['', 'as']] },
            as: { t: ['Assess Onset Time, Severity, Risk Factors'], o: [['<24 hrs onset OR Sick Baby', 'u'], ['≥24 hrs onset, Feeding Well', 'm']] },
            u: { t: ['→ URGENT REFERRAL (Secondary/Tertiary Care)'], o: [['', 'h']] },
            m: { t: ['→ MONITOR + SUPPORT (Primary Care)'], o: [['', 'h']] },
            h: { t: ['At Hospital: Check TSB, Risk Stratify'], o: [['Bilirubin < Phototherapy Threshold', 'obs'], ['Bilirubin ≥ Phototherapy Threshold', 'pt'], ['Bilirubin ≥ Exchange Threshold', 'ex']] },
            obs: { t: ['Observe + Support'] },
            ex: { t: ['NICU Referral for Exchange'] },
            pt: { t: ['Start Phototherapy'], o: [['', 'rc']] },
            rc: { t: ['Recheck TSB every 6–12 hrs'], o: [['Responds to Phototherapy', 'r'], ['No Response to Phototherapy', 'nr']] },
            r: { t: ['Continue until safe'] },
            nr: { t: ['Refer to NICU (Exchange ± IVIG)'] },
        },
    },
    // 5.8 Hydrops
    'fig-319-1': {
        n: {
            a: { t: ['# HYDROPS FETALIS'], o: [['Immune Hydrops Fetalis', 'i'], ['Non-immune Hydrops Fetalis', 'ni']] },
            i: { t: ['**Causes**', 'Rh incompatibility', '**Pathophysiology**', 'Maternal-fetal blood group incompatibility', '**Diagnosis**', 'Ultrasound, Fetal blood tests'] },
            ni: { t: ['**Causes**', 'Cardiac, Chromosomal, Infections', '**Diagnosis**', 'Ultrasound, Fetal blood testing', '**Management**', 'Treat underlying conditions'] },
        },
    },
    // 5.9 Cholestatic jaundice workup
    'fig-324-1': {
        n: {
            a: { t: ['**Neonate with jaundice > 14 days**'], o: [['', 'b']] },
            b: { t: ['**Confirm conjugated hyperbilirubinemia**', 'Direct bilirubin > 1 mg/dL (if TSB < 5) OR > 20% of TSB (if TSB > 5)'], o: [['', 'c']] },
            c: { t: ['**Initial Clinical Clues** History & Exam', '- Dark urine? Acholic stools?', '- Dysmorphic features (e.g. Alagille syndrome)', '- Hepatosplenomegaly', '- Growth fallure, bleeding, infection'], o: [['', 'd']] },
            d: { t: ['# Laboratory Evaluation', '**Liver Function & Synthetic Tests**', '- AST, ALT, ALP, GGT', '- Albumin, PT/INR', '- CBC (anemia, Infection)', '**Metabolic & Endocrine Screen**', '- Galactosemia screen, tyrosinemia, aminolognic acids', '- TSH, cortisol, ACTH', '**Infection Workup**', '- TORCH (esp, CMV, HSV)', '- Blood/urine cultures'], o: [['', 'e']] },
            e: { t: ['# Specialized Tests', '**Liver Biopsy**', '- Differentiates biliary atresia vs neonatal hepatifis/ metabolic disease', '**Intreoperative Cholangiogram**', '- Gold standard for biliary atresia diagnosis'] },
        },
    },
    // 5.9 Cholestatic jaundice management
    'fig-325-1': {
        n: {
            a: { t: ['**Cholestatic Jaundice**'], o: [['', 'lft']] },
            lft: { t: ['**Liver Function Tests**'], o: [['', 'dx']] },
            dx: { t: ['**Diagnose**'], o: [['Biliary Obstruction', 'b'], ['Hepatocellular Disease', 'h']] },
            b: { t: ['# Biliary Obstruction'], o: [['', 'bi']] },
            bi: { t: ['**Investigate Cause**'], o: [['', 'bm']] },
            bm: { t: ['**Manage**'] },
            h: { t: ['# Hepatocellular Disease'], o: [['', 'hi']] },
            hi: { t: ['**Investigate Cause**'], o: [['', 'hm']] },
            hm: { t: ['**Manage**'] },
        },
    },
    // 6.1 Anaemia of prematurity
    'fig-333-1': {
        n: {
            a: { t: ['# Management of Established Anaemia of Prematurity'], o: [['Haemoglobin ≤ 10 g/dl — Ventilated Infant', 'v'], ['Haemoglobin 7.51–9 g/dl — Non-Ventilated Infant', 'nv'], ['Haemoglobin ≤ 7.5 g/dl — Non-Ventilated Infant', 'nvt'], ['Special Consideration — Haemoglobin 7.0–7.49 g/dl (Asymptomatic)', 'sp']] },
            v: { t: ['- Transfuse 15 ml/kg Packed Red Blood Cells (RBCs) per transfusion', '- Check Complete Blood Count (CBC) 48 hours post-transfusion then weekly', '- Check Serum Ferritin one week after transfusion'], o: [['Ferritin < 200 ng/ml', 'f1'], ['Ferritin 200–800 ng/ml', 'f2'], ['Ferritin > 800 ng/ml', 'f3']] },
            nvt: { t: ['- Transfuse 15 ml/kg Packed Red Blood Cells (RBCs) per transfusion', '- Check Complete Blood Count (CBC) 48 hours post-transfusion then weekly', '- Check Serum Ferritin one week after transfusion'], o: [['Ferritin < 200 ng/ml', 'f1'], ['Ferritin 200–800 ng/ml', 'f2'], ['Ferritin > 800 ng/ml', 'f3']] },
            f1: { t: ['Start therapeutic iron dose'] },
            f2: { t: ['Start prophylactic iron dose'] },
            f3: { t: ['Withhold iron therapy — check levels weekly'] },
            nv: { t: ['- Start or increase oral elemental iron: 3 mg/kg/dose, 12-hourly', '- Check CBC and reticulocyte count after 3 days to confirm upward trend', '- Continue weekly CBC monitoring for infants responding to therapy', '- Maintain therapeutic dose for 2 months, then switch to prophylactic dose: 1–2 mg/kg/dose once daily'] },
            sp: { t: ['- Transfusion may be withheld if: asymptomatic, good weight gain, reticulocyte count > 5%', '- Prescribe therapeutic elemental iron: 3 mg/kg/dose oral 12-hourly', '- Check CBC after 3–4 days to confirm upward trend', '- **Note:** Serum Ferritin may be falsely elevated in acutely unwell infants — it is an acute phase reactant'] },
        },
    },
    // 6.7 Thrombocytopenia
    'thrombocytopenia-evaluation': {
        n: {
            a: { t: ['Thrombocytopenia (Platelet count < 150,000 /Microliter)'], o: [['Early onset < 72 hours', 'e'], ['Late onset ≥ 72 hours', 'l']] },
            e: { t: ['# Early onset < 72 hours'], o: [['Severe < 50,000/microliter', 'sev'], ['Mild - Moderate', 'mm']] },
            sev: { t: ['Look for Sepsis &**DIC**', 'Culture + Clotting screen', 'Start antibiotics if sepsis is a possibility', '12 hourly **CBC** until Platelets>50,000', 'Cranial **USS**', 'Consider Transfusion.', '*See Platelet Transfusion Thresholds'] },
            mm: { t: ['Mild - Moderate'], o: [['Ill Appearing', 'sev'], ['Well', 'well']] },
            well: { t: ['Daily CBC until Platelets **rising X 2 days or** > 100 000/microliter', 'Consider: **FMAIT,** Placental insufficiency, **IUGR**, Polycythaemia and Perinatal Depression.', '~ *NB Well Babies with Platelet count> 100,000 but <150,000 /microL requires follow up CBC within 72 hours to ensure the platelets are rising towards normal values.'], o: [['', 'oth']] },
            l: { t: ['Look for NEC, SEPSIS'], o: [['YE', 'ye'], ['NO', 'oth']] },
            ye: { t: ['Treat as appropriate · Check platelets'] },
            oth: { t: ['Look for other aetiology', 'Check Platelets regularly'], o: [['Platelets normal by Day 10', 'n10'], ['Thrombocytopenic Day 10', 't10']] },
            n10: { t: ['No further work up'] },
            t10: { t: ['FMAIT. · Maternal Auto Immune Disease. · Congenital Infections. · Drug Induced.'] },
        },
    },
    // 7.4 Weaning analgesics and sedatives
    'fig-446-1': {
        n: {
            a: { t: ['Opioid and Benzodiazepine Duration of use', '**Duration of opioid and/or benzodiazepine exposure to be addressed daily on rounds**'], o: [['1 to 3 days', 'd1'], ['4 to 7 days*', 'd4'], ['8 to 14 days', 'd8'], ['15 to 21 days', 'd15'], ['Greater than 21 days', 'd21']] },
            d1: { t: ['No taper necessary. For high dose may wean 20% to 50% of original dose every 6 to 12 hours'], o: [['', 'done']] },
            d4: { t: ['15% to 20% of original dose daily', '~ *midazolam duration of exposure 4 to 7 days: Doses less than or equal to 60 mcg/kg/hr may be weaned by 10 mcg/kg/hr daily as tolerated'], o: [['', 'sc']] },
            d8: { t: ['10% to 15% of original dose daily'], o: [['', 'sc']] },
            d15: { t: ['5% to 10% of original dose daily (OR 10% to 15% of original dose every 48 hours)'], o: [['', 'sc']] },
            d21: { t: ['3% to 5% of original dose daily (OR 5% to 10% of original dose every 48 hours'], o: [['', 'sc']] },
            sc: { t: ['N-PASS and WAT-1 scores per guidelines', '~ "Original Dose" = maximal dose prior to weaning (pre-weaning maximal dose). Refer to "Note 2" for when dose converted IV to Enteral.'], o: [['N-PASS pain score greater than 3 AND WAT-1 greater than or equal to 3', 'hold'], ['N-PASS pain score less than or equal to 3 AND WAT-1 less than 3', 'go']] },
            hold: { t: ['- Hold off on wean for 24 to 48 hours (may give prn dose).', '- Remain at same dose or increase to previous dose until signs and symptoms well controlled and scores acceptable. Then continue recommended daily wean % as above.', '- For infants with discordant scores use clinical judgment.'], o: [['', 'sc']] },
            go: { t: ['Continue recommended daily wean % as above'], o: [['N-PASS and WAT-1 scores per guidelines', 'sc'], ['Weaning complete', 'done']] },
            done: { t: ['**Weaning complete**'] },
        },
    },
    // 8.1 TSH screening
    'tsh-screening': {
        n: {
            a: { t: ['# TSH Capillry Blood (48-72 hrs)'], o: [['<20 mIU/L Normal', 'n'], ['20-60 Borderline', 'b'], ['>60mIU/L', 'c']] },
            n: { t: ['**<20 mIU/L Normal**'] },
            b: { t: ['**Do FT₄ on same sample**'], o: [['FT₄ >80 mmol/L (Normal)', 'n2'], ['FT₄ <80 mmol/L', 'c']] },
            n2: { t: ['**FT₄ >80 mmol/L (Normal)**'] },
            c: { t: ['**Call for Confirmatory Test FT₄, TSH**'], o: [['Normal', 'cn'], ['Abnoraml', 'ca']] },
            cn: { t: ['**Normal**'] },
            ca: { t: ['**Abnoraml Treat, Thyroid scan or U/S**'] },
        },
    },
    // 8.2 Ambiguous genitalia
    'fig-461-1': {
        n: {
            a: { t: ['# AMBIGUOUS GENITALIA', 'INITIAL ASSESSMENT'], o: [['', 'b']] },
            b: { t: ['LAB TESTS'], o: [['', 'c']] },
            c: { t: ['IMAGING'], o: [['', 'd']] },
            d: { t: ['# ITS MANAGEMENT', 'MULTIDISCIPLINARY TEAM'], o: [['', 'e']] },
            e: { t: ['DISCUSS TREATMENT OPTIONS'], o: [['', 'f']] },
            f: { t: ['FAMILY COUNSELLING'], o: [['', 'g']] },
            g: { t: ['SURGICAL INTERVENTTION'] },
        },
    },
    // 9.13 Syphilis
    'fig-535-1': {
        n: {
            a: { t: ['① **Neonate Born to Mother with Reactive Non-Treponemal Test (RPR/VDRL)**'], o: [['', 'b']] },
            b: { t: ['# ② Immediate Evaluation & Risk Assessment', '**Newborn Titer:**', '- Perform quantitative non-treponemal test on infant serum', '**Physical Examination:**', '- Assess for signs of congenital syphilis', '- Rash, hepatosplenomegaly, snuffles', '**Maternal History:**', '- Was treatment adequate? (Penicillin G, appropriate stage, ≥30 days before delivery)', '- No evidence of relapse or reinfection?', '**Classify into ONE of Four Clinical Scenarios**'], o: [
                ['Infant exam ABNORMAL →OR→ Infant titer ≥ 4x mother’s titer →OR→ Positive direct detection (Polymerase Chain Reaction [PCR] / Dark-Ground Microscopy [DGM])', 's1'],
                ['Infant exam NORMAL + Infant titer < 4x mother’s + Maternal treatment INADEQUATE OR Follow-up UNCERTAIN', 's2'],
                ['Infant exam NORMAL + Infant titer < 4x mother’s + Maternal treatment ADEQUATE + Follow-up CERTAIN', 's3'],
                ['Infant exam NORMAL + Infant titer < 4x mother’s + Mother treated BEFORE pregnancy + SEROFAST status (stable low titer: RPR ≤ 1:4)', 's4']] },
            s1: { t: ['**SCENARIO 1 — Proven / Highly Probable Congenital Syphilis (CS)**', '**EVALUATION:** Full Workup required: Cerebrospinal Fluid (CSF) analysis · Complete Blood Count (CBC) with Platelets · Long-bone X-rays', '**TREATMENT:** Aqueous Penicillin G IV OR Procaine Penicillin G IM — 10-day course'] },
            s2: { t: ['**SCENARIO 2 — Possible Congenital Syphilis (CS)**', '**EVALUATION:** Full Workup recommended — if deferred, MUST treat with full 10-day course', '**TREATMENT:** Aqueous Penicillin G IV OR Procaine Penicillin G IM — 10-day course'] },
            s3: { t: ['**SCENARIO 3 — Less Likely Congenital Syphilis (CS)**', '**EVALUATION:** No workup required', '**TREATMENT:** Benzathine Penicillin G — Single IM dose (optional; often given when follow-up is uncertain)'] },
            s4: { t: ['**SCENARIO 4 — Congenital Syphilis (CS) Unlikely**', '**EVALUATION:** No workup required', '**TREATMENT:** No treatment required — Close serologic follow-up is MANDATORY'] },
        },
    },
    // 9.14 Tuberculosis
    'fig-543-1': {
        n: {
            a: { t: ['① **Neonate Born to Mother with Active Tuberculosis (TB)**'], o: [['', 'b']] },
            b: { t: ['# ② Immediate Evaluation', '**Maternal Assessment:**', '- Assess mother\'s treatment status', '- Review Drug Susceptibility Testing (DST) results if known', '**Neonatal Workup:**', '- Chest X-Ray (CXR)', '- Gastric Aspirate (GA) for Xpert MTB/RIF and Culture', '- Tuberculin Skin Test (TST) / Interferon-Gamma Release Assay (IGRA) — baseline'], o: [['', 'c']] },
            c: { t: ['③ **Evidence of Active TB Disease in Neonate?**', '~ (Abnormal CXR/Ultrasound, positive Xpert/Culture, strong clinical suspicion)'], o: [['YES ✓', 'yes'], ['NO ✕', 'no']] },
            yes: { t: ['✓ Active TB Disease Confirmed', '**Admission & Isolation**', '- Admit neonate immediately', '- Isolate if mother remains infectious'], o: [['', 'y2']] },
            y2: { t: ['**Treatment — 4-Drug Regimen**', '- Isoniazid (H) + Rifampicin (R) + Pyrazinamide (Z) + Ethambutol (E)', '- Commence immediately upon diagnosis', '- Duration: 6–12 months depending on disease severity'], o: [['', 'y3']] },
            y3: { t: ['**Follow-Up Monitoring**', '- Repeat Chest X-Ray and laboratory investigations', '- Monitor for drug toxicity throughout treatment'] },
            no: { t: ['✕ No Active TB Disease / Latent TB Infection', '**Separation & Breastfeeding**', '- Separate neonate ONLY if mother is highly infectious, MDR-TB, or non-adherent', '- Encourage breastheeding in all other cases'], o: [['', 'n2']] },
            n2: { t: ['**Treatment — Isoniazid Preventive Therapy (IPT)**', '- Isoniazid (H): 10–15 mg/kg daily', '- Duration: 6 months'], o: [['', 'n3']] },
            n3: { t: ['**Follow-Up at 6 Months**', '- Repeat TST / IGRA at 6 months', '- If TST/IGRA positive → Re-evaluate for active TB disease'] },
        },
    },
    // 9.4 Sepsis treatment regimen
    'fig-488-1': {
        n: {
            a: { t: ['# Neonatal sepsis'], o: [['③ Primary Treatment Regimen — Minimum 10 Days', 'p'], ['④ Alternative Antibiotic Option — 7 Days', 'alt'], ['⑤ Special Case — Fast Breathing as the ONLY Clinical Sign', 'fb']] },
            p: { t: ['~ When referral is not possible — start both agents together:'], o: [['First week of life', 'p1'], ['After first week of life', 'p2']] },
            p1: { t: ['**Ampicillin — Intramuscular or Intravenous**', '- **First week of life**: 50 mg/kg every 12 hours', '**Gentamicin — Intramuscular or Intravenous**', '- **First week of life**: 5 mg/kg once daily', '- **Total duration**: minimum 10 days'] },
            p2: { t: ['**Ampicillin — Intramuscular or Intravenous**', '- **After first week of life**: 50 mg/kg every 8 hours', '**Gentamicin — Intramuscular or Intravenous**', '- **After first week of life**: 7.5 mg/kg once daily', '- **Total duration**: minimum 10 days'] },
            alt: { t: ['- **Oral Amoxicillin** — 7 days', '- **Gentamicin** (Intramuscular or Intravenous) — 7 days', '~ Use as alternative when primary regimen is not feasible'] },
            fb: { t: ['If **fast breathing is the sole presenting sign** (no other sepsis features), classify by age:'], o: [['Age < 7 Days: Respiratory rate ≥ 60 breaths per minute', 'fbt'], ['Age 7–59 Days: Respiratory rate ≥ 50 breaths per minute', 'fbt']] },
            fbt: { t: ['**Treatment: Oral Amoxicillin** — 50 mg/kg every 12 hours for a minimum of 7 days'] },
        },
    },
    // 9.4 Sepsis in hospital
    'fig-489-1': {
        n: {
            a: { t: ['# SECTION 1 ① Signs of Suspected Neonatal Sepsis', '~ **Suspect neonatal sepsis when ANY of the following are present:**', '- Poor feeding or inability to feed', '- Reduced or absent movement', '- High body temperature ≥ 38°C', '- Low body temperature < 35.5°C', '- Severe chest in-drawing', '- Convulsions', '- Fast breathing ≥ 60 breaths/min (age 0–6 days)', '- Drowsiness or unconsciousness', '- Grunting', '- Central cyanosis', '- Severe jaundice', '- Severe abdominal distension'], o: [['', 'b']] },
            b: { t: ['# SECTION 2 ② Do Investigations', '**Collect the following BEFORE or at the time of starting antibiotics:**', '- Complete Blood Count (CBC)', '- C-Reactive Protein (CRP) / Procalcitonin (PCT)', '- Blood Culture'], o: [['', 'c']] },
            c: { t: ['# SECTION 3 ③ Initial Empirical Antibiotic Treatment', '~ **Start immediately — do not wait for investigation results:**', 'Ampicillin + Gentamicin — empirical therapy for 3 days pending blood culture results'], o: [['', 'd'], ['SECTION 5 ⑤ Alternative Antibiotic Option', 'alt']] },
            alt: { t: ['# SECTION 5 ⑤ Alternative Antibiotic Option', 'Third-generation cephalosporins — 2 to 17 days total', '~ Evidence shows no significant difference in outcome compared to ampicillin + gentamicin regimen'], o: [['', 'd']] },
            d: { t: ['# SECTION 4 ④ Review at 72 Hours — Based on Culture Result'], o: [['A CULTURE NEGATIVE + STABLE', 'ra'], ['B CULTURE NEGATIVE + UNSTABLE', 'rb'], ['C CULTURE POSITIVE', 'rc']] },
            ra: { t: ['No bacterial growth **AND** CRP/PCT negative **AND** neutrophil count normal **AND** patient clinically stable', '**✓ STOP ANTIBIOTICS**'] },
            rb: { t: ['Continue for minimum 10 days:', '- **Ampicillin** (IM/IV): 50 mg/kg every 12 hours — first week of life', '- **Ampicillin** (IM/IV): 50 mg/kg every 8 hours — after first week', '- **Gentamicin** (IM/IV): 5 mg/kg once daily — first week of life', '- **Gentamicin** (IM/IV): 7.5 mg/kg once daily — after first week'] },
            rc: { t: ['Continue antibiotics as culture sensitivity indicates — minimum 10 days total'] },
        },
    },
    // 9.4 Staphylococcal sepsis, meningitis, pneumonia
    'fig-493-1': {
        n: {
            a: { t: ['# Suspected staphylococcal sepsis, meningitis and pneumonia: signs and management'], o: [['① Suspected Staphyloccal Sepsis', 's'], ['② Suspected Meningitis', 'm'], ['③ Suspected Pneumonia', 'p']] },
            s: { t: ['# ① Suspected Staphyloccal Sepsis', '**Clinical Signs:**', '- Skin infection', '- Pustules', '- Omphalitis (umbilical cord infection)', '- Abscesses', '**Management — Minimum 10 Days:**', '**Cloxacillin** — Intramuscular or Intravenous', '- First week of life: 50 mg/kg every 12 hours', '- After first week: 50 mg/kg every 8 hours', '**PLUS**', '**Gentamicin** — Intramuscular or Intravenous', '- First week of life: 5 mg/kg once daily', '- After first week: 7.5 mg/kg once daily'] },
            m: { t: ['# ② Suspected Meningitis', '**Clinical Signs:**', '- Drowsiness or unconsciousness', '- Lethargy', '- Convulsions', '- Bulging fontanelle', '- Irritability', '- High-pitched cry', '**Management — Minimum 3 Weeks:**', '~ Choose ONE of the following:', '**Ampicillin** (IM/IV) — 50 mg/kg every 12 hrs (first week) · every 8 hrs (after first week)', '**OR**', '**Cefotaxime** (IM/IV) — 50 mg/kg every 12 hrs (first week) · every 6 hrs (after first week)', '**OR**', '**Ceftriaxone** (IM/IV) — 100 mg/kg once daily (any age)', '**PLUS ALL OPTIONS:**', '**Gentamicin** (IM/IV) — 5 mg/kg once daily (first week) · 7.5 mg/kg once daily (after first week)'] },
            p: { t: ['# ③ Suspected Pneumonia', '**Clinical Signs:**', '- Fast breathing ≥ 60 breaths/min (age 0–6 days)', '- Fast breathing ≥ 50 breaths/min (age 7–59 days)', '- Chest in-drawing', '- Grunting', '- Central cyanosis', '- Hypoxaemia', '~ ⚠ Radiological signs lag behind clinical presentation and are often unhelpful in young infants', '**Additional Signs — Staphylococal Cause:**', '~ Pneumonia signs PLUS any of:', '- Skin infection', '- Pustules', '- Omphalitis (umbilical cord infection)', '- Abscesses'], o: [['③ Suspected Pneumonia', 'p1'], ['④ Suspected Staphylooccal Pneumonia', 'p2']] },
            p1: { t: ['**Management — Minimum 7 Days:**', '**Ampicillin** — Intramuscular or Intravenous', '- First week of life: 50 mg/kg every 12 hours', '- After first week: 50 mg/kg every 8 hours', '**PLUS**', '**Gentamicin** — Intramuscular or Intravenous', '- First week of life: 5 mg/kg once daily', '- After first week: 7.5 mg/kg once daily'] },
            p2: { t: ['**Management — Minimum 7 Days:**', '**Cloxacillin** — Intramuscular or Intravenous', '- First week of life: 50 mg/kg every 12 hours', '- After first week: 50 mg/kg every 8 hours', '**PLUS**', '**Gentamicin** — Intramuscular or Intravenous', '- First week of life: 5 mg/kg once daily', '- After first week: 7.5 mg/kg once daily'] },
        },
    },
    // 9.5 Meningitis targeted management
    'fig-497-1': {
        n: {
            a: { t: ['⚠ **DO NOT DELAY ANTIBIOTIC TREATMENT** — Start antibiotics **IMMEDIATELY** after lumbar puncture. If lumbar puncture must be delayed, start antibiotics first.'], o: [['① Antibiotic Choice — Based on Culture Result', 'ab'], ['② Treatment Failure or Antibiotic Intolerance', 'tf'], ['③ Fever Management', 'fe'], ['④ Convulsions', 'cv'], ['⑤ Raised Intracranial Pressure / Cerebral Oedema', 'icp']] },
            ab: { t: ['~ Adjust empirical treatment once organism is identified:'], o: [['Group B Haemolytic Streptococcus', 'o1'], ['Listeria monocytogenes', 'o2'], ['Gram-Negative Bacteria', 'o3'], ['Pseudomonas aeruginosa', 'o4'], ['Methicillin-Resistant Staphylococci', 'o5'], ['Methicillin-Sensitive Staphylococci', 'o6'], ['Anaerobic Bacteria', 'o7']] },
            o1: { t: ['Cefotaxime 50 mg/kg twice daily — 14 days'] },
            o2: { t: ['Ampicillin 50 mg/kg twice daily — 21 days + Gentamicin 5 mg/kg once daily for first 7 days only'] },
            o3: { t: ['Cefotaxime — 21 days'] },
            o4: { t: ['Ceftazidime (Intravenous) — 14 to 21 days'] },
            o5: { t: ['Vancomycin (Intravenous) — 14 days'] },
            o6: { t: ['Cloxacillin (Intravenous) — 14 days'] },
            o7: { t: ['Metronidazole — 5 to 7 days'] },
            tf: { t: ['~ Consider if: no response to empirical antibiotics after 5–7 days with negative Cerebrospinal Fluid (CSF) culture — OR patient intolerant of ampicillin and cephalosporins'], o: [['Anaerobic infection', 'o7'], ['Methicillin-Resistant Staphylococci', 't2'], ['Methicillin-Sensitive Staphylococci', 't3'], ['Pseudomonas aeruginosa', 't4']] },
            t2: { t: ['Vancomycin (IV) — 14 days'] },
            t3: { t: ['Cloxacillin (IV) — 14 days'] },
            t4: { t: ['Ceftazidime (IV) — 14 to 21 days'] },
            fe: { t: ['**Paracetamol** — oral — 10 mg/kg per dose — every 6 hours when needed — stop when fever subsides'] },
            cv: { t: ['Manage according to the Neonatal Seizures protocol — refer to the relevant guideline section'] },
            icp: { t: ['**Avoid fluid overload** — monitor daily weight', '**Reduce** fluid to **two-thirds** (⅔) of calculated maintenance dose — intravenous and oral', '**Do not exceed** maintenance fluid requirements for the patient\'s age'] },
        },
    },
};

/** The step-by-step flow of a chart, when the book's chart has one here. */
export const decisionFlow = (id) => DECISION_FLOWS[id] || null;

/** A step of a flow: its id, lines and choices ({ label, to }). */
export function walkStep(flow, id) {
    const n = flow?.n || {};
    const at = id || flow?.start || Object.keys(n)[0];
    const node = n[at];
    if (!node) return null;
    return { id: at, lines: node.t || [], out: (node.o || []).map(([label, to]) => ({ label, to })) };
}
