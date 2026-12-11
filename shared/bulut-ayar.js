/* Gülce Hub bulut ayarı (Firebase web uygulaması yapılandırması).
   null iken bulut kapalıdır: şifre ekranı çıkmaz, ilerleme yalnız bu cihazda kalır.
   scripts/firebase-kurulum.sh Firebase projesini açınca bu dosyayı doldurur.
   apiKey gizli değildir (Firebase web anahtarı); veriyi firestore.rules korur. */
window.GULCE_BULUT = null;
/* Doldurulmuş hali:
window.GULCE_BULUT = {
  apiKey: "AIza...",
  projectId: "gulce-evren",
  email: "gulce.evren@example.com"
};
*/
