// Kaptan Nova gerçek deneme (elle çalıştırılır, CI'da YOK): Gemini anahtarı yalnız ortam değişkeninde (GEMINI_API_KEY),
// ekrana/dosyaya yazılmaz. Kullanım:
//   node scripts/gercek-deneme-nova.mjs analiz   sahte bir dökümü Worker'ın analiz işleviyle (konusma-worker/src/analiz.js) çözümler
//   node scripts/gercek-deneme-nova.mjs canli    konusma/canli.js + talimat.js ile Gemini Live'a bağlanır (Worker'daki token gövdesi),
//        hafızalı açılışı ve kısa token ömrünün (OMUR, varsayılan 120 sn) oturumu kesişini gösterir. Ses macOS `say` ile üretilir.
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
if (kip !== "canli") { console.error("kip: analiz | canli"); process.exit(1); }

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
