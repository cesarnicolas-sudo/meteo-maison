/* Service worker : appli installable, fonctionnement hors ligne, contrôle des alertes en arrière-plan (Android/Chrome). */
importScripts('alerts.js');

const VERSION = 'meteo-v2';
const SHELL = ['./', 'index.html', 'alerts.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== 'meteo-state' && k !== 'meteo-fonts').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Polices Google : cache d'abord
  if (url.hostname.includes('fonts.g')) {
    e.respondWith(caches.open('meteo-fonts').then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      c.put(e.request, r.clone());
      return r;
    }));
    return;
  }
  // Fichiers de l'appli : réseau d'abord (mises à jour immédiates), cache si hors ligne
  if (url.origin === self.location.origin) {
    e.respondWith(fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  }
});

async function backgroundCheck() {
  const byPlace = {};
  for (const p of PLACES) {
    try { byPlace[p.id] = computeAlerts(p, await fetchPlace(p)); } catch (e) {}
  }
  await notifyAlerts(self.registration, byPlace);
}

// Synchronisation périodique (Chrome Android, appli installée)
self.addEventListener('periodicsync', e => {
  if (e.tag === 'meteo-check') e.waitUntil(backgroundCheck());
});

// Prêt pour de vraies notifications push si un serveur est branché plus tard
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) {}
  if (d.title) e.waitUntil(self.registration.showNotification(d.title, { body: d.body || '', icon: 'icons/icon-192.png' }));
  else e.waitUntil(backgroundCheck());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./#meteo');
  }));
});
