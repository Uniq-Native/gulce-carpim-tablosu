/* Bölme Atölyesi: soru üretimi, günlük set ve sesli sayı okuma.
   Tarayıcıda window.BolmeLogic, Node'da module.exports (scripts/test-bolme.mjs).
   Sınırlar MEB 3. sınıf (MAT.3.2.3, MAT.3.2.4): bölünen en çok 100, bölen 2–10,
   bölüm çarpım tablosu aralığında (1–10), kalan bölenden küçük. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BolmeLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var ROLES = ["bolunen", "bolen", "bolum", "kalan"];
  var ROLE_NAME = { bolunen: "bölünen", bolen: "bölen", bolum: "bölüm", kalan: "kalan" };
  var SET_SIZE = 8;     // günlük set
  var MAX_HARD = 3;     // sete alınan "zorlandıkların"
  /* Günlük setin sırası. Paylaştırma her gün var, terim iki kez. */
  var PLAN = ["paylas", "terim", "bulmaca", "sagla", "grupla", "kontrol", "bulmaca", "terim"];
  var TYPES = ["terim", "paylas", "grupla", "sagla", "kontrol", "bulmaca"];

  /* "dörderli" gibi üleştirme sayıları (sayıdan sonra ek yazmamak için) */
  var DIST = { 2: "ikişerli", 3: "üçerli", 4: "dörderli", 5: "beşerli", 6: "altışarlı", 7: "yedişerli", 8: "sekizerli", 9: "dokuzarlı", 10: "onarlı" };
  /* Senaryolar. Paylaştırma: ne, nereye (tabak düzeni ya da kapsül düzeni). Demetleme: ne, hangi gruba. */
  var SHARE = {
    cilek: { icon: "🍓", what: "çilek", whatAcc: "çileği", box: "tabak", boxDat: "tabağa", boxLoc: "tabakta", boxIcon: "", style: "plate", store: "Sepet", rest: "Kalan sepeti", restDat: "kalan sepetine", restLoc: "Kalan sepetinde" },
    yildiz: { icon: "⭐", what: "yıldız taşı", whatAcc: "yıldız taşını", box: "roket", boxDat: "rokete", boxLoc: "rokette", boxIcon: "🚀", style: "pod", store: "Depo", rest: "Kalanlar kutusu", restDat: "kalanlar kutusuna", restLoc: "Kalanlar kutusunda" },
    yakit: { icon: "🔋", what: "enerji hücresi", whatAcc: "enerji hücresini", box: "uydu", boxDat: "uyduya", boxLoc: "uyduda", boxIcon: "🛰️", style: "pod", store: "Depo", rest: "Kalanlar kutusu", restDat: "kalanlar kutusuna", restLoc: "Kalanlar kutusunda" }
  };
  var GROUP = {
    kalem: { icon: "✏️", what: "kalem", whatAcc: "kalemi", whatPl: "kalemler", whatPlDat: "kalemlere", group: "demet", groupDat: "demetlere" },
    astronot: { icon: "🧑‍🚀", what: "astronot", whatAcc: "astronotu", whatPl: "astronotlar", whatPlDat: "astronotlara", group: "kapsül", groupDat: "kapsüllere" }
  };
  function int(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }
  function pick(rng, list) { return list[Math.floor(rng() * list.length)]; }
  function div(a, b) { return { q: Math.floor(a / b), r: a % b }; }

  /* bölen 2–10, bölüm 1–10, kalan 0..bölen-1, bölünen ≤ 100 */
  function problem(rng, opt) {
    opt = opt || {};
    for (var i = 0; i < 50; i++) {
      var b = opt.b || int(rng, 2, 10);
      var q = int(rng, opt.qMin || 1, opt.qMax || 10);
      var r = opt.noRem ? 0 : opt.rem ? int(rng, 1, b - 1) : (rng() < 0.6 ? int(rng, 1, b - 1) : 0);
      var a = q * b + r;
      if (a > (opt.max || 100)) continue;
      if (opt.distinct && !distinct([a, b, q, r])) continue;
      return { a: a, b: b, q: q, r: r };
    }
    return { a: 23, b: 5, q: 4, r: 3 };
  }
  function distinct(list) {
    for (var i = 0; i < list.length; i++) for (var j = i + 1; j < list.length; j++) if (list[i] === list[j]) return false;
    return true;
  }

  /* ---------------- soru türleri ---------------- */
  var MAKE = {
    /* Terim avı: işlemde bir sayı parlar, adını seçer. Sayılar hep farklı olsun ki tek doğru olsun. */
    terim: function (rng, role) {
      var p = problem(rng, { rem: true, distinct: true, qMin: 2 });
      return { t: "terim", a: p.a, b: p.b, role: role || pick(rng, ROLES), layout: rng() < 0.5 ? "uzun" : "yatay" };
    },
    /* Çilekleri tabaklara paylaştır: ekranda tutulabilir sayıda (≤ 30) */
    paylas: function (rng, theme) {
      var p = problem(rng, { max: 30, b: int(rng, 2, 6), qMin: 2, qMax: 6 });
      return { t: "paylas", a: p.a, b: p.b, theme: theme || pick(rng, Object.keys(SHARE)) };
    },
    /* Kalemleri demetle: kaç demet, kaç kalem arttı */
    grupla: function (rng, theme) {
      var p = problem(rng, { max: 30, b: int(rng, 2, 5), qMin: 2, qMax: 7 });
      return { t: "grupla", a: p.a, b: p.b, theme: theme || pick(rng, Object.keys(GROUP)) };
    },
    /* Sağlama: bölüm × bölen + kalan = ? */
    sagla: function (rng) {
      var p = problem(rng, { qMin: 2 });
      return { t: "sagla", a: p.a, b: p.b };
    },
    /* Bu bölme doğru mu? Yanlışlar: kalan bölenden büyük ya da sağlama tutmuyor */
    kontrol: function (rng) {
      var p = problem(rng, { qMin: 3, rem: rng() < 0.7 });
      var kind = pick(rng, ["dogru", "buyukKalan", "yanlisBolum"]);
      var q = p.q, r = p.r;
      if (kind === "buyukKalan") { q = p.q - 1; r = p.r + p.b; }
      else if (kind === "yanlisBolum") { q = p.q + (rng() < 0.5 && p.q > 1 ? -1 : 1); }
      return { t: "kontrol", a: p.a, b: p.b, q: q, r: r };
    },
    /* Terim bulmacası: üçü verilir, biri sorulur */
    bulmaca: function (rng, find) {
      find = find || pick(rng, ["bolunen", "bolunen", "bolum", "kalan", "bolen"]);
      // bölen de tek: bölünen, bölüm ve kalan bilinince bölen = (bölünen - kalan) ÷ bölüm
      var p = problem(rng, { qMin: 2 });
      return { t: "bulmaca", a: p.a, b: p.b, find: find };
    }
  };

  function make(type, rng, arg) { return MAKE[type](rng || Math.random, arg); }

  /* Sorunun cevapları ve kontrolü */
  function parts(s) {
    var d = div(s.a, s.b);
    return { a: s.a, b: s.b, q: d.q, r: d.r };
  }
  function answerOf(s) {
    var p = parts(s);
    switch (s.t) {
      case "terim": return s.role;
      case "paylas": case "grupla": return [p.q, p.r];
      case "sagla": return p.a;
      case "kontrol": return s.q * s.b + s.r === s.a && s.r < s.b && s.r >= 0;
      case "bulmaca": return { bolunen: p.a, bolen: p.b, bolum: p.q, kalan: p.r }[s.find];
    }
    return null;
  }
  /* kontrol sorusunda neden yanlış */
  function kontrolReason(s) {
    if (s.r >= s.b) return "kalan";        // kalan bölenden büyük ya da eşit olamaz
    if (s.q * s.b + s.r !== s.a) return "sagla";
    return "";
  }

  /* Aynı soru tekrar geldiğinde tanınsın diye anahtar. Terim avında sayılar değişir, ad kalır. */
  function keyOf(s) {
    switch (s.t) {
      case "terim": return "terim:" + s.role;
      case "kontrol": return "kontrol:" + s.a + ":" + s.b + ":" + s.q + ":" + s.r;
      case "bulmaca": return "bulmaca:" + s.find + ":" + s.a + ":" + s.b;
      default: return s.t + ":" + s.a + ":" + s.b;
    }
  }
  /* Tekrar sorulacak soruyu tazele (terim avında yeni sayılar, aynı terim) */
  function again(s, rng) {
    if (s.t === "terim") return MAKE.terim(rng || Math.random, s.role);
    var c = {}; for (var k in s) c[k] = s[k]; return c;
  }

  /* Yazı: "23 ÷ 5 = 4, kalan 3" */
  function equation(a, b, q, r) { return a + " ÷ " + b + " = " + q + (r ? ", kalan " + r : ""); }
  function describe(s) {
    var p = parts(s);
    switch (s.t) {
      case "terim": return "Terim: " + ROLE_NAME[s.role];
      case "paylas": var sh = SHARE[s.theme] || SHARE.cilek; return s.a + " " + sh.what + ", " + s.b + " " + sh.box + " → " + equation(p.a, p.b, p.q, p.r);
      case "grupla": var gr = GROUP[s.theme] || GROUP.kalem; return s.a + " " + gr.what + ", " + DIST[s.b] + " " + gr.group + " → " + equation(p.a, p.b, p.q, p.r);
      case "sagla": return "Sağlama: " + p.q + " × " + p.b + " + " + p.r + " = " + p.a;
      case "kontrol": return equation(s.a, s.b, s.q, s.r) + (answerOf(s) ? " doğru" : " yanlış");
      case "bulmaca": return "Bulmaca: " + equation(p.a, p.b, p.q, p.r);
    }
    return "";
  }
  /* Sesli okuma: "23 bölü 5 eşittir 4, kalan 3" */
  function spoken(a, b, q, r) { return a + " bölü " + b + " eşittir " + q + (r ? ", kalan " + r : ", kalan yok"); }

  /* ---------------- kayıt ve günlük set ---------------- */
  function isHard(st) { return !!st && st.wrong > 0 && st.streak < 2; }
  function hardList(data) {
    var items = (data && data.items) || {};
    return Object.keys(items).filter(function (k) { return isHard(items[k]) && items[k].q; })
      .sort(function (x, y) { return (items[x].last || "").localeCompare(items[y].last || ""); });
  }
  function buildSet(data, rng) {
    rng = rng || Math.random;
    var hard = hardList(data).slice(0, MAX_HARD).map(function (k) { return again(data.items[k].q, rng); });
    var fresh = PLAN.slice(0, SET_SIZE - hard.length).map(function (t) { return make(t, rng); });
    // zorlandıkları 2., 4., 6. sıraya koy: hem ısınma olsun hem sona yığılmasın
    var out = fresh.slice();
    hard.forEach(function (h, i) { out.splice(Math.min(out.length, 1 + i * 2), 0, h); });
    // aynı anahtar iki kez gelmesin (terim hariç)
    var seen = {};
    return out.filter(function (s) {
      var k = keyOf(s); if (s.t !== "terim" && seen[k]) return false; seen[k] = 1; return true;
    });
  }
  function practiceSet(type, n, rng) {
    var out = [];
    if (type === "terim") {   // dört terim de sırayla gelsin
      var roles = ROLES.slice();
      for (var i = roles.length - 1; i > 0; i--) { var j = Math.floor((rng || Math.random)() * (i + 1)); var t = roles[i]; roles[i] = roles[j]; roles[j] = t; }
      for (var x = 0; x < n; x++) out.push(make("terim", rng, roles[x % 4]));
      return out;
    }
    for (var y = 0; y < n; y++) out.push(make(type, rng));
    return out;
  }
  /* Bir cevabı kayda işle: data.items[key] = {q, seen, right, wrong, streak, last} */
  function record(data, s, ok, day) {
    data.items = data.items || {};
    var k = keyOf(s), st = data.items[k] || (data.items[k] = { seen: 0, right: 0, wrong: 0, streak: 0, last: "" });
    st.q = s; st.seen++; st.last = day;
    if (ok) { st.right++; st.streak++; } else { st.wrong++; st.streak = 0; }
    return st;
  }

  /* ---------------- sesli sayı (tr-TR) ---------------- */
  var WORDS = [
    ["sıfır", 0], ["bir", 1], ["iki", 2], ["üç", 3], ["dört", 4], ["beş", 5], ["altı", 6], ["yedi", 7], ["sekiz", 8], ["dokuz", 9],
    ["on", 10], ["yirmi", 20], ["otuz", 30], ["kırk", 40], ["elli", 50], ["altmış", 60], ["yetmiş", 70], ["seksen", 80], ["doksan", 90], ["yüz", 100]
  ];
  /* Bir sözcüğü sayı sözcüklerine ayır: "yirmiüç" → [20, 3]; sayı değilse null ("sonra" gibi) */
  function split(word) {
    if (!word) return [];
    for (var w = 0; w < WORDS.length; w++) {
      var x = WORDS[w][0];
      if (word.indexOf(x) === 0) {
        var rest = split(word.slice(x.length));
        if (rest) return [WORDS[w][1]].concat(rest);
      }
    }
    return null;
  }
  /* "23", "yirmi üç", "yirmiüç", "cevap yirmi üç" → 23; sayı yoksa null */
  function parseNumber(text) {
    if (text == null) return null;
    var s = String(text).toLocaleLowerCase("tr-TR");
    var dm = /\d+/.exec(s);
    if (dm) return parseInt(dm[0], 10);
    var tokens = s.replace(/[^a-zçğıöşü]+/g, " ").trim().split(" ");
    var total = 0, found = false;
    for (var i = 0; i < tokens.length; i++) {
      var parts = split(tokens[i]);
      if (!parts || !tokens[i]) { if (found) break; continue; }
      found = true;
      parts.forEach(function (v) { if (v === 100) total = (total || 1) * 100; else total += v; });
    }
    return found ? total : null;
  }

  return {
    ROLES: ROLES, DIST: DIST, SHARE: SHARE, GROUP: GROUP, ROLE_NAME: ROLE_NAME, TYPES: TYPES, PLAN: PLAN, SET_SIZE: SET_SIZE,
    div: div, problem: problem, make: make, parts: parts, answerOf: answerOf, kontrolReason: kontrolReason,
    keyOf: keyOf, again: again, equation: equation, describe: describe, spoken: spoken,
    isHard: isHard, hardList: hardList, buildSet: buildSet, practiceSet: practiceSet, record: record,
    parseNumber: parseNumber
  };
});
