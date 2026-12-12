// modules.json (Gülce sayfasındaki dersler ve modül kartları) kontrolü.
// Kullanım: node scripts/validate-modules.mjs
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const err = (where, msg) => errors.push(where + ": " + msg);
const COLORS = ["lime", "sky", "amber", "coral"];
const ID = /^[a-z0-9-]+$/;

let reg;
try { reg = JSON.parse(readFileSync(join(root, "modules.json"), "utf8")); }
catch (e) { console.error("modules.json okunamadı: " + e.message); process.exit(1); }

if (reg.schema !== 1) err("modules.json", "schema 1 olmalı");
if (!Array.isArray(reg.subjects) || !reg.subjects.length) err("modules.json", "subjects boş olamaz");
const ids = new Set(), keys = new Set();
for (const [i, s] of (reg.subjects || []).entries()) {
  const w = "subjects[" + i + "]";
  if (!ID.test(s.id || "")) err(w, "id küçük harf/rakam/tire olmalı");
  if (!s.title) err(w, "title gerekli");
  if (!Array.isArray(s.modules) || !s.modules.length) { err(w, "modules boş olamaz"); continue; }
  for (const m of s.modules) {
    const mw = w + "." + (m.id || "?");
    if (!ID.test(m.id || "")) err(mw, "id küçük harf/rakam/tire olmalı");
    if (ids.has(m.id)) err(mw, "id tekrar ediyor"); ids.add(m.id);
    if (!m.title || !m.text) err(mw, "title ve text gerekli");
    if (!m.glyph) err(mw, "glyph gerekli (görsel yoksa ya da yüklenemezse gösterilir)");
    if (m.color && !COLORS.includes(m.color)) err(mw, "color şunlardan biri olmalı: " + COLORS.join(", "));
    if (m.image != null) {
      if (typeof m.image !== "string" || /^[a-z]+:|^\/\//i.test(m.image)) err(mw, "image depo içinde göreli yol olmalı");
      else if (!existsSync(join(root, m.image))) err(mw, "image dosyası yok: " + m.image);
    }
    if (m.soon) continue;
    if (typeof m.href !== "string" || !/^[a-z0-9-]+\/$/.test(m.href)) err(mw, "href 'klasor/' biçiminde olmalı");
    else if (!existsSync(join(root, m.href, "index.html"))) err(mw, "klasörde index.html yok: " + m.href);
    if (!/^gulce\.[a-z0-9.-]+$/.test(m.progressKey || "")) err(mw, "progressKey 'gulce.' ile başlamalı");
    else if (keys.has(m.progressKey)) err(mw, "progressKey başka modülde de var"); else keys.add(m.progressKey);
  }
}
// Ana sayfa sırası: homeOrder her modülü tam bir kez içerir, "yakında" kartları en sonda
const all = (reg.subjects || []).flatMap((s) => s.modules || []);
if (!Array.isArray(reg.homeOrder)) err("modules.json", "homeOrder dizisi gerekli (ana sayfadaki kart sırası)");
else {
  const seen = new Set();
  for (const id of reg.homeOrder) {
    if (!ids.has(id)) err("homeOrder", "bilinmeyen modül: " + id);
    if (seen.has(id)) err("homeOrder", "tekrar ediyor: " + id); seen.add(id);
  }
  for (const m of all) if (!seen.has(m.id)) err("homeOrder", "eksik modül: " + m.id);
  const soon = reg.homeOrder.map((id) => all.find((m) => m.id === id)).map((m) => !!(m && m.soon));
  if (soon.some((v, i) => !v && soon.slice(0, i).some(Boolean))) err("homeOrder", "\"yakında\" kartları en sonda olmalı");
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log("modules.json geçerli: " + ids.size + " modül");
