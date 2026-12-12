/* Okuma köşesi, Nova ile sesli okuma: sayfa metniyle Gülce'nin okuduğunun (Gemini Live giriş transkripsiyonu) hizalanması.
   Saf işlevler; tarayıcıda window.GulceHizala, Node'da module.exports (scripts/test-okuma.mjs).
   - Ses tanıma (ASR) kusurlarına hoşgörülü: büyük/küçük harf, noktalama, aksan yok sayılır; kısaltmalar (don't = do not,
     Mr = mister), rakamlar (3 = three, 21 = twenty one) ve sondaki -s farkı (cat/cats) eşleşir.
   - Hizalama en uzun ortak alt dizi (LCS): araya giren, tekrar edilen kelimeler eşleşmeyi bozmaz.
   - Kelime durumu: "okundu" (yeşil), "atlandi" (okunan bir kelimeden önce gelip okunmayan, turuncu), "yardim" (Nova'nın tek
     başına söyleyip düzelttiği kelime, turuncu), "bekliyor" (henüz sırası gelmedi; sayfa bitince "atlandi" olur), "bos" (yalnız
     noktalama). */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GulceHizala = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var TRANSKRIPT_UST = 800;   /* hizalamaya giren en çok anahtar (son okunanlar) */
  var NOVA_TUR_UST = 10;      /* yardım sayılan Nova turu en çok bu kadar kelime */
  var UYGUN_EN_COK = 150;     /* sesli okumaya uygun sayfa en çok bu kadar kelime */

  var KISALTMA = { mr: "mister", mrs: "missus", ms: "miss", dr: "doctor", ok: "okay", mom: "mum", mommy: "mummy",
    color: "colour", favorite: "favourite", gray: "grey", til: "until", cos: "because", cuz: "because" };
  var OZNE_S = { it: 1, he: 1, she: 1, that: 1, what: 1, there: 1, here: 1, who: 1, where: 1, how: 1, when: 1 };
  var BIRLER = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  var ONLAR = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  /* Nova'nın övgü ve yönlendirme kelimeleri ile çok sık kelimeler: tek başına söylenmedikçe "yardım" sayılmaz */
  var SIK = {};
  ("a an the and or but so to of in on at for with is am are was were be it i you he she we they my your her his " +
   "this that yes no oh wow great good well done job nice super amazing wonderful lovely brilliant excellent " +
   "reading read page next turn try again say listen listening let us now keep going perfect correct right word gulce").split(" ")
    .forEach(function (w) { SIK[w] = 1; });

  function sayiYazi(n) {
    if (n < 20) return BIRLER[n];
    if (n < 100) return ONLAR[Math.floor(n / 10)] + (n % 10 ? " " + BIRLER[n % 10] : "");
    if (n < 1000) return BIRLER[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + sayiYazi(n % 100) : "");
    if (n < 10000) return BIRLER[Math.floor(n / 1000)] + " thousand" + (n % 1000 ? " " + sayiYazi(n % 1000) : "");
    return String(n);
  }

  /* Bir yazı parçası (bir kelime) → karşılaştırma anahtarları (0, 1 ya da daha çok) */
  function anahtarlar(tok) {
    var s = String(tok || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/[‘’ʼ`´]/g, "'").replace(/(\d),(?=\d{3}\b)/g, "$1");
    var out = [];
    s.split(/[-–—\/]+/).forEach(function (p) {
      p = p.replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "").replace(/^'+|'+$/g, "");
      if (!p) return;
      var m;
      if (/^\d+$/.test(p)) { sayiYazi(Number(p)).split(" ").forEach(function (x) { out.push(x); }); return; }
      if ((m = /^(\d+)(st|nd|rd|th)$/.exec(p))) { out.push(p); return; }
      if (p === "can't" || p === "cannot") { out.push("can", "not"); return; }
      if (p === "won't") { out.push("will", "not"); return; }
      if (p === "let's") { out.push("let", "us"); return; }
      if ((m = /^(.+)n't$/.exec(p))) { out.push(m[1], "not"); return; }
      if ((m = /^(.+)'(m|re|ve|ll|d)$/.exec(p))) { out.push(m[1], { m: "am", re: "are", ve: "have", ll: "will", d: "would" }[m[2]]); return; }
      if ((m = /^(.+)'s$/.exec(p))) { if (OZNE_S[m[1]]) out.push(m[1], "is"); else out.push(m[1]); return; }
      p = p.replace(/'/g, "");
      if (!p) return;
      out.push(KISALTMA[p] || p);
    });
    return out.map(kok);
  }
  /* Sondaki -s farkı (cat/cats, Tom's/Toms) eşleşsin: anahtar her iki yanda aynı biçimde kısalır */
  function kok(w) { return w.length > 3 && /s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w; }

  /* Sayfa metni → görünür parçalar: [{yazi, ayrac}] (ayrac: boşluk/satır sonu, aynen yazılır) */
  function parcala(metin) {
    return String(metin || "").split(/(\s+)/).filter(function (x) { return x !== ""; })
      .map(function (x) { return { yazi: x, ayrac: /^\s+$/.test(x) }; });
  }
  function metinAnahtarlari(metin) {
    var out = [];
    String(metin || "").split(/\s+/).forEach(function (t) { anahtarlar(t).forEach(function (k) { out.push(k); }); });
    return out;
  }

  function kelimeSayisi(metin) { return parcala(metin).filter(function (p) { return !p.ayrac && anahtarlar(p.yazi).length; }).length; }
  /* Sesli okumaya uygun sayfa: okunacak kelimesi olan, çok uzun olmayan */
  function uygun(sayfa) {
    var n = kelimeSayisi(sayfa && sayfa.text);
    return n > 0 && n <= UYGUN_EN_COK;
  }

  /* LCS: a ve b anahtar dizileri; dönüş a'nın her öğesi eşleşti mi */
  function lcs(a, b) {
    var n = a.length, m = b.length, i, j;
    var L = new Array(n + 1);
    for (i = 0; i <= n; i++) L[i] = new Uint16Array(m + 1);
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--)
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    var es = new Array(n);
    for (i = 0; i < n; i++) es[i] = false;
    i = 0; j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { es[i] = true; i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) i++;
      else j++;
    }
    return es;
  }

  /* Nova'nın kısa turlarında tek başına söylediği sayfa kelimeleri (düzeltme / yardım). turlar: [metin] */
  function yardimKelimeleri(turlar, metin) {
    var sayfa = {}, out = [], gor = {};
    metinAnahtarlari(metin).forEach(function (k) { sayfa[k] = 1; });
    (turlar || []).forEach(function (t) {
      var k = metinAnahtarlari(t).filter(function (x) { return x !== "gulce"; });
      if (!k.length || k.length > NOVA_TUR_UST) return;
      k.forEach(function (x) {
        if (!sayfa[x] || gor[x] || (SIK[x] && k.length > 1)) return;
        gor[x] = 1; out.push(x);
      });
    });
    return out;
  }

  /* metin: sayfa metni, okunan: Gülce'nin bu sayfadaki transkripsiyonu, o: {yardim: [anahtar], bitti: sayfa geçildi mi}
     Dönüş: {kelimeler: [{yazi, durum}] (parcala'nın ayraç olmayan parçaları sırasıyla), okunan, toplam, oran,
             atlanan: [yazi], yardim: [yazi]} */
  function hizala(metin, okunan, o) {
    o = o || {};
    var kel = parcala(metin).filter(function (p) { return !p.ayrac; }).map(function (p) { return { yazi: p.yazi, k: anahtarlar(p.yazi) }; });
    var duz = [], sahip = [];
    kel.forEach(function (w, i) { w.k.forEach(function (k) { duz.push(k); sahip.push(i); }); });
    var tr = metinAnahtarlari(okunan);
    if (tr.length > TRANSKRIPT_UST) tr = tr.slice(-TRANSKRIPT_UST);
    var es = lcs(duz, tr);
    var esSay = kel.map(function () { return 0; }), sonEs = -1;
    es.forEach(function (e, j) { if (e) { esSay[sahip[j]]++; sonEs = Math.max(sonEs, sahip[j]); } });
    var yardim = {};
    (o.yardim || []).forEach(function (k) { yardim[k] = 1; });
    var sonuc = { kelimeler: [], okunan: 0, toplam: 0, oran: 0, atlanan: [], yardim: [] };
    kel.forEach(function (w, i) {
      var d;
      if (!w.k.length) d = "bos";
      else if (w.k.some(function (k) { return yardim[k]; })) d = "yardim";
      else if (esSay[i] * 2 >= w.k.length) d = "okundu";
      else if (i < sonEs || o.bitti) d = "atlandi";
      else d = "bekliyor";
      sonuc.kelimeler.push({ yazi: w.yazi, durum: d });
      if (d === "bos") return;
      sonuc.toplam++;
      var temiz = w.yazi.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, "");
      if (d === "okundu") sonuc.okunan++;
      else if (d === "atlandi") sonuc.atlanan.push(temiz);
      else if (d === "yardim") sonuc.yardim.push(temiz);
    });
    sonuc.oran = sonuc.toplam ? Math.round((sonuc.okunan / sonuc.toplam) * 100) / 100 : 0;
    return sonuc;
  }

  return { anahtarlar: anahtarlar, parcala: parcala, kelimeSayisi: kelimeSayisi, uygun: uygun, hizala: hizala,
    yardimKelimeleri: yardimKelimeleri, sayiYazi: sayiYazi, UYGUN_EN_COK: UYGUN_EN_COK };
});
