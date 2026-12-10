// Bölme Atölyesi mantık testleri: node scripts/test-bolme.mjs
// Soru üretimi MEB 3. sınıf sınırlarında mı, cevaplar tutarlı mı, sesli sayı okuma, günlük set.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const L = require(join(dirname(fileURLToPath(import.meta.url)), "..", "bolme", "logic.js"));

// tekrarlanabilir rastgele
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

for (let seed = 1; seed <= 3000; seed++) {
  const r = rng(seed);
  for (const t of L.TYPES) {
    const s = L.make(t, r), p = L.parts(s);
    ok(p.a >= 1 && p.a <= 100, `${t}: bölünen 1-100 (${p.a})`);
    ok(p.b >= 2 && p.b <= 10, `${t}: bölen 2-10 (${p.b})`);
    ok(p.q >= 1 && p.q <= 10, `${t}: bölüm 1-10 (${p.q})`);
    ok(p.r < p.b, `${t}: kalan bölenden küçük`);
    ok(!/undefined|NaN/.test(L.describe(s)), `${t}: açıklama düzgün: ${L.describe(s)}`);
    if (t === "terim") ok(new Set([p.a, p.b, p.q, p.r]).size === 4 && L.ROLES.includes(s.role), "terim: dört sayı farklı");
    if (t === "paylas") ok(p.a <= 30 && p.b <= 6 && L.SHARE[s.theme], "paylas: ekrana sığar");
    if (t === "grupla") ok(p.a <= 30 && p.b <= 5 && L.GROUP[s.theme], "grupla: ekrana sığar");
    if (t === "kontrol") {
      const right = s.q * s.b + s.r === s.a && s.r < s.b;
      ok(L.answerOf(s) === right, "kontrol: cevap");
      ok(right ? L.kontrolReason(s) === "" : L.kontrolReason(s) !== "", "kontrol: neden");
      ok(s.q >= 1 && s.r >= 0, "kontrol: gösterilen sayılar pozitif");
    }
    if (t === "bulmaca") {
      const v = { bolunen: p.a, bolen: p.b, bolum: p.q, kalan: p.r };
      ok(L.answerOf(s) === v[s.find], "bulmaca: cevap");
      if (s.find === "bolen") ok((p.a - p.r) / p.q === p.b && p.r < p.b, "bulmaca: bölen tek çözümlü");
    }
    if (t === "sagla") ok(L.answerOf(s) === p.q * p.b + p.r, "sagla: cevap");
  }
}

// sesli sayı
const cases = { "23": 23, "yirmi üç": 23, "yirmiüç": 23, "Yirmi Üç": 23, "cevap otuz altı": 36, "sıfır": 0, "on": 10, "kırk sekiz": 48,
  "yüz": 100, "doksan dokuz": 99, "bilmiyorum": null, "": null, "beş": 5, "sanırım 7": 7, "altmış": 60, "sonra beş": 5, "on iki": 12, "yüz": 100, "dört bölü": 4 };
for (const [t, v] of Object.entries(cases)) { assert.equal(L.parseNumber(t), v, `parseNumber("${t}")`); n++; }

// günlük set ve tekrar
const data = { items: {}, sessions: [] };
let set = L.buildSet(data, rng(7));
ok(set.length === L.SET_SIZE, "günlük set 8 soru");
ok(set.some((s) => s.t === "paylas"), "günlük sette paylaştırma var");
const wrong = L.make("sagla", rng(3)), wrongTerm = L.make("terim", rng(4), "kalan");
L.record(data, wrong, false, "2026-12-10");
L.record(data, wrongTerm, false, "2026-12-10");
ok(L.hardList(data).length === 2, "yanlışlar zorlandıklara girer");
set = L.buildSet(data, rng(8));
ok(set.length === L.SET_SIZE, "zorlandıklarla da 8 soru");
ok(set.some((s) => L.keyOf(s) === L.keyOf(wrong)), "zorlanılan soru sette");
ok(set.some((s) => s.t === "terim" && s.role === "kalan"), "zorlanılan terim yeni sayılarla sette");
L.record(data, wrong, true, "2026-12-11"); L.record(data, wrong, true, "2026-12-12");
ok(!L.hardList(data).includes(L.keyOf(wrong)), "iki kez doğru bilinince zorlandıklardan çıkar");
ok(L.practiceSet("terim", 4, rng(5)).map((s) => s.role).sort().join() === [...L.ROLES].sort().join(), "terim avı dört terimi de sorar");

console.log("Bölme testleri geçti: " + n + " kontrol");
