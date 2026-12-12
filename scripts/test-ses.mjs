// Ses ve kelime oyunları: içerik bütünlüğü (Dolch 220+95, phonics basamakları) ve oyun mantığı. node scripts/test-ses.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = createRequire(import.meta.url)(join(root, "ses", "logic.js"));
const dolch = JSON.parse(readFileSync(join(root, "ses", "content", "dolch.json"), "utf8"));
const phonics = JSON.parse(readFileSync(join(root, "ses", "content", "phonics.json"), "utf8"));

/* ---------- içerik ---------- */
const errors = [];
const err = (w, m) => errors.push(w + ": " + m);
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const plain = (s) => typeof s === "string" && s.trim() && !/[<>]|https?:/i.test(s);

// Dolch: 5 servis seviyesi (40+52+41+46+41 = 220) + 95 isim, tekrar yok, her kelimede tr ve ex
const LEVELS = { "pre-primer": 40, primer: 52, first: 41, second: 46, third: 41, nouns: 95 };
if (dolch.schema !== 1 || !Array.isArray(dolch.levels)) err("dolch.json", "schema:1 ve levels[] gerekli");
const dIds = new Set(), dEns = new Set();
let service = 0, nouns = 0;
for (const l of dolch.levels || []) {
  const lw = "dolch/" + l.id;
  if (!(l.id in LEVELS)) err(lw, "bilinmeyen seviye");
  else if ((l.words || []).length !== LEVELS[l.id]) err(lw, (l.words || []).length + " kelime, beklenen " + LEVELS[l.id]);
  if (!l.title || !l.titleTr) err(lw, "title ve titleTr gerekli");
  if (l.kind !== (l.id === "nouns" ? "noun" : "service")) err(lw, "kind yanlış");
  for (const w of l.words || []) {
    const ww = lw + "/" + w.id;
    if (!ID.test(w.id || "")) err(ww, "id küçük harf/rakam/tire olmalı");
    if (dIds.has(w.id)) err(ww, "id tekrar ediyor"); dIds.add(w.id);
    const en = (w.en || "").toLowerCase();
    if (!/^[A-Za-z][A-Za-z' -]*$/.test(w.en || "")) err(ww, "en yalnız İngilizce harf içermeli");
    if (dEns.has(en)) err(ww, "aynı kelime iki kez"); dEns.add(en);
    if (!plain(w.tr)) err(ww, "tr gerekli, bağlantı/HTML olamaz");
    if (!plain(w.ex)) err(ww, "ex (örnek cümle) gerekli");
    else {
      if (w.ex.split(/\s+/).length > 10) err(ww, "ex en çok 10 kelime olmalı (A1)");
      if (!/[.!?]$/.test(w.ex)) err(ww, "ex noktalama ile bitmeli");
      if (!/^[A-Za-z0-9 ,.!?'’-]+$/.test(w.ex)) err(ww, "ex yalnız İngilizce karakter içermeli");
      const re = new RegExp("(^|[^A-Za-z])" + w.en.split(" ")[0].replace(/[-']/g, "."), "i");
      if (!re.test(w.ex)) err(ww, "ex kelimeyi içermeli");
    }
    if (l.id === "nouns") nouns++; else service++;
  }
}
if (service !== 220) err("dolch.json", "servis kelimesi " + service + ", beklenen 220");
if (nouns !== 95) err("dolch.json", "isim " + nouns + ", beklenen 95");

// Phonics: her basamakta 10-20 öğe, g birimleri kelimeyi verir, f geçerli, soru birimi şıklarda
const KINDS = ["harf", "kelime"];
if (phonics.schema !== 1 || !Array.isArray(phonics.steps) || phonics.steps.length < 6) err("phonics.json", "schema:1 ve en az 6 basamak gerekli");
const sIds = new Set(), pIds = new Set();
const ORDER = ["harf", "cvc", "sh", "th", "blend", "sessiz-e", "unlu"];
let lastOrder = -1;
for (const s of phonics.steps || []) {
  const sw = "phonics/" + s.id;
  if (!ID.test(s.id || "") || sIds.has(s.id)) err(sw, "id geçersiz ya da tekrar"); sIds.add(s.id);
  if (!s.title || !s.titleTr) err(sw, "title ve titleTr gerekli");
  if (!KINDS.includes(s.kind)) err(sw, "kind harf ya da kelime olmalı");
  const oi = ORDER.findIndex((p) => s.id.startsWith(p));
  if (oi < 0) err(sw, "basamak sırada tanınmıyor");
  else if (oi < lastOrder && !s.id.startsWith("harf")) err(sw, "sıra: harf → CVC → digraph → blend → sessiz e → ünlü takımı");
  if (oi > lastOrder) lastOrder = oi;
  if (!Array.isArray(s.opts) || new Set(s.opts).size !== s.opts.length || s.opts.length < 4) err(sw, "opts en az 4 farklı birim olmalı");
  const n = (s.items || []).length;
  if (n < 10 || n > 20) err(sw, n + " öğe; her basamakta 10-20 olmalı");
  const words = new Set();
  for (const it of s.items || []) {
    const iw = sw + "/" + it.id;
    if (!ID.test(it.id || "") || pIds.has(it.id)) err(iw, "id geçersiz ya da tekrar"); pIds.add(it.id);
    if (!/^[a-z]+$/.test(it.word || "")) err(iw, "word küçük harfli tek kelime olmalı");
    if (words.has(it.word)) err(iw, "aynı basamakta kelime tekrar"); words.add(it.word);
    if (!plain(it.tr)) err(iw, "tr (Türkçe karşılık) gerekli");
    if (!Array.isArray(it.g) || it.g.join("") !== it.word || it.g.some((g) => !g)) err(iw, "g birimleri birleşince kelimeyi vermeli");
    else if (!(Number.isInteger(it.f) && it.f >= 0 && it.f < it.g.length)) err(iw, "f geçerli bir birim sırası olmalı");
    else if (!s.opts.includes(it.g[it.f])) err(iw, "sorulan birim (" + it.g[it.f] + ") basamağın opts listesinde olmalı");
    if (s.kind === "harf" && !(it.g[it.f].length === 1 && it.id === "harf-" + it.g[it.f])) err(iw, "harf basamağında id harf-<harf> ve tek harf olmalı");
  }
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }

/* ---------- mantık ---------- */
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const lib = S.build(dolch, phonics);
ok(lib.items.length === 315 + phonics.steps.reduce((a, s) => a + s.items.length, 0), "build bütün öğeleri alır");
ok(new Set(lib.items.map((x) => x.key)).size === lib.items.length, "anahtarlar benzersiz (p: / d: önekli)");

// Sesi duy: 4 şık, farklı, doğru cevap bir kez, c/k gibi aynı sesler birlikte yok
for (const x of lib.items.filter((i) => i.kind === "phonics")) {
  for (let seed = 1; seed <= 4; seed++) {
    const o = S.hearOptions(lib, x, 4, rng(seed * 31 + x.order));
    const ans = x.g[x.f];
    assert.equal(o.length, 4, x.key + " 4 şık");
    assert.equal(new Set(o).size, 4, x.key + " şıklar farklı");
    assert.equal(o.filter((v) => v === ans).length, 1, x.key + " doğru cevap bir kez");
    assert.ok(o.every((v) => v === ans || !S.clash(ans, v)), x.key + " aynı sesli şık yok: " + o.join(","));
  }
  n++;
}
// Kelimeyi kur: kelimenin birimleri + 1 şaşırtma kartı, doğru sırada gelmez
for (const x of lib.items.filter((i) => i.kind === "phonics" && !i.letter)) {
  const t = S.buildTiles(lib, x, rng(7 + x.order));
  assert.equal(t.length, x.g.length + 1, x.key + " kart sayısı");
  const extra = t.slice(); x.g.forEach((g) => extra.splice(extra.indexOf(g), 1));
  assert.equal(extra.length, 1, x.key + " kelimenin bütün kartları var");
  assert.ok(!x.g.some((g) => S.clash(g, extra[0])), x.key + " şaşırtma kartı kelimedeki bir sesle aynı olmamalı");
  assert.notEqual(t.slice(0, x.g.length).join("|"), x.g.join("|"), x.key + " karışık gelmeli");
  n++;
}
// Hızlı bakış: 4 farklı kelime, doğru bir kez, eş sesli şık yok
for (const x of lib.items.filter((i) => i.kind === "dolch")) {
  const o = S.flashOptions(lib, x, 4, rng(x.order + 99));
  assert.equal(o.length, 4, x.key + " 4 şık");
  const words = o.map((w) => w.word.toLowerCase());
  assert.equal(new Set(words).size, 4, x.key + " şıklar farklı");
  assert.equal(o.filter((w) => w.key === x.key).length, 1, x.key + " doğru cevap bir kez");
  assert.ok(o.every((w) => w.key === x.key || !S.soundsSame(w.word, x.word)), x.key + " eş sesli şık olmamalı: " + words.join(","));
  n++;
}
ok(S.soundsSame("two", "to") && S.soundsSame("their", "there") && S.soundsSame("I", "eye") && !S.soundsSame("cat", "can"), "eş sesliler");
{
  const to = lib.byKey["d:to"];
  for (let seed = 1; seed < 40; seed++) {
    const w = S.flashOptions(lib, to, 4, rng(seed)).map((o) => o.word);
    assert.ok(!w.includes("two") && !w.includes("too"), "to sorusunda two/too şık olmaz");
  }
  n++;
}
ok(S.masked(lib.byKey["p:cat"]).join(",") === "c,,t" && S.position(lib.byKey["p:cat"]) === "middle", "boşluklu gösterim c ? t");
ok(S.position(lib.byKey["p:harf-x"]) === "last" && S.position(lib.byKey["p:ship"]) === "first", "konum: x sonda, sh başta");

// Leitner
{
  const data = { items: {} };
  let s = S.record(data, "d:the", true, "2026-12-01");
  ok(s.box === 1 && s.due === "2026-12-02", "ilk doğru: 1. yörünge, ertesi gün");
  s = S.record(data, "d:the", true, "2026-12-02");
  ok(s.box === 2 && s.due === "2026-12-04", "ikinci doğru: 2. yörünge, 2 gün sonra");
  S.record(data, "d:the", true, "2026-12-04"); S.record(data, "d:the", true, "2026-12-08"); s = S.record(data, "d:the", true, "2026-12-15");
  ok(s.box === 5 && s.due === "2026-12-29", "yıldızlar: 14 gün");
  s = S.record(data, "d:the", true, "2026-12-29");
  ok(s.box === 5, "5. yörüngeden yukarı çıkmaz");
  s = S.record(data, "d:the", false, "2026-12-30");
  ok(s.box === 1 && s.due === "2026-12-31" && S.isHard(s), "yanlış: rampaya döner, ertesi gün, zorlandıklarında");
  ok(S.isDue(s, "2026-12-31") && !S.isDue(s, "2026-12-30"), "vakti gelince sorulur");
  s = S.record(data, "d:the", true, "2026-12-30", true);
  ok(s.box === 1 && s.due === "2026-12-31", "aynı setteki ikinci deneme yörünge atlatmaz");
}

// Günlük set: ilk gün
const T = "2026-12-12";
{
  const data = { items: {} };
  const set = S.buildSet(lib, data, T, rng(5));
  ok(set.length === S.SET_SIZE, "set 12 soru");
  ok(new Set(set.map((q) => q.id)).size === set.length, "sette tekrar yok");
  const ph = set.filter((q) => lib.byKey[q.id].kind === "phonics"), dl = set.filter((q) => lib.byKey[q.id].kind === "dolch");
  ok(ph.length === S.HALF && dl.length === S.HALF, "yarısı phonics, yarısı Dolch");
  ok(ph.every((q) => ["harf-1", "cvc-1"].includes(lib.steps[lib.byKey[q.id].step].id)), "ilk gün yalnız ilk harf basamağı ve onun kelimeleri");
  ok(set.some((q) => q.type === "hear") && set.some((q) => q.type === "build") && set.some((q) => q.type === "flash"), "ilk günden üç oyun da var");
  ok(dl.every((q) => q.type === "flash") && set.every((q) => !(lib.byKey[q.id].letter && q.type === "build")), "Dolch hızlı bakış, harf öğesi kurulmaz");
  ok(dl.every((q) => ["pre-primer", "nouns"].includes(lib.levels[lib.byKey[q.id].level].id)), "Dolch Pre-primer'dan (ve isimlerden) başlar");
  ok(dl.filter((q) => lib.byKey[q.id].noun).length <= 1, "yeni Dolch'ta isim payı küçük");
  const firsts = lib.levels[0].keys.slice(0, 3);
  ok(firsts.every((k) => dl.some((q) => q.id === k)), "Dolch sırayla: a, and, away");
}
// Tekrarlar önce; vakti gelmeyen sette yok (yer doluysa)
{
  const data = { items: {} };
  const dueKeys = ["d:a", "d:and", "d:big", "p:harf-a", "p:harf-m"];
  dueKeys.forEach((k) => { data.items[k] = { box: 1, due: "2026-12-11", seen: 1, right: 1, wrong: 0, last: "2026-12-10" }; });
  data.items["d:blue"] = { box: 3, due: "2027-01-05", seen: 3, right: 3, wrong: 0, last: "2026-12-10" };
  const set = S.buildSet(lib, data, T, rng(9)).map((q) => q.id);
  ok(dueKeys.every((k) => set.includes(k)), "vakti gelen tekrarlar sette");
  ok(!set.includes("d:blue"), "vakti gelmeyen kelime sette değil");
}
// Tekrar birikince yeni öğe en az 1'e iner
{
  const data = { items: {} };
  lib.items.filter((x) => x.kind === "dolch").slice(0, 30).forEach((x) => { data.items[x.key] = { box: 2, due: "2026-12-01", seen: 2, right: 2, wrong: 0, last: "2026-11-29" }; });
  const set = S.buildSet(lib, data, T, rng(3));
  const dl = set.filter((q) => lib.byKey[q.id].kind === "dolch");
  ok(dl.filter((q) => !data.items[q.id]).length === 1, "tekrar çokken Dolch'ta 1 yeni kelime");
}
// Basamak ilerlemesi: %80 Ay yörüngesinde → sonraki basamak; harf basamağında sonraki kelime basamağı da açık
{
  const data = { items: {} };
  ok(S.currentStep(lib, data) === 0, "başlangıç basamağı 1");
  const k0 = lib.steps[0].keys;
  k0.slice(0, Math.ceil(k0.length * 0.8) - 1).forEach((k) => { data.items[k] = { box: 2, due: "2026-12-20", seen: 2, right: 2, wrong: 0, last: T }; });
  ok(S.currentStep(lib, data) === 0, "%80'in altında basamak geçilmez");
  data.items[k0[k0.length - 1]] = { box: 2, due: "2026-12-20", seen: 2, right: 2, wrong: 0, last: T };
  ok(S.currentStep(lib, data) === 1, "%80'de sonraki basamak");
  const fresh = S.newPhonics(lib, data);
  ok(fresh.every((k) => lib.byKey[k].step <= 1), "yeni öğeler açık basamaklardan");
  const sm = S.summary(lib, data);
  ok(sm.step === 1 && sm.stepTitle === lib.steps[1].titleTr && sm.steps === lib.steps.length, "özet: basamak");
}
// Özet: Dolch seviyesi ve öğrenilen sayısı
{
  const data = { items: {} };
  lib.levels[0].keys.forEach((k) => { data.items[k] = { box: 4, due: "2026-12-30", seen: 4, right: 4, wrong: 0, last: T }; });
  data.items["d:all"] = { box: 1, due: T, seen: 2, right: 1, wrong: 1, last: T };
  const sm = S.summary(lib, data);
  ok(sm.level === 1 && sm.levelTitle === "Primer", "Pre-primer bitince seviye Primer");
  ok(sm.dolchLearned === 40 && sm.dolchTotal === 315, "öğrenilen Dolch: 4. yörünge ve üstü");
  ok(sm.hard.length === 1 && sm.hard[0].word === "all", "zorlandıkları");
  const empty = S.summary(lib, null);
  ok(empty.step === 0 && empty.dolchLearned === 0 && empty.levelTitle === "Pre-primer", "boş kayıtla özet");
}

console.log("ses: Dolch " + service + "+" + nouns + ", phonics " + phonics.steps.length + " basamak / " + pIds.size + " öğe; " + n + " kontrol geçti");
