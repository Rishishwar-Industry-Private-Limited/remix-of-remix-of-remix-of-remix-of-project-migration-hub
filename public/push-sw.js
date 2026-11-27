// Notifications-only worker for RILOYD. It has no fetch handler and a narrow scope (/push-sw/),
// so it never controls or caches any page; it only shows pushed notifications and opens them.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data ? event.data.text() : '' }; }
  const title = typeof d.title === 'string' && d.title ? d.title : 'RILOYD';
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof d.body === 'string' ? d.body : '',
    icon: '/app-icon-192.png',
    badge: '/app-icon-192.png',
    tag: typeof d.tag === 'string' ? d.tag : undefined,
    requireInteraction: d.urgent === true,
    data: { url: typeof d.url === 'string' && d.url.startsWith('/') && !d.url.startsWith('//') ? d.url : '/login' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || '/login';
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((c) => new URL(c.url).origin === self.location.origin);
    if (open) {
      await open.focus();
      open.postMessage({ type: 'riloyd-push-open', url: path });
      return;
    }
    await self.clients.openWindow(new URL(path, self.location.origin).href);
  })());
});
