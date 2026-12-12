/* Günün bilgisi (ana sayfa): content/bilgi.json'daki bilgiler konulara göre karıştırılmış sabit bir sırada gösterilir.
   Sıra: her adımda, bir önceki bilginin konusundan farklı ve en çok bilgisi kalan konu seçilir (eşitlikte konular
   listesindeki sıra). Böylece aynı konu arka arkaya gelmez; sıra her gün aynıdır, gün değişince bir sonraki bilgiye geçilir.
   "Bir tane daha" sıradaki bilgiyi gösterir; sıranın sonundan başa dönerken de konu tekrarı atlanır.
   Tarayıcıda window.GulceBilgi, Node'da module.exports (scripts/test-bilgi.mjs). */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GulceBilgi = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* data: {konular: [ad], facts: [{konu, text}]} → karıştırılmış facts dizisi */
  function sirala(data) {
    var facts = (data && data.facts) || [], sira = (data && data.konular) || [];
    var kuyruk = {}, adlar = [];
    facts.forEach(function (f) {
      if (!f || !f.text) return;
      var k = f.konu || "";
      if (!kuyruk[k]) { kuyruk[k] = []; adlar.push(k); }
      kuyruk[k].push(f);
    });
    adlar.sort(function (a, b) {
      var ia = sira.indexOf(a), ib = sira.indexOf(b);
      return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib);
    });
    var out = [], onceki = null;
    for (;;) {
      var sec = null;
      adlar.forEach(function (k) {
        if (!kuyruk[k].length || k === onceki) return;
        if (!sec || kuyruk[k].length > kuyruk[sec].length) sec = k;
      });
      if (!sec) { /* yalnız önceki konu kaldıysa onu da ekle (tek konulu içerikte kaçınılmaz) */
        if (onceki && kuyruk[onceki] && kuyruk[onceki].length) sec = onceki; else break;
      }
      out.push(kuyruk[sec].shift());
      onceki = sec;
    }
    return out;
  }

  /* Gün numarası (yerel tarih, UTC'ye göre gün sayısı) */
  function gunNo(d) { d = d || new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  /* Bugünün sıradaki bilgisi: dizin */
  function gunun(liste, d) { return liste.length ? gunNo(d) % liste.length : -1; }
  /* "Bir tane daha": i'den sonraki, konusu i'ninkinden farklı ilk bilgi */
  function sonraki(liste, i) {
    var n = liste.length; if (!n) return -1;
    for (var a = 1; a <= n; a++) {
      var j = (i + a) % n;
      if (!liste[i] || liste[j].konu !== liste[i].konu) return j;
    }
    return (i + 1) % n;
  }

  return { sirala: sirala, gunNo: gunNo, gunun: gunun, sonraki: sonraki };
});
