/**
 * Past-question pipeline: archive → text.
 *
 * The app extracts uploads with pdfjs-dist (PDF) and mammoth (DOCX) in
 * src/lib/file-extract.ts. This mirrors that pairing offline so a whole
 * archive of past papers can be read without going through the upload form.
 */

import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { readFileSync, mkdirSync } from "node:fs";
import { extname, basename } from "node:path";

const require = createRequire(import.meta.url);

const SUPPORTED_EXT = new Set([".pdf", ".docx", ".doc", ".txt"]);

/** Folders that hold papers, as opposed to textbooks, slides or manuals. */
const PAPER_FOLDER_RE =
  /(question|past\s*exam|pasco|exam|quiz|classwork|assignment|test)/i;

/** ...and names that are study material, whatever folder they sit in. */
const MATERIAL_RE =
  /(textbook|text\s*book|\/textbooks?\/|lecture|slides|solution\s*manual|handout)/i;

export function listEntries(zipPath) {
  const out = execFileSync("unzip", ["-Z1", zipPath], {
    maxBuffer: 64 * 1024 * 1024,
    encoding: "utf8",
  });
  return out.split(/\r?\n/).filter(Boolean);
}

/**
 * Split an archive path into its parts.
 *
 * Two layouts exist in the archive:
 *   Level 400/Semester 2/Course/folder/file.pdf   (four parts)
 *   Lev300 2sem/Course/file.pdf                   (three parts; the level
 *                                                 and semester share part 1)
 */
function parsePath(entry) {
  const parts = entry.split("/");
  // "Lev300 2sem" and "Lev300 1Sem": the semester digit comes first.
  const combined = /^Lev\s*(\d+)\s*(\d)\s*[Ss]em$/i.exec(parts[0]);
  if (combined) {
    return {
      level: Number(combined[1]),
      semester: Number(combined[2]),
      course: parts[1],
      file: parts[parts.length - 1],
      folder: parts.slice(0, -1).join("/"),
      depth: parts.length,
    };
  }
  if (parts.length >= 4 && /^(Level|Lev)\s*\d+$/i.test(parts[0])) {
    const [level, semester, course] = parts;
    return {
      level: Number(level.replace(/\D/g, "")),
      semester: Number(semester.replace(/\D/g, "")),
      course: course.trim(),
      file: parts[parts.length - 1],
      folder: parts.slice(0, -1).join("/"),
      depth: parts.length,
    };
  }
  return null;
}

/** Split a past-paper path into level, semester, course, file and folder. */
export function describeEntry(entry) {
  const p = parsePath(entry);
  if (!p || p.depth < 3) return null;
  return {
    entry,
    level: p.level,
    semester: p.semester,
    course: p.course.trim(),
    file: p.file,
    folder: p.folder,
    key: `${p.level}/${p.semester}/${p.course.trim()}`,
  };
}

export function isCandidate(entry) {
  if (entry.endsWith("/")) return false;
  const meta = describeEntry(entry);
  if (!meta) return false;
  if (!SUPPORTED_EXT.has(extname(meta.file).toLowerCase())) return false;
  if (MATERIAL_RE.test(entry)) return false;
  // A paper lives in a paper-ish folder, or is itself named like one.
  return PAPER_FOLDER_RE.test(meta.folder) || PAPER_FOLDER_RE.test(meta.file);
}

/**
 * Extract only the candidate papers, keeping their archive paths so two
 * courses can each have an "Exams 2018.pdf" without colliding.
 */
export function extractCandidates(zipPath, destRoot, entries) {
  mkdirSync(destRoot, { recursive: true });
  const chunkSize = 40; // keep the argv well under the Windows command limit
  for (let i = 0; i < entries.length; i += chunkSize) {
    const chunk = entries.slice(i, i + chunkSize);
    try {
      execFileSync("unzip", ["-o", "-q", zipPath, ...chunk, "-d", destRoot], {
        maxBuffer: 64 * 1024 * 1024,
        stdio: "pipe",
      });
    } catch {
      // One entry unzip cannot address (an emoji in the name, a stale path)
      // used to abort the whole folder. Extract the rest one by one instead.
      for (const entry of chunk) {
        try {
          execFileSync("unzip", ["-o", "-q", zipPath, entry, "-d", destRoot], {
            maxBuffer: 64 * 1024 * 1024,
            stdio: "pipe",
          });
        } catch { /* this paper is simply skipped */ }
      }
    }
  }
}

let pdfjsPromise = null;
async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const globals = globalThis;
      if (typeof globals.DOMMatrix === "undefined") {
        const dommatrixPath = require.resolve("dommatrix");
        const mod = await import(pathToFileURL(dommatrixPath).href);
        globals.DOMMatrix = mod.default ?? mod;
      }
      const pdfPath = require.resolve("pdfjs-dist/legacy/build/pdf.mjs");
      return import(pathToFileURL(pdfPath).href);
    })();
  }
  return pdfjsPromise;
}

/** Same page-by-page line reconstruction as the app's extractPDF(). */
async function extractPdf(buffer) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: true,
    disableFontFace: true,
  });
  const doc = await task.promise;
  const lines = [];
  try {
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      let line = "";
      for (const item of content.items) {
        if (typeof item.str !== "string") continue;
        line += item.str;
        if (item.hasEOL) {
          lines.push(line);
          line = "";
        } else {
          line += " ";
        }
      }
      if (line.trim()) lines.push(line);
      lines.push("");
      page.cleanup();
    }
    return { text: lines.join("\n"), pages: doc.numPages };
  } finally {
    await Promise.resolve()
      .then(() => task.destroy())
      .catch(() => {});
  }
}

export async function extractText(filePath) {
  const ext = extname(filePath).toLowerCase();
  const buffer = readFileSync(filePath);
  try {
    if (ext === ".pdf") {
      const { text, pages } = await extractPdf(buffer);
      return { text, pages };
    }
    if (ext === ".docx") {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer });
      return { text: result.value };
    }
    if (ext === ".txt") return { text: buffer.toString("utf8") };
    // A legacy binary .doc is not a ZIP, so mammoth rejects it and the app
    // cannot read it either; report it instead of pretending it was read.
    return { text: "", error: "legacy .doc is not extractable" };
  } catch (err) {
    return { text: "", error: err instanceof Error ? err.message : String(err) };
  }
}

export function safeName(entry) {
  return basename(entry).replace(/[^\w.\- ]+/g, "_");
}
