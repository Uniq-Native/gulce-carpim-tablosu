/* Kelime Kâşifi: kelime bankası, Leitner kutuları, günlük set ve soru türü seçimi.
   Tarayıcıda window.KelimeLogic, Node'da module.exports (scripts/test-kelime.mjs).

   Leitner (aralıklı tekrar): her kelime bir yörüngede durur (1-5).
   Doğru bilince bir üst yörüngeye çıkar ve INTERVAL gün sonra tekrar gelir;
   yanlışta 1. yörüngeye döner, aynı sette bir kez daha ve ertesi gün yine sorulur.
   Soru türü yörüngeyle zorlaşır: önce tanıma (dinle-bul, resme bak-seç),
   sonra hatırlama (harfleri diz, sesli söyle). */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KelimeLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SET_SIZE = 12;      // günlük set
  var MAX_NEW = 8;        // bir sete en çok kaç yeni kelime girer
  var BOXES = 5;
  var INTERVAL = { 1: 1, 2: 2, 3: 4, 4: 7, 5: 14 };   // yörünge -> kaç gün sonra tekrar
  var ORBIT = [
    { box: 1, name: "Fırlatma rampası", icon: "🚀" },
    { box: 2, name: "Ay", icon: "🌙" },
    { box: 3, name: "Mars", icon: "🔴" },
    { box: 4, name: "Jüpiter", icon: "🪐" },
    { box: 5, name: "Yıldızlar", icon: "⭐" }
  ];
  /* Türler:
     listenPic  dinle, doğru resmi bul      (resim gerekir)
     picWord    resme bak, İngilizcesini seç (resim gerekir)
     Resim yalnız img/kelime/index.json'daki onaylı görseldir (kelime/content/gorsel-secim.json: uygun/degis);
     emoji ya da yakın bir görsel yerine geçmez. Görselsiz kelime yalnız yazılı/sesli türlerde çıkar.
     listenTr   dinle, anlamını seç         (resimsiz kelimeler)
     trWord     Türkçesini oku, İngilizcesini seç
     spell      harfleri sıraya diz         (tek kelime, en çok 9 harf)
     say        resme/anlama bak, sesli söyle */
  var TYPES = ["listenPic", "picWord", "listenTr", "trWord", "spell", "say"];

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function dayKey(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function addDays(day, n) {
    var p = day.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2]);
    d.setDate(d.getDate() + n);
    return dayKey(d);
  }
  function shuffle(a, rnd) {
    rnd = rnd || Math.random; a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* Kaynak katmanı: 0 Novakid dersleri, 1 "Nova'dan tekrar" (Captain Nova sohbet analizinden, dinamik),
     2 Cambridge A1 Movers, 3 Cambridge A2 Flyers.
     Novakid her zaman önce gelir; Nova'dan tekrar sonra (günlük sette ayrılmış yeri de var), Cambridge paketleri
     yalnız boş kalan yerleri doldurur. */
  var TIER = { "nova": 1, "yle-movers": 2, "yle-flyers": 3 };
  var TIERS = [0, 1, 2, 3];
  var NOVA_SLOT = 3;      // Nova'dan tekrar kelimeleri için günlük sette ayrılan yeni kelime yeri
  function tier(g) { return TIER[g && g.source] || 0; }

  /* "Nova'dan tekrar" dinamik grubu: shared/nova.js kaydındaki kelimeler [{id, en, tr, ex}] (görselsiz).
     Statik kelimeler.json'a girmez; source "nova" yalnız burada geçerli. Kelime yoksa null. */
  var NOVA_GROUP = "nova-tekrar";
  function novaGroup(kelimeler) {
    var words = (kelimeler || []).filter(function (w) { return w && /^nova-[a-z0-9-]+$/.test(w.id || "") && w.en && w.tr; })
      .map(function (w) { return { id: w.id, en: w.en, tr: w.tr, ex: w.ex || "" }; });
    if (!words.length) return null;
    return { id: NOVA_GROUP, title: "Review from Nova", titleTr: "Nova'dan tekrar", source: "nova", words: words };
  }

  /* Kelime bankasını düz listeye çevirir; Novakid önce (yeni dersler önce), sonra Nova'dan tekrar, Movers, Flyers.
     extra: dinamik gruplar (novaGroup); kimliği bankada olan kelime alınmaz. */
  function flatten(bank, extra) {
    var all = (bank.groups || []).concat((extra || []).filter(Boolean));
    var groups = all.map(function (g, i) { return { g: g, i: i }; }).sort(function (a, b) {
      return (tier(a.g) - tier(b.g)) ||
        (b.g.lesson || (b.g.period || "") + "-00").localeCompare(a.g.lesson || (a.g.period || "") + "-00") || (a.i - b.i);
    }).map(function (x) { return x.g; });
    var words = [], byId = {};
    groups.forEach(function (g, gi) {
      g.words.forEach(function (w) {
        if (byId[w.id]) return;
        var x = { id: w.id, en: w.en, tr: w.tr, ex: w.ex || "", cefr: w.cefr || "",
          group: g.id, groupTr: g.titleTr, order: gi, tier: tier(g) };
        words.push(x); byId[x.id] = x;
      });
    });
    return { groups: groups, words: words, byId: byId };
  }

  /* resim: yalnız onaylı sembol görseli (img/kelime/index.json); emoji resim sayılmaz */
  function hasPic(w, images) { return !!(w && images && images[w.id]); }
  function canSpell(w) { return /^[a-z]{3,9}$/i.test(w.en); }

  function state(data, id) {
    return data.words[id] || (data.words[id] = { box: 0, due: "", seen: 0, right: 0, wrong: 0, last: "" });
  }
  function isDue(s, today) { return s && s.box > 0 && (!s.due || s.due <= today); }
  function isHard(s) { return !!s && s.wrong > 0 && s.box <= 1 && s.seen > 0; }

  /* Günlük set: önce vakti gelen tekrarlar (düşük yörünge önce), sonra yeni kelimeler
     (gruplar arasında sırayla, yeni dersler önce; Novakid'in yeni kelimesi bitmeden Cambridge
     paketine geçilmez), yer kalırsa en düşük yörüngedekiler. */
  function buildSet(lib, data, today, images, rnd) {
    var due = lib.words.filter(function (w) { return isDue(data.words[w.id], today); }).sort(function (a, b) {
      var sa = data.words[a.id], sb = data.words[b.id];
      return (sa.box - sb.box) || (sa.due || "").localeCompare(sb.due || "") || (a.order - b.order);
    });
    var fresh = [], byGroup = {}, gOrder = [];
    lib.words.forEach(function (w) {
      var s = data.words[w.id];
      if (s && s.box > 0) return;
      if (!byGroup[w.group]) { byGroup[w.group] = []; gOrder.push(w.group); }
      byGroup[w.group].push(w.id);
    });
    // tekrar az ise daha çok yeni kelime; tekrar birikince yeni kelime 2'ye iner
    var newCount = Math.max(2, Math.min(MAX_NEW, SET_SIZE - due.length));
    var tierOf = {};
    lib.words.forEach(function (w) { tierOf[w.group] = w.tier || 0; });
    // Nova'dan tekrar: Novakid'in yeni kelimesi çok olsa da en çok NOVA_SLOT yer ona ayrılır
    var novaFresh = gOrder.filter(function (g) { return tierOf[g] === 1; }).reduce(function (a, g) { return a + byGroup[g].length; }, 0);
    var reserve = Math.min(NOVA_SLOT, novaFresh, newCount);
    TIERS.forEach(function (t) {
      var gs = gOrder.filter(function (g) { return tierOf[g] === t; });
      var limit = t === 0 ? newCount - reserve : newCount;
      while (fresh.length < limit && gs.some(function (g) { return byGroup[g].length; })) {
        gs.forEach(function (g) { if (fresh.length < limit && byGroup[g].length) fresh.push(byGroup[g].shift()); });
      }
    });
    var chosen = due.slice(0, SET_SIZE - fresh.length).map(function (w) { return w.id; });
    fresh.forEach(function (id) { if (chosen.length < SET_SIZE) chosen.push(id); });
    if (chosen.length < SET_SIZE) {
      var rest = lib.words.filter(function (w) { return chosen.indexOf(w.id) < 0 && (data.words[w.id] || {}).box > 0; })
        .sort(function (a, b) {
          var sa = data.words[a.id], sb = data.words[b.id];
          return (sa.box - sb.box) || (sa.due || "").localeCompare(sb.due || "");
        });
      while (chosen.length < SET_SIZE && rest.length) chosen.push(rest.shift().id);
    }
    return shuffle(chosen, rnd).map(function (id) {
      return { id: id, type: pickType(lib.byId[id], data.words[id], images, rnd) };
    });
  }

  /* Yörüngeye göre soru türü. images: resim dizini; dizinde olmayan kelime görselsizdir. */
  function pickType(w, s, images, rnd) {
    rnd = rnd || Math.random;
    var box = s ? s.box : 0, pic = hasPic(w, images), opts;
    if (box <= 1) opts = pic ? ["listenPic", "listenPic", "picWord"] : ["listenTr", "trWord"];
    else if (box === 2) opts = pic ? ["picWord", "listenPic", "trWord"] : ["trWord", "listenTr"];
    else if (box === 3) opts = canSpell(w) ? ["spell", "spell", "say"] : ["say", "trWord"];
    else opts = canSpell(w) ? ["say", "spell"] : ["say"];
    return opts[Math.floor(rnd() * opts.length)];
  }

  /* Yanlış şıklar: aynı gruptan önce; resimli soruda yalnız resimli kelimeler. */
  function distractors(lib, w, n, needPic, images, rnd) {
    var ok = function (x) {
      if (x.id === w.id || x.en.toLowerCase() === w.en.toLowerCase() || x.tr === w.tr) return false;
      if (needPic) return hasPic(x, images);
      return true;
    };
    var same = shuffle(lib.words.filter(function (x) { return x.group === w.group && ok(x); }), rnd);
    var other = shuffle(lib.words.filter(function (x) { return x.group !== w.group && ok(x); }), rnd);
    return same.slice(0, Math.min(2, n)).concat(other).slice(0, n).concat(same.slice(2)).slice(0, n);
  }

  var LEARNED_BOX = 4;     // kelime defteri ve veli ekranı: 4. yörünge (Jüpiter) ve üstü "öğrenildi"
  /* Cevabı kaydeder. ok: true/false. Yörünge ve sonraki tarih değişir.
     ilk: kelimeyle ilk karşılaştığı gün; ogr: ilk kez 4. yörüngeye çıktığı gün (veli ekranının haftalık özeti). */
  function record(data, id, ok, today) {
    var s = state(data, id);
    if (!s.ilk && !s.seen) s.ilk = today;
    s.seen++; s.last = today;
    if (ok) {
      s.right++;
      s.box = Math.min(BOXES, (s.box || 0) + 1);
      s.due = addDays(today, INTERVAL[s.box]);
      if (s.box >= LEARNED_BOX && !s.ogr) s.ogr = today;
    } else {
      s.wrong++;
      s.box = 1;
      s.due = addDays(today, 1);
    }
    return s;
  }

  /* Harf dizme için karıştırılmış harfler (asla doğru sırada gelmez) */
  function scramble(word, rnd) {
    var letters = word.toLowerCase().split(""), out = letters;
    for (var i = 0; i < 20; i++) { out = shuffle(letters, rnd); if (out.join("") !== letters.join("")) break; }
    return out;
  }

  /* Sesli söylenen cevap: hedef kelime(ler) duyulanın içinde geçiyor mu */
  var SOUNDALIKE = { "ferris": ["paris", "ferry"], "candy": ["kandy"], "comb": ["come", "cone"], "lamb": ["lam", "lamp"],
    "thumb": ["thump", "tom"], "paw": ["pour", "poor", "pore", "por"], "saw": ["sore", "soar"], "straw": ["strong"],
    "yawn": ["yon", "yarn"], "owl": ["al", "all"], "bill": ["bell", "pill"], "wave": ["way"], "kayak": ["kyack"],
    "chef": ["shef", "chief"], "menu": ["many"], "torch": ["touch"], "tent": ["ten"], "map": ["mop", "mob"] };
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim(); }
  function heardMatch(target, heard) {
    var t = norm(target).split(" "), h = " " + norm(heard) + " ";
    return t.every(function (w) {
      if (h.indexOf(" " + w + " ") >= 0 || h.indexOf(" " + w + "s ") >= 0) return true;
      return (SOUNDALIKE[w] || []).some(function (a) { return h.indexOf(" " + a + " ") >= 0; });
    });
  }

  function orbitCounts(lib, data) {
    var c = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    lib.words.forEach(function (w) { var s = data.words[w.id]; c[s ? s.box : 0]++; });
    return c;
  }

  return {
    SET_SIZE: SET_SIZE, MAX_NEW: MAX_NEW, BOXES: BOXES, INTERVAL: INTERVAL, ORBIT: ORBIT, TYPES: TYPES,
    LEARNED_BOX: LEARNED_BOX, NOVA_SLOT: NOVA_SLOT, NOVA_GROUP: NOVA_GROUP, novaGroup: novaGroup,
    dayKey: dayKey, tier: tier, addDays: addDays, shuffle: shuffle, flatten: flatten, hasPic: hasPic, canSpell: canSpell,
    state: state, isDue: isDue, isHard: isHard, buildSet: buildSet, pickType: pickType, distractors: distractors,
    record: record, scramble: scramble, heardMatch: heardMatch, norm: norm, orbitCounts: orbitCounts
  };
});
