# Gülce'nin Çarpım Makinesi

iPad'de **yatay** kullanım için tek dosyalık çarpım tablosu uygulaması. Sunucu, kurulum veya internet gerektirmez.

## Kullanım

- **Çalışma** sekmesi: 1–10 arası her sayı kendi renginde bir sütun; üstteki rakamlardan birine dokununca o sayının çarpanları büyük gösterilir.
- **Oyun** sekmesi: Soru başına 8 saniye. 20 doğru cevapta antrenman tamamlanır ve o gün için kaydedilir.
  - Yanlış cevapta yanlış çarpılanır, doğrusu gösterilir; devam kontrolü çocuktadır.
  - Üst üste iki soruya dokunulmazsa oyun bekler ve bunu "bilemedi" olarak kaydetmez.
  - Bilinemeyen çarpımlar tekrar sorulur; "Zorlananlar" ekranında istatistikleri tutulur.

İlerleme tarayıcının localStorage'ında saklanır; hiçbir veri dışarı gönderilmez.

## Dosyalar

- `app.html` — **kaynak dosya**. Değişiklikler buraya yapılır.
- `index.html` — `app.html`'den üretilen, yayınlanan bağımsız sürüm (iOS meta etiketleri eklenmiş).
- `public/index.html` — Firebase Hosting için kopya.

`index.html`'i yeniden üretmek için `app.html`'in başına `<!doctype html><html><head>` + iOS meta etiketleri, sonuna `</body></html>` sarmalayıcısı eklenir.
