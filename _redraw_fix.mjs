import sharp from "sharp";
import { writeFileSync } from "node:fs";
import { T, L, P, C, R, arrow, rh, rv, dot, svg } from "./_figlib.mjs";

async function saveV6(hash, w, h, body) {
  const s = svg(w, h, body);
  writeFileSync(`.cache/preview/${hash}-v6.svg`, s);
  await sharp(Buffer.from(s)).jpeg({ quality: 92 }).toFile(`public/papers/${hash}-v6.jpg`);
  console.log(`${hash}-v6.jpg`);
}

// 1. PSPICE dependent source symbols I-IV (Circuit Theory 2013, Fig. 5)
await saveV6("05f288c751d2", 760, 500, (() => {
  let g = "";
  const defs = [
    { cx: 200, cy: 120, roman: "I.", name: "E1", letter: "E", kind: "vcvs" },
    { cx: 560, cy: 120, roman: "II.", name: "F1", letter: "F", kind: "cccs" },
    { cx: 200, cy: 350, roman: "III.", name: "G1", letter: "G", kind: "vccs" },
    { cx: 560, cy: 350, roman: "IV.", name: "H1", letter: "H", kind: "ccvs" },
  ];
  for (const d of defs) {
    const { cx, cy } = d;
    g += T(cx - 150, cy - 40, d.roman, 20, "start");
    g += T(cx, cy - 70, d.name, 22);
    g += T(cx, cy + 88, d.letter, 22);
    g += R(cx - 75, cy - 55, 150, 110, "#fff");
    // terminal pads
    for (const dy of [-25, 25]) {
      g += R(cx - 155, cy + dy - 10, 20, 20, "#fff", 1.8) + L(cx - 135, cy + dy, cx - 75, cy + dy);
      g += R(cx + 135, cy + dy - 10, 20, 20, "#fff", 1.8) + L(cx + 75, cy + dy, cx + 135, cy + dy);
    }
    const diamond = (x, y) => `<polygon points="${x},${y - 30} ${x + 30},${y} ${x},${y + 30} ${x - 30},${y}" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
    if (d.kind === "vcvs" || d.kind === "vccs") {
      g += T(cx - 58, cy - 18, "+", 20) + T(cx - 58, cy + 32, "−", 20);
    } else {
      g += arrow(cx - 48, cy - 32, cx - 48, cy + 32, 2.2, 9);
    }
    g += diamond(cx + 28, cy);
    if (d.kind === "vcvs" || d.kind === "ccvs") {
      g += T(cx + 28, cy - 4, "+", 18) + T(cx + 28, cy + 20, "−", 18);
    } else {
      g += arrow(cx + 28, cy - 16, cx + 28, cy + 16, 2.2, 8);
    }
  }
  g += T(380, 480, "Fig. 5 Circuit Diagram for Question 15", 18);
  return g;
})());

// 11. Fig. 3 (CE_EL_151_Assignment1n2, Practice Assignment 2 Q3)
await saveV6("22c60319e1a2", 640, 380, (() => {
  let g = "";
  // source
  g += L(80, 80, 80, 162) + C(80, 180, 18) + T(80, 177, "+", 15) + T(80, 193, "−", 15) + L(80, 198, 80, 290);
  g += T(52, 185, "100 V", 16, "end");
  // top path
  g += L(80, 80, 140, 80) + rh(140, 80, 80, "16 Ω") + L(220, 80, 220, 80);
  const A = 220, B = 340, Cc = 480;
  g += dot(A, 80) + dot(B, 80) + dot(Cc, 80);
  // 35 ohm with V
  g += L(A, 80, A, 110) + rv(A, 110, 140, "35 Ω", "right") + L(A, 250, A, 290);
  g += T(A - 26, 150, "+", 16) + T(A - 26, 190, "V", 17) + T(A - 26, 225, "−", 16);
  // 15 and 10 ohm
  g += L(A, 80, B - 50, 80) + rh(B - 50, 80, 100, "15 Ω") + L(B + 50, 80, Cc - 50, 80) + rh(Cc - 50, 80, 100, "10 Ω");
  // 12 and 20 ohm
  g += L(B, 80, B, 110) + rv(B, 110, 140, "12 Ω", "right") + L(B, 250, B, 290);
  g += L(Cc, 80, Cc, 110) + rv(Cc, 110, 140, "20 Ω", "right") + L(Cc, 250, Cc, 290);
  // 30 ohm top bypass
  g += L(A, 80, A, 30) + L(A, 30, 300, 30) + rh(300, 30, 100, "30 Ω") + L(400, 30, Cc, 30) + L(Cc, 30, Cc, 80);
  // bottom rail
  g += L(80, 290, Cc, 290);
  g += T(320, 350, "Fig. 3", 18);
  return g;
})());

// 42. Fig. Q1 superposition (Circuit Theory 2013, page 7)
await saveV6("9c41fe81d4cd", 780, 380, (() => {
  let g = "";
  // bottom rail
  g += L(70, 300, 610, 300);
  // left AC source 20 V
  g += L(70, 80, 70, 160) + C(70, 180, 18) + T(70, 177, "+", 15) + T(70, 193, "−", 15) + T(70, 185, "~", 16) + L(70, 200, 70, 300);
  g += T(44, 186, "20 V", 16, "end");
  // XL 4 kΩ coil
  g += L(70, 80, 110, 80);
  let coil = "";
  for (let i = 0; i < 4; i++) coil += `<path d="M${110 + i * 20},80 A10,10 0 0 1 ${130 + i * 20},80" fill="none" stroke="#111" stroke-width="2.5"/>`;
  g += coil + L(190, 80, 230, 80);
  g += T(150, 58, "X_L = 4 kΩ", 15);
  // 10 mA source up
  g += L(230, 80, 230, 160) + C(230, 180, 18) + arrow(230, 190, 230, 170, 2, 7) + L(230, 200, 230, 300);
  g += T(200, 186, "10 mA", 15, "end");
  // R2 1 kΩ
  g += L(230, 80, 330, 80) + L(330, 80, 330, 110) + rv(330, 110, 140, "R_2 = 1 kΩ", "right") + L(330, 250, 330, 300);
  // R3 0.8 kΩ
  g += L(330, 80, 380, 80) + rh(380, 80, 100, "R_3 = 0.8 kΩ") + L(480, 80, 500, 80);
  // 18 V∠0° source horizontal
  g += C(518, 80, 18) + T(518, 86, "~", 16) + T(500, 62, "+", 15) + T(536, 62, "−", 15) + L(536, 80, 610, 80);
  g += T(518, 40, "18 V∠0°", 15);
  // RL and terminals
  g += L(610, 80, 610, 110) + rv(610, 110, 140, "R_L = 10 kΩ", "right") + L(610, 250, 610, 300);
  g += dot(610, 80) + T(620, 74, "a", 16, "start") + dot(610, 300) + T(620, 316, "b", 16, "start");
  g += T(340, 360, "Fig. Q1", 18);
  return g;
})());

// 48. Fig. 4 Norton impedance (Circuit Theory 2013, page 3)
await saveV6("b5e9ca23d116", 700, 360, (() => {
  let g = "<g transform=\"translate(70,0)\">";
  g += L(80, 280, 540, 280);
  // AC source E = 30∠0° V
  g += L(80, 80, 80, 160) + C(80, 180, 18) + T(80, 177, "+", 15) + T(80, 193, "−", 15) + T(80, 185, "~", 16) + L(80, 200, 80, 280);
  g += T(52, 186, "E = 30∠0° V", 15, "end");
  // R1 220 Ω
  g += L(80, 80, 130, 80) + rh(130, 80, 120, "R_1 = 220 Ω") + L(250, 80, 300, 80);
  // XL 47 Ω vertical coil
  g += L(300, 80, 300, 110);
  let coil = "";
  for (let i = 0; i < 4; i++) coil += `<path d="M300,${110 + i * 22} A11,11 0 0 1 300,${132 + i * 22}" fill="none" stroke="#111" stroke-width="2.5"/>`;
  g += coil + L(300, 198, 300, 280);
  g += T(320, 160, "X_L = 47 Ω", 15, "start");
  // RL and terminals A B
  g += L(300, 80, 540, 80);
  g += L(540, 80, 540, 110) + rv(540, 110, 140, "R_L", "right") + L(540, 250, 540, 280);
  g += dot(540, 80) + T(552, 74, "A", 16, "start") + dot(540, 280) + T(552, 296, "B", 16, "start");
  g += T(310, 340, "Fig. 4", 18);
  return g + "</g>";
})());

// 64. Fig. 2 voltage across 5 Ω (Circuit Theory 2013, page 2)
await saveV6("ef2bc2ef12c0", 720, 360, (() => {
  let g = "";
  // left circuit
  g += L(70, 100, 70, 172) + C(70, 190, 18) + T(70, 187, "+", 15) + T(70, 203, "−", 15) + L(70, 208, 70, 290);
  g += T(44, 196, "24 V", 16, "end");
  g += L(70, 100, 110, 100) + rh(110, 100, 80, "2 Ω") + L(190, 100, 310, 100);
  g += L(230, 100, 230, 130) + rv(230, 130, 130, "3 Ω", "left") + L(230, 260, 230, 290);
  g += L(310, 100, 310, 130) + rv(310, 130, 130, "6 Ω", "right") + L(310, 260, 310, 290);
  g += L(70, 290, 310, 290);
  g += arrow(250, 100, 292, 100, 2, 8) + T(270, 86, "i", 16);
  // right circuit
  g += L(440, 100, 440, 160) + `<polygon points="440,160 470,190 440,220 410,190" fill="#fff" stroke="#111" stroke-width="2.5"/>` + arrow(440, 205, 440, 175, 2, 7) + L(440, 220, 440, 290);
  g += T(480, 196, "3i", 17, "start");
  g += L(440, 100, 560, 100) + L(560, 100, 560, 130) + rv(560, 130, 130, "5 Ω", "right") + L(560, 260, 560, 290) + L(440, 290, 560, 290);
  g += T(600, 150, "+", 16) + T(600, 190, "v", 17) + T(600, 230, "−", 16);
  g += T(340, 340, "Fig. 2", 18);
  return g;
})());

// 25. Wire in a magnetic field (Applied Electricity, Q55, Figure 7)
await saveV6("5ed469d3c777", 520, 400, (() => {
  let g = "";
  const xs = [130, 200, 270, 340];
  const ys = [100, 170, 240, 310];
  for (const x of xs) for (const y of ys) g += dot(x, y);
  g += T(365, 95, "B", 20, "start");
  g += L(235, 60, 235, 350, 2.5) + arrow(235, 215, 235, 175, 2.5, 10);
  g += T(250, 195, "I", 18, "start");
  g += T(260, 380, "Figure 7", 17);
  return g;
})());
