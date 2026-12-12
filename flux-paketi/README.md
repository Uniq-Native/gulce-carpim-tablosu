# Gülce Flux paketi v1 (11 Ara 2026)

Gülce Hub için gerçekçi görsel paketi. Şu an `img/moduller/*.png` olan 6 düz illüstrasyonun yerine geçer. Renkler Gülce Hub'ın uzay paletiyle aynı (`--ink` #0A0F24, `--panel` #161D3D, lime #A8E86A, sky #6FC8FF, amber #FFD166, coral #FF8A6B).

Komutlar repo kökünden çalışır; paket `flux-paketi/` klasöründe.

| Dosya | Ne |
|---|---|
| `gulce-flux-paket.json` | 21 görsel: 15 modül icon'u, 2 rozet, uygulama simgesi, 3 sahne. Her birinde prompt, boyut, hedef yol, kontrol notu. |
| `uret.sh` | Studio'da üretim. Kurulu ve çalışan Flux'u aynen çağırır (`mflux-generate-flux2`, `flux2-klein-4b-q4`, 4 adım); hiçbir şey kurmaz, yalnız ebat değişir. Her görsel 2 tohum (7, 21). Sonunda `temas.png` seçim sayfası. |
| `yerlestir.py` | Seçilen tohumları repoya doğru boyut ve biçimde yazar (`secim.json`: `{"carpim": 21}`). |

## Akış

1. Studio'daki gece döngüsü bitmiş olsun; çalışan döngüye ve kuruluma dokunulmaz (durdurmak yalnız Emre'nin onayıyla).
2. `bash flux-paketi/uret.sh flux-paketi/gulce-flux-paket.json` (ya da yalnız bazıları: `bash flux-paketi/uret.sh flux-paketi/gulce-flux-paket.json carpim uzay`). 21 x 2 = 42 üretim.

   Süre: gece döngüsünün hızı görsel başına yaklaşık 20 saniye (~720 görsel ~4 saat). Bu hızla 2 tohum yaklaşık 15 dakika, 1 tohum (`TOHUMLAR="7"`) 7-8 dakika, 4 tohum yarım saat sürer. 1024 ve 1280x720 ebatlar döngünün ebatından büyükse süre biraz artar; ilk görselde ölçülmeli.
3. `temas.png`'ye bak, her satırdan bir tohum seç, `secim.json` yaz. Emre'ye göster.
4. Repo kökünde: `python3 flux-paketi/yerlestir.py flux-paketi/gulce-flux-paket.json secim.json /Volumes/Bilbil/gulce/paket-v1`.
5. `modules.json` image alanları `.png` yerine `img/moduller/<id>.webp`, eski png'ler silinir, `sw.js` VERSION, `node scripts/validate-modules.mjs`. Dal + PR; merge yalnız Emre'nin onayıyla.

Sahne görselleri (`img/sahne/`) sayfada henüz yer olmadığı için şimdilik üretilip bekletilir.

## Kelime görselleri: artık Flux ile üretilmiyor

Kelime Kâşifi kart görselleri Aralık 2026'dan beri yalnız onaylı sembol setlerinden (ARASAAC, Mulberry Symbols, OpenMoji) seçiliyor ve her biri gözle doğrulanıyor; Flux'la üretilen kelime görselleri kaldırıldı. Eski kelime akışının dosyaları (`kelime.py`, `kelime-sablonu.json`, `kelime-adaylar.json`, `kelime-istek.json`, `KELIME.md`, `arasaac.py`, `arasaac-secim.json`) silindi; `uret.sh` ve `yerlestir.py` yalnız modül görselleri içindir, kelime paketiyle çalıştırılmaz. Yeni kelimenin görseli: ana README, "Kelime Kâşifi → Görseller" (`scripts/kelime-gorsel.py`).
