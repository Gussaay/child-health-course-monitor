// Saves and pushes a facility, mentorship or course notification to the
// managers of the places it concerns. See notificationAudience.js for who
// that is. Never throws: the item itself is already saved.

import { db, auth } from '../firebase';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { buildAudience, SCOPED_TARGET } from './notificationAudience.js';

/**
 * @param {object} n
 * @param {'facility'|'mentorship'|'course'} n.category
 * @param {string} n.title
 * @param {string} n.message
 * @param {string|string[]} n.states
 * @param {string|string[]} [n.localities]
 * @param {string} [n.actionView]
 * @param {object} [n.actionParams]
 * @param {string[]} [n.sites]  sites that show it (default: the main site only)
 * @param {boolean} [n.push]    also send a push notification (default true)
 */
export async function sendScopedNotification({
    category, title, message, states, localities, actionView, actionParams, sites = ['main'], push = true,
}) {
    const audience = buildAudience(states, localities);
    const stateList = [...new Set(audience.filter((k) => k.startsWith('state:')).map((k) => k.slice(6)))];
    const params = actionParams ? JSON.stringify(actionParams) : undefined;

    if (auth.currentUser) {
        try {
            await addDoc(collection(db, 'notifications'), {
                title,
                message,
                targetUser: SCOPED_TARGET,
                audience,
                category,
                states: stateList,
                sites,
                createdAt: serverTimestamp(),
                deliveredTo: [],
                readBy: [],
                deletedBy: [],
                status: 'active',
                ...(actionView ? { actionView } : {}),
                ...(params ? { actionParams: params } : {}),
            });
        } catch (e) {
            console.warn('Could not save the notification', e);
        }
    }

    if (!push || audience.length === 0 || !navigator.onLine) return;
    try {
        const sendFCMNotification = httpsCallable(getFunctions(db.app), 'sendFCMNotification');
        sendFCMNotification({
            targetUserId: SCOPED_TARGET,
            audience,
            sites,
            title,
            body: message,
            data: { ...(actionView ? { actionView } : {}), ...(params ? { actionParams: params } : {}) },
        }).catch((e) => console.warn('FCM Send Error:', e));
    } catch (e) {
        console.warn('FCM Error', e);
    }
}
