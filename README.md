# Gülce'nin Çarpım Makinesi

iPad'de **yatay** kullanım için tek dosyalık çarpım tablosu uygulaması. Kurulum, sunucu veya hesap gerektirmez; açıldıktan sonra internetsiz de çalışır.

**Yayında:** https://uniq-native.github.io/gulce-carpim-tablosu/
Safari'de açıp paylaş menüsünden **"Ana Ekrana Ekle"** denince tam ekran, uygulama gibi çalışır.

## Çalışma sekmesi

- 1–10 arası her sayı kendi renginde bir sütun; her sütunun tepesinde bir hayvan ve `5 ×` başlığı.
- Tüm tablo tek ekranda görünür, kaydırma gerekmez.
- **Başlıktaki rakama dokununca** o tablo baştan sona sesli okunur ve okunan satır sırayla vurgulanır. Tekrar dokununca durur.
- Tek bir satıra dokunmak yalnız o çarpımı okur.
- Üstteki rakamlardan birine dokununca o sayının çarpanları büyük punto ile ayrı gösterilir.

Sesli okuma tarayıcının Türkçe konuşma motorunu kullanır (`tr-TR`).

## Oyun sekmesi

- Soru başına **8 saniye** (sabit). Tüm rakamlar sorulur; ayar sorulmaz.
- **20 doğru** cevapta antrenman tamamlanır ve o gün için kaydedilir. Başlıktaki rozet "Bugün N kez · son saat" gösterir.
- Yanlış cevapta yanlış çarpılanır, doğrusu büyük gösterilir ve **Devam** butonu beklenir — otomatik geçmez.
- Süre dolduğunda uyarı sesi çalar ve doğru cevap gösterilir.
- Üst üste iki soruya hiç dokunulmazsa oyun bekler ve bunu "bilemedi" olarak **kaydetmez** (boşta kalınca istatistik şişmesin diye).
- Bilinemeyen çarpımlar aynı turda ve sonraki antrenmanlarda tekrar sorulur.
- Kedi ve köpek puan arttıkça neşelenir, 20'de birlikte zıplar.
- Bitişte en çok bilinemeyen 5 çarpım "Gülce, bunları ezberleyelim" başlığıyla listelenir.
- **Genelde Zorlandıkların** ekranı: tamamlanan antrenman sayısı, gün serisi, isabet oranı ve en çok takılınan çarpımlar.

İlerleme yalnızca tarayıcının localStorage'ında saklanır; hiçbir veri dışarı gönderilmez.

## Dosyalar

- `app.html` — **kaynak dosya**. Değişiklikler buraya yapılır.
- `index.html` — `app.html`'den üretilen, yayınlanan bağımsız sürüm (iOS meta etiketleri eklenmiş).
- `public/index.html` — Firebase Hosting için kopya (`firebase.json` ile birlikte hazır bekliyor).

`index.html` şu sarmalayıcı ile üretilir: `app.html`'in ilk satırındaki `<title>` head'e alınır, başına `<!doctype html><html lang="tr"><head>` + viewport ve iOS meta etiketleri, sonuna `</body></html>` eklenir. **`index.html` elle düzenlenmez** — yoksa `app.html` ile ayrışır.

## Yayınlama

`main` dalına gelen değişiklikler GitHub Pages tarafından otomatik yayınlanır (kök dizinden). Firebase Hosting yapılandırması da repoda duruyor, ancak hesabın Google Cloud proje kotası dolu olduğu için kullanılmıyor.
