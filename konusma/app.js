/* Konuşma Kapsülü: Gemini Live ile gerçek zamanlı sesten sese İngilizce sohbet.
   - Token: konusma-worker (POST /token, Firebase ID token ile). API anahtarı sayfaya gelmez.
   - Protokol: canli.js (çıplak WebSocket), talimat: talimat.js, ses: ses-worklet.js (AudioWorklet).
   - Süre: günlük toplam sınır (veli seçer, varsayılan 30 dk) Worker'da sayılır: bağlıyken dakikada bir POST /sayac.
     Token yanıtındaki kalanSn geri sayılır; 2 dk kala modele veda notu gider, süre bitince oturum kapanır.
     Sınır doluysa sayfa sıcak bir "yarın görüşürüz" mesajı gösterir. ~10 dk'lık bağlantı sınırı canli.js'te
     sessionResumption ile aşılır.
   - Sessizlik: Gülce 2 dk konuşmazsa Nova "Are you still there?" der, 1 dk daha sessizse oturum kapanır.
   - Analiz: en az 1 dk süren sohbetin dökümü (yalnız altyazı metni) POST /analiz ile Worker'a gider; dönen analiz
     shared/nova.js ile "gulce.nova"ya yazılır (veli raporu, Kelime Kâşifi "Nova'dan tekrar", Nova'nın hafızası).
     Döküm saklanmaz.
   - İlerleme: Gulce.store "gulce.konusma" → { sessions: [{date, time, secs, topics, end}], altyazi }. */
(function () {
  "use strict";
  var G = window.Gulce, B = window.GulceBulut, C = window.GulceCanli, T = window.GulceTalimat, N = window.GulceNova;
  var KEY = "gulce.konusma";
  var WORKER = "https://gulce-konusma.erkayaemre.workers.dev";
  var ESKI_WORKER_SN = 15 * 60;
  var DOKUM_UST = 38000; /* karakter; Worker 40 KB'tan büyüğünü almaz */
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
    hazir: ["Kaptan Nova seni bekliyor", "İngilizce sohbet: sen konuş, o dinlesin."],
    izin: ["Mikrofon açılıyor…", "Tarayıcı sorarsa Allow (İzin ver) düğmesine dokun."],
    baglaniyor: ["Kapsüle bağlanıyor…", "Birkaç saniye sürebilir."],
    dinliyorum: ["Dinliyorum, konuş!", "İngilizce cevap ver. Takılırsan ipucu iste: \"Can you help me?\""],
    konusuyor: ["Kaptan Nova konuşuyor", "Sözünü kesebilirsin: konuşunca o susar."],
    yeniden: ["Bağlantı tazeleniyor…", "Bir saniye, kaldığınız yerden devam ediyor."]
  };
  function durum(d) {
    kapsul.setAttribute("data-durum", d);
    var y = YAZI[d]; if (!y) return;
    $("durumYazi").textContent = y[0];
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
  function girisVar() { return !!(B && B.enabled && B.session() && B.idToken); }
  function girisGoster() {
    var var_ = girisVar();
    $("girisKutu").hidden = var_;
    $("baslaBtn").disabled = !var_;
    $("ipucu").hidden = !var_;
    if (!var_ && !(B && B.enabled)) $("girisAlt").textContent = "Bu cihazda Gülce Hub girişi kapalı. Konuşma Kapsülü giriş yapılmış bir hesapla çalışır.";
  }

  /* ---------------- Worker ---------------- */
  /* yol: "/token" ...; govde verilirse POST. Dönüş {r, j}. keepalive: sayfa kapanırken de gitsin. */
  function istek(yol, govde, keepalive) {
    return B.idToken().then(function (id) {
      var h = { Authorization: "Bearer " + id };
      if (govde) h["Content-Type"] = "application/json";
      return fetch(WORKER + yol, { method: govde ? "POST" : "GET", headers: h, body: govde ? JSON.stringify(govde) : undefined, cache: "no-store", keepalive: !!keepalive });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { r: r, j: j }; });
    });
  }

  /* Bugün kalan süre (saniye); null: bilinmiyor */
  var kalanSn = null;
  function kalanAyarla(sn) {
    kalanSn = sn == null ? null : Math.max(0, Math.round(sn));
    if (!S) durum("hazir");
    if (kalanSn === 0 && !S) sinirGoster();
  }
  function sinirGoster() {
    $("sinirKutu").hidden = false;
    $("baslaBtn").disabled = true; $("baslaBtn").hidden = true;
    $("konularKutu").hidden = true;
    $("ipucu").hidden = true;
    $("durumYazi").textContent = "Bugünlük bu kadar!";
    $("durumAlt").textContent = "Yarın Kaptan Nova ile yine konuşabilirsin.";
  }
  function durumYukle() {
    if (!girisVar()) return;
    istek("/durum").then(function (x) {
      var d = x.r.ok && x.j && x.j[x.j.ben];
      if (d && typeof d.kalanSn === "number") kalanAyarla(d.kalanSn);
    }).catch(function () {});
  }

  /* Worker'dan tek kullanımlık Gemini token'ı (s: etkin oturum; kalan süre token yanıtından güncellenir) */
  function tokenAl(s) {
    return istek("/token", {}).then(function (x) {
      var j = x.j;
      if (typeof j.kalanSn === "number") { s.kalanBas = j.kalanSn + gecen(s); kalanSn = j.kalanSn; }
      else if (!s.kalanBas) s.kalanBas = ESKI_WORKER_SN; /* kalanSn vermeyen eski Worker: eski 15 dk sınırı */
      if (!x.r.ok || !j.token) { var e = new Error("token " + x.r.status); e.status = x.r.status; e.hata = j.hata; throw e; }
      return j.token;
    });
  }
  function gecen(s) { return s.basladi ? (Date.now() - s.basladi) / 1000 : 0; }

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
    if (kalanSn === 0) { sinirGoster(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.AudioWorkletNode) {
      ipucu("Bu tarayıcı canlı sesi desteklemiyor. Tablette Chrome ile aç.", true); return;
    }
    S = { basladi: 0, kalanBas: kalanSn || 0, veda: false, vedaTur: false, turMetni: "", gruplar: [], bitti: false,
          dokum: [], son: 0, soruldu: 0, sayacSon: 0 };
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
        s.hafiza = N.hafiza(G.store.get(N.KEY, null));
        s.o = new C.Oturum({
          getToken: function () { return tokenAl(s); },
          setup: { talimat: T.talimat({ ad: G.KID, gruplar: s.gruplar, hafiza: s.hafiza }) },
          olay: function (ad, v) { olay(s, ad, v); }
        });
        return s.o.baslat();
      })
      .then(function () {
        if (s.bitti || !s.o) return;
        s.basladi = s.son = s.sayacSon = Date.now();
        $("kalan").hidden = false;
        $("altyaziKutu").hidden = false;
        s.o.metin(T.basNotu(G.KID, s.hafiza.notlar.length > 0));
        durum("dinliyorum");
        s.saat = setInterval(function () { tik(s); }, 250);
        kilitAl(s);
      })
      .catch(function (e) {
        if (s.bitti) return;
        if (e && e.uyari) { hata(e.message); return; }
        if (e && e.status === 429) { hata(""); kalanAyarla(0); return; }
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
      etkinlik(s);
    } else if (ad === "turBitti") {
      s.oyn.port.postMessage({ son: true });
      turKapat();
      /* Veda notundan sonra model vedalaştıysa (goodbye/bye) ses bitince kapanır */
      if (s.veda && s.vedaSes && C.vedaMi(s.turMetni)) { s.vedaTur = true; if (!s.caliyor) bitir("veda"); }
      s.turMetni = "";
    } else if (ad === "girisYazi") { yazi("ben", v); dokumEkle(s, "cocuk", v); etkinlik(s); }
    else if (ad === "cikisYazi") { yazi("nova", v); dokumEkle(s, "nova", v); s.turMetni += v; }
    else if (ad === "durum") {
      if (v === "yeniden") durum("yeniden");
      else if (v === "hazir" && s.basladi) durum(s.caliyor ? "konusuyor" : "dinliyorum");
    } else if (ad === "kapandi") {
      if (!s.bitti && s.basladi) bitir(C.kapanisNedeni(C.sureDurumu(s.kalanBas, gecen(s)).kalan));
    }
  }
  /* Gülce konuştu: sessizlik sayacı baştan */
  function etkinlik(s) { s.son = Date.now(); s.soruldu = 0; }
  /* Analiz için döküm: yalnız altyazı metni, sırayla; aynı konuşmacının parçaları birleşir */
  function dokumEkle(s, kim, parca) {
    var d = s.dokum, son_ = d[d.length - 1];
    if (son_ && son_.kim === kim) son_.metin += parca; else d.push({ kim: kim, metin: parca });
    var top = 0; for (var i = 0; i < d.length; i++) top += d[i].metin.length;
    while (top > DOKUM_UST && d.length > 1) top -= d.shift().metin.length;
  }

  function tik(s) {
    var simdi = Date.now();
    var d = C.sureDurumu(s.kalanBas, gecen(s));
    var k = $("kalan");
    k.textContent = C.sureYazi(d.kalan);
    k.classList.toggle("az", d.kalan <= C.SURE.veda);
    if (d.veda && !s.veda) { s.veda = true; s.turMetni = ""; s.o.metin(T.NOT.veda); }
    if (d.bitti) { bitir("sure"); return; }
    var sz = C.sessizlik(s.son / 1000, simdi / 1000, s.soruldu / 1000);
    if (sz === "sor") { s.soruldu = simdi; s.o.metin(T.NOT.sessiz); }
    else if (sz === "kapat") { bitir("sessiz"); return; }
    if (simdi - s.sayacSon >= C.SURE.sayac * 1000) sayacGonder(s, false);
  }
  /* Kullanılan süreyi Worker'a bildirir; yanıttaki kalan süreyle geri sayımı düzeltir */
  function sayacGonder(s, son_) {
    var simdi = Date.now(), sn = Math.round((simdi - s.sayacSon) / 1000);
    s.sayacSon = simdi;
    if (sn <= 0) return;
    istek("/sayac", { sn: sn }, son_).then(function (x) {
      if (!x.r.ok || typeof x.j.kalanSn !== "number") return;
      kalanSn = x.j.kalanSn;
      if (!son_ && !s.bitti) s.kalanBas = x.j.kalanSn + gecen(s);
      if (son_ && !S) kalanAyarla(x.j.kalanSn);
    }).catch(function () {});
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
    temizle(s);
    if (s.basladi) sayacGonder(s, true);
    var now = new Date(), meta = { date: G.today(), time: ("0" + now.getHours()).slice(-2) + ":" + ("0" + now.getMinutes()).slice(-2), secs: secs };
    if (secs >= 5) {
      data.sessions.push({ date: meta.date, time: meta.time,
        secs: secs, topics: s.gruplar.map(function (g) { return g.id; }), end: neden });
      save(); badge();
    }
    $("bitirBtn").hidden = true; $("kalan").hidden = true; $("baslaBtn").hidden = false;
    kalanSn = Math.max(0, Math.round(C.sureDurumu(s.kalanBas, secs).kalan));
    durum("hazir");
    $("partyNot").hidden = true;
    if (secs >= 60) analizGonder(s, meta);
    if (secs >= 5) {
      var sure = neden === "sure";
      $("partyTitle").textContent = neden === "koptu" ? "Bağlantı koptu" : sure ? "Bugünlük bu kadar, " + G.KID + "!" : neden === "sessiz" ? "Kaptan Nova bekledi" : "Harika, " + G.KID + "!";
      $("partySub").textContent = dk(secs) + " İngilizce konuştun." + (neden === "koptu" ? " İstersen yeniden başlayabilirsin."
        : sure ? " Bugünlük Nova ile konuşma süren doldu, yarın görüşürüz!"
        : neden === "sessiz" ? " Sesini duyamayınca sohbeti kapattı. İstediğinde yeniden başlayabilirsin." : " Kaptan Nova seninle gurur duyuyor.");
      $("tekrarBtn").hidden = sure || kalanSn === 0;
      $("party").hidden = false;
    }
    if (kalanSn === 0) sinirGoster();
  }

  /* Sohbet analizi: Worker'a döküm, dönen analiz gulce.nova'ya. Döküm burada da saklanmaz. */
  function analizGonder(s, meta) {
    var dokum = s.dokum.map(function (x) { return { kim: x.kim, metin: x.metin.replace(/\s+/g, " ").trim() }; }).filter(function (x) { return x.metin; });
    if (!dokum.some(function (x) { return x.kim === "cocuk"; })) return;
    istek("/analiz", { dokum: dokum, sureSn: meta.secs, ad: G.KID }, true).then(function (x) {
      if (!x.r.ok || !x.j.analiz) return;
      var kayit = N.oku(G.store.get(N.KEY, null));
      var kelime = G.store.get("gulce.kelime", null) || {};
      N.oturumEkle(kayit, x.j.analiz, meta, kelime.words);
      G.store.set(N.KEY, kayit);
      var n = (x.j.analiz.tekrarKelimeleri || []).length;
      if (n) { $("partyNot").textContent = "🚀 Kaptan Nova, Kelime Kâşifi'ne " + n + " tekrar kelimesi bıraktı."; $("partyNot").hidden = false; }
    }).catch(function () {});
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
  $("party").addEventListener("click", function (e) { if (e.target === $("party")) $("party").hidden = true; });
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
  durumYukle();
  konulariYukle().then(function (g) { if ($("sinirKutu").hidden) konulariGoster(g); });
  G.registerSW("../sw.js");
})();
