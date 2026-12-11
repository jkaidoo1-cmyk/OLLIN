#!/usr/bin/env python3
"""Clean OCR/import defects in every local past-question quiz and question."""

import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

OCR_REPLACEMENTS = {
    "probabilty": "probability",
    "Probabilty": "Probability",
    "Vow": "flow",
    "Vuids": "fluids",
    "Wnite": "finite",
    "Wlm": "film",
    "Wtted": "fitted",
    "speciWc": "specific",
    "necia": "medium",
    "Necia": "medium",
    "genRator": "generator",
    "ThuMb": "Thumb",
    "SEcond": "Second",
    "offlux": "of flux",
    "occured": "occurred",
    "seperate": "separate",
    "definate": "definite",
    "accomodate": "accommodate",
    "accomodated": "accommodated",
    "begining": "beginning",
    "adress": "address",
    "enviroment": "environment",
    "enviromental": "environmental",
    "teh": "the",
    "recieve": "receive",
    "recieved": "received",
    "untill": "until",
    "grammer": "grammar",
    "grammatical": "grammatical",
    "inWnitely": "infinitely",
    "proWle": "profile",
    "Vuid": "fluid",
    "Vuids": "fluids",
    "giver": "given",
    "Which one of following": "Which one of the following",
    "statement2": "statement 2",
    "more accurate that": "more accurate than",
    "is inWnitely": "is infinitely",
}

CHROME_RE = re.compile(
    r"(?:UNIVERSITY OF MINES(?: AND TECHNOLOGY)?|UMaT|COURSE NO\s*:|COURSE NAME\s*:|CLASS\s*:|TIME\s*:|Name\s*:|Index Number\s*:|FIRST SEMESTER EXAMINATION|SECOND SEMESTER EXAMINATIONS?|SPECIAL RESIT EXAMINATION)",
    re.I,
)
UI_RE = re.compile(r"\b(?:Question|Incorrect|Correct|Mark)\b.*?(?=(?:\b[A-Z][A-Za-z]|(?:A pressure|An elliptical|A tank|Both|What|The)\b))", re.I)


def clean_text(value):
    if value is None:
        return None
    text = unicodedata.normalize("NFC", str(value))
    text = text.replace("\x00", "").replace("\ufffd", "")
    text = text.replace("\uf00c", "").replace("\uf00d", "")
    text = re.sub(r"[\u0080-\u009f]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    for source, target in OCR_REPLACEMENTS.items():
        text = re.sub(r"(?<![A-Za-z])" + re.escape(source) + r"(?![A-Za-z])", target, text)
    # Remove exam UI noise that was accidentally imported before the real stem.
    text = re.sub(r"^(?:(?:\d{1,3}\s+)?(?:Incorrect|Correct)\s+Mark\s+[^\n]*?){0,20}\s*", "", text, flags=re.I)
    text = re.sub(r"\bEXPOSE CORRECT ANSWER\b|\bSHOW(?: CORRECT)? ANSWER\b", "", text, flags=re.I)
    return re.sub(r"\s+([,.;:?!)])", r"\1", text).strip()


def clean_choice(value):
    text = clean_text(value)
    if not text:
        return ""
    split = CHROME_RE.search(text)
    if split:
        text = text[:split.start()].strip(" .,-—")
    text = re.sub(r"\b(?:A|B|C|D|E|F|G|H)\s*$", "", text).strip(" .,-—")
    return text


def clean_question(question):
    q = dict(question)
    q["question_text"] = clean_text(q.get("question_text"))
    if q.get("preamble"):
        q["preamble"] = clean_text(q["preamble"])
    if q.get("explanation"):
        q["explanation"] = clean_text(q["explanation"])

    options = q.get("options")
    if isinstance(options, list):
        cleaned = []
        for option in options:
            option = clean_choice(option)
            if option and option not in cleaned:
                cleaned.append(option)
        q["options"] = cleaned or None

    answer_key = q.get("answer_key")
    answer_key = clean_choice(answer_key) if answer_key is not None else None
    answer = str(q.get("correct_answer") or "").strip()

    if isinstance(q.get("options"), list) and q["options"]:
        options = q["options"]
        index = None
        if answer_key:
            for i, option in enumerate(options):
                if clean_choice(option).casefold() == answer_key.casefold():
                    index = i
                    break
        if index is None and answer.isdigit() and int(answer) < len(options):
            index = int(answer)
        if index is not None:
            q["correct_answer"] = str(index)
            q["answer_key"] = options[index]
        elif answer_key:
            q["correct_answer"] = answer_key
            q["answer_key"] = answer_key
    elif answer_key:
        q["correct_answer"] = answer_key
        q["answer_key"] = answer_key

    if q.get("question_type") == "multiple_choice" and (not isinstance(q.get("options"), list) or len(q["options"] or []) < 2):
        q["question_type"] = "short_answer" if not q.get("answer_key") else "short_answer"
        q["options"] = None

    return q


def clean_quiz(quiz):
    q = dict(quiz)
    for field in ("title", "description"):
        if q.get(field):
            q[field] = clean_text(q[field])
    return q


def clean_file(relative, clean_item):
    path = ROOT / relative
    if not path.exists():
        return 0
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        return 0
    cleaned = [clean_item(item) for item in data]
    path.write_text(json.dumps(cleaned, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return len(cleaned)


for relative in (".ollin-questions.json", ".ollin-past-questions.json"):
    clean_file(relative, clean_question)
clean_file(".ollin-quizzes.json", clean_quiz)

# Clean only JSON caches that contain the live question set.
for relative in (".cache/questions-before-open.json", ".cache/questions-dedup.json", ".cache/backup-questions.json"):
    clean_file(relative, clean_question)

print("Cleaned all local quiz and question records")
