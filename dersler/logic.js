/* Nova ile Dersler: saf mantık (ağ ve DOM yok). Ders sayfası, Kelime Kâşifi ve veli ekranı kullanır.
   Kayıt Gulce.store "gulce.dersler" (bulut eşitlemesi kapsar):
     { sessions: [{date, time, t, ders, konu, secs, tamam, hedef, hedefSayisi, dogru, soru}],   son 200 oturum
       dersler: { <ders id>: { tamam, tarih, ilk, sayi, dogru, soru, yildiz } },               biten dersler
       sekme: "math" | "science" }
   Bir ders "tamam" sayılır: Nova ders_bitti aracını çağırınca ya da bütün hedefler işaretlenince.
   Yıldız (1-3): bitirmek 1, bütün hedefler +1, analizde doğru/soru en az %70 +1; dersin en iyisi kalır.
   Araçlar (Gemini Live function calling, NON_BLOCKING, yanıt SILENT): terimi_goster({en}), hedef_tamam({index}: 1'den),
   ders_bitti(). aracIsle çift tetiklemeyi süzer: aynı terim art arda, işaretli hedef, ikinci ders_bitti etki üretmez.
   Kelime Kâşifi: kelimeler.json'daki "nova-ders" grupları yalnız dersi bitince açılır (kelimeKilidi).
   Tarayıcıda window.GulceDersler, Node'da module.exports (scripts/test-dersler.mjs). */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GulceDersler = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var KEY = "gulce.dersler", OTURUM_UST = 200;
  var TERIM = "terimi_goster", HEDEF = "hedef_tamam", BITTI = "ders_bitti";
  var KONULAR = ["math", "science"];

  function obj(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  function dizi(v) { return Array.isArray(v) ? v : []; }
  function sayi(v) { var n = Number(v); return isFinite(n) && n > 0 ? Math.round(n) : 0; }

  function oku(v) {
    v = obj(v);
    var d = obj(v.dersler), temiz = {};
    Object.keys(d).forEach(function (k) { if (d[k] && typeof d[k] === "object") temiz[k] = d[k]; });
    return { sessions: dizi(v.sessions).filter(function (s) { return s && s.date && s.ders; }), dersler: temiz,
      sekme: v.sekme === "science" ? "science" : "math" };
  }
  function bittiMi(kayit, id) { var x = obj(kayit).dersler; return !!(x && x[id] && x[id].tamam); }

  /* Kelime Kâşifi: bitmemiş dersin "nova-ders" grubu kitaplığa girmez. kayit: gulce.dersler (ham olabilir). */
  function kelimeKilidi(bank, kayit) {
    var k = oku(kayit);
    var out = {}; Object.keys(obj(bank)).forEach(function (x) { out[x] = bank[x]; });
    out.groups = dizi(obj(bank).groups).filter(function (g) { return !g || g.source !== "nova-ders" || bittiMi(k, g.ders); });
    return out;
  }

  /* Konu başına {tamam, toplam} */
  function ilerleme(lessons, kayit) {
    var k = oku(kayit), out = {};
    KONULAR.forEach(function (x) { out[x] = { tamam: 0, toplam: 0 }; });
    dizi(lessons).forEach(function (d) {
      if (!out[d.konu]) return;
      out[d.konu].toplam++;
      if (bittiMi(k, d.id)) out[d.konu].tamam++;
    });
    return out;
  }

  /* Sıradaki ders: en az ders bitirilen konudan (eşitse son çalışılmayan konu, o da yoksa math), o konunun ilk
     bitmemiş dersi. Hepsi bittiyse en az yıldızlı, eşitse en eski tarihli ders. */
  function siradaki(lessons, kayit) {
    var k = oku(kayit), il = ilerleme(lessons, k);
    var acik = function (konu) { return il[konu].toplam > il[konu].tamam; };
    var konular = KONULAR.filter(acik);
    if (konular.length) {
      var son = k.sessions.length ? k.sessions[k.sessions.length - 1].konu : null;
      konular.sort(function (a, b) {
        return (il[a].tamam - il[b].tamam) || ((a === son) - (b === son)) || (KONULAR.indexOf(a) - KONULAR.indexOf(b));
      });
      var konu = konular[0];
      return dizi(lessons).filter(function (d) { return d.konu === konu && !bittiMi(k, d.id); })[0] || null;
    }
    var hepsi = dizi(lessons).slice();
    hepsi.sort(function (a, b) {
      var x = k.dersler[a.id] || {}, y = k.dersler[b.id] || {};
      return (sayi(x.yildiz) - sayi(y.yildiz)) || String(x.tarih || "").localeCompare(String(y.tarih || ""));
    });
    return hepsi[0] || null;
  }

  /* ---------------- canlı ders durumu ve araçlar ---------------- */
  function yeniDurum(ders) {
    return { terim: -1, gorulen: {}, hedefler: dizi(ders && ders.hedefler).map(function () { return false; }), bitti: false };
  }
  function norm(s) { return String(s == null ? "" : s).toLowerCase().replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim(); }
  function terimBul(ders, en) {
    var t = dizi(ders && ders.terimler), n = norm(en), i;
    if (!n) return -1;
    for (i = 0; i < t.length; i++) if (norm(t[i].en) === n) return i;
    /* "the product", "products" gibi küçük farklar */
    for (i = 0; i < t.length; i++) { var m = norm(t[i].en); if (n === m + "s" || n.slice(-m.length - 1) === " " + m || n === m.replace(/s$/, "")) return i; }
    return -1;
  }
  /* a: {ad, args}. Dönüş {yanit (toolResponse içeriği), etki: null | {tur: "terim"|"hedef"|"bitti", index}} */
  var SESSIZ = function () { return { result: "ok", scheduling: "SILENT" }; };
  function aracIsle(durum, ders, a) {
    var ad = a && a.ad, args = obj(a && a.args), etki = null;
    if (!durum) return { yanit: SESSIZ(), etki: null };
    if (ad === TERIM) {
      var i = terimBul(ders, args.en);
      if (i < 0) return { yanit: { result: "Unknown term. Use one of the lesson terms.", scheduling: "SILENT" }, etki: null };
      if (durum.terim !== i) { durum.terim = i; etki = { tur: "terim", index: i }; }
      durum.gorulen[i] = true;
    } else if (ad === HEDEF) {
      var n = Math.round(Number(args.index));
      if (!isFinite(n) || n < 1 || n > durum.hedefler.length) return { yanit: { result: "Unknown goal number.", scheduling: "SILENT" }, etki: null };
      if (!durum.hedefler[n - 1]) { durum.hedefler[n - 1] = true; etki = { tur: "hedef", index: n - 1 }; }
    } else if (ad === BITTI) {
      if (!durum.bitti) { durum.bitti = true; etki = { tur: "bitti" }; }
    }
    return { yanit: SESSIZ(), etki: etki };
  }
  function hedefSay(durum) { return dizi(durum && durum.hedefler).filter(Boolean).length; }
  function tamamMi(durum) { return !!(durum && (durum.bitti || (durum.hedefler.length && hedefSay(durum) === durum.hedefler.length))); }

  function yildiz(hedef, hedefSayisi, dogru, soru) {
    var y = 1;
    if (hedefSayisi && hedef >= hedefSayisi) y++;
    if (soru > 0 && dogru / soru >= 0.7) y++;
    return y;
  }

  /* Oturum bitince: kayda oturum eklenir, ders tamamsa ders kaydı güncellenir. meta: {date, time, secs}.
     Dönüş: eklenen oturum (t alanı analiz gelince bulmak için). */
  function oturumKaydet(kayit, ders, durum, meta) {
    var hedef = hedefSay(durum), hs = durum.hedefler.length, tamam = tamamMi(durum);
    var o = { date: meta.date, time: meta.time || "", t: meta.t || Date.now(), ders: ders.id, konu: ders.konu, secs: sayi(meta.secs),
      tamam: tamam, hedef: hedef, hedefSayisi: hs, dogru: 0, soru: 0 };
    kayit.sessions.push(o);
    if (kayit.sessions.length > OTURUM_UST) kayit.sessions = kayit.sessions.slice(-OTURUM_UST);
    if (tamam) {
      var d = kayit.dersler[ders.id] || (kayit.dersler[ders.id] = { tamam: true, ilk: meta.date, sayi: 0, dogru: 0, soru: 0, yildiz: 0 });
      d.tamam = true; d.tarih = meta.date; if (!d.ilk) d.ilk = meta.date;
      d.sayi = sayi(d.sayi) + 1;
      d.yildiz = Math.max(sayi(d.yildiz), yildiz(hedef, hs, 0, 0));
    }
    return o;
  }

  /* Analiz gelince (Worker /analiz, tur "ders"): oturumun ve dersin doğru/soru sayısı, yıldız */
  function analizIsle(kayit, t, analiz) {
    var a = obj(obj(analiz).ders), o = null;
    kayit.sessions.forEach(function (s) { if (s.t === t) o = s; });
    if (!o || !a) return null;
    var soru = Math.min(50, sayi(a.soruSayisi)), dogru = Math.min(soru, sayi(a.dogruCevap));
    o.dogru = dogru; o.soru = soru;
    var d = kayit.dersler[o.ders];
    if (o.tamam && d) {
      d.dogru = dogru; d.soru = soru;
      d.yildiz = Math.max(sayi(d.yildiz), yildiz(o.hedef, o.hedefSayisi, dogru, soru));
    }
    return o;
  }

  return { KEY: KEY, TERIM: TERIM, HEDEF: HEDEF, BITTI: BITTI, KONULAR: KONULAR, oku: oku, bittiMi: bittiMi, kelimeKilidi: kelimeKilidi,
    ilerleme: ilerleme, siradaki: siradaki, yeniDurum: yeniDurum, terimBul: terimBul, aracIsle: aracIsle, hedefSay: hedefSay, tamamMi: tamamMi,
    yildiz: yildiz, oturumKaydet: oturumKaydet, analizIsle: analizIsle };
});
