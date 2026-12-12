/* Gülce sayfası service worker.
   - Uygulama dosyaları: önce önbellek, arkada tazele (offline açılır, güncelleme bir sonraki açılışta gelir).
   - İçerik (modules.json, <modül>/content/<ad>.json, shared/bulut-ayar.js): önce ağ, olmazsa önbellek (yeni dersler hemen görünsün).
   Dosya eklenince/değişince VERSION artırılır. Kurulum ve arka plan tazeleme tarayıcı HTTP önbelleğini atlar,
   yoksa yeni sürüm eski dosyayı önbelleğe alabilir.
   Konuşma Kapsülü: Worker (workers.dev: token, süre sayacı, durum, ayar, sohbet analizi) ve Gemini Live (WebSocket)
   başka kökendir; aşağıdaki fetch dinleyicisi başka kökenli ve GET olmayan istekleri hiç ele almaz, önbelleğe asla girmezler.
   Okuma köşesindeki "Nova ile sesli oku" aynı konusma/ dosyalarını (canli.js, talimat.js, oturum.js, ses-worklet.js) kullanır. */
var VERSION = "gulce-v29";
var SHELL = [
  "./", "index.html", "modules.json", "content/uzay.json", "manifest.webmanifest", "shared/gulce.js", "shared/mic.js", "shared/ui.css", "shared/bulut.js", "shared/bulut-ayar.js", "shared/guncelle.js", "shared/nova.js",
  "icons/icon-192.png", "icons/icon-512.png",
  "img/moduller/carpim.webp", "img/moduller/bolme.webp", "img/moduller/ingilizce.webp", "img/moduller/okuma.webp", "img/moduller/hikaye.webp", "img/moduller/fen.webp", "img/moduller/ses.svg",
  "carpim/", "carpim/index.html",
  "ingilizce/", "ingilizce/index.html", "ingilizce/app.js", "ingilizce/style.css", "ingilizce/content/index.json",
  "bolme/", "bolme/index.html", "bolme/app.js", "bolme/logic.js", "bolme/style.css",
  "veli/", "veli/index.html", "veli/app.js", "veli/hafta.js",
  "kelime/", "kelime/index.html", "kelime/app.js", "kelime/logic.js", "kelime/style.css", "kelime/content/kelimeler.json",
  "ses/", "ses/index.html", "ses/app.js", "ses/logic.js", "ses/style.css", "ses/content/dolch.json", "ses/content/phonics.json",
  "bilsem/", "bilsem/index.html", "bilsem/app.js", "bilsem/logic.js", "bilsem/style.css",
  "okuma/", "okuma/index.html", "okuma/app.js", "okuma/hizala.js", "okuma/style.css", "okuma/content/hikayeler.json",
  "konusma/", "konusma/index.html", "konusma/app.js", "konusma/canli.js", "konusma/talimat.js", "konusma/oturum.js", "konusma/ses-worklet.js", "konusma/style.css"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: "reload" }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* Ses öğesi "Range" ister (Safari 206 bekler): önbellekteki tam dosyadan istenen parçayı ver. */
function partial(res, range) {
  return res.arrayBuffer().then(function (buf) {
    var m = /bytes=(\d*)-(\d*)/.exec(range) || [], size = buf.byteLength;
    var start = m[1] ? +m[1] : (m[2] ? Math.max(0, size - m[2]) : 0);
    var end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (start >= size) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
    return new Response(buf.slice(start, end + 1), { status: 206, headers: {
      "Content-Type": res.headers.get("Content-Type") || "audio/mpeg", "Content-Range": "bytes " + start + "-" + end + "/" + size,
      "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" } });
  });
}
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
  /* Okuma köşesi resim ve sesleri değişmez ve kurulumda indirilmez (SHELL'de yok, yalnız hikayeler.json var):
     önbellekte varsa ağa hiç gidilmez, yoksa ilk açılışta tam dosya (206 değil) önbelleğe girer.
     Böylece bir kez açılan hikâye internetsiz de okunur. */
  if (/\/okuma\/content\/.+\.(webp|mp3)$/.test(path)) {
    var range = req.headers.get("range");
    e.respondWith(caches.match(req.url).then(function (hit) {
      return hit || fetch(req.url).then(function (res) {
        if (res.status === 200) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req.url, copy); }); }
        return res;
      });
    }).then(function (res) { return range && res.status === 200 ? partial(res, range) : res; }));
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
