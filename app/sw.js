/* Offline-Zwischenspeicher, wenn der Planer über eine Internetadresse (https) geöffnet wird.
   Beim lokalen Öffnen (Doppelklick auf die Datei) wird er nicht benötigt. */
importScripts('js/version.js');
const CACHE = 'ffk-' + self.FFK.VERSION;
const FILES = ["icon.png", "icon.svg", "index.html", "js/advisor.js", "js/api.js", "js/app.js", "js/crops.js", "js/data.js", "js/demo.js", "js/geo.js", "js/gloez.js", "js/grassland.js", "js/persist.js", "js/planner.js", "js/regions.js", "js/rescue.js", "js/store.js", "js/util.js", "js/version.js", "js/workload.js", "manifest.webmanifest", "vendor/leaflet-draw/images/layers-2x.png", "vendor/leaflet-draw/images/layers.png", "vendor/leaflet-draw/images/marker-icon-2x.png", "vendor/leaflet-draw/images/marker-icon.png", "vendor/leaflet-draw/images/marker-shadow.png", "vendor/leaflet-draw/images/spritesheet-2x.png", "vendor/leaflet-draw/images/spritesheet.png", "vendor/leaflet-draw/images/spritesheet.svg", "vendor/leaflet-draw/leaflet.draw.css", "vendor/leaflet-draw/leaflet.draw.js", "vendor/leaflet/images/layers-2x.png", "vendor/leaflet/images/layers.png", "vendor/leaflet/images/marker-icon-2x.png", "vendor/leaflet/images/marker-icon.png", "vendor/leaflet/images/marker-shadow.png", "vendor/leaflet/leaflet.css", "vendor/leaflet/leaflet.js", "vendor/proj4/proj4.js", "vendor/shpjs/shp.min.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./'].concat(FILES))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  /* Zuerst aus dem Netz (damit Updates sofort ankommen), ohne Verbindung aus dem Zwischenspeicher. */
  e.respondWith(fetch(e.request).then(r => {
    if (r && r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
