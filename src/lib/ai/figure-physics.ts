/**
 * Exact pictures for two more common exam diagrams whose geometry must be
 * right: series/parallel circuits and reflection at a plane mirror.
 *
 * Both are computed from the numbers named in the request (battery voltage,
 * resistor values, the ray's angle to the normal). Returns null for any request
 * outside the shapes below, leaving the model to draw it.
 */

const r2 = (n: number) => Math.round(n * 100) / 100;
const ARROW_DEFS = `<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#111111"/></marker></defs>`;

function text(x: number, y: number, value: string, anchor: "start" | "middle" | "end" = "start", size = 16, weight = ""): string {
  const a = anchor === "start" ? "" : ` text-anchor="${anchor}"`;
  const w = weight ? ` font-weight="${weight}"` : "";
  return `<text x="${r2(x)}" y="${r2(y)}" font-family="Arial, Helvetica, sans-serif" font-size="${size}"${w} fill="#111111"${a}>${value}</text>`;
}

function vline(x: number, y1: number, y2: number): string {
  return `<line x1="${r2(x)}" y1="${r2(y1)}" x2="${r2(x)}" y2="${r2(y2)}" fill="none" stroke="#111111" stroke-width="2.5"/>`;
}

function hline(x1: number, x2: number, y: number): string {
  return `<line x1="${r2(x1)}" y1="${r2(y)}" x2="${r2(x2)}" y2="${r2(y)}" fill="none" stroke="#111111" stroke-width="2.5"/>`;
}

// ─── Mirror reflection ────────────────────────────────────────────────────

export function drawMirrorReflection(request: string): string | null {
  const d = request.replace(/\s+/g, " ").trim();
  if (!/\b(plane mirror|mirror)\b/i.test(d)) return null;
  if (!/\b(reflect|reflection|reflected ray|incident ray)\b/i.test(d)) return null;
  if (/\b(lens|refract|concave|convex|curved|prism|water|glass block)\b/i.test(d)) return null;

  const angleMatch = d.match(/(\d+(?:\.\d+)?)\s*(?:°|deg(?:rees?)?)/i);
  if (!angleMatch) return null;
  const angle = Number(angleMatch[1]);
  if (!Number.isFinite(angle) || angle < 5 || angle > 80) return null;
  const rad = (angle * Math.PI) / 180;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);

  const P = { x: 320, y: 290 };
  const L = 170;
  const incidentStart = { x: P.x - L * sin, y: P.y - L * cos };
  const reflectedEnd = { x: P.x + L * sin, y: P.y - L * cos };
  const arcR = 62;
  const normalArc = { x: P.x, y: P.y - arcR };
  const iArc = { x: P.x - arcR * sin, y: P.y - arcR * cos };
  const rArc = { x: P.x + arcR * sin, y: P.y - arcR * cos };

  const parts: string[] = [ARROW_DEFS];
  // Mirror surface and its hatch marks on the back (below).
  parts.push(`<line x1="80" y1="${P.y}" x2="560" y2="${P.y}" fill="none" stroke="#111111" stroke-width="3"/>`);
  for (let x = 110; x <= 530; x += 36) {
    parts.push(`<line x1="${x}" y1="${P.y}" x2="${x - 10}" y2="${P.y + 11}" fill="none" stroke="#111111" stroke-width="1.5"/>`);
  }
  // Normal (dashed) and the two rays.
  parts.push(`<line x1="${P.x}" y1="${P.y}" x2="${P.x}" y2="95" fill="none" stroke="#111111" stroke-width="2" stroke-dasharray="6,5"/>`);
  parts.push(`<line x1="${r2(incidentStart.x)}" y1="${r2(incidentStart.y)}" x2="${P.x}" y2="${P.y}" fill="none" stroke="#111111" stroke-width="2.5" marker-end="url(#arrow)"/>`);
  parts.push(`<line x1="${P.x}" y1="${P.y}" x2="${r2(reflectedEnd.x)}" y2="${r2(reflectedEnd.y)}" fill="none" stroke="#111111" stroke-width="2.5" marker-end="url(#arrow)"/>`);
  parts.push(`<circle cx="${P.x}" cy="${P.y}" r="3.5" fill="#111111"/>`);
  // Angle arcs: each starts or ends on the normal and the ray.
  parts.push(`<path d="M ${r2(iArc.x)} ${r2(iArc.y)} A ${arcR} ${arcR} 0 0 1 ${r2(normalArc.x)} ${r2(normalArc.y)}" fill="none" stroke="#111111" stroke-width="2"/>`);
  parts.push(`<path d="M ${r2(normalArc.x)} ${r2(normalArc.y)} A ${arcR} ${arcR} 0 0 1 ${r2(rArc.x)} ${r2(rArc.y)}" fill="none" stroke="#111111" stroke-width="2"/>`);
  // Labels: rays named at their outer ends, clear of the lines.
  parts.push(text(incidentStart.x - 10, incidentStart.y + 5, "incident ray", "end"));
  parts.push(text(reflectedEnd.x + 10, reflectedEnd.y + 5, "reflected ray", "start"));
  parts.push(text(P.x + 12, 112, "normal", "start"));
  // i and r sit inside their angles when there is room, else beside the rays.
  if (angle >= 22) {
    const half = rad / 2;
    const midX = P.x - 42 * Math.sin(half);
    const midY = P.y - 42 * Math.cos(half) + 5;
    parts.push(text(midX, midY, "i", "middle"));
    parts.push(text(2 * P.x - midX, midY, "r", "middle"));
  } else {
    const near = 50;
    parts.push(text(P.x - near * sin - 12, P.y - near * cos + 5, "i", "end"));
    parts.push(text(P.x + near * sin + 12, P.y - near * cos + 5, "r", "start"));
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">${parts.join("")}</svg>`;
}

// ─── Series and parallel circuits ─────────────────────────────────────────

export function drawSeriesParallelCircuit(request: string): string | null {
  const d = request.replace(/\s+/g, " ").trim();
  const parallel = /\bparallel\b/i.test(d);
  const series = /\bseries\b/i.test(d);
  if (parallel === series) return null; // neither, or both
  if (!/\bcircuit\b/i.test(d) && !(parallel && /\bresistors?\b/i.test(d))) return null;
  // Anything beyond battery, resistors, switch and ammeter goes to the model.
  if (/\b(lamp|bulb|diode|led|fuse|voltmeter|capacitor|inductor|relay|motor|galvanometer|rheostat|variable|transistor|potentiometer|speaker)\b/i.test(d)) {
    return null;
  }
  const voltageMatch = d.match(/(\d+(?:\.\d+)?)\s*(?:V\b|volts?\b)/i);
  if (!voltageMatch) return null;
  const voltage = voltageMatch[1];

  // Number of resistors named ("two resistors", "three 2 ohm resistors").
  const countWord: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  // A number right before "resistor" may be its value ("4 ohm resistor") or
  // the supply ("12 V battery ... resistor"), so only a bare count is read.
  const countMatch = d.match(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b(?!\s*(?:Ω|ohms?\b|volts?\b|V\b))[^.;]{0,30}?\bresistors?\b/i
  );
  const declared = countMatch ? (countWord[countMatch[1].toLowerCase()] ?? Number(countMatch[1])) : 0;
  if (!Number.isFinite(declared) || declared > 2) return null;

  const resistors: Array<{ label: string; value: string }> = [];
  for (const m of d.matchAll(/\bR\s*_?\{?(\d+)\}?\s*=\s*(\d+(?:\.\d+)?)\s*(?:Ω|ohms?)\b/gi)) {
    resistors.push({ label: `R${subscript(m[1])}`, value: `${m[2]} Ω` });
  }
  if (resistors.length === 0) {
    for (const m of d.matchAll(/(\d+(?:\.\d+)?)\s*(?:Ω|ohms?)\b/gi)) {
      resistors.push({ label: `R${subscript(String(resistors.length + 1))}`, value: `${m[1]} Ω` });
    }
  }
  // "Two identical 4 ohm resistors" names the value once.
  if (declared === 2 && resistors.length === 1) {
    resistors.push({ label: `R${subscript("2")}`, value: resistors[0].value });
  }
  if (resistors.length === 0 || resistors.length > 2) return null;

  const hasSwitch = /\bswitch\b/i.test(d);
  const hasAmmeter = /\bammeter\b/i.test(d);
  if (!/\bbattery\b|\bcell\b|\bsource\b/i.test(d)) return null;

  const parts: string[] = [];
  const left = 110;
  const top = 110;
  const bottom = 310;
  const bY = 196; // top of the battery symbol on the left wire

  // Battery on the left wire (vertical), plates drawn across the wire.
  parts.push(vline(left, top, bY));
  parts.push(vline(left, bY + 24, bottom));
  parts.push(`<line x1="${left - 22}" y1="${bY}" x2="${left + 22}" y2="${bY}" fill="none" stroke="#111111" stroke-width="2"/>`);
  parts.push(`<line x1="${left - 11}" y1="${bY + 8}" x2="${left + 11}" y2="${bY + 8}" fill="none" stroke="#111111" stroke-width="4"/>`);
  parts.push(`<line x1="${left - 22}" y1="${bY + 16}" x2="${left + 22}" y2="${bY + 16}" fill="none" stroke="#111111" stroke-width="2"/>`);
  parts.push(`<line x1="${left - 11}" y1="${bY + 24}" x2="${left + 11}" y2="${bY + 24}" fill="none" stroke="#111111" stroke-width="4"/>`);
  parts.push(text(left - 30, bY + 18, `${voltage} V`, "end"));

  const switchGap = hasSwitch ? { x1: 160, x2: 205 } : null;
  const closedSwitch = /\bclosed\b/i.test(d);
  const switchSymbol = (y: number, x1: number, x2: number) => {
    const out: string[] = [];
    out.push(`<circle cx="${x1}" cy="${y}" r="3" fill="#111111"/>`);
    out.push(`<circle cx="${x2}" cy="${y}" r="3" fill="#111111"/>`);
    // Closed: the blade bridges both contacts. Open: hinged up from the left.
    if (closedSwitch) {
      out.push(`<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" fill="none" stroke="#111111" stroke-width="2.5"/>`);
    } else {
      out.push(`<line x1="${x1}" y1="${y}" x2="${x2 - 6}" y2="${y - 15}" fill="none" stroke="#111111" stroke-width="2.5"/>`);
    }
    out.push(text((x1 + x2) / 2, y - 24, "Switch", "middle"));
    return out.join("");
  };
  const ammeterSymbol = (cx: number, cy: number, labelBelow: boolean) => {
    const out: string[] = [];
    out.push(`<circle cx="${cx}" cy="${cy}" r="20" fill="#ffffff" stroke="#111111" stroke-width="2.5"/>`);
    out.push(text(cx, cy + 6, "A", "middle", 18, "bold"));
    out.push(text(cx, labelBelow ? cy + 42 : cy - 30, "Ammeter", "middle"));
    return out.join("");
  };
  const resistorV = (cx: number, cy: number, label: string) => {
    const w = 18, h = 60;
    return (
      `<rect x="${r2(cx - w / 2)}" y="${r2(cy - h / 2)}" width="${w}" height="${h}" fill="none" stroke="#111111" stroke-width="2.5"/>` +
      text(cx + w / 2 + 8, cy + 5, label, "start")
    );
  };
  const resistorH = (cx: number, cy: number, label: string) => {
    const w = 64, h = 18;
    return (
      `<rect x="${r2(cx - w / 2)}" y="${r2(cy - h / 2)}" width="${w}" height="${h}" fill="none" stroke="#111111" stroke-width="2.5"/>` +
      text(cx, cy - 18, label, "middle")
    );
  };

  if (series) {
    const right = 530;
    parts.push(vline(right, top, bottom));
    // Top wire: switch first, then the resistors in a row.
    const rectW = 64;
    const centers = resistors.length === 1 ? [380] : [305, 445];
    let cur = left;
    if (switchGap) {
      parts.push(hline(cur, switchGap.x1, top));
      parts.push(switchSymbol(top, switchGap.x1, switchGap.x2));
      cur = switchGap.x2;
    }
    for (let i = 0; i < resistors.length; i++) {
      const cx = centers[i];
      parts.push(hline(cur, cx - rectW / 2, top));
      parts.push(resistorH(cx, top, `${resistors[i].label} = ${resistors[i].value}`));
      cur = cx + rectW / 2;
    }
    parts.push(hline(cur, right, top));
    // Bottom wire with the ammeter in the main loop.
    if (hasAmmeter) {
      parts.push(hline(left, 300, bottom));
      parts.push(ammeterSymbol(320, bottom, true));
      parts.push(hline(340, right, bottom));
    } else {
      parts.push(hline(left, right, bottom));
    }
  } else {
    // Parallel: rails run from the battery to the last branch only.
    const branchX = resistors.length === 1 ? [390] : [330, 450];
    const last = branchX[branchX.length - 1];
    // Top rail.
    if (switchGap) {
      parts.push(hline(left, switchGap.x1, top));
      parts.push(switchSymbol(top, switchGap.x1, switchGap.x2));
      parts.push(hline(switchGap.x2, last, top));
    } else {
      parts.push(hline(left, last, top));
    }
    // Bottom rail.
    if (hasAmmeter) {
      const aCx = 245;
      parts.push(hline(left, aCx - 20, bottom));
      parts.push(ammeterSymbol(aCx, bottom, true));
      parts.push(hline(aCx + 20, last, bottom));
    } else {
      parts.push(hline(left, last, bottom));
    }
    // Each resistor is a vertical branch from the top rail to the bottom rail.
    // Junction dots mark the branches that sit inside a rail.
    for (let i = 0; i < resistors.length; i++) {
      const bx = branchX[i];
      if (i < resistors.length - 1) {
        parts.push(`<circle cx="${bx}" cy="${top}" r="3" fill="#111111"/>`);
        parts.push(`<circle cx="${bx}" cy="${bottom}" r="3" fill="#111111"/>`);
      }
      parts.push(vline(bx, top, bottom - 90));
      parts.push(resistorV(bx, bottom - 60, `${resistors[i].label} = ${resistors[i].value}`));
      parts.push(vline(bx, bottom - 30, bottom));
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">${parts.join("")}</svg>`;
}

function subscript(n: string): string {
  const map: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉" };
  return [...n].map((c) => map[c] || c).join("");
}
