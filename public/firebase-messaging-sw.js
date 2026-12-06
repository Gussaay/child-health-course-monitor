// public/firebase-messaging-sw.js

// 1. Import Firebase compat libraries for the Service Worker
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

// 2. Initialize the Firebase app in the service worker
const firebaseConfig = {
  apiKey: "AIzaSyDRZoNR9eiAnE9RyqPZ-eXYbhkWOuJmoyI",
  authDomain: "imnci-courses-monitor.firebaseapp.com",
  projectId: "imnci-courses-monitor",
  storageBucket: "gs://imnci-courses-monitor.firebasestorage.app",
  messagingSenderId: "928082473485",
  appId: "1:928082473485:web:cbbde89d57c657f52a9b44"
};

firebase.initializeApp(firebaseConfig);

// 3. Retrieve an instance of Firebase Messaging
const messaging = firebase.messaging();

// 4. Background messages (the site's tab is closed or in the background).
// A message with a `notification` part — every message the Cloud Functions
// send — is shown by the Firebase SDK itself, even with the browser tab
// closed. Showing it here as well made every push appear twice, so only a
// data-only message is drawn here.
messaging.onBackgroundMessage((payload) => {
    if (payload.notification) return;
    const data = payload.data || {};
    if (!data.title && !data.body) return;
    self.registration.showNotification(data.title || 'New Notification', {
        body: data.body || '',
        icon: '/favicon.ico',
        badge: '/favicon.ico',
        data,
    });
});

// 5. A tap opens the app (or brings an open tab forward) instead of doing
// nothing. The bell then shows the notification.
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
        if (open) return open.focus();
        return self.clients.openWindow('/');
    })());
});
