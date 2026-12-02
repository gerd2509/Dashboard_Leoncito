/* Service worker de NOTIFICACIONES PUSH (cronograma de reportes de las jefaturas Realzza).
 * Recibe el aviso que manda el servidor aunque la plataforma esté cerrada o el celular
 * bloqueado, lo muestra con vibración, y al tocarlo abre/enfoca la plataforma. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (_) { d = { body: event.data && event.data.text() }; }
  const title = d.title || 'Recordatorio';
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: d.tag || 'crono',
    renotify: true,
    requireInteraction: true,
    vibrate: [400, 150, 400, 150, 400],
    data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  const aviso = new URL(url, self.location.origin).searchParams.get('aviso');
  event.waitUntil((async () => {
    const lista = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const abierta = lista.find((c) => new URL(c.url).origin === self.location.origin);
    if (abierta) {
      await abierta.focus();
      abierta.postMessage({ tipo: 'aviso-push', aviso });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
