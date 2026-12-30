// Copying the participants of one course into another, as a pure function.
//
// Only who the person is and where they work is copied. What belongs to the
// other course stays there: scores, monitoring, certificates and their
// approval, sharing, and the answers about earlier training (attending that
// course changed them).
import { subCourseOfGroup } from '../components/constants.js';
import { isSoftDeleted, normalizePhone } from './participantDuplicates.js';
import { withoutPractice } from './practiceParticipants.js';

const PERSON = ['name', 'nameEn', 'nameAr', 'phone', 'email', 'job_title', 'state', 'locality', 'center_name', 'program', 'facilityId', 'department'];

// About the workplace, asked only by some packages: copied within the same one.
const WORKPLACE = [
    'facility_type', 'imnci_doctors_total', 'imnci_doctors_trained', 'imnci_medical_assistants_total', 'imnci_medical_assistants_trained',
    'num_other_providers', 'num_other_providers_imci', 'has_nutrition_service', 'has_immunization_service', 'has_ors_room',
    'nearest_nutrition_center', 'nearest_immunization_center', 'has_growth_monitoring', 'nearest_health_facility', 'hours_to_facility',
    'hospital_type', 'has_triage_system', 'has_stabilization_center', 'has_hdu', 'num_staff_in_er', 'num_staff_trained_in_etat',
    'has_sncu', 'has_iycf_center', 'num_staff_in_delivery', 'num_staff_trained_in_eenc', 'has_kangaroo_room',
];

const COMMUNITY_SUB_COURSE = {
    ICCM: 'ICCM Community Module',
    'Comprehensive Package For Community Midwives': 'CPCM Community Module',
};

// 0912..., 249912... and +249 912... are one number: the last nine digits.
const phoneKey = (phone) => {
    const digits = normalizePhone(phone).replace(/\D/g, '');
    return digits.length >= 9 ? digits.slice(-9) : normalizePhone(phone);
};

/** The groups a course has: those given a facilitator, else the usual four. */
export const groupsOfCourse = (course) => {
    const assigned = [...new Set((course?.facilitatorAssignments || []).map((a) => a?.group).filter(Boolean))].sort();
    return assigned.length ? assigned : ['Group A', 'Group B', 'Group C', 'Group D'];
};

/**
 * Works out a copy. `existing` is everyone in the target course, deleted ones
 * included. `group` puts everyone in one group; '' keeps each person's own.
 * Returns {
 *   toCopy    the new participant records, ready for importParticipants
 *   already   in the target course already (or twice in the source)
 *   deleted   deleted from the target course: adding them again needs approval
 *   noPhone   without a phone number, which every participant needs
 *   regrouped how many had a group the target does not have (put in its first)
 * }
 */
export function planCopyParticipants({ source, target, participants, existing, group = '' }) {
    const groups = groupsOfCourse(target);
    const active = new Set();
    const removed = new Set();
    (existing || []).forEach((p) => {
        const key = phoneKey(p.phone);
        if (key) (isSoftDeleted(p) ? removed : active).add(key);
    });
    const fields = source.course_type === target.course_type ? [...PERSON, ...WORKPLACE] : PERSON;
    const plan = { toCopy: [], already: [], deleted: [], noPhone: [], regrouped: 0 };

    withoutPractice(participants || []).filter((p) => !isSoftDeleted(p)).forEach((p) => {
        const key = phoneKey(p.phone);
        if (!key) { plan.noPhone.push(p); return; }
        if (active.has(key)) { plan.already.push(p); return; }
        if (removed.has(key)) { plan.deleted.push(p); return; }
        active.add(key);

        const copy = {};
        fields.forEach((f) => { if (p[f] !== undefined) copy[f] = p[f]; });
        copy.phone = normalizePhone(p.phone);
        copy.courseId = target.id;
        copy.group = group || p.group || '';
        if (!groups.includes(copy.group)) { copy.group = groups[0]; plan.regrouped += 1; }
        // What the person takes is the new course's business, not the old one's.
        const subCourse = subCourseOfGroup(target, copy.group) || COMMUNITY_SUB_COURSE[target.course_type];
        if (subCourse) copy.imci_sub_type = subCourse;
        plan.toCopy.push(copy);
    });
    return plan;
}
