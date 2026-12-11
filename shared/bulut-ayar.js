/* Gülce Hub bulut ayarı (Firebase web uygulaması yapılandırması), scripts/firebase-kurulum.sh yazdı.
   null yapılırsa bulut kapanır: şifre ekranı çıkmaz, ilerleme yalnız cihazda kalır.
   apiKey gizli değildir (Firebase web anahtarı); veriyi firestore.rules korur. */
window.GULCE_BULUT = null;
/* Firebase'de E-posta/Parola girişi açılınca yukarıdaki null yerine bu gelecek:
window.GULCE_BULUT = {
  apiKey: "AIzaSyChrQbBHnj8PRBn5fLhcxYIk8E1icLoWTY",
  projectId: "project-9d70f88b-8cf8-4430-aa4",
  email: "gulce.evren@example.com",
  veliEmail: "gulce.veli@example.com"
};
*/
