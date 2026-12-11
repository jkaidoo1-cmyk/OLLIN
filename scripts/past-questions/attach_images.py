"""
Attach the paper's own picture to the questions that need one.

The importer reads only text, so a question that says "the diagram below" or
"from the graph" lost the picture it refers to. This finds the page the
question is printed on and stores that page as a picture next to the app, then
points the question at it.

Run from quizai/:
    py -3 scripts/past-questions/attach_images.py [--dry-run] [--limit N]

Notes:
    - The page is found by searching the papers for the question's own words.
    - A page is stored once, however many questions it carries.
    - Only questions with no picture yet are touched.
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
MAX_WIDTH = 900
MATCH_PREFIX = 55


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


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()

    questions = json.loads(QUESTIONS.read_text(encoding="utf-8"))
    targets = [
        q
        for q in questions
        if not q.get("figure") and NEEDS_PICTURE.search(q.get("question_text") or "")
    ]
    if args.limit:
        targets = targets[: args.limit]
    print(f"questions that mention a picture and have none: {len(targets)}")
    if not targets:
        return

    # Read every paper once: the page a question is printed on is the page that
    # carries the picture it refers to.
    index = []
    for path in pdf_files():
        for number, text in page_texts(path):
            if text:
                index.append((path, number, text))
    print(f"pages read: {len(index)}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    rendered = {}
    attached = 0
    missing = 0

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
            # A shorter run of the same words still identifies the page.
            short = " ".join(stem.split()[:7])
            if len(short) >= 25:
                for path, number, text in index:
                    if short in text:
                        hit = (path, number)
                        break
        if hit is None:
            # A question the AI reworded shares no exact run with the paper, so
            # the page that carries most of its words is the page it came from.
            words = [w for w in stem.split() if len(w) > 3]
            if len(words) >= 4:
                best = (0.0, None)
                for path, number, text in index:
                    page_words = set(text.split())
                    found = sum(1 for w in words if w in page_words)
                    share = found / len(words)
                    if share > best[0]:
                        best = (share, (path, number))
                if best[0] >= 0.75 and best[1] is not None:
                    hit = best[1]
        if hit is None:
            missing += 1
            if missing <= 12:
                print(f"  no page: {(question.get('question_text') or '')[:90]}")
            continue

        path, number = hit
        key = f"{path.name}#{number}"
        if key not in rendered:
            digest = hashlib.sha1(key.encode("utf-8")).hexdigest()[:12]
            name = f"{digest}.jpg"
            target = OUT_DIR / name
            if not args.dry_run and not target.exists():
                doc = pymupdf.open(path)
                try:
                    page = doc[number]
                    zoom = min(MAX_WIDTH / page.rect.width, 2.0)
                    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom))
                    try:
                        target.write_bytes(pix.tobytes("jpeg"))
                    except Exception:
                        # Older builds cannot write JPEG; PNG still serves.
                        name = f"{digest}.png"
                        (OUT_DIR / name).write_bytes(pix.tobytes("png"))
                finally:
                    doc.close()
            rendered[key] = name
        name = rendered[key]
        question["figure"] = {
            "kind": "image",
            "src": f"/papers/{name}",
            "caption": f"From the paper, page {number + 1}",
            "labels": [],
            "values": [],
        }
        attached += 1

    print(f"attached: {attached} | pages stored: {len(rendered)} | no page found: {missing}")
    if args.dry_run:
        print("dry run: nothing written")
        return
    QUESTIONS.write_text(json.dumps(questions, indent=2), encoding="utf-8")
    print("wrote", QUESTIONS)


if __name__ == "__main__":
    main()
