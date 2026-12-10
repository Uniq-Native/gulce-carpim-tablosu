/* Ortak mikrofon bileşeni (Gülce sayfası).
   Bilbil'in sesli giriş akışının (kidsearch mobil/src/ses/sesliGiris.ts) web uyarlaması:
   - Ekranda görünür mikrofon tuşu; dokununca cihazın konuşma tanıması (Web Speech API) dinler.
   - Tanınan metin canlı olarak gösterilir (onText).
   - Son sözcükten sonra SESSIZLIK_MS (2,5 sn) yeni sözcük gelmezse duyulan kendiliğinden gönderilir (onSend).
     Yeni sözcük geldikçe bekleme baştan başlar. Ayrı "Gönder" tuşu yok.
   - Dinlerken tuşa yeniden dokunmak "bitirdim" demektir: duyulan HEMEN gider; hiç bir şey duyulmadıysa vazgeçilir.
   - Tarayıcı oturumu erken kapatırsa (Android Chrome sessizlikte kapatır) bekleme sürerken dinleme yeniden başlatılır.
   - Tek dinleme en fazla EN_UZUN_MS sürer.
   - Ses kaydedilmez ve saklanmaz; tanımayı tarayıcının/cihazın kendi konuşma tanıma hizmeti yapar.
   Kullanım:
     var mic = GulceMic.create(buttonElement, { lang: "en-GB", onText: fn(text), onSend: fn(text, alts), onState: fn(state), onHint: fn(code) });
     GulceMic.supported  // false ise tuş gizlenmeli, yerine başka yol sunulmalı */
(function (global) {
  "use strict";
  var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
  var SESSIZLIK_MS = 2500;
  var EN_UZUN_MS = 15000;

  /* Hata kodu → çocuğa gösterilecek ipucu kodu; null: yok say */
  function hint(code) {
    if (code === "aborted") return null;
    if (code === "no-speech") return "duyamadim";
    if (code === "not-allowed" || code === "service-not-allowed") return "izin_yok";
    return "calismiyor";
  }
  var HINTS = {
    duyamadim: "Duyamadım, bir daha dener misin?",
    izin_yok: "Mikrofon izni kapalı. Bir büyüğünden izni açmasını iste.",
    calismiyor: "Ses tanıma şu an çalışmıyor. İnternet açık mı?"
  };

  function create(btn, opts) {
    opts = opts || {};
    var silenceMs = opts.silenceMs || SESSIZLIK_MS;
    var state = "bosta";            // bosta | dinliyor | bitti
    var rec = null, timer = null, longTimer = null;
    var prefix = "", current = "", alts = [], sent = false, restarts = 0;

    function setState(s) {
      state = s;
      btn.classList.toggle("listening", s === "dinliyor");
      btn.setAttribute("aria-pressed", s === "dinliyor" ? "true" : "false");
      if (opts.onState) opts.onState(s);
    }
    function text() { return (prefix + " " + current).replace(/\s+/g, " ").trim(); }
    function clearTimers() { clearTimeout(timer); clearTimeout(longTimer); timer = longTimer = null; }
    function kill() {
      clearTimers();
      if (rec) { try { rec.onresult = rec.onend = rec.onerror = null; rec.abort(); } catch (e) {} rec = null; }
    }
    function send() {
      if (sent) return;
      var t = text();
      kill(); setState("bosta");
      if (!t) return;
      sent = true;
      if (opts.onSend) opts.onSend(t, alts.slice());
    }
    function armSilence() {
      clearTimeout(timer);
      timer = setTimeout(send, silenceMs);
    }
    function startRec() {
      rec = new SR();
      rec.lang = opts.lang || "en-GB";
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 5;
      rec.onresult = function (e) {
        var s = "", base = "", n = e.results.length, last = e.results[n - 1], i;
        for (i = 0; i < n; i++) {
          s += e.results[i][0].transcript + " ";
          if (i < n - 1) base += e.results[i][0].transcript + " ";
        }
        s = s.trim();
        if (!s) return;
        if (s !== current) {
          current = s;
          alts = [];   // son parçanın diğer tanıma olasılıkları, tam cümle olarak
          for (i = 1; i < last.length; i++) alts.push((prefix + " " + base + last[i].transcript).replace(/\s+/g, " ").trim());
          if (opts.onText) opts.onText(text());
          armSilence();               // her yeni sözcükte bekleme baştan
        }
      };
      rec.onerror = function (e) {
        var h = hint(e.error);
        if (h === null) return;
        if (h === "duyamadim" && text()) return;   // metin var: sessizlik zamanlayıcısı gönderecek
        kill(); setState("bosta");
        if (opts.onHint) opts.onHint(h, HINTS[h]);
      };
      rec.onend = function () {
        rec = null;
        if (state !== "dinliyor" || sent) return;
        if (text()) {
          // Oturum kapandı ama bekleme sürüyor: dinlemeye devam et (yeni sözcükler eklenir)
          prefix = text(); current = "";
          if (restarts++ < 3) { try { startRec(); } catch (e) {} }
          return;
        }
        if (restarts++ < 1) { try { startRec(); return; } catch (e) {} }
        kill(); setState("bosta");
        if (opts.onHint) opts.onHint("duyamadim", HINTS.duyamadim);
      };
      rec.start();
    }

    function start() {
      if (!SR || state === "dinliyor") return;
      if (global.speechSynthesis) { try { speechSynthesis.cancel(); } catch (e) {} }
      prefix = ""; current = ""; alts = []; sent = false; restarts = 0;
      setState("dinliyor");
      if (opts.onText) opts.onText("");
      try { startRec(); } catch (e) { setState("bosta"); if (opts.onHint) opts.onHint("calismiyor", HINTS.calismiyor); return; }
      longTimer = setTimeout(function () {
        if (text()) send(); else { kill(); setState("bosta"); if (opts.onHint) opts.onHint("duyamadim", HINTS.duyamadim); }
      }, EN_UZUN_MS);
    }
    function cancel() { kill(); setState("bosta"); }

    btn.addEventListener("click", function () {
      if (state === "dinliyor") { if (text()) send(); else cancel(); }
      else start();
    });
    if (!SR) btn.hidden = true;
    return { start: start, cancel: cancel, sendNow: send, get state() { return state; } };
  }

  global.GulceMic = { supported: !!SR, create: create, SESSIZLIK_MS: SESSIZLIK_MS, HINTS: HINTS };
})(window);
