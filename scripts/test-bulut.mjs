// shared/bulut.js eşitleme mantığı ve sayfaların bulut betiğini yüklediği denetimi.
// Kullanım: node scripts/test-bulut.mjs
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const B = createRequire(import.meta.url)(join(root, "shared/bulut.js"));
let fails = 0, checks = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.error("HATA: " + msg); } };
const same = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg + " -> " + JSON.stringify(a) + " beklenen " + JSON.stringify(b));

// Hangi anahtarlar eşitlenir
ok(B.syncable("gulce.stats") && B.syncable("gulce.kelime") && B.syncable("gulce.konusma") && B.syncable("gulce.ses"), "Gülce anahtarları eşitlenmeli");
ok(!B.syncable("gulce.ses.veli"), "ses oyunları veli denemesi eşitlenmemeli");
ok(!B.syncable("gulce.konusma.veli"), "konuşma deneme kaydı eşitlenmemeli");
ok(B.syncable("gulce.nova") && !B.syncable("gulce.nova.veli"), "Nova sohbet analizleri (gulce.nova) eşitlenmeli, velinin denemesi eşitlenmemeli");
ok(!B.syncable("gulce.stats.mira") && !B.syncable("gulce.stats.veli"), "isimli/veli kayıtları eşitlenmemeli");
ok(!B.syncable("gulce.bulut.oturum") && !B.syncable("gulce.yedek.stats") && !B.syncable("baska"), "iç anahtarlar eşitlenmemeli");

const R = (json, guncel) => ({ json, guncel });
same(B.plan({ "gulce.nova": '{"oturumlar":[1]}' }, { "gulce.nova": 20 }, { "gulce.nova": R('{"oturumlar":[]}', 10) }), { adopt: [], push: ["gulce.nova"], backup: [] }, "yeni analiz buluta gider");
// İlk cihaz: bulut boş, yerel kayıt var -> gönder
same(B.plan({ "gulce.stats": '{"a":1}' }, {}, {}), { adopt: [], push: ["gulce.stats"], backup: [] }, "ilk taşıma");
// Yeni cihaz: yerel boş -> al
same(B.plan({}, {}, { "gulce.stats": R('{"a":1}', 5) }), { adopt: ["gulce.stats"], push: [], backup: [] }, "yeni cihaz");
// Aynı içerik -> bir şey yapma
same(B.plan({ "gulce.en": "x" }, { "gulce.en": 3 }, { "gulce.en": R("x", 9) }), { adopt: [], push: [], backup: [] }, "aynı içerik");
// Zamanlar: yeni olan kazanır
same(B.plan({ "gulce.en": "yerel" }, { "gulce.en": 10 }, { "gulce.en": R("uzak", 5) }), { adopt: [], push: ["gulce.en"], backup: [] }, "yerel yeni");
same(B.plan({ "gulce.en": "yerel" }, { "gulce.en": 5 }, { "gulce.en": R("uzak", 10) }), { adopt: ["gulce.en"], push: [], backup: [] }, "uzak yeni");
// Eşitleme öncesi yerel kayıt + bulut kaydı: uzun olan kazanır, kaybeden yedeklenir
same(B.plan({ "gulce.bolme": '{"sessions":[]}' }, {}, { "gulce.bolme": R('{"sessions":[1,2,3]}', 7) }), { adopt: ["gulce.bolme"], push: [], backup: ["gulce.bolme"] }, "eski boş yerel");
same(B.plan({ "gulce.bolme": '{"sessions":[1,2,3,4]}' }, {}, { "gulce.bolme": R("{}", 7) }), { adopt: [], push: ["gulce.bolme"], backup: [] }, "eski dolu yerel");
// Eşitlenmeyen anahtarlar plana girmez
same(B.plan({ "gulce.stats.veli": "x" }, {}, { "gulce.bulut.oturum": R("y", 1) }), { adopt: [], push: [], backup: [] }, "eşitlenmeyenler");

// Firestore belge biçimi gidiş-dönüş
const doc = { name: "projects/p/databases/(default)/documents/hub/gulce/kayit/gulce.stats", fields: B.toFields('{"a":1}', 1234567890123, "tablet") };
same(B.fromDoc(doc), { key: "gulce.stats", json: '{"a":1}', guncel: 1234567890123 }, "belge biçimi");

// Parola türetme: kararlı, 64 onaltılık, koddan farklı
const p1 = await B.derivePassword("1234", webcrypto.subtle), p2 = await B.derivePassword("1234", webcrypto.subtle), p3 = await B.derivePassword("4321", webcrypto.subtle);
ok(/^[0-9a-f]{64}$/.test(p1) && p1 === p2 && p1 !== p3, "parola türetme");

// Ayar dosyası: ya null ya da tam ayar
global.window = {};
new Function("window", readFileSync(join(root, "shared/bulut-ayar.js"), "utf8"))(global.window);
const A = global.window.GULCE_BULUT;
ok(A === null || (A && A.apiKey && A.projectId && /@/.test(A.email)), "bulut-ayar.js null ya da {apiKey, projectId, email} olmalı");
if (A) ok(readFileSync(join(root, "firestore.rules"), "utf8").includes('"' + A.email + '"'), "firestore.rules ayardaki email'i içermeli");
if (A && A.veliEmail) ok(readFileSync(join(root, "firestore.rules"), "utf8").includes('"' + A.veliEmail + '"'), "firestore.rules ayardaki veliEmail'i içermeli");

// gulce.js kullanan her sayfa önce bulut betiklerini yüklemeli; çarpım kendi deposunu kullanır
const pages = ["index.html", "bolme/index.html", "kelime/index.html", "ingilizce/index.html", "veli/index.html", "okuma/index.html", "konusma/index.html", "ses/index.html"];
for (const p of pages) {
  const s = readFileSync(join(root, p), "utf8");
  const a = s.indexOf("bulut-ayar.js"), b = s.indexOf("shared/bulut.js"), g = s.indexOf("shared/gulce.js");
  ok(a >= 0 && b > a && g > b, p + ": bulut-ayar.js, bulut.js, gulce.js sırasıyla yüklenmeli");
}
const carpim = readFileSync(join(root, "carpim/index.html"), "utf8");
ok(carpim.includes("shared/bulut.js") && carpim.includes("GulceBulut.changed"), "carpim: bulut betiği ve değişiklik kancası olmalı");

// Veli deneme modu: veli cihazında Gülce'nin anahtarları .veli ekiyle ayrılır, buluta gitmez
{
  const ls = new Map(), changed = [];
  const fakeLS = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  const run = (profil) => {
    const w = { GulceBulut: { profile: () => profil, changed: (k) => changed.push(k) } };
    new Function("window", "localStorage", "location", readFileSync(join(root, "shared/gulce.js"), "utf8"))(w, fakeLS, { search: "" });
    return w.Gulce;
  };
  const V = run("veli");
  ok(V.NS === ".veli", "veli cihazında NS .veli olmalı");
  V.store.set("gulce.stats", { sessions: [{ date: "2026-12-11" }] });
  ok(ls.has("gulce.stats.veli") && !ls.has("gulce.stats"), "veli denemesi gulce.stats.veli'ye yazılmalı, Gülce'ninkine değil");
  ok(changed.length && !B.syncable(changed[changed.length - 1]), "veli deneme anahtarı eşitlenmemeli");
  ok(run("gulce").NS === "", "Gülce cihazında NS boş olmalı");
  const DENEME = /^gulce\..+\.veli$/;
  ok(DENEME.test("gulce.stats.veli") && DENEME.test("gulce.kelime.veli") && !DENEME.test("gulce.stats") && !DENEME.test("gulce.bulut.oturum") && !DENEME.test("gulce.stats.mira"), "deneme silme yalnız .veli anahtarlarını seçmeli");
  ok(readFileSync(join(root, "veli/app.js"), "utf8").includes(String.raw`/^gulce\..+\.veli$/`), "veli/app.js aynı deneme desenini kullanmalı");
}
// Modüller kayda yalnız Gulce.store ile yazmalı (yoksa veli denemesi Gülce'nin kaydına karışır)
for (const f of ["index.html", "bolme/app.js", "kelime/app.js", "ingilizce/app.js", "bilsem/app.js", "konusma/app.js", "ses/app.js", "dersler/app.js", "dersler/logic.js", "okuma/app.js"]) {
  ok(!/localStorage\.setItem/.test(readFileSync(join(root, f), "utf8")), f + ": localStorage'a doğrudan yazmamalı");
}
ok(/id="deneme"[\s\S]*href="\.\.\/"/.test(readFileSync(join(root, "veli/index.html"), "utf8")), "veli ekranında 'Veli olarak oyna' bağlantısı olmalı");

// Nova ile Dersler: kayıt gulce.dersler eşitlenir (SYNC_RE); ana sayfa altı yazısı bulut açıkken doğru
ok(B.syncable("gulce.dersler") && !B.syncable("gulce.dersler.veli") && !B.syncable("gulce.dersler.mira"), "gulce.dersler eşitlenir, veli/isimli kopyaları eşitlenmez");
ok(/G\.store\.set\(D\.KEY/.test(readFileSync(join(root, "dersler/app.js"), "utf8")) && /KEY = "gulce\.dersler"/.test(readFileSync(join(root, "dersler/logic.js"), "utf8")), "dersler kaydı Gulce.store ile gulce.dersler'e");
{
  const ih = readFileSync(join(root, "index.html"), "utf8");
  ok(/id="foot">İlerleme sadece bu tablette saklanır\.</.test(ih) && /"İlerleme buluta kaydediliyor\."/.test(ih) && /B\.enabled && B\.session\(\)/.test(ih), "ana sayfa altı: bulut ve oturum varsa 'İlerleme buluta kaydediliyor', yoksa eski metin");
}

// Konuşma Worker'ı için ID token dışa açık olmalı (iç token() yenileme mantığını kullanır)
ok(/api\.idToken = function/.test(readFileSync(join(root, "shared/bulut.js"), "utf8")), "bulut.js: api.idToken dışa açık olmalı");
ok(typeof B.idToken === "undefined", "Node'da (tarayıcı dışı) idToken olmamalı");

// Service worker listesindeki dosyalar var olmalı
const sw = readFileSync(join(root, "sw.js"), "utf8");
const shell = JSON.parse("[" + /var SHELL = \[([\s\S]*?)\];/.exec(sw)[1] + "]");
for (const f of shell) if (!f.endsWith("/") && f !== "./") ok(existsSync(join(root, f)), "sw.js SHELL dosyası yok: " + f);

if (fails) { console.error(fails + " / " + checks + " kontrol başarısız"); process.exit(1); }
console.log("bulut: " + checks + " kontrol geçti");
