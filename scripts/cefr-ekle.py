#!/usr/bin/env python3
"""Kelime Kâşifi: kelimelere CEFR-J seviyesi ("cefr": "A1" | "A2" | "B1") ekler.

Kaynak: The CEFR-J Wordlist Version 1.6. Compiled by Yukio Tono, Tokyo University of Foreign Studies.
https://www.cefr-j.org/download.html (araştırma, eğitim ve ticari kullanım kaynak gösterilerek serbest;
ayrıntı README'de). Liste depoya kopyalanmaz: betik onu indirir (önbellek: ~/.cache/gulce-evren/),
yalnız bizim kelimelerimize düşen seviyeyi kelimeler.json'a yazar.

Kullanım:
  python3 scripts/cefr-ekle.py              # kelimeler.json'u günceller
  python3 scripts/cefr-ekle.py --kuru       # yalnız sayar, dosyaya yazmaz
  python3 scripts/cefr-ekle.py --kaynak "CEFR-J Wordlist Ver1.6.xlsx"   # elle indirilmiş xlsx ya da zip

Yeniden çalıştırılabilir: her çalışmada bütün kelimelerin seviyesi baştan hesaplanır (yeni eklenen Novakid
kelimeleri de etiketlenir, eskiler değişmez). Listede olmayan ya da B2 olan kelimede "cefr" alanı yazılmaz
(varsa silinir). Dosya satır satır düzenlenir: yalnız kelime satırlarındaki "cefr" alanı değişir.

Eşleme: kelime küçük harfe çevrilir; tam eşleşme yoksa tire/boşluk değişkeni ve çoğul ekinin atıldığı hâl
denenir (apples -> apple, berries -> berry, boxes -> box). Bir başlık birden çok sözcük türüyle geçiyorsa
en düşük seviye alınır. Çok kelimeli ifadeler listede aynen yoksa etiketsiz kalır.
"""
import argparse
import io
import json
import os
import re
import sys
import urllib.request
import zipfile
import xml.etree.ElementTree as ET

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BANKA = os.path.join(KOK, "kelime", "content", "kelimeler.json")
URL = "https://www.cefr-j.org/data/CEFRJ_wordlist_ver1.6.zip"
ONBELLEK = os.path.join(os.path.expanduser("~"), ".cache", "gulce-evren", "CEFRJ_wordlist_ver1.6.zip")
SEVIYE = ["A1", "A2", "B1", "B2"]
IZINLI = {"A1", "A2", "B1"}
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}


def kaynak_oku(yol):
    """xlsx ya da xlsx içeren zip -> xlsx baytları"""
    with open(yol, "rb") as f:
        veri = f.read()
    z = zipfile.ZipFile(io.BytesIO(veri))
    if "xl/workbook.xml" in z.namelist():
        return veri
    adlar = [n for n in z.namelist() if n.lower().endswith(".xlsx")]
    if not adlar:
        sys.exit("Kaynakta xlsx yok: " + yol)
    return z.read(adlar[0])


def indir():
    if os.path.exists(ONBELLEK):
        return ONBELLEK
    os.makedirs(os.path.dirname(ONBELLEK), exist_ok=True)
    print("CEFR-J Wordlist indiriliyor:", URL)
    req = urllib.request.Request(URL, headers={"User-Agent": "gulce-evren-cefr/1"})
    with urllib.request.urlopen(req, timeout=60) as r:
        veri = r.read()
    with open(ONBELLEK + ".tmp", "wb") as f:
        f.write(veri)
    os.replace(ONBELLEK + ".tmp", ONBELLEK)
    return ONBELLEK


def sozluk(xlsx):
    """"ALL_sep" sayfası: başlık -> en düşük seviye"""
    z = zipfile.ZipFile(io.BytesIO(xlsx))
    wb = ET.fromstring(z.read("xl/workbook.xml"))
    rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    hedef = {r.get("Id"): r.get("Target") for r in rels}
    sayfa = None
    for s in wb.find("m:sheets", NS):
        if s.get("name") == "ALL_sep":
            sayfa = hedef[s.get("{%s}id" % NS["r"])]
    if not sayfa:
        sys.exit("Kaynakta ALL_sep sayfası yok")
    sayfa = "xl/" + sayfa.lstrip("/").replace("xl/", "", 1)
    ss = [''.join(t.text or '' for t in si.iter("{%s}t" % NS["m"]))
          for si in ET.fromstring(z.read("xl/sharedStrings.xml"))]
    out = {}
    satirlar = ET.fromstring(z.read(sayfa)).find("m:sheetData", NS)
    for satir in satirlar:
        hucre = {}
        for c in satir:
            v = c.find("m:v", NS)
            if v is None:
                continue
            deger = ss[int(v.text)] if c.get("t") == "s" else v.text
            hucre[re.sub(r"\d+", "", c.get("r"))] = (deger or "").strip()
        bas, sev = hucre.get("A", "").lower(), hucre.get("C", "")
        if not bas or sev not in SEVIYE:
            continue
        if bas not in out or SEVIYE.index(sev) < SEVIYE.index(out[bas]):
            out[bas] = sev
    if len(out) < 5000:
        sys.exit("Kaynak beklenenden küçük (%d başlık); dosya bozuk olabilir" % len(out))
    return out


def tekil(s):
    if re.search(r"[^aeiou]ies$", s):
        return [s[:-3] + "y"]
    if re.search(r"(s|x|z|ch|sh)es$", s):
        return [s[:-2]]
    if s.endswith("s") and not s.endswith("ss"):
        return [s[:-1]]
    return []


def seviye(en, sz):
    s = re.sub(r"\s+", " ", en.strip().lower())
    aday = [s, s.replace("-", " "), s.replace(" ", "-"), s.replace(" ", "")]
    bas, _, son = s.rpartition(" ")
    for t in tekil(son):
        aday.append((bas + " " if bas else "") + t)
    for a in aday:
        if a in sz:
            return sz[a] if sz[a] in IZINLI else None
    return None


KELIME_SATIRI = re.compile(r'^(\s*)(\{ "id": .*\})(,?)\s*$')


def main():
    ap = argparse.ArgumentParser(description="kelimeler.json'a CEFR-J seviyesi ekler")
    ap.add_argument("--kaynak", help="elle indirilmiş CEFR-J xlsx ya da zip")
    ap.add_argument("--kuru", action="store_true", help="dosyaya yazma, yalnız say")
    a = ap.parse_args()
    sz = sozluk(kaynak_oku(a.kaynak or indir()))

    with open(BANKA, encoding="utf-8") as f:
        metin = f.read()
    sayac = {"A1": 0, "A2": 0, "B1": 0, "yok": 0}
    degisen, etiketsiz = 0, []
    satirlar = metin.split("\n")
    for i, satir in enumerate(satirlar):
        m = KELIME_SATIRI.match(satir)
        if not m:
            continue
        w = json.loads(m.group(2))
        sev = seviye(w["en"], sz)
        sayac[sev or "yok"] += 1
        if not sev:
            etiketsiz.append(w["en"])
        govde = re.sub(r', "cefr": "[^"]*"', "", m.group(2))
        if sev:
            govde = govde[:-2].rstrip() + ', "cefr": "' + sev + '" }'
        yeni = m.group(1) + govde + m.group(3)
        if yeni != satir:
            satirlar[i] = yeni
            degisen += 1
    yeni_metin = "\n".join(satirlar)

    # denetim: JSON bozulmadı, yalnız cefr alanı değişti
    eski, yeni = json.loads(metin), json.loads(yeni_metin)
    for ge, gy in zip(eski["groups"], yeni["groups"]):
        for we, wy in zip(ge["words"], gy["words"]):
            we.pop("cefr", None)
            c = wy.pop("cefr", None)
            assert we == wy and (c is None or c in IZINLI), we["id"]
    toplam = sum(len(g["words"]) for g in yeni["groups"])
    assert toplam == sum(sayac.values()), "her kelime satırı tek satırda olmalı (%d / %d)" % (toplam, sum(sayac.values()))

    if not a.kuru and degisen:
        with open(BANKA, "w", encoding="utf-8") as f:
            f.write(yeni_metin)
    print("Kelime: %d · A1 %d · A2 %d · B1 %d · etiketsiz %d · değişen satır %d%s" % (
        toplam, sayac["A1"], sayac["A2"], sayac["B1"], sayac["yok"], degisen, " (kuru)" if a.kuru else ""))
    if etiketsiz:
        print("Etiketsiz:", ", ".join(etiketsiz))


if __name__ == "__main__":
    main()
