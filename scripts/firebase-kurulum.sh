#!/usr/bin/env bash
# Gülce Hub için ayrı Firebase projesi kurar ve shared/bulut-ayar.js dosyasını doldurur.
# Uniq ve Bilbil projelerine dokunmaz.
#
# Kullanım (repo kökünden, firebase CLI'ın giriş yapılmış olduğu makinede):
#   bash scripts/firebase-kurulum.sh [proje-id]
# proje-id verilmezse "gulce-evren" denenir (Firebase proje kimlikleri herkese ortaktır; alınmışsa
# "gulce-evren-hub" gibi başka bir kimlikle tekrar çalıştırın). Var olan bir projeyle de çalışır:
# proje zaten varsa oluşturma adımı atlanır.
#
# Yaptıkları:
#   1. Firebase projesi (yoksa)            4. E-posta/parola girişini açar (gcloud varsa)
#   2. Web uygulaması ve apiKey            5. firestore.rules yayını
#   3. Firestore veritabanı, europe-west1  6. shared/bulut-ayar.js
# Sonrasında değişen dosya yalnız shared/bulut-ayar.js'tir: dal + PR ile main'e alınır.
set -euo pipefail

ID="${1:-gulce-evren}"
EMAIL="gulce.evren@example.com"
VELI_EMAIL="gulce.veli@example.com"
LOCATION="europe-west1"
cd "$(dirname "$0")/.."

command -v firebase >/dev/null || { echo "firebase CLI bulunamadı (npm i -g firebase-tools)"; exit 1; }
command -v node >/dev/null || { echo "node bulunamadı"; exit 1; }

echo "== 1. Proje: $ID"
if firebase projects:list --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s).result||[];process.exit(r.some(p=>p.projectId===process.argv[1])?0:1)})' "$ID"; then
  echo "   proje zaten var, kullanılıyor"
else
  if ! firebase projects:create "$ID" --display-name "Gulce Hub"; then
    echo
    echo "Proje açılamadı. Olası nedenler: kimlik alınmış (başka kimlikle tekrar çalıştırın) ya da"
    echo "Google Cloud proje kotası dolu (kullanılmayan bir projeyi silmek ya da kota artışı istemek gerekir)."
    exit 1
  fi
fi

echo "== 2. Web uygulaması"
APP_ID="$(firebase apps:list WEB --project "$ID" --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=(JSON.parse(s).result||[]);process.stdout.write(r.length?r[0].appId:"")})')"
if [ -z "$APP_ID" ]; then
  firebase apps:create WEB "Gulce Hub" --project "$ID" >/dev/null
  APP_ID="$(firebase apps:list WEB --project "$ID" --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=(JSON.parse(s).result||[]);process.stdout.write(r.length?r[0].appId:"")})')"
fi
[ -n "$APP_ID" ] || { echo "Web uygulaması bulunamadı"; exit 1; }
API_KEY="$(firebase apps:sdkconfig WEB "$APP_ID" --project "$ID" --json | node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
  const j=JSON.parse(s), r=j.result||{};
  let c=r.sdkConfig||null;
  if(!c&&r.fileContents){const m=/"?apiKey"?\s*:\s*"([^"]+)"/.exec(r.fileContents); c=m?{apiKey:m[1]}:null;}
  process.stdout.write(c&&c.apiKey?c.apiKey:"");
})')"
[ -n "$API_KEY" ] || { echo "apiKey okunamadı"; exit 1; }
echo "   uygulama $APP_ID"

echo "== 3. Firestore ($LOCATION)"
if firebase firestore:databases:list --project "$ID" 2>/dev/null | grep -q "(default)"; then
  echo "   veritabanı zaten var"
else
  firebase firestore:databases:create "(default)" --location "$LOCATION" --project "$ID" || echo "   (oluşturulamadı; zaten varsa sorun yok)"
fi

echo "== 4. E-posta/parola girişi"
AUTH_OK=0
if command -v gcloud >/dev/null && TOKEN="$(gcloud auth print-access-token 2>/dev/null)"; then
  gcloud services enable identitytoolkit.googleapis.com --project "$ID" >/dev/null 2>&1 || true
  if curl -sf -X PATCH \
      -H "Authorization: Bearer $TOKEN" -H "X-Goog-User-Project: $ID" -H "Content-Type: application/json" \
      "https://identitytoolkit.googleapis.com/admin/v2/projects/$ID/config?updateMask=signIn.email.enabled,signIn.email.passwordRequired" \
      -d '{"signIn":{"email":{"enabled":true,"passwordRequired":true}}}' >/dev/null; then
    AUTH_OK=1; echo "   açıldı"
  fi
fi
if [ "$AUTH_OK" = 0 ]; then
  echo "   OTOMATİK AÇILAMADI. Firebase konsolunda: Authentication > Başlayın > E-posta/Şifre > Etkinleştir"
  echo "   https://console.firebase.google.com/project/$ID/authentication/providers"
fi

echo "== 5. Firestore kuralları"
firebase deploy --only firestore:rules --project "$ID"

echo "== 6. shared/bulut-ayar.js"
cat > shared/bulut-ayar.js <<EOF2
/* Gülce Hub bulut ayarı (Firebase web uygulaması yapılandırması), scripts/firebase-kurulum.sh yazdı.
   null yapılırsa bulut kapanır: şifre ekranı çıkmaz, ilerleme yalnız cihazda kalır.
   apiKey gizli değildir (Firebase web anahtarı); veriyi firestore.rules korur. */
window.GULCE_BULUT = {
  apiKey: "$API_KEY",
  projectId: "$ID",
  email: "$EMAIL",
  veliEmail: "$VELI_EMAIL"
};
EOF2
echo
echo "Tamam. Sıradaki: shared/bulut-ayar.js için dal + PR (CI yeşilse merge)."
[ "$AUTH_OK" = 1 ] || echo "Unutmayın: e-posta/parola girişi konsoldan açılmalı (adım 4)."
