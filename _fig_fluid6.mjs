/** Redraws: odd tank (corrected), cubic tank, two-piston, piston reservoir, cylinder in pipe, pipe B, two bulbs, inverted oil manometer, gate at H. */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
mkdirSync("public/papers", { recursive: true });
mkdirSync(".cache/preview", { recursive: true });
const FONT = `font-family="Arial, Helvetica, sans-serif"`;
const defs = `
  <marker id="arrow" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#111"/></marker>
  <pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="10" stroke="#8a8a8a" stroke-width="3"/></pattern>`;
async function save(name, svg) {
  await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toFile(`public/papers/${name}.jpg`);
  writeFileSync(`.cache/preview/${name}.svg`, svg);
  console.log(`public/papers/${name}.jpg`);
}
const H = 'paint-order="stroke" stroke="#fff" stroke-width="5"';

// ── Odd tank (White 3.20) corrected ──────────────────────────────────
{
  const W = 760, Hh = 660;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <rect x="110" y="480" width="600" height="18" fill="#bbb" stroke="#111" stroke-width="2"/>
  <!-- water -->
  <polygon points="130,130 185,130 185,270 260,410 260,480 130,480" fill="#c9d6f0"/>
  <polyline points="130,130 130,480 260,480 260,410 185,270 185,130 130,130" fill="none" stroke="#111" stroke-width="4"/>
  <!-- S=3.0 trapezoid -->
  <polygon points="480,270 600,270 600,410 300,410" fill="#8fb0e0"/>
  <line x1="480" y1="270" x2="600" y2="270" stroke="#111" stroke-width="3"/>
  <line x1="480" y1="270" x2="300" y2="410" stroke="#111" stroke-width="4"/>
  <!-- bottom liquid + right chamber liquid -->
  <polygon points="300,410 670,410 670,480 300,480" fill="#8fb0e0"/>
  <rect x="600" y="410" width="70" height="70" fill="#8fb0e0"/>
  <line x1="600" y1="270" x2="600" y2="480" stroke="#111" stroke-width="4"/>
  <line x1="600" y1="200" x2="600" y2="270" stroke="#111" stroke-width="3"/>
  <!-- cover CD and right wall -->
  <line x1="185" y1="200" x2="670" y2="200" stroke="#111" stroke-width="4"/>
  <line x1="670" y1="200" x2="670" y2="480" stroke="#111" stroke-width="4"/>
  <path d="M300,410 L670,410" stroke="#111" stroke-width="2.5" stroke-dasharray="8 5"/>
  <!-- labels -->
  <text x="165" y="350" ${FONT} font-size="26" fill="#111" text-anchor="middle">Water</text>
  <text x="525" y="350" ${FONT} font-size="26" fill="#111" text-anchor="middle">S = 3.0</text>
  <text x="500" y="452" ${FONT} font-size="26" fill="#111" text-anchor="middle">Liquid</text>
  <text x="400" y="245" ${FONT} font-size="24" fill="#111" text-anchor="middle">Air</text>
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
  <!-- dims -->
  <line x1="415" y1="200" x2="600" y2="200" stroke="#111" stroke-width="0"/>
  <line x1="470" y1="200" x2="600" y2="200" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="535" y="192" ${FONT} font-size="22" fill="#111" text-anchor="middle" ${H}>2 m</text>
  <line x1="600" y1="172" x2="670" y2="172" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="635" y="164" ${FONT} font-size="22" fill="#111" text-anchor="middle" ${H}>1 m</text>
  <line x1="350" y1="130" x2="350" y2="200" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="360" y="172" ${FONT} font-size="22" fill="#111" ${H}>1 m</text>
  <line x1="350" y1="200" x2="350" y2="270" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="360" y="242" ${FONT} font-size="22" fill="#111" ${H}>1 m</text>
  <line x1="350" y1="270" x2="350" y2="410" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="360" y="345" ${FONT} font-size="22" fill="#111" ${H}>2 m</text>
  <line x1="350" y1="410" x2="350" y2="480" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="360" y="452" ${FONT} font-size="22" fill="#111" ${H}>1 m</text>
  <text x="410" y="530" ${FONT} font-size="24" fill="#111" text-anchor="middle">Elevation view</text>
  <!-- plan -->
  <rect x="130" y="560" width="70" height="56" fill="#fff" stroke="#111" stroke-width="3"/>
  <rect x="200" y="560" width="330" height="56" fill="#c9c9c9" stroke="#111" stroke-width="3"/>
  <line x1="480" y1="560" x2="480" y2="616" stroke="#111" stroke-width="2" stroke-dasharray="7 5"/>
  <text x="30" y="580" ${FONT} font-size="19" fill="#111">Open to</text>
  <text x="30" y="602" ${FONT} font-size="19" fill="#111">atmosphere</text>
  <line x1="118" y1="585" x2="140" y2="588" stroke="#111" stroke-width="2"/>
  <text x="440" y="545" ${FONT} font-size="19" fill="#111">Closed top</text>
  <line x1="490" y1="550" x2="490" y2="560" stroke="#111" stroke-width="2"/>
  <line x1="555" y1="560" x2="555" y2="616" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="565" y="596" ${FONT} font-size="21" fill="#111">1 m</text>
  <text x="380" y="642" ${FONT} font-size="21" fill="#111" text-anchor="middle">Plan view (view E-E)</text>
</svg>`;
  await save("odd-tank-v5", svg);
}

// ── Cubic tank with pressure distribution (Q4) ───────────────────────
{
  const W = 900, Hh = 470;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <rect x="150" y="150" width="230" height="110" fill="#fff" stroke="#111" stroke-width="4"/>
  <rect x="150" y="260" width="230" height="110" fill="#c9d6f0" stroke="#111" stroke-width="4"/>
  <line x1="150" y1="260" x2="380" y2="260" stroke="#111" stroke-width="3"/>
  <path d="M250,240 l16,14 l-32,0 z" fill="none" stroke="#111" stroke-width="2.5"/>
  <text x="265" y="215" ${FONT} font-size="26" fill="#111" text-anchor="middle">Air</text>
  <text x="265" y="330" ${FONT} font-size="26" fill="#111" text-anchor="middle">Water</text>
  <!-- gauge -->
  <circle cx="440" cy="210" r="34" fill="#fff" stroke="#111" stroke-width="3"/>
  <line x1="440" y1="234" x2="458" y2="216" stroke="#111" stroke-width="3" marker-end="url(#arrow)"/>
  <line x1="380" y1="200" x2="430" y2="220" stroke="#111" stroke-width="3"/>
  <text x="440" y="155" ${FONT} font-size="24" fill="#111" text-anchor="middle">8 kPa</text>
  <!-- dims -->
  <line x1="115" y1="150" x2="115" y2="260" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="100" y="212" ${FONT} font-size="24" fill="#111" text-anchor="end">1 m</text>
  <line x1="115" y1="260" x2="115" y2="370" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="100" y="322" ${FONT} font-size="24" fill="#111" text-anchor="end">1 m</text>
  <line x1="150" y1="120" x2="380" y2="120" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="265" y="106" ${FONT} font-size="24" fill="#111" text-anchor="middle">2 m</text>
  <text x="265" y="420" ${FONT} font-size="22" fill="#111" text-anchor="middle">Side view of tank wall</text>
  <!-- pressure distribution -->
  <line x1="640" y1="150" x2="640" y2="370" stroke="#111" stroke-width="3"/>
  <g stroke="#111" stroke-width="2">
    <line x1="700" y1="150" x2="700" y2="150"/>
  </g>
  <polygon points="640,150 700,150 700,260 640,260" fill="#c9c9f0" stroke="none"/>
  <polygon points="640,260 700,260 640,370" fill="#c9d6f0" stroke="none"/>
  <rect x="640" y="150" width="60" height="110" fill="none" stroke="#111" stroke-width="0"/>
  <g stroke="#111" stroke-width="2">
    ${Array.from({ length: 8 }, (_, i) => { const y = 150 + i * 14.3; return `<line x1="640" y1="${y}" x2="${700 + (y <= 260 ? 0 : (y - 260) * 0.05)}" y2="${y}" marker-end="url(#arrow)"/>`; }).join("")}
  </g>
  <line x1="700" y1="150" x2="700" y2="260" stroke="#111" stroke-width="3"/>
  <line x1="700" y1="260" x2="640" y2="370" stroke="#111" stroke-width="3"/>
  <line x1="640" y1="150" x2="640" y2="370" stroke="#111" stroke-width="3"/>
  <line x1="640" y1="150" x2="600" y2="150" stroke="#111" stroke-width="1.5" stroke-dasharray="6 5"/>
  <line x1="640" y1="260" x2="600" y2="260" stroke="#111" stroke-width="1.5" stroke-dasharray="6 5"/>
  <line x1="640" y1="370" x2="600" y2="370" stroke="#111" stroke-width="1.5" stroke-dasharray="6 5"/>
  <text x="660" y="300" ${FONT} font-size="24" font-style="italic" fill="#111">A</text>
  <text x="608" y="330" ${FONT} font-size="24" font-style="italic" fill="#111">B</text>
  <line x1="740" y1="260" x2="820" y2="260" stroke="#111" stroke-width="2"/>
  <line x1="820" y1="260" x2="820" y2="310" stroke="#111" stroke-width="2.5" marker-end="url(#arrow)"/>
  <text x="835" y="292" ${FONT} font-size="24" font-style="italic" fill="#111">y</text>
  <text x="848" y="302" ${FONT} font-size="17" font-style="italic" fill="#111">p</text>
  <text x="680" y="420" ${FONT} font-size="22" fill="#111" text-anchor="middle">Pressure distribution</text>
</svg>`;
  await save("cubic-tank-v5", svg);
}

// ── Two-piston U-tube (Q3.8) ─────────────────────────────────────────
{
  const W = 760, Hh = 500;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <path d="M150,380 L150,430 L470,430 L470,120 L340,120 L340,380 Z" fill="#cfdcf7" stroke="#111" stroke-width="4"/>
  <rect x="150" y="355" width="120" height="25" fill="#b9b9b9" stroke="#111" stroke-width="3"/>
  <rect x="340" y="95" width="130" height="25" fill="#b9b9b9" stroke="#111" stroke-width="3"/>
  <line x1="210" y1="300" x2="210" y2="350" stroke="#111" stroke-width="3" marker-end="url(#arrow)"/>
  <text x="195" y="290" ${FONT} font-size="26" font-style="italic" fill="#111">F</text>
  <text x="212" y="298" ${FONT} font-size="17" fill="#111">1</text>
  <line x1="405" y1="60" x2="405" y2="88" stroke="#111" stroke-width="3" marker-end="url(#arrow)"/>
  <text x="390" y="52" ${FONT} font-size="26" font-style="italic" fill="#111">F</text>
  <text x="407" y="60" ${FONT} font-size="17" fill="#111">2</text>
  <line x1="150" y1="355" x2="100" y2="355" stroke="#111" stroke-width="0"/>
  <text x="210" y="336" ${FONT} font-size="20" fill="#111" text-anchor="middle">4-cm diameter</text>
  <text x="405" y="138" ${FONT} font-size="20" fill="#111" text-anchor="middle">10-cm diameter</text>
  <line x1="340" y1="240" x2="250" y2="240" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="295" y="228" ${FONT} font-size="24" fill="#111" text-anchor="middle">2 m</text>
  <line x1="150" y1="470" x2="470" y2="470" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="310" y="460" ${FONT} font-size="24" fill="#111" text-anchor="middle">2.2 m</text>
  <text x="570" y="300" ${FONT} font-size="24" fill="#111">Oil (S = 0.85)</text>
  <line x1="560" y1="295" x2="478" y2="340" stroke="#111" stroke-width="2"/>
  <text x="520" y="220" ${FONT} font-size="22" fill="#111" transform="rotate(-90 520 220)">Vertical</text>
</svg>`;
  await save("two-piston-v5", svg);
}

// ── Piston on oil reservoir + tube (Quiz 2 Q7) ───────────────────────
{
  const W = 760, Hh = 480;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <path d="M170,210 L170,380 L430,380 L430,430 L560,430 L560,90 L510,90 L510,380 L390,380 L390,210 Z" fill="#d6d6d6" stroke="#111" stroke-width="4"/>
  <line x1="170" y1="210" x2="390" y2="210" stroke="#111" stroke-width="0"/>
  <rect x="170" y="180" width="220" height="26" fill="#9a9a9a" stroke="#111" stroke-width="3"/>
  <rect x="245" y="135" width="72" height="45" fill="#fff" stroke="#111" stroke-width="3"/>
  <text x="281" y="165" ${FONT} font-size="24" font-style="italic" fill="#111" text-anchor="middle">w</text>
  <path d="M240,100 L300,100 L310,130 L230,130 Z" fill="url(#hatch)" stroke="#111" stroke-width="2"/>
  <text x="60" y="105" ${FONT} font-size="20" fill="#111">Weight</text>
  <line x1="140" y1="112" x2="235" y2="120" stroke="#111" stroke-width="2"/>
  <text x="60" y="205" ${FONT} font-size="20" fill="#111">Piston</text>
  <line x1="125" y1="200" x2="170" y2="195" stroke="#111" stroke-width="2"/>
  <text x="320" y="280" ${FONT} font-size="22" fill="#111">Oil</text>
  <line x1="345" y1="275" x2="380" y2="295" stroke="#111" stroke-width="2"/>
  <line x1="130" y1="210" x2="130" y2="380" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="118" y="305" ${FONT} font-size="24" font-style="italic" fill="#111" text-anchor="end">h</text>
  <text x="126" y="325" ${FONT} font-size="17" fill="#111" text-anchor="end">1</text>
  <line x1="170" y1="420" x2="390" y2="420" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="280" y="452" ${FONT} font-size="24" font-style="italic" fill="#111" text-anchor="middle">D</text>
  <text x="298" y="456" ${FONT} font-size="17" fill="#111">1</text>
  <line x1="620" y1="90" x2="620" y2="210" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="634" y="160" ${FONT} font-size="24" font-style="italic" fill="#111">h</text>
  <text x="650" y="164" ${FONT} font-size="17" fill="#111">2</text>
  <line x1="535" y1="90" x2="660" y2="90" stroke="#111" stroke-width="1.5" stroke-dasharray="6 5"/>
</svg>`;
  await save("piston-reservoir-v5", svg);
}

// ── Cylinder in a pipe with oil film (D, d, l) ───────────────────────
{
  const W = 620, Hh = 520;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <ellipse cx="260" cy="90" rx="120" ry="34" fill="#d0d0d0" stroke="#111" stroke-width="3"/>
  <path d="M140,90 L140,440 A120,34 0 0 0 380,440 L380,90" fill="#e8e8e8" stroke="#111" stroke-width="4"/>
  <ellipse cx="260" cy="150" rx="92" ry="26" fill="#fff" stroke="#111" stroke-width="3"/>
  <path d="M168,150 L168,400 A92,26 0 0 0 352,400 L352,150" fill="#f7f7f7" stroke="#111" stroke-width="3"/>
  <ellipse cx="260" cy="155" rx="92" ry="26" fill="none" stroke="#111" stroke-width="3"/>
  <line x1="195" y1="400" x2="195" y2="495" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="205" y="450" ${FONT} font-size="26" font-style="italic" fill="#111">ℓ</text>
  <line x1="140" y1="65" x2="380" y2="65" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="260" y="55" ${FONT} font-size="24" font-style="italic" fill="#111" text-anchor="middle">D</text>
  <line x1="168" y1="128" x2="352" y2="128" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <rect x="238" y="104" width="44" height="26" fill="#fff"/>
  <text x="260" y="124" ${FONT} font-size="24" font-style="italic" fill="#111" text-anchor="middle">d</text>
  <text x="410" y="110" ${FONT} font-size="22" fill="#111">Pipe</text>
  <line x1="405" y1="105" x2="385" y2="120" stroke="#111" stroke-width="2"/>
  <text x="410" y="220" ${FONT} font-size="22" fill="#111">Oil film</text>
  <line x1="405" y1="215" x2="358" y2="228" stroke="#111" stroke-width="2"/>
  <text x="410" y="330" ${FONT} font-size="22" fill="#111">Cylinder</text>
  <line x1="405" y1="325" x2="345" y2="330" stroke="#111" stroke-width="2"/>
</svg>`;
  await save("cylinder-pipe-v5", svg);
}

// ── Pipe B manometer (Q3.30) ─────────────────────────────────────────
{
  const W = 760, Hh = 520;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <!-- vertical pipe and bulb B -->
  <circle cx="270" cy="110" r="46" fill="#c9d6f0" stroke="#111" stroke-width="3.5"/>
  <line x1="255" y1="110" x2="285" y2="110" stroke="#111" stroke-width="2.5"/>
  <line x1="270" y1="95" x2="270" y2="125" stroke="#111" stroke-width="2.5"/>
  <text x="325" y="100" ${FONT} font-size="24" font-style="italic" fill="#111">B</text>
  <path d="M250,156 L250,420 Q250,460 280,460 Q310,460 310,420 L310,430 L390,350 L560,220" fill="none" stroke="#111" stroke-width="28" stroke-linejoin="round"/>
  <path d="M250,156 L250,420 Q250,460 280,460 Q310,460 310,420 L310,430 L390,350 L560,220" fill="none" stroke="#c9d6f0" stroke-width="18" stroke-linejoin="round"/>
  <rect x="262" y="200" width="16" height="160" fill="#6f96c9"/>
  <path d="M266,368 L300,368 L300,440 L380,368 L545,240" fill="none" stroke="#6f96c9" stroke-width="16" stroke-linejoin="round"/>
  <path d="M250,156 L250,420 Q250,460 280,460 Q310,460 310,420 L310,430 L390,350 L560,220" fill="none" stroke="#111" stroke-width="3"/>
  <!-- slope triangle -->
  <polygon points="440,260 470,260 470,238" fill="none" stroke="#111" stroke-width="2"/>
  <text x="446" y="254" ${FONT} font-size="17" fill="#111">3</text>
  <text x="472" y="252" ${FONT} font-size="17" fill="#111">4</text>
  <!-- dims -->
  <line x1="170" y1="110" x2="170" y2="370" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="160" y="245" ${FONT} font-size="24" fill="#111" text-anchor="end">50 cm</text>
  <line x1="170" y1="370" x2="170" y2="440" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="160" y="412" ${FONT} font-size="24" fill="#111" text-anchor="end">10 cm</text>
  <line x1="300" y1="480" x2="390" y2="400" stroke="#111" stroke-width="0"/>
  <text x="450" y="330" ${FONT} font-size="24" fill="#111">50 cm</text>
  <line x1="430" y1="345" x2="470" y2="392" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="360" y="180" ${FONT} font-size="21" fill="#111">γ = 10 kN/m³</text>
  <line x1="358" y1="185" x2="290" y2="205" stroke="#111" stroke-width="2"/>
  <text x="470" y="180" ${FONT} font-size="21" fill="#111">γ = 20 kN/m³</text>
  <line x1="500" y1="188" x2="480" y2="232" stroke="#111" stroke-width="2"/>
</svg>`;
  await save("pipe-b-v5", svg);
}

// ── Two bulbs manometer (Q3.42) ──────────────────────────────────────
{
  const W = 760, Hh = 520;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <circle cx="250" cy="120" r="44" fill="#c9d6f0" stroke="#111" stroke-width="3.5"/>
  <line x1="238" y1="120" x2="262" y2="120" stroke="#111" stroke-width="2.5"/>
  <line x1="250" y1="108" x2="250" y2="132" stroke="#111" stroke-width="2.5"/>
  <text x="250" y="152" ${FONT} font-size="22" font-style="italic" fill="#111" text-anchor="middle">A</text>
  <circle cx="430" cy="250" r="44" fill="#c9d6f0" stroke="#111" stroke-width="3.5"/>
  <line x1="418" y1="250" x2="442" y2="250" stroke="#111" stroke-width="2.5"/>
  <line x1="430" y1="238" x2="430" y2="262" stroke="#111" stroke-width="2.5"/>
  <text x="430" y="282" ${FONT} font-size="22" font-style="italic" fill="#111" text-anchor="middle">B</text>
  <path d="M226,150 L226,390 Q226,430 256,430 Q286,430 286,390 L286,250 L386,250 L386,395 Q386,430 410,430 Q434,430 434,395 L434,294" fill="none" stroke="#111" stroke-width="26" stroke-linejoin="round"/>
  <path d="M226,150 L226,390 Q226,430 256,430 Q286,430 286,390 L286,250 L386,250 L386,395 Q386,430 410,430 Q434,430 434,395 L434,294" fill="none" stroke="#c9d6f0" stroke-width="17" stroke-linejoin="round"/>
  <rect x="240" y="300" width="16" height="90" fill="#8fb0e0"/>
  <path d="M240,390 L278,390 L278,420 L256,420 L256,395 Z" fill="#8fb0e0" stroke="none"/>
  <rect x="242" y="396" width="40" height="10" fill="#8fb0e0"/>
  <rect x="278" y="412" width="118" height="14" fill="#8fb0e0"/>
  <rect x="394" y="330" width="16" height="90" fill="#cfcfcf"/>
  <path d="M240,390 L278,390 L278,420 Q300,424 324,420 Q350,424 374,414 L396,414 L396,430" fill="none" stroke="#8fb0e0" stroke-width="0"/>
  <path d="M226,150 L226,390 Q226,430 256,430 Q286,430 286,390 L286,250 L386,250 L386,395 Q386,430 410,430 Q434,430 434,395 L434,294" fill="none" stroke="#111" stroke-width="3"/>
  <text x="140" y="220" ${FONT} font-size="22" fill="#111">Fluid 1</text>
  <line x1="205" y1="225" x2="220" y2="230" stroke="#111" stroke-width="2"/>
  <text x="120" y="360" ${FONT} font-size="22" fill="#111">Fluid 2</text>
  <line x1="200" y1="355" x2="240" y2="355" stroke="#111" stroke-width="2"/>
  <text x="475" y="345" ${FONT} font-size="22" fill="#111">Fluid 3</text>
  <line x1="470" y1="342" x2="440" y2="350" stroke="#111" stroke-width="2"/>
  <line x1="490" y1="120" x2="490" y2="250" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="502" y="192" ${FONT} font-size="24" font-style="italic" fill="#111">x</text>
  <line x1="490" y1="250" x2="490" y2="320" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="502" y="292" ${FONT} font-size="24" font-style="italic" fill="#111">y</text>
  <line x1="490" y1="320" x2="490" y2="420" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="502" y="378" ${FONT} font-size="24" font-style="italic" fill="#111">z</text>
  <line x1="290" y1="420" x2="440" y2="420" stroke="#111" stroke-width="1.5" stroke-dasharray="6 5"/>
  <line x1="290" y1="250" x2="386" y2="250" stroke="#111" stroke-width="1.5" stroke-dasharray="6 5"/>
</svg>`;
  await save("two-bulbs-v5", svg);
}

// ── Inclined pipe with inverted oil manometer (Q3.49) ────────────────
{
  const W = 900, Hh = 480;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <!-- inclined pipe -->
  <polygon points="120,360 780,180 794,214 134,394" fill="#c9d6f0" stroke="#111" stroke-width="3"/>
  <circle cx="230" cy="332" r="6" fill="#111"/>
  <text x="210" y="420" ${FONT} font-size="24" font-style="italic" fill="#111">A</text>
  <line x1="240" y1="370" x2="320" y2="370" stroke="#111" stroke-width="0"/>
  <text x="240" y="360" ${FONT} font-size="22" fill="#111">Elevation = z</text>
  <text x="392" y="364" ${FONT} font-size="16" fill="#111">1</text>
  <circle cx="650" cy="222" r="6" fill="#111"/>
  <text x="630" y="300" ${FONT} font-size="24" font-style="italic" fill="#111">B</text>
  <line x1="660" y1="258" x2="740" y2="258" stroke="#111" stroke-width="0"/>
  <text x="660" y="248" ${FONT} font-size="22" fill="#111">Elevation = z</text>
  <text x="812" y="252" ${FONT} font-size="16" fill="#111">2</text>
  <text x="470" y="305" ${FONT} font-size="22" fill="#111">Oil (S = 0.85)</text>
  <line x1="480" y1="310" x2="450" y2="295" stroke="#111" stroke-width="2"/>
  <line x1="520" y1="313" x2="480" y2="330" stroke="#111" stroke-width="3" marker-end="url(#arrow)"/>
  <!-- inverted U manometer -->
  <path d="M230,332 L230,170 Q230,120 280,120 L300,120 Q350,120 350,170 L350,330 L600,255 L600,235" fill="none" stroke="#111" stroke-width="24" stroke-linejoin="round"/>
  <path d="M230,332 L230,170 Q230,120 280,120 L300,120 Q350,120 350,170 L350,330 L600,255 L600,235" fill="none" stroke="#d6e6f7" stroke-width="15" stroke-linejoin="round"/>
  <path d="M230,332 L230,170 Q230,120 280,120 L300,120 Q350,120 350,170 L350,330 L600,255 L600,235" fill="none" stroke="#111" stroke-width="3"/>
  <text x="360" y="150" ${FONT} font-size="22" fill="#111">Air</text>
  <line x1="358" y1="146" x2="330" y2="128" stroke="#111" stroke-width="2"/>
  <!-- dims -->
  <line x1="150" y1="332" x2="150" y2="150" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="138" y="245" ${FONT} font-size="22" font-style="italic" fill="#111" text-anchor="end">ℓ</text>
  <text x="136" y="265" ${FONT} font-size="16" fill="#111" text-anchor="end">1</text>
  <line x1="265" y1="120" x2="265" y2="180" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="275" y="160" ${FONT} font-size="22" font-style="italic" fill="#111">ℓ</text>
  <text x="288" y="164" ${FONT} font-size="16" fill="#111">2</text>
</svg>`;
  await save("inverted-oil-v5", svg);
}

// ── Gate hinged at H (Q3.42 gate) ────────────────────────────────────
{
  const W = 760, Hh = 520;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
  <rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>
  <!-- water -->
  <path d="M120,150 L470,150 L470,400 L300,400 L300,190 Z" fill="#c9d6f0" stroke="none"/>
  <line x1="120" y1="150" x2="470" y2="150" stroke="#111" stroke-width="3"/>
  <path d="M170,132 l20,-14 l20,14 M190,118 l0,-10" fill="none" stroke="#111" stroke-width="2.5"/>
  <line x1="120" y1="150" x2="120" y2="400" stroke="#111" stroke-width="4"/>
  <!-- wall/floor -->
  <path d="M120,400 L300,400 Q330,400 345,372 L520,300 L560,400 L560,480 L120,480 Z" fill="#c9c9c9" stroke="#111" stroke-width="3"/>
  <path d="M300,400 Q330,400 345,372 L520,300 L600,400 L600,480 L120,480" fill="none" stroke="#111" stroke-width="3"/>
  <!-- gate: slanted down to H then horizontal to E -->
  <line x1="560" y1="180" x2="300" y2="400" stroke="#111" stroke-width="7"/>
  <line x1="300" y1="400" x2="470" y2="400" stroke="#111" stroke-width="7"/>
  <circle cx="300" cy="400" r="8" fill="#fff" stroke="#111" stroke-width="3"/>
  <text x="286" y="432" ${FONT} font-size="26" font-style="italic" fill="#111">H</text>
  <text x="482" y="425" ${FONT} font-size="26" font-style="italic" fill="#111">E</text>
  <path d="M360,400 A60,60 0 0 1 338,352" fill="none" stroke="#111" stroke-width="3"/>
  <text x="365" y="380" ${FONT} font-size="24" fill="#111">60°</text>
  <line x1="300" y1="445" x2="470" y2="445" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="385" y="472" ${FONT} font-size="24" fill="#111" text-anchor="middle">4 ft</text>
  <line x1="210" y1="150" x2="210" y2="400" stroke="#111" stroke-width="2.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
  <text x="198" y="285" ${FONT} font-size="26" font-style="italic" fill="#111" text-anchor="end">x</text>
  <text x="230" y="250" ${FONT} font-size="24" fill="#111">Water</text>
  <line x1="120" y1="480" x2="620" y2="480" stroke="#111" stroke-width="2" opacity="0"/>
</svg>`;
  await save("gate-hinge-v5", svg);
}
