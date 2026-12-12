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
let pages = 0;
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
    for (const k of ["img", "audio"]) {
      const ext = k === "img" ? ".webp" : ".mp3";
      if (typeof p[k] !== "string" || !p[k].startsWith(s.id + "/") || !p[k].endsWith(ext)) err(pw, k + " '" + s.id + "/NN" + ext + "' biçiminde olmalı");
      else if (!fileOk(join(dir, p[k]))) err(pw, k + " dosyası yok ya da boş: " + p[k]);
    }
  });
  const c = s.credit || {};
  for (const k of ["author", "illustrator", "narrator", "source", "sourceTitle", "license"]) if (!c[k]) err(w, "credit." + k + " boş");
  for (const k of ["sourceUrl", "storybooksUrl"]) if (!/^https:\/\//.test(c[k] || "")) err(w, "credit." + k + " https bağlantısı olmalı");
  const L = c.licenses || {};
  for (const k of ["text", "images", "audio"]) {
    const x = L[k] || {};
    if (!/^CC BY \d\.\d$/.test(x.name || "")) err(w, "lisans (" + k + ") CC BY olmalı: " + (x.name || "yok"));
    if (!/^https:\/\/creativecommons\.org\/licenses\/by\/\d\.\d\/$/.test(x.url || "")) err(w, "lisans bağlantısı (" + k + ") CC BY olmalı: " + (x.url || "yok"));
  }
}
// Klasörde listede olmayan hikâye kalmasın
for (const d of readdirSync(dir, { withFileTypes: true })) {
  if (d.isDirectory() && !ids.has(d.name)) err("okuma/content/" + d.name, "hikayeler.json'da yok");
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
  hz("uygun sayfa", H.uygun({ text: "What are you doing?" }) && !H.uygun({ text: "" }) && !H.uygun({ text: "— !" }) && !H.uygun({ text: Array(200).fill("word").join(" ") }));
  // Gerçek hikâyelerin hepsi hizalanabilmeli ve kendisiyle tam eşleşmeli
  let uygunSayfa = 0;
  for (const s of bank.stories || []) for (const p of s.pages || []) {
    if (H.uygun(p)) uygunSayfa++;
    const rr = H.hizala(p.text, p.text);
    if (rr.toplam && rr.oran !== 1) err("hizala " + s.id, "sayfa kendisiyle tam eşleşmeli: " + p.text.slice(0, 40));
  }
  if (!uygunSayfa) err("hizala", "sesli okumaya uygun sayfa yok");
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
for (const id of ["novaBtn", "novaNot", "novaBar", "novaBitir", "novaKalan", "lejant", "listenBtn", "partyNot"]) if (!html.includes('id="' + id + '"')) err("okuma/index.html", "#" + id + " yok");
if (!/Mikrofon izni ister/.test(html)) err("okuma/index.html", "mikrofon izni açıklaması yok");
if (!/GulceKapsul\.olustur\(/.test(app) || /new C\.Oturum|getUserMedia|\/sayac/.test(app)) err("okuma/app.js", "Konuşma Kapsülü oturum motoru (konusma/oturum.js) kullanılmalı, kopyalanmamalı");
if (!/T\.okumaTalimati\(/.test(app) || !/T\.sayfaNotu\(/.test(app) || !/K\.bilgi\(/.test(app)) err("okuma/app.js", "okuma talimatı ve sayfa notu (clientContent) gitmeli");
if (!/notlar: \{ veda: T\.NOT\.okumaVeda, sessiz: T\.NOT\.sessiz \}/.test(app)) err("okuma/app.js", "veda ve sessizlik notları");
if (!/worklet: "\.\.\/konusma\/ses-worklet\.js"/.test(app)) err("okuma/app.js", "ses işçisi konusma/ses-worklet.js");
if (!/tur: "okuma"/.test(app) || !/secs >= 60/.test(app) || !/K\.analizGonder\(/.test(app)) err("okuma/app.js", "1 dk'dan uzun sesli okuma tur:okuma ile analize gitmeli");
if (!/girisVar\(\)/.test(app) || !/giriş gerekli/.test(app) || !/btn\.disabled = true/.test(app)) err("okuma/app.js", "girişsiz düğme pasif ve açıklamalı olmalı");
if (!/H\.uygun\(/.test(app)) err("okuma/app.js", "düğme yalnız sesli okumaya uygun sayfada");
if (!/if \(!story \|\| novaAktif\(\)\) return;/.test(app)) err("okuma/app.js", "Nova oturumunda kayıtlı ses çalmamalı");
if (/"okuma\/content\/\d{4}\//.test(sw)) err("sw.js", "hikâye resim/sesleri SHELL'e eklenmemeli");
// sw.js tarayıcıda çalışabilmeli (yorum içindeki "*/" gibi hatalar betiği sessizce bozar)
try { vm.runInNewContext(sw, { self: { addEventListener() {} }, caches: {}, location: { origin: "x" }, fetch() {}, URL, Response, Request }); }
catch (e) { err("sw.js", "betik çalışmıyor: " + e.message); }

if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
const byLevel = {};
for (const s of bank.stories) byLevel[s.level] = (byLevel[s.level] || 0) + 1;
console.log("Okuma köşesi geçerli (hizalama dahil): " + bank.stories.length + " hikâye (" + Object.keys(byLevel).map((l) => "seviye " + l + ": " + byLevel[l]).join(", ") + "), " + pages + " sayfa, " + (bank.skipped || []).length + " atlandı");
