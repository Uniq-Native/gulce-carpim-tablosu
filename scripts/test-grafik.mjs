// Veli ekranı SVG grafikleri (veli/grafik.js). node scripts/test-grafik.mjs
// Boş veri, tek gün, sıfırlar, büyük ve bozuk değerler: her çıktı geçerli SVG olmalı, NaN/undefined/Infinity olmamalı.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const G = require(join(root, "veli", "grafik.js"));
let checks = 0, fails = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.error("HATA: " + m); } };
const read = (f) => readFileSync(join(root, f), "utf8");

/* Basit XML denetimi: etiketler dengeli, öznitelikler tırnaklı, kaçışsız < ya da & yok */
function gecerliSvg(s, ad) {
  ok(typeof s === "string" && s.startsWith("<svg ") && s.endsWith("</svg>"), ad + ": <svg> ile başlayıp biter");
  ok(!/NaN|undefined|Infinity|null/.test(s), ad + ": NaN/undefined/Infinity/null yok: " + s.slice(0, 200));
  ok(/role="img"/.test(s) && /aria-label="[^"]+"/.test(s), ad + ": role=img ve aria-label");
  ok(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(s) && /viewBox="0 0 \d+ \d+"/.test(s), ad + ": xmlns ve viewBox");
  const yigin = [];
  const re = /<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z][a-zA-Z0-9-:]*="[^"<]*")*)\s*(\/?)>|([^<]+)/g;
  let m, son = 0, iyi = true;
  while ((m = re.exec(s))) {
    if (m.index !== son) { iyi = false; break; }
    son = re.lastIndex;
    if (m[5] != null) { if (/&(?!amp;|lt;|gt;|quot;|#39;)/.test(m[5])) iyi = false; continue; }
    if (m[1]) { if (yigin.pop() !== m[2]) { iyi = false; break; } }
    else if (!m[4]) yigin.push(m[2]);
    for (const v of (m[3] || "").matchAll(/="([^"]*)"/g)) if (/&(?!amp;|lt;|gt;|quot;|#39;)/.test(v[1])) iyi = false;
  }
  ok(iyi && son === s.length && yigin.length === 0, ad + ": etiketler dengeli ve iyi biçimli");
  // sayısal öznitelikler sonlu ve eksi olmayan boyutlar
  for (const v of s.matchAll(/\s(width|height|r)="([^"]*)"/g)) ok(isFinite(+v[2]) && +v[2] >= 0, ad + ": " + v[1] + " geçersiz: " + v[2]);
  return s;
}

const GUNLER = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

/* ---------- yığılmış çubuk ---------- */
gecerliSvg(G.yiginCubuk([]), "yığın: boş dizi");
gecerliSvg(G.yiginCubuk(undefined), "yığın: undefined");
gecerliSvg(G.yiginCubuk(null, null), "yığın: null");
const sifir = gecerliSvg(G.yiginCubuk(GUNLER.map((e) => ({ etiket: e, parcalar: [] }))), "yığın: hepsi sıfır");
ok(!/<rect[^>]*fill="#A8E86A"/.test(sifir) && (sifir.match(/<circle/g) || []).length === 7, "yığın: sıfır günde çubuk yok, nokta var");
const tek = gecerliSvg(G.yiginCubuk(GUNLER.map((e, i) => ({ etiket: e, vurgu: i === 2, parcalar: i === 2 ? [{ key: "gulce.stats", ad: "Çarpım", deger: 12 }] : [] }))), "yığın: tek gün");
ok(tek.includes('fill="#A8E86A"') && tek.includes(">12</text>") && tek.includes("Çar 12 dk"), "yığın: tek gün çubuğu, toplamı ve özeti");
const buyuk = gecerliSvg(G.yiginCubuk(GUNLER.map((e) => ({ etiket: e, parcalar: [{ key: "gulce.stats", deger: 1e6 }, { key: "gulce.okuma", deger: 2.5e6 }, { key: "gulce.nova.yok", deger: 1 }] }))), "yığın: büyük değerler");
ok(buyuk.includes('fill="#FFB36B"') && buyuk.includes('fill="#6FC8FF"'), "yığın: bilinmeyen modül yedek renk alır");
for (const y of buyuk.matchAll(/<rect[^>]*\sy="([^"]+)"/g)) ok(+y[1] >= 0, "yığın: çubuk üstten taşmaz");
gecerliSvg(G.yiginCubuk([{ etiket: "<b>&", parcalar: [{ key: "x", ad: '"kötü"<', deger: "abc" }, { deger: -5 }, { deger: NaN }, null] }, null]), "yığın: bozuk değer ve kaçış");
ok(G.yiginCubuk([{ etiket: "A", parcalar: [{ key: "gulce.stats", deger: 5, renk: 'red" onload="x' }] }]).includes('fill="#A8E86A"'), "yığın: güvensiz renk reddedilir");

ok(G.yiginCubuk([], { genislik: 300 }).includes('viewBox="0 0 300 210"') && G.yiginCubuk([], { genislik: 5000 }).includes('viewBox="0 0 640 210"') && G.yiginCubuk([], { genislik: NaN }).includes('viewBox="0 0 420 210"'), "yığın: çizim genişliği sınırlı");
gecerliSvg(G.yiginCubuk(GUNLER.map((e) => ({ etiket: e, parcalar: [{ key: "gulce.en", deger: 3 }] })), { genislik: 280 }), "yığın: dar ekran");

/* ---------- halka ---------- */
gecerliSvg(G.halka([]), "halka: boş");
gecerliSvg(G.halka(null, { merkez: "0 dk" }), "halka: null, merkez");
gecerliSvg(G.halka([{ key: "gulce.stats", deger: 0 }, { key: "gulce.en", deger: 0 }]), "halka: sıfırlar");
const h1 = gecerliSvg(G.halka([{ key: "gulce.stats", ad: "Çarpım", deger: 30 }], { merkez: "30 dk", alt: "toplam" }), "halka: tek dilim");
ok(/stroke-dasharray="100 0"/.test(h1) && h1.includes("Çarpım %100"), "halka: tek dilim tam tur");
const h2 = gecerliSvg(G.halka([{ key: "gulce.stats", ad: "A", deger: 1e9 }, { key: "gulce.okuma", ad: "B", deger: 1 }, { key: "gulce.en", deger: -3 }]), "halka: büyük ve eksi");
ok((h2.match(/pathLength="100"/g) || []).length === 2, "halka: eksi dilim çizilmez");

/* ---------- dolum halkası ---------- */
gecerliSvg(G.dolum(0, 0), "dolum: 0/0");
gecerliSvg(G.dolum(undefined, undefined), "dolum: undefined");
gecerliSvg(G.dolum(12, 30, { alt: "/ 30 dk", baslik: "Bugün Nova", birim: "dk" }), "dolum: 12/30");
ok(G.dolum(12, 30, { baslik: "Bugün" }).includes('stroke-dasharray="40 60"'), "dolum: oran %40");
const asim = gecerliSvg(G.dolum(45, 30), "dolum: aşım");
ok(asim.includes('stroke="#FF8A6B"') && !asim.includes("stroke-dasharray"), "dolum: aşınca mercan ve tam halka");
gecerliSvg(G.dolum(1e12, 3, { etiket: "çok uzun bir etiket" }), "dolum: büyük");
gecerliSvg(G.dolum(5, 0, { etiket: "5" }), "dolum: üst sınır yok");

/* ---------- sparkline ---------- */
gecerliSvg(G.sparkline([]), "spark: boş");
gecerliSvg(G.sparkline(null), "spark: null");
const sp0 = gecerliSvg(G.sparkline([0, 0, 0, 0, 0, 0, 0]), "spark: sıfırlar");
ok(!sp0.includes("<circle"), "spark: sıfırda nokta yok");
gecerliSvg(G.sparkline([7]), "spark: tek değer");
gecerliSvg(G.sparkline([0, 0, 0, 0, 0, 0, 9], { etiketler: GUNLER }), "spark: tek gün");
gecerliSvg(G.sparkline([1e9, 2, NaN, -1, "x", Infinity, 3]), "spark: büyük ve bozuk");

/* ---------- kıyas çubuğu ---------- */
gecerliSvg(G.kiyasCubuk(0, 0), "kıyas: sıfırlar");
gecerliSvg(G.kiyasCubuk(0, 5, { ad: "Gün", birim: "gün" }), "kıyas: önce yok");
ok(G.kiyasCubuk(3, 6, { ad: "Süre", birim: "dk" }).includes('aria-label="Süre: geçen hafta 3 dk, bu hafta 6 dk"'), "kıyas: metin özeti");
gecerliSvg(G.kiyasCubuk(1e9, NaN), "kıyas: büyük/NaN");

/* ---------- yardımcılar ---------- */
ok(G.ustSinir(0) === 0 && G.ustSinir(7) === 10 && G.ustSinir(23) === 30 && G.ustSinir(140) === 150 && G.ustSinir(1234) === 2000, "eksen üst sınırı yuvarlanır");
ok(G.kacis(`<a href="x">&'`) === "&lt;a href=&quot;x&quot;&gt;&amp;&#39;", "kaçış");
const H = require(join(root, "veli", "hafta.js"));
ok(H.MODULLER.every((m) => G.RENK[m.key]), "her modülün rengi var");
ok(new Set(Object.values(G.RENK)).size === Object.keys(G.RENK).length, "modül renkleri farklı");

/* ---------- sayfa bağlantıları ---------- */
const html = read("veli/index.html"), sw = read("sw.js");
ok(html.includes('src="grafik.js"') && html.indexOf('src="grafik.js"') < html.indexOf('src="app.js"'), "veli sayfası grafik.js'i app.js'ten önce yükler");
ok(sw.includes('"veli/grafik.js"'), "sw.js SHELL: veli/grafik.js");
ok(/^\/\*[\s\S]*?\*\/\s*var VERSION =/.test(sw), "sw.js baş yorumu tek parça");
ok(read(".github/workflows/kontrol.yml").includes("node scripts/test-grafik.mjs"), "CI'da test-grafik");

if (fails) { console.error(fails + " / " + checks + " kontrol başarısız"); process.exit(1); }
console.log("grafik: " + checks + " kontrol geçti");
