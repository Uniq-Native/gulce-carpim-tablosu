#!/usr/bin/env python3
"""Kelime Kâşifi kart görselleri: onaylı sembol setlerinden seçim, karar kaydı ve kurulum.

Kararlar kelime/content/gorsel-secim.json'da: {"<kelime id>": {"kaynak", "ref", "karar", "not"}}.
  karar  uygun     eski görsel gözle doğrulandı, kalır
         degis     yeni görsel seçildi ve gözle doğrulandı
         yok       görsel yok (soyut/çizilemez ya da yanıltıcı); kelime yalnız yazılı/sesli sorularda çıkar
         bekliyor  aday var ama gözle doğrulanmadı; GÖSTERİLMEZ
  kaynak arasaac (ref: piktogram no), mulberry (ref: EN/<ref>.svg), openmoji (ref: hexcode)

Komutlar (repo kökünde; Pillow gerekli, Mulberry için cairosvg ya da rsvg-convert):
  python3 scripts/kelime-gorsel.py denetle
      kaydı olmayan ya da bekleyen kelimeleri listeler (yeni kelime eklenince önce bu)
  python3 scripts/kelime-gorsel.py aday <id> [<id> ...] [--sorgu "q1,q2"] [--cikti tablo.png]
      adayları getirir, temas tablosu PNG'si yazar (her hücrede kod: A1.. ARASAAC, M1.. Mulberry, O1.. OpenMoji);
      kaydı olmayan kelimeye ilk ARASAAC adayıyla "bekliyor" kaydı açar (gösterilmez)
  python3 scripts/kelime-gorsel.py onayla <id> <kod|kaynak:ref> [--not "..."]
      tabloya GÖZLE baktıktan sonra seçimi kaydeder (karar: degis); kod son "aday" çalıştırmasındaki koddur (A2, M1, O1)
  python3 scripts/kelime-gorsel.py yok <id> --not "neden"
      görselsiz kaydeder
  python3 scripts/kelime-gorsel.py kur
      uygun/degis kayıtlarının görselini indirir, beyaz zeminli 384 px webp yazar (img/kelime/<id>.webp),
      diğer kelimelerin webp'sini siler ve img/kelime/index.json'u yeniden yazar

Lisanslar (README "Görseller"): ARASAAC CC BY-NC-SA (Sergio Palao, Gobierno de Aragón);
Mulberry Symbols CC BY-SA 4.0 (Steve Lee); OpenMoji CC BY-SA 4.0. Gerçek fotoğraf ve üretilmiş görsel kullanılmaz."""
import argparse, csv, io, json, os, re, shutil, subprocess, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BANKA = os.path.join(KOK, "kelime", "content", "kelimeler.json")
SECIM = os.path.join(KOK, "kelime", "content", "gorsel-secim.json")
KL = os.path.join(KOK, "img", "kelime")
ONBELLEK = os.path.join(os.path.expanduser("~"), ".cache", "gulce-evren", "kelime-gorsel")
KAYNAKLAR = ("arasaac", "mulberry", "openmoji")
KARARLAR = ("uygun", "degis", "yok", "bekliyor")
OPENMOJI_SURUM = "17.0.0"
MULBERRY = "https://raw.githubusercontent.com/mulberrysymbols/mulberry-symbols/master"
S, PAY = 384, 28


def al(url, dosya=None):
    if dosya and os.path.exists(dosya):
        return open(dosya, "rb").read()
    req = urllib.request.Request(url, headers={"User-Agent": "gulce-evren-kelime-gorsel/1"})
    try:
        veri = urllib.request.urlopen(req, timeout=40).read()
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        veri = b"[]" if "api.arasaac.org" in url else b""
    if dosya:
        os.makedirs(os.path.dirname(dosya), exist_ok=True)
        open(dosya, "wb").write(veri)
    return veri


def kaynak_url(kaynak, ref):
    if kaynak == "arasaac":
        return "https://static.arasaac.org/pictograms/%d/%d_500.png" % (int(ref), int(ref)), "a%d.png" % int(ref)
    if kaynak == "mulberry":
        return "%s/EN/%s.svg" % (MULBERRY, urllib.parse.quote(ref)), "m-%s.svg" % ref
    if kaynak == "openmoji":
        return "https://cdn.jsdelivr.net/gh/hfg-gmuend/openmoji@%s/color/618x618/%s.png" % (OPENMOJI_SURUM, ref), "o-%s.png" % ref
    raise ValueError(kaynak)


def svg_png(svg_dosya, en=600):
    try:
        import cairosvg
        return cairosvg.svg2png(url=svg_dosya, output_width=en)
    except ImportError:
        if not shutil.which("rsvg-convert"):
            sys.exit("Mulberry SVG için cairosvg (pip install cairosvg) ya da rsvg-convert gerekli")
        return subprocess.run(["rsvg-convert", "-w", str(en), svg_dosya], check=True, capture_output=True).stdout


def resim(kaynak, ref):
    from PIL import Image
    url, ad = kaynak_url(kaynak, ref)
    yol = os.path.join(ONBELLEK, ad)
    veri = al(url, yol)
    if not veri:
        raise RuntimeError("indirilemedi: " + url)
    if kaynak == "mulberry":
        veri = svg_png(yol)
    return Image.open(io.BytesIO(veri)).convert("RGBA")


def kart(im, boyut=S, pay=PAY):
    from PIL import Image
    im = im.copy()
    im.thumbnail((boyut - 2 * pay, boyut - 2 * pay), Image.LANCZOS)
    zemin = Image.new("RGB", (boyut, boyut), "white")
    zemin.paste(im, ((boyut - im.width) // 2, (boyut - im.height) // 2), im)
    return zemin


def kelimeler():
    banka = json.load(open(BANKA, encoding="utf-8"))
    return [(g["id"], w) for g in banka["groups"] for w in g["words"]]


def secim_oku():
    return json.load(open(SECIM, encoding="utf-8")) if os.path.exists(SECIM) else {}


def secim_yaz(s):
    """Kelime başına tek satır; sıra kelimeler.json'daki sıra, bilinmeyenler sonda."""
    sira = [w["id"] for _, w in kelimeler()]
    anahtar = [k for k in s if k.startswith("_")] + [k for k in sira if k in s] + sorted(k for k in s if not k.startswith("_") and k not in sira)
    alan = ("kaynak", "ref", "karar", "not", "onceki")
    duz = lambda v: {a: v[a] for a in alan if a in v} if isinstance(v, dict) else v
    satir = ["  %s: %s" % (json.dumps(k, ensure_ascii=False), json.dumps(duz(s[k]), ensure_ascii=False)) for k in anahtar]
    open(SECIM, "w", encoding="utf-8").write("{\n" + ",\n".join(satir) + "\n}\n")


# ---------- adaylar ----------
def arasaac_ara(q):
    out = []
    for tur in ("bestsearch", "search"):
        f = os.path.join(ONBELLEK, "ara-%s-%s.json" % (tur, re.sub(r"[^a-z0-9]+", "_", q.lower())))
        try:
            d = json.loads(al("https://api.arasaac.org/api/pictograms/en/%s/%s" % (tur, urllib.parse.quote(q)), f) or b"[]")
        except Exception:
            d = []
        for x in d if isinstance(d, list) else []:
            if x["_id"] not in [o[0] for o in out]:
                out.append((x["_id"], ", ".join(k["keyword"] for k in x.get("keywords", [])[:2])))
    return out


def mulberry_ara(q):
    veri = al(MULBERRY + "/scripts/data/symbol-info-en.csv", os.path.join(ONBELLEK, "mulberry-en.csv")).decode("utf-8")
    q, r = q.lower(), []
    for m in csv.DictReader(io.StringIO(veri)):
        n = m["symbol"].lower().replace("_", " ")
        if n == q:
            r.insert(0, m["symbol"])
        elif n.startswith(q + " ") or (" " + q + " ") in (" " + n + " "):
            r.append(m["symbol"])
    return r


def openmoji_ara(q):
    veri = al("https://cdn.jsdelivr.net/gh/hfg-gmuend/openmoji@%s/data/openmoji.json" % OPENMOJI_SURUM,
              os.path.join(ONBELLEK, "openmoji-%s.json" % OPENMOJI_SURUM))
    q, r = q.lower(), []
    for e in json.loads(veri):
        if e.get("skintone"):
            continue
        a = e["annotation"].lower()
        etiket = [t.strip() for t in (e.get("tags", "") + "," + e.get("openmoji_tags", "")).lower().split(",")]
        if a == q:
            r.insert(0, e["hexcode"])
        elif q in etiket or re.search(r"\b%s\b" % re.escape(q), a):
            r.append(e["hexcode"])
    return r


def adaylar(sorgular):
    a, m, o = [], [], []
    for q in sorgular:
        a += [x for x in arasaac_ara(q) if x[0] not in [y[0] for y in a]]
        m += [x for x in mulberry_ara(q) if x not in m]
        o += [x for x in openmoji_ara(q) if x not in o]
    return [("A%d" % (i + 1), "arasaac", p, k) for i, (p, k) in enumerate(a[:7])] + \
           [("M%d" % (i + 1), "mulberry", s, s) for i, s in enumerate(m[:3])] + \
           [("O%d" % (i + 1), "openmoji", h, h) for i, h in enumerate(o[:2])]


def tablo(satirlar, cikti):
    """satirlar: [(kelime, [(etiket, resim ya da None)])] -> PNG temas tablosu"""
    from PIL import Image, ImageDraw, ImageFont
    def font(ad, b):
        for yol in (ad, "/System/Library/Fonts/Supplemental/Arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
            try:
                return ImageFont.truetype(yol, b)
            except OSError:
                pass
        return ImageFont.load_default()
    F, FB = font("Arial.ttf", 13), font("Arial Bold.ttf", 15)
    H, L = 112, 170
    sutun = max([len(h) for _, h in satirlar] + [1])
    sh = Image.new("RGB", (L + sutun * H, len(satirlar) * (H + 22)), (235, 235, 235))
    d = ImageDraw.Draw(sh)
    for ri, (w, hucre) in enumerate(satirlar):
        y = ri * (H + 22)
        d.text((4, y + 4), w["en"], fill="black", font=FB)
        d.text((4, y + 26), w["tr"][:24], fill=(60, 60, 60), font=F)
        for ci, (etiket, im) in enumerate(hucre):
            x = L + ci * H
            if im is not None:
                sh.paste(kart(im, H - 8, 4), (x + 4, y + 4))
            d.text((x + 3, y + H - 2), etiket[:17], fill="black", font=F)
    sh.save(cikti)


# ---------- komutlar ----------
def k_denetle(_):
    s = secim_oku()
    eksik = [w["id"] for _, w in kelimeler() if w["id"] not in s]
    bekl = [k for k, v in s.items() if not k.startswith("_") and v.get("karar") == "bekliyor"]
    print("kaydı yok:", " ".join(eksik) or "-")
    print("bekliyor (gösterilmez):", " ".join(bekl) or "-")
    return 1 if eksik else 0


def k_aday(a):
    byid = {w["id"]: w for _, w in kelimeler()}
    s = secim_oku()
    son = {}
    satirlar = []
    try:
        import PIL  # noqa: F401
        pil = True
    except ImportError:
        pil = False
        print("uyarı: Pillow yok, temas tablosu yazılmayacak (pip install pillow); kayıtlar yine 'bekliyor' açılır")
    for i in a.id:
        w = byid.get(i) or sys.exit("kelime yok: " + i)
        sorg = [q.strip() for q in a.sorgu.split(",")] if a.sorgu else [w["en"]]
        ad = adaylar(sorg)
        son[i] = [(kod, kay, ref) for kod, kay, ref, _ in ad]
        hucre = []
        if not pil:
            pass
        elif os.path.exists(os.path.join(KL, i + ".webp")):
            from PIL import Image
            hucre.append(("ŞİMDİ", Image.open(os.path.join(KL, i + ".webp")).convert("RGBA")))
        def yukle(x):
            try:
                return resim(x[1], x[2])
            except Exception:
                return None
        with ThreadPoolExecutor(8) as ex:
            ims = list(ex.map(yukle, ad)) if pil else []
        hucre += [("%s %s" % (kod, kw), im) for (kod, _, _, kw), im in zip(ad, ims)]
        satirlar.append((w, hucre))
        print(i + ":", ", ".join("%s=%s:%s" % (kod, kay, ref) for kod, kay, ref, _ in ad) or "aday yok")
        if i not in s and ad:
            ilk = next((x for x in ad if x[1] == "arasaac"), ad[0])
            s[i] = {"kaynak": ilk[1], "ref": ilk[2], "karar": "bekliyor", "not": "otomatik aday; gözle doğrulanmadı"}
    secim_yaz(s)
    os.makedirs(ONBELLEK, exist_ok=True)
    json.dump(son, open(os.path.join(ONBELLEK, "son-aday.json"), "w"))
    if not pil:
        return
    cikti = a.cikti or os.path.join(ONBELLEK, "tablo.png")
    tablo(satirlar, cikti)
    print("temas tablosu:", cikti, "(gözle bak, sonra: onayla <id> <kod> ya da yok <id> --not ...)")


def k_onayla(a):
    s = secim_oku()
    if ":" in a.secim:
        kay, ref = a.secim.split(":", 1)
    else:
        son = json.load(open(os.path.join(ONBELLEK, "son-aday.json")))
        eslesen = [x for x in son.get(a.id, []) if x[0] == a.secim.upper()]
        if not eslesen:
            sys.exit("kod bulunamadı; önce: aday " + a.id)
        _, kay, ref = eslesen[0]
    if kay not in KAYNAKLAR:
        sys.exit("kaynak yalnız " + ", ".join(KAYNAKLAR))
    if kay == "arasaac":
        ref = int(ref)
    eski = s.get(a.id) or {}
    s[a.id] = {"kaynak": kay, "ref": ref, "karar": "degis"}
    if eski.get("onceki"):
        s[a.id]["onceki"] = eski["onceki"]
    elif eski.get("ref") is not None and eski.get("karar") != "bekliyor" and (eski["kaynak"], eski["ref"]) != (kay, ref):
        s[a.id]["onceki"] = "%s:%s" % (eski["kaynak"], eski["ref"])
    if a.not_:
        s[a.id]["not"] = a.not_
    secim_yaz(s)
    print(a.id, "->", kay, ref, "(degis). Sonra: kur")


def k_yok(a):
    s = secim_oku()
    eski = s.get(a.id) or {}
    s[a.id] = {"kaynak": None, "ref": None, "karar": "yok", "not": a.not_}
    if eski.get("onceki"):
        s[a.id]["onceki"] = eski["onceki"]
    elif eski.get("ref") is not None and eski.get("karar") != "bekliyor":
        s[a.id]["onceki"] = "%s:%s" % (eski["kaynak"], eski["ref"])
    secim_yaz(s)
    print(a.id, "-> yok. Sonra: kur")


def k_kur(_):
    s = secim_oku()
    ids = {w["id"] for _, w in kelimeler()}
    goster = {k: v for k, v in s.items() if k in ids and v.get("karar") in ("uygun", "degis")}
    os.makedirs(KL, exist_ok=True)
    def yap(item):
        k, v = item
        kart(resim(v["kaynak"], v["ref"])).save(os.path.join(KL, k + ".webp"), "WEBP", quality=88, method=6)
        return k
    with ThreadPoolExecutor(8) as ex:
        for k in ex.map(yap, sorted(goster.items())):
            pass
    sil = [f for f in os.listdir(KL) if f.endswith(".webp") and f[:-5] not in goster]
    for f in sil:
        os.remove(os.path.join(KL, f))
    idx = {k: "img/kelime/%s.webp" % k for k in sorted(goster)}
    json.dump(idx, open(os.path.join(KL, "index.json"), "w"), ensure_ascii=False, indent=2)
    open(os.path.join(KL, "index.json"), "a").write("\n")
    print(len(idx), "görsel yazıldı,", len(sil), "eski görsel silindi")


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    alt = p.add_subparsers(dest="komut", required=True)
    alt.add_parser("denetle").set_defaults(f=k_denetle)
    x = alt.add_parser("aday"); x.add_argument("id", nargs="+"); x.add_argument("--sorgu"); x.add_argument("--cikti"); x.set_defaults(f=k_aday)
    x = alt.add_parser("onayla"); x.add_argument("id"); x.add_argument("secim"); x.add_argument("--not", dest="not_"); x.set_defaults(f=k_onayla)
    x = alt.add_parser("yok"); x.add_argument("id"); x.add_argument("--not", dest="not_", required=True); x.set_defaults(f=k_yok)
    alt.add_parser("kur").set_defaults(f=k_kur)
    a = p.parse_args()
    sys.exit(a.f(a) or 0)


if __name__ == "__main__":
    main()
