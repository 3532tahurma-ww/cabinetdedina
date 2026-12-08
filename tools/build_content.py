"""Convert source documents (docx / md / txt / pdf) into content/library.json.

Usage:  python tools/build_content.py
Reads   sources/<Collection>/...   (extracted Drive archives)
Writes  content/library.json, content/media/<id>/..., content/pdf/<collection>/...
Stdlib only. PDFs are copied and shown with the browser's PDF viewer.
"""
import hashlib
import io
import json
import os
import re
import shutil
import sys
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

try:  # optional: shrink large images
    from PIL import Image
except ImportError:
    Image = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "sources")
OUT = os.path.join(ROOT, "content")

COLLECTIONS = [
    # folder, id, display name, kind, motto
    ("Busena Academy", "busena", "Busena Academy", "academy", "Romantik piyasa, eşleşme ve toplumsal dinamikler"),
    ("Cattleya Academy", "cattleya", "Cattleya Academy", "academy", "Edina tarihi, siyaset ve devrimler"),
    ("Claire Academy", "claire", "Claire Academy", "academy", "Psikoloji, iletişim ve manipülasyon"),
    ("Lumiera Akademia", "lumiera", "Lumiera Akademia", "academy", "Felsefe, iktidar ve sistem tasarımı"),
    ("Ophelia Academy", "ophelia", "Ophelia Academy", "academy", "Güven, kurumlar ve toplumsal inşa"),
    ("Daily", "daily", "The Daily", "daily", "Günlük bültenler"),
    ("Newspapers", "gazette", "Gazeteler", "gazette", "La Croissance, Les Faits, Le Point ve diğerleri"),
]

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
V = "{urn:schemas-microsoft-com:vml}"
MC = "{http://schemas.openxmlformats.org/markup-compatibility/2006}"
WEB_IMG = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp"}

TR = str.maketrans("çğıöşüÇĞİÖŞÜâîûÂÎÛéèêÉ", "cgiosuCGIOSUaiuAIUeeeE")


def slugify(s):
    s = s.translate(TR)
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-zA-Z0-9]+", "-", s).strip("-").lower()
    return s[:70] or "x"


SUFFIX = r"(n[ıiuü]n|[ıiuü]n|y[ıiuü]|[ıiuü]|d[ae]n?|t[ae]n?|y[ae]|[ae]|l[ae]r\w*|ndan|nden|nda|nde|na|ne)"


def clean_title(name):
    t = os.path.splitext(name)[0]
    t = re.sub(r"\(\d+\)$", "", t).strip()
    t = re.sub(r"(\w)_" + SUFFIX + r"\b", r"\1'\2", t)   # Edina_nın -> Edina'nın
    t = re.sub(r"\s*_$", " ?", t)                           # trailing ? (Windows-safe name)
    t = re.sub(r"_\s", ": ", t)                             # "X_ Y" -> "X: Y"
    t = t.replace("_", " ")
    t = re.sub(r"\s+", " ", t).strip()
    return t


# ---------------------------------------------------------------- docx

def load_numbering(z):
    fmt = {}
    try:
        root = ET.fromstring(z.read("word/numbering.xml"))
    except KeyError:
        return fmt
    abstract = {}
    for an in root.findall(W + "abstractNum"):
        aid = an.get(W + "abstractNumId")
        abstract[aid] = {lvl.get(W + "ilvl"): (lvl.find(W + "numFmt").get(W + "val") if lvl.find(W + "numFmt") is not None else "bullet")
                         for lvl in an.findall(W + "lvl")}
    for num in root.findall(W + "num"):
        ref = num.find(W + "abstractNumId")
        if ref is not None:
            fmt[num.get(W + "numId")] = abstract.get(ref.get(W + "val"), {})
    return fmt


def flag(rpr, tag):
    if rpr is None:
        return False
    el = rpr.find(W + tag)
    return el is not None and el.get(W + "val") not in ("0", "false", "none")


def wrap(segs):
    """segs: list of (text, bold, italic) -> markdown, merging equal styles."""
    merged = []
    for t, b, i in segs:
        if merged and merged[-1][1] == b and merged[-1][2] == i:
            merged[-1][0] += t
        else:
            merged.append([t, b, i])
    out = []
    for t, b, i in merged:
        if not t.strip() or not (b or i):
            out.append(t)
            continue
        lead = t[: len(t) - len(t.lstrip())]
        trail = t[len(t.rstrip()):]
        mark = "**" if b and not i else "*" if i and not b else "***"
        out.append(f"{lead}{mark}{t.strip()}{mark}{trail}")
    return "".join(out)


class Docx:
    def __init__(self, path, art_id, media_dir):
        self.z = zipfile.ZipFile(path)
        self.id = art_id
        self.media_dir = media_dir
        self.numfmt = load_numbering(self.z)
        self.rels = {}
        try:
            rr = ET.fromstring(self.z.read("word/_rels/document.xml.rels"))
            for r in rr:
                self.rels[r.get("Id")] = r.get("Target")
        except KeyError:
            pass
        self.images = {}
        self.list_counters = {}

    def image(self, rid):
        target = self.rels.get(rid)
        if not target or target.startswith("http"):
            return None
        if rid in self.images:
            return self.images[rid]
        src = "word/" + target.lstrip("/").replace("word/", "", 1) if not target.startswith("/word/") else target[1:]
        ext = os.path.splitext(src)[1].lower()
        if ext not in WEB_IMG:
            return None
        try:
            data = self.z.read(src)
        except KeyError:
            return None
        os.makedirs(self.media_dir, exist_ok=True)
        fname = os.path.basename(src)
        if Image and len(data) > 250_000 and ext != ".svg":
            try:
                im = Image.open(io.BytesIO(data))
                im.thumbnail((1600, 1600))
                if im.mode not in ("RGB", "RGBA"):
                    im = im.convert("RGBA")
                fname = os.path.splitext(fname)[0] + ".webp"
                im.save(os.path.join(self.media_dir, fname), "WEBP", quality=78)
                data = None
            except Exception:
                fname = os.path.basename(src)
        if data is not None:
            with open(os.path.join(self.media_dir, fname), "wb") as f:
                f.write(data)
        url = f"content/media/{self.id}/{fname}"
        self.images[rid] = url
        return url

    def run_segments(self, el, segs, imgs):
        """Walk el in document order, collecting text segments and image urls."""
        for child in el:
            tag = child.tag
            if tag == MC + "Fallback":
                continue
            if tag == W + "r":
                rpr = child.find(W + "rPr")
                b, i = flag(rpr, "b"), flag(rpr, "i")
                for c in child:
                    if c.tag == W + "t":
                        segs.append((c.text or "", b, i))
                    elif c.tag == W + "tab":
                        segs.append((" ", b, i))
                    elif c.tag in (W + "br", W + "cr"):
                        segs.append(("  \n", False, False))
                    elif c.tag in (W + "drawing", W + "pict", MC + "AlternateContent"):
                        for blip in c.iter(A + "blip"):
                            u = self.image(blip.get(R + "embed"))
                            if u:
                                imgs.append(u)
                        for vi in c.iter(V + "imagedata"):
                            u = self.image(vi.get(R + "id"))
                            if u:
                                imgs.append(u)
                        for p in c.iter(W + "p"):  # text boxes
                            s2 = []
                            self.run_segments(p, s2, [])
                            txt = wrap(s2).strip()
                            if txt:
                                segs.append((" " + txt + " ", False, False))
            elif tag in (W + "hyperlink", W + "smartTag", W + "sdt", W + "sdtContent", W + "ins",
                         MC + "AlternateContent", MC + "Choice", W + "fldSimple"):
                self.run_segments(child, segs, imgs)

    def paragraph(self, p):
        ppr = p.find(W + "pPr")
        style = ""
        num = None
        if ppr is not None:
            ps = ppr.find(W + "pStyle")
            style = ps.get(W + "val") if ps is not None else ""
            np_ = ppr.find(W + "numPr")
            if np_ is not None and np_.find(W + "numId") is not None:
                ilvl = np_.find(W + "ilvl")
                num = (np_.find(W + "numId").get(W + "val"), ilvl.get(W + "val") if ilvl is not None else "0")
        segs, imgs = [], []
        self.run_segments(p, segs, imgs)
        plain = "".join(t for t, _, _ in segs).strip()
        lines = [f"![]({u})" for u in imgs]
        if not plain:
            return lines
        m = re.match(r"(?i)heading\s?(\d)|ba.l.k\s?(\d)", style)
        if style == "Title":
            lines.append("## " + plain)
        elif m:
            lvl = int(m.group(1) or m.group(2))
            lines.append("#" * min(lvl + 1, 5) + " " + plain)
        elif num or style in ("ListParagraph", "ListBullet", "ListNumber"):
            text = wrap(segs).strip()
            nid, ilvl = num or ("", "0")
            fmt = self.numfmt.get(nid, {}).get(ilvl, "bullet" if style != "ListNumber" else "decimal")
            indent = "  " * int(ilvl or 0)
            if fmt == "bullet" or not num:
                lines.append(f"{indent}- {text}")
            else:
                key = (nid, ilvl)
                self.list_counters[key] = self.list_counters.get(key, 0) + 1
                lines.append(f"{indent}{self.list_counters[key]}. {text}")
        elif all(b for t, b, _ in segs if t.strip()) and len(plain) < 120 and not plain.endswith((".", ",", ";")):
            lines.append("#### " + plain)
        else:
            lines.append(wrap(segs).strip())
        return lines

    def table(self, tbl):
        rows = []
        for tr in tbl.findall(W + "tr"):
            cells = []
            for tc in tr.findall(W + "tc"):
                parts = []
                for p in tc.iter(W + "p"):
                    s = []
                    self.run_segments(p, s, [])
                    t = wrap(s).strip()
                    if t:
                        parts.append(t)
                cells.append(" ".join(parts).replace("|", "/").replace("\n", " "))
            rows.append(cells)
        if not rows:
            return []
        n = max(len(r) for r in rows)
        rows = [r + [""] * (n - len(r)) for r in rows]
        out = ["| " + " | ".join(rows[0]) + " |", "|" + "---|" * n]
        out += ["| " + " | ".join(r) + " |" for r in rows[1:]]
        return out

    def blocks(self, el):
        out = []
        for child in el:
            if child.tag == W + "p":
                out.extend(self.paragraph(child))
            elif child.tag == W + "tbl":
                out.append("\n".join(self.table(child)))
            elif child.tag in (W + "sdt", W + "sdtContent", W + "customXml"):
                out.extend(self.blocks(child))
        return out

    def markdown(self):
        root = ET.fromstring(self.z.read("word/document.xml"))
        body = root.find(W + "body")
        blocks = self.blocks(body)
        md, prev_list = [], False
        for b in blocks:
            is_list = bool(re.match(r"\s*(- |\d+\. )", b))
            md.append(b if (is_list and prev_list) else "\n" + b)
            prev_list = is_list
        return "\n".join(md).strip()

    def created(self):
        try:
            core = self.z.read("docProps/core.xml").decode("utf8")
            m = re.search(r"<dcterms:created[^>]*>([^<]+)<", core)
            return m.group(1)[:10] if m else None
        except KeyError:
            return None


# ---------------------------------------------------------------- main

def file_date(path):
    return datetime.fromtimestamp(os.path.getmtime(path), timezone.utc).strftime("%Y-%m-%d")


NOISE = {"busena", "cattleya", "claire", "lumiera", "academy", "akademia", "akademisi", "makale", "makalesi", "md"}


def tr_title(s):
    if s != s.upper():
        return s
    low = s.replace("I", "ı").replace("İ", "i").lower()
    return " ".join(w[:1].replace("i", "İ").replace("ı", "I").upper() + w[1:] if len(w) > 2 or i == 0 else w
                    for i, w in enumerate(low.split()))


def best_heading(md, title):
    """Pick the heading near the top that best matches the (ASCII) file name."""
    fw = set(slugify(title).split("-")) - NOISE
    best, score = None, 0
    for line in md.splitlines()[:20]:
        m = re.match(r"#{1,5}\s+(.+)", line.strip())
        if not m:
            continue
        t = re.sub(r"[*_`]", "", m.group(1)).strip()
        if not 3 < len(t) < 140 or re.search(r"\s(ve|ile|and)$", t):
            continue
        s = len(fw & set(slugify(t).split("-")))
        if s > score:
            best, score = t, s
    return tr_title(best) if best and score >= max(1, min(2, len(fw)), len(fw) // 2) else None


def natural_key(s):
    return [int(x) if x.isdigit() else x.lower() for x in re.split(r"(\d+)", s)]


def main():
    if not os.path.isdir(SRC):
        sys.exit("sources/ not found")
    for sub in ("media", "pdf"):
        shutil.rmtree(os.path.join(OUT, sub), ignore_errors=True)
    os.makedirs(OUT, exist_ok=True)

    collections, articles, seen_ids = [], [], set()
    for folder, cid, name, kind, motto in COLLECTIONS:
        base = os.path.join(SRC, folder)
        if not os.path.isdir(base):
            continue
        collections.append({"id": cid, "name": name, "kind": kind, "motto": motto})
        hashes = set()
        files = []
        for dp, _, fns in os.walk(base):
            for fn in fns:
                files.append(os.path.join(dp, fn))
        for path in sorted(files, key=natural_key):
            ext = os.path.splitext(path)[1].lower()
            if ext not in (".docx", ".md", ".txt", ".pdf"):
                continue
            with open(path, "rb") as f:
                h = hashlib.sha1(f.read()).hexdigest()
            if h in hashes:  # duplicate inside the same collection
                continue
            copy = re.match(r"(.+)\(\d+\)(\.\w+)$", path)
            if copy and os.path.exists(copy.group(1) + copy.group(2)):  # "X(1).docx" next to "X.docx"
                continue
            hashes.add(h)
            rel = os.path.relpath(os.path.dirname(path), base)
            group = "" if rel == "." else " / ".join(clean_title(p) for p in rel.split(os.sep))
            group = re.sub(r"^L ", "L'", group.replace("L_", "L'"))
            fname = os.path.basename(path)
            title = clean_title(fname)
            aid = f"{cid}-{slugify(title)}"
            while aid in seen_ids:
                aid += "-2"
            seen_ids.add(aid)
            art = {"id": aid, "collection": cid, "group": group, "title": title,
                   "type": ext[1:], "date": file_date(path), "body": ""}
            try:
                if ext == ".docx":
                    d = Docx(path, aid, os.path.join(OUT, "media", aid))
                    art["body"] = d.markdown()
                    art["date"] = d.created() or art["date"]
                elif ext in (".md", ".txt"):
                    with open(path, encoding="utf-8-sig", errors="replace") as f:
                        art["body"] = f.read().strip()
                    if ext == ".txt":
                        art["type"] = "md"
                else:
                    dest = os.path.join(OUT, "pdf", cid)
                    os.makedirs(dest, exist_ok=True)
                    pname = slugify(os.path.splitext(fname)[0]) + ".pdf"
                    shutil.copyfile(path, os.path.join(dest, pname))
                    art["file"] = f"content/pdf/{cid}/{pname}"
            except Exception as e:  # keep going, report at the end
                print(f"  ! {fname}: {e}")
                continue
            if art["body"]:
                if "_" in fname or " " not in fname:  # file-system style name: prefer the document's own title
                    art["title"] = best_heading(art["body"], title) or title
                art["words"] = len(re.findall(r"\w+", art["body"]))
            if art["title"] == art["title"].lower():
                art["title"] = " ".join(w[:1].upper() + w[1:] for w in art["title"].replace("-", " ").split())
            if cid == "daily":
                m = re.search(r"(\d+)", fname)
                art["issue"] = int(m.group(1)) if m else 0
                art["title"] = f"The Daily — Sayı {art['issue']}"
            articles.append(art)
            print(f"  {cid:9} {art['type']:4} {art.get('words', 0):6}  {art['title']}")

    lib = {"generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "collections": collections, "articles": articles}
    with open(os.path.join(OUT, "library.json"), "w", encoding="utf-8") as f:
        json.dump(lib, f, ensure_ascii=False, separators=(",", ":"))
    print(f"\n{len(articles)} articles -> content/library.json")


if __name__ == "__main__":
    main()
