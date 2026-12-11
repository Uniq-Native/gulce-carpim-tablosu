// İngilizce içerik doğrulayıcı: node scripts/validate-content.mjs
// index.json'daki her ders dosyasını şemaya göre denetler; hata varsa çıkış kodu 1.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "ingilizce", "content");
const errors = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const isStr = (x) => typeof x === "string" && x.trim().length > 0;
const DATE = /^\d{4}-\d{2}-\d{2}$/, PERIOD = /^\d{4}-\d{2}$/, ID = /^[a-z0-9][a-z0-9-]*$/;
const TYPES = new Set(["choose", "listen", "match", "order", "speak"]);

let index;
try { index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8")); } catch (e) { console.error("index.json okunamadı:", e.message); process.exit(1); }
if (index.schema !== 1 || !Array.isArray(index.lessons)) err("index.json", "schema:1 ve lessons[] olmalı");

const listed = new Set(), lessonIds = new Set();
for (const entry of index.lessons || []) {
  const where = `index.json/${entry.file}`;
  if (!isStr(entry.file) || !entry.file.endsWith(".json") || entry.file.includes("/")) { err(where, "file geçersiz"); continue; }
  listed.add(entry.file);
  let L;
  try { L = JSON.parse(readFileSync(join(dir, entry.file), "utf8")); } catch (e) { err(entry.file, "okunamadı: " + e.message); continue; }
  const w = entry.file;
  if (L.schema !== 1) err(w, "schema 1 olmalı");
  if (!isStr(L.id) || !ID.test(L.id)) err(w, "id küçük harf/rakam/tire olmalı");
  if (L.id + ".json" !== entry.file) err(w, "dosya adı id + .json olmalı");
  if (lessonIds.has(L.id)) err(w, "id tekrar ediyor"); lessonIds.add(L.id);
  if (entry.id !== L.id) err(where, "index'teki id dosyadakiyle aynı olmalı");
  if (L.lessonDate != null && !DATE.test(L.lessonDate)) err(w, "lessonDate YYYY-MM-DD olmalı");
  if (L.period != null && !PERIOD.test(L.period)) err(w, "period YYYY-MM olmalı");
  if (!L.lessonDate && !L.period) err(w, "lessonDate ya da period gerekli");
  if ((entry.lessonDate || null) !== (L.lessonDate || null)) err(where, "lessonDate index ile aynı olmalı");
  if (!["novakid", "manual"].includes(L.source)) err(w, "source novakid ya da manual olmalı");
  if (!isStr(L.title) || !isStr(L.focus)) err(w, "title ve focus gerekli");
  if (!Array.isArray(L.topics) || !L.topics.length) { err(w, "topics boş"); continue; }
  const itemIds = new Set(), topicIds = new Set();
  for (const T of L.topics) {
    const tw = `${w}/${T.id}`;
    if (!isStr(T.id) || !ID.test(T.id)) err(tw, "topic id geçersiz");
    if (topicIds.has(T.id)) err(tw, "topic id tekrar ediyor"); topicIds.add(T.id);
    for (const k of ["title", "titleTr", "tip"]) if (!isStr(T[k])) err(tw, `${k} gerekli`);
    if (!Array.isArray(T.items) || !T.items.length) { err(tw, "items boş"); continue; }
    for (const it of T.items) {
      const iw = `${tw}/${it.id}`;
      if (!isStr(it.id) || !ID.test(it.id)) err(iw, "item id geçersiz");
      if (itemIds.has(it.id)) err(iw, "item id ders içinde tekrar ediyor"); itemIds.add(it.id);
      if (!TYPES.has(it.type)) { err(iw, "type geçersiz: " + it.type); continue; }
      if (it.type === "choose" || it.type === "listen") {
        if (!Array.isArray(it.options) || it.options.length < 2 || it.options.length > 4) err(iw, "options 2-4 olmalı");
        else {
          if (!it.options.includes(it.answer)) err(iw, "answer options içinde olmalı");
          if (new Set(it.options).size !== it.options.length) err(iw, "options tekrar ediyor");
        }
      }
      if (it.type === "choose" && !isStr(it.prompt)) err(iw, "prompt gerekli");
      if (it.type === "choose" && (it.prompt || "").split("___").length > 2) err(iw, "prompt'ta en fazla bir ___ olabilir");
      if (it.type === "listen" && !isStr(it.say)) err(iw, "say gerekli");
      if (it.type === "listen" && it.answer === it.say && !isStr(it.tr)) err(iw, "İngilizce kelime seçilen listen sorusunda tr (Türkçe anlam) gerekli");
      if (it.type === "match") {
        if (!Array.isArray(it.pairs) || it.pairs.length < 2 || it.pairs.length > 6) err(iw, "pairs 2-6 olmalı");
        else for (const p of it.pairs) if (!Array.isArray(p) || p.length !== 2 || !isStr(p[0]) || !isStr(p[1])) err(iw, "pair [en, tr] olmalı");
      }
      if ((it.type === "order" || it.type === "speak") && !isStr(it.sentence)) err(iw, "sentence gerekli");
      if (it.type === "order" && it.sentence && it.sentence.split(/\s+/).length > 12) err(iw, "order cümlesi en fazla 12 kelime");
      const text = JSON.stringify(it);
      if (/https?:\/\/|<[a-z]/i.test(text)) err(iw, "link ya da HTML içeremez");
    }
  }
}
for (const f of readdirSync(dir)) if (f.endsWith(".json") && f !== "index.json" && !listed.has(f)) err(f, "index.json'da listelenmemiş");

if (errors.length) { console.error(errors.join("\n")); console.error(`\n${errors.length} hata`); process.exit(1); }
console.log(`İçerik geçerli: ${index.lessons.length} ders`);
