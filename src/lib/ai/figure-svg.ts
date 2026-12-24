/**
 * Drawings for questions, written as SVG by the text model.
 *
 * Charts, tables and block diagrams come from exact data. A circuit, an
 * apparatus set-up, a labelled biological drawing or a geometry figure cannot:
 * those are pictures. The model writes the picture as vector markup, this
 * module cleans it to a small safe subset, and the app stores it as an image
 * file. SVG keeps labels exact (no garbled text) and stays sharp in print.
 */

export function buildFigureSvgPrompt(description: string, question?: string, feedback?: string): string {
  const q = question?.trim();
  const fix = feedback?.trim();
  return `You are a technical illustrator. You draw an exam figure as SVG. Follow every rule below — a figure with wrong geometry, labels or arrows is a failure.

OUTPUT FORMAT
- Return exactly one SVG document: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"> ... </svg>. No markdown, no code fence, no words outside the SVG.
- Use only these elements: svg, defs, marker, title, desc, g, path, line, polyline, polygon, rect, circle, ellipse, text, tspan.
- Put stroke, stroke-width, fill, font-size and other properties as attributes on each element. NEVER use style, class, transform, translate, rotate, scale, script, image, foreignObject, href or external links.
- Root has viewBox="0 0 640 400" and no width or height. Leave the background empty; the page shows white.

DRAWING SCRIPT — follow in this order
1. READ THE REQUEST. List the parts, arrows, angle marks and labels it asks for. Draw only those: no extra parts, values, brand names, shading, gradients or decoration, and nothing that reveals the answer to the question.
2. PLAN ON A 640x400 GRID. Keep a margin of at least 20 on every side (all points inside x 20..620, y 20..380). Choose key coordinates first and COMPUTE every corner, arrow tip and arc endpoint from them; then write the elements. Never place a shape or label by guesswork.
3. LINES AND SHAPES. Straight things are straight: one <line> or one <polygon> edge, not a wobbly path. Closed shapes must close. Stroke #111111, stroke-width 2.5 (2 for angle arcs and thin guides), fill="none" for open shapes. A shape that rests on a surface (a block on a plane, a book on a table, a beaker on a bench) sits ON TOP of the surface line: its base touches the line and the whole shape stays above it.
4. ARROWS. Define one arrowhead in <defs>: <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#111111"/></marker>. Draw every arrow as a plain <line x1="..." y1="..." x2="..." y2="..." stroke="#111111" stroke-width="2.5" marker-end="url(#arrow)"/>; the tail is (x1,y1) and the arrowhead is at (x2,y2).
   Translate direction words exactly: straight down = +y with the same x; straight up = -y; to the right = +x with the same y; to the left = -x; horizontal = same y; vertical = same x; along the plane/slope/incline = parallel to that line; "up the plane/slope/incline" = along the slope toward its HIGH end; "down the plane/slope/incline" = along the slope toward its LOW end; perpendicular to the plane/surface = at 90 degrees to that line, pointing away from the solid; into the plane = 90 degrees toward the solid.
   When several force arrows act on one object, EVERY arrow starts at the SAME point: the bottom-centre of the object (the middle of its bottom edge), unless the request states another point. Put a small filled dot (radius 3) at that shared point. Before writing each arrow, check: (tip - tail) must match the stated direction.
5. ANGLES. For an angle a from a base line with vertex (vx,vy) and radius r, the arc starts at (vx + r, vy) when the base runs right, and ends at (vx + r*cos(a), vy - r*sin(a)) on the other line. cos(30)=0.866, sin(30)=0.5; cos(45)=0.707, sin(45)=0.707; cos(60)=0.5, sin(60)=0.866. Write <path d="M x0 y0 A r r 0 0 sweep x1 y1" fill="none" stroke="#111111" stroke-width="2"/> with sweep 0 when the angle opens up from the base to the right of the vertex. The endpoint must lie ON the other line — compute it; never round it off the line. Put the angle label (for example 30°) just inside the arc, a few pixels from the vertex. A right angle is shown with a small square corner or the label 90°.
6. LABELS. Use font-family="Arial, Helvetica, sans-serif", font-size 16, fill="#111111". Put each label beside the part it names (6 to 12 px away) and keep it fully inside the viewBox. Check that no label overlaps another label, a line, a symbol or the block it labels: a label must sit in clear space, never on a wire, ray, arrow or outline. If the natural spot lies on a line, move the label 12 px off to the side. Use text-anchor="middle" only when the anchor point is the centre of the label. Every number with a unit that the request gives (for example 5 cm, 12 cm, 40°) MUST appear in a label with the same value. Do not print the question, the answer or any unrequested value.
7. STANDARD SYMBOLS (textbook form, same style throughout).
   - Circuit: wires are horizontal and vertical segments that meet at right angles; no diagonal wires; a gap holds each component; a filled dot marks a junction. Battery/cell: parallel long and short lines. Resistor: narrow rectangle (or zigzag, pick one). Switch: two terminals with a hinged blade. Ammeter/voltmeter: circle with A or V inside. Lamp: circle with a cross. Label every component with its value (R = 4 Ω, 12 V). Draw the loop closed unless the request says the switch is open. Every wire ends at a component terminal, a junction dot or a battery terminal: never leave a wire hanging in space or running past the last branch. In a parallel circuit the two rails run only between the battery and the outermost branches, with no extra stubs.
   - Pulley: wheel as a circle, axle as a filled dot, support beam with short hatch marks, rope vertical on each side touching the wheel rim; load hung from one end, effort arrow at the other.
   - Inclined plane: right triangle on a horizontal base; label the base angle with an arc; the block sits on the hypotenuse.
   - Lens and mirror: lens as a vertical lens outline, mirror as a vertical line with hatch marks on the back, principal axis horizontal, rays straight with arrowheads; dashed lines for virtual rays. For a reflection or refraction ray diagram, compute every ray from the stated angle with the normal: the ray moves L*cos(θ) along the normal and L*sin(θ) across it (sin40=0.643, cos40=0.766; sin30=0.5, cos30=0.866; sin45=cos45=0.707; sin60=0.866, cos60=0.5). The reflected ray leaves at the same angle to the normal on the other side; label the angle between each ray and the normal.
   - Apparatus: simple outlines in side view with flat bases (test tube with rounded bottom, beaker, flask, stand); tubes, ropes and wires must touch the parts they join.
   - Biology (cell, organ, leaf, plant): simple clear outline of the named structure; label each part the request names; no shading.
   - Graph or axes: horizontal and vertical axes with arrowheads and axis labels; straight axes at right angles; plot only the stated shape or points.
8. FINAL SELF-CHECK — do not skip. Re-read the request and verify:
   - Every part, arrow and label requested is drawn once, and nothing extra is drawn.
   - Every number with a unit in the request (5 cm, 12 cm, 40°) appears as a text label.
   - Each arrow's tail and tip match the stated start point and direction (check the numbers).
   - Resting objects sit on top of their surface; angle arcs start and end on the lines; connected parts actually touch; every wire ends at a component, a junction or a battery terminal (no hanging wire ends).
   - In a ray diagram, each ray makes the stated angle with the normal (check with the sin/cos values above).
   - No label overlaps another label or a line; everything is inside the viewBox.
   - No transform, style, class, script or external link is present.
   If any check fails, fix it and check again before returning.${fix ? `\n\nPROBLEMS FOUND IN YOUR PREVIOUS DRAWING — fix every one:\n${fix}` : ""}

REQUEST
${description.trim()}${q ? `\n\nQuestion this picture goes with (context only — do not print it):\n${q}` : ""}`;
}

/**
 * Pull the SVG out of the model's reply. Models wrap it in code fences or add a
 * sentence before it even when told not to; take the outermost <svg> block.
 */
export function extractSvg(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:svg|xml|html)?/gi, "")
    .trim();
  const start = cleaned.search(/<svg\b/i);
  if (start < 0) return "";
  const end = cleaned.toLowerCase().lastIndexOf("</svg>");
  if (end < start) return "";
  return cleaned.slice(start, end + 6);
}

const ALLOWED_TAGS = new Set([
  "svg", "g", "path", "line", "polyline", "polygon", "rect", "circle",
  "ellipse", "text", "tspan", "defs", "marker", "title", "desc",
]);
// Tags whose whole content is dropped (not just the tag).
const DROP_WITH_CONTENT = new Set([
  "script", "style", "foreignobject", "iframe", "object", "embed",
  "image", "use", "a", "filter", "animate", "set",
]);
// Tag names are matched lower-case; SVG attributes are case-sensitive and
// listed here in their real spelling.
const ALLOWED_ATTRS = new Set([
  "xmlns", "viewbox", "width", "height", "fill", "stroke", "stroke-width",
  "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "stroke-opacity",
  "fill-opacity", "opacity", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy",
  "r", "rx", "ry", "d", "points", "font-size", "font-family",
  "font-weight", "font-style", "text-anchor", "dominant-baseline", "dx", "dy",
  "marker-end", "marker-start", "marker-mid", "markerwidth", "markerheight",
  "refx", "refy", "orient", "markerunits", "id", "preserveaspectratio",
  "text-decoration", "letter-spacing",
]);
const ATTR_CANON: Record<string, string> = {
  viewbox: "viewBox",
  preserveaspectratio: "preserveAspectRatio",
  markerwidth: "markerWidth",
  markerheight: "markerHeight",
  refx: "refX",
  refy: "refY",
  markerunits: "markerUnits",
};
const MAX_SVG_CHARS = 80_000;

function escapeText(s: string): string {
  return s
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function safeAttrValue(name: string, value: string): string | null {
  const v = value.trim();
  if (!v) return "";
  if (name === "xmlns") {
    return v === "http://www.w3.org/2000/svg" ? v : null;
  }
  // No scripts, data blobs or external fetches. A local paint/marker
  // reference such as url(#arrow) is fine.
  if (/javascript:|data:|https?:|expression\s*\(|@import/i.test(v)) return null;
  if (/url\s*\(/i.test(v) && !/^url\(\s*['"]?#[\w-]+['"]?\s*\)$/.test(v)) return null;
  return v;
}

/**
 * Reduce model-written SVG to a safe, small drawing: allowed elements and
 * attributes only, no scripts or external links, one viewBox. Returns null
 * when nothing drawable is left, so a broken picture is never stored.
 */
export function sanitizeFigureSvg(raw: string): string | null {
  let svg = extractSvg(raw);
  if (!svg || svg.length > 200_000) return null;
  // A transformed group hides where arrows and objects really are (and a
  // rotated arrow no longer points the way it reads). Drawings use absolute
  // coordinates only; anything with a transform is sent back to be redrawn.
  if (/\stransform\s*=/i.test(svg)) return null;

  svg = svg.replace(/<!--[\s\S]*?-->/g, "").replace(/<\?[\s\S]*?\?>/g, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "");

  const out: string[] = [];
  let sawSvg = false;
  let svgClosed = false;
  let drawables = 0;
  let dropDepth = 0;
  const stack: string[] = [];

  const tokens = svg.match(/<[^>]*>|[^<]+/g) || [];
  for (const token of tokens) {
    if (token.startsWith("<")) {
      const closing = /^<\s*\//.test(token);
      const nameMatch = token.match(/^<\s*\/?\s*([a-zA-Z][\w:.-]*)/);
      const name = (nameMatch?.[1] || "").toLowerCase();
      const selfClosing = /\/\s*>$/.test(token);

      if (dropDepth > 0) {
        if (!closing && DROP_WITH_CONTENT.has(name) && !selfClosing) dropDepth++;
        else if (closing && DROP_WITH_CONTENT.has(name)) dropDepth--;
        continue;
      }
      if (DROP_WITH_CONTENT.has(name)) {
        if (!closing && !selfClosing) dropDepth = 1;
        continue;
      }
      if (!ALLOWED_TAGS.has(name)) continue;
      if (closing) {
        // Close the nearest matching tag (and anything left open inside it)
        // so the markup stays balanced.
        const idx = stack.lastIndexOf(name);
        if (idx >= 0) {
          while (stack.length > idx) out.push(`</${stack.pop()}>`);
        }
        if (name === "svg") svgClosed = true;
        continue;
      }
      if (name === "svg") {
        if (sawSvg) continue; // only one root
        sawSvg = true;
      } else if (!sawSvg || svgClosed) {
        continue;
      }

      // Rebuild the opening tag with allowed attributes only.
      const attrs: Array<[string, string]> = [];
      const seen = new Set<string>();
      const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let m: RegExpExecArray | null;
      while ((m = attrRe.exec(token))) {
        const key = m[1].toLowerCase();
        if (!ALLOWED_ATTRS.has(key) || seen.has(key)) continue;
        const canon = ATTR_CANON[key] || key;
        const val = safeAttrValue(key, m[2] ?? m[3] ?? "");
        if (val === null) continue;
        seen.add(key);
        attrs.push([canon, val]);
      }
      // Normalise the root: no fixed pixel size, always one viewBox.
      if (name === "svg") {
        const keep = attrs.filter(([k]) => k !== "width" && k !== "height");
        if (!seen.has("xmlns")) keep.unshift(["xmlns", "http://www.w3.org/2000/svg"]);
        if (!seen.has("viewbox")) keep.push(["viewBox", "0 0 640 400"]);
        attrs.length = 0;
        attrs.push(...keep);
      }
      if (["path", "line", "polyline", "polygon", "rect", "circle", "ellipse", "text"].includes(name)) {
        drawables++;
      }
      const attrText = attrs.map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join("");
      out.push(`<${name}${attrText}${selfClosing ? "/>" : ">"}`);
      if (!selfClosing) stack.push(name);
    } else if (sawSvg && !svgClosed) {
      if (!token.trim()) {
        // Keep a single space between words on the same line, drop layout only whitespace.
        if (/^[ \t]+$/.test(token)) out.push(" ");
        continue;
      }
      out.push(escapeText(token));
    }
  }
  if (!sawSvg) return null;
  while (stack.length > 0) out.push(`</${stack.pop()}>`);
  if (!svgClosed) out.push("</svg>");
  const result = out.join("").trim();
  if (drawables === 0 || result.length > MAX_SVG_CHARS) return null;
  if (!/<(?:path|line|polyline|polygon|rect|circle|ellipse|text)\b/i.test(result)) return null;
  return result;
}

/**
 * Reviewer prompt: a second model pass checks the finished drawing against the
 * request by doing the arithmetic (arrow tails and tips, arc ends on the lines,
 * objects resting on surfaces) before it says the picture is right. When a
 * check fails it must return a corrected SVG. This is what keeps wrong arrows,
 * floating blocks and gaping angle arcs out of saved quizzes.
 */
export function buildFigureCheckPrompt(description: string, question: string | undefined, svg: string): string {
  const q = question?.trim();
  return `You are a strict reviewer of an exam figure drawn as SVG. Find errors by checking the numbers, not by trusting the look of the picture. Do NOT return an edited SVG.

REQUEST
${description.trim()}${q ? `\nQuestion (context only): ${q}` : ""}

Check the SVG below against every rule:
1. Content: every part, arrow and label requested is drawn once; nothing extra is drawn; no unrequested values; nothing reveals the answer. Every number with a unit in the request (5 cm, 12 cm, 40°, 4 Ω) appears as a text label in the SVG; a missing value is a problem.
2. Arrows: for each arrow (a <line> with marker-end), note its tail (x1,y1) and tip (x2,y2). Its direction must match the request's words: straight down = +y with the same x, up = -y, right = +x with the same y, left = -x; up the plane = along the slope toward its high end; down the plane = toward its low end; perpendicular to a surface = 90 degrees to it, away from the solid. For several force arrows on one object, all tails must be the same point at the bottom-centre of the object (the middle of its bottom edge), unless the request names another point.
3. Resting objects: an object resting on a surface (a block on a plane, a book on a table) sits on top of the surface line; its base touches the line and it never crosses or straddles it.
4. Angles: an angle arc starts on one drawn line and ends EXACTLY on the other. For vertex (vx,vy), radius r and angle a from a horizontal base, the end is (vx + r*cos(a), vy - r*sin(a)); cos30=0.866, sin30=0.5; cos45=sin45=0.707; cos60=0.5, sin60=0.866. Right angles have a square mark or a 90° label.
5. Standard symbols: circuits use only horizontal and vertical wires with right-angle corners, gaps for components, dots for junctions, and the correct battery, resistor, switch, meter and lamp symbols; EVERY wire end must meet a component, a junction dot or a battery terminal — flag any wire that hangs in space or runs past the last branch; pulleys show a wheel, axle and vertical ropes touching the rim; inclined planes label the base angle; lenses and mirrors have a principal axis and straight rays. Wires, ropes and tubes touch the parts they join. In a reflection diagram, the incident and reflected rays make equal angles with the normal, and each angle must match the stated value: a ray at θ to a vertical normal moves sin(θ) across and cos(θ) along it (sin40=0.643, cos40=0.766; sin30=0.5, cos30=0.866; sin45=cos45=0.707; sin60=0.866, cos60=0.5).
6. Labels: inside the viewBox (x 0..640, y 0..400); readable; no label overlaps another label, a line or a symbol; every requested label is spelled as asked.
7. Geometry: straight lines are straight, closed shapes are closed, no transform, style, class or script, and every marker-end="url(#id)" has a <marker id="id">.
8. Layout: all parts are inside the viewBox with a margin of at least 10; nothing important is cut off.

State each check in short strings in "checks" (name the numbers you used for arrows and arcs), then give "ok": true only when every check passes. If any check fails, set "ok": false and put one short sentence per error in "problems". If the request asks for something the SVG does not show, that is a problem.

Reply with JSON only:
{"checks":["..."],"ok":true}
or
{"checks":["..."],"ok":false,"problems":["..."]}

SVG:
${svg}`;
}

/** Parse the reviewer's JSON reply. Null means the reply was unusable. */
export function parseFigureCheck(
  raw: string
): { ok: boolean; problems: string[]; svg?: string } | null {
  let cleaned = String(raw || "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const a = cleaned.indexOf("{");
  const b = cleaned.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  cleaned = cleaned.slice(a, b + 1);
  // Models sometimes put literal line breaks inside JSON strings (the SVG).
  try {
    cleaned = cleaned.replace(/"(?:[^"\\]|\\.)*"/g, (m) =>
      m.replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t")
    );
  } catch { /* keep the original text */ }
  try {
    const p = JSON.parse(cleaned) as { ok?: unknown; problems?: unknown; svg?: unknown };
    const ok = p.ok === true;
    const problems = Array.isArray(p.problems)
      ? p.problems.map((x) => String(x).replace(/\s+/g, " ").trim()).filter(Boolean)
      : [];
    const svg = typeof p.svg === "string" && /<svg\b/i.test(p.svg) ? p.svg : undefined;
    if (!ok && problems.length === 0 && !svg) return null;
    return { ok, problems, svg: ok ? undefined : svg };
  } catch {
    return null;
  }
}

interface Pt {
  x: number;
  y: number;
}

function parseNumbers(input: string): number[] {
  return (input.match(/-?\d+(?:\.\d+)?/g) || []).map(Number).filter(Number.isFinite);
}

function nearestOnSegment(p: Pt, a: Pt, b: Pt): { d: number; p: Pt } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return { d: Math.hypot(p.x - a.x, p.y - a.y), p: a };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { d: Math.hypot(p.x - q.x, p.y - q.y), p: q };
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/**
 * Put small gaps right: a single-arc path (an angle mark) whose end lands a few
 * pixels off a drawn straight line is snapped onto that line. This fixes the
 * common model slip where a 30° arc ends just below or above the slope.
 */
export function snapArcEndpoints(svg: string): string {
  if (!svg.includes("A")) return svg;
  const segments: Array<{ a: Pt; b: Pt }> = [];
  const addPoints = (nums: number[], close: boolean) => {
    for (let i = 0; i + 3 < nums.length; i += 2) {
      segments.push({
        a: { x: nums[i], y: nums[i + 1] },
        b: { x: nums[i + 2], y: nums[i + 3] },
      });
    }
    if (close && nums.length >= 4) {
      segments.push({
        a: { x: nums[nums.length - 2], y: nums[nums.length - 1] },
        b: { x: nums[0], y: nums[1] },
      });
    }
  };
  // Only untransformed straight-line shapes count as surfaces and lines.
  for (const m of svg.matchAll(/<line\b([^>]*)>/gi)) {
    const attrs = m[1];
    if (/\btransform\s*=/i.test(attrs)) continue;
    const grab = (name: string) => attrs.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i"))?.[1];
    const nums = [grab("x1"), grab("y1"), grab("x2"), grab("y2")].map((v) => Number(v));
    if (nums.every(Number.isFinite)) {
      segments.push({ a: { x: nums[0], y: nums[1] }, b: { x: nums[2], y: nums[3] } });
    }
  }
  for (const m of svg.matchAll(/<poly(?:gon|line)\b([^>]*)>/gi)) {
    const attrs = m[1];
    if (/\btransform\s*=/i.test(attrs)) continue;
    const pts = attrs.match(/points\s*=\s*"([^"]*)"/i);
    if (pts) addPoints(parseNumbers(pts[1]), /polygon/i.test(m[0]));
  }
  if (segments.length === 0) return svg;

  const snap = (pt: Pt): Pt => {
    let best: { d: number; p: Pt } | null = null;
    for (const s of segments) {
      const r = nearestOnSegment(pt, s.a, s.b);
      if (!best || r.d < best.d) best = r;
    }
    // Already on a line, or too far to be a small slip: leave it alone.
    if (!best || best.d <= 0.15 || best.d > 8) return pt;
    return best.p;
  };

  return svg.replace(
    /<path\b([^>]*?)d="M\s*(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)\s*A\s*[-0-9.,\s]+?\s(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)"([^>]*)>/gi,
    (whole, pre: string, x0: string, y0: string, x1: string, y1: string, post: string) => {
      const p0 = snap({ x: Number(x0), y: Number(y0) });
      const p1 = snap({ x: Number(x1), y: Number(y1) });
      // Rebuild from the original d so the arc radii/flags stay untouched.
      const dMatch = whole.match(/d="([^"]*)"/i);
      if (!dMatch) return whole;
      let d = dMatch[1]
        .replace(/M\s*-?\d+(?:\.\d+)?[ ,]+-?\d+(?:\.\d+)?/, `M ${fmt(p0.x)} ${fmt(p0.y)}`);
      // Replace only the final coordinate pair after the arc flags.
      d = d.replace(/(\s)(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)\s*$/, (_all, sp) => `${sp}${fmt(p1.x)} ${fmt(p1.y)}`);
      return `<path${pre}d="${d}"${post}>`;
    }
  );
}
/**
 * Give every arrowhead reference a real marker when the drawing forgot its
 * <defs>. Without it the arrow lines render with no heads at all.
 */
export function ensureArrowMarkers(svg: string): string {
  const refs = new Set<string>();
  for (const m of svg.matchAll(/marker-(?:end|start|mid)\s*=\s*"url\(#([\w-]+)\)"/gi)) refs.add(m[1]);
  const missing = [...refs].filter(
    (id) => !new RegExp(`<marker\\b[^>]*\\bid\\s*=\\s*"${id}"`, "i").test(svg)
  );
  if (missing.length === 0) return svg;
  const defs = missing
    .map(
      (id) =>
        `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#111111"/></marker>`
    )
    .join("");
  if (/<defs\b/i.test(svg)) return svg.replace(/<defs\b[^>]*>/i, (m) => `${m}${defs}`);
  return svg.replace(/<svg\b[^>]*>/i, (m) => `${m}<defs>${defs}</defs>`);
}

/**
 * Mistakes a script can find without an AI: a label that runs outside the
 * frame or sits on top of another label. The reviewer is told the same rules,
 * but this check never misses them.
 */
export function figureProblems(svg: string): string[] {
  const problems: string[] = [];
  const segs: Array<{ a: Pt; b: Pt }> = [];
  const pushSeg = (x1: number, y1: number, x2: number, y2: number) =>
    segs.push({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
  const addPoly = (pts: number[], close: boolean) => {
    for (let i = 0; i + 3 < pts.length; i += 2) pushSeg(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
    if (close && pts.length >= 4) pushSeg(pts[pts.length - 2], pts[pts.length - 1], pts[0], pts[1]);
  };
  const attrNum = (attrs: string, name: string): number | null => {
    const v = attrs.match(new RegExp(`\\b${name}\\s*=\\s*"(-?[\\d.]+)"`, "i"))?.[1];
    return v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null;
  };

  // Anything that runs outside the 640x400 frame is a layout fault.
  let outOfFrame = false;
  const checkPt = (x: number, y: number) => {
    if (x < -2 || x > 642 || y < -2 || y > 402) outOfFrame = true;
  };
  for (const m of svg.matchAll(/<line\b([^>]*)>/gi)) {
    const attrs = m[1];
    const x1 = attrNum(attrs, "x1");
    const y1 = attrNum(attrs, "y1");
    const x2 = attrNum(attrs, "x2");
    const y2 = attrNum(attrs, "y2");
    if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
    pushSeg(x1, y1, x2, y2);
    checkPt(x1, y1);
    checkPt(x2, y2);
  }
  for (const m of svg.matchAll(/<poly(?:gon|line)\b([^>]*)>/gi)) {
    const ptsAttr = m[1].match(/\bpoints\s*=\s*"([^"]*)"/i)?.[1];
    if (!ptsAttr) continue;
    const nums = parseNumbers(ptsAttr);
    addPoly(nums, /^<polygon/i.test(m[0]));
    for (let i = 0; i + 1 < nums.length; i += 2) checkPt(nums[i], nums[i + 1]);
  }
  for (const m of svg.matchAll(/<rect\b([^>]*)>/gi)) {
    const attrs = m[1];
    const x = attrNum(attrs, "x") ?? 0;
    const y = attrNum(attrs, "y") ?? 0;
    const w = attrNum(attrs, "width") ?? 0;
    const h = attrNum(attrs, "height") ?? 0;
    addPoly([x, y, x + w, y, x + w, y + h, x, y + h], true);
    for (const [px, py] of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) checkPt(px, py);
  }
  for (const m of svg.matchAll(/<circle\b([^>]*)>/gi)) {
    const attrs = m[1];
    const cx = attrNum(attrs, "cx") ?? 0;
    const cy = attrNum(attrs, "cy") ?? 0;
    const r = attrNum(attrs, "r") ?? 0;
    checkPt(cx - r, cy - r);
    checkPt(cx + r, cy + r);
  }
  for (const m of svg.matchAll(/<ellipse\b([^>]*)>/gi)) {
    const attrs = m[1];
    const cx = attrNum(attrs, "cx") ?? 0;
    const cy = attrNum(attrs, "cy") ?? 0;
    const rx = attrNum(attrs, "rx") ?? 0;
    const ry = attrNum(attrs, "ry") ?? 0;
    checkPt(cx - rx, cy - ry);
    checkPt(cx + rx, cy + ry);
  }
  for (const m of svg.matchAll(/<path\b([^>]*)>/gi)) {
    const d = m[1].match(/\bd\s*=\s*"([^"]*)"/i)?.[1] || "";
    if (!/^[MLml0-9.,\s-]+$/.test(d)) continue; // arcs and curves are left alone
    const toks = d.match(/[MLml]|-?\d+(?:\.\d+)?/g) || [];
    let cur: Pt | null = null;
    for (let i = 0; i < toks.length; ) {
      const t = toks[i];
      if (/^[MLml]$/.test(t)) {
        const x = Number(toks[i + 1]);
        const y = Number(toks[i + 2]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          let nx: number = x;
          let ny: number = y;
          if (/[ml]/.test(t) && cur) {
            nx = cur.x + x;
            ny = cur.y + y;
          }
          if (/[Ll]/.test(t) && cur) pushSeg(cur.x, cur.y, nx, ny);
          cur = { x: nx, y: ny };
          checkPt(nx, ny);
          i += 3;
          continue;
        }
      }
      i++;
    }
  }
  if (outOfFrame) problems.push("A line or shape runs outside the picture.");

  // White-filled shapes (a meter circle, a box) hide the lines behind them, so
  // a label printed inside one does not sit on those lines.
  const isWhite = (attrs: string) => {
    const fill = attrs.match(/\bfill\s*=\s*"([^"]+)"/i)?.[1]?.trim().toLowerCase() || "";
    return fill === "#fff" || fill === "#ffffff" || fill === "white" || fill === "rgb(255,255,255)";
  };
  const opaque: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  for (const m of svg.matchAll(/<rect\b([^>]*)>/gi)) {
    if (!isWhite(m[1])) continue;
    const x = attrNum(m[1], "x") ?? 0;
    const y = attrNum(m[1], "y") ?? 0;
    opaque.push({ x0: x, y0: y, x1: x + (attrNum(m[1], "width") ?? 0), y1: y + (attrNum(m[1], "height") ?? 0) });
  }
  for (const m of svg.matchAll(/<(?:circle|ellipse)\b([^>]*)>/gi)) {
    if (!isWhite(m[1])) continue;
    const cx = attrNum(m[1], "cx") ?? 0;
    const cy = attrNum(m[1], "cy") ?? 0;
    const rx = attrNum(m[1], "r") ?? attrNum(m[1], "rx") ?? 0;
    const ry = attrNum(m[1], "r") ?? attrNum(m[1], "ry") ?? 0;
    opaque.push({ x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry });
  }
  for (const m of svg.matchAll(/<polygon\b([^>]*)>/gi)) {
    if (!isWhite(m[1])) continue;
    const ptsAttr = m[1].match(/\bpoints\s*=\s*"([^"]*)"/i)?.[1];
    if (!ptsAttr) continue;
    const nums = parseNumbers(ptsAttr);
    if (nums.length < 4) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      x0 = Math.min(x0, nums[i]);
      x1 = Math.max(x1, nums[i]);
      y0 = Math.min(y0, nums[i + 1]);
      y1 = Math.max(y1, nums[i + 1]);
    }
    opaque.push({ x0, y0, x1, y1 });
  }

  // Text boxes: outside the frame, lying on a line, or on top of each other.
  const boxes: Array<{ label: string; x0: number; y0: number; x1: number; y1: number }> = [];
  for (const m of svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/gi)) {
    const attrs = m[1];
    const content = m[2].replace(/&[a-z#0-9]+;/gi, "x").trim();
    if (!content) continue;
    const x = attrNum(attrs, "x") ?? 0;
    const y = attrNum(attrs, "y") ?? 0;
    const fs = attrNum(attrs, "font-size") ?? 16;
    const anchor = attrs.match(/\btext-anchor\s*=\s*"(start|middle|end)"/i)?.[1]?.toLowerCase() || "start";
    const w = Math.max(fs * 0.6, [...content].length * fs * 0.58);
    const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
    const box = { label: content, x0, y0: y - fs * 0.85, x1: x0 + w, y1: y + fs * 0.25 };
    boxes.push(box);
    if (box.x0 < 2 || box.x1 > 638 || box.y0 < 2 || box.y1 > 398) {
      problems.push(`The label "${content}" is outside the picture.`);
      continue;
    }
    // Shrink the box a little so a label that sits close to a line is not
    // flagged; a line through the body of the text is.
    const bx0 = box.x0 + 1.5;
    const bx1 = box.x1 - 1.5;
    const by0 = box.y0 + 3;
    const by1 = box.y1 - 2;
    const hidden = opaque.some(
      (o) => box.x0 >= o.x0 - 1 && box.x1 <= o.x1 + 1 && box.y0 >= o.y0 - 1 && box.y1 <= o.y1 + 1
    );
    if (!hidden && segs.some((s) => segHitsBox(s.a, s.b, bx0, by0, bx1, by1))) {
      problems.push(`The label "${content}" lies on a line.`);
    }
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (ix > 2 && iy > 2) {
        const smaller = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
        if (ix * iy > smaller * 0.25) {
          problems.push(`The labels "${a.label}" and "${b.label}" overlap.`);
        }
      }
    }
  }
  return problems;
}

/**
 * Numbers with a unit in the request (5 cm, 4 Ω, 40°) must show up as labels in
 * the drawing. Returns one problem for each value that is missing.
 */
export function missingRequestNumbers(description: string, svg: string): string[] {
  const UNIT_NUM =
    /(\d+(?:\.\d+)?)\s*(?:cm|mm|km|kg|mg|ml|m\/s|Hz|kPa|Pa|°C|°|degrees?|ohms?|Ω|N|J|W|V|A|m|g|s|L)(?![A-Za-z])/g;
  const wanted: Array<{ value: number; label: string }> = [];
  for (const m of description.matchAll(UNIT_NUM)) {
    const value = Number(m[1]);
    if (!Number.isFinite(value) || wanted.some((w) => w.value === value)) continue;
    wanted.push({ value, label: m[0].replace(/\s+/g, " ").trim() });
  }
  if (wanted.length === 0) return [];
  const plain = svg.replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ");
  const shown = new Set<number>();
  for (const m of plain.matchAll(/\d+(?:\.\d+)?/g)) shown.add(Number(m[0]));
  return wanted
    .filter((w) => !shown.has(w.value))
    .map((w) => `The value ${w.label} from the request is missing from the picture.`);
}

/** True when the segment ab crosses or enters the rectangle. */
function segHitsBox(a: Pt, b: Pt, x0: number, y0: number, x1: number, y1: number): boolean {
  if (Math.max(a.x, b.x) < x0 || Math.min(a.x, b.x) > x1) return false;
  if (Math.max(a.y, b.y) < y0 || Math.min(a.y, b.y) > y1) return false;
  const inside = (p: Pt) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  if (inside(a) || inside(b)) return true;
  const cross = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const corners: Pt[] = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  for (let i = 0; i < 4; i++) {
    const c = corners[i];
    const d = corners[(i + 1) % 4];
    const d1 = cross(a, b, c);
    const d2 = cross(a, b, d);
    const d3 = cross(c, d, a);
    const d4 = cross(c, d, b);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
      return true;
    }
  }
  return false;
}
