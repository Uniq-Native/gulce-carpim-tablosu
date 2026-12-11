/* Veli ekranı: Gülce'nin ilerlemesi (bugün, son 7 gün, tekrar listesi, son çalışmalar).
   Veri buluttan okunur (shared/bulut.js). Bulut kapalıysa ya da internet yoksa
   bu cihazdaki Gülce kaydı gösterilir. Gülce kaydına hiçbir şey yazmaz; veli cihazında
   "Uygulamayı dene" panoya götürür, "Deneme kayıtlarımı sil" yalnız gulce.*.veli anahtarlarını siler. */
(function () {
  "use strict";
  var G = window.Gulce, B = window.GulceBulut;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  var KEYS = ["gulce.stats", "gulce.bolme", "gulce.en", "gulce.kelime", "gulce.bilsem"];
  var NAMES = { "gulce.stats": "Çarpım Makinesi", "gulce.bolme": "Bölme Atölyesi", "gulce.en": "Novakid çalışması", "gulce.kelime": "Kelime Kâşifi", "gulce.bilsem": "BİLSEM denemesi" };

  function localData() {
    var out = {};
    KEYS.forEach(function (k) { try { var v = localStorage.getItem(k); if (v) out[k] = JSON.parse(v); } catch (e) {} });
    return out;
  }
  function sessionsOf(key, d) {
    return ((d && d.sessions) || []).filter(function (s) { return s && s.date; }).map(function (s) {
      return { key: key, date: s.date, time: s.time || "", total: Number(key === "gulce.stats" ? s.asked : s.total) || 0, correct: Number(s.correct) || 0, secs: Number(s.secs) || 0 };
    });
  }
  function dayList() {
    var d = new Date(), out = [];
    for (var i = 6; i >= 0; i--) out.push(G.dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - i)));
    return out;
  }
  function pct(c, t) { return t ? Math.round(100 * c / t) : 0; }
  function accCell(c, t) {
    var p = pct(c, t), td = el("td", "n");
    td.appendChild(el("span", "acc " + (p >= 85 ? "ok" : p >= 65 ? "mid" : "low"), t ? "%" + p : "-"));
    return td;
  }
  function mins(secs) { var m = Math.round(secs / 60); return m < 1 && secs > 0 ? "<1 dk" : m + " dk"; }

  /* Modül başına özet tablosu */
  function summary(box, all, days) {
    var rows = KEYS.map(function (k) {
      var s = all.filter(function (x) { return x.key === k && days.indexOf(x.date) >= 0; });
      return { k: k, n: s.length,
        t: s.reduce(function (a, x) { return a + x.total; }, 0),
        c: s.reduce(function (a, x) { return a + x.correct; }, 0),
        secs: s.reduce(function (a, x) { return a + x.secs; }, 0) };
    }).filter(function (r) { return r.n; });
    box.textContent = "";
    if (!rows.length) { box.appendChild(el("p", "empty", "Çalışma yok.")); return; }
    var tb = el("table"), h = el("tr");
    ["Uygulama", "Set", "Doğru", "Başarı", "Süre"].forEach(function (x, i) { h.appendChild(el("th", i ? "n" : null, x)); });
    tb.appendChild(h);
    rows.forEach(function (r) {
      var tr = el("tr");
      tr.appendChild(el("td", null, NAMES[r.k]));
      tr.appendChild(el("td", "n", String(r.n)));
      tr.appendChild(el("td", "n", r.c + "/" + r.t));
      tr.appendChild(accCell(r.c, r.t));
      tr.appendChild(el("td", "n", mins(r.secs)));
      tb.appendChild(tr);
    });
    box.appendChild(tb);
  }

  function renderDays(all) {
    var box = $("days"), days = dayList(), today = G.today(), names = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
    box.textContent = "";
    days.forEach(function (d) {
      var n = all.filter(function (x) { return x.date === d; }).length, p = d.split("-");
      var c = el("div", "day" + (n ? " on" : "") + (d === today ? " now" : ""));
      c.appendChild(el("b", null, names[new Date(+p[0], +p[1] - 1, +p[2]).getDay()] + " " + (+p[2])));
      c.appendChild(el("span", null, n ? String(n) : "·"));
      c.title = n + " set";
      box.appendChild(c);
    });
  }

  function renderRecent(all) {
    var box = $("recent"); box.textContent = "";
    var list = all.slice().sort(function (a, b) { return (b.date + b.time).localeCompare(a.date + a.time); }).slice(0, 12);
    if (!list.length) { box.appendChild(el("p", "empty", "Henüz çalışma yok.")); return; }
    var tb = el("table");
    list.forEach(function (s) {
      var tr = el("tr");
      tr.appendChild(el("td", null, s.date.slice(8) + "." + s.date.slice(5, 7) + (s.time ? " " + s.time : "")));
      tr.appendChild(el("td", null, NAMES[s.key]));
      tr.appendChild(el("td", "n", s.correct + "/" + s.total));
      tr.appendChild(accCell(s.correct, s.total));
      tb.appendChild(tr);
    });
    box.appendChild(tb);
  }

  /* ---------------- tekrar listesi ---------------- */
  function hardCarpim(d) {
    var f = (d && d.facts) || {}, out = [];
    Object.keys(f).forEach(function (k) {
      var x = f[k], p = k.split("x"), w = (x.wrong || 0) - (x.right || 0) * 0.4;
      if (x.wrong > 0 && w > 0) out.push({ w: w, text: p[0] + " × " + p[1] + " = " + (+p[0] * +p[1]), small: x.wrong + " yanlış, " + (x.right || 0) + " doğru" });
    });
    return out.sort(function (a, b) { return b.w - a.w; }).slice(0, 12);
  }
  function hardBolme(d) {
    var it = (d && d.items) || {}, out = [];
    Object.keys(it).forEach(function (k) {
      var x = it[k]; if (!(x.wrong > 0 && x.streak < 2)) return;
      var q = x.q || {}, text;
      if (q.t === "terim") text = "Terim adı: " + (q.role || "");
      else if (q.a != null && q.b != null) text = q.a + " ÷ " + q.b + (q.q != null ? " = " + q.q + (q.r ? ", kalan " + q.r : "") : "");
      else text = k;
      out.push({ last: x.last || "", text: text, small: x.wrong + " yanlış" });
    });
    return out.sort(function (a, b) { return b.last.localeCompare(a.last); }).slice(0, 12);
  }
  function hardEn(d, lessons) {
    var it = (d && d.items) || {}, out = [];
    Object.keys(it).forEach(function (k) {
      var x = it[k]; if (!(x.wrong > 0 && x.streak < 2)) return;
      var item = lessons[k];
      out.push({ last: x.last || "", text: item ? (item.prompt || item.answer || k) : k,
        small: (item && item.answer && item.prompt ? "cevap: " + item.answer + ", " : "") + x.wrong + " yanlış" });
    });
    return out.sort(function (a, b) { return b.last.localeCompare(a.last); }).slice(0, 12);
  }
  function hardKelime(d, words) {
    var w = (d && d.words) || {}, out = [];
    Object.keys(w).forEach(function (k) {
      var x = w[k]; if (!(x.wrong > 0 && x.box <= 1 && x.seen > 0)) return;
      var info = words[k];
      out.push({ last: x.last || "", text: info ? info.en + " · " + info.tr : k, small: x.wrong + " yanlış" });
    });
    return out.sort(function (a, b) { return b.last.localeCompare(a.last); }).slice(0, 12);
  }

  /* BİLSEM: son 5 oturumda başarısı %60'ın altında kalan soru türleri */
  var BILSEM_TUR = { oruntu: "Örüntü", matris: "Tablo", analoji: "Şekil benzetme", farkli: "Farklı olan", sayi: "Sayı dizisi", kodlama: "Şifre çözme", ayna: "Ayna ve su", kup: "Küp sayma", hafiza: "Görsel hafıza" };
  function hardBilsem(d) {
    var sum = {};
    ((d && d.sessions) || []).slice(-5).forEach(function (s) {
      Object.keys(s.byType || {}).forEach(function (t) { var x = s.byType[t]; sum[t] = sum[t] || [0, 0]; sum[t][0] += x[0]; sum[t][1] += x[1]; });
    });
    return Object.keys(sum).filter(function (t) { return sum[t][1] >= 2 && sum[t][0] / sum[t][1] < 0.6; })
      .sort(function (a, b) { return sum[a][0] / sum[a][1] - sum[b][0] / sum[b][1]; })
      .map(function (t) { return { text: BILSEM_TUR[t] || t, small: "son denemelerde " + sum[t][0] + "/" + sum[t][1] + " doğru" }; });
  }

  function getJSON(u) { return fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  /* İngilizce soru metinleri: "dersId:soruId" -> soru */
  function loadLessons() {
    return getJSON("../ingilizce/content/index.json").then(function (idx) {
      return Promise.all((idx.lessons || []).map(function (L) {
        return getJSON("../ingilizce/content/" + L.file).then(function (les) {
          var out = {};
          (les.topics || []).forEach(function (t) { (t.items || []).forEach(function (q) { out[les.id + ":" + q.id] = q; }); });
          return out;
        }).catch(function () { return {}; });
      }));
    }).then(function (parts) { return parts.reduce(function (a, p) { for (var k in p) a[k] = p[k]; return a; }, {}); })
      .catch(function () { return {}; });
  }
  function loadWords() {
    return getJSON("../kelime/content/kelimeler.json").then(function (bank) {
      var out = {};
      (bank.groups || []).forEach(function (g) { (g.words || []).forEach(function (w) { out[w.id] = w; }); });
      return out;
    }).catch(function () { return {}; });
  }

  function renderHard(data) {
    var box = $("hard"); box.textContent = "";
    Promise.all([loadLessons(), loadWords()]).then(function (r) {
      var groups = [
        ["gulce.stats", hardCarpim(data["gulce.stats"])],
        ["gulce.bolme", hardBolme(data["gulce.bolme"])],
        ["gulce.en", hardEn(data["gulce.en"], r[0])],
        ["gulce.kelime", hardKelime(data["gulce.kelime"], r[1])],
        ["gulce.bilsem", hardBilsem(data["gulce.bilsem"])]
      ].filter(function (g) { return g[1].length; });
      if (!groups.length) { box.appendChild(el("p", "empty", "Tekrar edilecek bir şey yok.")); return; }
      groups.forEach(function (g) {
        box.appendChild(el("h3", null, NAMES[g[0]]));
        var ul = el("ul");
        g[1].forEach(function (x) { var li = el("li", null, x.text + " "); li.appendChild(el("small", null, "(" + x.small + ")")); ul.appendChild(li); });
        box.appendChild(ul);
      });
    });
  }

  function render(data) {
    var all = [];
    KEYS.forEach(function (k) { all = all.concat(sessionsOf(k, data[k])); });
    var days = dayList();
    renderDays(all);
    summary($("today"), all, [G.today()]);
    summary($("week"), all, days);
    renderRecent(all);
    renderHard(data);
  }

  function when(ms) {
    if (!ms) return "";
    try { return new Date(ms).toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; }
  }

  function showLocal(msg, err) {
    $("src").textContent = "Bu cihaz";
    var n = $("note"); n.textContent = msg; n.classList.toggle("err", !!err);
    render(localData());
  }

  if (B && B.enabled && B.session()) {
    B.readCloud().then(function (res) {
      $("src").textContent = "Bulut";
      $("note").textContent = res.guncel ? "Son değişiklik: " + when(res.guncel) : "Bulutta henüz kayıt yok.";
      render(res.data);
    }).catch(function () {
      if (B.profile() === "gulce") showLocal("Buluta ulaşılamadı, bu cihazdaki kayıt gösteriliyor.", true);
      else { $("src").textContent = "Bağlantı yok"; var n = $("note"); n.textContent = "Buluta ulaşılamadı. İnternete bağlanıp sayfayı yenile."; n.classList.add("err"); render({}); }
    });
  } else {
    showLocal(B && B.enabled ? "" : "Bulut henüz açık değil; bu cihazdaki kayıt gösteriliyor.");
  }
  /* Veli cihazında: normal moda (panoya) geçiş ve velinin kendi deneme kayıtları.
     Deneme kayıtları gulce.*.veli anahtarlarıdır (shared/gulce.js NS); buluta gitmez, Gülce'ninkine dokunulmaz. */
  if (B && B.enabled && B.session() && B.profile() === "veli") {
    var DENEME = /^gulce\..+\.veli$/;
    var denemeAnahtarlari = function () {
      var out = [];
      try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (DENEME.test(k)) out.push(k); } } catch (e) {}
      return out;
    };
    var sil = $("denemeSil"), onay = 0;
    var ozet = function () {
      var n = denemeAnahtarlari().length;
      sil.hidden = !n;
      $("denemeOzet").textContent = n ? "Bu cihazda deneme kaydın var." : "";
    };
    sil.addEventListener("click", function () {
      if (Date.now() - onay > 4000) { onay = Date.now(); sil.textContent = "Emin misin? Silmek için yine dokun"; sil.classList.add("onay"); return; }
      denemeAnahtarlari().forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      onay = 0; sil.textContent = "Deneme kayıtlarımı sil"; sil.classList.remove("onay"); ozet();
      $("denemeOzet").textContent = "Deneme kayıtların silindi.";
    });
    $("deneme").hidden = false;
    ozet();
  }
  G.registerSW("../sw.js");
})();
