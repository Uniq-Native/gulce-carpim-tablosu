/* Gülce sayfası ortak yardımcıları (ana sayfa ve İngilizce modülü).
   Çarpım Makinesi kendi içinde aynı kuralları uygular: ?ad= ile isim,
   Gülce dışındaki isimler için anahtar soneki, localStorage.
   shared/bulut.js yüklüyse her değişiklik buluta da yazılır. */
(function (global) {
  "use strict";
  var DEFAULT_KID = "Gülce";

  var KID = (function () {
    var raw = "";
    try {
      var m = /[?&](?:ad|isim)=([^&]*)/.exec(location.search || "");
      if (m) raw = decodeURIComponent(m[1].replace(/\+/g, " "));
    } catch (e) { raw = ""; }
    raw = raw.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü \-]/g, "").replace(/\s+/g, " ").trim();
    raw = raw.slice(0, 16).replace(/[\s\-]+$/, "");
    if (!raw) return DEFAULT_KID;
    return raw.toLocaleLowerCase("tr-TR").replace(/(^|[\s\-])(.)/g, function (m, sep, ch) {
      return sep + ch.toLocaleUpperCase("tr-TR");
    });
  })();

  /* Türkçe tamlayan eki: Gülce'nin, Mira'nın, Zeynep'in, Öykü'nün */
  function genitive(name) {
    var VOW = "aeıioöuü", BACK = "aıou", ROUND = "oöuü";
    var s = name.toLocaleLowerCase("tr-TR"), last = "", i;
    for (i = s.length - 1; i >= 0; i--) {
      if (VOW.indexOf(s.charAt(i)) >= 0) { last = s.charAt(i); break; }
    }
    if (!last) return name + "'in";
    var back = BACK.indexOf(last) >= 0, rnd = ROUND.indexOf(last) >= 0;
    var suf = rnd ? (back ? "un" : "ün") : (back ? "ın" : "in");
    var tail = VOW.indexOf(s.charAt(s.length - 1)) >= 0 ? "n" : "";
    return name + "'" + tail + suf;
  }

  /* Veli cihazında (shared/bulut.js) Gülce'nin anahtarları ".veli" ekiyle ayrılır */
  var NS = (function () {
    if (KID === DEFAULT_KID) return global.GulceBulut && global.GulceBulut.profile() === "veli" ? ".veli" : "";
    var map = { "ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u" };
    var s = KID.toLocaleLowerCase("tr-TR").replace(/[çğıöşü]/g, function (c) { return map[c]; });
    return "." + (s.replace(/[^a-z0-9]/g, "") || "x");
  })();

  var memory = {};
  var store = {
    get: function (k, d) {
      k += NS;
      try {
        var v = localStorage.getItem(k);
        return v === null ? (k in memory ? memory[k] : d) : JSON.parse(v);
      } catch (e) { return k in memory ? memory[k] : d; }
    },
    set: function (k, v) {
      k += NS;
      memory[k] = v;
      var raw = JSON.stringify(v), old = null;
      try { old = localStorage.getItem(k); localStorage.setItem(k, raw); } catch (e) {}
      if (old !== raw && global.GulceBulut) global.GulceBulut.changed(k);
    }
  };

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function dayKey(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function today() { return dayKey(new Date()); }

  /* sessions: [{date:"YYYY-MM-DD", ...}] → kaç gün üst üste.
     Bugün yapılmadıysa dünden geriye bakar (seri bozulmuş sayılmaz). */
  function dayStreak(sessions) {
    var days = {};
    (sessions || []).forEach(function (s) { days[s.date] = true; });
    var d = new Date(), n = 0;
    if (!days[dayKey(d)]) d.setDate(d.getDate() - 1);
    while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function doneOn(sessions, date) {
    return (sessions || []).some(function (s) { return s.date === date; });
  }

  /* Adres sonuna ?ad= ekler (Gülce için eklemez) */
  function withKid(href) {
    if (KID === DEFAULT_KID) return href;
    return href + (href.indexOf("?") >= 0 ? "&" : "?") + "ad=" + encodeURIComponent(KID);
  }

  /* Servis çalışanı + kendiliğinden güncelleme: mantık shared/guncelle.js'te (çarpım da onu kullanır).
     path "sw.js" ya da "../sw.js"; guncelle.js aynı kökün shared/ klasöründen yüklenir. */
  function registerSW(path) {
    if (!("serviceWorker" in navigator)) return;
    if (global.GulceGuncelle) { global.GulceGuncelle(path); return; }
    var s = document.createElement("script");
    s.src = path.replace(/sw\.js$/, "shared/guncelle.js");
    s.onload = function () { if (global.GulceGuncelle) global.GulceGuncelle(path); };
    s.onerror = function () { addEventListener("load", function () { navigator.serviceWorker.register(path).catch(function () {}); }); };
    document.head.appendChild(s);
  }

  /* Türkçe kısa söz (ör. isim) İngilizce cümlenin ardından Türkçe sesle okunur; sırayı bozmaz, önceki sesi kesmez. */
  function sayTr(text) {
    if (!("speechSynthesis" in global) || !text) return;
    try {
      var u = new SpeechSynthesisUtterance(text);
      var tr = (speechSynthesis.getVoices() || []).filter(function (v) { return /^tr/i.test(v.lang); });
      u.lang = "tr-TR"; if (tr[0]) u.voice = tr[0]; u.rate = 0.95;
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  global.Gulce = {
    DEFAULT_KID: DEFAULT_KID, KID: KID, KIDS: genitive(KID), NS: NS,
    store: store, dayKey: dayKey, today: today, dayStreak: dayStreak,
    doneOn: doneOn, withKid: withKid, registerSW: registerSW, sayTr: sayTr
  };
})(window);
