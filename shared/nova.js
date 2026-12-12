/* Captain Nova sohbet analizleri: Captain Nova Konuşma Atölyesi yazar, veli ekranı ve Kelime Kâşifi okur.
   Kayıt Gulce.store "gulce.nova" (bulut eşitlemesi kapsar; veli cihazında ".veli" ekiyle ayrı ve yerel):
     { oturumlar: [{date, time, secs, ozet, zorlandigi[], hatalar[{soyledigi, dogrusu, aciklama}], iyiKullandigi[],
                    sonrakiSohbet[], seviye, tekrar[en],
                    sesli okumada ek olarak: tur: "okuma", hikaye, okuma {akicilik, takildigi[], veliOzeti, oran};
                    Nova ile Derslerde: tur: "ders", dersId, dersBaslik, konu, ders {anladigi[], zorlandigi[], dogruCevap, soruSayisi, veliOzeti}}],
                                                                    son 30 oturum, en yeni sonda (tur yoksa sohbet)
       kelimeler: [{id, en, tr, ex, eklendi, son, sayi}] }        "Nova'dan tekrar" grubu, en çok 40
   Tam sohbet dökümü hiçbir yerde saklanmaz; yalnız Worker'ın döndürdüğü analiz.
   Tarayıcıda window.GulceNova, Node'da module.exports (scripts/test-konusma.mjs, test-kelime.mjs). */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GulceNova = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var KEY = "gulce.nova", OTURUM_UST = 30, KELIME_UST = 40, HAFIZA_OTURUM = 3;
  var EN_RE = /^[A-Za-z][A-Za-z ' -]{0,39}$/;

  function dizi(v) { return Array.isArray(v) ? v : []; }
  function oku(v) {
    v = v && typeof v === "object" ? v : {};
    return { oturumlar: dizi(v.oturumlar).filter(function (o) { return o && o.date; }), kelimeler: dizi(v.kelimeler).filter(function (w) { return w && w.id && w.en; }) };
  }

  function kelimeId(en) {
    return "nova-" + String(en).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  /* Tekrar kelimelerini birleştirir: aynı kelime (büyük/küçük harf fark etmez) tekrar gelirse tek kayıt kalır,
     son tarihi ve sayısı güncellenir. */
  function kelimeleriBirlestir(kayit, yeni, bugun) {
    dizi(yeni).forEach(function (w) {
      if (!w || !EN_RE.test(String(w.en || "")) || !w.tr) return;
      var id = kelimeId(w.en), var_ = null;
      kayit.kelimeler.forEach(function (x) { if (x.id === id) var_ = x; });
      if (var_) {
        var_.son = bugun; var_.sayi = (var_.sayi || 1) + 1;
        if (!var_.ex && w.ex) var_.ex = w.ex;
      } else kayit.kelimeler.push({ id: id, en: String(w.en), tr: String(w.tr), ex: String(w.ex || ""), eklendi: bugun, son: bugun, sayi: 1 });
    });
    return kayit;
  }

  /* Ezberlenenler düşer: Kelime Kâşifi'nde 5. yörüngeye (yıldız) çıkan kelime listeden çıkar.
     Liste yine 40'ı aşarsa önce yüksek yörüngedekiler, sonra en eski görülenler çıkar.
     kelimeDurum: gulce.kelime kaydının words nesnesi. Dönüş: değişti mi. */
  function kelimeleriBuda(kayit, kelimeDurum) {
    var w = kelimeDurum || {}, once = kayit.kelimeler.length;
    var kutu = function (x) { return (w[x.id] && w[x.id].box) || 0; };
    kayit.kelimeler = kayit.kelimeler.filter(function (x) { return kutu(x) < 5; });
    if (kayit.kelimeler.length > KELIME_UST) {
      var sirali = kayit.kelimeler.slice().sort(function (a, b) { return (kutu(a) - kutu(b)) || String(b.son).localeCompare(String(a.son)); });
      var kalsin = {};
      sirali.slice(0, KELIME_UST).forEach(function (x) { kalsin[x.id] = true; });
      kayit.kelimeler = kayit.kelimeler.filter(function (x) { return kalsin[x.id]; });
    }
    return kayit.kelimeler.length !== once;
  }

  var AKICILIK = { akici: 1, gelisiyor: 1, zorlaniyor: 1 };
  /* Worker'ın analizini oturum olarak ekler. meta: {date, time, secs} ve sesli okumada {tur: "okuma", hikaye,
     okuma: {oran, takildigi}} (istemcinin hizalaması; eski Worker okuma alanı döndürmezse yalnız bu kalır).
     Son 30 oturum kalır. */
  function oturumEkle(kayit, analiz, meta, kelimeDurum) {
    var a = analiz || {};
    var o = {
      date: meta.date, time: meta.time || "", secs: Number(meta.secs) || 0,
      ozet: String(a.ozet || ""), zorlandigi: dizi(a.zorlandigi), hatalar: dizi(a.hatalar), iyiKullandigi: dizi(a.iyiKullandigi),
      sonrakiSohbet: dizi(a.sonrakiSohbet), seviye: a.seviye === "A2" ? "A2" : "A1",
      tekrar: dizi(a.tekrarKelimeleri).map(function (w) { return w && w.en; }).filter(Boolean)
    };
    if (meta.tur === "okuma") {
      var ao = a.okuma && typeof a.okuma === "object" ? a.okuma : {}, mo = meta.okuma || {};
      var oran = Number(mo.oran);
      o.tur = "okuma";
      o.hikaye = String(meta.hikaye || "");
      o.okuma = {
        akicilik: AKICILIK[ao.akicilik] ? ao.akicilik : "",
        takildigi: (dizi(ao.takildigi).length ? dizi(ao.takildigi) : dizi(mo.takildigi)).map(String).slice(0, 10),
        veliOzeti: String(ao.veliOzeti || ""),
        oran: isFinite(oran) && mo.oran != null ? Math.max(0, Math.min(1, oran)) : null
      };
    }
    if (meta.tur === "ders") {
      var ad_ = a.ders && typeof a.ders === "object" ? a.ders : {}, md = meta.ders || {};
      var soru = Math.max(0, Math.min(50, Math.round(Number(ad_.soruSayisi) || 0)));
      o.tur = "ders";
      o.dersId = String(md.id || ""); o.dersBaslik = String(md.baslik || ""); o.konu = md.konu === "science" ? "science" : "math";
      o.ders = { anladigi: dizi(ad_.anladigi).map(String).slice(0, 8), zorlandigi: dizi(ad_.zorlandigi).map(String).slice(0, 8),
        soruSayisi: soru, dogruCevap: Math.max(0, Math.min(soru, Math.round(Number(ad_.dogruCevap) || 0))), veliOzeti: String(ad_.veliOzeti || "") };
    }
    kayit.oturumlar.push(o);
    if (kayit.oturumlar.length > OTURUM_UST) kayit.oturumlar = kayit.oturumlar.slice(-OTURUM_UST);
    /* Ders terimleri Kelime Kâşifi'nde zaten ders grubunda (ders bitince açılır): "Nova'dan tekrar"a ikinci kez girmez */
    if (meta.tur !== "ders") kelimeleriBirlestir(kayit, a.tekrarKelimeleri, meta.date);
    kelimeleriBuda(kayit, kelimeDurum);
    return kayit;
  }

  /* Yeni sohbetin talimatı için: son 3 analizin Nova'ya notları ve zorlandıkları (tekrarsız) */
  function hafiza(kayit, n) {
    var son = oku(kayit).oturumlar.slice(-(n || HAFIZA_OTURUM));
    var notlar = [], zor = [], gor = {};
    son.forEach(function (o) {
      dizi(o.sonrakiSohbet).forEach(function (x) { if (x) notlar.push(String(x)); });
      dizi(o.zorlandigi).forEach(function (x) { var k = String(x).toLowerCase(); if (x && !gor[k]) { gor[k] = true; zor.push(String(x)); } });
    });
    return { notlar: notlar.slice(-9), zorlandigi: zor.slice(-12) };
  }

  function okumaMi(o) { return !!(o && o.tur === "okuma"); }
  function dersMi(o) { return !!(o && o.tur === "ders"); }
  /* Yalnız ders oturumlarının hafızası (Nova ile Dersler talimatı) */
  function dersHafizasi(kayit) { var k = oku(kayit); return hafiza({ oturumlar: k.oturumlar.filter(dersMi) }); }

  /* Veli ekranı: verilen günlerde en sık zorlanılanlar [{metin, sayi}] (çok görülen önce) */
  function sikZorlanan(kayit, gunler, ust) {
    var say = {}, ilk = {};
    oku(kayit).oturumlar.forEach(function (o) {
      if (gunler.indexOf(o.date) < 0) return;
      var bu = {};
      dizi(o.zorlandigi).forEach(function (x) {
        var k = String(x || "").toLowerCase().trim(); if (!k || bu[k]) return;
        bu[k] = true;
        say[k] = (say[k] || 0) + 1; if (!ilk[k]) ilk[k] = String(x).trim();
      });
    });
    return Object.keys(say).sort(function (a, b) { return (say[b] - say[a]) || a.localeCompare(b); })
      .slice(0, ust || 10).map(function (k) { return { metin: ilk[k], sayi: say[k] }; });
  }

  return { KEY: KEY, OTURUM_UST: OTURUM_UST, KELIME_UST: KELIME_UST, oku: oku, kelimeId: kelimeId, kelimeleriBirlestir: kelimeleriBirlestir,
    kelimeleriBuda: kelimeleriBuda, oturumEkle: oturumEkle, hafiza: hafiza, sikZorlanan: sikZorlanan, okumaMi: okumaMi, dersMi: dersMi, dersHafizasi: dersHafizasi };
});
