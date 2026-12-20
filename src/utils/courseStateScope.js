// src/utils/courseStateScope.js
//
// A course can run in more than one state: its `states` array lists them, and
// its `state` string joins them ("Khartoum, Gezira"). A state or locality
// manager sees such a course when ANY of its states is theirs, and inside it
// sees only the participants of their own state(s): each state follows its
// own people, and the other states' participants stay with their managers.
// Federal and super users (any manageLocation other than user_state or
// user_locality) see everything, as before.

import { isPracticeParticipant } from './practiceParticipants.js';

const splitList = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

/** The course's states, from `states` or the comma-joined `state`. */
export function courseStatesOf(course) {
    if (!course) return [];
    if (Array.isArray(course.states) && course.states.length) return course.states.filter(Boolean).map((s) => String(s).trim());
    return splitList(course.state);
}

/** The course's localities, from `localities` or the comma-joined `locality`. */
export function courseLocalitiesOf(course) {
    if (!course) return [];
    if (Array.isArray(course.localities) && course.localities.length) return course.localities.filter(Boolean).map((s) => String(s).trim());
    return splitList(course.locality);
}

/** True when the course runs in more than one state. */
export function isMultiStateCourse(course) {
    return courseStatesOf(course).length > 1;
}

/** True for the permission levels that limit a user to their own states. */
export function isLocationScoped(manageLocation) {
    return manageLocation === 'user_state' || manageLocation === 'user_locality';
}

/** True when one of the course's states is among the user's states. */
export function courseInStates(course, userStates) {
    if (!userStates || userStates.length === 0) return false;
    const mine = new Set(userStates);
    return courseStatesOf(course).some((s) => mine.has(s));
}

/** True when one of the course's localities is among the user's localities. */
export function courseInLocalities(course, userLocalities) {
    if (!userLocalities || userLocalities.length === 0) return false;
    const mine = new Set(userLocalities);
    return courseLocalitiesOf(course).some((l) => mine.has(l));
}

/**
 * True when a state/locality user may see the course. Users who are not
 * location-scoped see every course.
 */
export function courseVisibleToUser(course, { manageLocation, userStates, userLocalities }) {
    if (!isLocationScoped(manageLocation)) return true;
    if (!courseInStates(course, userStates)) return false;
    if (manageLocation === 'user_locality' && !courseInLocalities(course, userLocalities)) return false;
    return true;
}

/**
 * True when the user should see only their own state's participants in this
 * course: a state/locality user on a course that runs in several states.
 */
export function limitsParticipantsToUserStates(course, { manageLocation, userStates }) {
    return isLocationScoped(manageLocation) && isMultiStateCourse(course) && !!userStates?.length;
}

/**
 * A course details bundle ({ participants, participantTests, allObs, allCases, ... })
 * with only the participants of the user's states, and the tests, cases and
 * observations recorded for them. Practice participants (the course's own
 * facilitators trying the forms) stay. Unchanged when the user is not limited.
 */
export function scopeCourseDetailsToUserStates(details, course, scope) {
    if (!details || !limitsParticipantsToUserStates(course, scope)) return details;
    if (!Array.isArray(details.participants)) return details;
    const mine = new Set(scope.userStates);
    const participants = details.participants.filter((p) => isPracticeParticipant(p) || mine.has(String(p?.state || '').trim()));
    const keep = new Set(participants.map((p) => p.id));
    const byParticipant = (list, key) => (Array.isArray(list) ? list.filter((r) => keep.has(r?.[key])) : list);
    return {
        ...details,
        participants,
        participantTests: byParticipant(details.participantTests, 'participantId'),
        allObs: byParticipant(details.allObs, 'participant_id'),
        allCases: byParticipant(details.allCases, 'participant_id'),
    };
}
