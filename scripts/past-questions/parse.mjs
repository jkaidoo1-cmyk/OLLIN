/**
 * Past-question pipeline: text → MCQs.
 *
 * Papers in the archive share one shape: a numbered stem, a run of lettered
 * options that may wrap onto following lines, and often an answer marker
 * ("Ans: b", "ANSWER: A", "Answer: c"). Anything that does not produce a whole
 * question with a resolvable answer is dropped — a question without a correct
 * answer cannot be graded.
 */

const QUESTION_RE = /^(?:Q(?:uestion)?\s*)?\.?\s*(\d{1,3})\s*[.):]\s*(?=\S)/i;
const OPTION_RE = /^\(?([a-hA-H])\)?\s*[.):]\s*(?=\S)/;
const ANSWER_RE =
  /^(?:Ans(?:wer)?|Correct\s*answer)\b\s*[:.\-=]?\s*\(?([a-hA-H])\)?\.?(?=\s|$)/i;
const INLINE_OPTION_SPLIT = /\s{2,}(?=\(?[a-hA-H][.):]\s)/;
const PAGE_NOISE_RE =
  /^(?:page\s*)?\d{1,3}(?:\s*(?:\/|of)\s*\d{1,3})?$|^\d{1,3}\s*\/\s*\d{1,3}$/i;
const SECTION_BREAK_RE = /^(?:section|part)\s+[a-z0-9]+\b/i;
const ANSWER_KEY_RE = /^\(?(\d{1,3})\)?[\s\-–—.:]*\(?([a-hA-H])\)?$/;

function cleanLine(line) {
  return line
    .replace(/\u00a0/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\f/g, "")
    .trim();
}

function cleanText(text) {
  return text.replace(/\s+/g, " ").trim();
}

/** A line may carry two options side by side: "a) one   b) two". */
function splitOptions(line) {
  const first = line.match(OPTION_RE);
  if (!first) return [];
  const parts = line.split(INLINE_OPTION_SPLIT);
  const out = [];
  for (const part of parts) {
    const trimmed = part.trim();
    const m = trimmed.match(OPTION_RE);
    if (!m) {
      if (out.length) out[out.length - 1].text += ` ${trimmed}`;
      continue;
    }
    out.push({ label: m[1].toLowerCase(), text: trimmed.slice(m[0].length) });
  }
  return out;
}

function questionStart(line) {
  const m = line.match(QUESTION_RE);
  if (!m) return null;
  const rest = line.slice(m[0].length);
  // "1. a) ..." would start an option list, not a question.
  if (OPTION_RE.test(rest)) return null;
  return { number: Number(m[1]), rest };
}

/**
 * Parse a paper into graded multiple-choice questions.
 * Returns { questions, stats } so a whole archive can report why it dropped.
 */
export function parseMcqs(rawText, options = {}) {
  const maxQuestions = options.maxQuestions ?? 500;
  const minStemLength = options.minStemLength ?? 10;
  // A paper with no answer key still holds gradeable questions — the caller
  // can solve them (AI pass) and fill correctAnswer. Without this flag those
  // questions are dropped, which is what left 242 papers out of the site.
  const allowMissingAnswer = options.allowMissingAnswer === true;
  const lines = rawText
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((line) => line && !PAGE_NOISE_RE.test(line));

  const blocks = [];
  const answerKey = new Map(); // "number → label" lists printed after the paper
  let current = null;

  const close = () => {
    if (current) blocks.push(current);
    current = null;
  };

  for (const line of lines) {
    if (SECTION_BREAK_RE.test(line)) {
      close();
      continue;
    }

    const start = questionStart(line);
    if (start) {
      close();
      current = {
        number: start.number,
        stem: [start.rest],
        optionLines: [],
        answerLabel: null,
      };
      continue;
    }

    if (!current) {
      const key = line.match(ANSWER_KEY_RE);
      if (key) answerKey.set(Number(key[1]), key[2].toLowerCase());
      continue;
    }

    const ans = line.match(ANSWER_RE);
    if (ans && !current.answerLabel) {
      current.answerLabel = ans[1].toLowerCase();
      continue;
    }

    const opts = splitOptions(line);
    if (opts.length) {
      current.optionLines.push(...opts);
      continue;
    }

    // Continuation of whatever came last: an option's wrapped text, or the
    // stem while no options have started yet.
    if (current.optionLines.length) {
      // A printed explanation runs over many lines and belongs to no option.
      if (/^explanation\b/i.test(line)) {
        current.explaining = true;
        continue;
      }
      if (current.explaining) continue;
      const last = current.optionLines[current.optionLines.length - 1];
      last.text = `${last.text} ${line}`.trim();
    } else {
      current.stem.push(line);
    }
  }
  close();

  const questions = [];
  const dropped = { noOptions: 0, noAnswer: 0, shortStem: 0, badAnswer: 0 };

  for (const block of blocks) {
    const stem = cleanText(block.stem.join(" ")).replace(
      /^\d{1,3}\s*[.):]\s*/,
      "",
    );
    if (stem.length < minStemLength) {
      dropped.shortStem++;
      continue;
    }

    // Deduplicate options by label, keeping the fullest version of each.
    const byLabel = new Map();
    for (const opt of block.optionLines) {
      const text = cleanText(opt.text).replace(/^\s*[-–—]\s*/, "");
      if (!text) continue;
      const existing = byLabel.get(opt.label);
      if (!existing || text.length > existing.length) {
        byLabel.set(opt.label, text);
      }
    }
    let choices = [...byLabel.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, text]) => ({ label, text }));

    if (choices.length < 2) {
      dropped.noOptions++;
      continue;
    }
    if (choices.length > 6) choices = choices.slice(0, 6);

    const answerLabel = block.answerLabel || answerKey.get(block.number);
    if (!answerLabel) {
      if (!allowMissingAnswer) {
        dropped.noAnswer++;
        continue;
      }
      questions.push({
        number: block.number,
        question: stem,
        choices,
        answerLabel: null,
        correctAnswer: null,
      });
      if (questions.length >= maxQuestions) break;
      continue;
    }
    const answer = choices.find((c) => c.label === answerLabel);
    if (!answer) {
      dropped.badAnswer++;
      continue;
    }

    questions.push({
      number: block.number,
      question: stem,
      choices,
      answerLabel,
      correctAnswer: answer.text,
    });
    if (questions.length >= maxQuestions) break;
  }

  return { questions, stats: { blocks: blocks.length, ...dropped } };
}

/** Stable key for cross-paper deduplication. */
export function stemKey(stem) {
  return stem
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
