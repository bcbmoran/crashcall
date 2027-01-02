/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Service worker: lets CrashCall open and run cases offline.
   - Pages (HTML): network first, so people always get the latest version when online; the saved copy is used offline.
   - The site's own scripts and styles: their URLs carry ?v=…, so a saved copy is always the right version (cache first).
   - Google Fonts, the Firebase library and Wikimedia images: saved after first use.
   - Sign-in, progress saving (Firestore), the leaderboard and feedback are never cached: they need the internet.
   When you upload changes, bump VERSION below and update CORE to match the ?v= tags in index.html. */
const VERSION = 'cc-20270102c';
const CORE = [
  './',
  'index.html',
  'terms.html',
  'about.html',
  'educators.html',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
  'style.css?v=20261230i',
  'theme.css?v=20261230a',
  'procedures.css?v=20261228c',
  'bay3d.css?v=20261230e',
  'drugs.js?v=20261230i',
  'engine.js?v=20270102b',
  'ecg.js?v=20261111a',
  'capno.js?v=20261111a',
  'abp.js?v=20261111a',
  'monitor.js?v=20261228d',
  'audio.js?v=20261230h',
  'patient-data.js?v=20261222a',
  'patient-real.js?v=20270102c',
  'patient.js?v=20261230h',
  'bay3d-init.js?v=20261230h',
  'media.js?v=20261111a',
  'imaging.js?v=20261111a',
  'schematics.js?v=20261111a',
  'qrh.js?v=20261111a',
  'rcuk.js?v=20270102c',
  'scenarios.js?v=20261231a',
  'scenarios2.js?v=20261230h',
  'scenarios3.js?v=20261230h',
  'scenarios4.js?v=20261230h',
  'scenarios5.js?v=20261230h',
  'scenarios6.js?v=20261230h',
  'scenarios7.js?v=20261230g',
  'ga.js?v=20261111a',
  'theatre.js?v=20261111a',
  'scenarios8.js?v=20261229b',
  'scenarios9.js?v=20261111a',
  'scenarios10.js?v=20261230i',
  'scenarios11.js?v=20261230h',
  'scenarios12.js?v=20270102c',
  'tutorial.js?v=20261227a',
  'leaderboard.js?v=20261111a',
  'progress.js?v=20261222a',
  'cert.js?v=20261111a',
  'procedures.js?v=20261228c',
  'procedures-data.js?v=20261218a',
  'ews.js?v=20261228d',
  'guidelines.js?v=20261229b',
  'app.js?v=20261230i',
  'menus.js?v=20270102c',
  'finish.js?v=20270102c',
  'install.js?v=20261222a',
  'admin.js?v=20261111a',
  'firebase-config.js?v=20261111a',
  'account.js?v=20261111a',
];
const RUNTIME = 'cc-runtime';
const IMAGES = 'cc-images';
const MAX_IMAGES = 150;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = [VERSION, RUNTIME, IMAGES];
    for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

async function networkFirst(req) {
  const c = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res && res.ok) c.put(req, res.clone());
    return res;
  } catch (err) {
    return (await c.match(req, { ignoreSearch: true })) || (await c.match('index.html')) || Response.error();
  }
}
async function cacheFirst(req, name, max) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) {
    c.put(req, res.clone());
    if (max) c.keys().then((ks) => { if (ks.length > max) c.delete(ks[0]); });
  }
  return res;
}
async function staleWhileRevalidate(req) {
  const c = await caches.open(RUNTIME);
  const hit = await c.match(req);
  const net = fetch(req).then((res) => { if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') { e.respondWith(networkFirst(req)); return; }
  if (url.origin === self.location.origin) {
    if (url.search.includes('v=')) e.respondWith(cacheFirst(req, VERSION));
    else e.respondWith(networkFirst(req));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(staleWhileRevalidate(req)); return; }
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) { e.respondWith(cacheFirst(req, RUNTIME)); return; }
  if (url.hostname === 'upload.wikimedia.org') { e.respondWith(cacheFirst(req, IMAGES, MAX_IMAGES)); return; }
  // everything else (Firebase sign-in and database, leaderboard, links) goes straight to the network
});
