#!/usr/bin/env python3
"""Hikâye atölyesi resim bankası: Pratham Books pb-imagebank'tan (https://github.com/global-asp/pb-imagebank) seçilmiş resimler.

Kullanım (Pillow gerekir):
  python3 scripts/hikaye-resim.py kur 0006/03 0012/05 ...   seçime ekler (hikâye/sayfa), indirir, küçültür
  python3 scripts/hikaye-resim.py cikar 0006-03 ...          seçimden çıkarır, dosyalarını siler
  python3 scripts/hikaye-resim.py                            hikaye/content/resimler.json'daki seçimi yeniden kurar (eksikleri indirir)

- Lisans her resim için deponun metadata/<hikâye>.md tablosundan okunur; yalnız "CC BY 4.0" ya da "Public Domain" olan resim
  girer, öbürleri reddedilir. Künye (hikâye adı, bağlantısı, yazar, çizer, lisans) her kayda yazılır.
- Resim medium klasöründen alınır, en çok 640x480 WebP (kalite 72) ve 200x150 küçük resim (kalite 60) olarak kaydedilir.
- Etiketler (Türkçe konu düğmeleri) ve arama sözcükleri İngilizce açıklamadan sözlükle üretilir (makine çevirisi yok).
- Resimler gözle seçildi: korkutucu, şiddet, ağlayan/üzgün, yazılı, çıplak ya da dinî öğe içeren resim seçilmez.
  Yeni resim eklerken de önce gözle bak. Yapay zekâyla üretilmiş resim yoktur."""
import io, json, os, re, sys, urllib.request

KOK = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
JSON_YOL = os.path.join(KOK, "hikaye", "content", "resimler.json")
RESIM = os.path.join(KOK, "hikaye", "resim")
HAM = "https://raw.githubusercontent.com/global-asp/pb-imagebank/master/"

ETIKET = [  # (kimlik, Türkçe ad, İngilizce açıklamada aranan kelimeler)
    ("uzay", "Uzay ve gökyüzü", r"space|moon|stars?|starry|planet|rocket|astronaut|alien|comet|telescope|night|sky|earth|world"),
    ("hayvan", "Hayvanlar", r"cats?|kitten|dogs?|puppy|elephants?|birds?|cows?|goats?|monkeys?|rabbits?|frogs?|butterfl\w+|bees?|horses?|owls?|crows?|ducks?|hens?|parrots?|peacocks?|squirrels?|bears?|deer|fawn|turtles?|tortoise|crabs?|whales?|fish(es)?|clownfish|triggerfish|grouper|octopus|giraffes?|zebras?|camels?|mice|mouse|rats?|ants?|snails?|sheep|donkeys?|buffalo|animals?|creatures?|swans?|sparrows?|vulture|dinosaur|manta|ray|insects?|nest"),
    ("doga", "Doğa", r"forest|trees?|flowers?|garden\w*|river|mountains?|hills?|fields?|leaf|leaves|grass|jungle|pond|lake|plants?|mushrooms?|branch|stone|rock|desert|farm|autumn"),
    ("deniz", "Deniz ve su", r"sea|ocean|beach|waves?|underwater|boats?|ship|island|sail\w*|rowing|swimming|splashing|water|marine|coral|reef|dive"),
    ("hava", "Hava", r"rain\w*|clouds?|cloudy|rainbow|snow|wind|umbrellas?|sun|sunny|shining|summer"),
    ("cocuk", "Çocuklar ve aile", r"girls?|boys?|child(ren)?|kids|friends|baby|family|brother|sister|grandmother|grandfather|mother|father|son|woman|women|man|men"),
    ("ev", "Ev, okul, şehir", r"house|home|village|city|town|market|school|street|kitchen|room|classroom|shop|library|road|bridge|building|window|door|terrace|bed|table|wall|gate|park|fair"),
    ("tasit", "Taşıtlar", r"bus|train|boats?|cars?|bicycle|cycle|plane|aeroplane|helicopter|ship|truck|auto|motorcycle|vehicles?|balloon|rocket"),
    ("yemek", "Yemek", r"food|fruits?|mangoes|mango|banana|apple|cake|eat\w*|cook\w*|lunch|dinner|vegetables?|bread|ice cream|cream|sweets|tea|biscuits|milk|picnic|potatoes|jalebis|dining|drinking"),
    ("oyun", "Oyun ve eğlence", r"play\w*|danc\w*|sing\w*|kites?|ball|games?|music|drums|laugh\w*|smil\w*|happ\w*|jump\w*|swing|toys?|teddy|paint\w*|draw\w*|read\w*|books?|fun|celebrat\w*|birthday|festival|holi|magic\w*|enjoy\w*|radio"),
]
# İngilizce açıklama kelimesi → Türkçe arama sözcükleri (yalnız arama içindir; ekranda gösterilmez)
SOZLUK = {
    "girl": "kız", "girls": "kızlar kız", "boy": "oğlan erkek çocuk", "boys": "oğlanlar çocuk", "child": "çocuk", "children": "çocuklar çocuk",
    "kids": "çocuklar", "friends": "arkadaşlar arkadaş", "baby": "bebek", "family": "aile", "brother": "kardeş abi", "sister": "kardeş abla",
    "grandmother": "büyükanne nine babaanne anneanne", "grandfather": "dede büyükbaba", "mother": "anne", "father": "baba", "son": "oğul",
    "woman": "kadın teyze", "women": "kadınlar", "man": "adam amca", "men": "adamlar", "explorer": "kâşif", "explorers": "kâşifler kâşif",
    "astronaut": "astronot", "farmer": "çiftçi", "magician": "sihirbaz",
    "space": "uzay", "moon": "ay", "star": "yıldız", "stars": "yıldızlar yıldız", "starry": "yıldızlı yıldız", "planet": "gezegen",
    "rocket": "roket", "alien": "uzaylı", "sky": "gökyüzü gök", "night": "gece", "earth": "dünya", "world": "dünya", "sun": "güneş",
    "cat": "kedi", "cats": "kediler kedi", "dog": "köpek", "puppy": "yavru köpek", "elephant": "fil", "bird": "kuş", "birds": "kuşlar kuş",
    "cow": "inek", "goat": "keçi", "monkey": "maymun", "rabbit": "tavşan", "frog": "kurbağa", "butterfly": "kelebek", "butterflies": "kelebekler kelebek",
    "bee": "arı", "horse": "at", "owl": "baykuş", "crow": "karga", "crows": "kargalar karga", "duck": "ördek", "hen": "tavuk", "parrot": "papağan",
    "peacock": "tavus kuşu", "squirrel": "sincap", "squirrels": "sincaplar sincap", "bear": "ayı", "deer": "geyik", "fawn": "yavru geyik ceylan",
    "turtle": "kaplumbağa", "tortoise": "kaplumbağa", "crab": "yengeç", "whale": "balina", "fish": "balık", "fishes": "balıklar balık",
    "clownfish": "palyaço balığı balık", "octopus": "ahtapot", "giraffe": "zürafa", "camel": "deve", "mice": "fareler fare", "mouse": "fare",
    "rat": "fare", "ant": "karınca", "ants": "karıncalar karınca", "snail": "salyangoz", "sheep": "koyun", "donkey": "eşek", "buffalo": "manda",
    "animals": "hayvanlar hayvan", "animal": "hayvan", "creatures": "canlılar hayvan", "swans": "kuğular kuğu", "sparrow": "serçe",
    "vulture": "akbaba", "dinosaur": "dinozor", "manta": "vatoz", "nest": "yuva", "coral": "mercan", "reef": "resif mercan",
    "forest": "orman", "tree": "ağaç", "trees": "ağaçlar ağaç", "flower": "çiçek", "flowers": "çiçekler çiçek", "garden": "bahçe",
    "gardening": "bahçe", "river": "nehir dere", "mountain": "dağ", "hill": "tepe", "hills": "tepeler tepe", "field": "tarla çayır",
    "leaves": "yapraklar yaprak", "grass": "çimen ot", "jungle": "orman", "pond": "gölet", "lake": "göl", "plants": "bitkiler bitki",
    "mushrooms": "mantarlar mantar", "branch": "dal", "stone": "taş", "rock": "kaya", "desert": "çöl", "farm": "çiftlik", "autumn": "sonbahar",
    "sea": "deniz", "ocean": "okyanus deniz", "beach": "plaj kumsal", "waves": "dalgalar dalga", "underwater": "su altı deniz",
    "boat": "kayık tekne", "boats": "kayıklar tekne", "ship": "gemi", "island": "ada", "sailing": "yelken", "rowing": "kürek",
    "swimming": "yüzmek", "water": "su",
    "rain": "yağmur", "raining": "yağmur", "raincoat": "yağmurluk", "cloud": "bulut", "clouds": "bulutlar bulut", "cloudy": "bulutlu",
    "rainbow": "gökkuşağı", "snow": "kar", "wind": "rüzgâr rüzgar", "umbrella": "şemsiye", "umbrellas": "şemsiye", "summer": "yaz",
    "house": "ev", "home": "ev", "village": "köy", "city": "şehir", "market": "pazar", "school": "okul", "street": "sokak",
    "kitchen": "mutfak", "room": "oda", "classroom": "sınıf okul", "library": "kütüphane", "road": "yol", "bridge": "köprü",
    "building": "bina", "window": "pencere", "door": "kapı", "terrace": "teras dam", "bed": "yatak", "table": "masa", "park": "park",
    "fair": "panayır", "tent": "çadır",
    "bus": "otobüs", "train": "tren", "car": "araba", "cars": "arabalar araba", "bicycle": "bisiklet", "plane": "uçak", "aeroplane": "uçak",
    "helicopter": "helikopter", "auto": "üç tekerlekli taksi", "motorcycle": "motosiklet", "balloon": "balon", "truck": "kamyon",
    "food": "yemek", "fruits": "meyveler meyve", "mango": "mango", "mangoes": "mango", "banana": "muz", "cake": "pasta", "eating": "yemek yiyor",
    "lunch": "öğle yemeği", "vegetables": "sebzeler sebze", "cream": "dondurma", "sweets": "tatlılar şeker", "tea": "çay",
    "biscuits": "bisküvi", "potatoes": "patates", "picnic": "piknik",
    "playing": "oynamak oyun", "dancing": "dans", "singing": "şarkı", "kite": "uçurtma", "kites": "uçurtmalar uçurtma", "ball": "top",
    "music": "müzik", "drums": "davul", "laughing": "gülmek", "smiling": "gülümsemek", "happily": "mutlu", "jumping": "zıplamak",
    "swing": "salıncak", "toys": "oyuncaklar oyuncak", "teddy": "oyuncak ayı", "painting": "resim boya", "paint": "boya",
    "drawing": "resim çizmek", "reading": "okumak kitap", "books": "kitaplar kitap", "birthday": "doğum günü", "festival": "bayram şenlik",
    "magic": "sihir", "radio": "radyo", "flying": "uçmak", "running": "koşmak", "climbing": "tırmanmak", "sleeping": "uyumak",
    "walking": "yürümek", "ladder": "merdiven", "box": "kutu", "gift": "hediye", "hat": "şapka", "cap": "şapka",
}


def lisans_oku(md):
    """metadata/<hikâye>.md → (hikâye bilgisi, {"01.jpg": {...}})"""
    ilk = md.splitlines()[0]
    m = re.search(r"story \[(.+?)\]\((https?://[^)]+)\)(?: by ?(.*?))?\.\s*$", ilk)
    hik = {"baslik": m.group(1), "url": m.group(2), "yazar": (m.group(3) or "").strip()} if m else {"baslik": "", "url": "", "yazar": ""}
    sat = {}
    for line in md.splitlines():
        if not re.match(r"^\d+\.jpg\s*\|", line):
            continue
        p = [x.strip() for x in line.split("|")]
        if len(p) < 4:
            continue
        lic = p[3]
        if "creativecommons.org/licenses/by/4.0" in lic or lic.startswith("CC BY 4.0"):
            L = "CC BY 4.0"
        elif lic.startswith("Public Domain"):
            L = "Public Domain"
        else:
            L = None
        sat[p[0]] = {"en": p[1], "cizer": p[2], "lisans": L}
    return hik, sat


def indir(yol):
    with urllib.request.urlopen(HAM + yol, timeout=60) as r:
        return r.read()


def etiketler(en):
    t = en.lower()
    return [k for k, _, r in ETIKET if re.search(r"\b(" + r + r")\b", t)]


def arama(en):
    out = []
    for w in re.findall(r"[a-z]+", en.lower()):
        for s in SOZLUK.get(w, "").split():
            if s not in out:
                out.append(s)
    return out


def kur(ids, eski):
    from PIL import Image
    os.makedirs(os.path.join(RESIM, "k"), exist_ok=True)
    meta_onbellek, kayitlar, red = {}, [], []
    for i in ids:
        hik_no, sayfa = i.replace("-", "/").split("/")
        if hik_no not in meta_onbellek:
            meta_onbellek[hik_no] = lisans_oku(indir("metadata/%s.md" % hik_no).decode("utf-8"))
        hik, sat = meta_onbellek[hik_no]
        s = sat.get(sayfa + ".jpg")
        if not s or not s["lisans"]:
            red.append((i, "lisans bulunamadı ya da CC BY 4.0 / kamu malı değil"))
            continue
        kimlik = hik_no + "-" + sayfa
        b = os.path.join(RESIM, kimlik + ".webp")
        k = os.path.join(RESIM, "k", kimlik + ".webp")
        if not (os.path.exists(b) and os.path.exists(k)):
            im = Image.open(io.BytesIO(indir("medium/%s/%s.jpg" % (hik_no, sayfa)))).convert("RGB")
            buyuk = im.copy(); buyuk.thumbnail((640, 480), Image.LANCZOS); buyuk.save(b, "WEBP", quality=72, method=6)
            kucuk = im.copy(); kucuk.thumbnail((200, 150), Image.LANCZOS); kucuk.save(k, "WEBP", quality=60, method=6)
        with Image.open(b) as im:
            w, h = im.size
        e = eski.get(kimlik, {})
        kayitlar.append({
            "id": kimlik, "w": w, "h": h, "en": s["en"],
            "etiket": e.get("etiket") or etiketler(s["en"]), "ara": e.get("ara") or arama(s["en"]),
            "kunye": {"hikaye": hik["baslik"], "url": hik["url"], "yazar": hik["yazar"], "cizer": s["cizer"], "lisans": s["lisans"],
                      "lisansUrl": "https://creativecommons.org/licenses/by/4.0/" if s["lisans"] == "CC BY 4.0" else ""}})
    return kayitlar, red


def main():
    eski_json = json.load(open(JSON_YOL, encoding="utf-8")) if os.path.exists(JSON_YOL) else {"resimler": []}
    eski = {r["id"]: r for r in eski_json.get("resimler", [])}
    ids = list(eski.keys())
    arg = sys.argv[1:]
    if arg and arg[0] == "kur":
        for x in arg[1:]:
            x = x.replace("/", "-")
            if x not in ids:
                ids.append(x)
    elif arg and arg[0] == "cikar":
        for x in arg[1:]:
            x = x.replace("/", "-")
            if x in ids:
                ids.remove(x)
            for p in (os.path.join(RESIM, x + ".webp"), os.path.join(RESIM, "k", x + ".webp")):
                if os.path.exists(p):
                    os.remove(p)
    kayitlar, red = kur(ids, eski)
    out = {
        "schema": 1,
        "kaynak": {"ad": "Pratham Books resim bankası (pb-imagebank)", "url": "https://github.com/global-asp/pb-imagebank",
                   "not": "Resimler StoryWeaver'daki Pratham Books hikâyelerinden; küçültülüp WebP'ye çevrildi, başka değişiklik yok."},
        "etiketler": [{"id": k, "ad": ad} for k, ad, _ in ETIKET],
        "resimler": kayitlar,
    }
    with open(JSON_YOL, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")
    for i, n in red:
        print("REDDEDİLDİ", i, n)
    print(len(kayitlar), "resim")


if __name__ == "__main__":
    main()
