/**
 * Exact pictures for the mechanics diagrams whose geometry must never be off:
 * a block on an inclined plane with its weight, normal reaction and friction.
 *
 * The drawing is computed here from the angle and the requested force names
 * and directions, so arrows start at the bottom-centre of the block, point the
 * way the question says, the block sits on the slope and the angle arc meets
 * both lines. Returns null for any request outside this shape, leaving the
 * model to draw it.
 */

const r2 = (n: number) => Math.round(n * 100) / 100;

function labelFor(text: string, pattern: RegExp, fallback: string): string {
  return pattern.exec(text)?.[1] || fallback;
}

export function drawInclinedPlane(request: string): string | null {
  const d = request.replace(/\s+/g, " ").trim();

  if (!/\b(inclined?\s+plane|incline|slope)\b/i.test(d)) return null;
  if (!/\b(block|crate|box|mass|body|object)\b/i.test(d)) return null;
  // Parts beyond a block and its weight / normal reaction / friction are left
  // to the model, which can draw anything else the request names.
  if (/\b(tension|pulley|spring|rod|beam|push|pull|pulling|pushed|effort|load|applied|two blocks|blocks)\b/i.test(d)) {
    return null;
  }

  // The angle must come from the request; never invent one.
  const angleMatch = d.match(/(\d+(?:\.\d+)?)\s*(?:°|deg(?:rees?)?)/i);
  if (!angleMatch) return null;
  const angle = Number(angleMatch[1]);
  if (!Number.isFinite(angle) || angle < 12 || angle > 65) return null;
  const rad = (angle * Math.PI) / 180;

  const W = labelFor(d, /\bweight\s+([A-Z])\b/, "W");
  const N = labelFor(d, /\bnormal(?:\s+reaction)?\s+([A-Z])\b/, "N");
  const F = labelFor(d, /\bfriction\s+([A-Z])\b/, "F");

  // A named force other than the three we draw (for example "force P").
  const extra = /\bforce\s+([A-Z])\b/.exec(d)?.[1];
  if (extra && ![W, N, F].includes(extra)) return null;

  const hasWeight = /\bweight\b/i.test(d) || /\bW\b/.test(d);
  const hasNormal = /\bnormal\b/i.test(d) || /\bN\b/.test(d);
  const hasFriction = /\bfriction\b/i.test(d) || /\bF\b/.test(d);

  let frictionUp = true;
  if (hasFriction) {
    const clause =
      d.split(/[.;]/).find((s) => /\bfriction\b|\bF\b/.test(s)) || d;
    const down = /\bdown(?:\s+the)?\s+(?:plane|slope|incline)\b|\bdown\s+along\b|\bdownward\b/i.test(clause);
    const up = /\bup(?:\s+the)?\s+(?:plane|slope|incline)\b|\bup\s+along\b|\bupward\b/i.test(clause);
    if (down && !up) frictionUp = false;
  }

  const groundY = 320;
  const vx = 120;
  const baseLen = Math.min(360, 190 / Math.tan(rad));
  const height = baseLen * Math.tan(rad);
  const ax = vx + baseLen;
  const ay = groundY - height;

  // Block rests on top of the slope, centred a little left of the middle.
  const t = baseLen * 0.42;
  const ux = Math.cos(rad);
  const uy = -Math.sin(rad);
  const nx = -Math.sin(rad);
  const ny = -Math.cos(rad);
  const px = vx + t * ux;
  const py = groundY + t * uy;
  const halfL = 36;
  const bh = 48;
  const b1 = { x: px - halfL * ux, y: py - halfL * uy };
  const b2 = { x: px + halfL * ux, y: py + halfL * uy };
  const b3 = { x: b2.x + bh * nx, y: b2.y + bh * ny };
  const b4 = { x: b1.x + bh * nx, y: b1.y + bh * ny };
  const blockPts = [b1, b2, b3, b4]
    .map((p) => `${r2(p.x)},${r2(p.y)}`)
    .join(" ");

  // Angle arc: starts on the base and ends exactly on the slope line.
  const arcR = Math.min(55, baseLen * 0.35);
  const a0 = { x: vx + arcR, y: groundY };
  const a1 = {
    x: vx + arcR * Math.cos(rad),
    y: groundY - arcR * Math.sin(rad),
  };
  // The angle label sits beside the arc, close to the base: clear of the
  // weight arrow and its label on steep slopes.
  const angLabel = { x: vx + arcR + 12, y: groundY - 6 };

  const marker = `<defs><marker id="arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#111111"/></marker></defs>`;
  const text = (x: number, y: number, value: string, anchor = "start") =>
    `<text x="${r2(x)}" y="${r2(y)}" font-family="Arial, Helvetica, sans-serif" font-size="16" fill="#111111"${anchor === "middle" ? ` text-anchor="middle"` : ""}>${value}</text>`;
  const arrow = (x1: number, y1: number, x2: number, y2: number) =>
    `<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" fill="none" stroke="#111111" stroke-width="2.5" marker-end="url(#arrow)"/>`;

  const parts: string[] = [marker];

  // The wedge and its angle mark.
  parts.push(
    `<polygon points="${vx},${groundY} ${r2(ax)},${groundY} ${r2(ax)},${r2(ay)}" fill="none" stroke="#111111" stroke-width="2.5"/>`
  );
  parts.push(
    `<path d="M ${r2(a0.x)} ${r2(a0.y)} A ${r2(arcR)} ${r2(arcR)} 0 0 0 ${r2(a1.x)} ${r2(a1.y)}" fill="none" stroke="#111111" stroke-width="2"/>`
  );
  parts.push(text(angLabel.x, angLabel.y, `${angle}°`));

  // The block, sitting on top of the slope.
  parts.push(
    `<polygon points="${blockPts}" fill="none" stroke="#111111" stroke-width="2.5"/>`
  );

  // All force arrows start from the bottom-centre of the block.
  if (hasWeight) {
    const len = Math.max(24, Math.min(85, groundY - 10 - py));
    parts.push(arrow(px, py, px, py + len));
    parts.push(text(px + 10, py + len / 2 + 4, W));
  }
  if (hasNormal) {
    const len = 82;
    const ex = px + len * nx;
    const ey = py + len * ny;
    parts.push(arrow(px, py, ex, ey));
    parts.push(text(ex - 26, ey + 14, N));
  }
  if (hasFriction) {
    const dirx = frictionUp ? ux : -ux;
    const diry = frictionUp ? uy : -uy;
    const room = frictionUp ? baseLen - t : t;
    const len = Math.min(80, Math.max(34, room * 0.85));
    parts.push(arrow(px, py, px + len * dirx, py + len * diry));
    // Put the label past the block, just above the arrow, so it never lands
    // inside the block or on another label.
    const dLabel = Math.min(len - 2, Math.max(halfL + 8, len * 0.8));
    const lx = px + dLabel * dirx + 14 * nx;
    const ly = py + dLabel * diry + 14 * ny;
    parts.push(text(lx, ly, F, "middle"));
  }
  if (hasWeight || hasNormal || hasFriction) {
    parts.push(`<circle cx="${r2(px)}" cy="${r2(py)}" r="3.2" fill="#111111"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">${parts.join("")}</svg>`;
}
