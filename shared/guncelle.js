/* Servis çalışanı kaydı ve kendiliğinden güncelleme (tüm sayfalar; çarpım dahil).
   Sorun: sw.js "önce önbellek" verdiği için yeni sürüm ancak bir sonraki açılışta gelir; Android ana ekrana
   kurulan uygulamayı arka planda açık tuttuğundan sayfa günlerce yenilenmeyebilir.
   Çözüm:
   - Sayfa her öne geldiğinde (ve açılışta) sw.js güncellemesi denetlenir (reg.update()).
   - Yeni sürüm devreye girince (controllerchange) sayfa yenilenir. Ama oyunun ya da sohbetin ortasında değil:
     sayfa yeni açıldıysa (8 sn) ya da arka plandaysa hemen, değilse bir sonraki "arka plandan dönüşte".
   - İlk kurulumda (önceden denetleyen sw yokken) yenileme yapılmaz.
   Kullanım: GulceGuncelle("../sw.js") */
(function (global) {
  "use strict";
  function GulceGuncelle(path) {
    var sw = global.navigator && global.navigator.serviceWorker;
    if (!sw || global.__gulceGuncelle) return;
    global.__gulceGuncelle = true;
    var acilis = Date.now(), vardi = !!sw.controller, hazir = false, yenilendi = false, reg = null;
    function yenile() { if (yenilendi) return; yenilendi = true; try { global.location.reload(); } catch (e) {} }
    function denetle() { if (reg && reg.update) reg.update().catch(function () {}); }
    sw.addEventListener("controllerchange", function () {
      if (!vardi) { vardi = true; return; }
      if (document.visibilityState === "hidden" || Date.now() - acilis < 8000) yenile(); else hazir = true;
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "visible") return;
      if (hazir) yenile(); else denetle();
    });
    var kaydet = function () { sw.register(path).then(function (r) { reg = r; denetle(); }).catch(function () {}); };
    if (document.readyState === "complete") kaydet(); else global.addEventListener("load", kaydet);
  }
  global.GulceGuncelle = GulceGuncelle;
})(typeof self !== "undefined" ? self : this);
