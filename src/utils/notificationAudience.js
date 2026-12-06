// Who gets a facility, mentorship or course notification.
//
//   states manager    only items in their assigned state
//   locality manager  only items in their assigned state and locality
//   federal manager   none one by one: a daily summary instead
//   super user        (functions/notificationDigest.js), like federal managers
//   everyone else     nothing, unless a notification names them directly
//
// A notification of this kind is stored with targetUser 'scoped' and an
// `audience` list of keys ('state:Gezira', 'locality:Gezira|Wad Madani');
// a reader sees it when one of their own keys is in that list. The Cloud
// Function sendFCMNotification matches devices the same way
// (functions/notificationScope.js keeps the same rules).
//
// `sites` says which sites show it: the regular facility, mentorship and
// course notifications belong to the main site only, never ch-sudan or
// EmONC; an EmONC course is shown on the EmONC site as well.

import { STATE_LOCALITIES } from '../components/constants.js';

export const SCOPED_TARGET = 'scoped';
export const FEDERAL_SUMMARY_TARGET = 'federal_summary';
export const SUMMARY_ROLES = ['federal_manager', 'super_user'];

const clean = (value) => String(value ?? '').trim();
const listOf = (value) => (Array.isArray(value) ? value : String(value ?? '').split(','))
    .map(clean).filter(Boolean);

export const stateKey = (state) => `state:${clean(state)}`;
export const localityKey = (state, locality) => `locality:${clean(state)}|${clean(locality)}`;

/** The state a locality belongs to, among `states` (or any state if none fits). */
function stateOfLocality(locality, states) {
    const has = (s) => (STATE_LOCALITIES[s]?.localities || []).some((l) => l.en === locality || l.ar === locality);
    return states.find(has) || (states.length === 1 ? states[0] : Object.keys(STATE_LOCALITIES).find(has)) || '';
}

/** Audience keys for an item in these states and localities (string, comma list or array). */
export function buildAudience(states, localities) {
    const stateList = [...new Set(listOf(states))];
    const keys = new Set(stateList.map(stateKey));
    for (const locality of new Set(listOf(localities))) {
        const state = stateOfLocality(locality, stateList);
        if (!state) continue;
        keys.add(stateKey(state));
        keys.add(localityKey(state, locality));
    }
    return [...keys];
}

/** The audience keys a signed-in person listens on, from their roles and assignment. */
export function userAudienceKeys(roles, assignedState, assignedLocality) {
    const roleList = listOf(roles).map((r) => r.toLowerCase());
    const state = clean(Array.isArray(assignedState) ? assignedState[0] : assignedState);
    const locality = clean(Array.isArray(assignedLocality) ? assignedLocality[0] : assignedLocality);
    const keys = [];
    if (state && roleList.includes('states_manager')) keys.push(stateKey(state));
    if (state && locality && roleList.includes('locality_manager')) keys.push(localityKey(state, locality));
    return keys;
}

export const receivesSummary = (roles) => listOf(roles).some((r) => SUMMARY_ROLES.includes(r.toLowerCase()));

// Views that belong to the main site's regular modules. A notification for
// one of them, saved before `sites` existed, is not shown on ch-sudan or EmONC.
const MAIN_SITE_VIEWS = ['courses', 'childHealthServices', 'skillsMentorship'];

/** Whether a notification belongs on this site ('main', 'ch' or 'emonc'). */
export function shownOnSite(notification, site) {
    if (Array.isArray(notification?.sites) && notification.sites.length > 0) {
        return notification.sites.includes(site);
    }
    if (site === 'main') return true;
    const view = notification?.actionView || notification?.data?.actionView;
    if (MAIN_SITE_VIEWS.includes(view)) return false;
    if (notification?.targetUser === SCOPED_TARGET || notification?.targetUser === FEDERAL_SUMMARY_TARGET) return false;
    return true;
}
