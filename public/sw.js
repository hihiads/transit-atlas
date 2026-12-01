// Transitly notification worker: shows departure, delay and "vehicle arriving" alerts, opens the app on tap and makes
// the site installable. It does not cache anything: the fetch handler lets every request go to the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});

// "Vozilo stiže": poslužitelj šalje { title, body, tag, url } kad je praćena linija nekoliko minuta od stanice
self.addEventListener('push', event => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch { /* poruka nije JSON */ }
  event.waitUntil(self.registration.showNotification(message.title || 'Transitly', {
    body: message.body || '',
    tag: message.tag || 'transitly',
    renotify: true,
    icon: '/icons/icon-192.png',
    badge: '/favicon.png',
    data: { url: typeof message.url === 'string' && message.url.startsWith('/') && !message.url.startsWith('//') ? message.url : '/' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => 'focus' in client);
    if (open) {
      if (url !== self.location.origin + '/' && 'navigate' in open) await open.navigate(url).catch(() => {});
      return open.focus();
    }
    return self.clients.openWindow(url);
  })());
});
