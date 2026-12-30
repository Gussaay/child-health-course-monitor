// The clinical monitoring checklists by id (see utils/courseForms.js), used by
// the monitoring forms, the reports and the editor.
import {
    SKILLS_EENC_BREATHING, SKILLS_EENC_NOT_BREATHING, EENC_DOMAIN_LABEL_BREATHING, EENC_DOMAIN_LABEL_NOT_BREATHING,
    SKILLS_ETAT, ETAT_DOMAIN_LABEL, SKILLS_ICCM, ICCM_DOMAIN_LABEL, SSNB_CHECKLISTS,
    DOMAINS_BY_AGE_IMNCI, DOMAIN_LABEL_IMNCI, getClassListImnci,
} from '../components/constants.js';
import { checklistGroups } from './courseForms.js';

const imnci = (age) => [Object.fromEntries(DOMAINS_BY_AGE_IMNCI[age].map((d) => [d, getClassListImnci(age, d)])), DOMAIN_LABEL_IMNCI];

/** id: [the standard { group: items }, the group names] */
export const STANDARD_LISTS = {
    obs_IMNCI_GE2M_LE5Y: imnci('GE2M_LE5Y'),
    obs_IMNCI_LT2M: imnci('LT2M'),
    obs_ETAT: [SKILLS_ETAT, ETAT_DOMAIN_LABEL],
    obs_ICCM: [SKILLS_ICCM, ICCM_DOMAIN_LABEL],
    obs_EENC_breathing: [SKILLS_EENC_BREATHING, EENC_DOMAIN_LABEL_BREATHING],
    obs_EENC_not_breathing: [SKILLS_EENC_NOT_BREATHING, EENC_DOMAIN_LABEL_NOT_BREATHING],
    ...Object.fromEntries(Object.entries(SSNB_CHECKLISTS).map(([id, c]) => [`obs_SSNB_${id}`, [c.skills, c.labels]])),
};

export const monitoringList = (id) => (STANDARD_LISTS[id] ? checklistGroups(id, ...STANDARD_LISTS[id]) : []);

/**
 * A checklist of the EmONC monitors (`part` MATERNAL or NEONATAL). The two EENC
 * ones are the same lists as above, but there a group is saved by its name.
 */
export function emoncChecklist(part, key, standard) {
    const eenc = STANDARD_LISTS[`obs_${key.replace('eenc_', 'EENC_')}`];
    if (!eenc) return checklistGroups(`obs_${part}_${key}`, standard.domains);
    return monitoringList(`obs_${key.replace('eenc_', 'EENC_')}`).map((g) => ({ ...g, key: eenc[1][g.key] || g.key }));
}
