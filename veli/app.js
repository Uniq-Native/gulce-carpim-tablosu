/* Veli ekranı: Gülce'nin ilerlemesi (bugün, son 7 gün, tekrar listesi, son çalışmalar).
   Veri buluttan okunur (shared/bulut.js). Bulut kapalıysa ya da internet yoksa
   bu cihazdaki Gülce kaydı gösterilir. Gülce kaydına hiçbir şey yazmaz; veli cihazında
   "Uygulamayı dene" panoya götürür, "Deneme kayıtlarımı sil" yalnız gulce.*.veli anahtarlarını siler.
   "Bu hafta" kartı ve Kelime Kâşifi seviye ilerlemesi veli/hafta.js'te hesaplanır (pazartesi başlar, Europe/Istanbul).
   Captain Nova Konuşma Atölyesi: günlük süre sınırı ve "Bugün +15 dk" konusma-worker'da (GET /durum, POST /ayar; ayarı yalnız
   veli hesabı değiştirebilir), sohbet raporları "gulce.nova" kaydından (shared/nova.js).
   Nova ile Dersler: "gulce.dersler" (dersler/logic.js) ve gulce.nova'daki tur "ders" analizleri (veli özeti, anladığı, zorlandığı). */
(function () {
  "use strict";
  var G = window.Gulce, B = window.GulceBulut, N = window.GulceNova, SL = window.SesLogic;
  var WORKER = "https://gulce-konusma.erkayaemre.workers.dev";
  var SINIRLAR = [15, 30, 45, 60, 90];
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  var KEYS = ["gulce.stats", "gulce.bolme", "gulce.en", "gulce.kelime", "gulce.ses", "gulce.bilsem", "gulce.okuma", "gulce.konusma", "gulce.dersler"];
  var NAMES = { "gulce.stats": "Çarpım Makinesi", "gulce.bolme": "Bölme Atölyesi", "gulce.en": "Novakid çalışması", "gulce.kelime": "Kelime Kâşifi", "gulce.ses": "Ses ve kelime oyunları", "gulce.bilsem": "BİLSEM denemesi", "gulce.okuma": "Okuma köşesi", "gulce.konusma": "Captain Nova Konuşma Atölyesi", "gulce.dersler": "Nova ile Dersler" };

  function localData() {
    var out = {};
    KEYS.concat(["gulce.nova"]).forEach(function (k) { try { var v = localStorage.getItem(k); if (v) out[k] = JSON.parse(v); } catch (e) {} });
    return out;
  }
  function sessionsOf(key, d) {
    return ((d && d.sessions) || []).filter(function (s) { return s && s.date; }).map(function (s) {
      if (key === "gulce.dersler") return { key: key, date: s.date, time: s.time || "", total: Number(s.soru) || 0, correct: Number(s.dogru) || 0, secs: Number(s.secs) || 0, title: dersAdi(s.ders) };
      return { key: key, date: s.date, time: s.time || "", total: Number(key === "gulce.stats" ? s.asked : s.total) || 0, correct: Number(s.correct) || 0, secs: Number(s.secs) || 0, title: s.title || "" };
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
    td.appendChild(el("span", t ? "acc " + (p >= 85 ? "ok" : p >= 65 ? "mid" : "low") : "muted", t ? "%" + p : "-"));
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
      tr.appendChild(el("td", "n", r.k === "gulce.okuma" ? r.n + " hikâye" : r.k === "gulce.konusma" ? r.n + " sohbet" : r.k === "gulce.dersler" ? r.n + " ders" : String(r.n)));
      tr.appendChild(el("td", "n", r.t ? r.c + "/" + r.t : "-"));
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
      if (s.key === "gulce.okuma" || s.key === "gulce.konusma" || (s.key === "gulce.dersler" && !s.total)) {
        tr.appendChild(el("td", null, NAMES[s.key] + (s.title ? ": " + s.title : "")));
        tr.appendChild(el("td", "n", mins(s.secs)));
        tr.appendChild(el("td", "n", "✓"));
      } else {
        tr.appendChild(el("td", null, NAMES[s.key]));
        tr.appendChild(el("td", "n", s.correct + "/" + s.total));
        tr.appendChild(accCell(s.correct, s.total));
      }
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
  var bankP = null;
  function loadBank() { return bankP || (bankP = getJSON("../kelime/content/kelimeler.json").catch(function () { bankP = null; return null; })); }
  function loadWords() {
    return loadBank().then(function (bank) {
      if (!bank) return {};
      var out = {};
      (bank.groups || []).forEach(function (g) { (g.words || []).forEach(function (w) { out[w.id] = w; }); });
      return out;
    });
  }

  function renderHard(data) {
    var box = $("hard"); box.textContent = "";
    Promise.all([loadLessons(), loadWords()]).then(function (r) {
      N.oku(data["gulce.nova"]).kelimeler.forEach(function (w) { if (!r[1][w.id]) r[1][w.id] = w; });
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

  /* Okuma köşesi: bugün / son 7 gün okunan hikâye sayısı ve okunan hikâyeler (kaç kez, son tarih) */
  function renderOkuma(d) {
    var box = $("okuma"); box.textContent = "";
    var ses = ((d && d.sessions) || []).filter(function (s) { return s && s.date; });
    var days = dayList(), today = G.today();
    var nToday = ses.filter(function (s) { return s.date === today; }).length;
    var nWeek = ses.filter(function (s) { return days.indexOf(s.date) >= 0; }).length;
    var stats = el("div", "okustat");
    [["Bugün", nToday], ["Son 7 gün", nWeek], ["Toplam", ses.length]].forEach(function (x) {
      var c = el("div"); c.appendChild(el("b", null, String(x[1]))); c.appendChild(el("span", null, x[0] + " · hikâye")); stats.appendChild(c);
    });
    box.appendChild(stats);
    var by = {};
    ses.forEach(function (s) {
      var id = s.story || s.title; if (!id) return;
      var x = by[id] || (by[id] = { title: s.title || id, level: s.level, n: 0, last: "" });
      x.n++; if (s.date > x.last) x.last = s.date;
    });
    var list = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.last.localeCompare(a.last); });
    if (!list.length) { box.appendChild(el("p", "empty", "Henüz bitirilen hikâye yok.")); return; }
    var tb = el("table"), h = el("tr");
    ["Hikâye", "Seviye", "Kaç kez", "Son"].forEach(function (x, i) { h.appendChild(el("th", i ? "n" : null, x)); });
    tb.appendChild(h);
    list.forEach(function (x) {
      var tr = el("tr");
      tr.appendChild(el("td", null, x.title));
      tr.appendChild(el("td", "n", x.level ? String(x.level) : "-"));
      tr.appendChild(el("td", "n", String(x.n)));
      tr.appendChild(el("td", "n", x.last.slice(8) + "." + x.last.slice(5, 7)));
      tb.appendChild(tr);
    });
    box.appendChild(tb);
  }

  /* Ses ve kelime oyunları: phonics basamağı, Dolch seviyesi, öğrenilen Dolch kelime sayısı, zorlandıkları */
  function renderSes(d) {
    var box = $("ses"); box.textContent = "";
    if (!SL) { box.appendChild(el("p", "empty", "Özet yüklenemedi.")); return; }
    Promise.all([getJSON("../ses/content/dolch.json"), getJSON("../ses/content/phonics.json")]).then(function (r) {
      var sm = SL.summary(SL.build(r[0], r[1]), d);
      var stats = el("div", "okustat");
      [[sm.levelTitle, "Dolch seviyesi · " + sm.levelTitleTr], [sm.dolchLearned + "/" + sm.dolchTotal, "Öğrenilen Dolch kelime"], [(sm.step + 1) + "/" + sm.steps, "Phonics basamağı"]].forEach(function (x) {
        var c = el("div"); c.appendChild(el("b", null, x[0])); c.appendChild(el("span", null, x[1])); stats.appendChild(c);
      });
      box.appendChild(stats);
      box.appendChild(el("p", "small", "Phonics: " + sm.stepTitle + " (" + sm.stepDone + "/" + sm.stepTotal + " ses oturdu) · Dolch: " + sm.dolchSeen + " kelime görüldü, " + sm.levelSeen + "/" + sm.levelTotal + " " + sm.levelTitle + " kelimesi başladı."));
      if (sm.hard.length) {
        var p = el("p", "small"); p.appendChild(el("b", null, "Zorlandıkları: "));
        p.appendChild(document.createTextNode(sm.hard.slice(0, 12).map(function (h) { return h.word + " (" + h.tr + ")"; }).join(", ")));
        box.appendChild(p);
      }
    }).catch(function () { box.appendChild(el("p", "empty", "Özet yüklenemedi. İnternete bağlanıp sayfayı yenile.")); });
  }

  /* Captain Nova Konuşma Atölyesi: bugün / son 7 gün konuşulan dakika ve sohbet sayısı, süre ayarı, sohbet raporları */
  function renderKonusma(d, nova) {
    var box = $("konusma"); box.textContent = "";
    var ses = ((d && d.sessions) || []).filter(function (s) { return s && s.date; });
    var days = dayList(), today = G.today();
    var top = function (list) { return list.reduce(function (a, s) { return a + (Number(s.secs) || 0); }, 0); };
    var bugun = ses.filter(function (s) { return s.date === today; }), hafta = ses.filter(function (s) { return days.indexOf(s.date) >= 0; });
    var stats = el("div", "okustat");
    [[mins(top(bugun)), "Bugün · " + bugun.length + " sohbet"], [mins(top(hafta)), "Son 7 gün · " + hafta.length + " sohbet"], [String(ses.length), "Toplam · sohbet"]].forEach(function (x) {
      var c = el("div"); c.appendChild(el("b", null, x[0])); c.appendChild(el("span", null, x[1])); stats.appendChild(c);
    });
    box.appendChild(stats);
    if (!ses.length) box.appendChild(el("p", "empty", "Henüz konuşma yok."));
    renderNova(nova);
  }

  /* Sohbet raporları: son 7 günün en sık zorlandıkları + her sohbetin özeti (en yeni önce).
     Okuma köşesindeki "Nova ile sesli oku" oturumları da burada, "Sesli okuma" etiketiyle (hikâye, akıcılık, takıldıkları). */
  var AKICILIK = { akici: "Akıcı", gelisiyor: "Gelişiyor", zorlaniyor: "Zorlanıyor" };
  function renderNova(nova) {
    var box = $("novaRapor"); box.textContent = "";
    var kayit = N.oku(nova), list = kayit.oturumlar.filter(function (o) { return !(N.dersMi && N.dersMi(o)); }).reverse(); /* dersler kendi bölümünde */
    if (!list.length) { box.appendChild(el("p", "empty", "Sohbet raporu yok. En az 1 dakikalık her sohbetten sonra burada bir özet çıkar.")); return; }
    var sik = N.sikZorlanan(kayit, dayList(), 10);
    if (sik.length) {
      box.appendChild(el("h3", null, "Son 7 günde en çok zorlandıkları"));
      var cp = el("div", "cipler");
      sik.forEach(function (x) { cp.appendChild(el("span", "cip", x.metin + (x.sayi > 1 ? " ×" + x.sayi : ""))); });
      box.appendChild(cp);
    }
    box.appendChild(el("h3", null, "Sohbetler ve sesli okumalar"));
    list.forEach(function (o, i) {
      var det = el("details", "sohbet"); if (i === 0) det.open = true;
      var okuma = N.okumaMi(o), ok = o.okuma || {};
      var sm = el("summary");
      sm.appendChild(el("b", null, o.date.slice(8) + "." + o.date.slice(5, 7) + (o.time ? " " + o.time : "")));
      if (okuma) sm.appendChild(el("span", "tur-etiket", "Sesli okuma"));
      sm.appendChild(el("span", null, mins(o.secs) + (o.seviye ? " · " + o.seviye : "")));
      det.appendChild(sm);
      var satir = function (baslik, items) {
        if (!items || !items.length) return;
        var p = el("p", "rsatir"); p.appendChild(el("b", null, baslik + ": ")); p.appendChild(document.createTextNode(items.join(", "))); det.appendChild(p);
      };
      if (okuma) {
        if (o.hikaye) satir("Hikâye", [o.hikaye]);
        var ak = AKICILIK[ok.akicilik];
        if (ak || ok.oran != null) satir("Akıcılık", [(ak || "") + (ak && ok.oran != null ? " · " : "") + (ok.oran != null ? "okunan kelime %" + Math.round(ok.oran * 100) : "")]);
        if (ok.veliOzeti) det.appendChild(el("p", null, ok.veliOzeti));
        satir("Takıldığı kelimeler", ok.takildigi);
      }
      if (o.ozet && !(okuma && ok.veliOzeti)) det.appendChild(el("p", null, o.ozet));
      satir("Zorlandıkları", o.zorlandigi);
      if (o.hatalar && o.hatalar.length) {
        det.appendChild(el("b", "rbas", "Hatalar"));
        var ul = el("ul", "hatalar");
        o.hatalar.forEach(function (h) {
          var li = el("li");
          li.appendChild(el("s", null, h.soyledigi)); li.appendChild(document.createTextNode(" → "));
          li.appendChild(el("b", null, h.dogrusu));
          if (h.aciklama) li.appendChild(el("small", null, " (" + h.aciklama + ")"));
          ul.appendChild(li);
        });
        det.appendChild(ul);
      }
      satir("İyi kullandıkları", o.iyiKullandigi);
      satir("Kelime Kâşifi'ne eklenenler", o.tekrar);
      box.appendChild(det);
    });
  }

  /* Nova ile Dersler: tamamlanan dersler, konu başına ilerleme, son derslerin özetleri (gulce.dersler + gulce.nova "ders") */
  var dersListesi = null, dersAdlari = {};
  function dersAdi(id) { return dersAdlari[id] || id || ""; }
  function loadDersler() {
    return dersListesi || (dersListesi = getJSON("../dersler/content/dersler.json").then(function (b) {
      (b.lessons || []).forEach(function (d) { dersAdlari[d.id] = d.baslik; });
      return b.lessons || [];
    }).catch(function () { dersListesi = null; return []; }));
  }
  var KONU_AD = { math: "Math (matematik)", science: "Science (fen)" };
  function renderDersler(d, nova) {
    var box = $("dersler"); box.textContent = "";
    var DL = window.GulceDersler; if (!DL) return;
    var kayit = DL.oku(d);
    loadDersler().then(function (lessons) {
      box.textContent = "";
      var il = DL.ilerleme(lessons, kayit), tamam = il.math.tamam + il.science.tamam;
      var stats = el("div", "okustat");
      [[tamam + "/" + lessons.length, "Biten ders"], [String(kayit.sessions.length), "Toplam oturum"],
        [mins(kayit.sessions.reduce(function (a, s) { return a + (Number(s.secs) || 0); }, 0)), "Toplam süre"]].forEach(function (x) {
        var c = el("div"); c.appendChild(el("b", null, x[0])); c.appendChild(el("span", null, x[1])); stats.appendChild(c);
      });
      box.appendChild(stats);
      var sv = el("div", "seviye");
      ["math", "science"].forEach(function (k) {
        var x = il[k], row = el("div", "lvl konu"), p = x.toplam ? Math.round(100 * x.tamam / x.toplam) : 0;
        row.appendChild(el("b", null, KONU_AD[k]));
        var bar = el("div", "lbar"); bar.setAttribute("role", "progressbar"); bar.setAttribute("aria-label", KONU_AD[k] + " biten ders");
        bar.setAttribute("aria-valuemin", "0"); bar.setAttribute("aria-valuemax", String(x.toplam)); bar.setAttribute("aria-valuenow", String(x.tamam));
        var fill = el("i"); fill.style.width = p + "%"; bar.appendChild(fill); row.appendChild(bar);
        row.appendChild(el("span", null, x.tamam + " / " + x.toplam));
        sv.appendChild(row);
      });
      box.appendChild(sv);
      var biten = lessons.filter(function (x) { return kayit.dersler[x.id] && kayit.dersler[x.id].tamam; });
      if (biten.length) {
        var p = el("p", "rsatir"); p.appendChild(el("b", null, "Biten dersler: "));
        p.appendChild(document.createTextNode(biten.map(function (x) { var r = kayit.dersler[x.id]; return x.baslik + " (" + x.baslikTr + ", " + new Array((r.yildiz || 1) + 1).join("★") + ")"; }).join(", ")));
        box.appendChild(p);
      }
      var oz = N.oku(nova).oturumlar.filter(function (o) { return N.dersMi && N.dersMi(o); }).reverse().slice(0, 8);
      if (!kayit.sessions.length) { box.appendChild(el("p", "empty", "Henüz ders yok.")); return; }
      if (!oz.length) { box.appendChild(el("p", "empty", "Ders raporu yok. En az 1 dakikalık her dersten sonra burada bir özet çıkar.")); return; }
      box.appendChild(el("h3", null, "Son dersler"));
      oz.forEach(function (o, i) {
        var det = el("details", "sohbet"); if (i === 0) det.open = true;
        var sm = el("summary"), x = o.ders || {};
        sm.appendChild(el("b", null, o.date.slice(8) + "." + o.date.slice(5, 7) + (o.time ? " " + o.time : "")));
        sm.appendChild(el("span", "tur-etiket", o.dersBaslik || dersAdi(o.dersId) || "Ders"));
        sm.appendChild(el("span", null, mins(o.secs) + (x.soruSayisi ? " · " + x.dogruCevap + "/" + x.soruSayisi + " doğru" : "")));
        det.appendChild(sm);
        var satir = function (baslik, items) {
          if (!items || !items.length) return;
          var q = el("p", "rsatir"); q.appendChild(el("b", null, baslik + ": ")); q.appendChild(document.createTextNode(items.join(", "))); det.appendChild(q);
        };
        if (x.veliOzeti) det.appendChild(el("p", null, x.veliOzeti)); else if (o.ozet) det.appendChild(el("p", null, o.ozet));
        satir("Anladıkları", x.anladigi);
        satir("Zorlandıkları", x.zorlandigi && x.zorlandigi.length ? x.zorlandigi : o.zorlandigi);
        satir("Tekrar edilecek terimler", o.tekrar);
        box.appendChild(det);
      });
    });
  }

  /* Günlük süre sınırı (Worker). Ayarı yalnız veli hesabı değiştirebilir; Gülce hesabında yalnız okunur. */
  function istek(yol, govde) {
    return B.idToken().then(function (id) {
      var h = { Authorization: "Bearer " + id };
      if (govde) h["Content-Type"] = "application/json";
      return fetch(WORKER + yol, { method: govde ? "POST" : "GET", headers: h, body: govde ? JSON.stringify(govde) : undefined, cache: "no-store" });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.hata || r.status); return j; }); });
  }
  function renderSure(j, mesaj) {
    var box = $("konusmaAyar"); box.textContent = ""; box.hidden = false;
    var veli = B.profile() === "veli";
    var g = j.gulce || {};
    var ust = el("p", "sure");
    ust.appendChild(el("b", null, "Bugün: " + mins(g.kullanilanSn || 0) + " / " + mins(g.sinirSn || 0)));
    ust.appendChild(document.createTextNode(" · kalan " + mins(g.kalanSn || 0) + (j.ekDk ? " (bugün +" + j.ekDk + " dk ek)" : "")));
    box.appendChild(ust);
    var sec = el("div", "secim"); sec.setAttribute("role", "group"); sec.setAttribute("aria-label", "Günlük sınır");
    sec.appendChild(el("span", "muted", "Günlük sınır:"));
    SINIRLAR.forEach(function (dk) {
      var b = el("button", "sec", dk + " dk"); b.type = "button";
      b.setAttribute("aria-pressed", String(j.gunlukDk === dk)); b.disabled = !veli;
      b.addEventListener("click", function () { ayarYaz({ gunlukDk: dk }); });
      sec.appendChild(b);
    });
    box.appendChild(sec);
    if (veli) {
      var ek = el("button", "ekle", "Bugün +15 dk"); ek.type = "button";
      ek.addEventListener("click", function () { ayarYaz({ bugunEkDk: 15 }); });
      box.appendChild(ek);
      if (j.veli && j.veli.kullanilanSn) box.appendChild(el("p", "muted small", "Senin denemelerin bugün " + mins(j.veli.kullanilanSn) + " (Gülce'nin süresinden düşmez)."));
    } else box.appendChild(el("p", "muted small", "Sınırı veli hesabı değiştirebilir."));
    if (mesaj) box.appendChild(el("p", "muted small", mesaj));
  }
  function ayarYaz(govde) {
    istek("/ayar", govde).then(function (j) { renderSure(j, "Kaydedildi."); }, function () {
      var p = el("p", "err small", "Kaydedilemedi. İnternete bağlanıp tekrar dene."); $("konusmaAyar").appendChild(p);
    });
  }
  function sureYukle() {
    if (!(B && B.enabled && B.session())) return;
    istek("/durum").then(function (j) { renderSure(j); }, function () {
      var box = $("konusmaAyar"); box.hidden = false; box.textContent = "";
      box.appendChild(el("p", "muted small", "Süre ayarına şu an ulaşılamadı."));
    });
  }

  /* ---------------- Bu hafta (veli/hafta.js) ---------------- */
  var AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  function gunAy(g) { return (+g.slice(8)) + " " + AYLAR[+g.slice(5, 7) - 1]; }
  function aralik(bas, son) {
    return bas.slice(5, 7) === son.slice(5, 7) ? (+bas.slice(8)) + "–" + gunAy(son) : gunAy(bas) + " – " + gunAy(son);
  }
  var haftaGeri = 0, haftaData = {};
  function renderHafta(data) {
    if (data) haftaData = data;
    var H = window.GulceHafta, box = $("hafta"); if (!H || !box) return;
    var o;
    try { o = H.ozet(haftaData, Date.now(), haftaGeri); } catch (e) { $("haftaKart").hidden = true; return; }
    $("haftaKart").hidden = false;
    $("haftaBaslik").textContent = o.buHafta ? "Bu hafta" : "Geçen hafta";
    $("haftaAralik").textContent = aralik(o.bas, o.son);
    $("haftaBu").setAttribute("aria-pressed", String(o.buHafta));
    $("haftaGecen").setAttribute("aria-pressed", String(!o.buHafta));
    box.textContent = "";
    if (o.bos) { box.appendChild(el("p", "empty", o.buHafta ? "Bu hafta henüz çalışma yok." : "Geçen hafta çalışma yok.")); return; }

    var tiles = [];
    if (o.aktifGun) tiles.push([o.aktifGun + "/7", "çalıştığı gün"]);
    if (o.sn) tiles.push([mins(o.sn), "toplam süre"]);
    if (o.soru) tiles.push([String(o.soru), "çözdüğü soru"]);
    if (o.kelime.yeni) tiles.push([String(o.kelime.yeni), "yeni kelime"]);
    if (o.konusma.sn) tiles.push([mins(o.konusma.sn), "Nova ile konuşma"]);
    if (o.dersler && (o.dersler.sn || o.dersler.sayi)) tiles.push([o.dersler.tamam ? String(o.dersler.tamam) : mins(o.dersler.sn), o.dersler.tamam ? "Nova ile ders bitti" : "Nova ile ders"]);
    if (o.okuma.sn || o.okuma.sayi) tiles.push([o.okuma.sn ? mins(o.okuma.sn) : String(o.okuma.sayi), o.okuma.sn ? "okuma · " + o.okuma.sayi + " hikâye" : "hikâye okudu"]);
    if (tiles.length) {
      var t = el("div", "htiles");
      tiles.forEach(function (x) { var c = el("div"); c.appendChild(el("b", null, x[0])); c.appendChild(el("span", null, x[1])); t.appendChild(c); });
      box.appendChild(t);
    }

    if (o.moduller.length) {
      var tb = el("table", "hmod"), h = el("tr");
      ["Uygulama", "Gün", "Yaptığı", "Süre"].forEach(function (x, i) { h.appendChild(el("th", i ? "n" : null, x)); });
      tb.appendChild(h);
      o.moduller.forEach(function (m) {
        var tr = el("tr");
        tr.appendChild(el("td", null, m.ad));
        tr.appendChild(el("td", "n", String(m.gun)));
        tr.appendChild(el("td", "n", m.birim === "soru" ? (m.soru ? m.soru + " soru" : m.oturum + " set") : m.oturum + " " + m.birim));
        tr.appendChild(el("td", "n", m.sn ? mins(m.sn) : "-"));
        tb.appendChild(tr);
      });
      box.appendChild(tb);
    }

    var k = o.kelime, kp = [];
    if (k.yeni) kp.push(k.yeni + " yeni kelimeyle tanıştı");
    if (k.ogrenilen) kp.push(k.ogrenilen + " kelimeyi öğrendi (Jüpiter yörüngesi)");
    if (k.novaEklenen) kp.push("Nova'dan tekrara " + k.novaEklenen + " kelime eklendi");
    if (kp.length) { var kpp = el("p", "hsatir"); kpp.appendChild(el("b", null, "Kelime Kâşifi: ")); kpp.appendChild(document.createTextNode(kp.join(" · "))); box.appendChild(kpp); }

    if (o.zorlanan.length) {
      box.appendChild(el("h3", "hbas", "En sık zorlandıkları (Nova analizleri)"));
      var cp = el("div", "cipler");
      o.zorlanan.forEach(function (x) { cp.appendChild(el("span", "cip", x.metin + (x.sayi > 1 ? " ×" + x.sayi : ""))); });
      box.appendChild(cp);
    }

    if (o.kiyas.length) {
      box.appendChild(el("h3", "hbas", o.buHafta ? "Geçen haftayla" : "Bir önceki haftayla"));
      var ul = el("ul", "hkiyas");
      o.kiyas.forEach(function (x) {
        var li = el("li"), fark = x.bu - x.onceki;
        li.appendChild(el("span", null, x.ad));
        var v = el("b", null, x.bu + " " + x.birim);
        li.appendChild(v);
        li.appendChild(el("small", fark > 0 ? "up" : fark < 0 ? "down" : "same", (fark > 0 ? "▲ " : fark < 0 ? "▼ " : "= ") + "önce " + x.onceki));
        ul.appendChild(li);
      });
      box.appendChild(ul);
      if (o.buHafta) box.appendChild(el("p", "muted small", "Hafta sürüyor; kıyas geçen haftanın tamamıyla."));
    }
  }
  $("haftaBu").addEventListener("click", function () { haftaGeri = 0; renderHafta(); });
  $("haftaGecen").addEventListener("click", function () { haftaGeri = 1; renderHafta(); });

  /* Kelime Kâşifi seviye ilerlemesi (CEFR-J): A1, A2, B1 için öğrenilen / toplam */
  function renderSeviye(data) {
    var H = window.GulceHafta, sec = $("seviyeKart");
    loadBank().then(function (bank) {
      /* kilitli ders kelimeleri (bitmemiş dersin "nova-ders" grubu) sayılmaz */
      if (bank && window.GulceDersler) bank = window.GulceDersler.kelimeKilidi(bank, data["gulce.dersler"]);
      else if (bank) bank = { groups: (bank.groups || []).filter(function (g) { return g.source !== "nova-ders"; }) };
      var list = bank && H ? H.seviyeIlerlemesi(bank, ((data["gulce.kelime"] || {}).words)) : [];
      var box = $("seviye"); box.textContent = "";
      sec.hidden = !list.length;
      list.forEach(function (x) {
        var row = el("div", "lvl"), p = x.toplam ? Math.round(100 * x.ogrenilen / x.toplam) : 0;
        row.appendChild(el("b", null, x.seviye));
        var bar = el("div", "lbar"); bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-label", x.seviye + " öğrenilen kelime"); bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", String(x.toplam)); bar.setAttribute("aria-valuenow", String(x.ogrenilen));
        var fill = el("i"); fill.style.width = p + "%"; bar.appendChild(fill);
        row.appendChild(bar);
        row.appendChild(el("span", null, x.ogrenilen + " / " + x.toplam));
        box.appendChild(row);
      });
    });
  }

  function render(data) {
    renderHafta(data);
    renderSeviye(data);
    renderOkuma(data["gulce.okuma"]);
    renderSes(data["gulce.ses"]);
    renderKonusma(data["gulce.konusma"], data["gulce.nova"]);
    renderDersler(data["gulce.dersler"], data["gulce.nova"]);
    var all = [];
    KEYS.forEach(function (k) { all = all.concat(sessionsOf(k, data[k])); });
    var days = dayList();
    renderDays(all);
    summary($("today"), all, [G.today()]);
    summary($("week"), all, days);
    renderRecent(all);
    /* ders adları dersler.json'dan gelince son çalışmalar yeniden (ders kimliği yerine başlık) */
    loadDersler().then(function () {
      var all2 = []; KEYS.forEach(function (k) { all2 = all2.concat(sessionsOf(k, data[k])); }); renderRecent(all2);
    });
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
  sureYukle();
  /* Bu cihazdaki uygulama sürümü (servis çalışanının önbellek adı, ör. gulce-v24): tablette eski sürüm kaldı mı görmek için */
  try {
    if (window.caches && caches.keys) caches.keys().then(function (ks) {
      var v = ks.filter(function (k) { return /^gulce-v\d+$/.test(k); }).sort(function (a, b) { return +b.slice(7) - +a.slice(7); })[0];
      $("surum").textContent = "Bu cihazdaki uygulama sürümü: " + (v || "henüz önbellek yok");
    }).catch(function () {});
  } catch (e) {}
  G.registerSW("../sw.js");
})();
