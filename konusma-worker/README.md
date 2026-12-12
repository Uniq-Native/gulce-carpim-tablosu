# gulce-konusma (Cloudflare Worker)

Konuşma antrenmanı için Gemini Live kısa ömürlü token'ı (ephemeral token) verir. API anahtarı sayfaya hiç gitmez.

- Adres: https://gulce-konusma.erkayaemre.workers.dev
- `POST /token`, başlık `Authorization: Bearer <Firebase ID token>`: yalnız Gülce ve veli hesabına (`src/index.js` `IZINLI`) tek kullanımlık token döner: `{token, model, expireTime}`. Oturum 1 dakika içinde başlamalı, en çok 30 dakika. Yalnız model (`gemini-4-live`) kilitli: `fieldMask: "model"`. Maske boş bırakılırsa Google sayfanın setup mesajını (sistem talimatı, oturum devamı) yok sayar (12 Ara 2026 denemesi).
- `GET /saglik`: `{ok, anahtar}` (anahtar yüklü mü).
- İzinli kaynaklar: `https://uniq-native.github.io`, yerelde `localhost` / `127.0.0.1`.

## Gizli değişken

`GEMINI_API_KEY`: Gulce Evren GCP projesindeki (`project-9d70f88b-8cf8-4430-aa4`) "gulce-konusma (Gemini Live, Worker)" anahtarı. Anahtar yalnız Gemini API ile sınırlı, ücretsiz katmanda. Repoda, sohbette ya da notta yazmaz. Yenilemek için:

    gcloud services api-keys create --project=project-9d70f88b-8cf8-4430-aa4 --display-name="gulce-konusma (Gemini Live, Worker)" --api-target=service=generativelanguage.googleapis.com
    # çıkan keyString'i ekrana basmadan:
    wrangler secret put GEMINI_API_KEY

## Yayın

    cd konusma-worker && wrangler deploy
