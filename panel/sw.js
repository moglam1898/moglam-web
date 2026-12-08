// Service worker del panel de Mo Glam: recibe los avisos de citas y pone el numerito en el ícono.
var API = 'https://script.google.com/macros/s/AKfycbyOj2Dwt9iSgLBEh7tc0ou-jjd3Xd24gurcXprvk64Iy-sLNKv1t5maGV9YVLvRtbUmBQ/exec';
var CFG = 'mg-cfg', LLAVE = '/panel/__token';

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('message', function (e) {
  if (e.data && typeof e.data.token === 'string') {
    e.waitUntil(caches.open(CFG).then(function (c) { return c.put(LLAVE, new Response(e.data.token)); }));
  }
});

function token() {
  return caches.open(CFG).then(function (c) { return c.match(LLAVE); }).then(function (r) { return r ? r.text() : ''; });
}

self.addEventListener('push', function (e) {
  e.waitUntil(token().then(function (t) {
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn: 'avisosPush', args: [t, false] }), credentials: 'omit' })
      .then(function (r) { return r.json(); })
      .then(function (j) { return j.ok ? j.data : null; })
      .catch(function () { return null; });
  }).then(function (d) {
    var titulo = 'Mo Glam', cuerpo = 'Tienes un aviso nuevo en el panel.', n = 1;
    if (d && d.ultimo) { titulo = d.ultimo.titulo; cuerpo = d.ultimo.cuerpo; }
    if (d && d.pendientes) n = d.pendientes;
    var badge = self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge(n).catch(function () {}) : null;
    return Promise.all([badge, self.registration.showNotification(titulo, {
      body: cuerpo, icon: '/panel/icono-192.png', badge: '/panel/icono-192.png',
      tag: 'mg-' + Date.now(), data: { url: '/panel/' }
    })]);
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    for (var i = 0; i < l.length; i++) if (l[i].url.indexOf('/panel') >= 0 && 'focus' in l[i]) return l[i].focus();
    return self.clients.openWindow('/panel/');
  }));
});
