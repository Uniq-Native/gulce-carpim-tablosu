/* Okuma köşesi: Global Storybooks English hikâyeleri (resim, İngilizce metin, sayfa sayfa sesli okuma).
   İçerik: content/hikayeler.json (scripts/okuma-indir.py üretir), varlıklar content/<id>/NN.webp|mp3.
   İlerleme: Gulce.store "gulce.okuma" → { sessions: [{date, time, story, title, level, pages, secs}],
   stories: { <id>: { reads, last, page } }, auto }. Bir hikâyeyi "Bitti" ile bitirmek bir oturumdur. */
(function () {
  "use strict";
  var G = window.Gulce;
  var KEY = "gulce.okuma";
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------------- kayıt ---------------- */
  var data = G.store.get(KEY, null) || {};
  if (!Array.isArray(data.sessions)) data.sessions = [];
  if (!data.stories || typeof data.stories !== "object") data.stories = {};
  if (typeof data.auto !== "boolean") data.auto = true;
  function save() { G.store.set(KEY, data); }

  if (G.KID !== G.DEFAULT_KID) {
    document.title = G.KIDS + " Okuma Köşesi";
    $("title").textContent = G.KIDS + " Okuma Köşesi";
    $("homeLink").href = G.withKid("../");
  }

  var LEVELS = {
    1: { name: "Seviye 1", tip: "Kısa cümleler, ilk okumalar" },
    2: { name: "Seviye 2", tip: "Biraz daha uzun cümleler" },
    3: { name: "Seviye 3", tip: "Kısa paragraflar" },
    4: { name: "Seviye 4", tip: "Uzun hikâyeler" },
    5: { name: "Seviye 5", tip: "En uzun hikâyeler" }
  };

  var bank = null, story = null, idx = 0, startedAt = 0;
  var audio = $("audio");

  function readsOf(id) { var s = data.stories[id]; return (s && s.reads) || 0; }
  function badge() {
    var n = data.sessions.filter(function (s) { return s.date === G.today(); }).length;
    var b = $("todayBadge");
    b.textContent = n ? "Bugün " + n + " hikâye ✓" : "Bugün okunmadı";
    b.classList.toggle("on", n > 0);
  }

  /* ---------------- raf ---------------- */
  function credits(c) {
    var parts = [["Yazan", c.author], ["Çizen", c.illustrator]];
    if (c.translator) parts.push(["Çeviren", c.translator]);
    parts.push(["Seslendiren", c.narrator]);
    return parts;
  }
  function licenseLinks(box, c) {
    var L = c.licenses || {}, seen = {}, n = 0;
    ["text", "images", "audio"].forEach(function (k) {
      var x = L[k]; if (!x || !x.url || seen[x.url]) return; seen[x.url] = 1;
      if (n++) box.appendChild(document.createTextNode(", "));
      var a = el("a", null, x.name); a.href = x.url; a.target = "_blank"; a.rel = "noopener license"; box.appendChild(a);
    });
  }
  function creditBlock(s, withTitle) {
    var c = s.credit, box = el("div", "cr");
    if (withTitle) box.appendChild(el("b", null, s.title));
    var line = el("span");
    line.textContent = credits(c).map(function (p) { return p[0] + ": " + p[1]; }).join(" · ");
    box.appendChild(line);
    var src = el("span");
    src.appendChild(document.createTextNode("Kaynak: "));
    var a1 = el("a", null, c.sourceTitle || s.title); a1.href = c.sourceUrl; a1.target = "_blank"; a1.rel = "noopener"; src.appendChild(a1);
    src.appendChild(document.createTextNode(" (" + (c.source || "African Storybook") + "), "));
    var a2 = el("a", null, "Global Storybooks"); a2.href = c.storybooksUrl; a2.target = "_blank"; a2.rel = "noopener"; src.appendChild(a2);
    box.appendChild(src);
    var lic = el("span"); lic.appendChild(document.createTextNode("Lisans: ")); licenseLinks(lic, c); box.appendChild(lic);
    return box;
  }

  function renderShelf() {
    var box = $("levels"); box.textContent = "";
    var byLevel = {};
    bank.stories.forEach(function (s) { (byLevel[s.level] = byLevel[s.level] || []).push(s); });
    Object.keys(byLevel).sort().forEach(function (lv) {
      var info = LEVELS[lv] || { name: "Seviye " + lv, tip: "" };
      var list = byLevel[lv], read = list.filter(function (s) { return readsOf(s.id) > 0; }).length;
      var h = el("h2"); h.appendChild(el("span", null, info.name));
      h.appendChild(el("small", null, info.tip + " · " + read + "/" + list.length + " okundu"));
      box.appendChild(h);
      var grid = el("div", "shelf");
      list.forEach(function (s) {
        var n = readsOf(s.id), st = data.stories[s.id] || {};
        var card = el("button", "book" + (n ? " read" : ""));
        card.type = "button";
        var cov = el("div", "cover");
        var img = new Image(); img.alt = ""; img.loading = "lazy"; img.src = "content/" + s.pages[0].img;
        cov.appendChild(img);
        if (n) cov.appendChild(el("span", "ribbon", n > 1 ? "✓ " + n + " kez" : "✓ Okundu"));
        card.appendChild(cov);
        card.appendChild(el("b", null, s.title));
        var resume = st.page > 0 && st.page < s.pages.length - 1;
        card.appendChild(el("small", null, resume ? "Kaldığın yer: " + (st.page + 1) + ". sayfa" : (s.pages.length - 1) + " sayfa"));
        card.addEventListener("click", function () { openStory(s, resume ? st.page : 0); });
        grid.appendChild(card);
      });
      box.appendChild(grid);
    });
    var cl = $("creditList"); cl.textContent = "";
    bank.stories.forEach(function (s) { var li = el("li"); li.appendChild(creditBlock(s, true)); cl.appendChild(li); });
    var total = bank.stories.length, readAll = bank.stories.filter(function (s) { return readsOf(s.id) > 0; }).length;
    $("heroSub").textContent = readAll
      ? total + " hikâyeden " + readAll + " tanesini okudun. Her sayfayı dinleyebilirsin."
      : "İngilizce resimli hikâyeler. Her sayfayı dinleyebilirsin.";
    $("heroLine").textContent = G.KID + ", bugün hangi hikâyeyi okuyacaksın?";
    badge();
  }

  function show(id) {
    ["shelf", "reader"].forEach(function (s) { $(s).classList.toggle("on", s === id); });
    document.body.classList.toggle("reading", id === "reader");
    window.scrollTo(0, 0);
  }

  /* ---------------- okuyucu ---------------- */
  function openStory(s, page) {
    story = s; startedAt = Date.now();
    $("rTitle").textContent = s.title;
    var dots = $("dots"); dots.textContent = "";
    s.pages.forEach(function () { dots.appendChild(el("i")); });
    var fin = $("pageCredit"); fin.textContent = "";
    fin.appendChild(el("div", "crh", "Hikâyenin künyesi"));
    fin.appendChild(creditBlock(s, false));
    show("reader");
    if (history.state !== "okuyucu") history.pushState("okuyucu", "");
    go(page || 0, 0);
  }

  function stopAudio() { try { audio.pause(); } catch (e) {} setListen(false); }
  function setListen(on) { $("listenBtn").classList.toggle("on", on); $("listenLabel").textContent = on ? "Durdur" : "Dinle"; }
  function play() {
    if (!story) return;
    audio.src = "content/" + story.pages[idx].audio;
    audio.currentTime = 0;
    var p = audio.play();
    setListen(true);
    if (p && p.catch) p.catch(function () { setListen(false); });
  }
  audio.addEventListener("ended", function () { setListen(false); });
  audio.addEventListener("error", function () { setListen(false); });

  function go(n, dir) {
    if (!story) return;
    n = Math.max(0, Math.min(story.pages.length - 1, n));
    idx = n;
    stopAudio();
    var p = story.pages[n], last = n === story.pages.length - 1;
    var page = $("page");
    page.classList.remove("in-l", "in-r", "cover-page");
    void page.offsetWidth;
    if (dir) page.classList.add(dir > 0 ? "in-r" : "in-l");
    page.classList.toggle("cover-page", n === 0);
    $("pImg").src = "content/" + p.img;
    $("pImg").alt = n === 0 ? story.title : "";
    $("pText").textContent = p.text;
    $("finish").hidden = !last;
    $("prevBtn").disabled = n === 0;
    $("nextBtn").disabled = last;
    $("pCount").textContent = (n + 1) + " / " + story.pages.length;
    Array.prototype.forEach.call($("dots").children, function (d, i) { d.className = i < n ? "past" : i === n ? "now" : ""; });
    if (story.pages[n + 1]) { var pre = new Image(); pre.src = "content/" + story.pages[n + 1].img; }
    var st = data.stories[story.id] || (data.stories[story.id] = { reads: 0 });
    if (st.page !== n) { st.page = n; save(); }
    if (data.auto) setTimeout(function () { if (story && idx === n) play(); }, dir ? 350 : 150);
  }

  $("listenBtn").addEventListener("click", function () {
    if (!audio.paused && !audio.ended) stopAudio(); else play();
  });
  $("prevBtn").addEventListener("click", function () { go(idx - 1, -1); });
  $("nextBtn").addEventListener("click", function () { go(idx + 1, 1); });
  function setAuto() {
    var b = $("autoBtn"); b.setAttribute("aria-pressed", data.auto ? "true" : "false");
    b.title = data.auto ? "Sayfalar kendiliğinden okunuyor" : "Sayfalar okunmuyor, Dinle'ye dokun";
  }
  $("autoBtn").addEventListener("click", function () {
    data.auto = !data.auto; save(); setAuto();
    if (data.auto) play(); else stopAudio();
  });
  setAuto();

  /* kaydırarak sayfa çevirme */
  (function () {
    var sx = 0, sy = 0, st = 0, on = false;
    var stage = $("stage");
    stage.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) { on = false; return; }
      on = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
    }, { passive: true });
    stage.addEventListener("touchend", function (e) {
      if (!on) return; on = false;
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3 && Date.now() - st < 900) {
        if (dx < 0) { if (idx < story.pages.length - 1) go(idx + 1, 1); }
        else if (idx > 0) go(idx - 1, -1);
      }
    }, { passive: true });
  })();
  document.addEventListener("keydown", function (e) {
    if (!story || !$("reader").classList.contains("on") || !$("party").hidden) return;
    if (e.key === "ArrowRight") go(idx + 1, 1);
    else if (e.key === "ArrowLeft") go(idx - 1, -1);
  });

  function closeStory() {
    stopAudio(); story = null; renderShelf(); show("shelf");
  }
  $("backBtn").addEventListener("click", function () { if (history.state === "okuyucu") history.back(); else closeStory(); });
  addEventListener("popstate", function () { $("party").hidden = true; if (story) closeStory(); });

  /* ---------------- bitiş ---------------- */
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  $("doneBtn").addEventListener("click", function () {
    if (!story) return;
    stopAudio();
    var now = new Date(), st = data.stories[story.id] || (data.stories[story.id] = { reads: 0 });
    st.reads = (st.reads || 0) + 1; st.last = G.today(); st.page = 0;
    data.sessions.push({ date: G.today(), time: pad2(now.getHours()) + ":" + pad2(now.getMinutes()),
      story: story.id, title: story.title, level: story.level, pages: story.pages.length,
      secs: Math.min(3600, Math.round((Date.now() - startedAt) / 1000)) });
    if (data.sessions.length > 400) data.sessions = data.sessions.slice(-400);
    save();
    var today = data.sessions.filter(function (s) { return s.date === G.today(); }).length;
    var distinct = bank.stories.filter(function (s) { return readsOf(s.id) > 0; }).length;
    $("partyTitle").textContent = "Harika, " + G.KID + "! Hikâye bitti.";
    $("partySub").textContent = "“" + story.title + "”" + (st.reads > 1 ? " hikâyesini " + st.reads + ". kez okudun." : " hikâyesini okudun.") +
      " Bugün " + today + " hikâye, toplam " + distinct + "/" + bank.stories.length + ".";
    burst(); fanfare();
    $("party").hidden = false;
    badge();
  });
  $("againBtn").addEventListener("click", function () { $("party").hidden = true; startedAt = Date.now(); go(0, -1); });
  $("shelfBtn").addEventListener("click", function () { $("party").hidden = true; if (history.state === "okuyucu") history.back(); else closeStory(); });

  function burst() {
    var b = $("burst"); b.textContent = "";
    var glyphs = ["★", "✦", "✧", "•"], colors = ["var(--star)", "var(--aurora)", "var(--nova)", "var(--sky)", "var(--coral)"];
    for (var i = 0; i < 26; i++) {
      var s = el("span", null, glyphs[i % glyphs.length]);
      var a = (i / 26) * Math.PI * 2, r = 120 + Math.random() * 180;
      s.style.setProperty("--x", Math.round(Math.cos(a) * r) + "px");
      s.style.setProperty("--y", Math.round(Math.sin(a) * r) + "px");
      s.style.color = colors[i % colors.length];
      s.style.animationDelay = (Math.random() * 0.15).toFixed(2) + "s";
      b.appendChild(s);
    }
  }
  var actx = null;
  function fanfare() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      [523, 659, 784, 1046].forEach(function (f, i) {
        var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.12;
        o.type = "triangle"; o.frequency.value = f; o.connect(g); g.connect(actx.destination);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        o.start(t); o.stop(t + 0.4);
      });
    } catch (e) {}
  }

  /* ---------------- yükleme ---------------- */
  fetch("content/hikayeler.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (b) {
      bank = b; bank.stories = (b.stories || []).filter(function (s) { return s.pages && s.pages.length > 1; });
      $("loading").hidden = true;
      renderShelf();
    })
    .catch(function () { $("loading").textContent = "Hikâyeler yüklenemedi. İnternete bağlanıp yeniden dene."; });

  addEventListener("pageshow", function (e) { if (e.persisted && bank) renderShelf(); });
  G.registerSW("../sw.js");
})();
