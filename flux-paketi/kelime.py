# Kelime ve kavram görselleri için aday -> istek -> dizin akışı.
#   python3 kelime.py aday  <repo>                 > kelime-adaylar.json   (İngilizce içerikten, görseli olmayanlar)
#   (BilBil oturumu her adaya 'tarif' yazar; soyut olanlara "gorsel": false)
#   python3 kelime.py istek kelime-adaylar.json     > kelime-istek.json     (uret.sh'nin okuduğu paket biçimi)
#   python3 kelime.py dizin <repo>                                          (img/kelime ve img/kavram için index.json yazar)
# Kavramlar (fen, uzay) için aday dosyası elle ya da fen içeriğinden yazılır: [{"kavram","slug","tr","tarif","tur":"kavram"}]
import json, os, re, sys, glob, unicodedata
HERE = os.path.dirname(os.path.abspath(__file__))
SAB = json.load(open(os.path.join(HERE, "kelime-sablonu.json")))
PAKET = json.load(open(os.path.join(HERE, "gulce-flux-paket.json")))

def slug(s):
    s = unicodedata.normalize("NFKD", s.replace("ı", "i")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")

def temiz_tr(s):
    return re.sub(r"[^\w\s'-]", "", s, flags=re.UNICODE).strip()

def aday(repo):
    dizin = os.path.join(repo, SAB["klasor"]["kelime"], "index.json")
    var = set(json.load(open(dizin))) if os.path.exists(dizin) else set()
    out, seen = [], set()
    for f in sorted(glob.glob(os.path.join(repo, "ingilizce/content/2*.json"))):
        d = json.load(open(f))
        for t in d.get("topics", []):
            for it in t.get("items", []):
                cift = []
                if it.get("type") == "match": cift = [(a, b) for a, b in it.get("pairs", [])]
                elif it.get("type") == "listen" and " " not in it.get("say", "").strip(): cift = [(it["say"], "")]
                for en, tr in cift:
                    s = slug(en)
                    if not s or s in seen or s in var: continue
                    seen.add(s)
                    out.append({"tur": "kelime", "kelime": en, "slug": s, "tr": temiz_tr(tr), "ders": d.get("id"), "tarif": "", "gorsel": None})
    json.dump(out, sys.stdout, ensure_ascii=False, indent=2); print()

def istek(path):
    adaylar = json.load(open(path)); g = []
    for a in adaylar:
        if a.get("gorsel") is False or not a.get("tarif"): continue
        tur = a.get("tur", "kelime"); renk = SAB["renk"][tur]
        acc = PAKET["stil"]["renkler"][renk]
        p = SAB["prompt"].format(tarif=a["tarif"].strip(), acc_name=acc["ad"], acc_hex=acc["hex"])
        yol = f'{SAB["klasor"][tur]}/{a["slug"]}.{SAB["boyut"]["bicim"]}'
        g.append({"ad": f'{tur}-{a["slug"]}', "tur": tur, "hedef": yol, "renk": renk,
                  "genislik": SAB["boyut"]["uretim"], "yukseklik": SAB["boyut"]["uretim"],
                  "cikti": [{"boyut": SAB["boyut"]["cikti"], "bicim": SAB["boyut"]["bicim"], "yol": yol}],
                  "durum": "kelime kartı", "prompt": p, "kontrol": a.get("kelime") or a.get("kavram", "")})
    u = dict(PAKET["uretim"]); u["tohumlar"] = u["tohumlar"][:2]
    u["cikti_klasoru"] = u["cikti_klasoru"].replace("paket-v1", "kelime")
    json.dump({"schema": 1, "ad": "gulce-kelime-istek", "uretim": u, "gorseller": g}, sys.stdout, ensure_ascii=False, indent=2); print()

def dizin(repo):
    for tur, kl in SAB["klasor"].items():
        d = os.path.join(repo, kl)
        if not os.path.isdir(d): continue
        idx = {os.path.splitext(f)[0]: f"{kl}/{f}" for f in sorted(os.listdir(d)) if f.endswith(".webp")}
        json.dump(idx, open(os.path.join(d, "index.json"), "w"), ensure_ascii=False, indent=2)
        print(kl, len(idx), "görsel", file=sys.stderr)

if __name__ == "__main__":
    {"aday": aday, "istek": istek, "dizin": dizin}[sys.argv[1]](sys.argv[2])
