/* Gülce Hub konuşma antrenmanı: Gemini Live için kısa ömürlü token (ephemeral token) veren Cloudflare Worker.
   - API anahtarı yalnız Worker'ın gizli değişkeninde (GEMINI_API_KEY); sayfaya hiç gitmez.
   - Token yalnız Gülce Hub'a giriş yapmış iki hesaba verilir: istek Firebase ID token'ı taşır
     (Authorization: Bearer <idToken>), imza Google'ın securetoken anahtarlarıyla doğrulanır.
   - Token tek kullanımlık; oturum 1 dakika içinde başlamalı, en çok 30 dakika sürer. Yalnız model kilitli
     (fieldMask "model"); sistem talimatı ve diğer ayarlar sayfanın setup mesajından gelir.
   Yayın: konusma-worker/ içinde `wrangler deploy` (README'de). */

const PROJE = "project-9d70f88b-8cf8-4430-aa4";
const IZINLI = ["gulce.evren@example.com", "gulce.veli@example.com"];
const MODEL = "models/gemini-4-live";
const ORIGINS = ["https://uniq-native.github.io"];
const JWK_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

function izinliOrigin(o) {
  return !!o && (ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o));
}
function cors(origin) {
  const h = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "600", Vary: "Origin" };
  if (izinliOrigin(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
function json(body, status, origin) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors(origin) } });
}

function b64url(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

let jwkCache = { at: 0, keys: null };
async function googleKeys() {
  if (jwkCache.keys && Date.now() - jwkCache.at < 3600e3) return jwkCache.keys;
  const r = await fetch(JWK_URL, { cf: { cacheTtl: 3600 } });
  if (!r.ok) throw new Error("jwk");
  jwkCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  return jwkCache.keys;
}

/* Firebase ID token doğrulama (https://firebase.google.com/docs/auth/admin/verify-id-tokens kuralları) */
async function firebaseKullanici(idToken) {
  const parca = String(idToken || "").split(".");
  if (parca.length !== 3) return null;
  const head = JSON.parse(new TextDecoder().decode(b64url(parca[0])));
  const p = JSON.parse(new TextDecoder().decode(b64url(parca[1])));
  if (head.alg !== "RS256" || !head.kid) return null;
  const jwk = (await googleKeys()).find((k) => k.kid === head.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(parca[2]), new TextEncoder().encode(parca[0] + "." + parca[1]));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (p.aud !== PROJE || p.iss !== "https://securetoken.google.com/" + PROJE) return null;
  if (!(p.exp > now) || !(p.iat <= now + 60) || !(p.auth_time <= now + 60) || !p.sub) return null;
  if (!IZINLI.includes(String(p.email || "").toLowerCase())) return null;
  return { uid: p.sub, email: p.email };
}

async function geminiToken(env) {
  const now = Date.now();
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      uses: 1,
      expireTime: new Date(now + 30 * 60e3).toISOString(),
      newSessionExpireTime: new Date(now + 60e3).toISOString(),
      bidiGenerateContentSetup: { model: MODEL },
      /* Yalnız model kilitli. fieldMask boşken Google sayfanın setup'ını (sistem talimatı,
         sessionResumption, ses algılama) tümüyle yok sayıp yalnız buradakini kullanıyor. */
      fieldMask: "model",
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.name) throw new Error("gemini " + r.status + " " + ((j.error && j.error.status) || ""));
  return { token: j.name, model: MODEL, expireTime: j.expireTime || null };
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    if (url.pathname === "/saglik") return json({ ok: true, anahtar: !!env.GEMINI_API_KEY }, 200, origin);
    if (url.pathname !== "/token" || req.method !== "POST") return json({ hata: "yok" }, 404, origin);
    if (origin && !izinliOrigin(origin)) return json({ hata: "origin" }, 403, origin);
    if (!env.GEMINI_API_KEY) return json({ hata: "anahtar-yok" }, 503, origin);

    const m = /^Bearer\s+(.+)$/.exec(req.headers.get("Authorization") || "");
    let kim = null;
    try { kim = m ? await firebaseKullanici(m[1]) : null; } catch (e) { kim = null; }
    if (!kim) return json({ hata: "giris" }, 401, origin);

    try {
      return json(await geminiToken(env), 200, origin);
    } catch (e) {
      console.log("token hatası", String(e && e.message));
      return json({ hata: "gemini" }, 502, origin);
    }
  },
};
