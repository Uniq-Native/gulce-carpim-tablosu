/* Hikâye atölyesi çizim tuvali: kalem (3 kalınlık), renkler, silgi, geri al, temizle. Dış hizmet yok.
   Tuvalin iç çözünürlüğü sabit 800x600 (4:3); CSS ile ekrana sığar, dokunuş koordinatı ölçeklenir.
   Zemin beyazdır; silgi beyaz boyar (dışa aktarımda saydamlık yok). Geri al: her çizgiden önce görüntü saklanır (en çok 25).
   window.GulceCizim.olustur(canvas) → { renk(c), kalinlik(n), silgi(bool), geriAl(), temizle(), yukle(dataURL) → Promise,
     disari() → dataURL (WebP, desteklenmezse JPEG), kucuk(w, h) → küçük JPEG dataURL, bos() , degisti() } */
(function (root) {
  "use strict";
  var W = 800, H = 600, GERI_UST = 25;

  function olustur(cv) {
    cv.width = W; cv.height = H;
    var ctx = cv.getContext("2d");
    var ayar = { renk: "#1B1B3A", kalinlik: 10, silgi: false };
    var gecmis = [], cizgi = null, degisik = false, bosMu = true;
    function zemin() { ctx.save(); ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    zemin();

    function nokta(e) {
      var r = cv.getBoundingClientRect();
      return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
    }
    function sakla() {
      try { gecmis.push(ctx.getImageData(0, 0, W, H)); if (gecmis.length > GERI_UST) gecmis.shift(); } catch (e) {}
    }
    function kalem() {
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.strokeStyle = ayar.silgi ? "#FFFFFF" : ayar.renk; ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = ayar.silgi ? ayar.kalinlik * 2.2 : ayar.kalinlik;
    }
    cv.addEventListener("pointerdown", function (e) {
      if (cizgi) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      sakla(); kalem();
      var p = nokta(e);
      cizgi = { id: e.pointerId, son: p, ort: p };
      ctx.beginPath(); ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill();
      degisik = true; if (!ayar.silgi) bosMu = false;
    });
    cv.addEventListener("pointermove", function (e) {
      if (!cizgi || e.pointerId !== cizgi.id) return;
      e.preventDefault();
      var olaylar = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      if (!olaylar.length) olaylar = [e];
      olaylar.forEach(function (o) {
        var p = nokta(o), ort = { x: (cizgi.son.x + p.x) / 2, y: (cizgi.son.y + p.y) / 2 };
        ctx.beginPath(); ctx.moveTo(cizgi.ort.x, cizgi.ort.y); ctx.quadraticCurveTo(cizgi.son.x, cizgi.son.y, ort.x, ort.y); ctx.stroke();
        cizgi.son = p; cizgi.ort = ort;
      });
    });
    function birak(e) {
      if (!cizgi || (e && e.pointerId !== cizgi.id)) return;
      ctx.beginPath(); ctx.moveTo(cizgi.ort.x, cizgi.ort.y); ctx.lineTo(cizgi.son.x, cizgi.son.y); ctx.stroke();
      cizgi = null;
    }
    cv.addEventListener("pointerup", birak);
    cv.addEventListener("pointercancel", birak);
    cv.addEventListener("lostpointercapture", birak);

    function disari() {
      var v = "";
      try { v = cv.toDataURL("image/webp", 0.85); } catch (e) {}
      if (!/^data:image\/webp/.test(v)) v = cv.toDataURL("image/jpeg", 0.88);
      return v;
    }
    function kucuk(w, h) {
      var k = document.createElement("canvas"); k.width = w || 192; k.height = h || 144;
      k.getContext("2d").drawImage(cv, 0, 0, k.width, k.height);
      return k.toDataURL("image/jpeg", 0.6);
    }
    function yukle(veri) {
      gecmis = []; zemin(); degisik = false; bosMu = true;
      if (!veri) return Promise.resolve(false);
      return new Promise(function (coz) {
        var im = new Image();
        im.onload = function () { ctx.drawImage(im, 0, 0, W, H); bosMu = false; coz(true); };
        im.onerror = function () { coz(false); };
        im.src = veri;
      });
    }
    return {
      renk: function (c) { ayar.renk = c; ayar.silgi = false; },
      kalinlik: function (n) { ayar.kalinlik = n; },
      silgi: function (b) { ayar.silgi = b !== false; },
      ayar: function () { return { renk: ayar.renk, kalinlik: ayar.kalinlik, silgi: ayar.silgi }; },
      geriAl: function () { var g = gecmis.pop(); if (g) { ctx.putImageData(g, 0, 0); degisik = true; } return !!g; },
      geriVar: function () { return gecmis.length > 0; },
      temizle: function () { sakla(); zemin(); degisik = true; bosMu = true; },
      yukle: yukle, disari: disari, kucuk: kucuk,
      bos: function () { return bosMu; },
      degisti: function () { return degisik; }
    };
  }
  root.GulceCizim = { olustur: olustur, W: W, H: H };
})(window);
