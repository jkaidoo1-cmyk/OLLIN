"""
Attach the paper's own picture to the questions that need one.

The importer reads only text, so a question that says "the diagram below" or
"from the graph" lost the picture it refers to. This finds the page the
question is printed on, cuts the picture out of that page, stores it next to
the app, and points the question at it.

Run from quizai/:
    py -3 scripts/past-questions/attach_images.py [--dry-run] [--redo] [--limit N]

Notes:
    - The page is found by searching the papers for the question's own words.
    - The crop is the drawn or pictured part below the question, not the whole
      page: the question's own words are already on the screen.
    - --redo rebuilds the picture of questions that already have one.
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

NEEDS_PICTURE = re.compile(
    r"\b(figure|diagram|graph|chart|table below|shown below|shown above|"
    r"the sketch|the circuit|drawing below|in the figure|from the graph)\b",
    re.I,
)
# A line that starts the next question, so the crop stops before it. Option
# lines ("A.", "(a)") are not question starts: they sit inside the question the
# crop belongs to.
QUESTION_START = re.compile(r"^\s*(\d{1,2}\s*[.)]|Q\s*\d|Question\s+\d|SECTION\b)", re.I)
MAX_WIDTH = 900
MATCH_PREFIX = 55
PAD = 8  # points of margin around the cut picture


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


def picture_rect(page: pymupdf.Page, stem: str) -> pymupdf.Rect | None:
    """The part of the page that holds one question and its picture.

    The cut runs from the question's first line to the line that starts the
    next question, so the other questions printed on the page are left out.
    A question that points at a figure above it starts at the previous
    question's last line instead.
    """
    blocks = page.get_text("blocks")
    stem_block = next((b for b in blocks if stem in norm(b[4])), None)
    if stem_block is None:
        # A question the AI reworded shares no exact run with the paper, so the
        # block that carries most of its words is the block it was read from.
        words = [w for w in stem.split() if len(w) > 3]
        if len(words) >= 4:
            best = (0.0, None)
            for block in blocks:
                block_words = set(norm(block[4]).split())
                share = sum(1 for w in words if w in block_words) / len(words)
                if share > best[0]:
                    best = (share, block)
            if best[0] >= 0.6:
                stem_block = best[1]
    if stem_block is None:
        return None

    top = stem_block[1]
    if re.search(r"above", stem, re.I):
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

    # Stop just under the last drawn or pictured thing, so the footer, the page
    # number and the empty space below the figure are not carried along.
    band = pymupdf.Rect(page.rect.x0, top, page.rect.x1, bottom)
    picture_bottoms = [
        d["rect"].y1
        for d in page.get_drawings()
        if d.get("rect") and d["rect"].intersects(band) and d["rect"].height > 4
    ]
    picture_bottoms += [
        pymupdf.Rect(info["bbox"]).y1
        for info in page.get_image_info()
        if pymupdf.Rect(info["bbox"]).intersects(band)
    ]
    if picture_bottoms:
        trimmed = min(bottom, max(picture_bottoms) + 45)
        if trimmed - top >= 60:
            bottom = trimmed

    height = bottom - top
    if height < 60:
        return None
    # A cut that is nearly the whole page saves nothing.
    if height > page.rect.height * 0.85:
        return None
    return pymupdf.Rect(
        page.rect.x0, max(page.rect.y0, top - 6), page.rect.x1, min(page.rect.y1, bottom - 4)
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--redo", action="store_true", help="rebuild pictures that already exist")
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()

    questions = json.loads(QUESTIONS.read_text(encoding="utf-8"))
    targets = [
        q
        for q in questions
        if NEEDS_PICTURE.search(q.get("question_text") or "")
        and (args.redo or not q.get("figure"))
    ]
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
    attached = 0
    cropped = 0
    whole_page = 0
    missing = 0
    used_files = set()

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
            missing += 1
            continue

        path, number = hit
        digest = hashlib.sha1(f"{path.name}#{number}#{question.get('id')}".encode("utf-8")).hexdigest()[:12]
        name = f"{digest}.jpg"
        target = OUT_DIR / name

        if not args.dry_run and (args.redo or not target.exists()):
            doc = pymupdf.open(path)
            try:
                page = doc[number]
                clip = picture_rect(page, stem)
                if clip is not None:
                    cropped += 1
                    zoom = min(MAX_WIDTH / clip.width, 4.0)
                    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=clip)
                else:
                    whole_page += 1
                    zoom = min(MAX_WIDTH / page.rect.width, 2.0)
                    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom))
                try:
                    target.write_bytes(pix.tobytes("jpeg"))
                except Exception:
                    name = f"{digest}.png"
                    (OUT_DIR / name).write_bytes(pix.tobytes("png"))
            finally:
                doc.close()

        used_files.add(name)
        question["figure"] = {
            "kind": "image",
            "src": f"/papers/{name}",
            "caption": f"Picture from the paper, page {number + 1}",
            "labels": [],
            "values": [],
        }
        attached += 1

    print(
        f"attached: {attached} | cut to the picture: {cropped} | whole page: {whole_page} | "
        f"no page found: {missing}"
    )
    if args.dry_run:
        print("dry run: nothing written")
        return

    QUESTIONS.write_text(json.dumps(questions, indent=2), encoding="utf-8")
    # A rebuilt picture gets a new name; the old file is now unused.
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
