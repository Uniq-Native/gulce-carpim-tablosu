/* Captain Nova Konuşma Atölyesi: Gemini Live ile gerçek zamanlı sesten sese İngilizce sohbet.
   - Oturumun kendisi (token, mikrofon/ses, günlük süre, veda, sessizlik, sayaç, analiz) konusma/oturum.js'te
     (GulceKapsul); Okuma köşesindeki "Nova ile sesli oku" da aynı motoru kullanır. Burada yalnız talimat, konular ve görünüm var.
   - Protokol: canli.js (çıplak WebSocket), talimat: talimat.js, ses: ses-worklet.js (AudioWorklet).
   - Süre: günlük toplam sınır (veli seçer, varsayılan 30 dk) Worker'da sayılır. Sınır doluysa sayfa sıcak bir
     "yarın görüşürüz" mesajı gösterir.
   - Analiz: en az 1 dk süren sohbetin dökümü POST /analiz ile Worker'a gider; dönen analiz shared/nova.js ile
     "gulce.nova"ya yazılır (veli raporu, Kelime Kâşifi "Nova'dan tekrar", Nova'nın hafızası). Döküm saklanmaz.
   - İlerleme: Gulce.store "gulce.konusma" → { sessions: [{date, time, secs, topics, end}], altyazi }. */
(function () {
  "use strict";
  var G = window.Gulce, B = window.GulceBulut, C = window.GulceCanli, T = window.GulceTalimat, N = window.GulceNova;
  var KEY = "gulce.konusma";
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------------- kayıt ---------------- */
  var data = G.store.get(KEY, null) || {};
  if (!Array.isArray(data.sessions)) data.sessions = [];
  if (typeof data.altyazi !== "boolean") data.altyazi = true;
  function save() { G.store.set(KEY, data); }

  if (G.KID !== G.DEFAULT_KID) {
    document.title = G.KIDS + " Captain Nova Konuşma Atölyesi";
    $("title").textContent = G.KIDS + " Captain Nova Konuşma Atölyesi";
    $("homeLink").href = G.withKid("../");
    $("evBtn").href = G.withKid("../");
  }

  function dk(secs) { var m = Math.round(secs / 60); return secs > 0 && m < 1 ? "1 dk'dan az" : m + " dk"; }
  function badge() {
    var secs = data.sessions.filter(function (s) { return s.date === G.today(); }).reduce(function (a, s) { return a + (Number(s.secs) || 0); }, 0);
    var b = $("todayBadge");
    b.textContent = secs ? "Bugün " + dk(secs) + " ✓" : "Bugün konuşulmadı";
    b.classList.toggle("on", secs > 0);
  }

  /* ---------------- görünüm ---------------- */
  var kapsul = $("kapsul");
  var YAZI = {
    hazir: ["Captain Nova seni bekliyor", "İngilizce sohbet: sen konuş, o dinlesin."],
    izin: ["Mikrofon açılıyor…", "Tarayıcı sorarsa Allow (İzin ver) düğmesine dokun."],
    baglaniyor: ["Atölyeye bağlanıyor…", "Birkaç saniye sürebilir."],
    dinliyorum: ["Dinliyorum, konuş!", "İngilizce cevap ver. Takılırsan ipucu iste: \"Can you help me?\""],
    konusuyor: ["Captain Nova konuşuyor", "Sözünü kesebilirsin: konuşunca o susar."],
    yeniden: ["Bağlantı tazeleniyor…", "Bir saniye, kaldığınız yerden devam ediyor."]
  };
  function durum(d) {
    kapsul.setAttribute("data-durum", d);
    var y = YAZI[d]; if (!y) return;
    $("durumYazi").textContent = y[0];
    var kalanSn = K ? K.kalan() : null;
    $("durumAlt").textContent = d === "hazir" && kalanSn != null ? y[1] + " Bugün kalan süren: " + dk(kalanSn) + "." : y[1];
  }
  function ipucu(t, err) { var p = $("ipucu"); p.textContent = t || ""; p.hidden = !t; p.classList.toggle("err", !!err); }

  /* Altyazı: son 3 satır */
  var satirlar = [], son = null;
  function yazi(kim, parca) {
    if (!son || son.kim !== kim || son.kapandi) { son = { kim: kim, metin: "" }; satirlar.push(son); if (satirlar.length > 3) satirlar.shift(); }
    son.metin += parca;
    cizAltyazi();
  }
  function turKapat() { if (son) son.kapandi = true; }
  function cizAltyazi() {
    var box = $("satirlar"); box.textContent = "";
    satirlar.forEach(function (s) {
      var p = el("p", s.kim);
      p.appendChild(el("b", null, s.kim === "ben" ? "Sen" : "Nova"));
      p.appendChild(document.createTextNode(s.metin.replace(/\s+/g, " ").trim()));
      box.appendChild(p);
    });
  }
  function altyaziAyar() {
    $("altyaziBtn").setAttribute("aria-pressed", String(data.altyazi));
    $("altyaziKutu").classList.toggle("kapali", !data.altyazi);
  }
  $("altyaziBtn").addEventListener("click", function () { data.altyazi = !data.altyazi; save(); altyaziAyar(); });
  altyaziAyar();


  /* ---------------- giriş ---------------- */
  function girisGoster() {
    var var_ = K.girisVar();
    $("girisKutu").hidden = var_;
    $("baslaBtn").disabled = !var_;
    $("ipucu").hidden = !var_;
    if (!var_ && !(B && B.enabled)) $("girisAlt").textContent = "Bu cihazda Gülce Hub girişi kapalı. Captain Nova Konuşma Atölyesi giriş yapılmış bir hesapla çalışır.";
  }
  function sinirGoster() {
    $("sinirKutu").hidden = false;
    $("baslaBtn").disabled = true; $("baslaBtn").hidden = true;
    $("konularKutu").hidden = true;
    $("ipucu").hidden = true;
    $("durumYazi").textContent = "Bugünlük bu kadar!";
    $("durumAlt").textContent = "Yarın Captain Nova ile yine konuşabilirsin.";
  }

  /* ---------------- konular ---------------- */
  /* Konular sayfa açılınca bir kez seçilir (ekrandaki çiplerle modele gidenler aynı olsun) */
  var konuSoz = null;
  function konulariYukle() {
    if (!konuSoz) konuSoz = fetch("../kelime/content/kelimeler.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(function () { return { groups: [] }; })
      .then(function (bank) { return T.gruplariSec(bank); });
    return konuSoz;
  }
  function konulariGoster(gruplar) {
    var box = $("konular"); box.textContent = "";
    gruplar.forEach(function (g) { box.appendChild(el("span", "cip" + (g.cambridge ? " cam" : ""), g.title)); });
    $("konularKutu").hidden = !gruplar.length;
  }

  /* ---------------- oturum (konusma/oturum.js) ---------------- */
  var sahne = document.querySelector(".sahne");
  var K = window.GulceKapsul.olustur({
    worklet: "ses-worklet.js",
    notlar: { veda: T.NOT.veda, sessiz: T.NOT.sessiz },
    /* Mikrofon açılınca: konular ve Nova'nın hafızasıyla talimat */
    kur: function (s) {
      return konulariYukle().then(function (gruplar) {
        s.gruplar = gruplar; konulariGoster(gruplar);
        s.hafiza = N.hafiza(G.store.get(N.KEY, null));
        return { talimat: T.talimat({ ad: G.KID, gruplar: s.gruplar, hafiza: s.hafiza }), acilis: T.basNotu(G.KID, s.hafiza.notlar.length > 0) };
      });
    },
    ui: {
      basliyor: function (s) {
        s.gruplar = [];
        $("baslaBtn").hidden = true; $("bitirBtn").hidden = false;
        satirlar = []; son = null; cizAltyazi();
        ipucu("");
      },
      durum: durum,
      yazi: yazi,
      turKapat: turKapat,
      duzey: function (x) { sahne.style.setProperty("--duzey", x.toFixed(2)); },
      kalan: function (sn, az) { var k = $("kalan"); k.textContent = C.sureYazi(sn); k.classList.toggle("az", az); },
      basladi: function () { $("kalan").hidden = false; $("altyaziKutu").hidden = false; },
      kalanDegisti: function (sn, aktif) {
        if (!aktif) durum("hazir");
        if (sn === 0 && !aktif) sinirGoster();
      },
      bitti: bitti,
      hata: function (m) {
        $("bitirBtn").hidden = true; $("kalan").hidden = true; $("baslaBtn").hidden = false;
        durum("hazir");
        ipucu(m, true);
      }
    }
  });

  function bitti(neden, s, meta) {
    var secs = meta.secs, kalanSn = K.kalan();
    if (secs >= 5) {
      data.sessions.push({ date: meta.date, time: meta.time,
        secs: secs, topics: (s.gruplar || []).map(function (g) { return g.id; }), end: neden });
      save(); badge();
    }
    $("bitirBtn").hidden = true; $("kalan").hidden = true; $("baslaBtn").hidden = false;
    durum("hazir");
    $("partyNot").hidden = true;
    if (secs >= 60) analizGonder(s, meta);
    if (secs >= 5) {
      var sure = neden === "sure";
      $("partyTitle").textContent = neden === "koptu" ? "Bağlantı koptu" : sure ? "Bugünlük bu kadar, " + G.KID + "!" : neden === "sessiz" ? "Captain Nova bekledi" : "Harika, " + G.KID + "!";
      $("partySub").textContent = dk(secs) + " İngilizce konuştun." + (neden === "koptu" ? " İstersen yeniden başlayabilirsin."
        : sure ? " Bugünlük Nova ile konuşma süren doldu, yarın görüşürüz!"
        : neden === "sessiz" ? " Sesini duyamayınca sohbeti kapattı. İstediğinde yeniden başlayabilirsin." : " Captain Nova seninle gurur duyuyor.");
      $("tekrarBtn").hidden = sure || kalanSn === 0;
      $("party").hidden = false;
    }
    if (kalanSn === 0) sinirGoster();
  }

  /* Sohbet analizi (oturum.js): dönen analiz gulce.nova'ya yazılır; burada yalnız kutlamadaki not */
  function analizGonder(s, meta) {
    K.analizGonder(s, meta).then(function (a) {
      var n = a ? (a.tekrarKelimeleri || []).length : 0;
      if (n) { $("partyNot").textContent = "🚀 Captain Nova, Kelime Kâşifi'ne " + n + " tekrar kelimesi bıraktı."; $("partyNot").hidden = false; }
    });
  }

  $("baslaBtn").addEventListener("click", function () { K.baslat(); });
  $("bitirBtn").addEventListener("click", function () { K.bitir("dugme"); });
  $("tekrarBtn").addEventListener("click", function () { $("party").hidden = true; K.baslat(); });
  $("party").addEventListener("click", function (e) { if (e.target === $("party")) $("party").hidden = true; });

  /* İlk açılışta: izin durumu biliniyorsa ipucu ona göre */
  K.izinDurumu(function (st) {
    if (st === "granted") ipucu("");
    else if (st === "denied") ipucu("Mikrofon izni kapalı. Adres çubuğundaki simgeye dokun → Site settings → Microphone → Allow.", true);
  });

  girisGoster();
  badge();
  K.durumYukle();
  konulariYukle().then(function (g) { if ($("sinirKutu").hidden) konulariGoster(g); });
  G.registerSW("../sw.js");
})();
