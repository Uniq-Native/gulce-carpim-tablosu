// Kelime Kâşifi: kelime bankası denetimi ve mantık testleri. node scripts/test-kelime.mjs
import { createRequire } from "node:module";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const K = require(join(root, "kelime", "logic.js"));
const Nv = require(join(root, "shared", "nova.js"));
const bank = JSON.parse(readFileSync(join(root, "kelime", "content", "kelimeler.json"), "utf8"));
const imgIndex = join(root, "img", "kelime", "index.json");
const images = existsSync(imgIndex) ? JSON.parse(readFileSync(imgIndex, "utf8")) : {};
const secimYol = join(root, "kelime", "content", "gorsel-secim.json");
const secim = existsSync(secimYol) ? JSON.parse(readFileSync(secimYol, "utf8")) : {};

/* ---------- kelime bankası ---------- */
const dersler = JSON.parse(readFileSync(join(root, "dersler", "content", "dersler.json"), "utf8"));
const dersIds = new Set(dersler.lessons.map((d) => d.id));
const D = require(join(root, "dersler", "logic.js"));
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
  if (g.source != null && !["yle-movers", "yle-flyers", "nova-ders"].includes(g.source)) err(gw, "source yalnız yle-movers, yle-flyers ya da nova-ders olabilir (Novakid gruplarında yok; \"nova\" yalnız dinamik grupta)");
  if (g.source === "nova-ders") {
    if (!dersIds.has(g.ders) || g.id !== "ders-" + g.ders) err(gw, "nova-ders grubu dersler.json'daki bir derse bağlı olmalı (ders alanı, id ders-<ders>)");
    // Görsel kuralı (kurucu): Flux yok; emoji yalnız terim birebir aynı şeyi gösteriyorsa, soyut terim görselsiz kalır
    for (const w of g.words || []) if (w.flux !== false) err(gw + "/" + w.id, "ders kelimesinde flux: false olmalı (Flux görseli kullanılmaz)");
  } else if (g.ders != null) err(gw, "ders alanı yalnız nova-ders grubunda olur");
  if (/^nova-/.test(g.id || "") || g.id === K.NOVA_GROUP) err(gw, "nova- kimlikleri dinamik Nova grubuna ayrılmıştır");
  if (g.source) { if (g.lesson || g.period) err(gw, "Cambridge ve ders gruplarında lesson/period olmaz"); }
  else if (!(/^\d{4}-\d{2}-\d{2}$/.test(g.lesson || "") || /^\d{4}-\d{2}$/.test(g.period || ""))) err(gw, "lesson (YYYY-MM-DD) ya da period (YYYY-MM) gerekli");
  if (!Array.isArray(g.words) || g.words.length < 4) { err(gw, "en az 4 kelime gerekli (yanlış şıklar için)"); continue; }
  for (const w of g.words) {
    const ww = gw + "/" + w.id;
    if (!ID.test(w.id || "")) err(ww, "id (görsel adı) küçük harf/rakam/tire olmalı");
    if (/^nova-/.test(w.id || "")) err(ww, "nova- kimlikleri dinamik Nova grubuna ayrılmıştır");
    if (wids.has(w.id)) err(ww, "id başka kelimede de var"); wids.add(w.id);
    if (!/^[A-Za-z][A-Za-z ' -]*$/.test(w.en || "")) err(ww, "en yalnız İngilizce harf içermeli");
    if (ens.has((w.en || "").toLowerCase())) err(ww, "aynı İngilizce kelime iki kez"); ens.add((w.en || "").toLowerCase());
    if (!w.tr || /[<>]|https?:/i.test(w.tr)) err(ww, "tr gerekli, bağlantı/HTML olamaz");
    if (w.ex != null && (typeof w.ex !== "string" || /[<>]|https?:/i.test(w.ex) || w.ex.split(/\s+/).length > 14)) err(ww, "ex en çok 14 kelimelik düz cümle olmalı");
    if (w.ex && !new RegExp("\\b" + w.en.split(" ")[0].replace(/[-']/g, ".") , "i").test(w.ex)) err(ww, "ex kelimeyi içermeli");
    if (w.emoji != null || w.flux != null) err(ww, "emoji/flux alanı kullanılmıyor; görsel kararı kelime/content/gorsel-secim.json'da (scripts/kelime-gorsel.py)");
    if (w.cefr != null && !["A1", "A2", "B1"].includes(w.cefr)) err(ww, "cefr yalnız A1, A2 ya da B1 olabilir (seviyesi yoksa alan yazılmaz; scripts/cefr-ekle.py)");
  }
}
for (const [id, p] of Object.entries(images)) {
  if (!wids.has(id)) err("img/kelime/index.json", id + " kelime bankasında yok");
  if (!/^img\/kelime\/[a-z0-9-]+\.(webp|png|jpg)$/.test(p) || !existsSync(join(root, p))) err("img/kelime/index.json", id + " yolu geçersiz: " + p);
}

/* ---------- görsel kararları (kelime/content/gorsel-secim.json) ----------
   Her kelimenin kaydı olmalı; gösterilen görsel yalnız gözle doğrulanmış (uygun/degis) onaylı kaynaktan gelir.
   Flux ya da başka üretilmiş görsel yok; bekliyor/yok kayıtları gösterilmez. */
const KAYNAK = { arasaac: (r) => Number.isInteger(r) && r > 0, mulberry: (r) => typeof r === "string" && /^[A-Za-z0-9_,.'()-]+$/.test(r),
  openmoji: (r) => typeof r === "string" && /^[0-9A-F]{4,6}(-[0-9A-F]{4,6})*$/.test(r) };
const KARAR = ["uygun", "degis", "yok", "bekliyor"];
const gosterilen = new Set(), refler = new Map();
if (!existsSync(secimYol)) err("gorsel-secim.json", "dosya yok");
for (const id of wids) if (!secim[id]) err("gorsel-secim.json", id + " için kayıt yok (python3 scripts/kelime-gorsel.py aday " + id + ")");
for (const [id, r] of Object.entries(secim)) {
  if (id.startsWith("_")) continue;
  const ww = "gorsel-secim.json/" + id;
  if (!wids.has(id)) { err(ww, "kelime bankasında yok"); continue; }
  if (!r || !KARAR.includes(r.karar)) { err(ww, "karar yalnız " + KARAR.join(", ")); continue; }
  if (/flux/i.test(JSON.stringify([r.kaynak, r.ref]))) err(ww, "Flux kaynaklı görsel kullanılmaz");
  if (r.karar === "uygun" || r.karar === "degis") {
    if (!KAYNAK[r.kaynak]) err(ww, "kaynak yalnız " + Object.keys(KAYNAK).join(", "));
    else if (!KAYNAK[r.kaynak](r.ref)) err(ww, "ref geçersiz: " + r.ref);
    const k = r.kaynak + ":" + r.ref;
    if (refler.has(k)) err(ww, "aynı görsel " + refler.get(k) + " kelimesinde de var (iki kelime aynı resimle ayırt edilemez)");
    refler.set(k, id);
    gosterilen.add(id);
    if (!images[id]) err(ww, "onaylı görsel img/kelime/index.json'da yok (python3 scripts/kelime-gorsel.py kur)");
  } else {
    if (images[id]) err(ww, r.karar + " kaydı gösterilemez ama img/kelime/index.json'da var");
    if (r.karar === "yok" && (r.kaynak != null || r.ref != null)) err(ww, "yok kaydında kaynak/ref olmaz");
    if (r.karar === "yok" && !r.not) err(ww, "yok kaydında not (neden) yazılmalı");
  }
}
for (const id of Object.keys(images)) if (!gosterilen.has(id)) err("img/kelime/index.json", id + " için uygun/degis kaydı yok");
for (const f of readdirSync(join(root, "img", "kelime"))) {
  if (f === "index.json") continue;
  const id = f.replace(/\.(webp|png|jpg)$/, "");
  if (!images[id]) err("img/kelime/" + f, "dizinde olmayan dosya (python3 scripts/kelime-gorsel.py kur siler)");
}
{
  const kh = readFileSync(join(root, "kelime", "index.html"), "utf8");
  const ad = { arasaac: /ARASAAC[\s\S]*CC BY-NC-SA 4\.0/, mulberry: /Mulberry Symbols[\s\S]*CC BY-SA 4\.0/, openmoji: /OpenMoji[\s\S]*CC BY-SA 4\.0/ };
  const kullanilan = new Set([...gosterilen].map((id) => secim[id].kaynak));
  for (const k of kullanilan) if (ad[k] && !ad[k].test(kh)) err("kelime/index.html", k + " görseli kullanılıyor ama .credit satırında lisansıyla anılmıyor");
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
  if (movers.length >= K.MAX_NEW) ok(fresh2.length === K.MAX_NEW && fresh2.every((q) => lib.byId[q.id].tier === 2), "Novakid bitince Movers gelir, Movers bitmeden Flyers gelmez");
}

/* ---------- Nova'dan tekrar (dinamik grup) ---------- */
{
  ok(K.novaGroup([]) === null && K.novaGroup(null) === null, "kelime yoksa Nova grubu yok");
  const kayit = Nv.oku(null);
  Nv.oturumEkle(kayit, { ozet: "x", tekrarKelimeleri: [
    { en: "swing", tr: "salıncak", ex: "I like the swing." }, { en: "went", tr: "gitti", ex: "We went to the sea." },
    { en: "has", tr: "var (o)", ex: "She has a cat." }, { en: "dolphin", tr: "yunus", ex: "" },
    { en: "ice cream", tr: "dondurma", ex: "I eat ice cream." }] }, { date: "2026-12-11", secs: 300 });
  const ng = K.novaGroup(kayit.kelimeler.concat([{ id: "kotu id", en: "x", tr: "y" }, { id: "nova-eksik", en: "x" }]));
  ok(ng && ng.source === "nova" && ng.id === K.NOVA_GROUP && ng.titleTr === "Nova'dan tekrar" && ng.words.length === 5, "Nova grubu: source nova, geçersizler ayıklanır");
  for (const w of ng.words) {
    ok(/^nova-[a-z0-9]+(-[a-z0-9]+)*$/.test(w.id) && /^[A-Za-z][A-Za-z ' -]*$/.test(w.en) && w.tr && !K.hasPic(w, images), "Nova kelimesi geçerli ve görselsiz: " + w.id);
    if (w.ex) ok(new RegExp("\\b" + w.en.split(" ")[0], "i").test(w.ex), "Nova örnek cümlesi kelimeyi içerir: " + w.id);
  }
  const lib2 = K.flatten(bank, [ng]);
  const tiers = lib2.groups.map((g) => K.tier(g));
  ok(tiers.every((t, i) => i === 0 || tiers[i - 1] <= t), "sıra: Novakid, Nova'dan tekrar, Movers, Flyers");
  ok(K.tier(ng) === 1 && lib2.words.length === wids.size + 5, "Nova kelimeleri kitaplıkta");
  ok(lib2.groups.findIndex((g) => g.source === "nova") > lib2.groups.findLastIndex((g) => !g.source) && lib2.groups.findIndex((g) => g.source === "nova") < lib2.groups.findIndex((g) => /^yle-/.test(g.source || "")), "Nova grubu Novakid'den sonra, Cambridge'den önce");
  // banka ile çakışan kimlik alınmaz
  const cak = K.flatten(bank, [{ ...ng, words: [{ ...ng.words[0], id: bank.groups[0].words[0].id }] }]);
  ok(cak.words.length === wids.size, "bankada olan kimlik dinamik gruptan alınmaz");
  // günlük set: Novakid'in yeni kelimesi çok olsa da Nova'ya en çok NOVA_SLOT yer
  const d = { words: {} };
  const set = K.buildSet(lib2, d, "2026-12-12", images, rng(3));
  const novaIn = set.filter((q) => lib2.byId[q.id].tier === 1);
  const novakidIn = set.filter((q) => lib2.byId[q.id].tier === 0);
  ok(novaIn.length === Math.min(K.NOVA_SLOT, 5), "ilk sette Nova'dan tekrar kelimeleri öncelikli: " + novaIn.length);
  ok(novakidIn.length === K.MAX_NEW - novaIn.length, "Novakid kelimeleri yine önce ve çoğunlukta");
  ok(!set.some((q) => lib2.byId[q.id].tier >= 2), "Cambridge, Novakid ve Nova'dan sonra");
  for (const q of novaIn) ok(q.type === "listenTr" || q.type === "trWord", "görselsiz Nova kelimesi yazılı soruda: " + q.type);
  // Novakid bitince Nova kelimelerinin hepsi Cambridge'den önce
  lib2.words.filter((w) => w.tier === 0).forEach((w) => { d.words[w.id] = { box: 3, due: "2027-02-01", seen: 1, right: 1, wrong: 0, last: "" }; });
  const set2 = K.buildSet(lib2, d, "2026-12-12", images, rng(4));
  const fresh = set2.filter((q) => !d.words[q.id]);
  ok(fresh.filter((q) => lib2.byId[q.id].tier === 1).length === 5 && fresh.filter((q) => lib2.byId[q.id].tier === 2).length === K.MAX_NEW - 5, "Novakid bitince önce tüm Nova kelimeleri, kalan yer Movers");
  // yanlış şıklar Nova kelimesinde de çalışır
  for (const w of lib2.words.filter((x) => x.tier === 1)) {
    const ds = K.distractors(lib2, w, 3, false, images, rng(1));
    ok(ds.length === 3 && !ds.some((x) => x.tr === w.tr || x.id === w.id), "Nova kelimesine yanlış şık: " + w.id);
  }
  // ezberlenen düşer
  const durum = { "nova-swing": { box: 5 } };
  const kh = readFileSync(join(root, "kelime", "index.html"), "utf8"), ka = readFileSync(join(root, "kelime", "app.js"), "utf8");
  ok(kh.indexOf("../shared/nova.js") > 0 && kh.indexOf("../shared/nova.js") < kh.indexOf('src="app.js"'), "Kelime Kâşifi shared/nova.js yükler");
  ok(/K\.flatten\(dersKilidi\(res\[0\]\), \[K\.novaGroup\(/.test(ka) && /kelimeleriBuda/.test(ka), "Kelime Kâşifi Nova grubunu kitaplığa katar");
  ok(Nv.kelimeleriBuda(kayit, durum) && !K.novaGroup(kayit.kelimeler).words.some((w) => w.id === "nova-swing"), "yıldıza çıkan Nova kelimesi gruptan düşer");
}

/* ---------- Nova ile Dersler: ders kelimeleri ders bitince açılır ---------- */
{
  const dersG = bank.groups.filter((g) => g.source === "nova-ders");
  ok(dersG.length === dersler.lessons.length, "her dersin Kelime Kâşifi grubu var");
  ok(dersG.every((g) => /^(Math|Science) words: /.test(g.title)), "ders grubu başlığı Math words: / Science words:");
  const kapali = D.kelimeKilidi(bank, null);
  ok(!kapali.groups.some((g) => g.source === "nova-ders") && kapali.groups.length === bank.groups.length - dersG.length, "hiç ders bitmeden ders kelimesi yok");
  ok(bank.groups.some((g) => g.source === "nova-ders"), "kilit bankanın kendisini değiştirmez");
  const bir = D.kelimeKilidi(bank, { dersler: { multiplication: { tamam: true, tarih: "2026-12-12" }, plants: { tamam: false } } });
  const acik = bir.groups.filter((g) => g.source === "nova-ders").map((g) => g.ders);
  ok(acik.join() === "multiplication", "yalnız biten dersin grubu açılır: " + acik);
  const libA = K.flatten(bir);
  ok(libA.byId.product && libA.byId.factor && !libA.byId.root, "biten dersin terimleri kitaplıkta, ötekiler yok");
  ok(K.tier(dersG[0]) === 0 && libA.groups.findIndex((g) => g.source === "nova-ders") > libA.groups.findLastIndex((g) => g.lesson), "ders grubu Novakid derslerinden sonra, Cambridge'den önce");
  ok(!libA.byId.product.emoji && !K.hasPic(libA.byId.product, images), "soyut terim (product) görselsiz: yazılı/sesli soruda");
  for (let i = 0; i < 20; i++) ok(["listenTr", "trWord"].includes(K.pickType(libA.byId.product, null, images, rng(i + 1))), "görselsiz terim yazılı soruda");
  const ka2 = readFileSync(join(root, "kelime", "app.js"), "utf8"), kh2 = readFileSync(join(root, "kelime", "index.html"), "utf8");
  ok(/kelimeKilidi\(/.test(ka2) && /gulce\.dersler/.test(ka2) && kh2.indexOf("../dersler/logic.js") > 0 && kh2.indexOf("../dersler/logic.js") < kh2.indexOf('src="app.js"'), "Kelime Kâşifi ders kilidini uygular (gulce.dersler)");
  ok(/"nova-ders"/.test(ka2), "kilit betiği yüklenemezse de ders grupları gizli kalır");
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
  ok(s.ilk === "2026-12-11" && !s.ogr, "ilk karşılaşma günü yazılır, henüz öğrenilmedi");
  K.record(d, "tent", true, "2026-12-14"); K.record(d, "tent", true, "2026-12-18");
  ok(d.words.tent.ogr === "2026-12-18" && d.words.tent.ilk === "2026-12-11", "4. yörüngeye çıktığı gün öğrenildi sayılır");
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
      if (needPic) ok(ds.every((x) => K.hasPic(x, images)), "resimli şıklar resimli kelimelerden: " + w.id);
    }
  }
}

// görselsiz kelimeler (yok/bekliyor ve Nova) hiçbir yörüngede resimli soru türüne girmez; emoji resim sayılmaz
{
  const gorselsiz = lib.words.filter((w) => !K.hasPic(w, images));
  ok(gorselsiz.length > 0 && gorselsiz.every((w) => ["yok", "bekliyor"].includes(secim[w.id].karar)), "görselsiz kelimelerin kaydı yok/bekliyor: " + gorselsiz.length);
  ok(!K.hasPic({ id: "x-yok", emoji: "😂" }, images), "emoji resim sayılmaz");
  const r = rng(11);
  for (const w of gorselsiz) for (let box = 0; box <= K.BOXES; box++) for (let i = 0; i < 12; i++) {
    const t = K.pickType(w, box ? { box } : null, images, r);
    ok(t !== "listenPic" && t !== "picWord", "görselsiz kelime resimli soruda değil: " + w.id + " " + t);
  }
  const resimli = lib.words.filter((w) => K.hasPic(w, images));
  ok(resimli.length === Object.keys(images).length, "her görsel bir kelimede");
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

console.log("Kelime Kâşifi: " + wids.size + " kelime, " + gids.size + " grup, " + Object.keys(images).length + " görsel (" +
  KARAR.map((k) => k + " " + Object.values(secim).filter((r) => r && r.karar === k).length).join(", ") + "); " + n + " test geçti");
