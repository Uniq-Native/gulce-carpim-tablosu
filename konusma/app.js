/* Konuşma Kapsülü: Gemini Live ile gerçek zamanlı sesten sese İngilizce sohbet.
   - Token: konusma-worker (POST /token, Firebase ID token ile). API anahtarı sayfaya gelmez.
   - Protokol: canli.js (çıplak WebSocket), talimat: talimat.js, ses: ses-worklet.js (AudioWorklet).
   - Süre: en çok 15 dk; 13. dakikada modelden son soru ve vedalaşma istenir. ~10 dk'lık bağlantı sınırı
     canli.js'te sessionResumption ile aşılır.
   - İlerleme: Gulce.store "gulce.konusma" → { sessions: [{date, time, secs, topics, end}], altyazi }. */
(function () {
  "use strict";
  var G = window.Gulce, B = window.GulceBulut, C = window.GulceCanli, T = window.GulceTalimat;
  var KEY = "gulce.konusma";
  var WORKER = "https://gulce-konusma.erkayaemre.workers.dev/token";
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------------- kayıt ---------------- */
  var data = G.store.get(KEY, null) || {};
  if (!Array.isArray(data.sessions)) data.sessions = [];
  if (typeof data.altyazi !== "boolean") data.altyazi = true;
  function save() { G.store.set(KEY, data); }

  if (G.KID !== G.DEFAULT_KID) {
    document.title = G.KIDS + " Konuşma Kapsülü";
    $("title").textContent = G.KIDS + " Konuşma Kapsülü";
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
    hazir: ["Kaptan Nova seni bekliyor", "İngilizce sohbet: sen konuş, o dinlesin. En çok 15 dakika."],
    izin: ["Mikrofon açılıyor…", "Tarayıcı sorarsa Allow (İzin ver) düğmesine dokun."],
    baglaniyor: ["Kapsüle bağlanıyor…", "Birkaç saniye sürebilir."],
    dinliyorum: ["Dinliyorum, konuş!", "İngilizce cevap ver. Takılırsan ipucu iste: \"Can you help me?\""],
    konusuyor: ["Kaptan Nova konuşuyor", "Sözünü kesebilirsin: konuşunca o susar."],
    yeniden: ["Bağlantı tazeleniyor…", "Bir saniye, kaldığınız yerden devam ediyor."]
  };
  function durum(d) {
    kapsul.setAttribute("data-durum", d);
    var y = YAZI[d]; if (!y) return;
    $("durumYazi").textContent = y[0]; $("durumAlt").textContent = y[1];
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
  function girisVar() { return !!(B && B.enabled && B.session() && B.idToken); }
  function girisGoster() {
    var var_ = girisVar();
    $("girisKutu").hidden = var_;
    $("baslaBtn").disabled = !var_;
    $("ipucu").hidden = !var_;
    if (!var_ && !(B && B.enabled)) $("girisAlt").textContent = "Bu cihazda Gülce Hub girişi kapalı. Konuşma Kapsülü giriş yapılmış bir hesapla çalışır.";
  }

  /* Worker'dan tek kullanımlık Gemini token'ı */
  function getToken() {
    return B.idToken().then(function (id) {
      return fetch(WORKER, { method: "POST", headers: { Authorization: "Bearer " + id }, cache: "no-store" });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j.token) { var e = new Error("token " + r.status); e.status = r.status; throw e; }
        return j.token;
      });
    });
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

  /* ---------------- oturum ---------------- */
  var S = null; /* etkin oturumun her şeyi */

  function baslat() {
    if (S || !girisVar()) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.AudioWorkletNode) {
      ipucu("Bu tarayıcı canlı sesi desteklemiyor. Tablette Chrome ile aç.", true); return;
    }
    S = { basladi: 0, veda: false, vedaTur: false, gruplar: [], bitti: false };
    var s = S;
    $("baslaBtn").hidden = true; $("bitirBtn").hidden = false;
    satirlar = []; son = null; cizAltyazi();
    ipucu("");
    durum("izin");
    var ctx;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" }); }
    catch (e) { hata("Ses açılamadı. Sayfayı yenileyip tekrar dene."); return; }
    s.ctx = ctx;
    /* Mikrofon: yankı giderme, gürültü azaltma, otomatik kazanç açık */
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
      .then(function (stream) {
        if (s.bitti) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        s.stream = stream;
        durum("baglaniyor");
        return Promise.all([ctx.audioWorklet.addModule("ses-worklet.js"), konulariYukle(), ctx.resume()]);
      }, function (e) {
        var n = e && e.name;
        if (n === "NotAllowedError" || n === "SecurityError") throw uyar("Mikrofon izni verilmedi. Adres çubuğundaki simgeye dokun → Site settings → Microphone → Allow, sonra tekrar dene.");
        if (n === "NotFoundError" || n === "OverconstrainedError") throw uyar("Mikrofon bulunamadı.");
        throw uyar("Mikrofon açılamadı. Başka bir uygulama kullanıyor olabilir.");
      })
      .then(function (r) {
        if (!r || s.bitti) return;
        s.gruplar = r[1]; konulariGoster(s.gruplar);
        sesKur(s);
        s.o = new C.Oturum({
          getToken: getToken,
          setup: { talimat: T.talimat({ ad: G.KID, gruplar: s.gruplar }) },
          olay: function (ad, v) { olay(s, ad, v); }
        });
        return s.o.baslat();
      })
      .then(function () {
        if (s.bitti || !s.o) return;
        s.basladi = Date.now();
        $("kalan").hidden = false;
        $("altyaziKutu").hidden = false;
        s.o.metin(T.basNotu(G.KID));
        durum("dinliyorum");
        s.saat = setInterval(function () { tik(s); }, 250);
        kilitAl(s);
      })
      .catch(function (e) {
        if (s.bitti) return;
        if (e && e.uyari) { hata(e.message); return; }
        if (e && e.status === 401) hata("Giriş süresi dolmuş olabilir. Ana sayfayı açıp tekrar dene.");
        else if (e && e.status) hata("Kapsül şu an açılamadı (" + e.status + "). Biraz sonra tekrar dene.");
        else if (e && /baglanti/.test(e.message || "")) hata("Kaptan Nova'ya bağlanılamadı. Biraz sonra tekrar dene.");
        else hata("İnternete bağlanıp tekrar dene.");
      });
  }
  function uyar(m) { var e = new Error(m); e.uyari = true; return e; }

  function sesKur(s) {
    var ctx = s.ctx;
    var src = ctx.createMediaStreamSource(s.stream);
    var mic = new AudioWorkletNode(ctx, "mikrofon", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    var sessiz = ctx.createGain(); sessiz.gain.value = 0;
    src.connect(mic); mic.connect(sessiz); sessiz.connect(ctx.destination);
    var sahne = document.querySelector(".sahne");
    mic.port.onmessage = function (e) {
      if (s.bitti) return;
      if (s.o && s.o.hazir) s.o.ses(C.b64Bayt(new Uint8Array(e.data.pcm)));
      sahne.style.setProperty("--duzey", Math.min(1, e.data.duzey * 6).toFixed(2));
    };
    var oyn = new AudioWorkletNode(ctx, "oynatici", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
    oyn.connect(ctx.destination);
    oyn.port.onmessage = function (e) {
      if (s.bitti) return;
      s.caliyor = e.data.caliyor;
      if (kapsul.getAttribute("data-durum") !== "yeniden") durum(s.caliyor ? "konusuyor" : "dinliyorum");
      /* Veda notundan sonraki model turu bitip ses de susunca oturum kapanır */
      if (!s.caliyor && s.vedaTur) bitir("veda");
    };
    s.src = src; s.mic = mic; s.oyn = oyn;
  }

  function olay(s, ad, v) {
    if (s.bitti) return;
    if (ad === "ses") {
      var f = C.pcmFloat(C.baytB64(v));
      s.oyn.port.postMessage({ ses: f }, [f.buffer]);
      if (s.veda) s.vedaSes = true;
    } else if (ad === "kesildi") {
      s.oyn.port.postMessage({ temizle: true });
      turKapat();
    } else if (ad === "turBitti") {
      s.oyn.port.postMessage({ son: true });
      turKapat();
      if (s.veda && s.vedaSes) { s.vedaTur = true; if (!s.caliyor) bitir("veda"); }
    } else if (ad === "girisYazi") yazi("ben", v);
    else if (ad === "cikisYazi") yazi("nova", v);
    else if (ad === "durum") {
      if (v === "yeniden") durum("yeniden");
      else if (v === "hazir" && s.basladi) durum(s.caliyor ? "konusuyor" : "dinliyorum");
    } else if (ad === "kapandi") {
      if (!s.bitti && s.basladi) bitir("koptu");
    }
  }

  function tik(s) {
    var d = C.sureDurumu((Date.now() - s.basladi) / 1000);
    var k = $("kalan");
    k.textContent = C.sureYazi(d.kalan);
    k.classList.toggle("az", d.veda);
    if (d.veda && !s.veda) { s.veda = true; s.o.metin(T.NOT.veda); }
    if (d.bitti) bitir("sure");
  }

  function kilitAl(s) {
    try { if (navigator.wakeLock) navigator.wakeLock.request("screen").then(function (l) { s.kilit = l; }, function () {}); } catch (e) {}
  }

  function temizle(s) {
    clearInterval(s.saat);
    try { if (s.o) s.o.kapat("bitir"); } catch (e) {}
    try { if (s.stream) s.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { if (s.ctx) s.ctx.close(); } catch (e) {}
    try { if (s.kilit) s.kilit.release(); } catch (e) {}
  }

  function bitir(neden) {
    var s = S; if (!s || s.bitti) return;
    s.bitti = true; S = null;
    var secs = s.basladi ? Math.round((Date.now() - s.basladi) / 1000) : 0;
    secs = Math.min(secs, C.SURE.toplam);
    temizle(s);
    if (secs >= 5) {
      var now = new Date();
      data.sessions.push({ date: G.today(), time: ("0" + now.getHours()).slice(-2) + ":" + ("0" + now.getMinutes()).slice(-2),
        secs: secs, topics: s.gruplar.map(function (g) { return g.id; }), end: neden });
      save(); badge();
    }
    $("bitirBtn").hidden = true; $("kalan").hidden = true; $("baslaBtn").hidden = false;
    durum("hazir");
    if (secs >= 5) {
      $("partyTitle").textContent = neden === "koptu" ? "Bağlantı koptu" : "Harika, " + G.KID + "!";
      $("partySub").textContent = dk(secs) + " İngilizce konuştun." + (neden === "koptu" ? " İstersen yeniden başlayabilirsin." : " Kaptan Nova seninle gurur duyuyor.");
      $("party").hidden = false;
    }
  }
  function hata(m) {
    var s = S; if (s) { s.bitti = true; S = null; temizle(s); }
    $("bitirBtn").hidden = true; $("kalan").hidden = true; $("baslaBtn").hidden = false;
    durum("hazir");
    ipucu(m, true);
  }

  $("baslaBtn").addEventListener("click", baslat);
  $("bitirBtn").addEventListener("click", function () { bitir("dugme"); });
  $("tekrarBtn").addEventListener("click", function () { $("party").hidden = true; baslat(); });
  /* Sekme arkaya giderse oturum kapanır (mikrofon arka planda açık kalmasın) */
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") bitir("arka"); });
  addEventListener("pagehide", function () { bitir("arka"); });

  /* İlk açılışta: izin durumu biliniyorsa ipucu ona göre */
  try {
    if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "microphone" }).then(function (p) {
      if (p.state === "granted") ipucu("");
      else if (p.state === "denied") ipucu("Mikrofon izni kapalı. Adres çubuğundaki simgeye dokun → Site settings → Microphone → Allow.", true);
    }, function () {});
  } catch (e) {}

  girisGoster();
  badge();
  konulariYukle().then(konulariGoster);
  G.registerSW("../sw.js");
})();
