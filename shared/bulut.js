/* Gülce Hub bulut kaydı: açılış şifresi + Firestore eşitleme.
   Firebase SDK kullanılmaz; Auth ve Firestore'un REST API'leri doğrudan çağrılır
   (dosya küçük kalır, internet yokken sayfa yine açılır).

   - Ayar shared/bulut-ayar.js'te (window.GULCE_BULUT). Ayar yoksa bu dosya hiçbir şey yapmaz.
   - Şifre: ekranda girilen kod, sabit bir Firebase hesabına (ayardaki email) bağlanır.
     Firebase parolası kodun kendisi değil, koddan türetilen uzun bir dizedir (SHA-256),
     kod repoda yazmaz. Hesap ilk girişte, kod iki kez yazılınca açılır.
   - Cihaz profili: "gulce" (varsayılan) ya da "veli". Veli cihazında modüller ayrı
     anahtarlara (.veli eki) yazar ve buluta hiçbir şey göndermez; Gülce'nin verisine karışmaz.
   - Eşitleme yalnız Gülce profilinde ve "gulce.<ad>" biçimindeki anahtarlarda çalışır
     (isimli kayıtlar "gulce.stats.mira" ve iç anahtarlar "gulce.bulut.*" dışarıda kalır).
     Her anahtar Firestore'da kullanicilar/{uid}/gulce/{anahtar} belgesidir: {json, guncel, cihaz}.
     Yerelde her anahtarın son değişiklik zamanı tutulur; yeni olan kazanır.
   Tarayıcıda window.GulceBulut, Node'da module.exports (scripts/test-bulut.mjs). */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GulceBulut = api;
})(typeof self !== "undefined" ? self : this, function (root) {
  "use strict";

  var SYNC_RE = /^gulce\.[A-Za-z0-9]+$/;
  var K_OTURUM = "gulce.bulut.oturum", K_CIHAZ = "gulce.bulut.cihaz", K_META = "gulce.bulut.meta",
      K_KIRLI = "gulce.bulut.kirli", K_SON = "gulce.bulut.son";

  /* ---------------- saf mantık (testli) ---------------- */

  function syncable(k) { return SYNC_RE.test(k); }

  /* Koddan Firebase parolası: "gulce-evren|v1|<kod>" SHA-256, onaltılık. */
  function derivePassword(code, subtle) {
    var data = new TextEncoder().encode("gulce-evren|v1|" + String(code));
    return subtle.digest("SHA-256", data).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join("");
    });
  }

  /* Yerel ve uzak durumu karşılaştırıp ne yapılacağını söyler.
     local:  { anahtar: ham JSON metni }        (yalnız eşitlenebilir anahtarlar)
     meta:   { anahtar: son değişiklik ms }     (eşitleme açıldıktan sonraki değişiklikler)
     remote: { anahtar: {json, guncel} }
     Dönüş:  { adopt: [anahtar], push: [anahtar], backup: [anahtar] }
     - Uzakta var, yerelde yok: al.
     - İkisinde de var, yerel zamanı yok (eşitlemeden önceki kayıt): daha uzun olan kazanır
       (daha çok ilerleme), kaybeden yerel kopya yedeklenir.
     - İkisinin de zamanı var: yeni olan kazanır.
     - Yerelde var, uzakta yok: gönder. */
  function plan(local, meta, remote) {
    var adopt = [], push = [], backup = [];
    Object.keys(remote).forEach(function (k) {
      if (!syncable(k)) return;
      var r = remote[k], raw = local[k], lm = meta[k] || 0;
      if (raw == null) { adopt.push(k); return; }
      if (raw === r.json) return;
      if (!lm) {
        if (r.json.length >= raw.length) { backup.push(k); adopt.push(k); } else push.push(k);
        return;
      }
      if (lm > r.guncel) push.push(k);
      else if (lm < r.guncel) adopt.push(k);
    });
    Object.keys(local).forEach(function (k) {
      if (syncable(k) && local[k] != null && !remote[k]) push.push(k);
    });
    return { adopt: adopt, push: push, backup: backup };
  }

  /* Firestore REST belge biçimi */
  function toFields(raw, guncel, cihaz) {
    return { json: { stringValue: raw }, guncel: { integerValue: String(guncel) }, cihaz: { stringValue: cihaz || "" } };
  }
  function fromDoc(doc) {
    var f = (doc && doc.fields) || {}, name = String(doc && doc.name || "");
    return {
      key: name.slice(name.lastIndexOf("/") + 1),
      json: f.json && typeof f.json.stringValue === "string" ? f.json.stringValue : null,
      guncel: f.guncel ? Number(f.guncel.integerValue || 0) : 0
    };
  }

  var api = { syncable: syncable, derivePassword: derivePassword, plan: plan, toFields: toFields, fromDoc: fromDoc };
  if (typeof window === "undefined" || typeof document === "undefined") return api;

  /* ---------------- tarayıcı ---------------- */

  var AYAR = root.GULCE_BULUT || null;
  var enabled = !!(AYAR && AYAR.apiKey && AYAR.projectId && AYAR.email);
  var LS = (function () { try { var s = root.localStorage; s.setItem("gulce.bulut.t", "1"); s.removeItem("gulce.bulut.t"); return s; } catch (e) { return null; } })();
  function lget(k, d) { if (!LS) return d; try { var v = LS.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lset(k, v) { if (!LS) return; try { if (v == null) LS.removeItem(k); else LS.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function profile() { return lget(K_CIHAZ, "gulce") === "veli" ? "veli" : "gulce"; }
  function session() { var s = lget(K_OTURUM, null); return s && s.refreshToken && s.uid ? s : null; }
  function active() { return enabled && profile() === "gulce" && !!session(); }

  var AUTH = "https://identitytoolkit.googleapis.com/v1/accounts:";
  var TOKEN = "https://securetoken.googleapis.com/v1/token?key=";
  function docsBase() { return "https://firestore.googleapis.com/v1/projects/" + AYAR.projectId + "/databases/(default)/documents"; }
  function colPath(uid) { return "projects/" + AYAR.projectId + "/databases/(default)/documents/kullanicilar/" + uid + "/gulce"; }

  function errCode(j) { var m = j && j.error && j.error.message; return m ? String(m).split(" ")[0] : "HATA"; }
  function postJSON(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(errCode(j)); e.code = errCode(j); throw e; } return j; }); });
  }
  function saveSession(uid, idToken, refreshToken, expiresIn) {
    lset(K_OTURUM, { uid: uid, idToken: idToken, refreshToken: refreshToken, exp: Date.now() + (Number(expiresIn) || 3600) * 1000 });
  }

  /* Geçerli idToken; süresi dolmuşsa yeniler. Oturum geçersizse kapatır. */
  var refreshing = null;
  function token() {
    var s = session();
    if (!s) return Promise.reject(new Error("OTURUM_YOK"));
    if (s.idToken && s.exp > Date.now() + 60000) return Promise.resolve(s);
    if (refreshing) return refreshing;
    refreshing = fetch(TOKEN + encodeURIComponent(AYAR.apiKey), {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=refresh_token&refresh_token=" + encodeURIComponent(s.refreshToken)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          var c = errCode(j);
          if (/TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN|INVALID_GRANT_TYPE/.test(c)) lset(K_OTURUM, null);
          throw new Error(c);
        }
        saveSession(j.user_id, j.id_token, j.refresh_token, j.expires_in);
        return session();
      });
    });
    refreshing.then(function () { refreshing = null; }, function () { refreshing = null; });
    return refreshing;
  }

  /* Giriş. Hesap yoksa (ilk kurulum) create true ile açılır.
     Dönüş: "ok" | "yanlis" | "ilk" (kodu tekrar iste) | "cok" (çok deneme) | "ag" (internet yok) */
  function login(code, create) {
    if (!enabled) return Promise.resolve("ag");
    if (!root.crypto || !root.crypto.subtle) return Promise.resolve("ag");
    return derivePassword(code, root.crypto.subtle).then(function (pw) {
      var body = { email: AYAR.email, password: pw, returnSecureToken: true };
      var key = "?key=" + encodeURIComponent(AYAR.apiKey);
      var done = function (j) { saveSession(j.localId, j.idToken, j.refreshToken, j.expiresIn); return "ok"; };
      if (create) {
        return postJSON(AUTH + "signUp" + key, body).then(done, function (e) {
          return e.code === "EMAIL_EXISTS" || /OPERATION_NOT_ALLOWED|ADMIN_ONLY/.test(e.code) ? "yanlis" : failure(e);
        });
      }
      return postJSON(AUTH + "signInWithPassword" + key, body).then(done, function (e) {
        if (e.code === "EMAIL_NOT_FOUND") return "ilk";
        /* E-posta koruması açık projelerde "hesap yok" ile "parola yanlış" aynı koddur:
           kod bir kez daha istenir, hesap açılmaya çalışılır; hesap varsa "yanlış" denir. */
        if (e.code === "INVALID_LOGIN_CREDENTIALS") return "ilk";
        if (e.code === "INVALID_PASSWORD") return "yanlis";
        return failure(e);
      });
    }).catch(failure);
    function failure(e) {
      if (e && /TOO_MANY_ATTEMPTS/.test(e.code || e.message)) return "cok";
      if (e && e.code && e.code !== "HATA") return "yanlis";
      return "ag";
    }
  }

  /* ---------------- eşitleme ---------------- */

  function listRemote() {
    return token().then(function (s) {
      var out = {};
      function page(tok) {
        var url = docsBase() + "/kullanicilar/" + s.uid + "/gulce?pageSize=300" + (tok ? "&pageToken=" + encodeURIComponent(tok) : "");
        return fetch(url, { headers: { Authorization: "Bearer " + s.idToken } })
          .then(function (r) { if (!r.ok) throw new Error("LISTE_" + r.status); return r.json(); })
          .then(function (j) {
            (j.documents || []).forEach(function (d) { var x = fromDoc(d); if (x.key && x.json != null) out[x.key] = x; });
            return j.nextPageToken ? page(j.nextPageToken) : out;
          });
      }
      return page(null);
    });
  }

  function commit(keys, keepalive) {
    if (!keys.length) return Promise.resolve();
    return token().then(function (s) {
      var meta = lget(K_META, {}), writes = [], sent = {};
      keys.forEach(function (k) {
        var raw = LS.getItem(k); if (raw == null) return;
        var t = meta[k] || Date.now(); meta[k] = t; sent[k] = t;
        writes.push({ update: { name: colPath(s.uid) + "/" + k, fields: toFields(raw, t, navigator.userAgent.slice(0, 80)) } });
      });
      lset(K_META, meta);
      if (!writes.length) return;
      return fetch(docsBase() + ":commit", {
        method: "POST", keepalive: !!keepalive,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + s.idToken },
        body: JSON.stringify({ writes: writes })
      }).then(function (r) {
        if (!r.ok) throw new Error("YAZMA_" + r.status);
        /* Gönderim sırasında yeniden değişmeyenler temizlenir */
        var kirli = lget(K_KIRLI, {}), m2 = lget(K_META, {});
        Object.keys(sent).forEach(function (k) { if (m2[k] === sent[k]) delete kirli[k]; });
        lset(K_KIRLI, kirli); lset(K_SON, Date.now());
      });
    });
  }

  var timer = null;
  function flush(keepalive) {
    clearTimeout(timer); timer = null;
    if (!active() || !LS) return Promise.resolve();
    return commit(Object.keys(lget(K_KIRLI, {})), keepalive).catch(function () {});
  }

  /* Modüllerin store.set'i her değişiklikte çağırır (anahtar, ad eki dahil). */
  function changed(k) {
    if (!active() || !syncable(k) || !LS) return;
    var meta = lget(K_META, {}), kirli = lget(K_KIRLI, {});
    meta[k] = Date.now(); kirli[k] = 1;
    lset(K_META, meta); lset(K_KIRLI, kirli);
    clearTimeout(timer); timer = setTimeout(flush, 2000);
  }

  /* Açılışta: uzaktakini çek, yeni olanı al, yereldekini gönder.
     Dönüş: yerelde değişen anahtarlar. */
  function sync() {
    if (!active() || !LS) return Promise.resolve([]);
    return listRemote().then(function (remote) {
      var local = {}, meta = lget(K_META, {});
      for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (syncable(k)) local[k] = LS.getItem(k); }
      var p = plan(local, meta, remote);
      p.backup.forEach(function (k) { try { LS.setItem("gulce.yedek." + k.slice(6), local[k]); } catch (e) {} });
      p.adopt.forEach(function (k) {
        try { LS.setItem(k, remote[k].json); } catch (e) {}
        meta[k] = remote[k].guncel;
      });
      lset(K_META, meta);
      var kirli = lget(K_KIRLI, {});
      p.push.forEach(function (k) { kirli[k] = 1; });
      lset(K_KIRLI, kirli);
      return flush().then(function () { lset(K_SON, Date.now()); return p.adopt; });
    });
  }

  /* Veli ekranı için: Gülce'nin buluttaki kayıtları {anahtar: nesne}, guncel en yeni zaman */
  function readCloud() {
    return listRemote().then(function (remote) {
      var data = {}, newest = 0;
      Object.keys(remote).forEach(function (k) {
        try { data[k] = JSON.parse(remote[k].json); } catch (e) {}
        if (remote[k].guncel > newest) newest = remote[k].guncel;
      });
      return { data: data, guncel: newest };
    });
  }

  /* ---------------- şifre ekranı ---------------- */

  var CSS = "" +
    "#gb-gate{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;" +
    "background:radial-gradient(1.5px 1.5px at 14% 22%,#fff 50%,transparent 51%),radial-gradient(1px 1px at 72% 14%,#cfd6ff 50%,transparent 51%)," +
    "radial-gradient(1.5px 1.5px at 86% 70%,#ffe9a8 50%,transparent 51%),radial-gradient(60% 50% at 100% 100%,rgba(155,140,255,.2) 0%,transparent 70%)," +
    "linear-gradient(180deg,#0E1433 0%,#0A0F24 70%);color:#EEF1FF;font-family:'Avenir Next',Avenir,'Segoe UI',Roboto,sans-serif;-webkit-tap-highlight-color:transparent}" +
    "#gb-gate .gb-box{width:min(380px,100%);text-align:center}" +
    "#gb-gate .gb-planet{width:84px;height:84px;margin:0 auto 14px;border-radius:50%;background:radial-gradient(circle at 34% 30%,#FFE9A8,#FFD166 45%,#C99A2E);" +
    "box-shadow:0 0 0 7px rgba(155,140,255,.35),0 10px 40px rgba(255,209,102,.3)}" +
    "#gb-gate h1{margin:0 0 4px;font-size:26px;font-weight:800}" +
    "#gb-gate .gb-sub{color:#A3AACD;margin:0 0 18px;min-height:22px;font-size:16px}" +
    "#gb-gate .gb-sub.err{color:#FF8A6B;font-weight:700}" +
    "#gb-gate .gb-dots{display:flex;gap:12px;justify-content:center;margin-bottom:20px;min-height:20px}" +
    "#gb-gate .gb-dots i{width:18px;height:18px;border-radius:50%;border:2px solid #6A7299}" +
    "#gb-gate .gb-dots i.on{background:#A8E86A;border-color:#A8E86A;box-shadow:0 0 12px rgba(168,232,106,.6)}" +
    "#gb-gate .gb-pad{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}" +
    "#gb-gate button{font:inherit;color:inherit;border:0;cursor:pointer}" +
    "#gb-gate .gb-k{height:64px;border-radius:16px;font-size:26px;font-weight:800;background:#27305C;box-shadow:inset 0 1px 0 #343F73,0 4px 0 #070B1C}" +
    "#gb-gate .gb-k:active{transform:translateY(3px);box-shadow:inset 0 1px 0 #343F73,0 1px 0 #070B1C}" +
    "#gb-gate .gb-k.gb-go{background:#FFD166;color:#2A1E00;box-shadow:inset 0 1px 0 #FFF1C2,0 4px 0 #C99A2E;font-size:20px}" +
    "#gb-gate .gb-k[disabled]{opacity:.5}" +
    "#gb-gate .gb-who{margin-top:22px;display:inline-flex;border:1px solid #2E3866;border-radius:999px;padding:4px;gap:4px}" +
    "#gb-gate .gb-who button{padding:8px 16px;border-radius:999px;font-size:14px;font-weight:700;background:transparent;color:#A3AACD}" +
    "#gb-gate .gb-who button.on{background:#6FC8FF;color:#0A0F24}" +
    "#gb-gate .gb-note{color:#6A7299;font-size:13px;margin-top:10px;min-height:18px}";

  function gate() {
    var who = "gulce", code = "", firstCode = null, busy = false;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    var g = document.createElement("div"); g.id = "gb-gate"; g.setAttribute("role", "dialog"); g.setAttribute("aria-label", "Giriş");
    g.innerHTML = '<div class="gb-box"><div class="gb-planet" aria-hidden="true"></div><h1>Gülce Hub</h1>' +
      '<p class="gb-sub" id="gb-sub">Şifreni gir</p><div class="gb-dots" id="gb-dots"></div><div class="gb-pad" id="gb-pad"></div>' +
      '<div class="gb-who" id="gb-who"><button type="button" data-w="gulce" class="on">Gülce</button><button type="button" data-w="veli">Veli</button></div>' +
      '<div class="gb-note" id="gb-note"></div></div>';
    document.body.appendChild(g);
    document.documentElement.style.overflow = "hidden";
    var $ = function (id) { return document.getElementById(id); };
    var pad = $("gb-pad");
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "sil", "0", "gir"].forEach(function (k) {
      var b = document.createElement("button"); b.type = "button"; b.className = "gb-k" + (k === "gir" ? " gb-go" : "");
      b.textContent = k === "sil" ? "⌫" : k === "gir" ? "Gir" : k; b.setAttribute("aria-label", k === "sil" ? "Sil" : k === "gir" ? "Gir" : k);
      b.onclick = function () { press(k); }; pad.appendChild(b);
    });
    Array.prototype.forEach.call($("gb-who").children, function (b) {
      b.onclick = function () {
        who = b.getAttribute("data-w");
        Array.prototype.forEach.call($("gb-who").children, function (x) { x.classList.toggle("on", x === b); });
        $("gb-note").textContent = who === "veli" ? "Veli cihazı: denemeler Gülce'nin kaydına karışmaz." : "";
      };
    });
    addEventListener("keydown", function (e) {
      if (!document.getElementById("gb-gate")) return;
      if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === "Backspace") press("sil"); else if (e.key === "Enter") press("gir");
    });
    function dots() {
      var d = $("gb-dots"); d.textContent = "";
      for (var i = 0; i < Math.max(4, code.length); i++) { var x = document.createElement("i"); if (i < code.length) x.className = "on"; d.appendChild(x); }
    }
    function say(t, err) { var s = $("gb-sub"); s.textContent = t; s.classList.toggle("err", !!err); }
    function press(k) {
      if (busy) return;
      if (k === "sil") { code = code.slice(0, -1); dots(); return; }
      if (k === "gir") { submit(); return; }
      if (code.length < 8) { code += k; dots(); }
    }
    function submit() {
      if (code.length < 4) { say("Şifre en az 4 rakam", true); return; }
      var c = code; busy = true; say("Bağlanıyor…");
      var create = firstCode !== null;
      if (create && c !== firstCode) { busy = false; firstCode = null; code = ""; dots(); say("İki şifre aynı değil, baştan gir", true); return; }
      login(c, create).then(function (res) {
        busy = false; code = ""; dots();
        if (res === "ok") {
          lset(K_CIHAZ, who);
          say("Hoş geldin!");
          var go = function () { location.reload(); };
          if (who === "gulce") sync().then(go, go); else go();
          busy = true;
        } else if (res === "ilk" && !create) {
          firstCode = c; say("Şifreyi bir kez daha gir");
        } else if (res === "cok") { firstCode = null; say("Çok deneme oldu, biraz sonra tekrar dene", true); }
        else if (res === "ag") { firstCode = null; say("İnternete bağlanıp tekrar dene", true); }
        else { firstCode = null; say("Şifre yanlış", true); }
      });
    }
    dots();
  }

  /* ---------------- başlangıç ---------------- */

  if (enabled) {
    var start = function () {
      if (!session()) { gate(); return; }
      if (profile() !== "gulce") return;
      sync().then(function (changedKeys) {
        if (!changedKeys.length) return;
        /* Başka cihazdaki yeni ilerleme geldi: sayfa güncel veriyle açılsın (döngüye girmeden) */
        var last = 0; try { last = Number(sessionStorage.getItem("gulce.bulut.yenile") || 0); } catch (e) {}
        if (Date.now() - last < 15000) return;
        try { sessionStorage.setItem("gulce.bulut.yenile", String(Date.now())); } catch (e) {}
        location.reload();
      }).catch(function () {});
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
    addEventListener("online", function () { flush(); });
    addEventListener("pagehide", function () { flush(true); });
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(true); });
  }

  api.enabled = enabled;
  api.profile = profile;
  api.session = session;
  api.changed = changed;
  api.sync = sync;
  api.flush = flush;
  api.readCloud = readCloud;
  api.lastSync = function () { return lget(K_SON, 0); };
  return api;
});
