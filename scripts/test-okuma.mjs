// Okuma köşesi denetimi: okuma/content/hikayeler.json, sayfa resim/sesleri, atıf ve lisans alanları;
// Nova ile sesli okumanın hizalaması (okuma/hizala.js) ve sayfa bağlantıları.
// Kullanım: node scripts/test-okuma.mjs
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "okuma/content");
const errors = [];
const err = (w, m) => errors.push(w + ": " + m);

let bank;
try { bank = JSON.parse(readFileSync(join(dir, "hikayeler.json"), "utf8")); }
catch (e) { console.error("okuma/content/hikayeler.json okunamadı: " + e.message); process.exit(1); }

if (bank.schema !== 1) err("hikayeler.json", "schema 1 olmalı");
if (!bank.source || !/^https:\/\//.test(bank.source.url || "")) err("hikayeler.json", "source.url gerekli");
if (!Array.isArray(bank.stories) || !bank.stories.length) err("hikayeler.json", "stories boş olamaz");

const ids = new Set();
const fileOk = (p) => existsSync(p) && statSync(p).size > 500;
let pages = 0, trSayfa = 0, trMakine = 0;
for (const s of bank.stories || []) {
  const w = "hikaye " + (s.id || "?");
  if (!/^\d{4}$/.test(s.id || "")) err(w, "id dört haneli olmalı");
  if (ids.has(s.id)) err(w, "id tekrar ediyor"); ids.add(s.id);
  if (!(s.level >= 1 && s.level <= 5)) err(w, "level 1-5 olmalı");
  if (!s.title) err(w, "title gerekli");
  if (!Array.isArray(s.pages) || s.pages.length < 2) { err(w, "en az 2 sayfa (kapak + 1) gerekli"); continue; }
  s.pages.forEach((p, i) => {
    const pw = w + " sayfa " + (i + 1);
    pages++;
    if (!p.text || !p.text.trim()) err(pw, "metin boş");
    if (/[<>]|https?:/.test(p.text || "")) err(pw, "metinde HTML ya da bağlantı olmamalı");
    // Türkçesi: her sayfada "tr" (Global Storybooks Türkçe sürümü ya da trMakine: makine çevirisi)
    if (typeof p.tr !== "string" || !p.tr.trim()) err(pw, "tr (Türkçesi) boş");
    else {
      if (/[<>]|https?:/.test(p.tr)) err(pw, "Türkçede HTML ya da bağlantı olmamalı");
      if (p.tr.trim() === p.text.trim() && p.text.trim().split(/\s+/).length > 2) err(pw, "tr İngilizceyle aynı olmamalı");
      if (p.tr.length > p.text.length * 3 + 80) err(pw, "tr sayfa metnine göre çok uzun (eşleşme kaymış olabilir)");
      trSayfa++; if (p.trMakine) trMakine++;
    }
    if (p.trMakine != null && p.trMakine !== true) err(pw, "trMakine yalnız true olabilir");
    if (typeof p.img !== "string" || !p.img.startsWith(s.id + "/") || !p.img.endsWith(".webp")) err(pw, "img '" + s.id + "/NN.webp' biçiminde olmalı");
    else if (!fileOk(join(dir, p.img))) err(pw, "img dosyası yok ya da boş: " + p.img);
    if ("audio" in p) err(pw, "kayıtlı ses (audio) artık kullanılmıyor");
  });
  // Türkçe sayfa sayısı İngilizceyle eşleşir; kapak Türkçesi başlığın çevirisidir
  if (s.pages.filter((p) => p.tr).length !== s.pages.length) err(w, "her sayfanın Türkçesi olmalı (sayfa sayısı eşleşmesi)");
  const c = s.credit || {};
  for (const k of ["author", "illustrator", "source", "sourceTitle", "license"]) if (!c[k]) err(w, "credit." + k + " boş");
  for (const k of ["sourceUrl", "storybooksUrl"]) if (!/^https:\/\//.test(c[k] || "")) err(w, "credit." + k + " https bağlantısı olmalı");
  const L = c.licenses || {};
  if (s.pages.some((p) => p.tr && !p.trMakine)) {
    if (!/^https:\/\/global-asp\.github\.io\/storybooks-english\/stories\/tr\/\d{4}\/$/.test(c.trUrl || "")) err(w, "credit.trUrl Global Storybooks Türkçe sayfası olmalı");
    const t = L.textTr || {};
    if (!/^CC BY \d\.\d$/.test(t.name || "") || !/^https:\/\/creativecommons\.org\/licenses\/by\/\d\.\d\/$/.test(t.url || "")) err(w, "Türkçe metin lisansı (licenses.textTr) CC BY olmalı");
  }
  if (L.audio || c.narrator) err(w, "kayıtlı ses kullanılmıyor: licenses.audio ve narrator olmamalı");
  for (const k of ["text", "images"]) {
    const x = L[k] || {};
    if (!/^CC BY \d\.\d$/.test(x.name || "")) err(w, "lisans (" + k + ") CC BY olmalı: " + (x.name || "yok"));
    if (!/^https:\/\/creativecommons\.org\/licenses\/by\/\d\.\d\/$/.test(x.url || "")) err(w, "lisans bağlantısı (" + k + ") CC BY olmalı: " + (x.url || "yok"));
  }
}
// Klasörde listede olmayan hikâye ve kayıtlı ses (mp3) kalmasın
for (const d of readdirSync(dir, { withFileTypes: true })) {
  if (d.isDirectory() && !ids.has(d.name)) err("okuma/content/" + d.name, "hikayeler.json'da yok");
  if (d.isDirectory()) for (const f of readdirSync(join(dir, d.name))) if (/\.mp3$/i.test(f)) err("okuma/content/" + d.name + "/" + f, "kayıtlı ses artık kullanılmıyor");
}
// Atlananlar listede nedeniyle durur, eklenenlerle çakışmaz
for (const s of bank.skipped || []) {
  if (!s.reason) err("atlanan " + s.id, "neden yazılmalı");
  if (ids.has(s.id)) err("atlanan " + s.id, "hem eklenmiş hem atlanmış");
}

/* ---------------- Nova ile sesli oku: hizalama (okuma/hizala.js) ---------------- */
const H = createRequire(import.meta.url)(join(root, "okuma/hizala.js"));
const durumlar = (r) => r.kelimeler.map((w) => w.durum).join(" ");
const hz = (ad, kosul, ayr) => { if (!kosul) err("hizala", ad + (ayr ? ": " + JSON.stringify(ayr) : "")); };
{
  let r = H.hizala("I am singing.", "i am singing");
  hz("tam okuma yeşil", durumlar(r) === "okundu okundu okundu" && r.oran === 1 && r.okunan === 3 && r.toplam === 3, r);
  r = H.hizala("The big dog runs fast.", "The DOG, runs fast!");
  hz("atlanan kelime turuncu (atlandi), büyük/küçük harf ve noktalama yok sayılır", durumlar(r) === "okundu atlandi okundu okundu okundu" && r.atlanan.join() === "big", r);
  r = H.hizala("The big dog runs fast.", "the big dog");
  hz("henüz okunmayan kuyruk bekliyor (turuncu değil)", durumlar(r) === "okundu okundu okundu bekliyor bekliyor", r);
  r = H.hizala("The big dog runs fast.", "the big dog", { bitti: true });
  hz("sayfa geçilince okunmayan kuyruk atlandı", r.atlanan.join() === "runs,fast" && r.oran === 0.6, r);
  r = H.hizala("She sees a house.", "she sees a horse");
  hz("yanlış okunan kelime eşleşmez", r.kelimeler[3].durum !== "okundu", r);
  r = H.hizala("Mr. Lee has 3 dogs. They don't like 21 cats!", "mister lee has three dog they do not like twenty one cat");
  hz("kısaltma (Mr, don't), rakam (3, 21) ve -s farkı eşleşir", r.oran === 1, r);
  r = H.hizala("Mister Lee has three dogs. They do not like twenty-one cats.", "Mr Lee has 3 dogs they don't like 21 cats");
  hz("ters yönde de: ASR rakam ve kısaltma yazarsa eşleşir", r.oran === 1, r);
  r = H.hizala("It's my mum's café.", "it is my mums cafe");
  hz("it's = it is, mum's = mums, aksan yok sayılır", r.oran === 1, r);
  r = H.hizala("I can't see the moon.", "I cannot see the moon");
  hz("can't = cannot", r.oran === 1, r);
  r = H.hizala("The cat sat on the mat.", "the cat the cat sat um on the the mat");
  hz("tekrar ve araya giren sesler bozmaz", r.oran === 1, r);
  r = H.hizala("Look — a bird!", "look a bird");
  hz("yalnız noktalama olan parça sayılmaz", r.toplam === 3 && r.kelimeler[1].durum === "bos" && r.oran === 1, r);
  const yk = H.yardimKelimeleri(["Elephant.", "Great reading, Gülce! Turn the page.", "Try: grass."], "The elephant eats green grass.");
  hz("Nova'nın tek söylediği kelimeler yardım, övgü turu yardım değil", yk.join() === "elephant,grass", yk);
  hz("uzun Nova turu yardım sayılmaz", H.yardimKelimeleri(["Wow, the elephant is big and grey and it eats a lot of green grass every day."], "The elephant eats green grass.").length === 0);
  r = H.hizala("The elephant eats green grass.", "the elephant eats green grass", { yardim: yk });
  hz("yardım edilen kelime okunsa da turuncu (yardim)", durumlar(r) === "okundu yardim okundu okundu yardim" && r.yardim.join() === "elephant,grass", r);
  hz("boş okuma: hepsi bekliyor", durumlar(H.hizala("Hi there.", "")) === "bekliyor bekliyor");
  const parca = H.parcala("Line one.\nLine  two");
  hz("parcala ayraçları korur", parca.map((x) => x.yazi).join("") === "Line one.\nLine  two" && parca.filter((x) => !x.ayrac).length === 4, parca);
  hz("parca sayısı ile hizalama kelime sayısı aynı", H.hizala("Line one.\nLine  two", "").kelimeler.length === 4);
  hz("sayı yazısı", H.sayiYazi(0) === "zero" && H.sayiYazi(105) === "one hundred five" && H.sayiYazi(2026) === "two thousand twenty six");
  hz("kelime sayısı", H.kelimeSayisi("What are you doing?") === 4 && H.kelimeSayisi("") === 0 && H.kelimeSayisi("— !") === 0);
  // Gerçek hikâyelerin hepsi hizalanabilmeli ve kendisiyle tam eşleşmeli
  for (const s of bank.stories || []) for (const p of s.pages || []) {
    if (!H.kelimeSayisi(p.text)) err("hizala " + s.id, "sayfada okunacak kelime yok: " + p.text.slice(0, 40));
    const rr = H.hizala(p.text, p.text);
    if (rr.toplam && rr.oran !== 1) err("hizala " + s.id, "sayfa kendisiyle tam eşleşmeli: " + p.text.slice(0, 40));
  }
  // Uzun sayfa + uzun okuma da çabuk biter
  const t0 = Date.now(); H.hizala(Array(150).fill("word").join(" "), Array(800).fill("word").join(" ")); if (Date.now() - t0 > 500) err("hizala", "çok yavaş");
}

// Modül kuralları: ilerleme yalnız Gulce.store ile; sw.js kabukta yalnız modül dosyaları
const app = readFileSync(join(root, "okuma/app.js"), "utf8");
if (/localStorage/.test(app)) err("okuma/app.js", "localStorage doğrudan kullanılmamalı (Gulce.store)");
if (!app.includes('"gulce.okuma"')) err("okuma/app.js", "gulce.okuma anahtarı kullanılmalı");
const sw = readFileSync(join(root, "sw.js"), "utf8");
for (const f of ["okuma/index.html", "okuma/app.js", "okuma/hizala.js", "okuma/style.css", "okuma/content/hikayeler.json"]) if (!sw.includes('"' + f + '"')) err("sw.js", "SHELL'de yok: " + f);
// Nova ile sesli oku: sayfa bağlantıları
const html = readFileSync(join(root, "okuma/index.html"), "utf8");
const sira = ["../shared/gulce.js", "../shared/nova.js", "../konusma/canli.js", "../konusma/talimat.js", "../konusma/oturum.js", "hizala.js", 'src="app.js"'].map((x) => html.indexOf(x));
if (sira.some((x) => x < 0) || sira.some((x, i) => i && x < sira[i - 1])) err("okuma/index.html", "betik sırası: gulce, nova, canli, talimat, oturum, hizala, app");
for (const id of ["novaNot", "novaBar", "novaBitir", "novaKalan", "lejant", "partyNot"]) if (!html.includes('id="' + id + '"')) err("okuma/index.html", "#" + id + " yok");
// Dinle düğmesi, kayıtlı ses ve "Nova ile sesli oku" düğmesi kaldırıldı: Nova hikâye açılınca kendiliğinden gelir
for (const id of ["novaBtn", "listenBtn", "autoBtn", "audio"]) if (html.includes('id="' + id + '"')) err("okuma/index.html", "#" + id + " kaldırılmalı");
if (/<audio|\.mp3/.test(html + app)) err("okuma", "kayıtlı ses oynatma kalmamalı");
if (/mp3/.test(sw)) err("sw.js", "mp3 önbellek kuralı kalmamalı");
if (!/GulceKapsul\.olustur\(/.test(app) || /new C\.Oturum|getUserMedia|\/sayac/.test(app)) err("okuma/app.js", "Captain Nova Konuşma Atölyesi oturum motoru (konusma/oturum.js) kullanılmalı, kopyalanmamalı");
if (!/T\.okumaTalimati\(/.test(app) || !/T\.sayfaNotu\(/.test(app) || !/K\.bilgi\(/.test(app)) err("okuma/app.js", "okuma talimatı ve sayfa notu (clientContent) gitmeli");
if (!/notlar: \{ veda: T\.NOT\.okumaVeda, sessiz: T\.NOT\.sessiz \}/.test(app)) err("okuma/app.js", "veda ve sessizlik notları");
if (!/worklet: "\.\.\/konusma\/ses-worklet\.js"/.test(app)) err("okuma/app.js", "ses işçisi konusma/ses-worklet.js");
if (!/tur: "okuma"/.test(app) || !/secs >= 60/.test(app) || !/K\.analizGonder\(/.test(app)) err("okuma/app.js", "1 dk'dan uzun sesli okuma tur:okuma ile analize gitmeli");
// Nova kart dokunuşunun içinde başlar (ses/mikrofon kullanıcı hareketinde açılsın)
if (!/openStory\(s, resume \? st\.page : 0\); novaBaslat\(\);/.test(app)) err("okuma/app.js", "hikâye kartına dokununca Nova aynı dokunuşta başlamalı");
// Nova gelemezse sayfa yine okunur: girişsiz, süre dolmuş, mikrofon izni yok, internet yok için kısa not; alert/confirm yok
if (!/K\.girisVar\(\)/.test(app) || !/K\.kalan\(\) === 0/.test(app) || !/navigator\.onLine === false/.test(app) || !/izinKapali\) return/.test(app)) err("okuma/app.js", "Nova gelemediğinde dört neden (giriş, süre, internet, mikrofon izni) açıklanmalı");
if (/\b(alert|confirm|prompt)\(/.test(app)) err("okuma/app.js", "uyarı/onay penceresi kullanılmamalı");
if (!/Nova geliyor…/.test(app)) err("okuma/app.js", "bağlanırken \"Nova geliyor…\" göstergesi olmalı");
if (!/if \(novaAktif\(\)\) K\.bitir\("dugme"\);/.test(app)) err("okuma/app.js", "hikâyeden çıkınca Nova oturumu kapanmalı");
if (/"okuma\/content\/\d{4}\//.test(sw)) err("sw.js", "hikâye resim/sesleri SHELL'e eklenmemeli");
// sw.js tarayıcıda çalışabilmeli (yorum içindeki "*/" gibi hatalar betiği sessizce bozar)
try { vm.runInNewContext(sw, { self: { addEventListener() {} }, caches: {}, location: { origin: "x" }, fetch() {}, URL, Response, Request }); }
catch (e) { err("sw.js", "betik çalışmıyor: " + e.message); }

if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
const byLevel = {};
for (const s of bank.stories) byLevel[s.level] = (byLevel[s.level] || 0) + 1;
console.log("Okuma köşesi geçerli (hizalama dahil): " + bank.stories.length + " hikâye (" + Object.keys(byLevel).map((l) => "seviye " + l + ": " + byLevel[l]).join(", ") + "), " + pages + " sayfa (Türkçesi " + trSayfa + ", makine çevirisi " + trMakine + "), " + (bank.skipped || []).length + " atlandı");
