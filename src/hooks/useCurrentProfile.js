// src/hooks/useCurrentProfile.js
// The signed-in person's role, permissions and places, as App.jsx resolved
// them: one source for every screen.
//
// Screens used to read users/{uid} from Firestore themselves to decide what
// to show. Each copy could disagree with the app's own (a cached or partial
// copy, a failed read, a role changed since), and none of them knew about
// "View as role". App.jsx already loads the profile carefully (server read,
// retries, local backup, live updates) and applies the role blueprint, the
// module switches and the super user rules; its answer is shared here.
// Do not read the signed-in account's own profile from Firestore in a screen:
// use this hook (tests/currentProfileSource.test.js checks this).
import { createContext, createElement, useContext } from 'react';

const EMPTY = Object.freeze({
    role: null,          // main role, e.g. 'states_manager'
    roles: [],           // every role the person holds
    permissions: {},     // final permissions (the same object App passes as `permissions`)
    states: [],          // assigned state(s)
    localities: [],      // assigned locality(ies)
    loading: true,       // true until App has the profile
    isPreview: false,    // a super user is viewing the app as another role
    actualRoles: [],     // the account's real roles, even while previewing
});

const CurrentProfileContext = createContext(EMPTY);

export function CurrentProfileProvider({ value, children }) {
    return createElement(CurrentProfileContext.Provider, { value: value || EMPTY }, children);
}

export function useCurrentProfile() {
    return useContext(CurrentProfileContext);
}

/** True when the person (or the previewed role) holds any of the given roles. */
export const hasAnyRole = (profile, ...wanted) => (profile?.roles || []).some((r) => wanted.includes(String(r).toLowerCase()));
