/* Gülce sayfası service worker.
   - Uygulama dosyaları: önce önbellek, arkada tazele (offline açılır, güncelleme bir sonraki açılışta gelir).
   - İçerik (modules.json, */content/*.json, shared/bulut-ayar.js): önce ağ, olmazsa önbellek (yeni dersler hemen görünsün).
   Dosya eklenince/değişince VERSION artırılır. Kurulum ve arka plan tazeleme tarayıcı HTTP önbelleğini atlar,
   yoksa yeni sürüm eski dosyayı önbelleğe alabilir. */
var VERSION = "gulce-v11";
var SHELL = [
  "./", "index.html", "modules.json", "content/uzay.json", "manifest.webmanifest", "shared/gulce.js", "shared/mic.js", "shared/ui.css", "shared/bulut.js", "shared/bulut-ayar.js",
  "icons/icon-192.png", "icons/icon-512.png",
  "img/moduller/carpim.webp", "img/moduller/bolme.webp", "img/moduller/ingilizce.webp", "img/moduller/okuma.webp", "img/moduller/hikaye.webp", "img/moduller/fen.webp",
  "carpim/", "carpim/index.html",
  "ingilizce/", "ingilizce/index.html", "ingilizce/app.js", "ingilizce/style.css", "ingilizce/content/index.json",
  "bolme/", "bolme/index.html", "bolme/app.js", "bolme/logic.js", "bolme/style.css",
  "veli/", "veli/index.html", "veli/app.js",
  "kelime/", "kelime/index.html", "kelime/app.js", "kelime/logic.js", "kelime/style.css", "kelime/content/kelimeler.json",
  "bilsem/", "bilsem/index.html", "bilsem/app.js", "bilsem/logic.js", "bilsem/style.css"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: "reload" }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  var path = new URL(req.url).pathname;
  var isContent = /\/content\/[^/]+\.json$/.test(path) || /\/modules\.json$/.test(path) || /\/shared\/bulut-ayar\.js$/.test(path);
  if (isContent) {
    e.respondWith(fetch(req.url, { cache: "no-cache" }).then(function (res) {
      if (!res.ok) return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || res; });
      var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
    var net = fetch(req.url, { cache: "no-cache" }).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
