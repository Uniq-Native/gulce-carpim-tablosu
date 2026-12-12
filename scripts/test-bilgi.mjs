// Günün bilgisi testi: node scripts/test-bilgi.mjs
// content/bilgi.json şeması (schema 1, konular, facts[{konu, text}]), en az 150 bilgi, her konudan en az 15,
// kısa metin, tekrar yok; shared/bilgi.js sırasında aynı konu arka arkaya gelmez ("Bir tane daha" dahil).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const W = join(dirname(fileURLToPath(import.meta.url)), "..");
const B = createRequire(import.meta.url)(join(W, "shared/bilgi.js"));
const data = JSON.parse(readFileSync(join(W, "content/bilgi.json"), "utf8"));
const KONULAR = ["Uzay", "Hayvanlar", "İnsan vücudu", "Doğa ve dünya", "Bilim", "Matematik", "Tarih", "Bitkiler", "Okyanus", "İcatlar"];
let hata = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { hata++; console.error("HATA:", m); } };

ok(data.schema === 1, "schema 1 olmalı");
ok(data.title === "Günün bilgisi", "title 'Günün bilgisi' olmalı");
ok(Array.isArray(data.konular) && KONULAR.every((k) => data.konular.includes(k)) && data.konular.length === KONULAR.length, "konular listesi: " + KONULAR.join(", "));
ok(Array.isArray(data.facts) && data.facts.length >= 150, "en az 150 bilgi (" + (data.facts || []).length + ")");
const say = {}, gor = new Set();
for (const f of data.facts || []) {
  const w = JSON.stringify(f).slice(0, 80);
  ok(f && typeof f.text === "string" && f.text.trim().length >= 15, "text gerekli: " + w);
  ok(typeof f.konu === "string" && data.konular.includes(f.konu), "konu listede olmalı: " + w);
  ok(Object.keys(f).every((k) => k === "konu" || k === "text"), "yalnız konu ve text alanları: " + w);
  ok(f.text.length <= 170, "kısa olmalı (en çok 170 karakter): " + w);
  ok((f.text.match(/[.!?…](\s|$)/g) || []).length <= 2, "en çok 2 cümle: " + w);
  ok(!/https?:\/\/|<[a-z]/i.test(f.text), "link ya da HTML yok: " + w);
  ok(!gor.has(f.text), "tekrar eden bilgi: " + w); gor.add(f.text);
  say[f.konu] = (say[f.konu] || 0) + 1;
}
for (const k of KONULAR) ok((say[k] || 0) >= 15, k + " konusundan en az 15 bilgi (" + (say[k] || 0) + ")");

const liste = B.sirala(data);
ok(liste.length === data.facts.length, "sıra bütün bilgileri içermeli");
for (let i = 1; i < liste.length; i++) ok(liste[i].konu !== liste[i - 1].konu, "arka arkaya aynı konu: " + i + " " + liste[i].konu);
for (let i = 0; i < liste.length; i++) { const j = B.sonraki(liste, i); ok(j !== i && liste[j].konu !== liste[i].konu, "Bir tane daha aynı konuyu verdi: " + i); }
const gunler = new Set();
for (let d = 0; d < 10; d++) gunler.add(liste[B.gunun(liste, new Date(2026, 11, 12 + d))].konu);
ok(gunler.size >= 5, "art arda 10 günde konular çeşitlenmeli (" + gunler.size + ")");
for (let d = 0; d < 400; d++) {
  const a = B.gunun(liste, new Date(2026, 0, 1 + d)), b = B.gunun(liste, new Date(2026, 0, 2 + d));
  ok(liste[a].konu !== liste[b].konu, "ardışık günlerde aynı konu: " + d);
}
// tek konulu içerikte de çökmez
ok(B.sirala({ facts: [{ konu: "A", text: "x" }, { konu: "A", text: "y" }] }).length === 2, "tek konu");
ok(B.sonraki([], 0) === -1 && B.gunun([], new Date()) === -1, "boş liste");

if (hata) { console.error(`\n${hata}/${n} denetim başarısız`); process.exit(1); }
console.log(`Günün bilgisi testi geçti: ${data.facts.length} bilgi, ${Object.keys(say).length} konu, ${n} denetim`);
