/* Sohbet, sesli okuma ve ders analizi: dökümü Gemini metin modeline (generateContent, JSON çıktı, responseSchema) verir.
   Worker (index.js) ve Node'daki gerçek deneme aynı işlevi kullanır; fetchFn testte değiştirilebilir. */
import { analizIstegi, yanitMetni, analizTemizle, ANALIZ_MODEL } from "./mantik.js";

export async function analizYap(apiKey, dokum, fetchFn = fetch) {
  const r = await fetchFn("https://generativelanguage.googleapis.com/v1beta/models/" + ANALIZ_MODEL + ":generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(analizIstegi(dokum)),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("analiz " + r.status + " " + ((j.error && j.error.status) || ""));
  let o = null;
  try { o = JSON.parse(yanitMetni(j)); } catch (e) { o = null; }
  const temiz = analizTemizle(o, dokum.tur, dokum);
  if (!temiz) throw new Error("analiz-bicim");
  return temiz;
}
