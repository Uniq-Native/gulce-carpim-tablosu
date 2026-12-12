/* gulce-konusma Worker'ının saf mantığı: ağ ve KV yok, Node'da test edilir (scripts/test-konusma-worker.mjs).
   - Kim: Firebase'in doğruladığı e-postadan rol ("gulce" ya da "veli"). Sayaçlar role göre ayrı tutulur;
     velinin denemeleri Gülce'nin süresinden düşmez.
   - Gün: Europe/Istanbul saatine göre YYYY-MM-DD.
   - Süre: günlük sınır (veli seçer, varsayılan 30 dk) + o güne veli ek süresi (yalnız Gülce) − kullanılan.
   - Analiz: sohbet dökümünden Gemini metin modeline gidecek istek ve gelen JSON'un denetimi. */

export const IZINLI = { "gulce.evren@example.com": "gulce", "gulce.veli@example.com": "veli" };
export const SINIR_SECENEK = [15, 30, 45, 60, 90];
export const VARSAYILAN_DK = 30;
export const EK_UST_DK = 180;          /* bir güne eklenebilecek en çok ek süre */
export const SAYAC_UST_SN = 70;        /* tek /sayac isteğinde sayılan en çok saniye (istemci dakikada bir yollar) */
export const PAY_SN = 60;              /* token süresine eklenen pay: istemci kapatmazsa Gemini keser */
export const TOKEN_UST_SN = 30 * 60;   /* tek token en çok 30 dk */
export const DOKUM_UST_BAYT = 40 * 1024;
export const ANALIZ_MODEL = "gemini-3.5-flash-lite";

export function rolBul(email) {
  return IZINLI[String(email || "").toLowerCase()] || null;
}

const GUN_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });
export function gunAnahtari(ms) {
  const p = {};
  for (const x of GUN_FMT.formatToParts(new Date(ms == null ? Date.now() : ms))) p[x.type] = x.value;
  return p.year + "-" + p.month + "-" + p.day;
}

/* KV'deki ayar metninden geçerli ayar */
export function ayarOku(raw) {
  let a = null;
  try { a = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { a = null; }
  const dk = a && SINIR_SECENEK.includes(Number(a.gunlukDk)) ? Number(a.gunlukDk) : VARSAYILAN_DK;
  return { gunlukDk: dk };
}
function sayi(v) { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; }

/* rol için bugünkü durum: {sinirSn, kullanilanSn, kalanSn} */
export function kalanHesapla(rol, ayar, ekDk, kullanilanSn) {
  const sinirSn = (ayarOku(ayar).gunlukDk + (rol === "gulce" ? Math.min(EK_UST_DK, sayi(ekDk)) : 0)) * 60;
  const kul = Math.round(sayi(kullanilanSn));
  return { sinirSn, kullanilanSn: kul, kalanSn: Math.max(0, sinirSn - kul) };
}

/* Token ömrü (saniye): kalan süre + pay, en çok 30 dk. kalan 0 ise token verilmez (null). */
export function tokenSuresi(kalanSn) {
  const k = Math.floor(sayi(kalanSn));
  if (k <= 0) return null;
  return Math.min(TOKEN_UST_SN, k + PAY_SN);
}

/* /sayac isteğinde sayılacak saniye. sn: istemcinin bildirdiği, sonMs: bu rolün son sayaç zamanı.
   Tek istekte en çok 70 sn; arka arkaya yağdırılan istekler de son istekten bu yana geçen süreyi (+10 sn) aşamaz. */
export function sayacArtisi(sn, sonMs, simdiMs) {
  let n = Number(sn);
  if (!Number.isFinite(n) || n <= 0) return 0;
  n = Math.min(n, SAYAC_UST_SN);
  const son = Number(sonMs);
  if (Number.isFinite(son) && son > 0 && simdiMs >= son) n = Math.min(n, (simdiMs - son) / 1000 + 10);
  return Math.max(0, Math.round(n));
}

/* /ayar gövdesi. Yalnız veli. Dönüş: {durum: 403|400} ya da {gunlukDk} / {ekDk: bugünkü yeni toplam} */
export function ayarIstegi(rol, govde, mevcutEkDk) {
  if (rol !== "veli") return { durum: 403, hata: "yalniz-veli" };
  const g = govde && typeof govde === "object" ? govde : {};
  if (g.gunlukDk != null) {
    const dk = Number(g.gunlukDk);
    if (!SINIR_SECENEK.includes(dk)) return { durum: 400, hata: "gunlukDk" };
    return { gunlukDk: dk };
  }
  if (g.bugunEkDk != null) {
    const ek = Number(g.bugunEkDk);
    if (!Number.isInteger(ek) || ek < 5 || ek > 60) return { durum: 400, hata: "bugunEkDk" };
    return { ekDk: Math.min(EK_UST_DK, sayi(mevcutEkDk) + ek) };
  }
  return { durum: 400, hata: "bos" };
}

/* ---------------- analiz ---------------- */

/* Gövde: {dokum: [{kim: "cocuk"|"nova", metin}], sureSn, ad}. Dönüş {hata} ya da {satirlar, sureSn, ad}. */
export function dokumDogrula(govde, hamBayt) {
  if (hamBayt > DOKUM_UST_BAYT + 2048) return { hata: "buyuk", durum: 413 };
  const g = govde && typeof govde === "object" ? govde : null;
  if (!g || !Array.isArray(g.dokum)) return { hata: "dokum", durum: 400 };
  const satirlar = [];
  let bayt = 0;
  for (const s of g.dokum) {
    if (!s || (s.kim !== "cocuk" && s.kim !== "nova")) continue;
    const metin = String(s.metin || "").replace(/\s+/g, " ").trim();
    if (!metin) continue;
    bayt += new TextEncoder().encode(metin).length + 8;
    if (bayt > DOKUM_UST_BAYT) return { hata: "buyuk", durum: 413 };
    satirlar.push({ kim: s.kim, metin });
  }
  if (!satirlar.some((s) => s.kim === "cocuk")) return { hata: "cocuk-yok", durum: 400 };
  const ad = String(g.ad || "Gülce").replace(/[^A-Za-zÇĞİÖŞÜçğıöşü \-]/g, "").slice(0, 16) || "Gülce";
  return { satirlar, sureSn: Math.round(sayi(g.sureSn)), ad };
}

const LISTE = (items, max) => ({ type: "ARRAY", maxItems: max, items });
const METIN = { type: "STRING" };
export const ANALIZ_SEMASI = {
  type: "OBJECT",
  properties: {
    ozet: METIN,
    zorlandigi: LISTE(METIN, 8),
    hatalar: LISTE({ type: "OBJECT", properties: { soyledigi: METIN, dogrusu: METIN, aciklama: METIN }, required: ["soyledigi", "dogrusu", "aciklama"] }, 6),
    iyiKullandigi: LISTE(METIN, 8),
    tekrarKelimeleri: LISTE({ type: "OBJECT", properties: { en: METIN, tr: METIN, ex: METIN }, required: ["en", "tr", "ex"] }, 8),
    sonrakiSohbet: LISTE(METIN, 3),
    seviye: { type: "STRING", enum: ["A1", "A2"] }
  },
  required: ["ozet", "zorlandigi", "hatalar", "iyiKullandigi", "tekrarKelimeleri", "sonrakiSohbet", "seviye"]
};

export function analizTalimati(ad) {
  return [
    "You analyse the transcript of an English speaking practice between Captain Nova (an AI conversation buddy) and " + ad + ", an 8-9 year old girl from Turkey. Her first language is Turkish; she learns English in Novakid lessons (level A1-A2).",
    "The transcript comes from automatic speech recognition (ASR). Lines marked CHILD are " + ad + ", lines marked NOVA are the AI.",
    "",
    "RULES",
    "- Only report mistakes the child really made in CHILD lines. Never invent mistakes. If you are not sure, leave it out.",
    "- The ASR may have misheard words. Do not count odd or similar-sounding words, missing punctuation, capitalisation or spelling as mistakes. Judge only clear grammar and word choice errors.",
    "- If she used a Turkish word instead of an English one, put the English word in zorlandigi and tekrarKelimeleri (not in hatalar).",
    "- Never write personal information (home address, school name, phone number, e-mail, passwords, where she is, full names of other people) anywhere in the output, even if it appears in the transcript.",
    "",
    "FIELDS",
    "- ozet: 1-2 short sentences IN TURKISH for her parent: what they talked about and how she did.",
    "- zorlandigi: English words or structures she struggled with (asked for help, used Turkish, made a mistake, could not answer). At most 8, short.",
    "- hatalar: real mistakes. soyledigi = her words (short), dogrusu = the correct English, aciklama = a very short explanation IN TURKISH (at most 10 words). At most 6.",
    "- iyiKullandigi: English words or structures she used well. At most 8, short.",
    "- tekrarKelimeleri: A1-A2 words or short phrases for flashcard review: ones she struggled with or met for the first time in this chat. en = English (letters only), tr = Turkish meaning, ex = a short, simple, child-friendly example sentence that contains the word (at most 10 words). At most 8.",
    "- sonrakiSohbet: 2-3 short notes IN ENGLISH for Captain Nova's next chat with her: what they talked about, what to practise again. No personal information.",
    "- seviye: your estimate, A1 or A2.",
    "- If she said almost nothing, return empty lists and say so in ozet."
  ].join("\n");
}

export function analizIstegi(d) {
  const metin = d.satirlar.map((s) => (s.kim === "cocuk" ? "CHILD: " : "NOVA: ") + s.metin).join("\n");
  return {
    systemInstruction: { parts: [{ text: analizTalimati(d.ad) }] },
    contents: [{ role: "user", parts: [{ text: "Conversation (" + Math.round(d.sureSn / 60) + " min):\n\n" + metin }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: ANALIZ_SEMASI, temperature: 0.2, maxOutputTokens: 4096 }
  };
}

/* generateContent yanıtından metin (düşünce parçaları hariç) */
export function yanitMetni(j) {
  const parts = (j && j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
  return parts.filter((p) => p && typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
}

function kisa(v, max) {
  const s = String(v == null ? "" : v).replace(/[<>]/g, "").replace(/https?:\/\/\S+/gi, "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
}
function liste(v, max, f) { return (Array.isArray(v) ? v : []).map(f).filter(Boolean).slice(0, max); }
const EN_RE = /^[A-Za-z][A-Za-z ' -]{0,39}$/;

/* Modelin JSON'unu denetler, kısaltır; olmazsa null. İstemci (shared/nova.js) aynı biçime güvenir. */
export function analizTemizle(o) {
  if (!o || typeof o !== "object" || typeof o.ozet !== "string") return null;
  const gorulen = new Set();
  return {
    ozet: kisa(o.ozet, 400),
    zorlandigi: liste(o.zorlandigi, 8, (x) => kisa(x, 60) || null),
    hatalar: liste(o.hatalar, 6, (h) => h && h.soyledigi && h.dogrusu
      ? { soyledigi: kisa(h.soyledigi, 120), dogrusu: kisa(h.dogrusu, 120), aciklama: kisa(h.aciklama, 100) } : null),
    iyiKullandigi: liste(o.iyiKullandigi, 8, (x) => kisa(x, 60) || null),
    tekrarKelimeleri: liste(o.tekrarKelimeleri, 8, (w) => {
      if (!w) return null;
      const en = kisa(w.en, 40).replace(/[.!?,]+$/, ""), tr = kisa(w.tr, 40);
      if (!EN_RE.test(en) || !tr || gorulen.has(en.toLowerCase())) return null;
      gorulen.add(en.toLowerCase());
      let ex = kisa(w.ex, 120);
      const ilk = en.split(" ")[0].toLowerCase();
      if (ex.split(/\s+/).length > 14 || ex.toLowerCase().indexOf(ilk) < 0) ex = "";
      return { en, tr, ex };
    }),
    sonrakiSohbet: liste(o.sonrakiSohbet, 3, (x) => kisa(x, 200) || null),
    seviye: o.seviye === "A2" ? "A2" : "A1"
  };
}
