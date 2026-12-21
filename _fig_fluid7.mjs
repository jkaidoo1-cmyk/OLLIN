/** Manometer with liquids A, B and mercury M (Q3.4 Finner & Franzini). */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
mkdirSync("public/papers", { recursive: true });
mkdirSync(".cache/preview", { recursive: true });
const FONT = `font-family="Arial, Helvetica, sans-serif"`;
const defs = `<marker id="arrow" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#111"/></marker>`;
const W = 720, H = 560;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
  <path d="M250,300 L250,185 Q250,155 285,155 Q320,155 320,185 L320,240" stroke="#111" stroke-width="24"/>
  <path d="M320,240 L320,380 Q320,412 355,412 Q390,412 390,380 L390,240" stroke="#111" stroke-width="24"/>
  <path d="M390,240 L390,185 Q390,155 425,155 Q460,155 460,185 L460,440" stroke="#111" stroke-width="24"/>
  <path d="M250,300 L250,185 Q250,155 285,155 Q320,155 320,185 L320,242" stroke="#b9c3ee" stroke-width="15"/>
  <path d="M320,240 L320,380 Q320,412 355,412 Q390,412 390,380 L390,240" stroke="#9a9a9a" stroke-width="15"/>
  <path d="M390,242 L390,185 Q390,155 425,155 Q460,155 460,185 L460,440" stroke="#7f86c9" stroke-width="15"/>
</g>
<circle cx="250" cy="320" r="22" fill="#b9c3ee" stroke="#111" stroke-width="2.5"/>
<text x="250" y="328" ${FONT} font-size="22" font-style="italic" fill="#111" text-anchor="middle">A</text>
<circle cx="460" cy="460" r="22" fill="#7f86c9" stroke="#111" stroke-width="2.5"/>
<text x="460" y="468" ${FONT} font-size="22" font-style="italic" fill="#111" text-anchor="middle">B</text>
<!-- levels -->
<g stroke="#111" stroke-width="1.5" stroke-dasharray="6 4">
  <line x1="150" y1="200" x2="480" y2="200"/>
  <line x1="150" y1="240" x2="480" y2="240"/>
  <line x1="150" y1="320" x2="230" y2="320"/>
  <line x1="150" y1="460" x2="440" y2="460"/>
</g>
<text x="170" y="194" ${FONT} font-size="22" font-style="italic" fill="#111">a</text>
<text x="170" y="258" ${FONT} font-size="22" font-style="italic" fill="#111">b</text>
<text x="170" y="314" ${FONT} font-size="22" font-style="italic" fill="#111">c</text>
<text x="170" y="454" ${FONT} font-size="22" font-style="italic" fill="#111">d</text>
<!-- dimensions -->
<line x1="115" y1="200" x2="115" y2="240" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
<text x="105" y="226" ${FONT} font-size="20" fill="#111" text-anchor="end">400 mm</text>
<line x1="115" y1="240" x2="115" y2="320" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
<text x="105" y="286" ${FONT} font-size="20" fill="#111" text-anchor="end">2.0 m</text>
<line x1="115" y1="320" x2="115" y2="460" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
<text x="105" y="396" ${FONT} font-size="20" fill="#111" text-anchor="end">3.0 m</text>
<text x="430" y="425" ${FONT} font-size="20" fill="#111">Hg</text>
<line x1="422" y1="415" x2="375" y2="395" stroke="#111" stroke-width="2" marker-end="url(#arrow)"/>
</svg>`;
await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toFile("public/papers/manometer-abm-v5.jpg");
writeFileSync(".cache/preview/manometer-abm-v5.svg", svg);
console.log("public/papers/manometer-abm-v5.jpg");
