"""Clean source-page junk (McqMate links, answer links, site footer text) out
of question text and options.  Prints what it changed and exits nonzero if
anything still looks dirty.
"""

import json
import re
import sys

PATH = ".ollin-questions.json"

# Junk that only sits at the end of a line or after an answer marker.
CLEAN_TEXT = [
    re.compile(r"\s*discuss\s+Answer\s*[»>:]\s*[^,;]*$", re.I),
    re.compile(r"\s*[1-9]\s*[1-9]\s*Related\s+Topics.*$", re.I | re.S),
    re.compile(r"\s*(Download more sets at McqMate\.com|McqMate\.com is an educational platform.*)$", re.I | re.S),
    re.compile(r"\s*(Generate More Employee Ideas.*)$", re.I | re.S),
    re.compile(r"\s*Privacy & Cookies Policy.*$", re.I | re.S),
    re.compile(r"\s*contacts?\s*email:.*$", re.I | re.S),
]

# Footer words that should never be inside a question or an option.
JUNK_WORDS = re.compile(
    r"McqMate|Download more sets|Related Topics|Privacy & Cookies|"
    r"ideawake|Your recent visits|Enterprise Performance Management",
    re.I,
)


def clean(s):
    if not s:
        return s
    out = s
    for rx in CLEAN_TEXT:
        out = rx.sub("", out)
    return out.strip()


def main():
    with open(PATH, encoding="utf-8") as f:
        data = json.load(f)

    changed = 0
    for q in data:
        if q.get("question_text"):
            new = clean(q["question_text"])
            if new != q["question_text"]:
                q["question_text"] = new
                changed += 1
        if q.get("options"):
            new_opts = [clean(o) for o in q["options"]]
            if new_opts != q["options"]:
                q["options"] = new_opts
                changed += 1

    with open(PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print("changed", changed, "fields")

    # Report leftovers.
    left = [
        q["id"]
        for q in data
        if JUNK_WORDS.search((q.get("question_text") or "") + " " + " ".join(q.get("options") or []))
    ]
    print("left with junk", len(left))
    if left:
        for i in left[:10]:
            print(" ", i)
        sys.exit(1)


if __name__ == "__main__":
    main()