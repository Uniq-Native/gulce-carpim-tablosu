// Okuma köşesi içerik denetimi: okuma/content/hikayeler.json, sayfa resim/sesleri, atıf ve lisans alanları.
// Kullanım: node scripts/test-okuma.mjs
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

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

// Modül kuralları: ilerleme yalnız Gulce.store ile; sw.js kabukta yalnız modül dosyaları
const app = readFileSync(join(root, "okuma/app.js"), "utf8");
if (/localStorage/.test(app)) err("okuma/app.js", "localStorage doğrudan kullanılmamalı (Gulce.store)");
if (!app.includes('"gulce.okuma"')) err("okuma/app.js", "gulce.okuma anahtarı kullanılmalı");
const sw = readFileSync(join(root, "sw.js"), "utf8");
for (const f of ["okuma/index.html", "okuma/app.js", "okuma/style.css", "okuma/content/hikayeler.json"]) if (!sw.includes('"' + f + '"')) err("sw.js", "SHELL'de yok: " + f);
if (/"okuma\/content\/\d{4}\//.test(sw)) err("sw.js", "hikâye resim/sesleri SHELL'e eklenmemeli");
// sw.js tarayıcıda çalışabilmeli (yorum içindeki "*/" gibi hatalar betiği sessizce bozar)
try { vm.runInNewContext(sw, { self: { addEventListener() {} }, caches: {}, location: { origin: "x" }, fetch() {}, URL, Response, Request }); }
catch (e) { err("sw.js", "betik çalışmıyor: " + e.message); }

if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
const byLevel = {};
for (const s of bank.stories) byLevel[s.level] = (byLevel[s.level] || 0) + 1;
console.log("Okuma içeriği geçerli: " + bank.stories.length + " hikâye (" + Object.keys(byLevel).map((l) => "seviye " + l + ": " + byLevel[l]).join(", ") + "), " + pages + " sayfa, " + (bank.skipped || []).length + " atlandı");
