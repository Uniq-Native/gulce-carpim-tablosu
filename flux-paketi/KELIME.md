# Kelime Kâşifi görselleri (56 kelime)

`kelime-adaylar.json`: `kelime/content/kelimeler.json` içindeki somut kelimeler ve tarifleri (soyut 17 kelime `"flux": false`, onlarda emoji kalır).
`kelime-istek.json`: `uret.sh`'nin okuduğu paket (768 üretim, 2 tohum, çıktı `/Volumes/Bilbil/gulce/kelime`).

Studio'da, repo kökünde, gece döngüsü boştayken:

    bash flux-paketi/uret.sh flux-paketi/kelime-istek.json

56 x 2 = 112 üretim. Sonra `temas.png`'den her satıra bir tohum seç, `secim.json` yaz (anahtar `ad` alanı, ör. `{"kelime-tent": 7}`), ve:

    python3 flux-paketi/yerlestir.py flux-paketi/kelime-istek.json secim.json /Volumes/Bilbil/gulce/kelime
    python3 flux-paketi/kelime.py dizin .

Bu `img/kelime/<slug>.webp` (384) ve `img/kelime/index.json` yazar; modül görselleri kod değişmeden gösterir. `sw.js` VERSION artır, dal + PR, CI yeşilse merge.
