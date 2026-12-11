#!/usr/bin/env python3
"""Kelime Kâşifi: Flux görseli olmayan ya da kelimeyi anlatmayan kelimeler için hazır ARASAAC piktogramı.
Kullanım (repo kökünde, Pillow gerekli):  python3 flux-paketi/arasaac.py
arasaac-secim.json'daki her kelime için piktogramı indirir, beyaz zemin + kenar boşluğuyla 384 px webp yazar
(img/kelime/<id>.webp), sonra img/kelime/index.json'u yeniden yazar. Lisans: CC BY-NC-SA 4.0 (README'de anılır)."""
import io, json, os, urllib.request
from PIL import Image

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SECIM = json.load(open(os.path.join(KOK, "flux-paketi", "arasaac-secim.json")))
KL = os.path.join(KOK, "img", "kelime")
S, PAY = 384, 28

for wid, pid in SECIM.items():
    if wid.startswith("_"):
        continue
    raw = urllib.request.urlopen(f"https://static.arasaac.org/pictograms/{pid}/{pid}_500.png", timeout=30).read()
    im = Image.open(io.BytesIO(raw)).convert("RGBA")
    im.thumbnail((S - 2 * PAY, S - 2 * PAY), Image.LANCZOS)
    zemin = Image.new("RGB", (S, S), "white")
    zemin.paste(im, ((S - im.width) // 2, (S - im.height) // 2), im)
    zemin.save(os.path.join(KL, wid + ".webp"), "WEBP", quality=88, method=6)
    print(wid, pid)

idx = {os.path.splitext(f)[0]: f"img/kelime/{f}" for f in sorted(os.listdir(KL)) if f.endswith(".webp")}
json.dump(idx, open(os.path.join(KL, "index.json"), "w"), ensure_ascii=False, indent=2)
print(len(idx), "görsel")
