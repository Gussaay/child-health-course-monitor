// src/utils/viewAsRole.js
// The profile a super user is previewing with "View as role"
// (components/ViewAsRole.jsx). App.jsx sets it; any screen that reads the
// signed-in account's own profile goes through readOwnProfile() so it sees
// the previewed role, permissions, state and locality instead of the real
// super user profile.
import { useSyncExternalStore } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

let active = null; // { role, roles, permissions, assignedState, assignedLocality } | null
const listeners = new Set();

export const getActivePreview = () => active;

// App.jsx sets the profile while it renders (so the screens' first effects
// already read it), then tells subscribers from an effect: notifying them
// during a render would update other components mid-render.
export const setActivePreview = (profile) => { active = profile || null; };
export const notifyActivePreview = () => { listeners.forEach((fn) => fn()); };

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** The previewed profile, or null; re-renders when it changes. */
export const useActivePreview = () => useSyncExternalStore(subscribe, getActivePreview, getActivePreview);

/**
 * The signed-in account's profile document data (users/{uid}), or the
 * previewed profile while a super user is viewing the app as another role.
 * Returns null when there is no profile.
 */
export async function readOwnProfile(uid) {
    if (active) return { ...active };
    if (!uid) return null;
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? snap.data() : null;
}
