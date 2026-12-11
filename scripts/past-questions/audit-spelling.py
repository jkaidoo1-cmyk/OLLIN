import json
import re
from collections import Counter
from spellchecker import SpellChecker

root = __import__('pathlib').Path(__file__).resolve().parents[2]
questions = json.loads((root / '.ollin-questions.json').read_text(encoding='utf-8'))
spell = SpellChecker()
counts = Counter()
examples = {}

for question in questions:
    values = [question.get('question_text') or '', question.get('preamble') or '', question.get('explanation') or '']
    if isinstance(question.get('options'), list):
        values += [str(value) for value in question['options']]
    for value in values:
        for word in re.findall(r'[A-Za-z]{4,}', str(value)):
            word = word.lower()
            if word in spell.known([word]):
                continue
            if re.search(r'(tion|ment|ity|ical|ous|ive|ance|ence|ism|ate|ized|ation|ology|ograph|metry|metric|lysis|lytic|ene|ide|ium|ase|ose)$', word):
                continue
            counts[word] += 1
            examples.setdefault(word, str(value)[:180])

output = []
for word, count in counts.most_common(300):
    candidates = sorted(spell.candidates(word) or [])[:5]
    output.append({'word': word, 'count': count, 'suggestions': candidates, 'example': examples[word]})
print(json.dumps(output, indent=2, ensure_ascii=False))
