// Session guides for recorded webinars: a map of the session (topics and
// subtopics, each with the time it starts), a timestamped summary, and
// whether the session has a transcript the "Ask about this session" chat can
// answer from (functions/webinarTranscripts/).
//
// Guides are written from the session's Zoom transcript and say only what the
// speaker said. Times are minutes into the session. A guide stays a draft,
// shown only to people who manage webinars, until it is marked `reviewed`
// after the speaker or the programme has checked it.
//
// Loaded only with the guide (a lazy chunk), so it adds nothing to first load.

/** Seconds from "m:ss" or "h:mm:ss". */
export function toSeconds(label) {
    const parts = String(label || '').trim().split(':').map((n) => parseInt(n, 10));
    if (!parts.length || parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
    return parts.reduce((total, n) => total * 60 + n, 0);
}

/** "12:05" or "1:02:05". */
export function timeLabel(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

const youTubeId = (url) => {
    const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([\w-]{6,})/.exec(String(url || ''));
    return m ? m[1] : '';
};

/**
 * A link that opens the recording at a time, when the player supports it
 * (YouTube). Other players (Drive, Zoom) get '' and the time is shown as text.
 */
export function recordingAtTime(url, sec) {
    const id = youTubeId(url);
    if (!id) return '';
    return `https://www.youtube.com/watch?v=${id}&t=${Math.max(0, Math.floor(Number(sec) || 0))}s`;
}

/** Text split into plain parts and time references like (12:05) or [1:02:05]. */
export function splitTimes(text) {
    const out = [];
    const re = /[([](\d{1,2}:\d{2}(?::\d{2})?)[)\]]/g;
    let last = 0;
    let m;
    const s = String(text || '');
    while ((m = re.exec(s))) {
        if (m.index > last) out.push({ text: s.slice(last, m.index) });
        out.push({ time: toSeconds(m[1]), text: m[1] });
        last = re.lastIndex;
    }
    if (last < s.length) out.push({ text: s.slice(last) });
    return out;
}

// -----------------------------------------------------------------------------
// The guides
// -----------------------------------------------------------------------------

const node = (time, title, children = []) => ({ t: toSeconds(time), title, children });
const part = (time, heading, points) => ({ t: toSeconds(time), heading, points });

export const GUIDES = {
    // 9 Oct 2026: The floppy infant (neonatal hypotonia), Dr Maha Elseed.
    // Transcript: clear English, good for a guide and the chat.
    's2026-10-09': {
        reviewed: false,
        chat: true,
        source: 'Zoom transcript (clear)',
        reviewNotes: [
            'At 13:40 the transcript says anti-gravity movements point to peripheral hypotonia; at 72:19 the speaker says central hypotonia keeps plenty of anti-gravity movement. The guide follows 72:19. Please check with the speaker.',
            'The recording is in two files (Part 1 and Part 2). Times are from the start of the whole session.',
        ],
        map: [
            node('9:00', 'Why neonatal neuromuscular diseases matter now', [
                node('10:17', 'Disease-modifying therapies need early recognition'),
                node('11:23', 'Genetic counselling, newborn screening and treatment before symptoms'),
                node('12:31', 'Plan: five real cases, challenges, approach, investigations'),
            ]),
            node('12:31', 'Baby A: congenital titinopathy', [
                node('13:40', 'Breech, respiratory distress, bulbar weakness, floppy, weak cry'),
                node('14:44', 'Areflexia, contractures, high-arched palate, bell-shaped chest, scapular winging'),
                node('14:44', 'Normal CK, negative Prader-Willi and SMA tests, muscle biopsy'),
                node('16:51', 'Two titin (TTN) variants, autosomal recessive; genetic counselling'),
                node('18:53', 'Titin: skeletal and cardiac muscle, dominant and recessive forms'),
                node('21:24', 'Muscle MRI patterns and the role of muscle biopsy'),
                node('25:30', 'Salih myopathy, described by Prof Mustafa Abdallah Salih'),
            ]),
            node('26:36', 'Baby B: congenital myotonic dystrophy', [
                node('27:41', 'Antenatal clues: polyhydramnios, large ventricles, talipes'),
                node('27:41', 'Examine the mother: shake hands, make a fist and release'),
                node('28:47', 'Birth, ventilation, apnoeas and BiPAP'),
                node('30:06', 'Secretions, reflux, and avoiding QT-prolonging drugs'),
                node('33:18', 'The family: sudden cardiac death, anaesthesia, diabetes'),
                node('35:25', 'CTG repeats and why mother-to-child cases present early'),
            ]),
            node('37:36', 'Baby C: congenital myasthenic syndrome (DOK7)', [
                node('37:36', 'Stridor, bilateral vocal cord palsy, tracheostomy'),
                node('38:44', 'Later: poor head control, waddling gait, Gowers sign'),
                node('39:55', 'When to think of it, and why pyridostigmine can make DOK7 worse'),
                node('41:00', 'Oral salbutamol (off-licence); ephedrine in adults'),
            ]),
            node('44:21', 'Baby D: collagen VI-related muscle disease', [
                node('44:21', 'Proximal contractures with distal joint laxity'),
                node('45:27', 'Bethlem myopathy and Ullrich congenital muscular dystrophy'),
                node('46:35', 'High CK and the muscle MRI "sandwich sign"'),
            ]),
            node('47:40', 'Baby E: spinal muscular atrophy (SMA)', [
                node('47:40', 'Tongue fasciculations: SMA until proved otherwise'),
                node('48:41', 'An emergency: "time is neurons"; first steps'),
                node('49:45', 'Three treatments: Zolgensma, nusinersen, risdiplam'),
            ]),
            node('50:46', 'Gene therapy', [
                node('51:56', 'Types: AAV gene replacement, antisense oligonucleotides, small molecules, CRISPR'),
                node('54:02', 'Side effects: raised liver enzymes, low platelets, steroids'),
                node('55:10', 'Cost and unequal access'),
            ]),
            node('57:30', 'Rare neonatal presentations', [
                node('57:30', 'Duchenne: raised ALT and AST that come from muscle'),
                node('59:38', 'Pompe disease'),
                node('61:48', 'Rare glycogen storage disease'),
            ]),
            node('63:01', 'Challenges in diagnosis', [
                node('64:02', 'CK can mislead; HIE can be secondary ("double trouble")'),
                node('65:05', 'Gene panels can miss SMA, Pompe and congenital FSHD'),
            ]),
            node('66:08', 'Clinical assessment', [
                node('66:08', 'History: antenatal, delivery, drugs, electrolytes'),
                node('67:10', 'Fetal movements: believe the experienced mother'),
                node('70:17', 'How to examine: observe first, suck, gag, breathing, chest'),
                node('72:19', 'Central versus peripheral hypotonia'),
                node('74:21', 'Signs that point to a cause'),
                node('75:36', 'Investigations'),
            ]),
            node('80:21', 'Summary: tests for every floppy baby'),
            node('81:24', 'A family story: treatment at 18 days'),
            node('84:39', 'Discussion: diagnosis, palliation and standards of care in Sudan'),
        ],
        summary: [
            part('9:00', 'Why this matters', [
                'New disease-modifying treatments mean neuromuscular diseases must be recognised early (10:17).',
                'Early diagnosis also allows genetic counselling for the family and, in some diseases, treatment before symptoms (11:23).',
            ]),
            part('12:31', 'Baby A: congenital titinopathy', [
                'A floppy baby with bulbar weakness, weak cry, areflexia, contractures, a high-arched palate and scapular winging (13:40).',
                'A normal CK makes a muscular dystrophy unlikely; Prader-Willi and SMA tests were negative, so a muscle biopsy was done (14:44).',
                'Genetics showed two titin variants (autosomal recessive); the parents were referred for genetic counselling and cardiac surveillance (16:51).',
                'Titin affects skeletal and heart muscle, so look for both (18:53). Muscle MRI patterns and biopsy still help when genetics is unclear (21:24).',
            ]),
            part('26:36', 'Baby B: congenital myotonic dystrophy', [
                'Clues before birth: polyhydramnios, large ventricles and talipes; the mother had gestational diabetes and learning difficulties (27:41).',
                'Whenever you see a floppy baby, shake hands with the mother or ask her to make a fist and let go: slow release (myotonia) suggests the diagnosis (27:41).',
                'Glycopyrronium thickened the secretions; Botox to the salivary glands was used. Avoid domperidone and other QT-prolonging drugs until the heart is checked (30:06).',
                'Ask about sudden death in the family: adults can have heart rhythm problems, anaesthetic risks, diabetes and thyroid disease (33:18).',
                'The speaker gave normal CTG repeats as about 5 to 34-38 and disease from about 50; inheritance from the mother presents earlier than from the father (35:25).',
            ]),
            part('37:36', 'Baby C: congenital myasthenic syndrome (DOK7)', [
                'Stridor with bilateral vocal cord palsy needed a tracheostomy; later the child had poor head control, a waddling gait and a positive Gowers sign (37:36).',
                'Think of it when stridor does not improve and the baby develops abnormal posture or gait (39:55).',
                'In DOK7, pyridostigmine can make weakness worse; the speaker\'s team uses oral salbutamol off-licence, starting with small doses (39:55).',
            ]),
            part('44:21', 'Baby D: collagen VI-related muscle disease', [
                'Contracted proximal joints with very lax distal joints put collagen VI disease at the top of the list; exclude SMA first (44:21).',
                'CK is high (5,000 in this child, with a lab normal of about 250), and muscle MRI can show a "sandwich sign" (46:35).',
            ]),
            part('47:40', 'Baby E: spinal muscular atrophy', [
                'Tongue fasciculations, a bell-shaped chest, areflexia and no movement against gravity: SMA until proved otherwise (47:40).',
                'Treat it as an emergency: sleep study, swallowing assessment and, after genetic confirmation, AAV9 antibodies before gene therapy (48:41).',
                'Treatments: Zolgensma (gene therapy), nusinersen (intrathecal) and risdiplam (oral), which is also used as a bridge before gene therapy (49:45).',
            ]),
            part('50:46', 'Gene therapy, cost and access', [
                'Side effects include raised liver enzymes and low platelets; the speaker\'s team starts prednisolone the day before Zolgensma (54:02).',
                'These drugs are very expensive and access between richer and poorer countries is unequal (55:10).',
            ]),
            part('57:30', 'Rare presentations and challenges', [
                'Persistently raised ALT and AST in a newborn can come from muscle: check CK for Duchenne (57:30).',
                'Pompe disease: macroglossia, hepatomegaly, ECG changes and a thick heart muscle on echo (59:38).',
                'A floppy baby can also have hypoxic injury, and HIE can be the result of the weakness rather than its cause (64:02). Gene panels can miss SMA, Pompe and congenital FSHD (65:05).',
            ]),
            part('66:08', 'Assessment and investigations', [
                'History: pregnancy, delivery, electrolytes, and drugs such as magnesium sulfate or aminoglycosides (66:08). Believe an experienced mother who reports reduced fetal movements (68:12).',
                'Examine a quiet, awake baby; watch first. Check suck, gag, cry, breathing pattern, chest shape, secretions, tongue fasciculations, palate and red reflex (70:17).',
                'Central hypotonia usually keeps plenty of movement against gravity; peripheral (neuromuscular) hypotonia does not (72:19).',
                'Investigations: CK, thyroid function, blood gas, chest X-ray, echo, Pompe test, genetic tests, brain and muscle MRI, nerve studies and muscle biopsy (75:36).',
            ]),
            part('80:21', 'Take-home message', [
                'For any floppy baby: CK, test for SMA, Pompe, Prader-Willi and myotonic dystrophy, a chromosomal microarray, and exome or genome sequencing where available (80:21).',
                'Basic standards of care (breathing support, chest physiotherapy, feeding, growth, posture, family support) make a big difference even without new drugs (105:02).',
            ]),
        ],
    },

    // 23 Oct 2026: High index of suspicion in the nursery, session 1, Dr Mutaz Arabi.
    // No Zoom transcript; transcribed with free Whisper (large-v2, translated to
    // English) from the Drive recording. The speaker mixes Arabic and English, so
    // the transcript has many errors: the guide keeps to what is clear, and the
    // chat is off until the guide has been checked.
    's2026-10-23': {
        reviewed: false,
        chat: false,
        source: 'Whisper transcript, translated to English (many errors where the speaker uses Arabic)',
        reviewNotes: [
            'Made from a machine transcript of a lecture in mixed Arabic and English. Medical terms were often misheard (for example "high index of submission"); they are written here in their usual form. Every point needs the speaker\'s check.',
            'Numbers were the least reliable part of the transcript. The pulse oximetry cut-offs (108:16) match what the speaker gave in session 2 (30 Oct). The transcript says "right hand and left hand"; the guide says hand and foot, as in session 2. Please check both against the national guideline.',
            'The GBS part (23:09 to 30:00) walks through the CDC approach, but the thresholds in the transcript are muddled, so the guide gives only the points that were clear.',
            'The chat ("Ask") is off for this session because its answers would come from this transcript. It can be turned on once the guide is checked.',
        ],
        map: [
            node('5:58', 'Why a high index of suspicion in the nursery', [
                node('6:11', 'Serious problems missed at birth come back days later as shock or gasping'),
                node('7:14', 'Advice to keep babies 72 hours, and why early discharge is the reality'),
                node('8:46', 'Risk factors from the history, then a systematic examination'),
            ]),
            node('10:43', 'Antenatal history', [
                node('10:59', 'IVF, gestational age and multiple pregnancy'),
                node('11:38', 'Maternal illness and medicines'),
                node('12:25', 'Urinary infection, group B streptococcus and risk factors for sepsis'),
                node('14:02', 'Antenatal ultrasound and what it can miss'),
                node('15:40', 'Planning high-risk deliveries with the obstetric team'),
            ]),
            node('17:40', 'Labour and delivery history', [
                node('18:01', 'Instrumental delivery and subgaleal haemorrhage'),
                node('18:27', 'Known malformations that need a team at delivery'),
                node('20:04', 'Abdominal wall defects'),
            ]),
            node('20:30', 'Previous pregnancies and family history', [
                node('20:34', 'Recurrent miscarriage and stillbirth'),
                node('21:44', 'Family history: early neonatal death, metabolic disease, heart disease, jaundice'),
            ]),
            node('23:09', 'Early-onset sepsis and group B streptococcus', [
                node('24:17', 'Unknown GBS status and other risk factors'),
                node('25:02', 'Was prophylaxis given at least 4 hours before delivery?'),
                node('26:14', 'The CDC approach: observe, evaluate or treat'),
            ]),
            node('30:08', 'A systematic head-to-toe examination', [
                node('30:38', 'Head circumference, skull, eyes and ears'),
                node('31:58', 'Screening for critical congenital heart disease (overview)'),
                node('36:15', 'Gestational age assessment'),
                node('39:12', 'Size for dates and blood sugar checks'),
                node('41:25', 'Discordant twins'),
                node('43:17', 'Acrocyanosis'),
            ]),
            node('45:10', 'Jaundice and blood group incompatibility', [
                node('45:20', 'Risk factors and early, frequent checks'),
                node('45:47', 'Rh and ABO incompatibility'),
                node('46:46', 'Maternal antibody screening, with a case'),
            ]),
            node('48:28', 'Head', [
                node('48:28', 'Measuring head circumference accurately'),
                node('51:37', 'Cephalhaematoma or subgaleal haemorrhage?'),
                node('52:24', 'Sutures and abnormal skull shapes (craniosynostosis)'),
                node('56:41', 'Subgaleal haemorrhage: why it must not be missed'),
            ]),
            node('61:57', 'Eyes', [
                node('62:44', 'Wide-set eyes and associated syndromes'),
                node('65:16', 'Swollen eyelids and discharge'),
                node('68:51', 'The red reflex, with a case'),
                node('71:52', 'Cloudy cornea'),
                node('73:30', 'White reflex: retinoblastoma and cataract'),
                node('74:12', 'Coloboma and CHARGE association'),
            ]),
            node('76:45', 'Ears', [
                node('77:07', 'Ear tags and small malformed ears (microtia)'),
                node('77:25', 'Hearing assessment and ENT referral'),
            ]),
            node('81:25', 'Nose and face', [
                node('81:33', 'Nasal septum deformity'),
                node('82:48', 'Asymmetric crying face or facial palsy?'),
            ]),
            node('90:19', 'Mouth', [
                node('90:45', 'Tongue tie: when it matters'),
                node('91:35', 'High-arched palate'),
            ]),
            node('92:51', 'Neck', [
                node('93:56', 'Congenital hypothyroidism: signs come too late'),
                node('95:28', 'Sternocleidomastoid tumour (torticollis)'),
                node('96:03', 'Other neck masses'),
            ]),
            node('100:30', 'Chest', [
                node('101:11', 'Absent or extra nipples'),
                node('104:10', 'Sternal cleft'),
            ]),
            node('105:49', 'Heart: screening for critical congenital heart disease', [
                node('106:41', 'The lesions it is meant to find'),
                node('108:16', 'Pulse oximetry screening steps'),
            ]),
            node('112:38', 'Discussion', [
                node('112:51', 'Newborn examination as an exam station'),
                node('114:31', 'Red and white reflex, and the fundus'),
                node('116:38', 'Discordant twins: one placenta or two?'),
                node('122:00', 'A checklist, and a missed imperforate anus'),
                node('128:08', 'Spine: dimples and hair tufts'),
                node('130:55', 'Can the red reflex be checked with a torch?'),
            ]),
        ],
        summary: [
            part('5:58', 'Why this matters', [
                'In Sudan many babies go home within 24 hours, often after only 6 to 12 hours, so a problem missed at birth can return days later as gasping or shock (6:11).',
                'International advice is not to discharge before 72 hours, which is hard to follow here (7:14).',
                'Every baby needs a full examination before discharge, and passing urine and stool should be confirmed (8:07).',
                'A high index of suspicion comes from risk factors in the antenatal, maternal and family history, plus a systematic examination (8:52).',
            ]),
            part('10:43', 'History', [
                'Ask whether the pregnancy was spontaneous or after IVF, and how sure the gestational age is (10:59).',
                'Maternal illness matters, for example hypertension and diabetes; check the baby\'s blood sugar when the mother is diabetic (11:38).',
                'Maternal medicines matter, for example antiepileptics and antidepressants, and the mother may need advice on breastfeeding (12:01).',
                'If the mother had antibiotics before delivery, the obstetric team suspected an infection risk: treat it as a risk factor for sepsis in the baby (13:52).',
                'Antenatal ultrasound can miss serious malformations, congenital heart disease above all (14:40).',
                'The speaker\'s unit meets the obstetric team weekly to plan the delivery of high-risk babies (15:40).',
                'Recurrent stillbirth, and a family history of early neonatal death, are red flags; a family history of a metabolic disease means admitting the baby to the NICU for investigation (20:48).',
            ]),
            part('23:09', 'Group B streptococcus', [
                'GBS screening is not done routinely in Sudan, so GBS status is often unknown (13:08, 24:17).',
                'Prophylaxis counts only if the mother\'s first antibiotic dose was given at least 4 hours before delivery (25:02).',
                'A baby with signs of sepsis, term or preterm, gets a full work-up and antibiotics (26:21).',
                'A well term baby whose mother needed prophylaxis but did not get it in time is observed in the nursery for 48 hours, without antibiotics or blood tests (25:50).',
            ]),
            part('30:08', 'The examination', [
                'The examination need not be slow, but it must be systematic, from head to toe (30:11).',
                'Babies under 2.5 kg or 4 kg and over need their blood sugar checked (39:57).',
                'With twins, compare their weights; a big difference means a blood count and blood sugar for both (41:25).',
                'Acrocyanosis is harmless; reassure the parents (43:17).',
                'Jaundice in the first 24 hours is high risk (45:30).',
                'Mothers who are blood group O are at risk of ABO incompatibility in the baby; the speaker\'s unit checks the baby\'s blood group and direct antiglobulin test (46:01).',
            ]),
            part('48:28', 'Head', [
                'Measure the head circumference carefully; wrong technique or a wrong gestational age gives wrong conclusions (48:33).',
                'A cephalhaematoma does not cross the sutures; a subgaleal haemorrhage does (51:43).',
                'A subgaleal haemorrhage can grow over hours; any suspected one needs a blood count and admission to the NICU (57:39, 59:26).',
                'An abnormal skull shape may be early closure of the sutures; if missed, it affects brain growth (52:38).',
            ]),
            part('61:57', 'Eyes, ears, face, mouth and neck', [
                'Wide-set eyes can go with syndromes: refer to the ophthalmologist (64:12).',
                'An absent red reflex needs action (69:01); a white reflex can mean retinoblastoma (73:30) or cataract (115:19).',
                'A coloboma should prompt a search for other anomalies, such as CHARGE association (74:12).',
                'A baby with a small malformed ear needs a hearing assessment and ENT referral (77:12).',
                'An asymmetric crying face: decide whether it is a facial palsy (82:48).',
                'Many tongue ties cause no problem; assess feeding, and treat only if feeding is affected (90:54).',
                'Signs of congenital hypothyroidism appear too late to rely on, which is why screening matters (93:56).',
                'A sternocleidomastoid tumour is treated with stretching exercises and followed up; most resolve by one year (97:07).',
            ]),
            part('100:30', 'Chest and heart', [
                'Count the nipples: absent or extra nipples can point to other anomalies (101:11).',
                'Critical heart lesions such as coarctation of the aorta and interrupted aortic arch are often missed before and after birth and can present in shock at 3 to 5 days; rule them out in any baby in shock, not only sepsis (32:16).',
                'Pulse oximetry at about 24 hours in the right hand and a foot: below 90% fails; 90 to 95%, or more than 3% difference, means repeating after an hour (108:16).',
            ]),
            part('112:38', 'Discussion', [
                'The chair recommended a newborn examination station in every postgraduate clinical exam (113:45).',
                'Doctors should learn to use an ophthalmoscope for the red reflex and the fundus (115:46).',
                'Use a checklist for the newborn examination, especially in the first 24 hours (122:00).',
                'A baby was discharged without the nappy being removed; an imperforate anus was found 10 days later with abdominal distension and sepsis (122:42).',
                'Spinal dimples and hair tufts will be covered in the next session (128:18).',
            ]),
        ],
    },

    // 30 Oct 2026: High index of suspicion in the nursery, session 2, Dr Mutaz Arabi.
    // Transcript: usable to about 33 minutes, then often garbled.
    's2026-10-30': {
        reviewed: false,
        chat: true,
        source: 'Zoom transcript (partly garbled after 33 minutes)',
        reviewNotes: [
            'The transcript is clear up to about 33:00 and often garbled after it (abdomen, genitalia, back and limbs). Those parts of the guide need the speaker\'s check most.',
            'Medical terms the transcript misspelled were written in their usual form (for example scaphocephaly, subgaleal haemorrhage, anti-Müllerian hormone).',
        ],
        map: [
            node('2:25', 'Aims of the series: picking up serious problems in the nursery'),
            node('4:29', 'Focused history', [
                node('4:29', 'Maternal risk factors and antenatal ultrasound'),
                node('6:42', 'Family history to ask about'),
                node('6:42', 'Group B streptococcus and the early-onset sepsis algorithm'),
            ]),
            node('7:50', 'Systematic head-to-toe examination', [
                node('10:06', 'Gestational age, size for dates and twins'),
                node('11:10', 'Jaundice follow-up'),
            ]),
            node('12:18', 'Head', [
                node('13:25', 'Skull shape and craniosynostosis'),
                node('14:31', 'Scalp swellings: subgaleal haemorrhage versus cephalhaematoma'),
            ]),
            node('17:45', 'Eyes', [
                node('17:45', 'Dacryocystocele and eyelid swelling'),
                node('20:11', 'Red reflex, cataract and congenital glaucoma'),
            ]),
            node('21:23', 'Ears, nose and face', [
                node('21:23', 'Midline nasal swelling: think of encephalocele'),
                node('22:31', 'Asymmetric crying face'),
            ]),
            node('23:34', 'Mouth: cysts, teeth, tongue-tie and the palate'),
            node('25:38', 'Neck swellings and congenital hypothyroidism'),
            node('27:48', 'Chest wall'),
            node('29:02', 'Heart: pulse oximetry screening for critical heart disease'),
            node('32:32', 'Abdomen and umbilicus', [
                node('33:22', 'Diastasis recti, epigastric and umbilical hernia'),
                node('36:33', 'Number of cord vessels'),
                node('39:02', 'Umbilical swellings and discharge'),
                node('44:31', 'Omphalitis'),
            ]),
            node('47:09', 'Male genitalia', [
                node('49:07', 'Buried penis, micropenis and penile torsion'),
                node('51:02', 'Chordee, hypospadias and circumcision'),
                node('58:42', 'Testicular torsion'),
                node('60:42', 'Bifid scrotum and undescended testes'),
            ]),
            node('61:47', 'Female genitalia: interlabial mass'),
            node('67:16', 'Anus'),
            node('70:46', 'Back: hair and sacral dimples'),
            node('80:49', 'Limbs', [
                node('81:02', 'Developmental dysplasia of the hip'),
                node('85:52', 'Hands and fingers'),
                node('88:05', 'Feet: positional and structural talipes'),
                node('91:08', 'Lymphoedema'),
            ]),
        ],
        summary: [
            part('2:25', 'Aims', [
                'The series builds skills for examining newborns in the nursery, so that serious problems are not missed (2:25).',
            ]),
            part('4:29', 'History', [
                'Ask about maternal disease, infection risk, repeated miscarriages or unexplained stillbirths, and the antenatal ultrasound (4:29).',
                'Family history: congenital heart disease, developmental delay, haemolytic jaundice or blood group incompatibility, and unexplained neonatal deaths (6:42).',
                'Check with the obstetric team whether the mother needed group B streptococcus prophylaxis, and follow the early-onset sepsis algorithm before discharge (6:42).',
            ]),
            part('7:50', 'Examination, size and jaundice', [
                'Examine head to toe in the same order every time (7:50).',
                'Early ultrasound (before 20 weeks) dates the pregnancy best (10:06). Babies small or large for dates need a blood count and blood sugar (11:10).',
                'For twins sharing one placenta, a large weight difference calls for a blood count, sugar and bilirubin in both (11:10).',
                'For babies of 35 weeks or more, follow the AAP 2022 jaundice guideline; with short hospital stays, arrange a bilirubin check after discharge (11:10).',
            ]),
            part('12:18', 'Head', [
                'Measure and plot the head circumference yourself (12:18).',
                'An abnormal skull shape needs a full check for craniosynostosis; with any suspicion, a CT with bone windows (13:25).',
                'After an instrumental delivery, look for subgaleal haemorrhage: it crosses suture lines and can be silent for hours before the baby collapses. Admit, put in an IV line and check haemoglobin (15:27).',
                'A cephalhaematoma does not cross sutures and settles in 6 to 8 weeks; counsel the parents about jaundice (16:29).',
            ]),
            part('17:45', 'Eyes, ears, nose and face', [
                'Check the red reflex: an absent or white reflex can mean cataract, congenital glaucoma (urgent) or other serious disease (20:11).',
                'Unusual ears: arrange a hearing test, and consider a kidney ultrasound (21:23).',
                'A midline swelling of the nose may be an encephalocele, not a simple cyst; image it with CT or MRI (21:23).',
                'An asymmetric crying face can be weakness of one lip muscle or a facial nerve palsy from birth injury (22:31).',
            ]),
            part('23:34', 'Mouth, neck and chest', [
                'Feel the palate with a finger: a cleft palate can be missed (24:36).',
                'Examine the neck in the neutral position for swellings; thyroid function is the most important newborn screen (25:38).',
                'A sternal cleft is serious because the heart is not protected (27:48).',
            ]),
            part('29:02', 'Heart', [
                'Screen for critical heart disease with pulse oximetry on the right hand and a foot (30:13).',
                'The speaker\'s rule: below 90% fails; 90 to 95%, or more than 3% difference between hand and foot, means repeat, up to three times (30:13).',
                'Feel the femoral pulses and measure blood pressure in all four limbs for coarctation or an interrupted aortic arch (31:18).',
            ]),
            part('32:32', 'Abdomen and umbilicus (transcript partly garbled)', [
                'Most umbilical hernias close by 3 to 5 years; surgery is considered for large defects or those still present after 4 years (36:33).',
                'Any change in the number of cord vessels: the speaker\'s unit does an abdominal and kidney ultrasound (39:02).',
                'Omphalitis is serious: admit, give systemic antibiotics and do a sepsis work-up (44:59).',
            ]),
            part('47:09', 'Genitalia (transcript partly garbled)', [
                'With chordee or hypospadias, no circumcision until a urologist has seen the baby, and never by a traditional practitioner (51:02).',
                'Some babies with hypospadias need evaluation for a difference of sex development, with hormone tests, electrolytes and a pelvic ultrasound (53:12).',
                'A discoloured scrotum in an irritable baby is testicular torsion until proved otherwise: an emergency (58:42).',
                'Bilateral undescended testes at term are unusual and need assessment (61:47).',
                'An interlabial mass may be a blocked vagina (hydrocolpos): pelvic and kidney ultrasound, and refer (62:50).',
            ]),
            part('67:16', 'Anus and back (transcript partly garbled)', [
                'Check that the anus is open and in the right place (67:40).',
                'A simple sacral dimple (in the midline, within 2.5 cm of the anus, base visible, nothing else) needs no tests (73:05).',
                'A dimple that is large, deep with no visible base, off the midline, multiple or with other skin marks needs a spinal ultrasound or MRI and a neurosurgical referral (74:06).',
            ]),
            part('80:49', 'Limbs (transcript partly garbled)', [
                'Babies with risk factors for hip dysplasia, such as breech birth or family history, need a hip ultrasound (82:11).',
                'Positional talipes corrects easily by hand; structural talipes does not and needs referral (89:07).',
            ]),
        ],
    },
};

/** The guide of a session, or null. */
export const guideFor = (sessionId) => GUIDES[sessionId] || null;

/** Draft guides are shown only to people who manage webinars. */
export const canSeeGuide = (guide, canManage) => Boolean(guide && (guide.reviewed || canManage));
