// Network-first with cache fallback: updates arrive automatically, and the app still opens offline.
const CACHE = 'ut-v6';
const FILES = ['./', 'index.html', 'manifest.json', 'css/style.css', 'js/app.js', 'js/storage.js', 'js/dom.js', 'js/timetable.js', 'js/assistant.js', 'js/dashboard.js', 'js/reminders.js', 'js/courses.js', 'js/import-export.js', 'js/catalog.js', 'js/ui.js', 'js/feel.js', 'js/admin.js', 'js/clubs.js', 'js/coach.js', 'js/wellness.js', 'js/wellness-ui.js', 'data/clubs.json', 'data/catalog.json', 'assets/icons/icon.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); } return r; }).catch(() => caches.match(e.request)));
});
