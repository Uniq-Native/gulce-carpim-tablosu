// Konuşma Kapsülü denetimi: talimat oluşturucu, süre sınırları, protokol mesajları, oturum akışı (sahte WebSocket),
// kayıt biçimi ve sayfa düzeni. Kullanım: node scripts/test-konusma.mjs
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire(import.meta.url);
const C = req(join(root, "konusma/canli.js"));
const T = req(join(root, "konusma/talimat.js"));
const read = (f) => readFileSync(join(root, f), "utf8");
let fails = 0, checks = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.error("HATA: " + msg); } };

/* ---------------- talimat ---------------- */
const bank = JSON.parse(read("kelime/content/kelimeler.json"));
const nova = bank.groups.filter((g) => g.lesson && !g.source).sort((a, b) => b.lesson.localeCompare(a.lesson));
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let deneme = 0; deneme < 50; deneme++) {
  const g = T.gruplariSec(bank, rnd);
  const n = g.filter((x) => !x.cambridge), c = g.filter((x) => x.cambridge);
  ok(n.length === Math.min(3, nova.length), "en yeni 3 Novakid grubu seçilmeli");
  ok(n.map((x) => x.id).join() === nova.slice(0, 3).map((x) => x.id).join(), "Novakid grupları en yeni lesson tarihli olmalı: " + n.map((x) => x.id));
  ok(c.length >= 1 && c.length <= 2, "1-2 Cambridge grubu seçilmeli");
  ok(new Set(c.map((x) => x.id)).size === c.length, "Cambridge grupları tekrar etmemeli");
  for (const x of c) ok(/^yle-/.test(bank.groups.find((b) => b.id === x.id).source), "Cambridge grubu yle-* olmalı: " + x.id);
  for (const x of g) {
    ok(x.words.length > 0 && x.words.length <= 10, "grup kelimesi 1-10 olmalı: " + x.id);
    for (const w of x.words) ok(!T.HASSAS.test(w), "kişisel bilgi çağrıştıran kelime girmemeli: " + w);
  }
}
// Sabit bir bankayla: sıralama ve hassas kelime süzgeci
const mini = { groups: [
  { id: "eski", title: "Old", lesson: "2026-01-01", words: [{ en: "a" }] },
  { id: "yeni", title: "New", lesson: "2026-12-01", words: [{ en: "rocket" }, { en: "address" }] },
  { id: "orta", title: "Mid", lesson: "2026-06-01", words: [{ en: "b" }] },
  { id: "dort", title: "Fourth", lesson: "2025-06-01", words: [{ en: "c" }] },
  { id: "cam1", title: "Cam", source: "yle-movers", words: [{ en: "phone" }, { en: "kitchen" }] },
] };
const ms = T.gruplariSec(mini, () => 0);
ok(ms.map((x) => x.id).join() === "yeni,orta,eski,cam1", "sıralama: " + ms.map((x) => x.id));
ok(ms[0].words.join() === "rocket" && ms[3].words.join() === "kitchen", "hassas kelimeler (address, phone) süzülmeli");
const metin = T.talimat({ ad: "Gülce", gruplar: ms });
for (const parca of ["Gülce", "8-9", "Novakid", "Turkey", "A1-A2", "ONE question", "Turkish", "rocket", "kitchen", "personal information", "address", "Gemini", "15 minutes", "goodbye", "How was your day", "school and friends", "not only about space"])
  ok(metin.includes(parca), "talimatta geçmeli: " + parca);
ok(!/\brocket, address\b/.test(metin), "hassas kelime konu listesinde olmamalı");
ok(T.talimat({ ad: "Mira", gruplar: [] }).includes("Mira"), "talimat çocuğun adını kullanmalı");
ok(T.basNotu("Gülce").includes("Gülce") && /time|minutes/.test(T.NOT.veda), "açılış ve veda notları");

/* ---------------- süre ---------------- */
ok(C.SURE.toplam === 900 && C.SURE.veda === 780, "süre: 15 dk toplam, 13 dk veda");
const d0 = C.sureDurumu(0), d9 = C.sureDurumu(779.9), d10 = C.sureDurumu(780), d12 = C.sureDurumu(900), d13 = C.sureDurumu(980);
ok(d0.kalan === 900 && !d0.veda && !d0.bitti, "başta 15 dk kalır");
ok(!d9.veda && d10.veda && !d10.bitti, "veda 13. dakikada");
ok(d12.bitti && d12.kalan === 0 && d13.kalan === 0, "15. dakikada biter");
ok(C.sureYazi(900) === "15:00" && C.sureYazi(61) === "1:01" && C.sureYazi(0.2) === "0:01", "süre yazısı");

/* ---------------- protokol mesajları ---------------- */
const url = C.wsUrl("auth_tokens/abc", "v1beta");
ok(url === "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=auth_tokens%2Fabc", "WebSocket adresi: " + url);
const st = C.setupMesaji({ talimat: "x", handle: "h1" }).setup;
ok(st.model === "models/gemini-4-live", "model");
ok(JSON.stringify(st.generationConfig.responseModalities) === '["AUDIO"]', "yalnız ses yanıtı");
ok(st.systemInstruction.parts[0].text === "x", "sistem talimatı");
ok(st.sessionResumption.handle === "h1" && JSON.stringify(C.setupMesaji({}).setup.sessionResumption) === "{}", "sessionResumption");
ok(st.inputAudioTranscription && st.outputAudioTranscription && !C.setupMesaji({ altyazi: false }).setup.outputAudioTranscription, "transkripsiyon seçeneği");
ok(st.contextWindowCompression && st.contextWindowCompression.slidingWindow, "bağlam sıkıştırma");
const sm = C.sesMesaji("QUJD");
ok(sm.realtimeInput.audio.data === "QUJD" && sm.realtimeInput.audio.mimeType === "audio/pcm;rate=16000", "ses mesajı");
ok(C.metinMesaji("hi").realtimeInput.text === "hi" && C.sesBittiMesaji().realtimeInput.audioStreamEnd === true, "metin / akış sonu");
const x = C.coz({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: "AAA=" } }, { text: "düşünce" }] }, outputTranscription: { text: "Hi" }, inputTranscription: { text: "Hello" }, interrupted: true, turnComplete: true } });
ok(x.ses.length === 1 && x.ses[0] === "AAA=" && x.cikisYazi === "Hi" && x.girisYazi === "Hello" && x.kesildi && x.turBitti, "sunucu mesajı çözümü");
ok(C.coz({ goAway: { timeLeft: "8s" } }).ayril === 8 && C.coz({ sessionResumptionUpdate: { newHandle: "n", resumable: true } }).devam.handle === "n", "goAway ve devam");
ok(C.coz({ setupComplete: {} }).hazir === true, "setupComplete");
// PCM yardımcıları
const pcm = new Uint8Array([0x00, 0x80, 0xff, 0x7f, 0x00, 0x00]);
const f = C.pcmFloat(C.baytB64(C.b64Bayt(pcm)));
ok(f.length === 3 && f[0] === -1 && Math.abs(f[1] - 32767 / 32768) < 1e-9 && f[2] === 0, "PCM gidiş-dönüş");

/* ---------------- oturum akışı (sahte WebSocket) ---------------- */
const soketler = [];
class SahteWS {
  constructor(u) { this.url = u; this.sent = []; this.readyState = 0; soketler.push(this); setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 0); }
  send(m) { this.sent.push(JSON.parse(m)); }
  close() { if (this.readyState === 3) return; this.readyState = 3; setTimeout(() => this.onclose && this.onclose({ code: 1000, reason: "" }), 0); }
  sun(m) { this.onmessage && this.onmessage({ data: new TextEncoder().encode(JSON.stringify(m)).buffer }); }
  kopar(code) { this.readyState = 3; this.onclose && this.onclose({ code, reason: "x" }); }
}
const tick = () => new Promise((r) => setTimeout(r, 5));
{
  let tokenNo = 0; const olaylar = [];
  const o = new C.Oturum({ WebSocket: SahteWS, getToken: async () => "auth_tokens/t" + (++tokenNo), setup: { talimat: "T" }, olay: (a, v) => olaylar.push([a, v]) });
  const p = o.baslat();
  await tick();
  const w1 = soketler[0];
  ok(w1.sent[0].setup && !w1.sent[0].setup.sessionResumption.handle, "ilk setup handle'sız");
  w1.sun({ setupComplete: {} }); await p;
  ok(o.hazir && o.ses("QUJD") && w1.sent[1].realtimeInput.audio.data === "QUJD", "hazır olunca ses gider");
  w1.sun({ sessionResumptionUpdate: { newHandle: "H1", resumable: true } }); await tick();
  w1.sun({ sessionResumptionUpdate: { newHandle: "Hx", resumable: false } }); await tick();
  ok(o.handle === "H1", "yalnız resumable handle saklanır");
  w1.sun({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm", data: "AA==" } }] } } }); await tick();
  w1.sun({ serverContent: { interrupted: true } }); await tick();
  ok(olaylar.some((e) => e[0] === "ses") && olaylar.some((e) => e[0] === "kesildi"), "ses ve kesildi olayları");
  // goAway: aynı token'la handle ile yeni bağlantı, sonra eski kapanır
  w1.sun({ goAway: { timeLeft: "5s" } }); await tick();
  const w2 = soketler[1];
  ok(w2 && w2.url.includes("t1") && w2.sent[0].setup.sessionResumption.handle === "H1", "goAway: aynı token + handle ile yeniden bağlanır");
  ok(!o.ses("QUJD") || o.ws === w1, "yeni bağlantı hazır olmadan ses yeni sokete gitmez");
  w2.sun({ setupComplete: {} }); await tick(); await tick();
  ok(o.ws === w2 && w1.readyState === 3 && tokenNo === 1, "yeni bağlantıya geçildi, eski kapandı, yeni token gerekmedi");
  // beklenmedik kopma, aynı token reddedilirse yeni token alınır
  w2.sun({ sessionResumptionUpdate: { newHandle: "H2", resumable: true } }); await tick();
  w2.kopar(1006); await tick();
  const w3 = soketler[2];
  w3.kopar(1007); await tick(); await tick();
  const w4 = soketler[3];
  ok(w4 && w4.url.includes("t2") && w4.sent[0].setup.sessionResumption.handle === "H2", "aynı token reddedilince yeni token + handle");
  w4.sun({ setupComplete: {} }); await tick();
  ok(o.ws === w4 && o.hazir, "yeniden bağlandı");
  o.kapat("test"); await tick();
  ok(o.bitti && !o.ses("QUJD") && olaylar.some((e) => e[0] === "kapandi"), "kapatınca ses gitmez");
}

/* ---------------- ses işçileri (AudioWorklet, sahte ortamda) ---------------- */
{
  const kayit = {};
  const ortam = { sampleRate: 48000, registerProcessor: (ad, K) => (kayit[ad] = K),
    AudioWorkletProcessor: class { constructor() { this.port = { mesajlar: [], postMessage(m) { this.mesajlar.push(m); } }; } } };
  vm.runInNewContext(read("konusma/ses-worklet.js"), ortam);
  // Mikrofon: 48 kHz → 16 kHz, 100 ms'lik (1600 örnek) parçalar
  const mic = new kayit.mikrofon();
  for (let i = 0; i < 75; i++) { // 75 × 128 = 9600 giriş örneği = 200 ms
    const ch = new Float32Array(128).map((_, j) => 0.5 * Math.sin(2 * Math.PI * 440 * (i * 128 + j) / 48000));
    mic.process([[ch]]);
  }
  const parcalar = mic.port.mesajlar;
  ok(parcalar.length === 2 && new Int16Array(parcalar[0].pcm).length === 1600, "mikrofon: 200 ms → 2 × 1600 örnek, gelen " + parcalar.length);
  ok(parcalar[0].duzey > 0.2 && parcalar[0].duzey < 0.5, "mikrofon ses düzeyi");
  // Oynatıcı: 24 kHz → 48 kHz, tampon dolunca çalar, temizle susturur
  const oyn = new kayit.oynatici();
  const cik = () => { const out = [[new Float32Array(128)]]; oyn.process([], out); return out[0][0]; };
  oyn.port.onmessage({ data: { ses: new Float32Array(1200).fill(0.25) } });
  ok(cik().every((v) => v === 0), "oynatıcı: tampon (100 ms) dolmadan çalmaz");
  oyn.port.onmessage({ data: { ses: new Float32Array(1200).fill(0.25) } });
  const o1 = cik();
  ok(o1.every((v) => Math.abs(v - 0.25) < 1e-6) && oyn.port.mesajlar.some((m) => m.caliyor === true), "oynatıcı çalar ve haber verir");
  let toplam = 128; while (oyn.sira.length) { cik(); toplam += 128; }
  ok(Math.abs(toplam - 4800) <= 128, "2400 örnek (24 kHz) ≈ 4800 örnek (48 kHz) çalınır: " + toplam);
  ok(oyn.port.mesajlar[oyn.port.mesajlar.length - 1].caliyor === false, "ses bitince haber verir");
  oyn.port.onmessage({ data: { ses: new Float32Array(4800).fill(0.5) } }); cik();
  oyn.port.onmessage({ data: { temizle: true } });
  ok(cik().every((v) => v === 0) && oyn.sira.length === 0, "araya girmede sıra temizlenir");
  oyn.port.onmessage({ data: { ses: new Float32Array(500).fill(0.1) } }); oyn.port.onmessage({ data: { son: true } });
  ok(cik().some((v) => v !== 0), "tur bitince kısa ses de tampon beklemeden çalar");
}

/* ---------------- kayıt ve sayfa düzeni ---------------- */
const app = read("konusma/app.js");
ok(!/localStorage/.test(app), "konusma/app.js localStorage'a doğrudan dokunmamalı (Gulce.store)");
ok(app.includes('"gulce.konusma"') && /G\.store\.set\(KEY/.test(app), "kayıt Gulce.store ile gulce.konusma'ya");
ok(/sessions\.push\(\{ date: G\.today\(\), time: [^}]*secs: secs/.test(app), "oturum kaydı {date, time, secs, ...}");
ok(/echoCancellation: true/.test(app) && /noiseSuppression: true/.test(app) && /autoGainControl: true/.test(app), "mikrofon: yankı/gürültü/kazanç açık");
ok(app.includes("https://gulce-konusma.erkayaemre.workers.dev/token") && !/AIza[0-9A-Za-z_-]{20,}/.test(app + read("konusma/canli.js")), "Worker adresi var, API anahtarı yok");
const reg = JSON.parse(read("modules.json"));
const mod = reg.subjects.flatMap((s) => s.modules.map((m) => ({ ...m, subject: s.id }))).find((m) => m.id === "konusma");
ok(mod && mod.subject === "ingilizce" && mod.progressKey === "gulce.konusma" && mod.daily === false && mod.href === "konusma/", "modules.json kaydı (İngilizce, daily: false)");
const html = read("konusma/index.html");
const a = html.indexOf("bulut-ayar.js"), b = html.indexOf("shared/bulut.js"), g = html.indexOf("shared/gulce.js");
ok(a >= 0 && b > a && g > b, "betik sırası bulut-ayar, bulut, gulce");
for (const id of ["homeLink", "baslaBtn", "bitirBtn", "kalan", "satirlar", "girisKutu", "durumYazi"]) ok(html.includes('id="' + id + '"'), "sayfada #" + id);
ok(/Konuşmak için önce giriş yapılmalı/.test(html), "girişsiz durum metni");
for (const f of ["canli.js", "talimat.js", "app.js", "style.css"]) ok(html.includes(f), "sayfa " + f + " yüklemeli");
ok(/addModule\("ses-worklet\.js"\)/.test(app) && /registerProcessor\("mikrofon"/.test(read("konusma/ses-worklet.js")) && /registerProcessor\("oynatici"/.test(read("konusma/ses-worklet.js")), "AudioWorklet işçileri");
const veli = read("veli/app.js");
ok(veli.includes('"gulce.konusma"') && veli.includes("renderKonusma") && read("veli/index.html").includes('id="konusma"'), "veli ekranında konuşma bölümü");
const sw = read("sw.js");
ok(Number((/var VERSION = "gulce-v(\d+)";/.exec(sw) || [])[1]) >= 22, "sw.js VERSION konuşma modülüyle (gulce-v22) ya da sonrası");
for (const f of ["konusma/index.html", "konusma/app.js", "konusma/canli.js", "konusma/talimat.js", "konusma/ses-worklet.js", "konusma/style.css"]) {
  ok(sw.includes('"' + f + '"'), "sw.js SHELL'de olmalı: " + f);
  ok(existsSync(join(root, f)), "dosya yok: " + f);
}
ok(!/workers\.dev|googleapis/.test(/var SHELL = \[([\s\S]*?)\];/.exec(sw)[1]), "SHELL'de Worker/Gemini adresi olmamalı");
ok(/^\/\*[\s\S]*?\*\/\s*var VERSION =/.test(sw), "sw.js baş yorumu tek parça olmalı (içinde \"*\/\" geçmemeli)");
try { vm.runInNewContext(sw, { self: { addEventListener() {} }, caches: {}, location: { origin: "x" }, fetch() {}, URL, Response, Request }); }
catch (e) { ok(false, "sw.js betik çalışmıyor: " + e.message); }
ok(read(".github/workflows/kontrol.yml").includes("node scripts/test-konusma.mjs"), "CI'da test-konusma");

if (fails) { console.error(fails + " / " + checks + " kontrol başarısız"); process.exit(1); }
console.log("konuşma: " + checks + " kontrol geçti");
