// src/components/NotificationBell.jsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { db } from '../firebase';
import { collection, query, where, onSnapshot, doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { Bell, Trash2, ChevronRight, ArrowLeft } from 'lucide-react';
import { Modal, Button, Toast } from './CommonComponents';
import { useTranslation } from 'react-i18next';
import { CURRENT_SITE } from '../siteMode';
import { userAudienceKeys, receivesSummary, shownOnSite, FEDERAL_SUMMARY_TARGET } from '../utils/notificationAudience';

export default function NotificationBell({ user, navigate, roles = [], assignedState = '', assignedLocality = '' }) {
    const { t } = useTranslation();
    const [notifications, setNotifications] = useState([]);
    const [isNotificationsModalOpen, setIsNotificationsModalOpen] = useState(false);
    const [selectedNotif, setSelectedNotif] = useState(null); 
    const [toast, setToast] = useState(null);
    const [actionAlert, setActionAlert] = useState(null); 
    
    const initialLoadRef = useRef(true);
    const selectedIdRef = useRef(null);
    useEffect(() => { selectedIdRef.current = selectedNotif?.id || null; }, [selectedNotif]);

    // Who this person is for notifications (utils/notificationAudience.js):
    // state and locality managers hear about their own state or locality,
    // federal managers and super users get the daily summary, everyone else
    // only what is sent to them by name or to all users.
    const roleKey = JSON.stringify(roles || []);
    const audienceKeys = useMemo(
        () => userAudienceKeys(roles, assignedState, assignedLocality),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [roleKey, assignedState, assignedLocality]
    );
    const getsSummary = useMemo(() => receivesSummary(roles), [roleKey]); // eslint-disable-line react-hooks/exhaustive-deps
    const audienceKey = audienceKeys.join('\n');

    useEffect(() => {
        if (!user) return;
        initialLoadRef.current = true;

        const targets = ['all', user.uid];
        if (getsSummary) targets.push('managers_and_super_users', FEDERAL_SUMMARY_TARGET);

        // Results of each listener, merged into one list.
        const parts = { direct: new Map(), scoped: new Map() };
        const pending = new Set(['direct', ...(audienceKeys.length ? ['scoped'] : [])]);

        const visible = (data) =>
            data.status === 'active'
            && !(data.deletedBy || []).includes(user.uid)
            && shownOnSite(data, CURRENT_SITE);

        const publish = () => {
            const merged = new Map([...parts.direct, ...parts.scoped]);
            const notifs = [...merged.values()];
            notifs.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
            setNotifications(notifs);
            if (selectedIdRef.current) {
                const updatedSelected = notifs.find(n => n.id === selectedIdRef.current);
                if (updatedSelected) setSelectedNotif(updatedSelected);
            }
        };

        const handleSnapshot = (part) => (snapshot) => {
            const map = new Map();
            snapshot.forEach(docSnap => {
                const data = docSnap.data();
                if (visible(data)) map.set(docSnap.id, { id: docSnap.id, ...data });
            });
            parts[part] = map;
            publish();

            snapshot.docChanges().forEach((change) => {
                if (change.type !== "added") return;
                const data = change.doc.data();
                const notifId = change.doc.id;
                if (!visible(data)) return;

                if (!(data.deliveredTo || []).includes(user.uid)) {
                    const notifRef = doc(db, 'notifications', notifId);
                    updateDoc(notifRef, { deliveredTo: arrayUnion(user.uid) }).catch(() => {});
                }

                if (!initialLoadRef.current && !(data.readBy || []).includes(user.uid)) {
                    // --- SMART FALLBACK INTERCEPTOR ---
                    // Reconstructs the action layout if Firestore stripped the data object
                    let targetView = data.actionView || data.data?.actionView;

                    if (!targetView && data.title) {
                        const lowerTitle = data.title.toLowerCase();
                        if (lowerTitle.includes('facility')) targetView = 'childHealthServices';
                        else if (lowerTitle.includes('visit report')) targetView = 'skillsMentorship';
                        else if (lowerTitle.includes('course')) targetView = 'courses';
                    }

                    if (targetView) {
                        setActionAlert({ id: notifId, actionView: targetView, ...data });
                    } else {
                        setToast({ show: true, message: data.title, type: 'info' });
                    }
                }
            });

            pending.delete(part);
            if (pending.size === 0) initialLoadRef.current = false;
        };

        const unsubscribers = [
            onSnapshot(
                query(
                    collection(db, 'notifications'),
                    where('targetUser', 'in', targets),
                    where('status', '==', 'active')
                ),
                handleSnapshot('direct')
            ),
        ];
        if (audienceKeys.length) {
            // No status filter here: array-contains-any with an equality would
            // need a composite index; `visible` drops inactive ones instead.
            unsubscribers.push(onSnapshot(
                query(
                    collection(db, 'notifications'),
                    where('audience', 'array-contains-any', audienceKeys.slice(0, 30))
                ),
                handleSnapshot('scoped'),
                (err) => {
                    console.warn('[notifications] scoped listener stopped:', err?.message);
                    pending.delete('scoped');
                    if (pending.size === 0) initialLoadRef.current = false;
                }
            ));
        }

        return () => unsubscribers.forEach((u) => u());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, getsSummary, audienceKey]);

    const handleClearNotification = async (notificationId, currentTargetUser) => {
        if (!user) return;
        try {
            const notifRef = doc(db, 'notifications', notificationId);
            // Hide it for this user only — never delete the document from
            // the bell. Deleting is manager-only in the rules, so the old
            // deleteDoc path failed for every ordinary recipient of a
            // direct notification ("Error clearing notification" in
            // Admin → Problems). Marking seen is allowed for the reader:
            // append their uid to readBy/deletedBy, which the list filter
            // already honours, and the notification stays intact for the
            // sender and everyone else.
            await updateDoc(notifRef, {
                readBy: arrayUnion(user.uid),
                deletedBy: arrayUnion(user.uid)
            });
            setSelectedNotif(null); 
        } catch (error) {
            console.error("Error clearing notification:", error);
        }
    };

    const handleNotificationClick = async (notif) => {
        setSelectedNotif(notif); 
        // Immediately dismiss from the active Bell list when clicked
        handleClearNotification(notif.id, notif.targetUser);
    };
    
    const unreadCount = useMemo(() => {
        if (!user) return 0;
        return notifications.filter(n => !(n.readBy || []).includes(user.uid)).length;
    }, [notifications, user]);

    return (
        <>
            <button
                onClick={() => setIsNotificationsModalOpen(true)}
                className="relative p-1.5 sm:px-3 sm:py-1 text-sm font-semibold text-slate-200 bg-slate-600 rounded-md hover:bg-slate-500 hover:text-white flex items-center justify-center transition-colors"
                title={t('shared_ui.notifications.title', 'Notifications')}
            >
                <Bell size={18} />
                {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-xs text-white ring-2 ring-slate-700">
                        {unreadCount}
                    </span>
                )}
            </button>

            {toast?.show && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            {/* ACTION ALERT POP-UP MODAL */}
            {actionAlert && (
                <Modal isOpen={!!actionAlert} onClose={() => setActionAlert(null)} title={t('shared_ui.notifications.action_required', 'Action Required')}>
                    <div className="p-6 text-center space-y-4">
                        <div className="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-sky-100 mb-4 shadow-sm border-4 border-white">
                            <Bell className="h-8 w-8 text-sky-600 animate-pulse" />
                        </div>
                        <h3 className="text-xl font-bold text-gray-900">{actionAlert.title}</h3>
                        <p className="text-sm text-gray-600 leading-relaxed">{actionAlert.message || actionAlert.body}</p>
                        
                        <div className="flex flex-col sm:flex-row justify-center gap-3 mt-8 border-t pt-6">
                            <Button variant="secondary" onClick={() => {
                                handleClearNotification(actionAlert.id, actionAlert.targetUser);
                                setActionAlert(null);
                            }} className="w-full sm:w-auto">
                                {t('shared_ui.notifications.dismiss', 'Dismiss')}
                            </Button>
                            <Button onClick={() => {
                                handleClearNotification(actionAlert.id, actionAlert.targetUser);
                                setActionAlert(null);
                                if(navigate) {
                                    let params = {};
                                    try { params = actionAlert.actionParams ? JSON.parse(actionAlert.actionParams) : {}; } catch (e) {}
                                    navigate(actionAlert.actionView, params);
                                }
                            }} className="w-full sm:w-auto bg-sky-600 hover:bg-sky-700 shadow-md">
                                {t('shared_ui.notifications.view_details_now', 'View Details Now')}
                            </Button>
                        </div>
                    </div>
                </Modal>
            )}

            {isNotificationsModalOpen && (
                <Modal 
                    isOpen={isNotificationsModalOpen} 
                    onClose={() => { setIsNotificationsModalOpen(false); setSelectedNotif(null); }} 
                    title={selectedNotif ? t('shared_ui.notifications.message_details', 'Message Details') : t('shared_ui.notifications.title', 'Notifications')}
                >
                    <div className="p-4 max-h-[60vh] min-h-[300px] overflow-y-auto bg-gray-50">
                        
                        {!selectedNotif && notifications.length === 0 && (
                            <div className="text-center py-12 text-gray-500">
                                <Bell className="w-10 h-10 mx-auto text-gray-300 mb-3" />
                                <p>{t('shared_ui.notifications.empty', 'No notifications right now.')}</p>
                            </div>
                        )}

                        {!selectedNotif && notifications.length > 0 && (
                            <div className="space-y-2">
                                {notifications.map(notif => {
                                    const isRead = (notif.readBy || []).includes(user.uid);
                                    return (
                                        <div 
                                            key={notif.id} 
                                            onClick={() => handleNotificationClick(notif)}
                                            className={`p-3 rounded-lg border shadow-sm cursor-pointer transition-all hover:shadow-md ${isRead ? 'bg-white border-gray-200' : 'bg-sky-50 border-sky-300'}`}
                                        >
                                            <div className="flex justify-between items-center gap-3">
                                                <div className="flex-1 truncate">
                                                    <h4 className={`text-sm font-bold truncate ${isRead ? 'text-gray-800' : 'text-sky-900'}`}>
                                                        {notif.title}
                                                        {!isRead && <span className="ms-2 inline-block w-2 h-2 bg-red-500 rounded-full"></span>}
                                                    </h4>
                                                    <p className="text-xs text-gray-500 truncate mt-0.5">{notif.message || notif.body}</p>
                                                </div>
                                                <div className="text-xs text-gray-400 shrink-0 flex items-center">
                                                    {notif.createdAt ? new Date(notif.createdAt.seconds * 1000).toLocaleDateString() : t('shared_ui.notifications.new', 'New')}
                                                    <ChevronRight size={16} className="ms-1 text-gray-300" />
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {selectedNotif && (
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm animate-in fade-in zoom-in-95 duration-200">
                                <div className="flex items-start justify-between border-b border-gray-100 pb-4 mb-4">
                                    <div className="flex-1 pr-4">
                                        <h4 className="text-lg font-bold text-gray-900 leading-tight mb-1">{selectedNotif.title}</h4>
                                        <div className="text-xs text-gray-400">
                                            {selectedNotif.createdAt ? new Date(selectedNotif.createdAt.seconds * 1000).toLocaleString() : t('shared_ui.notifications.just_now', 'Just now')}
                                        </div>
                                    </div>
                                    <button 
                                        onClick={() => {
                                            handleClearNotification(selectedNotif.id, selectedNotif.targetUser);
                                            setSelectedNotif(null);
                                        }} 
                                        className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0 bg-gray-50" 
                                        title={t('shared_ui.notifications.delete_notification', 'Delete Notification')}
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                                <div className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">
                                    {selectedNotif.message || selectedNotif.body}
                                </div>
                            </div>
                        )}

                    </div>
                    
                    <div className="p-4 border-t border-gray-200 bg-white flex justify-between items-center rounded-b-xl">
                        {selectedNotif ? (
                            <Button onClick={() => setSelectedNotif(null)} variant="secondary" className="px-4">
                                <ArrowLeft size={16} className="me-2" /> {t('shared_ui.notifications.back_to_list', 'Back to List')}
                            </Button>
                        ) : (
                            <div></div>
                        )}
                        <Button onClick={() => { setIsNotificationsModalOpen(false); setSelectedNotif(null); }} variant="secondary">
                            {t('shared_ui.notifications.close', 'Close')}
                        </Button>
                    </div>
                </Modal>
            )}
        </>
    );
}