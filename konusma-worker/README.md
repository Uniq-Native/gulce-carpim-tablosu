# gulce-konusma (Cloudflare Worker)

Konuşma Kapsülü'nün sunucu tarafı: Gemini Live kısa ömürlü token'ı (ephemeral token), günlük süre sınırı ve sohbet analizi. API anahtarı sayfaya hiç gitmez.

- Adres: https://gulce-konusma.erkayaemre.workers.dev
- Kod: `src/index.js` (uçlar, Firebase doğrulama, KV), `src/mantik.js` (saf mantık, Node'da test edilir), `src/analiz.js` (Gemini metin modeli çağrısı).
- Her uç (`/saglik` dışında) `Authorization: Bearer <Firebase ID token>` ister; yalnız Gülce ve veli hesabı geçer (`src/mantik.js` `IZINLI`). Rol e-postadan gelir: `gulce` ya da `veli`.
- İzinli kaynaklar: `https://uniq-native.github.io`, yerelde `localhost` / `127.0.0.1`.

## Uçlar

| Uç | Kim | Ne yapar |
|---|---|---|
| `POST /token` | iki hesap | Kalan süre varsa tek kullanımlık token: `{token, model, expireTime, kalanSn}`. Token ömrü **kalan süre + 1 dk** (en çok 30 dk): istemci kapatmasa da Gemini keser. Oturum 1 dk içinde başlamalı (`newSessionExpireTime`). Yalnız model (`gemini-4-live`) kilitli: `fieldMask: "model"`; maske boşken Google sayfanın setup mesajını (sistem talimatı, oturum devamı) yok sayar (12 Ara 2026 denemesi). Kalan yoksa **429** `{hata:"sinir", kalanSn:0}`. |
| `POST /sayac` | iki hesap | `{sn}`: bağlıyken dakikada bir, oturum sonunda artık saniyeler. O günün kullanılan saniyesine eklenir; tek istekte en çok **70 sn**, art arda yağdırılan istek son istekten bu yana geçeni (+10 sn) aşamaz. Yanıt `{sayilan, kullanilanSn, kalanSn}`. |
| `GET /durum` | iki hesap | `{gun, ben, gunlukDk, ekDk, gulce:{kullanilanSn, sinirSn, kalanSn}, veli:{…}}`. |
| `POST /ayar` | **yalnız veli** (diğerine 403) | `{gunlukDk}` (15/30/45/60/90) ya da `{bugunEkDk}` (5–60; bugüne eklenir, gün başına en çok 180). Yanıt `/durum` ile aynı. |
| `POST /analiz` | iki hesap | `{dokum:[{kim:"cocuk"\|"nova", metin}], sureSn, ad}`, en çok **40 KB** (üstü 413; çocuk hiç konuşmadıysa 400). Dökümü `gemini-3.5-flash-lite`'a (generateContent, `responseMimeType: application/json` + `responseSchema`) verir, sonucu denetleyip kısaltarak döner: `{analiz:{ozet, zorlandigi, hatalar, iyiKullandigi, tekrarKelimeleri, sonrakiSohbet, seviye}, model}`. **Döküm saklanmaz** (KV'ye de yazılmaz). Sesli okumada (Okuma köşesi) gövdeye `tur:"okuma"`, `hikaye`, `sayfalar:[{no, metin, oran, atlanan, yardim}]` eklenir: ayrı analiz talimatı ve şema; çıktıya ortak alanlara ek olarak `okuma:{akicilik, takildigi, veliOzeti}` gelir, yanıtta `tur`. `tur` yoksa sohbet analizi (eski sayfa). |
| `GET /saglik` | herkes | `{ok, anahtar, kv}`. |

Analiz modeli: `gemini-3.5-flash-lite`. Kaynak: https://ai.google.dev/gemini-api/docs/models (12 Ara 2026: "Stable", "fastest, most cost-effective 3.5 model"; sayfa yeni projeler için 2.5 Flash-Lite yerine bunu öneriyor) ve https://ai.google.dev/gemini-api/docs/pricing (ücretsiz katmanda var; ücretli: girdi $0,30, çıktı $2,50 / 1M token). Değiştirmek için `src/mantik.js` `ANALIZ_MODEL`.

## Süre ve KV

KV namespace **`GULCE_KONUSMA`** (id `a7ad49c0bdcf4a35a51ee9c728e2f47a`, `wrangler.toml`'da bağlı). Anahtarlar:

- `ayar` → `{"gunlukDk":30}` (yoksa 30 dk)
- `ek:<YYYY-MM-DD>` → o güne veli ek süresi (dk, yalnız Gülce'ye), 3 gün sonra silinir
- `kul:<gulce|veli>:<YYYY-MM-DD>` → o gün kullanılan saniye, 3 gün sonra silinir
- `son:<gulce|veli>` → son `/sayac` zamanı (ms)

Gün Europe/Istanbul saatine göredir. Gülce ve veli ayrı sayılır (velinin denemeleri Gülce'nin süresinden düşmez; ek süre yalnız Gülce'ye). KV son yazan kazanır; tek çocuk ve dakikada bir istekle yarış sorunu yok.

## Gizli değişken

`GEMINI_API_KEY`: Gulce Evren GCP projesindeki (`project-9d70f88b-8cf8-4430-aa4`) "gulce-konusma (Gemini Live, Worker)" anahtarı. Anahtar yalnız Gemini API ile sınırlı. Repoda, sohbette ya da notta yazmaz. Yenilemek için:

    gcloud services api-keys create --project=project-9d70f88b-8cf8-4430-aa4 --display-name="gulce-konusma (Gemini Live, Worker)" --api-target=service=generativelanguage.googleapis.com
    # çıkan keyString'i ekrana basmadan:
    wrangler secret put GEMINI_API_KEY

## Yerel deneme ve test kancası

    cd konusma-worker && wrangler dev --var YEREL_TEST:1

`YEREL_TEST` **yalnız** bu komut satırı değişkeniyle açılır (`wrangler.toml`'da yok, olmamalı) ve **yalnız istek adresi `localhost`/`127.0.0.1` iken** çalışır: o zaman `X-Test-Rol: gulce|veli` başlığı Firebase doğrulamasının yerine geçer. Canlıda adres workers.dev olduğu için değişken tanımlansa bile kanca açılmaz (`scripts/test-konusma-worker.mjs` denetler). Yerel KV `.wrangler/` altındadır (repoya girmez). Örnek:

    curl -X POST http://127.0.0.1:8787/sayac -H "X-Test-Rol: gulce" -d '{"sn":60}'

Testler: `node scripts/test-konusma-worker.mjs` (ağsız; sahte KV ve sahte Gemini). Gerçek Gemini denemesi: `GEMINI_API_KEY=… node scripts/gercek-deneme-nova.mjs analiz|canli|okuma`.

## Yayın

    cd konusma-worker && wrangler deploy

Yeni Worker eski sayfayla uyumludur (`/token` yanıtında `token` yine var; eski sayfa `/sayac` göndermediği için yalnız token ömrü sınırlanır). Sesli okuma: eski Worker `tur`/`sayfalar` alanlarını yok sayıp sohbet analizi döner; sayfa yine "Sesli okuma" olarak ve istemcinin hizalamasıyla kaydeder. Yeni Worker'a `tur`suz gelen eski sayfa isteği aynen sohbet analizi alır. Yeni sayfa eski Worker'la da açılır: `kalanSn` gelmezse eski 15 dk sınırıyla çalışır, sayaç/analiz uçlarının 404'ünü yok sayar.
