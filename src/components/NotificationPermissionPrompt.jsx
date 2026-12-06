// Asks a signed-in person to allow notifications, and only when they are not
// allowed on this phone or browser. Nothing is shown once they are allowed,
// or where notifications are not supported. "Later" hides it for three days.
import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { BellOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Modal, Button } from './CommonComponents';
import { useNotificationPermission, requestNotificationPermission } from '../hooks/usePushNotifications';

const SNOOZE_KEY = 'notif_permission_prompt_later_until';
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

const snoozed = () => {
    try { return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now(); } catch { return false; }
};

/** Whether to ask: notifications not allowed, and not put off. */
export const shouldAskForNotifications = (state, isSnoozed) =>
    (state === 'denied' || state === 'prompt') && !isSnoozed;

export default function NotificationPermissionPrompt({ user }) {
    const { t } = useTranslation();
    const state = useNotificationPermission();
    const [hidden, setHidden] = useState(snoozed);
    const [blocked, setBlocked] = useState(false);
    const [busy, setBusy] = useState(false);

    if (!user || !shouldAskForNotifications(state, hidden)) return null;

    const later = () => {
        try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS)); } catch { /* ignore */ }
        setHidden(true);
    };

    const allow = async () => {
        setBusy(true);
        const result = await requestNotificationPermission();
        setBusy(false);
        // The phone or browser did not ask (refused before): it must be
        // allowed in settings. Coming back to the app reads it again.
        if (result !== 'granted') setBlocked(true);
    };

    const native = Capacitor.isNativePlatform();

    return (
        <Modal isOpen onClose={later} title={t('shared_ui.notifications.permission.title', 'Turn on notifications')}>
            <div className="p-6 space-y-4 text-center">
                <div className="mx-auto flex items-center justify-center h-14 w-14 rounded-full bg-amber-100">
                    <BellOff className="h-7 w-7 text-amber-600" />
                </div>
                <p className="text-sm text-gray-700 leading-relaxed">
                    {t('shared_ui.notifications.permission.body', 'Notifications are turned off on this device, so you will not be told about new courses, facilities, visit reports or messages for you.')}
                </p>
                {blocked && (
                    <p className="text-sm text-gray-800 bg-gray-50 border rounded-lg p-3 text-start leading-relaxed">
                        {native
                            ? t('shared_ui.notifications.permission.steps_app', 'Open your phone Settings > Apps > this app > Notifications, and turn notifications on. Then come back to the app.')
                            : t('shared_ui.notifications.permission.steps_web', 'Click the lock or settings icon beside the address bar, set Notifications to Allow, then reload the page.')}
                    </p>
                )}
                <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
                    <Button variant="secondary" onClick={later} className="w-full sm:w-auto">
                        {t('shared_ui.notifications.permission.later', 'Later')}
                    </Button>
                    {!blocked && (
                        <Button onClick={allow} disabled={busy} className="w-full sm:w-auto">
                            {t('shared_ui.notifications.permission.allow', 'Allow notifications')}
                        </Button>
                    )}
                </div>
            </div>
        </Modal>
    );
}
