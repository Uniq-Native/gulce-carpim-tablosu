#!/usr/bin/env python3
"""Okuma köşesi: Global Storybooks English hikâyelerini indirir.

Kaynaklar (hepsi herkese açık):
  - Hikâye sayfaları (metin, sayfa resmi, sayfa sesi, künye):
      https://global-asp.github.io/storybooks-english/stories/en/<id>/
    (kaynak kodu: https://github.com/global-asp/storybooks-english)
  - Seviye listeleri: .../stories/en/level<N>/
  - Resim lisansları: https://github.com/global-asp/gsn-imagebank (README tablosu)
  - Ses lisansları:   https://gitlab.com/global-asp/gsn-audio (README tablosu)

Bir hikâye yalnız metni, resimleri ve sesi CC BY (sürüm farketmez; NC/SA/ND yok) ise eklenir.
Lisansı bulunamayan ya da CC BY dışında olan hikâye atlanır ve nedeni yazılır.

Kullanım (Pillow gerekir):
  python3 scripts/okuma-indir.py 1 2          # seviye 1 ve 2
  python3 scripts/okuma-indir.py 3 4 5        # sonra 3-5 eklenir; var olan hikâyeler korunur
  python3 scripts/okuma-indir.py 1 --yeniden  # var olan dosyaları da yeniden indir

Çıktı: okuma/content/<id>/NN.webp, NN.mp3 ve okuma/content/hikayeler.json
"""
import html
import io
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "okuma" / "content"
SITE = "https://global-asp.github.io/storybooks-english"
IMG_README = "https://raw.githubusercontent.com/global-asp/gsn-imagebank/master/README.md"
AUDIO_README = "https://gitlab.com/global-asp/gsn-audio/-/raw/master/README.md"
UA = {"User-Agent": "okuma-kosesi-indirici/1.0"}
IMG_MAX = 640       # resimler en çok 640 px (kaynak 546 px kare)
WEBP_Q = 78


def get(url, binary=False, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                data = r.read()
                return data if binary else data.decode("utf-8")
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise RuntimeError(f"{url}: {e}")
            time.sleep(2 * (i + 1))


def clean(s):
    """HTML parçasından düz metin: etiketler atılır, paragraflar boş satırla ayrılır."""
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s).replace("\r", "")
    paras = [" ".join(p.split()) for p in re.split(r"\n\s*\n", s)]
    return "\n\n".join(p for p in paras if p)


def license_table(md):
    """README tablosu: '0001 | ... | [BY](https://creativecommons.org/licenses/by/3.0/)' -> {id: url}"""
    out = {}
    for line in md.splitlines():
        m = re.match(r"\s*\[?(\d{4})\]?", line)
        lic = re.findall(r"\((https?://creativecommons\.org/licenses/[^)]+)\)", line)
        if m and lic and "|" in line:
            out[m.group(1)] = lic[-1]
    return out


def cc_by(url):
    """'https://creativecommons.org/licenses/by/3.0/' -> 'CC BY 3.0'; CC BY dışıysa None."""
    m = re.match(r"https?://creativecommons\.org/licenses/([a-z-]+)/([\d.]+)/?$", url or "")
    if not m or m.group(1) != "by":
        return None
    return "CC BY " + m.group(2)


def level_ids(level):
    page = get(f"{SITE}/stories/en/level{level}/")
    ids = []
    for i in re.findall(r'href="/stories/en/(\d{4})', page):
        if i not in ids:
            ids.append(i)
    return ids


def colophon(page, label):
    m = re.search(r'colophon-heading">' + re.escape(label) + r':</span>(.*?)</h5>', page, re.S)
    return clean(m.group(1)) if m else ""


def parse_story(sid, level):
    url = f"{SITE}/stories/en/{sid}/"
    page = get(url)
    title_m = re.search(r'<h1>\s*<span class="def">(.*?)</span>', page, re.S)
    if not title_m:
        raise RuntimeError("başlık bulunamadı")
    title = clean(title_m.group(1))
    # Sayfa blokları: kapak '<div class="columns" id="text01">', diğerleri '<div id="text02" class="columns">'
    blocks = re.split(r'<div (?:class="[^"]*" )?id="text(\d+)"', page)[1:]
    pages = []
    for num, body in zip(blocks[0::2], blocks[1::2]):
        body = body.split('id="colophon"')[0]
        img = re.search(r'<img class="img-responsive" src="([^"]+)"', body)
        aud = re.search(r'<audio id="audio' + num + r'"[^>]*src="([^"]+)"', body)
        if num == "01":
            text = title
        else:
            t = re.search(r'-txt def">(.*?)</div>', body, re.S)
            text = clean(t.group(1)) if t else ""
        pages.append({"n": num, "text": text, "img_url": img.group(1) if img else "", "audio_url": aud.group(1) if aud else ""})
    src = re.search(r'colophon-heading">Source:</span>\s*<a href="([^"]+)"[^>]*>(.*?)</a>', page, re.S)
    lic = re.search(r'id="colophon".*?<a rel="license" href="([^"]+)"', page, re.S)
    lvl = colophon(page, "Level")
    return {
        "id": sid,
        "title": title,
        "level": level,
        "levelOnPage": lvl,
        "url": url,
        "pages": pages,
        "credit": {
            "author": colophon(page, "Written by"),
            "illustrator": colophon(page, "Illustrated by"),
            "translator": colophon(page, "Translated by"),
            "narrator": colophon(page, "Read by"),
            "sourceTitle": clean(src.group(2)) if src else "",
            "sourceUrl": src.group(1) if src else "",
        },
        "textLicenseUrl": lic.group(1) if lic else "",
    }


def save_image(url, dest):
    data = get(url, binary=True)
    im = Image.open(io.BytesIO(data))
    im = im.convert("RGB")
    if max(im.size) > IMG_MAX:
        im.thumbnail((IMG_MAX, IMG_MAX), Image.LANCZOS)
    im.save(dest, "WEBP", quality=WEBP_Q, method=6)
    return im.size


def main(argv):
    levels = [int(a) for a in argv if a.isdigit()]
    again = "--yeniden" in argv
    if not levels or any(l < 1 or l > 5 for l in levels):
        print(__doc__)
        return 2
    OUT.mkdir(parents=True, exist_ok=True)
    index_path = OUT / "hikayeler.json"
    data = json.loads(index_path.read_text("utf-8")) if index_path.exists() else {}
    stories = {s["id"]: s for s in data.get("stories", [])}
    skipped = {s["id"]: s for s in data.get("skipped", [])}

    img_lic = license_table(get(IMG_README))
    aud_lic = license_table(get(AUDIO_README))

    for level in levels:
        ids = level_ids(level)
        print(f"Seviye {level}: {len(ids)} hikâye")
        for sid in ids:
            try:
                st = parse_story(sid, level)
            except Exception as e:  # noqa: BLE001
                skipped[sid] = {"id": sid, "level": level, "title": "", "reason": f"sayfa okunamadı: {e}"}
                print(f"  {sid} ATLANDI: {skipped[sid]['reason']}")
                continue
            lic_text, lic_img, lic_aud = cc_by(st["textLicenseUrl"]), cc_by(img_lic.get(sid)), cc_by(aud_lic.get(sid))
            reasons = []
            if not lic_text:
                reasons.append("metin lisansı " + (st["textLicenseUrl"] or "bulunamadı"))
            if not lic_img:
                reasons.append("resim lisansı " + (img_lic.get(sid) or "bulunamadı"))
            if not lic_aud:
                reasons.append("ses lisansı " + (aud_lic.get(sid) or "bulunamadı"))
            c = st["credit"]
            if not (c["author"] and c["illustrator"] and c["narrator"] and c["sourceUrl"]):
                reasons.append("künye eksik")
            if any(not (p["img_url"] and p["audio_url"] and p["text"]) for p in st["pages"]) or len(st["pages"]) < 2:
                reasons.append("sayfa resmi/sesi/metni eksik")
            if reasons:
                skipped[sid] = {"id": sid, "level": level, "title": st["title"], "reason": "; ".join(reasons)}
                stories.pop(sid, None)
                print(f"  {sid} {st['title']}: ATLANDI ({skipped[sid]['reason']})")
                continue
            skipped.pop(sid, None)
            d = OUT / sid
            d.mkdir(exist_ok=True)
            pages = []
            for p in st["pages"]:
                img, mp3 = d / f"{p['n']}.webp", d / f"{p['n']}.mp3"
                if again or not img.exists():
                    save_image(p["img_url"], img)
                if again or not mp3.exists():
                    mp3.write_bytes(get(p["audio_url"], binary=True))
                pages.append({"text": p["text"], "img": f"{sid}/{p['n']}.webp", "audio": f"{sid}/{p['n']}.mp3"})
            versions = sorted({lic_text, lic_img, lic_aud})
            stories[sid] = {
                "id": sid,
                "level": level,
                "title": st["title"],
                "pages": pages,
                "credit": {
                    "author": c["author"],
                    "illustrator": c["illustrator"],
                    "translator": c["translator"] or None,
                    "narrator": c["narrator"],
                    "source": "African Storybook",
                    "sourceTitle": c["sourceTitle"],
                    "sourceUrl": c["sourceUrl"],
                    "storybooksUrl": st["url"],
                    "license": " / ".join(versions),
                    "licenses": {
                        "text": {"name": lic_text, "url": st["textLicenseUrl"]},
                        "images": {"name": lic_img, "url": img_lic[sid]},
                        "audio": {"name": lic_aud, "url": aud_lic[sid]},
                    },
                },
            }
            print(f"  {sid} {st['title']}: {len(pages)} sayfa ({' / '.join(versions)})")

    order = lambda s: (s["level"], s["id"])  # noqa: E731
    out = {
        "schema": 1,
        "source": {
            "name": "Global Storybooks: Multilingual English Storybooks",
            "url": SITE + "/",
            "repo": "https://github.com/global-asp/storybooks-english",
            "images": "https://github.com/global-asp/gsn-imagebank",
            "audio": "https://gitlab.com/global-asp/gsn-audio",
            "note": "Stories from the African Storybook (africanstorybook.org). Images converted to WebP; text and audio unchanged.",
        },
        "stories": sorted(stories.values(), key=order),
        "skipped": sorted(skipped.values(), key=order),
    }
    index_path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", "utf-8")
    total = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"\n{len(out['stories'])} hikâye, {len(out['skipped'])} atlandı. okuma/content toplam {total / 1048576:.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
