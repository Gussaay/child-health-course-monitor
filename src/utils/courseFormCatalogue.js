// Every list the editor can change (components/CourseFormsEditor.jsx), with
// its standard version. Loaded only with the editor: it pulls in every form.
import {
    EENC_TEST_QUESTIONS, EMONC_NEONATAL_QUESTIONS, EMONC_MATERNAL_QUESTIONS, ICCM_TEST_QUESTIONS,
    SSNB_WARMER_TEST_QUESTIONS, SSNB_SEPSIS_TEST_QUESTIONS, SSNB_CPAP_TEST_QUESTIONS, IMNCI_TEST_QUESTIONS,
    ETAT_TEST_QUESTIONS, PROGRAM_MANAGEMENT_TEST_QUESTIONS, ETAT_GUIDE_TEST_QUESTIONS, CPCM_TEST_QUESTIONS,
} from '../components/CourseTestForm.jsx';
import { NEONATAL_CHECKLISTS } from '../components/EmONC/NeonatalEmergencyMonitoring.jsx';
import { MATERNAL_CHECKLISTS } from '../components/EmONC/MaternalEmergencyMonitoring.jsx';
import { STANDARD_LISTS } from './monitoringLists.js';
import { standardGroups } from './courseForms.js';

// `prefix` starts the id of an added question: older results are told apart by
// it (getTestRecordModule, getSsnbRecordModule).
const test = (id, pack, name, standard, prefix = 'q_') => ({ id: `test_${id}`, type: 'test', pack, name, standard, prefix });
const list = (id, pack, name) => ({ id: `obs_${id}`, type: 'monitoring', pack, name, standard: standardGroups(...STANDARD_LISTS[`obs_${id}`]) });
// The two EENC checklists sit in both monitors and are one list each, above.
const monitor = (part, pack, checklists) => Object.entries(checklists)
    .filter(([key]) => !key.startsWith('eenc_'))
    .map(([key, c]) => ({ id: `obs_${part}_${key}`, type: 'monitoring', pack, name: c.title, standard: standardGroups(c.domains) }));

export const COURSE_FORMS = [
    test('IMNCI', 'IMNCI', 'IMNCI', IMNCI_TEST_QUESTIONS),
    test('ICCM', 'iCCM', 'iCCM', ICCM_TEST_QUESTIONS),
    test('ETAT', 'ETAT', 'ETAT', ETAT_TEST_QUESTIONS),
    test('EENC', 'EmONC / EENC', 'EENC', EENC_TEST_QUESTIONS),
    test('EMONC_NEWBORN', 'EmONC / EENC', 'Emergency Newborn Care', EMONC_NEONATAL_QUESTIONS, 'neo_'),
    test('EMONC_MATERNAL', 'EmONC / EENC', 'Emergency Maternal Care', EMONC_MATERNAL_QUESTIONS, 'mat_'),
    test('SSNB_WARMER', 'Small & Sick Newborn', 'Portable warmer / KMC', SSNB_WARMER_TEST_QUESTIONS),
    test('SSNB_CPAP', 'Small & Sick Newborn', 'CPAP', SSNB_CPAP_TEST_QUESTIONS, 'cpap_'),
    test('SSNB_SEPSIS', 'Small & Sick Newborn', 'Sepsis', SSNB_SEPSIS_TEST_QUESTIONS, 'sep_'),
    test('CPCM', 'Community Midwives', 'Community Midwives', CPCM_TEST_QUESTIONS),
    test('PROGRAM_MANAGEMENT', 'Program Management', 'Program Management', PROGRAM_MANAGEMENT_TEST_QUESTIONS),
    test('ETAT_GUIDE', 'Program Management', 'ETAT operational guide', ETAT_GUIDE_TEST_QUESTIONS, 'etat_og_'),

    list('IMNCI_GE2M_LE5Y', 'IMNCI', 'IMNCI: 2–59 months'),
    list('IMNCI_LT2M', 'IMNCI', 'IMNCI: 0–59 days'),
    list('ICCM', 'iCCM', 'iCCM'),
    list('ETAT', 'ETAT', 'ETAT'),
    list('EENC_breathing', 'EENC', 'EENC: breathing baby'),
    list('EENC_not_breathing', 'EENC', 'EENC: not breathing baby'),
    list('SSNB_warmer_use', 'Small & Sick Newborn', 'Portable warmer: use'),
    list('SSNB_warmer_cleaning', 'Small & Sick Newborn', 'Portable warmer: cleaning and disinfection'),
    ...monitor('NEONATAL', 'EmONC: newborn', NEONATAL_CHECKLISTS),
    ...monitor('MATERNAL', 'EmONC: maternal', MATERNAL_CHECKLISTS),
];
