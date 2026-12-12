/* gulce-konusma Worker'ının saf mantığı: ağ ve KV yok, Node'da test edilir (scripts/test-konusma-worker.mjs).
   - Kim: Firebase'in doğruladığı e-postadan rol ("gulce" ya da "veli"). Sayaçlar role göre ayrı tutulur;
     velinin denemeleri Gülce'nin süresinden düşmez.
   - Gün: Europe/Istanbul saatine göre YYYY-MM-DD.
   - Süre: günlük sınır (veli seçer, varsayılan 30 dk) + o güne veli ek süresi (yalnız Gülce) − kullanılan.
   - Analiz: sohbet dökümünden Gemini metin modeline gidecek istek ve gelen JSON'un denetimi. Sesli okumada (tur "okuma")
     sayfa metinleri ve istemcinin hizalaması da gider; çıktıya okuma {akicilik, takildigi, veliOzeti} eklenir. Nova ile Derslerde
     (tur "ders") dersin başlığı, terimleri ve hedefleri gider; çıktıya ders {anladigi, zorlandigi, dogruCevap, soruSayisi,
     veliOzeti} eklenir, tekrarKelimeleri dersin terimleriyle sınırlanır. Bilinmeyen tur sohbet sayılır (eski sürümler uyumlu). */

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

/* Gövde: {dokum: [{kim: "cocuk"|"nova", metin}], sureSn, ad} ve sesli okumada ek olarak {tur: "okuma", hikaye,
   sayfalar: [{no, metin, oran, atlanan: [kelime], yardim: [kelime]}]} (istemcinin hizalaması); Nova ile Derslerde
   {tur: "ders", ders: {baslik, konu, terimler: [en], hedefler: [metin]}}.
   Dönüş {hata} ya da {satirlar, sureSn, ad, tur, hikaye, sayfalar}. tur verilmezse ya da bilinmiyorsa "sohbet". */
export const SAYFA_UST = 40;
export const TURLER = ["sohbet", "okuma", "ders"];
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
  const d = { satirlar, sureSn: Math.round(sayi(g.sureSn)), ad, tur: TURLER.includes(g.tur) ? g.tur : "sohbet" };
  if (d.tur === "ders") {
    const x = g.ders && typeof g.ders === "object" ? g.ders : {};
    const metinler = (v, n, m) => (Array.isArray(v) ? v : []).map((y) => kisa(y, m)).filter(Boolean).slice(0, n);
    d.ders = { baslik: kisa(x.baslik, 80), konu: x.konu === "science" ? "science" : "math", terimler: metinler(x.terimler, 12, 40), hedefler: metinler(x.hedefler, 4, 120) };
  }
  if (d.tur === "okuma") {
    const kelimeler = (v) => (Array.isArray(v) ? v : []).map((x) => kisa(x, 40)).filter(Boolean).slice(0, 30);
    d.hikaye = kisa(g.hikaye, 120);
    d.sayfalar = (Array.isArray(g.sayfalar) ? g.sayfalar : []).slice(0, SAYFA_UST).map((p, i) => {
      if (!p || typeof p !== "object") return null;
      const oran = Number(p.oran);
      return { no: Math.round(sayi(p.no)) || i + 1, metin: kisa(p.metin, 1200), oran: Number.isFinite(oran) ? Math.max(0, Math.min(1, oran)) : null,
        atlanan: kelimeler(p.atlanan), yardim: kelimeler(p.yardim) };
    }).filter((p) => p && p.metin);
  }
  return d;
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

/* Sesli okuma: ortak alanlar aynen, ek olarak okuma {akicilik, takildigi, veliOzeti} */
export const AKICILIK = ["akici", "gelisiyor", "zorlaniyor"];
export const OKUMA_SEMASI = {
  type: "OBJECT",
  properties: {
    ...ANALIZ_SEMASI.properties,
    okuma: { type: "OBJECT", properties: { akicilik: { type: "STRING", enum: AKICILIK }, takildigi: LISTE(METIN, 10), veliOzeti: METIN }, required: ["akicilik", "takildigi", "veliOzeti"] }
  },
  required: [...ANALIZ_SEMASI.required, "okuma"]
};

/* Nova ile Dersler: ortak alanlar aynen, ek olarak ders {anladigi, zorlandigi, dogruCevap, soruSayisi, veliOzeti} */
export const DERS_SEMASI = {
  type: "OBJECT",
  properties: {
    ...ANALIZ_SEMASI.properties,
    ders: { type: "OBJECT", properties: { anladigi: LISTE(METIN, 8), zorlandigi: LISTE(METIN, 8), dogruCevap: { type: "INTEGER" }, soruSayisi: { type: "INTEGER" }, veliOzeti: METIN },
      required: ["anladigi", "zorlandigi", "dogruCevap", "soruSayisi", "veliOzeti"] }
  },
  required: [...ANALIZ_SEMASI.required, "ders"]
};

function dersAnalizTalimati(ad) {
  return [
    "You analyse a short English lesson. Captain Nova (an AI teacher) taught " + ad + ", an 8-9 year old girl from Turkey, a US grade 2-3 math or science topic in English. Her first language is Turkish; she learns English in Novakid lessons (level A1-A2). The aim is that she learns the English terms of the topic.",
    "You get the lesson title, its terms and goals, and the transcript. The transcript comes from automatic speech recognition (ASR): lines marked CHILD are " + ad + ", lines marked NOVA are the AI.",
    "",
    "RULES",
    "- Judge only what really happened in the transcript. Never invent answers or mistakes. If you are not sure, leave it out.",
    "- The ASR may have misheard words. Do not count odd or similar-sounding words, punctuation or spelling as mistakes.",
    "- Never write personal information (home address, school name, phone number, e-mail, passwords, where she is, full names of other people) anywhere in the output.",
    "",
    "FIELDS",
    "- ozet: 1-2 short sentences IN TURKISH for her parent: which lesson and how it went.",
    "- zorlandigi, hatalar, iyiKullandigi, seviye: as in a normal speaking practice (English words or structures; aciklama in Turkish, at most 10 words).",
    "- tekrarKelimeleri: ONLY terms from the lesson term list that she struggled with (could not say, used Turkish, answered wrong with them). en = the term exactly as in the list, tr = Turkish meaning, ex = a short child-friendly example sentence with the term (at most 10 words). At most 8. Empty if she had no trouble.",
    "- sonrakiSohbet: 1-3 short notes IN ENGLISH for Captain Nova's next lesson with her (what she understood, what to practise). No personal information.",
    "- ders.anladigi: lesson terms or ideas she clearly understood (short, English). At most 8.",
    "- ders.zorlandigi: lesson terms or ideas she found hard (short, English). At most 8.",
    "- ders.soruSayisi: how many lesson questions Nova asked her that she tried to answer (count questions about the topic, not greetings or \"say the word\" requests).",
    "- ders.dogruCevap: how many of those she answered correctly (first or second try). A correct answer must contain the right answer in her own words; \"yes\", \"okay\", silence, or Nova giving the answer does not count. Never more than soruSayisi.",
    "- ders.veliOzeti: 1-2 short sentences IN TURKISH for her parent about the lesson: what she learned, what to practise.",
    "- If she said almost nothing, return empty lists, 0 questions, and say so in ozet and veliOzeti."
  ].join("\n");
}

export function analizTalimati(ad, tur) {
  if (tur === "ders") return dersAnalizTalimati(ad);
  if (tur === "okuma") return okumaAnalizTalimati(ad);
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

function okumaAnalizTalimati(ad) {
  return [
    "You analyse a reading-aloud practice. " + ad + ", an 8-9 year old girl from Turkey, read pages of an English picture book aloud while Captain Nova (an AI reading buddy) listened. Her first language is Turkish; she learns English in Novakid lessons (level A1-A2).",
    "You get the text of each page she read, a simple automatic word alignment for each page (share of words read, words that seemed skipped or misread, words Nova helped with) and the transcript. The transcript comes from automatic speech recognition (ASR): lines marked CHILD are " + ad + " reading, lines marked NOVA are the AI.",
    "",
    "RULES",
    "- Judge her reading against the page text. The ASR and the automatic alignment are imperfect: a word may look skipped only because the ASR missed it. Count a word as a real problem only if the transcript and the alignment agree, or Nova had to help with it. If you are not sure, leave it out. Never invent mistakes.",
    "- Do not count missing punctuation, capitalisation, spelling or small accent differences as mistakes.",
    "- Never write personal information (home address, school name, phone number, e-mail, passwords, where she is, full names of other people) anywhere in the output.",
    "",
    "FIELDS",
    "- ozet: 1-2 short sentences IN TURKISH for her parent: which story she read and how it went.",
    "- zorlandigi: English words from the pages she struggled with (skipped, misread, needed help). At most 8, short.",
    "- hatalar: real misreadings. soyledigi = what she said instead (short), dogrusu = the word or phrase on the page, aciklama = a very short explanation IN TURKISH (at most 10 words). At most 6.",
    "- iyiKullandigi: words or sentences from the pages she read well, especially longer or harder ones. At most 8, short.",
    "- tekrarKelimeleri: A1-A2 words from the pages she struggled with, for flashcard review. en = English (letters only), tr = Turkish meaning, ex = a short, simple, child-friendly example sentence that contains the word (at most 10 words). At most 8.",
    "- sonrakiSohbet: 1-3 short notes IN ENGLISH for Captain Nova's next chat with her (for example which story she read and which words to practise). No personal information.",
    "- seviye: your estimate of her English level, A1 or A2.",
    "- okuma.akicilik: reading fluency. akici = reads most words correctly with few stops; gelisiyor = reads with some stops, skips or help; zorlaniyor = needs help often or skips many words.",
    "- okuma.takildigi: the words she got stuck on, skipped or misread, as they appear on the page. At most 10.",
    "- okuma.veliOzeti: 1-2 short sentences IN TURKISH for her parent about her reading (fluency, what went well, what to practise).",
    "- If she read almost nothing, return empty lists, akicilik zorlaniyor, and say so in ozet and veliOzeti."
  ].join("\n");
}

export function analizIstegi(d) {
  const metin = d.satirlar.map((s) => (s.kim === "cocuk" ? "CHILD: " : "NOVA: ") + s.metin).join("\n");
  const okuma = d.tur === "okuma";
  let giris = "Conversation (" + Math.round(d.sureSn / 60) + " min):\n\n" + metin;
  if (okuma) {
    const sayfalar = (d.sayfalar || []).map((p) => "Page " + p.no + ": \"" + p.metin + "\"\n  alignment: " +
      (p.oran == null ? "no data" : Math.round(p.oran * 100) + "% of words read") +
      (p.atlanan.length ? "; seemed skipped or misread: " + p.atlanan.join(", ") : "") +
      (p.yardim.length ? "; Nova helped with: " + p.yardim.join(", ") : "")).join("\n");
    giris = "Story: " + (d.hikaye || "(unknown)") + "\n\nPAGES SHE READ\n" + (sayfalar || "(no page data)") +
      "\n\nTRANSCRIPT (" + Math.round(d.sureSn / 60) + " min):\n\n" + metin;
  }
  if (d.tur === "ders") {
    const x = d.ders || {};
    giris = "LESSON: " + (x.baslik || "(unknown)") + " (" + (x.konu || "math") + ")\nTerms: " + ((x.terimler || []).join(", ") || "(none)") +
      "\nGoals:\n" + ((x.hedefler || []).map((h, i) => (i + 1) + ". " + h).join("\n") || "(none)") +
      "\n\nTRANSCRIPT (" + Math.round(d.sureSn / 60) + " min):\n\n" + metin;
  }
  const sema = okuma ? OKUMA_SEMASI : d.tur === "ders" ? DERS_SEMASI : ANALIZ_SEMASI;
  return {
    systemInstruction: { parts: [{ text: analizTalimati(d.ad, d.tur) }] },
    contents: [{ role: "user", parts: [{ text: giris }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: sema, temperature: 0.2, maxOutputTokens: 4096 }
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

/* Modelin JSON'unu denetler, kısaltır; olmazsa null. İstemci (shared/nova.js) aynı biçime güvenir.
   tur "okuma" ise okuma alanı da denetlenir (yoksa ya da bozuksa düşer; ortak alanlar yine döner). */
export function analizTemizle(o, tur, d) {
  if (!o || typeof o !== "object" || typeof o.ozet !== "string") return null;
  const gorulen = new Set();
  const temiz = {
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
  const ok = o.okuma;
  if (tur === "okuma" && ok && typeof ok === "object" && typeof ok.veliOzeti === "string") {
    temiz.okuma = {
      akicilik: AKICILIK.includes(ok.akicilik) ? ok.akicilik : "gelisiyor",
      takildigi: liste(ok.takildigi, 10, (x) => kisa(x, 40) || null),
      veliOzeti: kisa(ok.veliOzeti, 400)
    };
  }
  const od = o.ders;
  if (tur === "ders") {
    /* tekrarKelimeleri yalnız dersin terimlerinden (terim listesi verildiyse) */
    const terim = new Set(((d && d.ders && d.ders.terimler) || []).map((x) => String(x).toLowerCase()));
    if (terim.size) temiz.tekrarKelimeleri = temiz.tekrarKelimeleri.filter((w) => terim.has(w.en.toLowerCase()));
    if (od && typeof od === "object" && typeof od.veliOzeti === "string") {
      const tam = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(50, n)) : 0; };
      const soru = tam(od.soruSayisi);
      temiz.ders = {
        anladigi: liste(od.anladigi, 8, (x) => kisa(x, 60) || null),
        zorlandigi: liste(od.zorlandigi, 8, (x) => kisa(x, 60) || null),
        soruSayisi: soru, dogruCevap: Math.min(soru, tam(od.dogruCevap)),
        veliOzeti: kisa(od.veliOzeti, 400)
      };
    }
  }
  return temiz;
}
