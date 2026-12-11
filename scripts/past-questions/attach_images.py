"""
Attach the paper's own picture to the questions that need one.

The importer reads only text, so a question that says "the diagram below" or
"in the circuit of Fig. 3" lost the picture it refers to. This finds the page
the question is printed on, cuts out the drawing the question needs, stores it
next to the app, and points the question at it.

Run from quizai/:
    py -3 scripts/past-questions/attach_images.py --redo
    py -3 scripts/past-questions/attach_images.py --preview 6   # look first

How the cut is chosen:
    1. The question names a figure ("Fig. 3", "Figure Q3(b)") and the paper
       prints that label: the cut is the drawing above that label, plus the
       label. The label is located word by word, so a line printed as
       "Fig. 1    Fig. 2" still points at the right drawing.
    2. No label: the cut is the question's own area, from its first line to
       the line that starts the next question.
    3. Nothing found: the whole page is stored.
"""

import argparse
import hashlib
import json
import re
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "papers"
QUESTIONS = ROOT / ".ollin-questions.json"
PAPER_DIRS = [ROOT.parent / "files"]
CACHE = ROOT / ".cache"

def needs_picture(question: dict) -> bool:
    """True when the question cannot be answered without seeing something.

    The picture words may sit in the question or in its options.
    """
    text = [question.get("preamble") or "", question.get("question_text") or ""]
    options = question.get("options")
    if isinstance(options, list):
        text.extend(str(o) for o in options)
    return bool(NEEDS_PICTURE.search(" ".join(text)))


NEEDS_PICTURE = re.compile(
    r"(fig(?:ure)?\.?\s*(?:q\s*)?\d)"
    r"|((figure|diagram|graph|chart|sketch|circuit|schematic|table)[^.]{0,60}?"
    r"(shown|below|above|given|in the))"
    r"|((shown|below|above)[^.]{0,60}?"
    r"(figure|diagram|graph|chart|sketch|circuit|schematic))",
    re.I,
)
# A line that starts the next question, so a cut stops before it. Option lines
# ("A.", "(a)") are not question starts: they belong to the question.
QUESTION_START = re.compile(r"^\s*(\d{1,2}\s*[.)]|Q\s*\d|Question\s+\d|SECTION\b)", re.I)
MAX_WIDTH = 900
MATCH_PREFIX = 55
PAD = 10  # points of margin around a cut picture


def norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def pdf_files():
    seen = set()
    for base in PAPER_DIRS:
        if not base.exists():
            continue
        for path in sorted(base.rglob("*")):
            if path.suffix.lower() != ".pdf":
                continue
            key = path.name.lower()
            if key in seen:
                continue
            seen.add(key)
            yield path


def page_texts(path: Path):
    try:
        doc = pymupdf.open(path)
    except Exception:
        return []
    pages = []
    try:
        for number in range(doc.page_count):
            try:
                pages.append((number, norm(doc[number].get_text("text"))))
            except Exception:
                pages.append((number, ""))
    finally:
        doc.close()
    return pages


def anchor_block(blocks, stem: str):
    """The block of text the question was read from.

    A question whose words the AI reworded shares no exact run with the paper,
    so the block that carries most of its words stands in. The page was found
    the same way, so this block is on the same page.
    """
    exact = next((b for b in blocks if stem in norm(b[4])), None)
    if exact is not None:
        return exact
    words = [w for w in stem.split() if len(w) > 3]
    if len(words) < 4:
        return None
    best = (0.0, None)
    for block in blocks:
        block_words = set(norm(block[4]).split())
        share = sum(1 for w in words if w in block_words) / len(words)
        if share > best[0]:
            best = (share, block)
    return best[1] if best[0] >= 0.6 else None


def figure_ref(stem: str):
    """The figure a question names: ("3", "b") for "Fig. 3(b)", else None."""
    match = re.search(
        r"fig(?:ure)?\.?\s*(?:q\s*)?(\d{1,2})\s*(?:\(\s*([a-z0-9]{1,3})\s*\))?", stem, re.I
    )
    if not match:
        return None
    return match.group(1), (match.group(2) or "").lower()


FIG_TOKEN = re.compile(r"(?:fig(?:ure)?)\.?", re.I)


def figure_labels(page: pymupdf.Page):
    """Every printed figure caption: its number, its letter and where it sits.

    Only a line that STARTS with "Fig." is a caption. A question that says
    "in the circuit of Fig. 3" mentions a figure but does not label one, and a
    sentence that begins "Figure Q3(b) is a beam…" is prose, not a caption, so
    it is ignored too.
    """
    lines: dict[tuple[int, int], list[tuple]] = {}
    for word in page.get_text("words"):
        lines.setdefault((word[5], word[6]), []).append(word)

    labels = []
    for words in lines.values():
        words.sort(key=lambda w: w[7])
        if len(words) > 10 or not words:
            continue
        first = words[0][4]
        # "Fig. 1" or "Fig.1" or "Figure 3(b)" as the first word of the line.
        single = re.fullmatch(
            r"(?:" + FIG_TOKEN.pattern + r")(?:q)?(\d{1,2})(?:\(\s*([a-z])\s*\))?",
            first,
            re.I,
        )
        if single:
            labels.append(
                {
                    "number": single.group(1),
                    "letter": (single.group(2) or "").lower(),
                    "x": (words[0][0] + words[0][2]) / 2,
                    "top": words[0][1],
                    "bottom": words[0][3],
                }
            )
            continue
        if not FIG_TOKEN.fullmatch(first):
            continue
        for i in range(1, len(words)):
            number = re.fullmatch(r"(?:q)?(\d{1,2})(?:\(\s*([a-z])\s*\))?", words[i][4], re.I)
            if not number:
                continue
            labels.append(
                {
                    "number": number.group(1),
                    "letter": (number.group(2) or "").lower(),
                    "x": (words[i][0] + words[i][2]) / 2,
                    "top": words[0][1],
                    "bottom": words[i][3],
                }
            )
    return labels


def picture_parts(page: pymupdf.Page):
    """Every drawn or pictured part on the page, as rectangles."""
    parts = []
    for drawing in page.get_drawings():
        rect = drawing.get("rect")
        if not rect or rect.height <= 4 or rect.width <= 4:
            continue
        fill = drawing.get("fill")
        # A yellow marker band is not part of a drawing.
        if fill and len(fill) >= 3 and fill[0] > 0.8 and fill[1] > 0.8 and fill[2] < 0.5:
            continue
        parts.append(rect)
    for info in page.get_image_info():
        rect = pymupdf.Rect(info["bbox"])
        if rect.height > 12 and rect.width > 12:
            parts.append(rect)
    return parts


def crop_by_label(page: pymupdf.Page, stem: str, blocks) -> pymupdf.Rect | None:
    """The drawing that sits over the figure label the question names."""
    ref = figure_ref(stem)
    if not ref:
        return None
    number, letter = ref
    parts = picture_parts(page)
    candidates = [lab for lab in figure_labels(page) if lab["number"] == number]
    if letter:
        with_letter = [lab for lab in candidates if lab["letter"] == letter]
        if with_letter:
            candidates = with_letter
    if not candidates:
        return None

    stem_block = anchor_block(blocks, stem)
    stem_top = stem_block[1] if stem_block else 0.0

    # The nearest label below the question, else the nearest above it.
    below = [lab for lab in candidates if lab["top"] >= stem_top - 2]
    below.sort(key=lambda lab: lab["top"])
    above = [lab for lab in candidates if lab["top"] < stem_top - 2]
    above.sort(key=lambda lab: -lab["top"])
    ordered = below + above

    for label in ordered:
        # The drawing sits between the last printed words above the caption and
        # the caption itself. Cutting there leaves out the question text and
        # takes the whole drawing, however it is drawn.
        above = [block[3] for block in blocks if block[3] < label["top"] - 2]
        text_end = max(above) if above else 0.0
        top = max(text_end + 4, label["top"] - 320)
        bottom = label["bottom"] + 6
        if bottom - top < 40:
            continue
        band = pymupdf.Rect(page.rect.x0, top, page.rect.x1, bottom)
        inside = [rect for rect in parts if rect.intersects(band) and rect.height > 5]
        if not inside:
            continue
        if band.height > page.rect.height * 0.7:
            continue
        # Question words above the drawing are dropped, so the picture shows
        # the figure and not the text next to it.
        band = pymupdf.Rect(band.x0, max(band.y0, min(rect.y0 for rect in inside) - 8), band.x1, band.y1)
        # Two figures side by side share one caption line, so the width is
        # narrowed to the drawing that sits under this label.
        under = [rect for rect in inside if rect.x0 - 40 <= label["x"] <= rect.x1 + 40]
        if under:
            wide = under[0]
            for rect in under[1:]:
                wide |= rect
            band = pymupdf.Rect(
                max(page.rect.x0, wide.x0 - PAD), band.y0,
                min(page.rect.x1, wide.x1 + PAD), band.y1,
            )
        return band
    return None


def crop_by_picture(page: pymupdf.Page) -> pymupdf.Rect | None:
    """The page's own big picture, when it carries just one.

    A scanned or pasted figure has no printed caption to find: the whole
    drawing is one picture on the page. When the page holds a single large
    picture (or a tight group of them), that picture is the figure.
    """
    page_area = page.rect.width * page.rect.height
    big = [
        rect
        for rect in picture_parts(page)
        if rect.width * rect.height > page_area * 0.06 and rect.height > 60
    ]
    if not big:
        return None
    group = big[0]
    for rect in big[1:]:
        group |= rect
    cut = pymupdf.Rect(group.x0 - PAD, group.y0 - PAD, group.x1 + PAD, group.y1 + PAD) & page.rect
    if cut.width < 90 or cut.height < 60:
        return None
    if cut.height > page.rect.height * 0.7:
        return None
    return cut


def crop_by_area(page: pymupdf.Page, stem: str, blocks) -> pymupdf.Rect | None:
    """The question's own area: its first line to the line after it."""
    stem_block = anchor_block(blocks, stem)
    if stem_block is None:
        return None

    top = stem_block[1]
    if re.search(r"\babove\b", stem, re.I):
        previous_end = 0.0
        for block in blocks:
            if block[3] < top - 2 and QUESTION_START.match(block[4] or ""):
                previous_end = max(previous_end, block[3])
        if top - previous_end > 30:
            top = previous_end

    bottom = page.rect.height
    for block in blocks:
        if block[1] <= stem_block[3] + 2:
            continue
        if QUESTION_START.match(block[4] or ""):
            bottom = block[1]
            break

    band = pymupdf.Rect(page.rect.x0, top, page.rect.x1, bottom)
    if band.height < 120 or band.height > page.rect.height * 0.85:
        return None
    inside = [rect for rect in picture_parts(page) if rect.intersects(band) and rect.height > 5]
    if not inside:
        return None
    # Drop question words that sit above the drawing.
    top = max(top, min(rect.y0 for rect in inside) - 8)
    return pymupdf.Rect(
        page.rect.x0, max(page.rect.y0, top - 6), page.rect.x1, min(page.rect.y1, bottom - 4)
    )


def crop_by_nearby(page: pymupdf.Page, stem: str, blocks) -> pymupdf.Rect | None:
    """The nearest drawing to the question, under it or over it.

    Most papers print the figure just below the question, or just above it
    when the words say so. Only a drawing within about a third of the page is
    taken, so a figure that belongs to a far question is not pulled in.
    """
    stem_block = anchor_block(blocks, stem)
    if stem_block is None:
        return None

    parts = picture_parts(page)
    window = 430.0
    if re.search(r"\babove\b", stem, re.I):
        found = [r for r in parts if stem_block[1] - window <= r.y1 <= stem_block[1] + 2]
        found.sort(key=lambda r: -r.y1)
    else:
        found = [r for r in parts if stem_block[3] - 2 <= r.y0 <= stem_block[3] + window]
        found.sort(key=lambda r: r.y0)
    if not found:
        return None

    group = found[0]
    for rect in found[1:]:
        if rect.y0 > group.y1 + 30 or rect.y1 < group.y0 - 30:
            break
        group |= rect
    cut = pymupdf.Rect(group.x0 - PAD, group.y0 - PAD, group.x1 + PAD, group.y1 + PAD) & page.rect
    if cut.width < 90 or cut.height < 55:
        return None
    if cut.height > page.rect.height * 0.7:
        return None
    return cut


REASONS: dict[str, int] = {}


def find_crop(page: pymupdf.Page, stem: str) -> pymupdf.Rect | None:
    """The cut for one question, and a count of why the page was kept."""
    blocks = page.get_text("blocks")
    cut = crop_by_label(page, stem, blocks)
    if cut:
        return cut
    if figure_ref(stem):
        REASONS["label not found or unusable"] = REASONS.get("label not found or unusable", 0) + 1
    else:
        REASONS["question names no figure"] = REASONS.get("question names no figure", 0) + 1
    cut = crop_by_picture(page)
    if cut:
        return cut
    REASONS["no single big picture"] = REASONS.get("no single big picture", 0) + 1
    cut = crop_by_nearby(page, stem, blocks)
    if cut:
        return cut
    REASONS["no drawing near the question"] = REASONS.get("no drawing near the question", 0) + 1
    cut = crop_by_area(page, stem, blocks)
    if cut:
        return cut
    if not picture_parts(page):
        REASONS["page has no picture to cut"] = REASONS.get("page has no picture to cut", 0) + 1
    else:
        REASONS["question area rejected"] = REASONS.get("question area rejected", 0) + 1
    return None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--redo", action="store_true", help="rebuild pictures that already exist")
    parser.add_argument("--preview", type=int, default=0, help="render N cuts into a temp folder")
    parser.add_argument("--skip", type=int, default=0, help="start previews this far into the list")
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()

    questions = json.loads(QUESTIONS.read_text(encoding="utf-8"))
    CACHE.mkdir(exist_ok=True)
    (CACHE / "needs-picture.json").write_text(
        json.dumps([q.get("id") for q in questions if needs_picture(q)], indent=1),
        encoding="utf-8",
    )
    targets = [
        q
        for q in questions
        if needs_picture(q) and (args.redo or not q.get("figure"))
    ]
    if args.skip:
        targets = targets[args.skip :]
    if args.limit:
        targets = targets[: args.limit]
    print(f"questions to give a picture: {len(targets)}")
    if not targets:
        return

    index = []
    for path in pdf_files():
        for number, text in page_texts(path):
            if text:
                index.append((path, number, text))
    print(f"pages read: {len(index)}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    preview_dir = ROOT / ".cache" / "crops"
    if args.preview:
        preview_dir.mkdir(parents=True, exist_ok=True)

    attached = 0
    cut_to_drawing = 0
    cut_to_area = 0
    whole_page = 0
    missing = 0
    previews = 0

    for question in targets:
        stem = norm(question.get("question_text"))[:MATCH_PREFIX]
        if len(stem) < 25:
            missing += 1
            continue
        hit = None
        for path, number, text in index:
            if stem in text:
                hit = (path, number)
                break
        if hit is None:
            short = " ".join(stem.split()[:7])
            if len(short) >= 25:
                for path, number, text in index:
                    if short in text:
                        hit = (path, number)
                        break
        if hit is None:
            words = [w for w in stem.split() if len(w) > 3]
            if len(words) >= 4:
                best = (0.0, None)
                for path, number, text in index:
                    page_words = set(text.split())
                    share = sum(1 for w in words if w in page_words) / len(words)
                    if share > best[0]:
                        best = (share, (path, number))
                if best[0] >= 0.75 and best[1] is not None:
                    hit = best[1]
        if hit is None:
            # Last try: the six longest words of the question. A page is taken
            # only when it holds at least five of them and no other page does.
            keys = sorted({w for w in stem.split() if len(w) >= 5}, key=len, reverse=True)[:6]
            if len(keys) >= 4:
                scores = []
                for path, number, text in index:
                    page_words = set(text.split())
                    scores.append((sum(1 for w in keys if w in page_words), (path, number)))
                scores.sort(key=lambda s: -s[0])
                if scores and scores[0][0] >= len(keys) - 1 and scores[1][0] < scores[0][0]:
                    hit = scores[0][1]
        if hit is None:
            missing += 1
            continue

        path, number = hit
        digest = hashlib.sha1(f"{path.name}#{number}#{question.get('id')}".encode("utf-8")).hexdigest()[:12]
        name = f"{digest}.jpg"
        target = OUT_DIR / name

        render = not args.dry_run and (args.redo or not target.exists())
        want_preview = args.preview and previews < args.preview

        if render or want_preview:
            doc = pymupdf.open(path)
            try:
                page = doc[number]
                clip = find_crop(page, stem)
                if clip is None:
                    whole_page += 1
                    zoom = min(MAX_WIDTH / page.rect.width, 2.0)
                    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom))
                else:
                    labelled = crop_by_label(page, stem, page.get_text("blocks")) is not None
                    if labelled:
                        cut_to_drawing += 1
                    else:
                        cut_to_area += 1
                    zoom = min(MAX_WIDTH / clip.width, 4.0)
                    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=clip)
                if want_preview:
                    pix.save(str(preview_dir / f"{previews + 1:02d}-{name}"))
                    previews += 1
                    print(f"  preview {previews}: {name} from {path.name} page {number + 1} clip={clip}")
                if render:
                    try:
                        target.write_bytes(pix.tobytes("jpeg"))
                    except Exception:
                        name = f"{digest}.png"
                        (OUT_DIR / name).write_bytes(pix.tobytes("png"))
            finally:
                doc.close()

        question["figure"] = {
            "kind": "image",
            "src": f"/papers/{name}",
            "caption": f"Picture from the paper, page {number + 1}",
            "labels": [],
            "values": [],
        }
        attached += 1

    print(
        f"attached: {attached} | drawn figure: {cut_to_drawing} | question area: {cut_to_area} | "
        f"whole page: {whole_page} | no page found: {missing}"
    )
    if REASONS:
        print("why a page was kept:", REASONS)
    if args.dry_run or args.preview:
        print("nothing written" if args.dry_run else f"previews in {preview_dir}")
        return

    QUESTIONS.write_text(json.dumps(questions, indent=2), encoding="utf-8")
    keep = {
        Path(q["figure"]["src"]).name
        for q in questions
        if isinstance(q.get("figure"), dict) and q["figure"].get("kind") == "image"
    }
    removed = 0
    for old in OUT_DIR.iterdir():
        if old.name not in keep:
            old.unlink()
            removed += 1
    print(f"wrote {QUESTIONS} | unused pictures removed: {removed}")


if __name__ == "__main__":
    main()
