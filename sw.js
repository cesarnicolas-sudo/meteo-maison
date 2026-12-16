/* Service worker : appli installable, fonctionnement hors ligne, contrôle des alertes en arrière-plan (Android/Chrome). */
importScripts('alerts.js?v=14');

const VERSION = 'meteo-v25';
const SHELL = ['./', 'index.html', 'alerts.js?v=14', 'chalet.js?v=2', 'jardin.js?v=1', 'lieux.js?v=3', 'vigilance.js?v=1', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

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
  // Fichiers de l'appli : réseau d'abord (mises à jour immédiates), cache si hors ligne ou si l'hébergeur répond par une erreur
  if (url.origin === self.location.origin) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const copy = r.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match(e.request, { ignoreSearch: true })).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  }
});

// Notification envoyée chaque soir par le serveur (Supabase) s'il y a quelque chose à signaler
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Météo Maison', { body: d.body || 'Nouvelle alerte météo', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: d.tag || 'meteo' }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./#meteo');
  }));
});
