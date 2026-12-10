# Seçilen tohumları repoya yerleştirir. Mac'te, gulce-carpim-tablosu reposunun kökünde çalıştır:
#   python3 yerlestir.py gulce-flux-paket.json secim.json <png klasörü>
# secim.json örneği: {"carpim": 21, "uzay": 7}
# Her görselin "cikti" listesindeki boyut ve biçimde dosya yazar (webp kare kırpma yok; kare üretildi).
import json, os, sys
from PIL import Image
paket, secim, kaynak = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[3]
for g in paket["gorseller"]:
    if g["ad"] not in secim: continue
    src = os.path.join(kaynak, g["ad"], f'{g["ad"]}-s{secim[g["ad"]]}.png')
    im = Image.open(src).convert("RGB")
    for c in g["cikti"]:
        w = c["boyut"]; h = round(w * im.height / im.width)
        os.makedirs(os.path.dirname(c["yol"]) or ".", exist_ok=True)
        out = im.resize((w, h), Image.LANCZOS)
        if c["bicim"] == "webp": out.save(c["yol"], "WEBP", quality=86, method=6)
        else: out.save(c["yol"], "PNG", optimize=True)
        print("yazıldı:", c["yol"], f"{w}x{h}")
print("Sonra: modules.json içinde image alanlarını doldur, sw.js VERSION artır, node scripts/validate-modules.mjs çalıştır.")
