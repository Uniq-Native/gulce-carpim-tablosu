// Uzay Yolculuğu testleri: node scripts/test-yolculuk.mjs
// Yakıt kuralı, durak ilerlemesi, rozetler, kaydın korunması; durak içeriği (görsel, künye, bilgi) ve sw.js kabuğu.
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Y = require(join(root, "yolculuk", "logic.js"));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const KEYS = ["gulce.stats", "gulce.kelime", "gulce.okuma", "gulce.dersler", "gulce.konusma"];
const ses = (...d) => ({ sessions: d.map((x) => (typeof x === "string" ? { date: x } : x)) });

// --- rota
ok(Y.DURAKLAR.length >= 20, "en az 20 durak");
ok(new Set(Y.DURAKLAR.map((d) => d.id)).size === Y.DURAKLAR.length, "durak id'leri tekrarsız");
eq([Y.maliyet(0), Y.maliyet(1), Y.maliyet(2), Y.maliyet(21)], [4, 6, 8, 8], "maliyetler");
for (const d of Y.DURAKLAR) ok(d.ad && d.yonelme && d.yonelme !== d.ad, d.id + ": ad ve yönelme");

// --- yakıt kuralı: modül başına günde 1
let g = Y.gunlukYakit(KEYS, {
  "gulce.stats": ses("2026-12-01", "2026-12-01", "2026-12-02"),
  "gulce.kelime": ses("2026-12-01"),
  "gulce.dersler": ses({ date: "2026-12-01", tamam: false }, { date: "2026-12-02", tamam: true }),
  "gulce.konusma": ses({ date: "2026-12-01", secs: 30 }, { date: "2026-12-02", secs: 75 }),
  "gulce.okuma": { sessions: [{ date: "bozuk" }, null, { nodate: 1 }] },
  "gulce.bilinmeyen": ses("2026-12-01")
});
eq(g, { "2026-12-01": ["gulce.kelime", "gulce.stats"], "2026-12-02": ["gulce.dersler", "gulce.konusma", "gulce.stats"] }, "günlük yakıt");
eq(Y.gunlukYakit(KEYS, {}), {}, "kayıt yoksa boş");
eq(Y.gunlukYakit(KEYS, { "gulce.stats": "bozuk", "gulce.kelime": { sessions: "x" } }), {}, "bozuk kayıt hata vermez");
ok(Y.toplamYakit(g) === 5, "toplam yakıt 5");

// --- konum
eq(Y.konum(0), { ulasilan: 0, bitti: false, sonraki: Y.DURAKLAR[0], bacak: 4, dolu: 0, kalan: 4 }, "başlangıç");
eq(Y.konum(3).kalan, 1, "Ay'a 1 kaldı");
eq(Y.konum(4).ulasilan, 1, "4 yakıtta Ay");
eq([Y.konum(9).ulasilan, Y.konum(9).dolu], [1, 5], "9 yakıt: Ay, Venüs yolunda 5");
eq(Y.konum(10).ulasilan, 2, "10 yakıtta Venüs");
eq(Y.konum(18).ulasilan, 3, "18 yakıtta Merkür");
const hepsi = Y.DURAKLAR.reduce((a, _, i) => a + Y.maliyet(i), 0);
ok(Y.konum(hepsi - 1).ulasilan === Y.DURAKLAR.length - 1 && !Y.konum(hepsi - 1).bitti, "son durağa 1 kala");
ok(Y.konum(hepsi).bitti && Y.konum(hepsi + 50).ulasilan === Y.DURAKLAR.length, "rota bitti");
ok(Y.serit(Y.konum(hepsi)) === "Bütün rota tamam!", "bitiş cümlesi");
ok(Y.serit(Y.konum(16)) === "Mars'a 2 yakıt kaldı" || Y.konum(16).sonraki.id !== "mars", "şerit cümlesi");
ok(Y.serit(Y.konum(0)) === "Ay'a 4 yakıt kaldı", "şerit: Ay'a 4 yakıt kaldı");
// ölçek: günde 3-4 modül → 2-3 günde bir durak
ok(Y.maliyet(5) / 3.5 >= 2 && Y.maliyet(5) / 3.5 <= 3, "günde 3,5 yakıtla 2-3 günde bir durak");

// --- seriler
eq(Y.seriler({ "2026-12-01": ["a"], "2026-12-02": ["a"], "2026-12-03": ["a"], "2026-12-05": ["a"] }, "2026-12-05"), { simdi: 1, enUzun: 3 }, "seri");
eq(Y.seriler({ "2026-12-03": ["a"], "2026-12-04": ["a"] }, "2026-12-05"), { simdi: 2, enUzun: 2 }, "bugün yoksa dünden say");
eq(Y.seriler({ "2026-12-31": ["a"], "2027-01-01": ["a"] }, "2027-01-01"), { simdi: 2, enUzun: 2 }, "yıl dönümü");
eq(Y.seriler({ "2026-12-03": [] }, "2026-12-03"), { simdi: 0, enUzun: 0 }, "boş gün sayılmaz");

// --- hesapla: rozetler, kayıt korunur, gereksiz yazma yok
const gunler7 = {};
for (let d = 1; d <= 7; d++) gunler7["2026-12-0" + d] = d === 3 ? KEYS.slice(0, 4) : ["gulce.stats"];
let r = Y.hesapla({ v: 1, gunler: gunler7, rozetler: {}, gorulen: [] }, KEYS, {}, "2026-12-07");
ok(r.toplam === 10 && r.konum.ulasilan === 2, "10 yakıt, 2 durak");
ok(r.kayit.rozetler.seri3 && r.kayit.rozetler.seri7 && !r.kayit.rozetler.seri14, "seri rozetleri");
ok(r.kayit.rozetler.dolu4 && !r.kayit.rozetler.kasif, "dolu depo var, kâşif yok");
ok(r.kayit.rozetler["durak-ay"] && r.kayit.rozetler["durak-venus"] && !r.kayit.rozetler["durak-merkur"], "durak rozetleri");
eq(r.gorulmemis, ["ay", "venus"], "kartı açılmamış duraklar");
ok(r.degisti && r.yeniRozetler.length === 5, "yeni rozetler");
const sonra = Y.gordu(r.kayit, "ay");
eq(sonra.gorulen, ["ay"], "gördü");
let r2 = Y.hesapla(sonra, KEYS, {}, "2026-12-08");
eq(r2.gorulmemis, ["venus"], "Ay görüldü");
ok(!r2.degisti && r2.yeniRozetler.length === 0, "değişiklik yoksa yazılmaz");
ok(r2.seri.simdi === 7 && r2.bugunYakit === 0, "bugün yakıt yok, seri dünden sürer");

// modül oturumları kısalsa da (eski oturumlar silinse de) yakıt kaybolmaz
let r3 = Y.hesapla(sonra, KEYS, { "gulce.kelime": ses("2026-12-08"), "gulce.okuma": ses("2026-12-08") }, "2026-12-08");
ok(r3.toplam === 12 && r3.bugunYakit === 2 && r3.degisti, "eski günler korunur, yeni gün eklenir");
// rozet bir kez kazanılınca kalır (kayıt bozulsa bile tarih korunur)
let r4 = Y.hesapla({ v: 1, gunler: {}, rozetler: { seri30: "2026-01-01" }, gorulen: [] }, KEYS, {}, "2026-12-08");
ok(r4.kayit.rozetler.seri30 === "2026-01-01" && !r4.degisti, "rozet kalır");
// boş kayıt + yakıt yok: yazma yok (buluta boş kayıt gitmez)
ok(!Y.hesapla(null, KEYS, {}, "2026-12-08").degisti, "boş durumda yazma yok");
// kâşif: her modülden en az bir yakıt
const herbiri = {}; KEYS.forEach((k, i) => (herbiri[k] = ses({ date: "2026-11-1" + i, tamam: true, secs: 120 })));
ok(Y.hesapla(null, KEYS, herbiri, "2026-12-08").kayit.rozetler.kasif, "kâşif rozeti");
// bozuk kayıt hata vermez
ok(Y.hesapla({ gunler: "x", rozetler: [1], gorulen: "y" }, KEYS, null, "2026-12-08").toplam === 0, "bozuk kayıt");
ok(Y.ANAHTAR === "gulce.yolculuk" && /^gulce\.[A-Za-z0-9]+$/.test(Y.ANAHTAR), "anahtar bulut eşitlemesine uygun");

// --- içerik: duraklar.json
const icerik = JSON.parse(readFileSync(join(root, "yolculuk", "content", "duraklar.json"), "utf8"));
ok(icerik.schema === 1, "schema 1");
eq(icerik.duraklar.map((d) => d.id), Y.DURAKLAR.map((d) => d.id), "içerik ve rota aynı sırada");
const ATIF = /nasa'?ya göre|according to nasa|nasa says|nasa'nın verdiği/i;
for (const d of icerik.duraklar) {
  ok(d.en && /^[A-Z]/.test(d.en), d.id + ": İngilizce ad");
  ok(Array.isArray(d.bilgiler) && d.bilgiler.length >= 3 && d.bilgiler.length <= 4, d.id + ": 3-4 bilgi");
  for (const b of d.bilgiler) {
    ok(b.tr && b.en && b.tr.length <= 140 && b.en.length <= 110, d.id + ": bilgi kısa: " + b.tr);
    ok(!ATIF.test(b.tr) && !ATIF.test(b.en), d.id + ": NASA atfı yok");
  }
  ok(d.kaynaklar.length && d.kaynaklar.every((u) => u.startsWith("https://science.nasa.gov/")), d.id + ": kaynak NASA Science");
  ok(d.gorsel === "img/yolculuk/" + d.id + ".webp" && existsSync(join(root, d.gorsel)), d.id + ": görsel var");
  const kb = statSync(join(root, d.gorsel)).size / 1024;
  ok(kb > 1 && kb <= 130, d.id + ": görsel küçük (" + kb.toFixed(0) + " KB)");
  ok(d.kunye && d.kunye.nasa_id && d.kunye.kredi && d.kunye.sayfa.startsWith("https://images.nasa.gov/details/"), d.id + ": künye");
}

// --- sw.js: yeni dosyalar kabukta
const sw = readFileSync(join(root, "sw.js"), "utf8");
for (const f of ["yolculuk/", "yolculuk/index.html", "yolculuk/app.js", "yolculuk/logic.js", "yolculuk/style.css", "yolculuk/content/duraklar.json"])
  ok(sw.includes('"' + f + '"'), "sw.js SHELL: " + f);
for (const d of Y.DURAKLAR) ok(sw.includes('"img/yolculuk/' + d.id + '.webp"'), "sw.js SHELL görsel: " + d.id);

console.log("Uzay Yolculuğu testleri geçti: " + n + " kontrol");
