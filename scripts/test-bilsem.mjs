// BİLSEM Deneme Uçuşu mantık testleri: node scripts/test-bilsem.mjs
// Her türde ve seviyede: 4 farklı seçenek, tek doğru cevap, SVG'de NaN/undefined yok,
// deneme dağılımı ve sırası, bazı türlerde cevabın yeniden hesaplanması.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const L = require(join(dirname(fileURLToPath(import.meta.url)), "..", "bilsem", "logic.js"));

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const bad = /NaN|undefined|Infinity/;

for (let seed = 1; seed <= 1500; seed++) {
  const r = rng(seed);
  for (const t of L.TYPES) for (const lv of [1, 2, 3]) {
    const q = L.make(t, lv, r), w = `${t}/${lv}/seed ${seed}`;
    ok(q.type === t && q.level === lv, w + ": tür/seviye");
    ok(q.options.length === 4 && q.keys.length === 4, w + ": 4 seçenek");
    ok(new Set(q.keys).size === 4, w + ": seçenekler birbirinden farklı " + q.keys.join(" / "));
    ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, w + ": cevap 0-3");
    ok(q.ask && q.why && q.secs > 0, w + ": yönerge, açıklama, süre");
    for (const s of [q.stem, q.memo, ...q.options]) if (s) ok(!bad.test(s) && s.startsWith("<svg"), w + ": SVG düzgün");
    ok(!bad.test(q.why), w + ": açıklama düzgün: " + q.why);
    if (t === "sayi" || t === "kup" || (t === "kodlama" && lv > 1)) {
      const v = Number(q.keys[q.answer]);
      ok(v >= 0 && v <= 100, w + ": sayı 0-100");
      const m = /= (\d+)\.$/.exec(q.why) || /Toplam: (\d+)\./.exec(q.why);
      if (m) ok(Number(m[1]) === v, w + ": açıklamadaki sonuç cevapla aynı");
    }
    if (t === "kodlama" && lv === 1) ok(/: (\d{3})\.$/.exec(q.why)[1] === q.keys[q.answer], w + ": şifre cevabı");
    if (t === "hafiza") ok(q.memo && q.memoSecs >= 4, w + ": hafıza ekranı");
    if (t === "farkli") {
      // doğru seçenek, her özellikte tek kalan; diğer üçü o özellikte aynı
      const parts = q.keys.map(k => k.split("|"));
      const odd = parts[q.answer], rest = parts.filter((_, i) => i !== q.answer);
      const diffProps = odd.map((v, i) => rest.every(p => p[i] === rest[0][i]) && v !== rest[0][i]);
      ok(diffProps.some(Boolean), w + ": farklı olanın ayırt edici özelliği var");
      for (let i = 0; i < 4; i++) {
        const others = parts.filter((_, j) => j !== i);
        const uniqueOdd = parts[i].some((v, p) => others.every(o => o[p] === others[0][p]) && v !== others[0][p]);
        if (i !== q.answer) ok(!uniqueOdd, w + ": başka seçenek de farklı sayılamaz");
      }
    }
  }
}
for (let seed = 1; seed <= 300; seed++) {
  const full = L.exam("full", rng(seed)), short = L.exam("short", rng(seed + 7));
  ok(full.length === 40, "tam deneme 40 soru");
  ok(short.length === 18, "kısa deneme 18 soru");
  for (const ex of [full, short]) {
    for (let i = 1; i < ex.length; i++) ok(ex[i].type !== ex[i - 1].type, "aynı tür art arda gelmez");
    ok(ex[0].level === 1 && ex[ex.length - 1].level === 3, "zorluk sona doğru artar");
  }
  const cnt = {}; full.forEach(q => { cnt[q.type] = (cnt[q.type] || 0) + 1; });
  for (const t of L.TYPES) ok(cnt[t] === L.FULL[t], "tam deneme dağılımı " + t);
  const pr = L.practice("kup", rng(seed));
  ok(pr.length === 6 && pr.every(q => q.type === "kup"), "çalışma seti");
}
console.log("BİLSEM testleri geçti: " + n + " kontrol");
