// Copying the participants of one course into another, as a pure function.
//
// Everything recorded about the person is copied, including any field added
// later, except what they did on the other course (NOT_COPIED).
import { subCourseOfGroup } from '../components/constants.js';
import { isSoftDeleted, normalizePhone } from './participantDuplicates.js';
import { withoutPractice } from './practiceParticipants.js';

const NOT_COPIED = new Set([
    // Tests and exercises.
    'pre_test_score', 'post_test_score', 'pre_test_score_maternal', 'post_test_score_maternal', 'osce_results', 'online_exercises',
    // Attendance, by that course's dates.
    'attendance',
    // The certificate sign-off and link settings given on that course.
    'certificateApproval', 'isPublic', 'sharedWith', 'trainingLink',
    // The record itself.
    'id', 'courseId', 'isDeleted', 'isPractice', 'createdBy', 'createdAt', 'updatedBy', 'lastUpdatedAt',
    'readdReason', 'readdNote', 'readdRequestId', 'readdApprovedBy',
]);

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
    const plan = { toCopy: [], already: [], deleted: [], noPhone: [], regrouped: 0 };

    withoutPractice(participants || []).filter((p) => !isSoftDeleted(p)).forEach((p) => {
        const key = phoneKey(p.phone);
        if (!key) { plan.noPhone.push(p); return; }
        if (active.has(key)) { plan.already.push(p); return; }
        if (removed.has(key)) { plan.deleted.push(p); return; }
        active.add(key);

        const copy = Object.fromEntries(Object.entries(p).filter(([field, value]) => !NOT_COPIED.has(field) && value !== undefined));
        copy.phone = normalizePhone(p.phone);
        copy.courseId = target.id;
        copy.group = group || p.group || '';
        if (!groups.includes(copy.group)) { copy.group = groups[0]; plan.regrouped += 1; }
        // The sub-course is the one the group takes here. When this course does not
        // say, the person's own stands, but only within the same package.
        const subCourse = subCourseOfGroup(target, copy.group)
            || (source.course_type === target.course_type && copy.imci_sub_type)
            || COMMUNITY_SUB_COURSE[target.course_type];
        if (subCourse) copy.imci_sub_type = subCourse;
        else delete copy.imci_sub_type;
        plan.toCopy.push(copy);
    });
    return plan;
}
