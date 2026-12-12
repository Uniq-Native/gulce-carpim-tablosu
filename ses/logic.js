/* Ses ve kelime oyunları: phonics basamakları + Dolch sık kelimeleri, Leitner kutuları, günlük set, şık üretimi.
   Tarayıcıda window.SesLogic, Node'da module.exports (scripts/test-ses.mjs). Veli ekranı da özet için kullanır.

   Öğeler iki türdür: phonics ("p:<id>", content/phonics.json) ve Dolch ("d:<id>", content/dolch.json).
   Leitner: her öğe bir yörüngede (1-5). Doğruda bir üst yörünge ve INTERVAL gün sonra tekrar;
   yanlışta 1. yörünge, ertesi gün yine sorulur (Kelime Kâşifi'yle aynı kural).
   Phonics basamağı: bir basamağın öğelerinin %80'i 2. yörüngeye çıkınca (iki ayrı gün doğru) sonraki açılır.
   Oyunlar: hear  "Sesi duy, harfi seç"  (phonics; boşluğa gelen harf/harf grubu)
            build "Kelimeyi kur"         (phonics kelimeleri; ses kartlarını sıraya dizer)
            flash "Sight word flash"     (Dolch; kelime kısa görünür, söyleneni 4 şıktan seçer) */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SesLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SET_SIZE = 12;          // günlük set: 6 phonics + 6 Dolch, 3-5 dakika
  var HALF = 6;
  var MAX_NEW = 4;            // her yarıya en çok kaç yeni öğe girer
  var BOXES = 5;
  var INTERVAL = { 1: 1, 2: 2, 3: 4, 4: 7, 5: 14 };
  var LEARNED_BOX = 4;        // Dolch "öğrenildi" sayımı (Kelime Kâşifi'ndeki gibi)
  var STEP_BOX = 2, STEP_RATIO = 0.8;
  var ORBIT = [
    { box: 1, name: "Fırlatma rampası", icon: "🚀" },
    { box: 2, name: "Ay", icon: "🌙" },
    { box: 3, name: "Mars", icon: "🔴" },
    { box: 4, name: "Jüpiter", icon: "🪐" },
    { box: 5, name: "Yıldızlar", icon: "⭐" }
  ];
  /* Sesi aynı ya da çok yakın olan birimler aynı soruda şık olmaz (c/k, ck) */
  var SOUNDALIKE = { c: ["k", "ck", "q"], k: ["c", "ck", "q"], ck: ["c", "k"], q: ["c", "k"] };
  /* Okunuşu aynı Dolch kelimeleri aynı soruda şık olmaz (söylenen kelimeyi seçme oyunu) */
  var HOMOPHONES = [["to", "two", "too"], ["there", "their"], ["know", "no"], ["eight", "ate"], ["buy", "by"],
    ["right", "write"], ["four", "for"], ["read", "red"], ["wood", "would"], ["i", "eye"], ["one", "won"], ["its", "it's"]];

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

  /* İki içerik dosyasını tek kitaplığa çevirir */
  function build(dolch, phonics) {
    var items = [], byKey = {}, steps = [], levels = [];
    ((phonics && phonics.steps) || []).forEach(function (s, si) {
      var keys = [];
      (s.items || []).forEach(function (w, i) {
        var x = { key: "p:" + w.id, kind: "phonics", step: si, order: i, word: w.word, tr: w.tr, g: w.g, f: w.f, letter: s.kind === "harf" };
        items.push(x); byKey[x.key] = x; keys.push(x.key);
      });
      steps.push({ id: s.id, title: s.title, titleTr: s.titleTr, kind: s.kind, opts: s.opts || [], keys: keys });
    });
    ((dolch && dolch.levels) || []).forEach(function (l, li) {
      var keys = [];
      (l.words || []).forEach(function (w, i) {
        var x = { key: "d:" + w.id, kind: "dolch", level: li, noun: l.kind === "noun", order: i, word: w.en, tr: w.tr, ex: w.ex };
        items.push(x); byKey[x.key] = x; keys.push(x.key);
      });
      levels.push({ id: l.id, title: l.title, titleTr: l.titleTr, kind: l.kind, keys: keys });
    });
    return { items: items, byKey: byKey, steps: steps, levels: levels };
  }

  function state(data, key) {
    return data.items[key] || (data.items[key] = { box: 0, due: "", seen: 0, right: 0, wrong: 0, last: "" });
  }
  function boxOf(data, key) { var s = data.items[key]; return s ? s.box || 0 : 0; }
  function isDue(s, today) { return !!s && s.box > 0 && (!s.due || s.due <= today); }
  function isHard(s) { return !!s && s.wrong > 0 && s.box <= 1 && s.seen > 0; }

  /* retry: aynı setin sonundaki ikinci deneme; doğru olsa da yörünge atlamaz (rampada kalır, ertesi gün yine gelir) */
  function record(data, key, ok, today, retry) {
    var s = state(data, key);
    s.seen++; s.last = today;
    if (ok && retry) { s.right++; s.box = 1; s.due = addDays(today, 1); }
    else if (ok) { s.right++; s.box = Math.min(BOXES, (s.box || 0) + 1); s.due = addDays(today, INTERVAL[s.box]); }
    else { s.wrong++; s.box = 1; s.due = addDays(today, 1); }
    return s;
  }

  /* ---------- ilerleme ---------- */
  function stepMastered(lib, data, si) {
    var keys = lib.steps[si].keys;
    var n = keys.filter(function (k) { return boxOf(data, k) >= STEP_BOX; }).length;
    return keys.length > 0 && n >= Math.ceil(keys.length * STEP_RATIO);
  }
  /* Şu anki phonics basamağı: ustalaşılmamış ilk basamak (hepsi bittiyse sonuncusu) */
  function currentStep(lib, data) {
    for (var i = 0; i < lib.steps.length; i++) if (!stepMastered(lib, data, i)) return i;
    return Math.max(0, lib.steps.length - 1);
  }
  /* Dolch seviyesi: henüz görülmemiş kelimesi olan ilk servis seviyesi (isimler ayrı yürür) */
  function dolchLevel(lib, data) {
    var service = lib.levels.map(function (l, i) { return i; }).filter(function (i) { return lib.levels[i].kind !== "noun"; });
    for (var j = 0; j < service.length; j++) {
      if (lib.levels[service[j]].keys.some(function (k) { return boxOf(data, k) === 0; })) return service[j];
    }
    return service.length ? service[service.length - 1] : 0;
  }
  function dolchLearned(lib, data) {
    return lib.items.filter(function (x) { return x.kind === "dolch" && boxOf(data, x.key) >= LEARNED_BOX; }).length;
  }

  /* Yeni phonics öğeleri: şu anki basamağa kadar görülmemişler; harf basamağındayken sonraki kelime basamağı da açık
     (kelime basamağı o harflerle kurulu, "Kelimeyi kur" ilk günden oynanır). */
  function newPhonics(lib, data) {
    var cur = currentStep(lib, data), upto = cur;
    if (lib.steps[cur] && lib.steps[cur].kind === "harf" && lib.steps[cur + 1] && lib.steps[cur + 1].kind !== "harf") upto = cur + 1;
    var a = [], b = [];
    lib.items.forEach(function (x) {
      if (x.kind !== "phonics" || x.step > upto || boxOf(data, x.key) > 0) return;
      (x.step === upto && upto > cur ? b : a).push(x.key);
    });
    // iki basamak birlikte açıksa sırayla karıştır: harf, kelime, harf, kelime...
    var out = [];
    while (a.length || b.length) { if (a.length) out.push(a.shift()); if (b.length) out.push(b.shift()); }
    return out;
  }
  /* Yeni Dolch kelimeleri: servis kelimeleri sırayla, her 4 yeniden biri isim */
  function newDolch(lib, data) {
    var svc = [], nouns = [];
    lib.items.forEach(function (x) {
      if (x.kind !== "dolch" || boxOf(data, x.key) > 0) return;
      (x.noun ? nouns : svc).push(x.key);
    });
    var out = [];
    while (svc.length || nouns.length) {
      for (var i = 0; i < 3 && svc.length; i++) out.push(svc.shift());
      if (nouns.length) out.push(nouns.shift());
    }
    return out;
  }

  function pickHalf(lib, data, today, kind, fresh) {
    var due = lib.items.filter(function (x) { return x.kind === kind && isDue(data.items[x.key], today); }).sort(function (a, b) {
      var sa = data.items[a.key], sb = data.items[b.key];
      return (sa.box - sb.box) || (sa.due || "").localeCompare(sb.due || "") || (a.key < b.key ? -1 : 1);
    }).map(function (x) { return x.key; });
    var newCount = Math.max(1, Math.min(MAX_NEW, HALF - due.length));
    var nw = fresh.slice(0, newCount);
    var chosen = due.slice(0, HALF - nw.length).concat(nw);
    if (chosen.length < HALF) {   // yer kalırsa en düşük yörüngedeki görülmüşler
      var rest = lib.items.filter(function (x) { return x.kind === kind && boxOf(data, x.key) > 0 && chosen.indexOf(x.key) < 0; })
        .sort(function (a, b) { return (boxOf(data, a.key) - boxOf(data, b.key)) || (data.items[a.key].due || "").localeCompare(data.items[b.key].due || ""); });
      while (chosen.length < HALF && rest.length) chosen.push(rest.shift().key);
    }
    for (var i = newCount; chosen.length < HALF && i < fresh.length; i++) chosen.push(fresh[i]);   // ilk günlerde set yine dolsun
    return chosen;
  }

  function pickType(item, s, rnd) {
    rnd = rnd || Math.random;
    if (item.kind === "dolch") return "flash";
    if (item.letter) return "hear";
    var opts = (s && s.box >= 2) ? ["build", "build", "hear"] : ["hear", "build"];
    return opts[Math.floor(rnd() * opts.length)];
  }

  /* Günlük set: phonics yarısı + Dolch yarısı (birinde eksik kalırsa öbürü doldurur), karışık sırada.
     Phonics kelimesi varsa sette en az bir "Kelimeyi kur" ve bir "Sesi duy" bulunur. */
  function buildSet(lib, data, today, rnd) {
    rnd = rnd || Math.random;
    var p = pickHalf(lib, data, today, "phonics", newPhonics(lib, data));
    var d = pickHalf(lib, data, today, "dolch", newDolch(lib, data));
    var keys = p.concat(d);
    if (keys.length < SET_SIZE) {
      var more = newDolch(lib, data).concat(newPhonics(lib, data)).filter(function (k) { return keys.indexOf(k) < 0; });
      while (keys.length < SET_SIZE && more.length) keys.push(more.shift());
    }
    var set = keys.slice(0, SET_SIZE).map(function (k) { return { id: k, type: pickType(lib.byKey[k], data.items[k], rnd) }; });
    var words = set.filter(function (q) { var x = lib.byKey[q.id]; return x.kind === "phonics" && !x.letter; });
    if (words.length && !set.some(function (q) { return q.type === "build"; })) words[0].type = "build";
    if (words.length > 1 && !set.some(function (q) { return q.type === "hear"; })) words[1].type = "hear";
    return shuffle(set, rnd);
  }

  /* ---------- şıklar ---------- */
  function clash(a, b) { return a === b || (SOUNDALIKE[a] || []).indexOf(b) >= 0; }
  /* "Sesi duy, harfi seç": doğru birim + basamağın şıklarından (yoksa önceki basamaklardan) farklı n-1 birim */
  function hearOptions(lib, item, n, rnd) {
    n = n || 4; rnd = rnd || Math.random;
    var answer = item.g[item.f];
    var seen = {}, cand = [];
    var add = function (o) { if (!seen[o] && !clash(answer, o) && !clash(o, answer)) { seen[o] = 1; cand.push(o); } };
    lib.steps[item.step].opts.forEach(add);
    for (var i = item.step - 1; i >= 0 && cand.length < n - 1; i--) lib.steps[i].opts.forEach(add);   // basamakta yetmezse öncekilerden
    return shuffle([answer].concat(shuffle(cand, rnd).slice(0, n - 1)), rnd);
  }
  /* "Kelimeyi kur": kelimenin ses kartları + kelimede olmayan bir şaşırtma kartı, karışık (doğru sırada gelmez) */
  function buildTiles(lib, item, rnd) {
    rnd = rnd || Math.random;
    var extra = shuffle(lib.steps[item.step].opts.filter(function (o) {
      return !item.g.some(function (g) { return clash(g, o) || clash(o, g); });
    }), rnd)[0];
    var tiles = item.g.slice(); if (extra) tiles.push(extra);
    var out = tiles;
    for (var i = 0; i < 20; i++) { out = shuffle(tiles, rnd); if (out.slice(0, item.g.length).join("|") !== item.g.join("|")) break; }
    return out;
  }
  function soundsSame(a, b) {
    a = a.toLowerCase(); b = b.toLowerCase();
    if (a === b) return true;
    return HOMOPHONES.some(function (h) { return h.indexOf(a) >= 0 && h.indexOf(b) >= 0; });
  }
  /* "Sight word flash": 3 yanlış şık; önce aynı seviyeden, baş harfi aynı ya da boyu yakın olanlar.
     Okunuşu aynı kelime (to/two/too, there/their) şık olmaz. */
  function flashOptions(lib, item, n, rnd) {
    n = n || 4; rnd = rnd || Math.random;
    var ok = function (x) { return x.kind === "dolch" && x.key !== item.key && !soundsSame(x.word, item.word); };
    var like = function (x) { return x.word.charAt(0).toLowerCase() === item.word.charAt(0).toLowerCase() || Math.abs(x.word.length - item.word.length) <= 1; };
    var all = lib.items.filter(ok);
    var a = shuffle(all.filter(function (x) { return x.level === item.level && like(x); }), rnd);
    var b = shuffle(all.filter(function (x) { return x.level === item.level && !like(x); }), rnd);
    var c = shuffle(all.filter(function (x) { return x.level !== item.level && like(x); }), rnd);
    var picked = [], words = {};
    a.concat(b, c).forEach(function (x) {
      var w = x.word.toLowerCase();
      if (picked.length >= n - 1 || words[w] || picked.some(function (p) { return soundsSame(p.word, x.word); })) return;
      words[w] = 1; picked.push(x);
    });
    return shuffle([item].concat(picked), rnd);
  }
  /* Boşluklu gösterim: ["c", null, "t"] (null = sorulan birim) */
  function masked(item) { return item.g.map(function (g, i) { return i === item.f ? null : g; }); }
  function position(item) { return item.f === 0 ? "first" : item.f === item.g.length - 1 ? "last" : "middle"; }

  /* ---------- özet (ana ekran ve veli ekranı) ---------- */
  function orbitCounts(lib, data, kind) {
    var c = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    lib.items.forEach(function (x) { if (!kind || x.kind === kind) c[boxOf(data, x.key)]++; });
    return c;
  }
  function summary(lib, data) {
    data = data && data.items ? data : { items: {} };
    var si = currentStep(lib, data), li = dolchLevel(lib, data), step = lib.steps[si] || {}, lvl = lib.levels[li] || {};
    var stepKeys = step.keys || [];
    var dolchTotal = lib.items.filter(function (x) { return x.kind === "dolch"; }).length;
    var hard = lib.items.filter(function (x) { return isHard(data.items[x.key]); }).sort(function (a, b) {
      return (data.items[b.key].last || "").localeCompare(data.items[a.key].last || "");
    });
    return {
      step: si, steps: lib.steps.length, stepTitle: step.titleTr || "", stepDone: stepKeys.filter(function (k) { return boxOf(data, k) >= STEP_BOX; }).length, stepTotal: stepKeys.length,
      allSteps: si === lib.steps.length - 1 && stepMastered(lib, data, si),
      level: li, levelTitle: lvl.title || "", levelTitleTr: lvl.titleTr || "", levels: lib.levels.filter(function (l) { return l.kind !== "noun"; }).length,
      levelSeen: (lvl.keys || []).filter(function (k) { return boxOf(data, k) > 0; }).length, levelTotal: (lvl.keys || []).length,
      dolchLearned: dolchLearned(lib, data), dolchSeen: lib.items.filter(function (x) { return x.kind === "dolch" && boxOf(data, x.key) > 0; }).length, dolchTotal: dolchTotal,
      hard: hard.map(function (x) { return { key: x.key, word: x.word, tr: x.tr, wrong: data.items[x.key].wrong }; })
    };
  }

  return {
    SET_SIZE: SET_SIZE, HALF: HALF, MAX_NEW: MAX_NEW, BOXES: BOXES, INTERVAL: INTERVAL, ORBIT: ORBIT, LEARNED_BOX: LEARNED_BOX,
    STEP_BOX: STEP_BOX, STEP_RATIO: STEP_RATIO, SOUNDALIKE: SOUNDALIKE, HOMOPHONES: HOMOPHONES,
    dayKey: dayKey, addDays: addDays, shuffle: shuffle, build: build, state: state, boxOf: boxOf, isDue: isDue, isHard: isHard,
    record: record, stepMastered: stepMastered, currentStep: currentStep, dolchLevel: dolchLevel, dolchLearned: dolchLearned,
    newPhonics: newPhonics, newDolch: newDolch, pickType: pickType, buildSet: buildSet, clash: clash,
    hearOptions: hearOptions, buildTiles: buildTiles, soundsSame: soundsSame, flashOptions: flashOptions,
    masked: masked, position: position, orbitCounts: orbitCounts, summary: summary
  };
});
