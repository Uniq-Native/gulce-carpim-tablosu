/* Hikâye atölyesi çizim deposu: IndexedDB ("gulce-hikaye", tablo "cizim"; anahtar "<kitap>/<sayfa>-<zaman>", değer WebP/JPEG dataURL).
   Çizimler localStorage'a sığmaz (5 MB, bütün modüller ortak) ve buluta gönderilmez: yalnız bu cihazda durur.
   Ad parametresiyle (?ad=) açılan başka çocukların ve veli cihazının çizimleri ayrı veritabanında (Gulce.NS eki).
   IndexedDB yoksa (gizli sekme gibi) bellekte tutulur: sayfa kapanınca çizim kaybolur, atölye yine çalışır.
   window.GulceHikayeDepo: al(anahtar) → Promise<dataURL|null>, koy(anahtar, veri), sil(anahtar), kalici() → boolean */
(function (root) {
  "use strict";
  var AD = "gulce-hikaye" + ((root.Gulce && root.Gulce.NS) || ""), TABLO = "cizim";
  var bellek = {}, dbSoz = null, kalici = !!root.indexedDB;

  function db() {
    if (dbSoz) return dbSoz;
    dbSoz = new Promise(function (coz, red) {
      if (!root.indexedDB) { red(new Error("idb yok")); return; }
      var r;
      try { r = root.indexedDB.open(AD, 1); } catch (e) { red(e); return; }
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains(TABLO)) r.result.createObjectStore(TABLO); };
      r.onsuccess = function () { coz(r.result); };
      r.onerror = function () { red(r.error); };
    }).catch(function (e) { kalici = false; throw e; });
    return dbSoz;
  }
  function islem(kip, fn) {
    return db().then(function (d) {
      return new Promise(function (coz, red) {
        var t = d.transaction(TABLO, kip), s = t.objectStore(TABLO), q = fn(s);
        t.oncomplete = function () { coz(q && q.result); };
        t.onerror = t.onabort = function () { red(t.error); };
      });
    });
  }
  root.GulceHikayeDepo = {
    al: function (k) {
      return islem("readonly", function (s) { return s.get(k); }).then(function (v) { return v || bellek[k] || null; }, function () { return bellek[k] || null; });
    },
    koy: function (k, v) {
      bellek[k] = v;
      return islem("readwrite", function (s) { s.put(v, k); }).then(function () { delete bellek[k]; return true; }, function () { return false; });
    },
    sil: function (k) {
      delete bellek[k];
      return islem("readwrite", function (s) { s.delete(k); }).then(function () { return true; }, function () { return false; });
    },
    kalici: function () { return kalici; }
  };
})(window);
