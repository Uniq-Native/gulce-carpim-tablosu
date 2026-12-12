// Nova ile Dersler → Kelime Kâşifi: her dersin terimlerini kelime/content/kelimeler.json'a statik grup olarak yazar
// (ders başına bir grup, source "nova-ders", ders: <ders id>). Gruplar dosyanın sonundadır; betik onları baştan yazar,
// öteki gruplara dokunmaz. Ders bitince grup Kelime Kâşifi'nde açılır (dersler/logic.js kelimeKilidi).
// Kelime bankasında zaten olan terim (aynı İngilizce ya da BENZER listesindeki tekil/çoğul) gruba girmez; o kelime
// Kelime Kâşifi'nde zaten var. Birden çok derste geçen terim (ör. quarter) yalnız ilk dersin grubuna girer.
// Görsel: Flux yok ("flux": false); emoji yalnız dersler.json'da terim birebir aynı şeyi gösteriyorsa yazılır,
// soyut terimler görselsizdir (Kelime Kâşifi onları yazılı/sesli soruda kullanır). CEFR seviyesi korunur;
// yeni terimler için ardından `python3 scripts/cefr-ekle.py`.
// Kullanım: node scripts/dersler-kelime.mjs           (yazar)
//           node scripts/dersler-kelime.mjs --check   (dosya güncel mi; CI ve test-dersler)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BANKA = join(root, "kelime", "content", "kelimeler.json");
const DERSLER = join(root, "dersler", "content", "dersler.json");
const BENZER = { bones: "bone" };
const KONU = { math: ["Math words", "Matematik"], science: ["Science words", "Fen"] };

export function slug(en) { return String(en).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }

/* bank: kelimeler.json (ders grupları dahil olabilir), dersler: dersler.json → ders grupları */
export function dersGruplari(bank, dersler) {
  const eski = {};
  const varEn = new Set(), varId = new Set();
  for (const g of bank.groups || []) {
    for (const w of g.words || []) {
      if (g.source === "nova-ders") { eski[w.id] = w; continue; }
      varEn.add(String(w.en).toLowerCase()); varId.add(w.id);
    }
  }
  const kullanilan = new Set();
  return (dersler.lessons || []).map((d) => {
    const words = [];
    for (const t of d.terimler || []) {
      const en = String(t.en), k = en.toLowerCase(), id = slug(en);
      if (varEn.has(k) || (BENZER[k] && varEn.has(BENZER[k])) || varId.has(id) || kullanilan.has(id)) continue;
      kullanilan.add(id);
      const w = { id, en, tr: t.tr };
      if (t.emoji) w.emoji = t.emoji;
      w.ex = t.ex; w.flux = false;
      if (eski[id] && eski[id].cefr) w.cefr = eski[id].cefr;
      words.push(w);
    }
    const [en, tr] = KONU[d.konu];
    return { id: "ders-" + d.id, title: en + ": " + d.baslik, titleTr: tr + ": " + d.baslikTr, source: "nova-ders", ders: d.id, words };
  });
}

function grupMetni(g) {
  const bas = ["id", "title", "titleTr", "source", "ders"].map((k) => JSON.stringify(k) + ": " + JSON.stringify(g[k])).join(", ");
  const sat = g.words.map((w) => "        { " + Object.keys(w).map((k) => JSON.stringify(k) + ": " + JSON.stringify(w[k])).join(", ") + " }");
  return "    {\n      " + bas + ",\n      \"words\": [\n" + sat.join(",\n") + "\n      ]\n    }";
}

/* Metinden eski ders gruplarını atıp yenilerini sona ekler */
export function yeniMetin(metin, gruplar) {
  const isaret = "\n    {\n      \"id\": \"ders-";
  let i = metin.indexOf(isaret), govde;
  if (i >= 0) govde = metin.slice(0, metin.lastIndexOf(",", i));
  else {
    const son = metin.lastIndexOf("\n  ]");
    govde = metin.slice(0, son);
  }
  return govde + ",\n" + gruplar.map(grupMetni).join(",\n") + "\n  ]\n}\n";
}

const ana = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (ana) {
  const metin = readFileSync(BANKA, "utf8");
  const bank = JSON.parse(metin), dersler = JSON.parse(readFileSync(DERSLER, "utf8"));
  const gruplar = dersGruplari(bank, dersler);
  const yeni = yeniMetin(metin, gruplar);
  JSON.parse(yeni);
  if (process.argv.includes("--check")) {
    if (yeni !== metin) { console.error("kelimeler.json ders grupları güncel değil: node scripts/dersler-kelime.mjs"); process.exit(1); }
    console.log("ders grupları güncel: " + gruplar.length + " grup");
  } else {
    writeFileSync(BANKA, yeni);
    for (const g of gruplar) console.log(g.id + ": " + g.words.length + " kelime (" + g.words.map((w) => w.en).join(", ") + ")");
  }
}
