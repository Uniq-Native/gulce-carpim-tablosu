#!/bin/bash
# Gülce Flux paketi üretimi. Studio'daki kurulu ve çalışan Flux'u aynen çağırır:
# ~/gorsel-test/venv/bin/mflux-generate-flux2, flux2-klein-4b-q4, 4 adım. Hiçbir şey kurmaz,
# model, adım ya da döngü ayarına dokunmaz; görsele göre yalnız --width/--height değişir.
# Kullanım:  ./uret.sh gulce-flux-paket.json            -> hepsi
#            ./uret.sh gulce-flux-paket.json carpim uzay -> sadece adı verilenler
# Çıktı: <cikti_klasoru>/<ad>/<ad>-s<tohum>.png  ve  <cikti_klasoru>/temas.png (seçim için)
# Tohum sayısı: paketteki "tohumlar" (2 tane). Değiştirmek için: TOHUMLAR="7" bash uret.sh ...
# Süre tohum sayısıyla doğrudan çarpılır. Gece döngüsü çalışırken başlatma; döngü bitince çalıştır.
set -euo pipefail
PAKET=$(cd "$(dirname "${1:?paket json yolu}")" && pwd)/$(basename "$1"); shift || true
cd ~/gorsel-test
PY=venv/bin/python
E=venv/bin/mflux-generate-flux2
$PY -I - "$PAKET" "$@" <<'PYEOF' | while IFS=$'\t' read -r ad w h tohum model base steps out prompt; do
import json, os, sys
p = json.load(open(sys.argv[1])); sec = set(sys.argv[2:])
u = p["uretim"]; out = os.path.expanduser(u["cikti_klasoru"]); model = os.path.expanduser(u["model"])
if os.environ.get("TOHUMLAR"): u["tohumlar"] = [int(x) for x in os.environ["TOHUMLAR"].split()]
for g in p["gorseller"]:
    if sec and g["ad"] not in sec: continue
    for t in u["tohumlar"]:
        print("\t".join(map(str, [g["ad"], g["genislik"], g["yukseklik"], t, model, u["base_model"], u["steps"], out, g["prompt"].replace("\t", " ").replace("\n", " ")])))
PYEOF
  mkdir -p "$out/$ad"
  f="$out/$ad/$ad-s$tohum.png"
  [ -s "$f" ] && { echo "var: $f"; continue; }
  $E --model "$model" --base-model "$base" --steps "$steps" --seed "$tohum" \
     --width "$w" --height "$h" --prompt "$prompt" --output "$f" </dev/null 2>&1 | grep -E "saved|Error" || true
done
# Seçim için temas sayfası: her satır bir görsel, sütunlar tohumlar; sağ altta 64 px önizleme
$PY -I - "$PAKET" <<'PYEOF'
import json, os, sys
from PIL import Image, ImageDraw
p = json.load(open(sys.argv[1])); u = p["uretim"]; out = os.path.expanduser(u["cikti_klasoru"])
if os.environ.get("TOHUMLAR"): u["tohumlar"] = [int(x) for x in os.environ["TOHUMLAR"].split()]
rows = [g for g in p["gorseller"] if os.path.isdir(os.path.join(out, g["ad"]))]
T, S = 256, 24; cols = u["tohumlar"]
sheet = Image.new("RGB", (S + len(cols) * (T + S) + 160, S + len(rows) * (T + S)), (10, 15, 36))
d = ImageDraw.Draw(sheet)
for r, g in enumerate(rows):
    y = S + r * (T + S)
    d.text((S + len(cols) * (T + S), y + 8), g["ad"], fill=(233, 240, 244))
    for c, t in enumerate(cols):
        f = os.path.join(out, g["ad"], f'{g["ad"]}-s{t}.png')
        if not os.path.exists(f): continue
        im = Image.open(f).convert("RGB"); im.thumbnail((T, T))
        x = S + c * (T + S); sheet.paste(im, (x, y))
        sheet.paste(im.resize((64, 64 * im.height // im.width)), (x + T - 70, y + T - 70))
        d.text((x + 6, y + 6), f"s{t}", fill=(200, 240, 78))
sheet.save(os.path.join(out, "temas.png")); print("temas:", os.path.join(out, "temas.png"))
PYEOF
