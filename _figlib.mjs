import sharp from "sharp";
import { writeFileSync, mkdirSync } from "node:fs";
mkdirSync(".cache/preview", { recursive: true });
export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const T = (x, y, s, sz = 18, anchor = "middle", extra = "") =>
  `<text x="${x}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="${sz}" fill="#111" text-anchor="${anchor}" ${extra}>${esc(s)}</text>`;
export const L = (x1, y1, x2, y2, w = 2.5, dash = "") =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
export const P = (pts, w = 2.5, fill = "none", extra = "") =>
  `<polyline points="${pts}" fill="${fill}" stroke="#111" stroke-width="${w}" ${extra}/>`;
export const C = (cx, cy, r, fill = "#fff", w = 2.5) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="#111" stroke-width="${w}"/>`;
export const R = (x, y, w, h, fill = "none", sw = 2.5) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#111" stroke-width="${sw}"/>`;
export function svg(w, h, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`;
}
export function arrow(x1, y1, x2, y2, w = 2.2, sz = 9) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const px = x2 - sz * Math.cos(ang), py = y2 - sz * Math.sin(ang);
  const l = sz * 0.5;
  return L(x1, y1, x2, y2, w) +
    `<polygon points="${x2},${y2} ${px - l * Math.sin(ang)},${py + l * Math.cos(ang)} ${px + l * Math.sin(ang)},${py - l * Math.cos(ang)}" fill="#111"/>`;
}
export function dim(x1, y1, x2, y2, label, off = 14, sz = 15) {
  // double-headed dimension line with label in the middle
  const out = arrow(x1, y1, x2, y2, 1.6, 7) + arrow(x2, y2, x1, y1, 1.6, 7);
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const horiz = Math.abs(x2 - x1) > Math.abs(y2 - y1);
  return out + T(horiz ? mx : mx + off, horiz ? my - 6 : my + 4, label, sz);
}
export function rh(x, y, len, label, lp = "top") {
  const cx = x + len / 2, b = 22;
  const pts = [`${cx - b},${y}`];
  const n = 6;
  for (let i = 1; i < n; i++) pts.push(`${cx - b + (i * 2 * b) / n},${y + (i % 2 ? -8 : 8)}`);
  pts.push(`${cx + b},${y}`);
  return L(x, y, cx - b, y) + P(pts.join(" ")) + L(cx + b, y, x + len, y) +
    (label ? T(cx, lp === "top" ? y - 13 : y + 24, label, 16) : "");
}
export function rv(x, y, len, label, side = "left") {
  const cy = y + len / 2, b = 22;
  const pts = [`${x},${cy - b}`];
  const n = 6;
  for (let i = 1; i < n; i++) pts.push(`${x + (i % 2 ? -8 : 8)},${cy - b + (i * 2 * b) / n}`);
  pts.push(`${x},${cy + b}`);
  return L(x, y, x, cy - b) + P(pts.join(" ")) + L(x, cy + b, x, y + len) +
    (label ? T(side === "left" ? x - 14 : x + 14, cy + 5, label, 16, side === "left" ? "end" : "start") : "");
}
export function ch(x, y, label) {
  // capacitor in series along a horizontal wire, centred at x
  return L(x - 26, y, x - 6, y) + L(x - 6, y - 18, x - 6, y + 18) + L(x + 6, y - 18, x + 6, y + 18) + L(x + 6, y, x + 26, y) +
    (label ? T(x, y - 26, label, 15) : "");
}
export function cv(x, y, label) {
  // capacitor in series along a vertical wire, centred at y
  return L(x, y - 26, x, y - 6) + L(x - 18, y - 6, x + 18, y - 6) + L(x - 18, y + 6, x + 18, y + 6) + L(x, y + 6, x, y + 26) +
    (label ? T(x + 34, y + 5, label, 15) : "");
}
export function vs(x, y, label, topSign = "+", labSide = "left") {
  // vertical voltage source circle at (x,y) with leads already handled by caller
  return C(x, y, 18, "#fff") + T(x, y - 3, topSign, 15) + T(x, y + 13, topSign === "+" ? "−" : "+", 15) +
    (label ? T(labSide === "left" ? x - 28 : x + 28, y + 5, label, 16, labSide === "left" ? "end" : "start") : "");
}
export function hs(x, y, label, plusLeft = true) {
  return C(x, y, 18, "#fff") + T(x - 7, y + 5, plusLeft ? "+" : "−", 15) + T(x + 8, y + 5, plusLeft ? "−" : "+", 15) +
    (label ? T(x, y + 34, label, 16) : "");
}
export function isrc(x, y, dir, label) {
  // current source circle with arrow inside; dir one of up,down,left,right
  const r = 16;
  const a = dir === "up" ? [x, y - 9, x, y + 9] : dir === "down" ? [x, y + 9, x, y - 9] : dir === "left" ? [x + 10, y, x - 10, y] : [x - 10, y, x + 10, y];
  return C(x, y, r) + arrow(a[0], a[1], a[2], a[3], 2, 7) + (label ? T(x + (dir === "left" ? 0 : 26), y + (dir === "left" ? -24 : 5), label, 15) : "");
}
export function dot(x, y) { return `<circle cx="${x}" cy="${y}" r="4" fill="#111"/>`; }
export async function save(hash, w, h, body) {
  const s = svg(w, h, body);
  writeFileSync(`.cache/preview/${hash}-v5.svg`, s);
  await sharp(Buffer.from(s)).jpeg({ quality: 92 }).toFile(`public/papers/${hash}-v5.jpg`);
  console.log(`${hash}-v5.jpg`);
}
