// Kelime Kâşifi: kelime bankası denetimi ve mantık testleri. node scripts/test-kelime.mjs
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const K = require(join(root, "kelime", "logic.js"));
const bank = JSON.parse(readFileSync(join(root, "kelime", "content", "kelimeler.json"), "utf8"));
const imgIndex = join(root, "img", "kelime", "index.json");
const images = existsSync(imgIndex) ? JSON.parse(readFileSync(imgIndex, "utf8")) : {};

/* ---------- kelime bankası ---------- */
const errors = [];
const err = (w, m) => errors.push(w + ": " + m);
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
if (bank.schema !== 1 || !Array.isArray(bank.groups) || !bank.groups.length) err("kelimeler.json", "schema:1 ve groups[] gerekli");
const gids = new Set(), wids = new Set(), ens = new Set();
for (const g of bank.groups || []) {
  const gw = "grup " + g.id;
  if (!ID.test(g.id || "")) err(gw, "id küçük harf/rakam/tire olmalı");
  if (gids.has(g.id)) err(gw, "id tekrar ediyor"); gids.add(g.id);
  if (!g.title || !g.titleTr) err(gw, "title ve titleTr gerekli");
  if (g.source != null && !["yle-movers", "yle-flyers"].includes(g.source)) err(gw, "source yalnız yle-movers ya da yle-flyers olabilir (Novakid gruplarında yok)");
  if (g.source) { if (g.lesson || g.period) err(gw, "Cambridge grubunda lesson/period olmaz"); }
  else if (!(/^\d{4}-\d{2}-\d{2}$/.test(g.lesson || "") || /^\d{4}-\d{2}$/.test(g.period || ""))) err(gw, "lesson (YYYY-MM-DD) ya da period (YYYY-MM) gerekli");
  if (!Array.isArray(g.words) || g.words.length < 4) { err(gw, "en az 4 kelime gerekli (yanlış şıklar için)"); continue; }
  for (const w of g.words) {
    const ww = gw + "/" + w.id;
    if (!ID.test(w.id || "")) err(ww, "id (görsel adı) küçük harf/rakam/tire olmalı");
    if (wids.has(w.id)) err(ww, "id başka kelimede de var"); wids.add(w.id);
    if (!/^[A-Za-z][A-Za-z ' -]*$/.test(w.en || "")) err(ww, "en yalnız İngilizce harf içermeli");
    if (ens.has((w.en || "").toLowerCase())) err(ww, "aynı İngilizce kelime iki kez"); ens.add((w.en || "").toLowerCase());
    if (!w.tr || /[<>]|https?:/i.test(w.tr)) err(ww, "tr gerekli, bağlantı/HTML olamaz");
    if (w.ex != null && (typeof w.ex !== "string" || /[<>]|https?:/i.test(w.ex) || w.ex.split(/\s+/).length > 14)) err(ww, "ex en çok 14 kelimelik düz cümle olmalı");
    if (w.ex && !new RegExp("\\b" + w.en.split(" ")[0].replace(/[-']/g, ".") , "i").test(w.ex)) err(ww, "ex kelimeyi içermeli");
    if (w.emoji != null && (typeof w.emoji !== "string" || w.emoji.length > 8)) err(ww, "emoji tek bir emoji olmalı");
    if (w.flux != null && typeof w.flux !== "boolean") err(ww, "flux true/false olmalı");
  }
}
for (const [id, p] of Object.entries(images)) {
  if (!wids.has(id)) err("img/kelime/index.json", id + " kelime bankasında yok");
  if (!/^img\/kelime\/[a-z0-9-]+\.(webp|png|jpg)$/.test(p) || !existsSync(join(root, p))) err("img/kelime/index.json", id + " yolu geçersiz: " + p);
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }

/* ---------- mantık ---------- */
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const lib = K.flatten(bank);
ok(lib.words.length === wids.size, "flatten tüm kelimeleri alır");
ok(lib.groups[0].lesson >= (lib.groups[1].lesson || lib.groups[1].period), "en yeni ders önce");
{
  const tiers = lib.groups.map((g) => K.tier(g));
  ok(tiers.every((t, i) => i === 0 || tiers[i - 1] <= t), "Novakid grupları önce, sonra Movers, sonra Flyers");
  ok(tiers[0] === 0, "listenin başında Novakid dersi");
  // yeni kelimeler: Novakid'in yeni kelimesi varken Cambridge kelimesi sete girmez
  const d = { words: {} };
  const novakid = lib.words.filter((w) => w.tier === 0);
  const set = K.buildSet(lib, d, "2026-12-11", images, rng(7));
  if (novakid.length >= K.MAX_NEW) ok(set.every((q) => lib.byId[q.id].tier === 0), "ilk set yalnız Novakid kelimesi");
  novakid.forEach((w) => { d.words[w.id] = { box: 3, due: "2027-01-01", seen: 1, right: 1, wrong: 0, last: "" }; });
  const set2 = K.buildSet(lib, d, "2026-12-11", images, rng(7));
  const movers = lib.words.filter((w) => w.tier === 1);
  const fresh2 = set2.filter((q) => !d.words[q.id]);
  if (movers.length >= K.MAX_NEW) ok(fresh2.length === K.MAX_NEW && fresh2.every((q) => lib.byId[q.id].tier === 1), "Novakid bitince Movers gelir, Movers bitmeden Flyers gelmez");
}

// tarih
ok(K.addDays("2026-12-31", 1) === "2027-01-01", "addDays yıl geçişi");
ok(K.addDays("2026-03-28", 7) === "2026-04-04", "addDays ay geçişi");

// Leitner
{
  const d = { words: {} };
  let s = K.record(d, "tent", true, "2026-12-11");
  ok(s.box === 1 && s.due === "2026-12-12", "ilk doğru: 1. yörünge, yarın");
  s = K.record(d, "tent", true, "2026-12-12"); ok(s.box === 2 && s.due === "2026-12-14", "2. yörünge, 2 gün sonra");
  K.record(d, "tent", true, "2026-12-14"); K.record(d, "tent", true, "2026-12-18");
  s = K.record(d, "tent", true, "2026-12-25"); ok(s.box === 5 && s.due === "2027-01-08", "5. yörünge, 14 gün sonra");
  s = K.record(d, "tent", true, "2027-01-08"); ok(s.box === 5, "5'in üstü yok");
  s = K.record(d, "tent", false, "2027-01-08"); ok(s.box === 1 && s.due === "2027-01-09" && K.isHard(s), "yanlış: rampaya döner, yarın, zorlandıkların");
  ok(K.isDue(s, "2027-01-09") && !K.isDue(s, "2027-01-08"), "vakti gelince sorulur");
}

// günlük set
for (let seed = 1; seed <= 400; seed++) {
  const r = rng(seed), d = { words: {} };
  let day = "2026-12-11";
  for (let i = 0; i < 30; i++) {
    const set = K.buildSet(lib, d, day, images, r);
    const ids = set.map((x) => x.id);
    const boxed = lib.words.filter((w) => d.words[w.id] && d.words[w.id].box > 0).length;
    ok(set.length === Math.min(K.SET_SIZE, boxed + Math.min(K.MAX_NEW, lib.words.length - boxed)) || set.length === K.SET_SIZE, "set dolu: " + set.length);
    ok(set.length >= Math.min(8, lib.words.length), "set en az 8 kelime");
    ok(new Set(ids).size === ids.length, "sette tekrar yok");
    const dueNow = lib.words.filter((w) => K.isDue(d.words[w.id], day)).map((w) => w.id);
    const newIn = ids.filter((id) => !(d.words[id] && d.words[id].box > 0)).length;
    ok(newIn <= K.MAX_NEW, "yeni kelime en çok " + K.MAX_NEW);
    if (dueNow.length <= K.SET_SIZE - 2) ok(dueNow.every((id) => ids.includes(id)), "vakti gelen her tekrar sette");
    for (const q of set) {
      const w = lib.byId[q.id];
      ok(K.TYPES.includes(q.type), "tür geçerli");
      if (q.type === "listenPic" || q.type === "picWord") ok(K.hasPic(w, images), "resimli tür resimli kelimede");
      if (q.type === "spell") ok(K.canSpell(w), "harf dizme tek ve kısa kelimede");
      K.record(d, q.id, r() < 0.8, day);
    }
    day = K.addDays(day, 1);
  }
}

// yanlış şıklar
for (let seed = 1; seed <= 200; seed++) {
  const r = rng(seed);
  for (const w of lib.words) {
    for (const needPic of [true, false]) {
      if (needPic && !K.hasPic(w, images)) continue;
      const ds = K.distractors(lib, w, 3, needPic, images, r);
      ok(ds.length === 3, "3 yanlış şık: " + w.id);
      ok(new Set(ds.map((x) => x.id)).size === 3 && !ds.some((x) => x.id === w.id), "şıklar farklı");
      ok(!ds.some((x) => x.tr === w.tr), "aynı anlamda şık yok");
      if (needPic) ok(ds.every((x) => K.hasPic(x, images) && !(x.emoji && x.emoji === w.emoji)), "resimli şıklar ayırt edilir: " + w.id);
    }
  }
}

// harf dizme
for (const w of lib.words.filter(K.canSpell)) {
  for (let i = 0; i < 20; i++) {
    const s = K.scramble(w.en, rng(i + 1));
    ok(s.slice().sort().join("") === w.en.toLowerCase().split("").sort().join(""), "aynı harfler");
    if (new Set(w.en).size > 1) ok(s.join("") !== w.en.toLowerCase(), "doğru sırada gelmez: " + w.en);
  }
}

// sesli söyleme
ok(K.heardMatch("tent", "a tent"), "tent");
ok(K.heardMatch("Ferris wheel", "ferris wheel"), "iki kelime");
ok(K.heardMatch("Ferris wheel", "Paris wheel"), "benzer ses");
ok(!K.heardMatch("Ferris wheel", "wheel"), "eksik kelime");
ok(K.heardMatch("dolphin", "Dolphins"), "çoğul");
ok(!K.heardMatch("owl", "bowl"), "başka kelime");
ok(K.heardMatch("comb", "come"), "comb ~ come");

console.log("Kelime Kâşifi: " + wids.size + " kelime, " + gids.size + " grup, " + Object.keys(images).length + " görsel; " + n + " test geçti");
