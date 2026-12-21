/** Fixes for cubic tank labels, two-piston labels, pipe B, gate at H, inverted oil labels, odd tank label. */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
mkdirSync("public/papers", { recursive: true });
mkdirSync(".cache/preview", { recursive: true });
const FONT = `font-family="Arial, Helvetica, sans-serif"`;
const defs = `<marker id="arrow" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#111"/></marker>`;
async function save(name, svg) {
  await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toFile(`public/papers/${name}.jpg`);
  writeFileSync(`.cache/preview/${name}.svg`, svg);
  console.log(`public/papers/${name}.jpg`);
}
const H = 'paint-order="stroke" stroke="#fff" stroke-width="6"';

// ── Cubic tank (labels fixed) ────────────────────────────────────────
{
  const W = 900, Hh = 470;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <rect x="150" y="150" width="230" height="110" fill="#fff" stroke="#111" stroke-width="4"/>
  <rect x="150" y="260" width="230" height="110" fill="#c9d6f0" stroke="#111" stroke-width="4"/>
  <path d="M250,240 l16,14 l-32,0 z" fill="none" stroke="#111" stroke-width="2.5"/>
  <text x="265" y="215" ${FONT} font-size="26" fill="#111" text-anchor="middle">Air</text>
  <text x="265" y="325" ${FONT} font-size="26" fill="#111" text-anchor="middle">Water</text>
  <circle cx="440" cy="210" r="34" fill="#fff" stroke="#111" stroke-width="3"/>
  <line x1="440" y1="234" x2="458" y2="216" stroke="#111" stroke-width="3" marker-end="url(#arrow)"/>
  <line x1="380" y1="200" x2="430" y2="220" stroke="#111" stroke-width="3"/>
  <text x="440" y="155" ${FONT} font-size="24" fill="#111" text-anchor="middle">8 kPa</text>
  <line x1="115" y1="150" x2="115" y2="260" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="100" y="212" ${FONT} font-size="24" fill="#111" text-anchor="end">1 m</text>
  <line x1="115" y1="260" x2="115" y2="370" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="100" y="322" ${FONT} font-size="24" fill="#111" text-anchor="end">1 m</text>
  <line x1="150" y1="120" x2="380" y2="120" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="265" y="106" ${FONT} font-size="24" fill="#111" text-anchor="middle">2 m</text>
  <text x="265" y="420" ${FONT} font-size="22" fill="#111" text-anchor="middle">Side view of tank wall</text>
  <!-- pressure distribution -->
  <polygon points="640,150 700,150 700,260 640,260" fill="#c9c9f0"/>
  <polygon points="640,260 700,260 640,370" fill="#c9d6f0"/>
  <g stroke="#111" stroke-width="2">
    ${Array.from({ length: 8 }, (_, i) => { const y = 150 + i * 14.3; const xe = y <= 260 ? 700 : 700 - (y - 260) * (60 / 110); return `<line x1="640" y1="${y}" x2="${xe}" y2="${y}" marker-end="url(#arrow)"/>`; }).join("")}
  </g>
  <line x1="640" y1="150" x2="700" y2="150" stroke="#111" stroke-width="2"/>
  <line x1="700" y1="150" x2="700" y2="260" stroke="#111" stroke-width="3"/>
  <line x1="700" y1="260" x2="640" y2="370" stroke="#111" stroke-width="3"/>
  <line x1="640" y1="150" x2="640" y2="370" stroke="#111" stroke-width="3"/>
  <text x="585" y="215" ${FONT} font-size="24" font-style="italic" fill="#111">A</text>
  <line x1="595" y1="212" x2="648" y2="200" stroke="#111" stroke-width="2"/>
  <text x="585" y="335" ${FONT} font-size="24" font-style="italic" fill="#111">B</text>
  <line x1="595" y1="330" x2="660" y2="300" stroke="#111" stroke-width="2"/>
  <line x1="740" y1="260" x2="820" y2="260" stroke="#111" stroke-width="2"/>
  <line x1="820" y1="260" x2="820" y2="310" stroke="#111" stroke-width="2.5" marker-end="url(#arrow)"/>
  <text x="832" y="292" ${FONT} font-size="24" font-style="italic" fill="#111">y</text>
  <text x="846" y="302" ${FONT} font-size="17" font-style="italic" fill="#111">p</text>
  <text x="680" y="420" ${FONT} font-size="22" fill="#111" text-anchor="middle">Pressure distribution</text>
</svg>`;
  await save("cubic-tank-v5", svg);
}

// ── Two-piston U-tube (labels fixed) ─────────────────────────────────
{
  const W = 760, Hh = 500;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <path d="M150,380 L150,430 L470,430 L470,120 L340,120 L340,380 Z" fill="#cfdcf7" stroke="#111" stroke-width="4"/>
  <rect x="150" y="355" width="120" height="25" fill="#b9b9b9" stroke="#111" stroke-width="3"/>
  <rect x="340" y="95" width="130" height="25" fill="#b9b9b9" stroke="#111" stroke-width="3"/>
  <line x1="210" y1="300" x2="210" y2="350" stroke="#111" stroke-width="3" marker-end="url(#arrow)"/>
  <text x="190" y="292" ${FONT} font-size="26" font-style="italic" fill="#111">F</text>
  <text x="208" y="292" ${FONT} font-size="17" fill="#111">1</text>
  <line x1="405" y1="60" x2="405" y2="88" stroke="#111" stroke-width="3" marker-end="url(#arrow)"/>
  <text x="385" y="52" ${FONT} font-size="26" font-style="italic" fill="#111">F</text>
  <text x="403" y="52" ${FONT} font-size="17" fill="#111">2</text>
  <text x="60" y="390" ${FONT} font-size="21" fill="#111">4-cm diameter</text>
  <line x1="190" y1="380" x2="205" y2="382" stroke="#111" stroke-width="2"/>
  <text x="490" y="115" ${FONT} font-size="21" fill="#111">10-cm diameter</text>
  <line x1="485" y1="108" x2="465" y2="108" stroke="#111" stroke-width="2"/>
  <line x1="340" y1="240" x2="250" y2="240" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="295" y="228" ${FONT} font-size="24" fill="#111" text-anchor="middle" ${H}>2 m</text>
  <line x1="340" y1="240" x2="295" y2="240" stroke="#fff" stroke-width="0"/>
  <text x="295" y="228" ${FONT} font-size="24" fill="#111" text-anchor="middle">2 m</text>
  <line x1="300" y1="240" x2="340" y2="240" stroke="#111" stroke-width="0"/>
  <line x1="150" y1="470" x2="470" y2="470" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="310" y="462" ${FONT} font-size="24" fill="#111" text-anchor="middle">2.2 m</text>
  <text x="540" y="350" ${FONT} font-size="24" fill="#111">Oil (S = 0.85)</text>
  <line x1="530" y1="345" x2="478" y2="360" stroke="#111" stroke-width="2"/>
  <line x1="340" y1="240" x2="315" y2="240" stroke="#111" stroke-width="0"/>
</svg>`;
  await save("two-piston-v5", svg);
}

// ── Pipe B (redrawn clean) ───────────────────────────────────────────
{
  const W = 760, Hh = 520;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <!-- pipe outline: bulb B, vertical run, elbow, inclined run -->
  <circle cx="250" cy="105" r="42" fill="#c9d6f0" stroke="#111" stroke-width="3.5"/>
  <path d="M226,146 L226,400 Q226,430 250,430 Q272,430 289,405 L585,185" fill="none" stroke="#111" stroke-width="34" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M226,146 L226,400 Q226,430 250,430 Q272,430 289,405 L585,185" fill="none" stroke="#c9d6f0" stroke-width="24" stroke-linejoin="round" stroke-linecap="round"/>
  <!-- fluid change at the elbow: darker fluid in the inclined run -->
  <path d="M262,422 Q272,430 289,405 L585,185" fill="none" stroke="#6f96c9" stroke-width="24" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M226,146 L226,400 Q226,428 248,430" fill="none" stroke="#c9d6f0" stroke-width="24" stroke-linejoin="round"/>
  <!-- cross in bulb -->
  <line x1="236" y1="105" x2="264" y2="105" stroke="#111" stroke-width="2.5"/>
  <line x1="250" y1="91" x2="250" y2="119" stroke="#111" stroke-width="2.5"/>
  <text x="305" y="98" ${FONT} font-size="26" font-style="italic" fill="#111">B</text>
  <!-- dims -->
  <line x1="160" y1="105" x2="160" y2="365" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="148" y="240" ${FONT} font-size="24" fill="#111" text-anchor="end">50 cm</text>
  <line x1="160" y1="365" x2="160" y2="440" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="148" y="410" ${FONT} font-size="24" fill="#111" text-anchor="end">10 cm</text>
  <line x1="160" y1="365" x2="226" y2="365" stroke="#111" stroke-width="1.5" stroke-dasharray="6 5"/>
  <!-- slope triangle -->
  <polygon points="440,278 470,278 470,255" fill="none" stroke="#111" stroke-width="2"/>
  <text x="446" y="272" ${FONT} font-size="17" fill="#111">3</text>
  <text x="476" y="270" ${FONT} font-size="17" fill="#111">4</text>
  <!-- length 50 cm along the inclined pipe -->
  <line x1="380" y1="392" x2="510" y2="285" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="455" y="355" ${FONT} font-size="24" fill="#111" ${H}>50 cm</text>
  <!-- fluid labels -->
  <text x="320" y="200" ${FONT} font-size="21" fill="#111">γ = 10 kN/m³</text>
  <line x1="335" y1="205" x2="265" y2="245" stroke="#111" stroke-width="2"/>
  <text x="470" y="150" ${FONT} font-size="21" fill="#111">γ = 20 kN/m³</text>
  <line x1="510" y1="160" x2="495" y2="245" stroke="#111" stroke-width="2"/>
</svg>`;
  await save("pipe-b-v5", svg);
}

// ── Gate hinged at H (redrawn clean) ─────────────────────────────────
{
  const W = 760, Hh = 520;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <!-- water -->
  <rect x="120" y="150" width="350" height="250" fill="#c9d6f0"/>
  <line x1="120" y1="150" x2="470" y2="150" stroke="#111" stroke-width="3"/>
  <path d="M170,132 l20,-14 l20,14 M190,118 l0,-10" fill="none" stroke="#111" stroke-width="2.5"/>
  <line x1="120" y1="150" x2="120" y2="400" stroke="#111" stroke-width="4"/>
  <!-- floor and right bank -->
  <rect x="120" y="400" width="520" height="70" fill="#c9c9c9" stroke="#111" stroke-width="3"/>
  <path d="M470,400 L530,330 L600,400 Z" fill="#c9c9c9" stroke="#111" stroke-width="3"/>
  <path d="M470,400 Q500,400 520,370 L565,300 L600,400" fill="none" stroke="#111" stroke-width="0"/>
  <!-- gate -->
  <line x1="560" y1="180" x2="300" y2="400" stroke="#111" stroke-width="7"/>
  <line x1="300" y1="400" x2="470" y2="400" stroke="#111" stroke-width="7"/>
  <circle cx="300" cy="400" r="8" fill="#fff" stroke="#111" stroke-width="3"/>
  <text x="270" y="430" ${FONT} font-size="26" font-style="italic" fill="#111" ${H}>H</text>
  <text x="482" y="392" ${FONT} font-size="26" font-style="italic" fill="#111" ${H}>E</text>
  <path d="M360,400 A60,60 0 0 1 338,352" fill="none" stroke="#111" stroke-width="3"/>
  <text x="368" y="382" ${FONT} font-size="24" fill="#111" ${H}>60°</text>
  <line x1="300" y1="450" x2="470" y2="450" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="385" y="482" ${FONT} font-size="24" fill="#111" text-anchor="middle">4 ft</text>
  <line x1="210" y1="150" x2="210" y2="400" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="198" y="285" ${FONT} font-size="26" font-style="italic" fill="#111" text-anchor="end">x</text>
  <text x="200" y="250" ${FONT} font-size="24" fill="#111">Water</text>
</svg>`;
  await save("gate-hinge-v5", svg);
}

// ── Inverted oil manometer (labels fixed) ────────────────────────────
{
  const W = 900, Hh = 480;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <polygon points="120,360 780,180 794,214 134,394" fill="#c9d6f0" stroke="#111" stroke-width="3"/>
  <circle cx="230" cy="332" r="6" fill="#111"/>
  <text x="180" y="440" ${FONT} font-size="26" font-style="italic" fill="#111">A</text>
  <text x="190" y="322" ${FONT} font-size="22" fill="#111" ${H}>Elevation = z</text>
  <text x="330" y="326" ${FONT} font-size="16" fill="#111" ${H}>1</text>
  <circle cx="650" cy="222" r="6" fill="#111"/>
  <text x="630" y="310" ${FONT} font-size="26" font-style="italic" fill="#111">B</text>
  <text x="650" y="270" ${FONT} font-size="22" fill="#111" ${H}>Elevation = z</text>
  <text x="800" y="256" ${FONT} font-size="16" fill="#111" ${H}>2</text>
  <text x="430" y="370" ${FONT} font-size="22" fill="#111" ${H}>Oil (S = 0.85)</text>
  <line x1="478" y1="345" x2="470" y2="300" stroke="#111" stroke-width="2" marker-end="url(#arrow)"/>
  <!-- inverted U manometer -->
  <path d="M230,332 L230,170 Q230,120 280,120 L300,120 Q350,120 350,170 L350,330 L600,255 L600,235" fill="none" stroke="#111" stroke-width="24" stroke-linejoin="round"/>
  <path d="M230,332 L230,170 Q230,120 280,120 L300,120 Q350,120 350,170 L350,330 L600,255 L600,235" fill="none" stroke="#d6e6f7" stroke-width="15" stroke-linejoin="round"/>
  <path d="M230,332 L230,170 Q230,120 280,120 L300,120 Q350,120 350,170 L350,330 L600,255 L600,235" fill="none" stroke="#111" stroke-width="3"/>
  <text x="360" y="150" ${FONT} font-size="22" fill="#111">Air</text>
  <line x1="358" y1="146" x2="330" y2="128" stroke="#111" stroke-width="2"/>
  <line x1="150" y1="332" x2="150" y2="150" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="135" y="245" ${FONT} font-size="22" font-style="italic" fill="#111" text-anchor="end">ℓ</text>
  <text x="135" y="265" ${FONT} font-size="16" fill="#111" text-anchor="end">1</text>
  <line x1="265" y1="120" x2="265" y2="180" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="275" y="160" ${FONT} font-size="22" font-style="italic" fill="#111">ℓ</text>
  <text x="288" y="164" ${FONT} font-size="16" fill="#111">2</text>
</svg>`;
  await save("inverted-oil-v5", svg);
}

// ── Odd tank: move "Air" label away from dimension ───────────────────
{
  const W = 760, Hh = 660;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}
  <pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="10" stroke="#8a8a8a" stroke-width="3"/></pattern></defs>
  <rect x="110" y="480" width="600" height="18" fill="#bbb" stroke="#111" stroke-width="2"/>
  <polygon points="130,130 185,130 185,270 260,410 260,480 130,480" fill="#c9d6f0"/>
  <polyline points="130,130 130,480 260,480 260,410 185,270 185,130 130,130" fill="none" stroke="#111" stroke-width="4"/>
  <polygon points="480,270 600,270 600,410 300,410" fill="#8fb0e0"/>
  <line x1="480" y1="270" x2="600" y2="270" stroke="#111" stroke-width="3"/>
  <line x1="480" y1="270" x2="300" y2="410" stroke="#111" stroke-width="4"/>
  <polygon points="300,410 670,410 670,480 300,480" fill="#8fb0e0"/>
  <line x1="600" y1="270" x2="600" y2="480" stroke="#111" stroke-width="4"/>
  <line x1="600" y1="200" x2="600" y2="270" stroke="#111" stroke-width="3"/>
  <line x1="185" y1="200" x2="670" y2="200" stroke="#111" stroke-width="4"/>
  <line x1="670" y1="200" x2="670" y2="480" stroke="#111" stroke-width="4"/>
  <path d="M300,410 L670,410" stroke="#111" stroke-width="2.5" stroke-dasharray="8 5"/>
  <text x="165" y="350" ${FONT} font-size="26" fill="#111" text-anchor="middle">Water</text>
  <text x="525" y="352" ${FONT} font-size="26" fill="#111" text-anchor="middle">S = 3.0</text>
  <text x="500" y="452" ${FONT} font-size="26" fill="#111" text-anchor="middle">Liquid</text>
  <text x="440" y="248" ${FONT} font-size="22" fill="#111" text-anchor="middle" ${H}>Air</text>
  <text x="635" y="320" ${FONT} font-size="22" fill="#111" text-anchor="middle">Air</text>
  <text x="120" y="120" ${FONT} font-size="24" font-style="italic" fill="#111">A</text>
  <text x="187" y="120" ${FONT} font-size="24" font-style="italic" fill="#111">B</text>
  <text x="592" y="190" ${FONT} font-size="24" font-style="italic" fill="#111">C</text>
  <text x="672" y="190" ${FONT} font-size="24" font-style="italic" fill="#111">D</text>
  <text x="210" y="80" ${FONT} font-size="22" fill="#111">Open to atmosphere</text>
  <line x1="230" y1="88" x2="170" y2="126" stroke="#111" stroke-width="2"/>
  <text x="100" y="100" ${FONT} font-size="22" font-style="italic" fill="#111">E</text>
  <line x1="118" y1="62" x2="118" y2="86" stroke="#111" stroke-width="2.5" marker-end="url(#arrow)"/>
  <text x="670" y="100" ${FONT} font-size="22" font-style="italic" fill="#111">E</text>
  <line x1="678" y1="62" x2="678" y2="86" stroke="#111" stroke-width="2.5" marker-end="url(#arrow)"/>
  <line x1="470" y1="200" x2="600" y2="200" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="535" y="192" ${FONT} font-size="22" fill="#111" text-anchor="middle" ${H}>2 m</text>
  <line x1="600" y1="172" x2="670" y2="172" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="635" y="164" ${FONT} font-size="22" fill="#111" text-anchor="middle" ${H}>1 m</text>
  <line x1="370" y1="130" x2="370" y2="200" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="380" y="172" ${FONT} font-size="22" fill="#111" ${H}>1 m</text>
  <line x1="370" y1="200" x2="370" y2="270" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="380" y="242" ${FONT} font-size="22" fill="#111" ${H}>1 m</text>
  <line x1="370" y1="270" x2="370" y2="410" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="380" y="345" ${FONT} font-size="22" fill="#111" ${H}>2 m</text>
  <line x1="370" y1="410" x2="370" y2="480" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="380" y="452" ${FONT} font-size="22" fill="#111" ${H}>1 m</text>
  <text x="410" y="530" ${FONT} font-size="24" fill="#111" text-anchor="middle">Elevation view</text>
  <rect x="130" y="560" width="70" height="56" fill="#fff" stroke="#111" stroke-width="3"/>
  <rect x="200" y="560" width="330" height="56" fill="#c9c9c9" stroke="#111" stroke-width="3"/>
  <line x1="480" y1="560" x2="480" y2="616" stroke="#111" stroke-width="2" stroke-dasharray="7 5"/>
  <text x="30" y="580" ${FONT} font-size="19" fill="#111">Open to</text>
  <text x="30" y="602" ${FONT} font-size="19" fill="#111">atmosphere</text>
  <line x1="118" y1="585" x2="140" y2="588" stroke="#111" stroke-width="2"/>
  <text x="340" y="545" ${FONT} font-size="19" fill="#111">Closed top</text>
  <line x1="420" y1="550" x2="440" y2="560" stroke="#111" stroke-width="2"/>
  <line x1="555" y1="560" x2="555" y2="616" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="565" y="596" ${FONT} font-size="21" fill="#111">1 m</text>
  <text x="380" y="642" ${FONT} font-size="21" fill="#111" text-anchor="middle">Plan view (view E-E)</text>
</svg>`;
  await save("odd-tank-v5", svg);
}
