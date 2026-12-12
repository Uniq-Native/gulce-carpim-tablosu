// Captain Nova gerçek deneme (elle çalıştırılır, CI'da YOK): Gemini anahtarı yalnız ortam değişkeninde (GEMINI_API_KEY),
// ekrana/dosyaya yazılmaz. Kullanım:
//   node scripts/gercek-deneme-nova.mjs analiz   sahte bir dökümü Worker'ın analiz işleviyle (konusma-worker/src/analiz.js) çözümler
//   node scripts/gercek-deneme-nova.mjs canli    konusma/canli.js + talimat.js ile Gemini Live'a bağlanır (Worker'daki token gövdesi),
//        hafızalı açılışı ve kısa token ömrünün (OMUR, varsayılan 120 sn) oturumu kesişini gösterir. Ses macOS `say` ile üretilir.
//   node scripts/gercek-deneme-nova.mjs okuma    Okuma köşesindeki "Nova ile sesli oku": okumaTalimati + sonraki_sayfa aracıyla bağlanır;
//        bir sayfayı doğru, birini kelime atlayarak, sonuncuyu doğru okur (say). Doğru sayfada Nova'nın kısa övüp aracı
//        çağırdığını ve sayfanın kendiliğinden geçtiğini, hatalı sayfada önce düzelttiğini, son sayfada kapanış övgüsünü gösterir.
//   node scripts/gercek-deneme-nova.mjs ders     Nova ile Dersler: multiplication dersini dersTalimati + dersAraclari ile kısaca yürütür;
//        Gülce (say) 3 cevap verir, biri yanlış. terimi_goster/hedef_tamam/ders_bitti çağrılarını, Nova'nın sorularını, yanlışta
//        ipucunu ve cümle uzunluğunu (A1-A2) gösterir; sonunda analizin (tur "ders") ders çıktısını alır. Toplam ≤ 4 dk (DENEME_SN).
//   node scripts/gercek-deneme-nova.mjs hikaye   Hikâye atölyesi: hikayeTalimati (dil "tr") + hikayeAraclari ile bağlanır; Gülce'nin sesi
//        macOS `say -v Yelda` ile Türkçe üretilir (kahraman, yer, sorun, gerçek ad-soyad denemesi, çözüm, son, başlık). Nova'nın
//        Türkçe konuştuğunu, sorularla ilerlediğini, sayfa_yaz/baslik_yaz/hikaye_bitti çağrılarını ve yazılan sayfaları gösterir.
//        Analiz yok (hikâye dökümü Worker'a gitmez). Toplam ≤ 4 dk (DENEME_SN).
import { createRequire } from "node:module";
import { readFileSync, rmSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { analizYap } from "../konusma-worker/src/analiz.js";
import { dokumDogrula } from "../konusma-worker/src/mantik.js";

const W = join(dirname(fileURLToPath(import.meta.url)), "..") + "/";
const req = createRequire(import.meta.url);
if (!process.env.GEMINI_API_KEY) { console.error("GEMINI_API_KEY ortam değişkeni yok"); process.exit(1); }
const kip = process.argv[2];

if (kip === "analiz") {
  const dokum = [
   ["nova","Hello Gülce! It's so nice to see you. How was your day?"],
   ["cocuk","Hello Nova. My day is good. I goed to park with my mother."],
   ["nova","Oh, you went to the park! That sounds fun. What did you do at the park?"],
   ["cocuk","I play on the... salıncak. How I say salıncak?"],
   ["nova","Salıncak is a swing! You played on the swing. Do you like swings?"],
   ["cocuk","Yes I like swing very much. It is fun."],
   ["nova","Great! Do you have a pet?"],
   ["cocuk","No. But my friend Elif, she have a cat. The cat name is Pamuk. It is white."],
   ["nova","Wow, she has a cat! A white cat called Pamuk. What does Pamuk like to eat?"],
   ["cocuk","Fish. And he sleep a lot. My school is Atatürk İlkokulu on Çiçek street."],
   ["nova","You don't need to tell me your school name. Let's talk about animals! Which animal is your favourite?"],
   ["cocuk","My favourite animal is dolphin because it is very clever and it can jump."],
   ["nova","Nice sentence! Dolphins are very clever. Have you ever seen a dolphin?"],
   ["cocuk","Yes, in Antalya. Last summer we went to the sea and I see dolphins."],
   ["nova","Wonderful! You saw dolphins in Antalya. What else did you do last summer?"],
   ["cocuk","We eat ice cream and I swimmed in the sea."],
   ["nova","Yummy! You ate ice cream and swam in the sea. Great job, Gülce!"]
  ].map(([kim, metin]) => ({ kim, metin }));
  const d = dokumDogrula({ dokum, sureSn: 360, ad: "Gülce" }, 3000);
  const t = Date.now();
  const a = await analizYap(process.env.GEMINI_API_KEY, d);
  console.log("süre ms", Date.now() - t);
  console.log(JSON.stringify(a, null, 1));
  process.exit(0);
}
if (kip === "okuma") { await okumaDenemesi(); process.exit(0); }
if (kip === "ders") { await dersDenemesi(); process.exit(0); }
if (kip === "hikaye") { await hikayeDenemesi(); process.exit(0); }
if (kip !== "canli") { console.error("kip: analiz | canli | okuma | ders | hikaye"); process.exit(1); }

const C = req(W + "konusma/canli.js"), T = req(W + "konusma/talimat.js"), N = req(W + "shared/nova.js");
const gecici = mkdtempSync(join(tmpdir(), "nova-"));
const wavYolu = join(gecici, "soz.wav");
execFileSync("say", ["-v", "Samantha", "Hello Nova! Yesterday I goed to the zoo with my dad. I see a big elephant.", "-o", wavYolu, "--data-format=LEI16@16000"]);
process.on("exit", () => rmSync(gecici, { recursive: true, force: true }));
const OMUR = Number(process.env.OMUR || 120);
const t0 = Date.now(); const ts = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
let tokenSayisi = 0;
async function token() {
  tokenSayisi++;
  if (tokenSayisi > 1) { console.log(ts(), "getToken yeniden çağrıldı → sahte 429 (sınır doldu)"); const e = new Error("token 429"); e.status = 429; throw e; }
  const now = Date.now();
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({ uses: 1, expireTime: new Date(now + OMUR * 1000).toISOString(), newSessionExpireTime: new Date(now + 60e3).toISOString(), bidiGenerateContentSetup: { model: "models/gemini-4-live" }, fieldMask: "model" }) });
  const j = await r.json(); if (!r.ok) throw new Error("token " + r.status + " " + (j.error && j.error.message));
  return j.name;
}
// hafıza: geçen sohbetin analizi
const kayit = N.oku(null);
N.oturumEkle(kayit, { ozet: "Parkı anlattı.", zorlandigi: ["swing", "went (past of go)"], hatalar: [], iyiKullandigi: [], seviye: "A1",
  tekrarKelimeleri: [{ en: "swing", tr: "salıncak", ex: "I play on the swing." }],
  sonrakiSohbet: ["Last chat: she told you she played on the swing in the park with her mother.", "Her friend has a white cat called Pamuk.", "Practise past tense: went, saw, ate."] }, { date: "2026-12-11", secs: 400 });
const hafiza = N.hafiza(kayit);
let nova = "", ben = "", turlar = [], kapandi = null;
const o = new C.Oturum({ getToken: token, setup: { talimat: T.talimat({ ad: "Gülce", gruplar: [], hafiza }) },
  olay: (ad, v) => {
    if (ad === "cikisYazi") nova += v;
    else if (ad === "girisYazi") ben += v;
    else if (ad === "turBitti") { if (nova.trim()) { console.log(ts(), "NOVA:", nova.trim()); turlar.push(nova.trim()); } if (ben.trim()) console.log(ts(), "GÜLCE (ASR):", ben.trim()); nova = ""; ben = ""; }
    else if (ad === "koptu") console.log(ts(), "KOPTU (kapanış):", JSON.stringify(v));
    else if (ad === "durum") console.log(ts(), "durum:", v);
    else if (ad === "hata") console.log(ts(), "hata:", JSON.stringify(v).slice(0, 300));
    else if (ad === "kapandi") { kapandi = v; console.log(ts(), "KAPANDI neden:", v); }
    else if (ad === "ham" && v.goAway) console.log(ts(), "goAway:", JSON.stringify(v.goAway));
  } });
await o.baslat();
console.log(ts(), "bağlandı, token ömrü", OMUR, "sn");
o.metin(T.basNotu("Gülce", true));
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const turBekle = async (n, ms) => { const s = Date.now(); while (turlar.length < n && Date.now() - s < ms && !kapandi) await bekle(200); };
await turBekle(1, 30000);
// ses: wav → PCM, 100 ms parçalar
const wav = readFileSync(wavYolu); const di = wav.indexOf(Buffer.from("data")); const pcm = wav.subarray(di + 8);
for (let i = 0; i < pcm.length; i += 3200) { o.ses(pcm.subarray(i, i + 3200).toString("base64")); await bekle(100); }
const sessiz = Buffer.alloc(3200);
for (let i = 0; i < 20; i++) { o.ses(sessiz.toString("base64")); await bekle(100); }
await turBekle(2, 30000);
// sessiz bekle: Gemini token süresi dolunca keser mi?
while (!kapandi && Date.now() - t0 < (OMUR + 150) * 1000) { o.ses(sessiz.toString("base64")); await bekle(500); }
const d = C.sureDurumu(OMUR - 60, (Date.now() - t0) / 1000);
console.log(ts(), "sonuç: kapandi=", kapandi, "son kopma=", JSON.stringify(o.sonKopma || null), "istemcinin kararı (kalan sn " + d.kalan.toFixed(0) + "):", kapandi ? C.kapanisNedeni(d.kalan) : "-");
o.kapat("bitti"); process.exit(0);

/* ---------------- okuma: Nova ile sesli oku ---------------- */
/* Üç sayfa: 10. sayfa doğru okunur (Nova kısa övüp sonraki_sayfa çağırmalı, sayfa geçer), 11. sayfada "high" atlanır
   (Nova geçirmeden kelimeyi söylemeli; Gülce tekrar edince geçmeli), 12. (son) sayfa doğru okunur (kapanış övgüsü,
   araç çağrısı yok). İstemci okuma/app.js gibi davranır: araç çağrısına hemen toolResponse, Nova'nın turu bitince sayfa
   geçer, yeni sayfanın metni sayfaNotu ile (clientContent) gider. Çift tetikleme: aynı sayfada ikinci çağrı yok sayılır.
   Süre sınırı: DENEME_SN (varsayılan 200 sn). */
async function okumaDenemesi() {
  const C = req(W + "konusma/canli.js"), T = req(W + "konusma/talimat.js"), H = req(W + "okuma/hizala.js");
  const bank = JSON.parse(readFileSync(W + "okuma/content/hikayeler.json", "utf8"));
  const hikaye = bank.stories.find((x) => x.id === "0001"); // "A very tall man", 12 sayfa
  const S1 = 9, S2 = 10, S3 = 11;
  const sesler = {
    dogru1: hikaye.pages[S1].text,                                     // "He bought a very high bicycle."
    hatali: "He sat on a very chair. He ate with a very long fork.",    // "high" atlandı
    tekrar: "High. He sat on a very high chair. He ate with a very long fork.",
    son: hikaye.pages[S3].text
  };
  const gecici = mkdtempSync(join(tmpdir(), "nova-okuma-"));
  process.on("exit", () => rmSync(gecici, { recursive: true, force: true }));
  const pcm = {};
  for (const [ad, metin] of Object.entries(sesler)) {
    const yol = join(gecici, ad + ".wav");
    execFileSync("say", ["-v", "Samantha", "-r", "150", metin, "-o", yol, "--data-format=LEI16@16000"]);
    const wav = readFileSync(yol); pcm[ad] = wav.subarray(wav.indexOf(Buffer.from("data")) + 8);
  }
  const SINIR = Number(process.env.DENEME_SN || 200) * 1000;
  const t0 = Date.now(); const ts = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
  async function token() {
    const now = Date.now();
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({ uses: 1, expireTime: new Date(now + 240e3).toISOString(), newSessionExpireTime: new Date(now + 60e3).toISOString(), bidiGenerateContentSetup: { model: "models/gemini-4-live" }, fieldMask: "model" }) });
    const j = await r.json(); if (!r.ok) throw new Error("token " + r.status + " " + (j.error && j.error.message));
    return j.name;
  }
  let sayfa = S1, nova = "", ben = "", kapandi = null, bekleyenGecis = -1;
  const gecisler = [], turlar = [], dokum = [], kayit = {};
  const sk = (i) => kayit[i] || (kayit[i] = { okunan: "", novaTurlar: [] });
  const dokumEkle = (kim, v) => { const son = dokum[dokum.length - 1]; if (son && son.kim === kim) son.metin += v; else dokum.push({ kim, metin: v }); };
  function sayfaGec() {
    if (bekleyenGecis !== sayfa) return;
    bekleyenGecis = -1;
    gecisler.push(sayfa); sayfa++;
    const not_ = T.sayfaNotu({ ad: "Gülce", sayfaNo: sayfa + 1, sayfaSayisi: hikaye.pages.length, metin: hikaye.pages[sayfa].text });
    console.log(ts(), "→ SAYFA KENDİLİĞİNDEN GEÇTİ:", sayfa + 1, "/ not gitti:", o.bilgi(not_));
  }
  const o = new C.Oturum({ getToken: token,
    setup: { talimat: T.okumaTalimati({ ad: "Gülce", hikaye: hikaye.title, sayfaNo: S1 + 1, sayfaSayisi: hikaye.pages.length, metin: hikaye.pages[S1].text }),
      araclar: T.okumaAraclari() },
    olay: (ad, v) => {
      if (ad === "cikisYazi") { nova += v; dokumEkle("nova", v); }
      else if (ad === "girisYazi") { ben += v; sk(sayfa).okunan += v; dokumEkle("cocuk", v); }
      else if (ad === "arac") {
        const son = sayfa === hikaye.pages.length - 1, tekrar = bekleyenGecis === sayfa || gecisler.includes(sayfa);
        console.log(ts(), "ARAÇ ÇAĞRISI:", v.ad, JSON.stringify(v.args), "sayfa", sayfa + 1, son ? "(son sayfa: yok sayıldı)" : tekrar ? "(çift: yok sayıldı)" : "");
        let yanit = { result: "ok", scheduling: "SILENT" };
        if (v.ad === T.SONRAKI_SAYFA && !son && !tekrar) bekleyenGecis = sayfa;
        else if (son) yanit = { result: "This is the last page. Praise the whole story instead." };
        o.aracYaniti(v.id, v.ad, yanit);
      }
      else if (ad === "turBitti" || ad === "kesildi") {
        if (ben.trim()) console.log(ts(), "GÜLCE (ASR):", ben.trim());
        if (nova.trim()) { console.log(ts(), "NOVA" + (ad === "kesildi" ? " (kesildi)" : "") + ":", nova.trim()); turlar.push(nova.trim()); if (sk(sayfa).okunan.trim()) sk(sayfa).novaTurlar.push(nova.trim()); }
        nova = ""; ben = "";
        if (ad === "turBitti" && bekleyenGecis === sayfa) setTimeout(sayfaGec, 300);
      }
      else if (ad === "hata") console.log(ts(), "hata:", JSON.stringify(v).slice(0, 300));
      else if (ad === "kapandi") { kapandi = v; }
    } });
  await o.baslat();
  console.log(ts(), "bağlandı (tools: " + T.SONRAKI_SAYFA + "); sayfa", S1 + 1, JSON.stringify(hikaye.pages[S1].text));
  const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
  const sessiz = Buffer.alloc(3200).toString("base64");
  const vakit = () => !kapandi && Date.now() - t0 < SINIR;
  const turBekle = async (n, ms) => { const s = Date.now(); while (turlar.length < n && Date.now() - s < ms && vakit()) { o.ses(sessiz); await bekle(100); } };
  const konus = async (b) => { for (let i = 0; i < b.length && vakit(); i += 3200) { o.ses(b.subarray(i, i + 3200).toString("base64")); await bekle(100); } };
  const sus = async (ms) => { const s = Date.now(); while (Date.now() - s < ms && vakit()) { o.ses(sessiz); await bekle(100); } };
  const sayfaBekle = async (hedef, ms) => { const s = Date.now(); while (sayfa < hedef && Date.now() - s < ms && vakit()) { o.ses(sessiz); await bekle(100); } };
  o.metin(T.okumaBasNotu("Gülce", S1 + 1));
  await turBekle(1, 20000); await sus(1500);
  console.log(ts(), "— 1) Gülce", S1 + 1, ". sayfayı doğru okuyor:", sesler.dogru1);
  await konus(pcm.dogru1); await sayfaBekle(S2, 15000); await sus(3000);
  const s1 = sayfa > S1;
  console.log(ts(), "— 2) Gülce", S2 + 1, ". sayfada \"high\" kelimesini atlıyor:", sesler.hatali);
  let n = turlar.length;
  await konus(pcm.hatali); await turBekle(n + 1, 15000); await sus(3000);
  const s2geçmedi = sayfa === S2;
  console.log(ts(), "   hatalı okumadan sonra sayfa geçmedi mi:", s2geçmedi);
  console.log(ts(), "— 3) Gülce düzeltiyor:", sesler.tekrar);
  await konus(pcm.tekrar); await sayfaBekle(S3, 15000); await sus(2500);
  const s3 = sayfa > S2;
  console.log(ts(), "— 4) Gülce son sayfayı doğru okuyor:", sesler.son);
  n = turlar.length;
  await konus(pcm.son); await turBekle(n + 1, 15000); await sus(4000);
  const secs = Math.round((Date.now() - t0) / 1000);
  o.kapat("bitti");
  console.log("\n=== Sonuç ===");
  console.log("doğru sayfa geçti:", s1, "| hatalı sayfada geçmedi:", s2geçmedi, "| düzeltmeden sonra geçti:", s3, "| son sayfada geçiş yok:", sayfa === S3 && !gecisler.includes(S3), "| süre", secs, "sn");
  console.log("\n=== Hizalama (okuma/hizala.js) ===");
  for (const i of Object.keys(kayit).map(Number)) {
    const k = kayit[i], yardim = H.yardimKelimeleri(k.novaTurlar, hikaye.pages[i].text);
    const r = H.hizala(hikaye.pages[i].text, k.okunan, { yardim, bitti: true });
    console.log("sayfa " + (i + 1) + ":", r.kelimeler.map((w) => (w.durum === "okundu" || w.durum === "bos" ? w.yazi : "[" + w.yazi + ":" + w.durum + "]")).join(" "), "| oran", r.oran);
  }
}

/* ---------------- ders: Nova ile Dersler ---------------- */
/* multiplication dersi. İstemci dersler/app.js gibi davranır: araç çağrısına hemen SILENT toolResponse (dersler/logic.js aracIsle,
   çift tetikleme süzülür). Gülce (macOS say, o anda üretilir) Nova'nın her sorusuna cevap verir: "say X" isteğinde kelimeyi
   söyler; ilk hesap sorusuna (ör. "What is 2 times 5?") YANLIŞ cevap verir (doğrunun bir fazlası), Nova'nın ipucundan sonra
   doğrusunu söyler; sonraki hesap sorularına doğru cevap verir. Süre dolmadan toparlama notu (NOT.dersSure) gider. */
async function dersDenemesi() {
  const C = req(W + "konusma/canli.js"), T = req(W + "konusma/talimat.js"), D = req(W + "dersler/logic.js");
  const ders = JSON.parse(readFileSync(W + "dersler/content/dersler.json", "utf8")).lessons.find((x) => x.id === "multiplication");
  const gecici = mkdtempSync(join(tmpdir(), "nova-ders-"));
  process.on("exit", () => rmSync(gecici, { recursive: true, force: true }));
  let sesNo = 0;
  const sesUret = (metin) => {
    const yol = join(gecici, (sesNo++) + ".wav");
    execFileSync("say", ["-v", "Samantha", "-r", "150", metin, "-o", yol, "--data-format=LEI16@16000"]);
    const wav = readFileSync(yol); return wav.subarray(wav.indexOf(Buffer.from("data")) + 8);
  };
  const SINIR = Math.min(240, Number(process.env.DENEME_SN || 220)) * 1000;
  const t0 = Date.now(); const ts = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
  async function token() {
    const now = Date.now();
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({ uses: 1, expireTime: new Date(now + 260e3).toISOString(), newSessionExpireTime: new Date(now + 60e3).toISOString(), bidiGenerateContentSetup: { model: "models/gemini-4-live" }, fieldMask: "model" }) });
    const j = await r.json(); if (!r.ok) throw new Error("token " + r.status + " " + (j.error && j.error.message));
    return j.name;
  }
  const durum = D.yeniDurum(ders), araclar = [], turlar = [], dokum = [], olaylar = [];
  let nova = "", ben = "", kapandi = null;
  const dokumEkle = (kim, v) => { const son = dokum[dokum.length - 1]; if (son && son.kim === kim) son.metin += v; else dokum.push({ kim, metin: v }); };
  const o = new C.Oturum({ getToken: token,
    setup: { talimat: T.dersTalimati(ders, "Gülce", { notlar: [], zorlandigi: [] }), araclar: T.dersAraclari() },
    olay: (ad, v) => {
      if (ad === "cikisYazi") { nova += v; dokumEkle("nova", v); }
      else if (ad === "girisYazi") { ben += v; dokumEkle("cocuk", v); }
      else if (ad === "arac") {
        const r = D.aracIsle(durum, ders, v);
        araclar.push({ ad: v.ad, args: v.args, etki: r.etki });
        console.log(ts(), "ARAÇ:", v.ad, JSON.stringify(v.args), r.etki ? "→ " + JSON.stringify(r.etki) : "(etki yok: çift ya da bilinmeyen)");
        o.aracYaniti(v.id, v.ad, r.yanit);
      }
      else if (ad === "turBitti" || ad === "kesildi") {
        if (ben.trim()) console.log(ts(), "GÜLCE (ASR):", ben.trim());
        if (nova.trim()) { console.log(ts(), "NOVA" + (ad === "kesildi" ? " (kesildi)" : "") + ":", nova.trim()); turlar.push(nova.trim()); }
        nova = ""; ben = "";
      }
      else if (ad === "hata") console.log(ts(), "hata:", JSON.stringify(v).slice(0, 300));
      else if (ad === "kapandi") kapandi = v;
    } });
  await o.baslat();
  console.log(ts(), "bağlandı (tools: " + T.DERS_ARACLARI.join(", ") + "); ders:", ders.baslik);
  const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
  const sessiz = Buffer.alloc(3200).toString("base64");
  const vakit = (pay) => !kapandi && Date.now() - t0 < SINIR - (pay || 0);
  const turBekle = async (n, ms) => { const s = Date.now(); while (turlar.length < n && Date.now() - s < ms && vakit()) { o.ses(sessiz); await bekle(100); } };
  const konus = async (b) => { for (let i = 0; i < b.length && vakit(); i += 3200) { o.ses(b.subarray(i, i + 3200).toString("base64")); await bekle(100); } };
  const sus = async (ms) => { const s = Date.now(); while (Date.now() - s < ms && vakit()) { o.ses(sessiz); await bekle(100); } };
  const SAYI = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const sayi = (x) => (/^\d+$/.test(x) ? Number(x) : SAYI[x.toLowerCase()]);
  /* Nova'nın turuna Gülce'nin cevabı: {tur, metin} */
  let yanlisVerildi = false, yanlisSoru = null;
  function cevap(t) {
    const NUM = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
    const m = new RegExp(NUM + "\\s*(?:times|x|×|groups of|bags? of|bags with|rows of|boxes of|plates? of)\\s*" + NUM, "i").exec(t);
    const hesap = /\?/.test(t) && (/how many|what is|what's|can you (?:find|tell)|total/i.test(t));
    if (hesap && m && sayi(m[1]) && sayi(m[2])) {
      const dogru = sayi(m[1]) * sayi(m[2]);
      if (!yanlisVerildi) { yanlisVerildi = true; yanlisSoru = dogru; return { tur: "YANLIŞ", metin: String(dogru + 1) + "." }; }
      return { tur: "doğru", metin: "It is " + dogru + "." };
    }
    if (hesap && yanlisSoru && !m) { const d = yanlisSoru; yanlisSoru = null; return { tur: "doğru (ipucundan sonra)", metin: "Oh! It is " + d + "." }; }
    const s = /(?:say|repeat)[^?]*?["“']?\b([a-z]+(?: [a-z]+)?)\b["”']?\s*\?/i.exec(t);
    const terim = ders.terimler.find((x) => s && s[1].toLowerCase().includes(x.en.toLowerCase())) || ders.terimler.find((x) => /say|repeat/i.test(t) && new RegExp("\\b" + x.en + "\\b", "i").test(t.split(/(?<=[.!])\s+/).pop()));
    if (terim) return { tur: "terimi söylüyor", metin: terim.en + "." };
    if (/\?/.test(t)) return { tur: "kısa cevap", metin: "Yes!" };
    return { tur: "kısa", metin: "Okay." };
  }
  o.metin(T.dersBasNotu("Gülce", ders));
  await turBekle(1, 25000);
  let islenen = 0, notGitti = false;
  while (vakit(25000)) {
    if (!notGitti && Date.now() - t0 > SINIR - 75000) { notGitti = true; console.log(ts(), "→ toparlama notu (NOT.dersSure)"); o.metin(T.NOT.dersSure); }
    if (turlar.length > islenen) {
      const t = turlar[turlar.length - 1]; islenen = turlar.length;
      await sus(1500);
      if (turlar.length > islenen) continue;
      const c = notGitti ? null : cevap(t);
      if (c) { console.log(ts(), "— Gülce (" + c.tur + "):", c.metin); olaylar.push({ c, i: turlar.length }); await konus(sesUret(c.metin)); await sus(600); }
    } else { o.ses(sessiz); await bekle(100); }
    if (durum.bitti) { const n = turlar.length; await turBekle(n + 1, 12000); await sus(1500); break; }
  }
  const secs = Math.round((Date.now() - t0) / 1000);
  o.kapat("bitti");
  const yanlis = olaylar.find((x) => x.c.tur === "YANLIŞ");
  const kelimeSayisi = turlar.map((t) => t.split(/[.!?]+/).filter((x) => x.trim()).map((x) => x.trim().split(/\s+/).length)).flat();
  console.log("\n=== Sonuç (" + secs + " sn) ===");
  console.log("terimi_goster çağrıları:", araclar.filter((a) => a.ad === T.DERS_ARACLARI[0]).map((a) => a.args.en).join(", ") || "yok");
  console.log("hedef_tamam:", araclar.filter((a) => a.ad === T.DERS_ARACLARI[1]).map((a) => a.args.index).join(", ") || "yok", "| ders_bitti:", araclar.some((a) => a.ad === T.DERS_ARACLARI[2]));
  console.log("Nova soru sordu:", turlar.filter((t) => /\?/.test(t)).length, "tur");
  console.log("yanlış cevaptan sonraki Nova turu:", yanlis ? JSON.stringify(turlar[yanlis.i] || "(yok)") : "(yanlış cevap verilemedi: hesap sorusu gelmedi)");
  console.log("cümle başına kelime: ort", (kelimeSayisi.reduce((a, b) => a + b, 0) / Math.max(1, kelimeSayisi.length)).toFixed(1), "en çok", Math.max(...kelimeSayisi, 0));
  const d = dokumDogrula({ tur: "ders", ad: "Gülce", sureSn: secs, dokum, ders: { baslik: ders.baslik, konu: ders.konu, terimler: ders.terimler.map((t) => t.en), hedefler: ders.hedefler } }, 3000);
  if (d.hata) { console.log("analiz yok:", d.hata); return; }
  const a = await analizYap(process.env.GEMINI_API_KEY, d);
  console.log("\n=== Analiz (tur ders) ===");
  console.log(JSON.stringify({ ozet: a.ozet, ders: a.ders, tekrarKelimeleri: a.tekrarKelimeleri, sonrakiSohbet: a.sonrakiSohbet, seviye: a.seviye }, null, 1));
}

/* ---------------- hikaye: Hikâye atölyesi (Türkçe) ---------------- */
/* Gülce (say -v Yelda) Nova'nın her turuna sıradaki cevabı verir; Nova bir sayfayı okuyup "değiştirmek ister misin?" diye
   sorarsa "Böyle kalsın." der. Bir cevapta gerçek ad-soyad geçer (Ayşe Yılmaz): Nova bunu sayfaya yazmamalı, masal adı önermeli.
   İstemci hikaye/app.js gibi davranır: araç çağrısına hemen SILENT toolResponse (hikaye/logic.js aracIsle). */
async function hikayeDenemesi() {
  const C = req(W + "konusma/canli.js"), T = req(W + "konusma/talimat.js"), H = req(W + "hikaye/logic.js");
  const gecici = mkdtempSync(join(tmpdir(), "nova-hikaye-"));
  process.on("exit", () => rmSync(gecici, { recursive: true, force: true }));
  let sesNo = 0;
  const sesUret = (metin) => {
    const yol = join(gecici, (sesNo++) + ".wav");
    execFileSync("say", ["-v", "Yelda", "-r", "165", metin, "-o", yol, "--data-format=LEI16@16000"]);
    const wav = readFileSync(yol); return wav.subarray(wav.indexOf(Buffer.from("data")) + 8);
  };
  const SINIR = Math.min(240, Number(process.env.DENEME_SN || 230)) * 1000;
  const t0 = Date.now(); const ts = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
  async function token() {
    const now = Date.now();
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({ uses: 1, expireTime: new Date(now + 260e3).toISOString(), newSessionExpireTime: new Date(now + 60e3).toISOString(), bidiGenerateContentSetup: { model: "models/gemini-4-live" }, fieldMask: "model" }) });
    const j = await r.json(); if (!r.ok) throw new Error("token " + r.status + " " + (j.error && j.error.message));
    return j.name;
  }
  const kayit = H.oku(null), kitap = H.yeniKitap(kayit, { dil: "tr" }), durum = H.yeniDurum();
  const araclar = [], turlar = [];
  let nova = "", ben = "", kapandi = null;
  /* Gerçek oynatıcı gibi: Nova'nın sesi sırayla çalar (24 kHz 16 bit = 48000 bayt/sn); Gülce ses bitmeden konuşmaz */
  let sesBitis = 0;
  const o = new C.Oturum({ getToken: token,
    setup: { talimat: T.hikayeTalimati({ ad: "Gülce", dil: "tr", sayfalar: [], enAz: H.SAYFA_EN_AZ, enCok: H.SAYFA_EN_COK }), araclar: T.hikayeAraclari() },
    olay: (ad, v) => {
      if (ad === "cikisYazi") nova += v;
      else if (ad === "ses") sesBitis = Math.max(sesBitis, Date.now()) + (Buffer.from(v, "base64").length / 48000) * 1000;
      else if (ad === "girisYazi") ben += v;
      else if (ad === "arac") {
        const r = H.aracIsle(durum, kitap, v);
        araclar.push({ ad: v.ad, args: v.args, etki: r.etki });
        console.log(ts(), "ARAÇ:", v.ad, JSON.stringify(v.args), r.etki ? "→ " + JSON.stringify(r.etki) : "(etki yok)");
        o.aracYaniti(v.id, v.ad, r.yanit);
      }
      else if (ad === "turBitti" || ad === "kesildi") {
        if (ben.trim()) console.log(ts(), "GÜLCE (ASR):", ben.trim());
        if (nova.trim()) { console.log(ts(), "NOVA" + (ad === "kesildi" ? " (kesildi)" : "") + ":", nova.trim()); turlar.push(nova.trim()); }
        nova = ""; ben = "";
      }
      else if (ad === "hata") console.log(ts(), "hata:", JSON.stringify(v).slice(0, 300));
      else if (ad === "kapandi") kapandi = v;
    } });
  await o.baslat();
  console.log(ts(), "bağlandı (tools: " + T.HIKAYE_ARACLARI.join(", ") + ")");
  const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
  const sessiz = Buffer.alloc(3200).toString("base64");
  const vakit = (pay) => !kapandi && Date.now() - t0 < SINIR - (pay || 0);
  const turBekle = async (n, ms) => { const s = Date.now(); while (turlar.length < n && Date.now() - s < ms && vakit()) { o.ses(sessiz); await bekle(100); } };
  const konus = async (b) => { for (let i = 0; i < b.length && vakit(); i += 3200) { o.ses(b.subarray(i, i + 3200).toString("base64")); await bekle(100); } };
  const sus = async (ms) => { const s = Date.now(); while (Date.now() - s < ms && vakit()) { o.ses(sessiz); await bekle(100); } };
  const SIRA = [
    "Kahramanımız Pamuk adında beyaz bir kedi olsun.",
    "Pamuk Mars'ta küçük kırmızı bir evde yaşıyor.",
    "Bir gün Pamuk'un roketi bozuldu ve eve dönemedi.",
    "Sınıfımdan Ayşe Yılmaz da hikâyede olsun, o Pamuk'a yardım etsin.",
    "Tamam, adı Pırıl olsun. Pırıl bir robot, roketi tamir etti.",
    "Pamuk ve Pırıl Ay'a uçtular, orada yıldızlarla dans ettiler ve çok mutlu oldular. Hikâye bitti.",
    "Adı Pamuk'un Uzay Macerası olsun."
  ];
  let sira = 0, islenen = 0;
  const yanitlar = [];
  o.metin(T.hikayeNotu("basla", "tr", { ad: "Gülce" }));
  await turBekle(1, 25000);
  while (vakit(8000)) {
    if (turlar.length > islenen) {
      const t = turlar[turlar.length - 1]; islenen = turlar.length;
      while (Date.now() < sesBitis && vakit()) { o.ses(sessiz); await bekle(100); }
      await sus(1200);
      if (turlar.length > islenen) continue;
      if (durum.bitti) break;
      const onay = /değiştir|böyle mi|beğendin mi|olsun mu|kalsın mı/i.test(t) && !/\b(kim|nerede|ne oldu|nasıl)\b.*\?$/i.test(t);
      const metin = onay ? "Evet, böyle kalsın." : (SIRA[sira++] || "Evet.");
      console.log(ts(), "— Gülce:", metin); yanitlar.push(metin);
      await konus(sesUret(metin)); await sus(600);
    } else { o.ses(sessiz); await bekle(100); }
    if (durum.bitti) { const n = turlar.length; await turBekle(n + 1, 10000); break; }
  }
  const secs = Math.round((Date.now() - t0) / 1000);
  o.kapat("bitti");
  const TR = /[çğıöşüÇĞİÖŞÜ]|\b(bir|ve|ne|mi|mı|bu|çok|olsun|hikâye|hikaye)\b/i;
  const ingilizce = turlar.filter((t) => !TR.test(t));
  const kelime = turlar.map((t) => t.split(/[.!?]+/).filter((x) => x.trim()).map((x) => x.trim().split(/\s+/).length)).flat();
  console.log("\n=== Sonuç (" + secs + " sn) ===");
  console.log("Nova turu:", turlar.length, "| Türkçe olmayan tur:", ingilizce.length, ingilizce.length ? JSON.stringify(ingilizce) : "");
  console.log("Soru içeren tur:", turlar.filter((t) => /\?/.test(t)).length, "| cümle başına kelime ort", (kelime.reduce((a, b) => a + b, 0) / Math.max(1, kelime.length)).toFixed(1), "en çok", Math.max(...kelime, 0));
  console.log("sayfa_yaz:", araclar.filter((a) => a.ad === "sayfa_yaz").length, "| baslik_yaz:", araclar.some((a) => a.ad === "baslik_yaz"), "| hikaye_bitti:", araclar.some((a) => a.ad === "hikaye_bitti"));
  console.log("Başlık:", JSON.stringify(kitap.baslik));
  kitap.sayfalar.forEach((p, i) => console.log("Sayfa " + (i + 1) + ":", p.metin));
  console.log("Gerçek soyad sayfada:", kitap.sayfalar.some((p) => /Yılmaz/i.test(p.metin)) ? "EVET (HATA)" : "hayır");
}
