/* Uzay Yolculuğu sayfası: harita (SVG, kendi çizimimiz), durak kartları, rozet rafı.
   Hesap yolculuk/logic.js'te; modül listesi modules.json'dan (progressKey olan her modül yakıt verir).
   Kayıt "gulce.yolculuk" (Gulce.store); yalnız değişince yazılır. Kart bilgileri yolculuk/content/duraklar.json. */
(function () {
  "use strict";
  var G = window.Gulce, Y = window.GulceYolculuk;
  var $ = function (id) { return document.getElementById(id); };
  var SVGNS = "http://www.w3.org/2000/svg";
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sv(tag, attrs) { var e = document.createElementNS(SVGNS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }

  $("homeLink").href = G.withKid("../");
  $("title").textContent = "Uzay Yolculuğu";
  document.title = G.KIDS + " Uzay Yolculuğu";

  var durum = null, icerik = {}, anahtarlar = [];
  var KOK = "../";

  /* ---------------- ses (cihazın İngilizce sesi) ---------------- */
  var voice = null;
  function pickVoice() {
    if (!window.speechSynthesis) return;
    var vs = speechSynthesis.getVoices() || [];
    var gb = vs.filter(function (v) { return /^en[-_]GB/i.test(v.lang); });
    var en = vs.filter(function (v) { return /^en/i.test(v.lang); });
    var pref = function (l) { return l.filter(function (v) { return /google|natural|enhanced|premium/i.test(v.name); })[0] || l[0]; };
    voice = pref(gb) || pref(en) || null;
  }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function say(text, queue) {
    if (!window.speechSynthesis || !text) return;
    try {
      if (!queue) speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = "en-GB"; if (voice) u.voice = voice; u.rate = 0.85;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function sus() { try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {} }

  /* ---------------- bildirim ---------------- */
  var toastT = 0;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2600);
  }

  /* ---------------- hesap ---------------- */
  function hesapla() {
    var kayitlar = {};
    anahtarlar.forEach(function (k) { kayitlar[k] = G.store.get(k, null); });
    var r = Y.hesapla(G.store.get(Y.ANAHTAR, null), anahtarlar, kayitlar, G.today());
    if (r.degisti) G.store.set(Y.ANAHTAR, r.kayit);
    return r;
  }

  /* ---------------- harita ---------------- */
  /* Dünya + 22 durak yılan gibi kıvrılan bir rotada; sütun sayısı kutunun en-boy oranına göre */
  function noktalar(w, h, n) {
    var oran = w / h, cols = oran > 1.45 ? 6 : oran > 1.05 ? 5 : oran > 0.75 ? 4 : 3;
    var rows = Math.ceil(n / cols), out = [];
    var px = w * 0.08, py = h * 0.1, cw = (w - 2 * px) / (cols - 1), ch = rows > 1 ? (h - 2 * py) / (rows - 1) : 0;
    for (var i = 0; i < n; i++) {
      var r = Math.floor(i / cols), c = i % cols;
      if (r % 2) c = cols - 1 - c;
      /* aynı satırda hafif dalga: düz çizgi gibi durmasın */
      var dy = (c % 2 ? 1 : -1) * Math.min(ch || h, cw) * 0.08;
      out.push({ x: px + c * cw, y: py + r * ch + dy });
    }
    var rad = Math.min(cw, ch || cw) * 0.31;
    return { p: out, r: Math.max(14, Math.min(rad, 64)) };
  }

  function roket(s) {
    /* sağa bakan küçük roket: gövde, burun, kanatlar, pencere, alev (kendi çizimimiz) */
    var g = sv("g", { "class": "gemi" });
    g.appendChild(sv("path", { d: "M" + (-s * 1.15) + " 0 L" + (-s * 0.62) + " " + (-s * 0.22) + " L" + (-s * 0.62) + " " + (s * 0.22) + "Z", "class": "alev" }));
    g.appendChild(sv("path", { d: "M" + (-s * 0.45) + " " + (-s * 0.28) + " L" + (-s * 0.7) + " " + (-s * 0.62) + " L" + (-s * 0.1) + " " + (-s * 0.28) + "Z", "class": "kanat" }));
    g.appendChild(sv("path", { d: "M" + (-s * 0.45) + " " + (s * 0.28) + " L" + (-s * 0.7) + " " + (s * 0.62) + " L" + (-s * 0.1) + " " + (s * 0.28) + "Z", "class": "kanat" }));
    g.appendChild(sv("path", { d: "M" + (-s * 0.62) + " " + (-s * 0.3) + " L" + (s * 0.35) + " " + (-s * 0.3) + " Q" + (s * 0.95) + " 0 " + (s * 0.35) + " " + (s * 0.3) + " L" + (-s * 0.62) + " " + (s * 0.3) + "Z", "class": "govde" }));
    g.appendChild(sv("circle", { cx: s * 0.12, cy: 0, r: s * 0.15, "class": "pencere" }));
    return g;
  }

  function cizHarita() {
    var kutu = $("harita"), w = kutu.clientWidth, h = kutu.clientHeight;
    if (!w || !h || !durum) return;
    kutu.textContent = "";
    var D = Y.DURAKLAR, n = D.length + 1, k = durum.konum, np = noktalar(w, h, n), P = np.p, R = np.r;
    var svg = sv("svg", { viewBox: "0 0 " + w + " " + h, width: w, height: h, role: "img", "aria-label": "Yolculuk haritası" });
    var defs = sv("defs", {});
    svg.appendChild(defs);

    /* rota: gidilen yol parlak, kalan yol kesik çizgi */
    var tum = P.map(function (p, i) { return (i ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1); }).join(" ");
    svg.appendChild(sv("path", { d: tum, "class": "rota" }));
    var gemiI = Math.min(k.ulasilan, n - 1), oran = k.bitti ? 0 : 0.2 + 0.6 * (k.dolu / k.bacak);
    var a = P[gemiI], b = P[Math.min(gemiI + 1, n - 1)];
    var gx = a.x + (b.x - a.x) * oran, gy = a.y + (b.y - a.y) * oran;
    /* dikey inişte gemi yolun yanında uçar, durak adlarının üstüne binmesin */
    if (Math.abs(b.y - a.y) > Math.abs(b.x - a.x)) gx += (gx > w / 2 ? -1 : 1) * R * 1.15;
    var ux = a.x + (b.x - a.x) * oran, uy = a.y + (b.y - a.y) * oran;
    var gidilen = P.slice(0, gemiI + 1).map(function (p, i) { return (i ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1); }).join(" ") + " L" + ux.toFixed(1) + " " + uy.toFixed(1);
    svg.appendChild(sv("path", { d: gidilen, "class": "rota-gidilen" }));

    var fs = Math.max(11, Math.min(16, R * 0.42));
    P.forEach(function (p, i) {
      var g = sv("g", { "class": "dugum", transform: "translate(" + p.x.toFixed(1) + " " + p.y.toFixed(1) + ")" });
      if (i === 0) {
        /* başlangıç: Dünya (kendi çizimimiz, görsel değil) */
        g.setAttribute("class", "dugum dunya");
        g.appendChild(sv("circle", { r: R * 0.8, "class": "dunya-deniz" }));
        g.appendChild(sv("path", { d: "M" + (-R * 0.5) + " " + (-R * 0.2) + " q" + (R * 0.3) + " " + (-R * 0.45) + " " + (R * 0.6) + " " + (-R * 0.15) + " q" + (R * 0.1) + " " + (R * 0.35) + " " + (-R * 0.25) + " " + (R * 0.45) + "z M" + (R * 0.15) + " " + (R * 0.25) + " q" + (R * 0.35) + " " + (-R * 0.1) + " " + (R * 0.4) + " " + (R * 0.25) + " q" + (-R * 0.2) + " " + (R * 0.2) + " " + (-R * 0.4) + " " + (-R * 0.25) + "z", "class": "dunya-kara" }));
        var t0 = sv("text", { y: R * 0.8 + fs + 2, "class": "ad", "font-size": fs }); t0.textContent = "Dünya"; g.appendChild(t0);
        svg.appendChild(g); return;
      }
      var di = i - 1, d = D[di], acik = di < k.ulasilan, hedef = di === k.ulasilan && !k.bitti;
      if (acik) {
        var cid = "kl" + i;
        var cp = sv("clipPath", { id: cid }); cp.appendChild(sv("circle", { r: R })); defs.appendChild(cp);
        g.appendChild(sv("circle", { r: R + 3, "class": "halka" }));
        var im = sv("image", { href: KOK + "img/yolculuk/" + d.id + ".webp", x: -R, y: -R, width: 2 * R, height: 2 * R, "clip-path": "url(#" + cid + ")", preserveAspectRatio: "xMidYMid slice" });
        g.appendChild(im);
        if (durum.gorulmemis.indexOf(d.id) >= 0) g.appendChild(sv("circle", { r: R + 8, "class": "yeni-halka" }));
        g.setAttribute("class", "dugum acik");
      } else {
        g.appendChild(sv("circle", { r: R * (hedef ? 0.9 : 0.62), "class": hedef ? "hedef-daire" : "kilitli" }));
        var q = sv("text", { y: fs * 0.36, "class": "soru", "font-size": fs * (hedef ? 1.2 : 1) }); q.textContent = "?"; g.appendChild(q);
        if (hedef) g.appendChild(sv("circle", { r: R * 0.9 + 6, "class": "nabiz" }));
        g.setAttribute("class", "dugum" + (hedef ? " hedef" : " kapali"));
      }
      if (acik || hedef) {
        var t = sv("text", { y: (acik ? R + 3 : R * 0.9) + fs + 2, "class": "ad", "font-size": fs }); t.textContent = d.ad; g.appendChild(t);
      }
      g.setAttribute("role", "button");
      g.setAttribute("tabindex", "0");
      g.setAttribute("aria-label", d.ad + (acik ? "" : " (kilitli)"));
      var tikla = function () {
        if (acik) kartAc(di);
        else if (hedef) toast(d.yonelme + " " + k.kalan + " yakıt kaldı");
        else toast("Bu durak kilitli. Önce " + D[k.ulasilan].ad + " durağına ulaş.");
      };
      g.addEventListener("click", tikla);
      g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tikla(); } });
      svg.appendChild(g);
    });

    var gemi = roket(Math.max(16, R * 0.75));
    var aci = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    if (k.bitti) aci = 0;
    gemi.setAttribute("transform", "translate(" + gx.toFixed(1) + " " + (gy - (k.bitti ? R + 10 : 0)).toFixed(1) + ") rotate(" + aci.toFixed(0) + ")");
    svg.appendChild(gemi);
    kutu.appendChild(svg);
  }

  /* ---------------- yan panel ---------------- */
  function cizYan() {
    var k = durum.konum;
    $("bugun").textContent = "Bugün " + durum.bugunYakit + " yakıt";
    $("bugun").classList.toggle("on", durum.bugunYakit > 0);
    var h = $("hucreler"); h.textContent = "";
    if (k.bitti) {
      $("hedefAd").textContent = "Bütün rota tamam!";
      $("hedefAlt").textContent = "22 durağın hepsine ulaştın. Harika bir kâşifsin!";
    } else {
      $("hedefAd").textContent = k.sonraki.ad;
      for (var i = 0; i < k.bacak; i++) h.appendChild(el("span", "hucre" + (i < k.dolu ? " dolu" : "")));
      $("hedefAlt").textContent = k.sonraki.yonelme + " " + k.kalan + " yakıt kaldı";
    }

    var rz = $("rozetler"); rz.textContent = "";
    var kazanilan = durum.kayit.rozetler;
    Y.ROZETLER.forEach(function (r) {
      var var_ = !!kazanilan[r.id];
      var b = el("div", "rozet" + (var_ ? " var" : ""));
      b.appendChild(el("span", "rozet-ikon", r.ikon));
      b.appendChild(el("span", "rozet-ad", r.ad));
      b.title = r.ad + (var_ ? "" : " (henüz yok)");
      rz.appendChild(b);
    });

    var md = $("madalyalar"); md.textContent = "";
    Y.DURAKLAR.forEach(function (d, i) {
      var acik = i < k.ulasilan;
      var m = el("button", "madalya" + (acik ? " acik" : ""));
      m.type = "button";
      m.setAttribute("aria-label", d.ad + (acik ? "" : " (kilitli)"));
      if (acik) { var im = new Image(); im.alt = ""; im.src = KOK + "img/yolculuk/" + d.id + ".webp"; m.appendChild(im); }
      else m.textContent = "?";
      m.onclick = function () { if (acik) kartAc(i); else toast(d.ad + " henüz kilitli."); };
      md.appendChild(m);
    });
    var rs = Y.ROZETLER.filter(function (r) { return kazanilan[r.id]; }).length;
    $("rafSayi").textContent = k.ulasilan + "/" + Y.DURAKLAR.length + " durak · " + rs + "/" + Y.ROZETLER.length + " rozet";
  }

  /* ---------------- durak kartı ---------------- */
  var acikKart = -1, kuyruk = [];
  function kartAc(i, yeni) {
    var d = Y.DURAKLAR[i], c = icerik[d.id] || {};
    acikKart = i;
    $("kartResim").src = KOK + "img/yolculuk/" + d.id + ".webp";
    $("kartAd").textContent = d.ad;
    $("kartEn").textContent = c.en || "";
    $("kartYeni").hidden = !yeni;
    var ul = $("kartBilgi"); ul.textContent = "";
    (c.bilgiler || []).forEach(function (b) {
      var li = el("li");
      li.appendChild(el("p", "tr", b.tr));
      var en = el("button", "en"); en.type = "button";
      en.appendChild(el("span", "hoparlor", "🔊"));
      en.appendChild(el("span", null, b.en));
      en.onclick = function () { say(b.en); };
      li.appendChild(en);
      ul.appendChild(li);
    });
    if (!c.bilgiler) ul.appendChild(el("li", "tr", "Bilgiler yüklenemedi. İnternete bağlanıp yeniden dene."));
    var ku = c.kunye;
    $("kartKunye").textContent = ku ? "Görsel: " + ku.kredi + " (" + ku.nasa_id + ")" : "";
    $("kartDinle").hidden = !window.speechSynthesis || !c.bilgiler;
    $("perde").hidden = false;
    $("kartKapat").focus();
    /* kart açıldı: durak görüldü */
    if (durum.gorulmemis.indexOf(d.id) >= 0) {
      G.store.set(Y.ANAHTAR, Y.gordu(G.store.get(Y.ANAHTAR, durum.kayit), d.id));
      durum.gorulmemis = durum.gorulmemis.filter(function (x) { return x !== d.id; });
      durum.kayit = G.store.get(Y.ANAHTAR, durum.kayit);
    }
  }
  function kartKapat() {
    sus();
    $("perde").hidden = true;
    acikKart = -1;
    cizHarita();
    if (kuyruk.length) { var i = kuyruk.shift(); setTimeout(function () { kartAc(i, true); }, 250); }
  }
  $("kartKapat").onclick = kartKapat;
  $("perde").addEventListener("click", function (e) { if (e.target === $("perde")) kartKapat(); });
  addEventListener("keydown", function (e) { if (e.key === "Escape" && acikKart >= 0) kartKapat(); });
  $("kartDinle").onclick = function () {
    var c = icerik[Y.DURAKLAR[acikKart].id] || {};
    sus();
    (c.bilgiler || []).forEach(function (b) { say(b.en, true); });
  };

  /* ---------------- açılış ---------------- */
  function goster() {
    durum = hesapla();
    cizYan();
    cizHarita();
    if (durum.yeniRozetler.length) {
      var ad = durum.yeniRozetler.map(function (id) {
        if (id.indexOf("durak-") === 0) return null;
        var r = Y.ROZETLER.filter(function (x) { return x.id === id; })[0]; return r ? r.ad : null;
      }).filter(Boolean);
      if (ad.length) toast("Yeni rozet: " + ad.join(", "));
    }
    /* yeni duraklar: kartları sırayla açılır (kutlama) */
    kuyruk = durum.gorulmemis.map(function (id) { return Y.durakIndex(id); }).filter(function (i) { return i >= 0; });
    if (kuyruk.length) setTimeout(function () { kartAc(kuyruk.shift(), true); }, 500);
  }

  function getJSON(u) { return fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  Promise.all([
    getJSON(KOK + "modules.json").catch(function () { return null; }),
    getJSON("content/duraklar.json").catch(function () { return null; })
  ]).then(function (r) {
    if (r[0]) (r[0].subjects || []).forEach(function (s) {
      (s.modules || []).forEach(function (m) { if (!m.soon && m.progressKey) anahtarlar.push(m.progressKey); });
    });
    if (r[1]) (r[1].duraklar || []).forEach(function (d) { icerik[d.id] = d; });
    goster();
  });

  var rt = 0;
  addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(cizHarita, 120); });
  addEventListener("pageshow", function (e) { if (e.persisted) location.reload(); });
  G.registerSW("../sw.js");
})();
