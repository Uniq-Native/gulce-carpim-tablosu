// Veli ekranı "Bu hafta" kartı ve seviye ilerlemesi testleri. node scripts/test-hafta.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const H = require(join(root, "veli", "hafta.js"));
const bank = JSON.parse(readFileSync(join(root, "kelime", "content", "kelimeler.json"), "utf8"));
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

/* ---------- saat dilimi ---------- */
// Pazar 23:30 İstanbul = Pazar 20:30 UTC: hâlâ aynı hafta
eq(H.istanbulGunu(Date.parse("2026-12-13T20:30:00Z")), "2026-12-13", "pazar 23:30 İstanbul");
// Pazartesi 00:30 İstanbul = Pazar 21:30 UTC: yeni hafta (UTC'de hâlâ pazar)
eq(H.istanbulGunu(Date.parse("2026-12-13T21:30:00Z")), "2026-12-14", "pazartesi 00:30 İstanbul, UTC'de pazar");
eq(H.istanbulGunu(new Date("2026-12-31T21:00:00Z")), "2027-01-01", "yılbaşı gece yarısı İstanbul");
eq(H.istanbulGunu(Date.parse("2026-07-01T20:59:00Z")), "2026-07-01", "yazın da UTC+3 (yaz saati yok)");

/* ---------- hafta sınırı ---------- */
eq(H.haftaBasi("2026-12-14"), "2026-12-14", "pazartesi kendi haftasının başı");
eq(H.haftaBasi("2026-12-13"), "2026-12-07", "pazar önceki pazartesiye bağlı");
eq(H.haftaBasi("2026-12-16"), "2026-12-14", "çarşamba");
eq(H.haftaBasi("2027-01-01"), "2026-12-28", "yıl geçişi");
eq(H.haftaBasi("2028-03-01"), "2028-02-28", "artık yıl");
eq(H.haftaGunleri("2026-12-28"), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"], "7 gün, yıl geçişi");

/* ---------- boş ve bozuk veri ---------- */
for (const d of [undefined, null, {}, { "gulce.stats": null, "gulce.kelime": "x", "gulce.nova": { oturumlar: "y" } },
  { "gulce.okuma": { sessions: [null, { date: 5 }, { date: "dün" }] }, "gulce.kelime": { words: { a: null } } }]) {
  const o = H.ozet(d, Date.parse("2026-12-16T10:00:00Z"));
  ok(o.bos && o.moduller.length === 0 && o.kiyas.length === 0 && o.zorlanan.length === 0, "boş/bozuk veri hata vermez, boş özet");
  eq([o.bas, o.son, o.bugun, o.buHafta], ["2026-12-14", "2026-12-20", "2026-12-16", true], "boş veride de hafta sınırları");
}
eq(H.seviyeIlerlemesi(null, null), [], "seviye: boş banka");
eq(H.seviyeIlerlemesi({ groups: [{ words: [{ id: "a", cefr: "A1" }, { id: "b", cefr: "B2" }, { id: "c" }, null] }] }, undefined),
  [{ seviye: "A1", ogrenilen: 0, toplam: 1 }], "seviye: B2 ve etiketsiz sayılmaz, kayıt yoksa 0");

/* ---------- dolu hafta ---------- */
const data = {
  "gulce.stats": { sessions: [
    { date: "2026-12-14", asked: 20, correct: 18, secs: 300 },
    { date: "2026-12-14", asked: 10, correct: 9, secs: 120 },
    { date: "2026-12-20", asked: 15, correct: 15, secs: 200 },   // pazar: bu hafta
    { date: "2026-12-21", asked: 99, correct: 99, secs: 999 },   // sonraki pazartesi: dışarıda
    { date: "2026-12-13", asked: 12, correct: 6, secs: 180 }     // önceki pazar: geçen hafta
  ] },
  "gulce.kelime": {
    sessions: [{ date: "2026-12-15", total: 12, correct: 10, secs: 400, up: 3 }],
    words: {
      tent: { box: 4, seen: 4, ilk: "2026-12-01", ogr: "2026-12-15", last: "2026-12-15" },
      map: { box: 1, seen: 1, ilk: "2026-12-15", last: "2026-12-15" },
      old1: { box: 2, seen: 1, last: "2026-12-16" },                // ilk yok, bir kez görülmüş: yeni
      old2: { box: 3, seen: 5, last: "2026-12-16" },                // ilk yok, çok görülmüş: yeni değil
      prev: { box: 1, seen: 1, ilk: "2026-12-09", last: "2026-12-09" }
    }
  },
  "gulce.konusma": { sessions: [{ date: "2026-12-16", time: "18:00", secs: 600 }, { date: "2026-12-17", secs: 540 }] },
  "gulce.okuma": { sessions: [{ date: "2026-12-17", story: "s1", title: "Bir", secs: 240 }] },
  "gulce.nova": {
    oturumlar: [
      { date: "2026-12-16", zorlandigi: ["past tense", "Kitchen"] },
      { date: "2026-12-17", zorlandigi: ["kitchen", "kitchen"], tur: "okuma", okuma: { takildigi: ["through", "Past tense"] } },
      { date: "2026-12-10", zorlandigi: ["eski"] }
    ],
    kelimeler: [{ id: "nova-kitchen", en: "kitchen", tr: "mutfak", eklendi: "2026-12-16" }, { id: "nova-x", en: "x", tr: "x", eklendi: "2026-12-02" }]
  }
};
// Perşembe 17 Aralık, İstanbul 01:30 (UTC'de 16 Aralık 22:30)
const o = H.ozet(data, Date.parse("2026-12-16T22:30:00Z"));
eq(o.bugun, "2026-12-17", "bugün İstanbul'a göre");
ok(!o.bos, "dolu");
const m = Object.fromEntries(o.moduller.map((x) => [x.key, x]));
eq(Object.keys(m).sort(), ["gulce.kelime", "gulce.konusma", "gulce.okuma", "gulce.stats"], "yalnız çalışılan modüller");
eq([m["gulce.stats"].gun, m["gulce.stats"].oturum, m["gulce.stats"].soru, m["gulce.stats"].dogru, m["gulce.stats"].sn], [2, 3, 45, 42, 620], "çarpım: pazartesi ve pazar dahil, sonraki pazartesi hariç");
eq([m["gulce.konusma"].sn, m["gulce.konusma"].oturum, m["gulce.konusma"].soru], [1140, 2, 0], "konuşma: süre ve sohbet, soru yok");
eq(o.konusma, { sn: 1140, sayi: 2 }, "konuşma dakikası");
eq(o.okuma, { sn: 240, sayi: 1 }, "okuma dakikası");
eq(o.aktifGun, 5, "aktif gün: 14, 15, 16, 17, 20");
eq(o.soru, 45 + 12, "toplam soru");
eq(o.kelime, { yeni: 2, ogrenilen: 1, ogrKaydiVar: true, novaEklenen: 1 }, "kelime: ilk/ogr günleri ve eski kayıt yedeği");
eq(o.zorlanan, [{ metin: "Kitchen", sayi: 2 }, { metin: "past tense", sayi: 2 }, { metin: "through", sayi: 1 }], "zorlananlar: oturum başına bir, takıldıkları dahil, eski hafta hariç");
const kiyas = Object.fromEntries(o.kiyas.map((x) => [x.ad, [x.bu, x.onceki]]));
eq(kiyas["Çalıştığı gün"], [5, 1], "kıyas: gün");
eq(kiyas["Çözdüğü soru"], [57, 12], "kıyas: soru");
eq(kiyas["Toplam süre"], [Math.round((620 + 400 + 1140 + 240) / 60), 3], "kıyas: dakika");
eq(kiyas["Yeni kelime"], [2, 1], "kıyas: yeni kelime");
eq(kiyas["Nova ile dakika"], [Math.round(1140 / 60), 0], "kıyas: Nova dakikası (konuşma + ders)");
eq(o.novaSn, 1140, "Nova saniyesi");
ok(o.oncekiVeriVar, "geçen haftada veri var");
/* yığılmış çubuk için gün gün modül saniyeleri */
eq(o.gunluk.map((g) => g.gun), o.gunler, "gunluk: haftanın 7 günü");
eq(o.gunluk[0], { gun: "2026-12-14", sn: 420, parcalar: [{ key: "gulce.stats", ad: "Çarpım Makinesi", sn: 420 }] }, "gunluk: pazartesi iki çarpım seti toplanır");
eq(o.gunluk[3].parcalar.map((p) => [p.key, p.sn]), [["gulce.okuma", 240], ["gulce.konusma", 540]], "gunluk: perşembe okuma + konuşma (MODULLER sırası)");
eq(o.gunluk.reduce((a, g) => a + g.sn, 0), o.sn, "gunluk toplamı haftalık süreye eşit");
eq(o.gunluk[5], { gun: "2026-12-19", sn: 0, parcalar: [] }, "gunluk: boş gün");
{
  const yalniz = H.ozet({ "gulce.stats": { sessions: [{ date: "2026-12-15", asked: 5, correct: 5, secs: 60 }] } }, Date.parse("2026-12-16T10:00:00Z"));
  ok(!yalniz.oncekiVeriVar && !yalniz.bos, "geçen hafta boşsa oncekiVeriVar false");
  ok(H.ozet({}, Date.parse("2026-12-16T10:00:00Z")).gunluk.every((g) => g.sn === 0 && g.parcalar.length === 0), "boş veride gunluk sıfır");
}

/* ---------- Nova ile Dersler ---------- */
{
  const dd = { ...data, "gulce.dersler": { sessions: [
    { date: "2026-12-15", time: "17:00", ders: "multiplication", konu: "math", secs: 420, tamam: true },
    { date: "2026-12-16", time: "17:00", ders: "plants", konu: "science", secs: 200, tamam: false },
    { date: "2026-12-08", ders: "even-odd", konu: "math", secs: 300, tamam: true }] } };
  const od = H.ozet(dd, Date.parse("2026-12-16T22:30:00Z"));
  const md = od.moduller.find((x) => x.key === "gulce.dersler");
  ok(md && md.ad === "Nova ile Dersler" && md.birim === "ders" && md.oturum === 2 && md.sn === 620 && md.soru === 0, "dersler haftalık tabloda: " + JSON.stringify(md));
  eq(od.dersler, { sn: 620, sayi: 2, tamam: 1 }, "dersler: süre, oturum, biten ders");
  eq(H.ozet(data, Date.parse("2026-12-16T22:30:00Z")).dersler, { sn: 0, sayi: 0, tamam: 0 }, "ders yoksa sıfır");
  const va = readFileSync(join(root, "veli", "hafta.js"), "utf8") + readFileSync(join(root, "veli", "app.js"), "utf8");
  ok(/o\.dersler/.test(va) && /"gulce\.dersler"/.test(va), "veli ekranı haftalık özette dersleri gösterir");
}

/* ---------- geçen hafta ---------- */
const g = H.ozet(data, Date.parse("2026-12-16T22:30:00Z"), 1);
eq([g.bas, g.son, g.buHafta], ["2026-12-07", "2026-12-13", false], "geçen hafta sınırları");
eq(g.moduller.map((x) => [x.key, x.soru]), [["gulce.stats", 12]], "geçen hafta yalnız pazar çalışması");
eq(g.zorlanan, [{ metin: "eski", sayi: 1 }], "geçen haftanın zorlananları");
eq(g.kiyas.find((x) => x.ad === "Çalıştığı gün"), { ad: "Çalıştığı gün", bu: 1, onceki: 0, birim: "gün" }, "geçen hafta kendi öncesiyle kıyaslanır");
ok(H.ozet(data, Date.parse("2026-12-16T22:30:00Z"), 3).bos, "üç hafta önce boş");

/* ---------- seviye ilerlemesi (gerçek banka) ---------- */
const sv = H.seviyeIlerlemesi(bank, { [bank.groups[0].words[0].id]: { box: 5 } });
eq(sv.map((x) => x.seviye), ["A1", "A2", "B1"], "bankada üç seviye de var");
const etiketli = bank.groups.flatMap((g) => g.words).filter((w) => w.cefr).length;
eq(sv.reduce((a, x) => a + x.toplam, 0), etiketli, "toplamlar etiketli kelime sayısı");
eq(sv.reduce((a, x) => a + x.ogrenilen, 0), bank.groups[0].words[0].cefr ? 1 : 0, "5. yörüngedeki kelime öğrenildi sayılır");
eq(H.seviyeIlerlemesi({ groups: [{ words: [{ id: "a", cefr: "A2" }, { id: "b", cefr: "A2" }] }] }, { a: { box: 3 }, b: { box: 4 } }),
  [{ seviye: "A2", ogrenilen: 1, toplam: 2 }], "öğrenildi sınırı 4. yörünge");

console.log("Bu hafta / seviye: " + n + " test geçti");
