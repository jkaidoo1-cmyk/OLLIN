import { save, T, L, P, C, R, arrow, dim, rh, rv, ch, cv, vs, hs, isrc, dot } from "./_figlib.mjs";

// 36. Fig 12 Thevenin circuit
await save("909b880faf76", 640, 360, (() => {
  let g = "";
  g += L(100, 80, 560, 80) + L(100, 300, 560, 300);
  // left branch: 10 ohm + 50 V
  g += L(100, 80, 100, 100) + rv(100, 100, 90, "10 Ω", "left") + L(100, 190, 100, 190);
  g += L(100, 190, 100, 196) + vs(100, 214, "50 V", "+", "left") + L(100, 232, 100, 300);
  // middle branch: 12 ohm + 30 V, current i down
  g += L(310, 80, 310, 95) + arrow(310, 95, 310, 125, 1.8, 8) + T(330, 112, "i", 17, "start");
  g += rv(310, 125, 100, "12 Ω", "left") + L(310, 225, 310, 250) + vs(310, 268, "30 V", "+", "left") + L(310, 286, 310, 300);
  // right branch 40 ohm
  g += L(520, 80, 520, 110) + rv(520, 110, 150, "40 Ω", "right") + L(520, 260, 520, 300);
  g += dot(100, 80) + dot(310, 80) + dot(520, 80);
  g += T(330, 340, "Fig. 12", 18);
  return g;
})());

// 37. Hidden line X
await save("929151dc965d", 520, 280, (() => {
  let g = "";
  g += R(90, 60, 240, 150);
  g += L(160, 60, 160, 210, 2, "9 5") + L(240, 60, 240, 210, 2, "9 5");
  g += arrow(400, 140, 244, 128, 2, 9) + T(415, 146, "X", 18);
  return g;
})());

// 38. Tank with jacket, vapor outlet, heat and N_L
await save("932f50fa365c", 520, 380, (() => {
  let g = "";
  // jacket outer
  g += P("150,130 150,310 400,310 400,130");
  g += `<rect x="150" y="130" width="250" height="180" fill="#e8eef7" stroke="none"/>`;
  // inner vessel
  g += R(190, 80, 170, 230, "#fff");
  g += `<rect x="190" y="170" width="170" height="140" fill="#c9d6f0" stroke="none"/>`;
  g += R(190, 80, 170, 230);
  g += L(190, 170, 360, 170, 2);
  // vapor outlet top
  g += L(275, 80, 275, 40) + arrow(275, 42, 275, 20, 2, 8) + T(290, 34, "vapour", 15, "start");
  // labels
  g += T(230, 240, "N_L", 17) + T(430, 110, "Q", 17, "start") + arrow(420, 150, 420, 110, 2, 8);
  return g;
})());

// 39. P-T phase diagram with critical point
await save("95e5fb776dfb", 560, 440, (() => {
  let g = "";
  g += arrow(90, 370, 90, 55, 2.2, 10) + arrow(90, 370, 510, 370, 2.2, 10);
  g += T(76, 50, "P", 18, "end") + T(515, 388, "T", 18, "start");
  // sublimation, melting, vaporization curves
  g += `<path d="M100,350 Q160,300 220,260" fill="none" stroke="#111" stroke-width="3"/>`;
  g += `<path d="M220,260 Q210,180 230,70" fill="none" stroke="#111" stroke-width="3"/>`;
  g += `<path d="M220,260 Q310,180 430,140" fill="none" stroke="#111" stroke-width="3"/>`;
  g += dot(220, 260) + T(205, 285, "T", 17, "end") + dot(430, 140) + T(444, 138, "C", 18, "start");
  g += L(430, 140, 430, 370, 1.3, "6 4") + L(430, 140, 90, 140, 1.3, "6 4");
  g += T(140, 200, "solid", 16) + T(290, 118, "liquid", 16) + T(400, 320, "vapour / gas", 16);
  g += T(300, 420, "Phase diagram (not to scale)", 15);
  return g;
})());

// 40/61. LabVIEW VI parts
for (const hash of ["9700ad66882d", "e24f5effbe44"]) {
  await save(hash, 700, 320, (() => {
    let g = "";
    const box = (x, title, body) => {
      let s = R(x, 60, 180, 150, "#f4f8ff") + L(x, 90, x + 180, 90, 1.5) + T(x + 90, 82, title, 15);
      return s + body;
    };
    // front panel: slider + numeric
    g += box(30, "Front Panel", R(60, 110, 60, 20, "#cfe0ff") + C(120, 140, 10, "#cfe0ff") + T(110, 185, "controls", 13));
    // block diagram: two blocks wired
    g += box(260, "Block Diagram", R(285, 120, 50, 34, "#ffe9b0") + R(365, 130, 50, 34, "#ffe9b0") + L(335, 137, 365, 147) + T(350, 185, "wires & nodes", 13));
    // icon and connector pane
    g += box(490, "Icon & Connector Pane", R(555, 110, 50, 46, "#e6d2ad") + R(540, 118, 10, 10, "#fff") + R(610, 118, 10, 10, "#fff") + R(540, 150, 10, 10, "#fff") + R(610, 150, 10, 10, "#fff"));
    g += T(350, 260, "A LabVIEW VI (Virtual Instrument)", 16);
    return g;
  })());
}

// 41. Supply and demand shifts graph
await save("9b47fd6cb216", 560, 440, (() => {
  let g = "";
  g += arrow(90, 390, 90, 45, 2.2, 10) + arrow(90, 390, 520, 390, 2.2, 10);
  g += T(78, 42, "Price", 17, "end") + T(500, 412, "Quantity of X", 16, "start");
  g += T(80, 408, "0", 15, "end");
  // demand curves
  g += L(180, 100, 430, 370, 3) + T(430, 362, "D1", 16, "start");
  g += L(270, 90, 520, 360, 3) + T(510, 340, "D2", 16, "start");
  // supply curves
  g += L(240, 370, 470, 160, 3) + T(470, 152, "S1", 16, "start");
  g += L(240, 350, 500, 200, 3) + T(505, 200, "S2", 16, "start");
  // equilibrium points and dashed guides
  const pts = [[300, 235, "P2", "Q1"], [430, 220, "P3", "Q2"], [340, 300, "P1", "Q3"]];
  pts.forEach(([x, y, pl, ql], i) => { g += dot(x, y); });
  // dashed guides
  g += L(90, 160, 470, 160, 1.3, "6 4") + T(78, 165, "P3", 15, "end");
  g += L(90, 250, 300, 250, 1.3, "6 4") + T(78, 255, "P2", 15, "end");
  g += L(90, 340, 380, 340, 1.3, "6 4") + T(78, 345, "P1", 15, "end");
  g += L(300, 250, 300, 390, 1.3, "6 4") + T(300, 412, "Q1", 15);
  g += L(470, 160, 470, 390, 1.3, "6 4") + T(470, 412, "Q2", 15);
  g += L(380, 340, 380, 390, 1.3, "6 4") + T(380, 412, "Q3", 15);
  return g;
})());

// 42. Superposition circuit with 20 V, 10 mA, 18∠0 V and RL = 10 kΩ
await save("9c41fe81d4cd", 660, 360, (() => {
  let g = "";
  g += L(80, 300, 600, 300);
  // left DC source + R1
  g += L(80, 300, 80, 140) + vs(80, 120, "20 V", "+", "left") + L(80, 102, 80, 100);
  g += L(80, 100, 120, 100) + rh(120, 100, 130, "R1 = 2 kΩ") + L(250, 100, 320, 100);
  // current source branch
  g += L(250, 300, 250, 210) + isrc(250, 194, "up", "") + T(274, 198, "10 mA", 15, "start") + L(250, 178, 250, 100);
  g += dot(250, 100);
  // AC source branch
  g += L(320, 100, 420, 100) + rh(420, 100, 120, "R2 = 1 kΩ") + L(540, 100, 600, 100) + L(600, 100, 600, 150);
  g += C(600, 180, 18) + T(600, 186, "~", 20) + T(600, 252, "18∠0° V", 14) + L(600, 198, 600, 300);
  // load RL
  g += L(560, 100, 560, 140) + rv(560, 140, 100, "RL = 10 kΩ", "left") + L(560, 240, 560, 300);
  g += dot(560, 100) + T(540, 270, "+ V −", 15);
  return g;
})());

// 43. Steel rod with axial load and torque
await save("9e5de2465b12", 620, 380, (() => {
  let g = "";
  // wall
  g += L(80, 90, 80, 290, 3);
  for (let y = 100; y <= 280; y += 20) g += L(60, y + 10, 80, y, 1.5);
  // rod
  g += R(80, 145, 400, 90, "#eef3fa");
  g += `<path d="M80,145 Q64,170 84,195 Q64,220 80,235" fill="none" stroke="#111" stroke-width="2.5"/>`;
  // diameter
  g += dim(250, 145, 250, 235, "60 mm", -26, 15);
  // axial load
  g += arrow(480, 190, 560, 190, 2.4, 10) + T(560, 172, "10 kN", 17, "end");
  // torque
  g += `<path d="M380,130 A60,60 0 1 1 400,255" fill="none" stroke="#111" stroke-width="2.5"/>` + arrow(398, 254, 410, 240, 2, 9);
  g += T(330, 125, "200 N·m", 16);
  g += dot(420, 145) + T(420, 128, "B", 17);
  return g;
})());

// 45. Sphere dimension "SPHERE 30"
await save("ab1f1da7df71", 460, 320, (() => {
  let g = "";
  g += C(200, 170, 100);
  g += `<ellipse cx="200" cy="170" rx="42" ry="100" fill="none" stroke="#111" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  g += L(140, 240, 260, 100, 1.2, "5 4");
  g += arrow(265, 108, 330, 60, 1.8, 8);
  g += T(340, 58, "SPHERE 30", 18, "start");
  return g;
})());

// 46. Scatter chart
await save("b33bcc86b4d5", 520, 400, (() => {
  let g = "";
  g += arrow(80, 340, 80, 45, 2.2, 10) + arrow(80, 340, 470, 340, 2.2, 10);
  g += T(68, 42, "Y", 17, "end") + T(475, 360, "X", 17, "start");
  const pins = [[120, 290], [160, 270], [180, 245], [220, 260], [250, 220], [270, 190], [310, 205], [330, 165], [360, 150], [390, 120], [410, 135], [290, 130]];
  pins.forEach(([x, y]) => g += C(x, y, 6, "#2a6fd6", 1.5));
  g += T(260, 385, "Scatter chart", 16);
  return g;
})());

// 48. AC circuit with R = 220 ohm and shunt inductor
await save("b5e9ca23d116", 600, 340, (() => {
  let g = "";
  g += L(90, 100, 90, 260) + L(90, 260, 540, 260);
  g += L(90, 100, 130, 100) + rh(130, 100, 120, "220 Ω") + L(250, 100, 340, 100);
  // inductor shunt as coil (arcs)
  g += L(340, 100, 340, 125);
  let d = "";
  for (let i = 0; i < 4; i++) d += `<path d="M340,${125 + i * 22} A11,11 0 0 1 340,${147 + i * 22}" fill="none" stroke="#111" stroke-width="2.5"/>`;
  g += d + L(340, 213, 340, 260);
  g += T(360, 170, "X_L = 46 Ω", 15, "start");
  // source left
  g += C(90, 180, 18) + T(90, 187, "~", 20) + T(64, 185, "V", 16, "end");
  // terminals a b
  g += L(340, 100, 490, 100) + C(490, 100, 5, "#111") + T(490, 84, "a", 17);
  g += L(490, 100, 490, 260);
  g += C(490, 260, 5, "#111") + T(490, 288, "b", 17);
  g += T(440, 235, "Z_N", 17);
  return g;
})());

// 50. Leading zero before a decimal dimension
await save("bd187310b69c", 440, 300, (() => {
  let g = "";
  g += R(90, 80, 240, 110);
  g += L(90, 230, 330, 230, 1.4) + L(90, 190, 90, 240, 1.2) + L(330, 190, 330, 240, 1.2);
  g += arrow(90, 230, 210, 230, 1.6, 8) + arrow(330, 230, 210, 230, 1.6, 8);
  g += T(210, 212, "0.5", 20);
  return g;
})());

// 51. P-V expansion curves A, B, C
await save("bd3d68972755", 520, 420, (() => {
  let g = "";
  g += arrow(80, 360, 80, 45, 2.2, 10) + arrow(80, 360, 470, 360, 2.2, 10);
  g += T(68, 42, "P", 17, "end") + T(475, 382, "V", 17, "start");
  // common start point (150,110)
  g += dot(150, 110);
  g += `<path d="M150,110 Q300,170 430,300" fill="none" stroke="#111" stroke-width="3"/>` + T(438, 306, "A", 17, "start");
  g += `<path d="M150,110 Q260,220 340,330" fill="none" stroke="#111" stroke-width="2.5" stroke-dasharray="8 1"/>` + T(348, 336, "B", 17, "start");
  g += `<path d="M150,110 Q350,120 440,220" fill="none" stroke="#111" stroke-width="2" stroke-dasharray="4 4"/>` + T(446, 222, "C", 17, "start");
  g += T(260, 395, "Fig. 1.1", 16);
  return g;
})());

// 52. Wrongly represented line (outline drawn with dash-dot)
await save("bde16a817434", 520, 320, (() => {
  let g = "";
  // part with "outline" wrongly drawn as centre-line
  g += P("110,90 330,90 360,230 110,230 110,90", 2.5, "none", `stroke-dasharray="14 5 3 5"`);
  g += L(220, 70, 220, 260, 1.5, "14 5 3 5");
  g += L(140, 70, 140, 80, 1.2) + L(300, 70, 300, 80, 1.2);
  g += arrow(140, 60, 300, 60, 1.6, 8) + arrow(300, 60, 140, 60, 1.6, 8) + T(220, 46, "96", 17);
  g += arrow(420, 110, 345, 110, 1.8, 8) + T(430, 116, "outline", 15, "start");
  return g;
})());

// 53. Fig 2 KVL network
await save("c36ee8be2d78", 660, 380, (() => {
  let g = "";
  // rails
  g += L(90, 70, 570, 70) + L(90, 290, 570, 290);
  // left vertical stacked sources
  g += L(90, 70, 90, 90) + vs(90, 108, "3 V", "+", "left") + L(90, 126, 90, 152);
  g += L(90, 152, 90, 190) + vs(90, 208, "4 V", "−", "left") + L(90, 226, 90, 290);
  // mid rail y=170 between x=170 and 570
  g += L(90, 170, 130, 170);
  g += rh(130, 170, 110, "V3") + L(240, 170, 290, 170);
  g += rh(300, 170, 110, "2V") + L(410, 170, 570, 170);
  // vertical V1 at x=290 top to mid
  g += L(290, 70, 290, 95) + rv(290, 95, 50, "", "left");
  // draw V1 as box for clarity
  g += L(290, 145, 290, 170);
  g += R(272, 95, 36, 50, "#fff") + T(300, 128, "", 14) + T(255, 120, "V1", 15, "end");
  // V4 vertical x=410 mid to bottom
  g += L(410, 170, 410, 190) + R(392, 190, 36, 50, "#fff") + T(375, 220, "V4", 15, "end") + L(410, 240, 410, 290);
  // right vertical V2 and 5V
  g += L(570, 70, 570, 95) + R(552, 95, 36, 50, "#fff") + T(600, 123, "V2", 15, "start") + L(570, 145, 570, 185);
  g += L(570, 185, 570, 195) + vs(570, 213, "5 V", "+", "right") + L(570, 231, 570, 290);
  // signs
  g += T(268, 100, "+", 14) + T(268, 150, "−", 14);
  g += T(388, 195, "+", 14) + T(388, 245, "−", 14);
  g += T(578, 100, "+", 14) + T(578, 150, "−", 14);
  g += dot(290, 170) + dot(410, 170);
  g += T(330, 350, "Fig. 2", 18);
  return g;
})());

// 54/57. Flow process chart symbols
for (const hash of ["caabfdaa5728", "d1dbbbda3a87"]) {
  await save(hash, 620, 360, (() => {
    let g = "";
    g += T(310, 34, "FLOW PROCESS CHART", 20);
    const rows = [["Operation", "circle"], ["Transportation", "arrow"], ["Inspection", "square"], ["Delay", "D"], ["Storage", "triangle"]];
    rows.forEach((r, i) => {
      const y = 70 + i * 48;
      g += R(80, y, 460, 44, "#fff", 1.5);
      g += T(110, y + 29, String(i + 1) + ".", 15, "start");
      g += T(240, y + 29, r[0], 16);
      const cx = 470, cy = y + 22;
      if (r[1] === "circle") g += C(cx, cy, 14);
      if (r[1] === "arrow") g += arrow(cx - 16, cy, cx + 16, cy, 2.4, 9);
      if (r[1] === "square") g += R(cx - 13, cy - 13, 26, 26);
      if (r[1] === "D") g += T(cx, cy + 7, "D", 20);
      if (r[1] === "triangle") g += `<polygon points="${cx},${cy - 14} ${cx - 15},${cy + 13} ${cx + 15},${cy + 13}" fill="none" stroke="#111" stroke-width="2.5"/>`;
    });
    g += T(310, 340, "Standard process chart symbols", 15);
    return g;
  })());
}

// 55. Two mass-spring system (Holzer method)
await save("ccba777a9514", 560, 460, (() => {
  let g = "";
  g += L(120, 40, 330, 40, 3);
  for (let x = 130; x <= 320; x += 20) g += L(x, 32, x - 8, 46, 1.4);
  // top springs (two)
  g += rv(160, 40, 80, "", "left") + rv(290, 40, 80, "", "left");
  g += T(130, 90, "k", 15, "end") + T(320, 90, "k", 15, "start");
  // mass 1
  g += R(130, 120, 200, 50, "#eef3fa") + T(230, 152, "M1 = 1 kg", 16);
  // middle springs
  g += rv(160, 170, 70, "", "left") + rv(290, 170, 70, "", "left");
  g += T(130, 215, "k", 15, "end") + T(320, 215, "k", 15, "start");
  // mass 2
  g += R(130, 240, 200, 50, "#eef3fa") + T(230, 272, "M2 = 1 kg", 16);
  // bottom springs (three)
  g += rv(150, 290, 70, "", "left") + rv(230, 290, 70, "", "left") + rv(310, 290, 70, "", "left");
  g += T(120, 335, "k", 15, "end") + T(345, 335, "k", 15, "start");
  // ground
  g += L(120, 360, 340, 360, 3);
  for (let x = 130; x <= 330; x += 20) g += L(x, 360, x + 8, 374, 1.4);
  // displacements
  g += arrow(390, 130, 390, 160, 1.8, 8) + T(405, 150, "x1", 16, "start");
  g += arrow(390, 250, 390, 280, 1.8, 8) + T(405, 270, "x2", 16, "start");
  g += T(280, 430, "Figure Q3", 16);
  return g;
})());

// 56. L-shaped machine element with two 5 kN forces
await save("cd067c0ad946", 560, 400, (() => {
  let g = "";
  // L shape (vertical leg left x=150..190 y=70..290; horizontal leg x=150..450 y=250..290)
  g += `<polygon points="150,70 190,70 190,250 450,250 450,290 150,290" fill="#eef3fa" stroke="#111" stroke-width="2.5"/>`;
  // top force 5 kN (to the left)
  g += arrow(150, 85, 60, 85, 2.4, 10) + T(115, 70, "5 kN", 16);
  // right force 5 kN down
  g += arrow(430, 250, 430, 180, 2.4, 10) + T(455, 205, "5 kN", 16, "start");
  // dimensions
  g += dim(60, 85, 60, 270, "188 mm", -20, 14);
  g += dim(190, 330, 430, 330, "125 mm", 0, 14);
  g += dim(190, 290, 190, 250, "15 mm", 0, 13);
  // cross-section inset
  g += R(450, 100, 46, 46, "#fff") + T(473, 128, "30", 13) + T(473, 160, "30", 13);
  g += dot(458, 108) + T(440, 112, "a", 14, "end") + dot(488, 108) + T(502, 112, "b", 14, "start") + dot(458, 138) + T(440, 142, "c", 14, "end");
  g += T(280, 378, "Figure Q3(b)", 16);
  return g;
})());

// 58. Chain dimensioning (arch figure, same as Q5 right)
await save("d706b78f31b9", 560, 420, (() => {
  let g = "";
  g += R(150, 60, 240, 280);
  g += L(222, 340, 222, 190) + L(342, 340, 342, 190);
  g += `<path d="M222,190 A60,60 0 0 1 342,190" fill="none" stroke="#111" stroke-width="2.5"/>`;
  g += L(190, 190, 400, 190, 1.5, "12 4 3 4") + L(282, 110, 282, 270, 1.5, "12 4 3 4");
  g += arrow(282, 190, 324, 148, 1.8, 8) + T(322, 172, "Ø40", 15, "start");
  const xs = [150, 216, 228, 342, 354, 402];
  const labels = ["20", "5", "40", "5", "15"];
  xs.forEach((x) => { g += L(x, 340, x, 388, 1.2); });
  for (let i = 0; i < 5; i++) g += dim(xs[i], 380, xs[i + 1], 380, labels[i], 0, 14);
  return g;
})());

// 60. Context menu (Windows right-click menu)
await save("e09a27abfc12", 460, 420, (() => {
  let g = "";
  g += R(90, 40, 280, 340, "#f3f3f3", 2);
  const items = ["Open", "NetWare Copy...", "Compress...", "Send To", "Cut", "Copy", "Create Shortcut", "Delete", "Rename", "Properties"];
  items.forEach((it, i) => {
    const y = 64 + i * 31;
    g += T(120, y + 6, it, 16, "start");
    if (i === 0 || i === 2) g += L(100, y + 14, 360, y + 14, 1, "#aaa");
  });
  return g;
})());

// 62. Fig 5 current division network
await save("e2a430657d48", 640, 300, (() => {
  let g = "";
  g += L(70, 90, 610, 90) + L(70, 250, 610, 250);
  g += arrow(72, 68, 100, 68, 1.8, 8) + T(60, 62, "ix", 16, "end");
  g += rh(110, 90, 110, "10 Ω");
  g += arrow(570, 68, 620, 68, 1.8, 8) + T(590, 56, "io", 16);
  [[270, "8 Ω"], [370, "4 Ω"], [470, "2 Ω"], [570, "16 Ω"]].forEach(([x, lab]) => {
    g += L(x, 90, x, 110) + rv(x, 110, 100, lab, "right") + L(x, 210, x, 250) + dot(x, 90);
  });
  g += T(320, 285, "Fig. 5", 18);
  return g;
})());

// 63. Ellipse construction figure (A, B, D, C, Q, P)
await save("e5d31cdcbe02", 560, 420, (() => {
  let g = "";
  g += L(60, 240, 500, 240, 2.5) + T(48, 248, "A", 18, "end") + T(508, 248, "B", 18, "start");
  // arc DPC (right bulge) and DQC (left bulge)
  g += `<path d="M400,120 Q520,240 400,360" fill="none" stroke="#111" stroke-width="2.5"/>`;
  g += `<path d="M400,120 Q280,240 400,360" fill="none" stroke="#111" stroke-width="2.5"/>`;
  // chord DC
  g += L(400, 120, 400, 360, 2);
  g += T(414, 124, "D", 18, "start") + T(414, 376, "C", 18, "start");
  g += dot(460, 240) + T(468, 224, "P", 18, "start");
  g += dot(320, 240) + T(310, 224, "Q", 18, "end");
  // tangent line
  g += `<path d="M440,60 Q480,240 440,410" fill="none" stroke="#111" stroke-width="1.6" stroke-dasharray="7 4"/>`;
  return g;
})());

// 64. Series circuit: 42 V, 2 ohm, 5 ohm; voltage across 5 ohm
await save("ef2bc2ef12c0", 620, 320, (() => {
  let g = "";
  g += L(90, 90, 90, 250) + L(90, 250, 530, 250);
  g += L(90, 90, 130, 90) + vs(90, 70, "", "+", "left");
  // put source on left branch instead
  g = "";
  g += L(90, 80, 90, 260);
  g += L(90, 80, 150, 80) + rh(150, 80, 110, "2 Ω") + L(260, 80, 380, 80) + rh(380, 80, 110, "5 Ω") + L(490, 80, 530, 80) + L(530, 80, 530, 260) + L(90, 260, 530, 260);
  g += L(90, 110, 90, 120) + vs(90, 140, "42 V", "+", "left") + L(90, 160, 90, 260);
  // voltage across 5 ohm
  g += dot(380, 80) + dot(490, 80) + L(380, 80, 380, 40, 1.2) + L(490, 80, 490, 40, 1.2);
  g += arrow(380, 48, 490, 48, 1.6, 8) + arrow(490, 48, 380, 48, 1.6, 8) + T(435, 36, "+ V −", 16);
  return g;
})());

// 65. S-N curves for notched and unnotched specimens (notch factor Kf)
await save("f2e72ead42be", 560, 440, (() => {
  let g = "";
  g += arrow(90, 370, 90, 55, 2.2, 10) + arrow(90, 370, 500, 370, 2.2, 10);
  g += T(74, 48, "σa", 17, "end") + T(505, 388, "N (cycles)", 16, "start");
  // unnotched curve
  g += `<path d="M120,110 Q200,140 260,200 Q320,260 460,290" fill="none" stroke="#111" stroke-width="3"/>`;
  g += T(430, 270, "unnotched", 15, "start");
  // notched curve
  g += `<path d="M120,180 Q200,210 260,260 Q320,300 460,330" fill="none" stroke="#111" stroke-width="2.5" stroke-dasharray="8 5"/>`;
  g += T(430, 315, "notched", 15, "start");
  // same N line
  g += L(280, 70, 280, 370, 1.3, "6 4");
  g += dot(280, 208) + dot(280, 262);
  g += T(292, 200, "σ1", 15, "start") + T(292, 272, "σ2", 15, "start");
  g += T(300, 415, "Kf = σ1 / σ2 at the same N", 16);
  return g;
})());

// 66. Fig 1 resistor network
await save("f827ddfb6b19", 640, 400, (() => {
  let g = "";
  g += C(60, 130, 5, "#111") + T(46, 136, "a", 17, "end");
  g += rh(60, 130, 140, "20 Ω");
  // left vertical of bridge
  g += L(200, 130, 200, 70) + L(200, 130, 200, 250);
  g += dot(200, 130);
  // top branch
  g += L(200, 70, 230, 70) + rh(230, 70, 100, "30 Ω") + L(330, 70, 360, 70) + rh(360, 70, 100, "40 Ω") + L(460, 70, 490, 70);
  // bottom branch
  g += L(200, 250, 230, 250) + rh(230, 250, 100, "60 Ω") + L(330, 250, 360, 250) + rh(360, 250, 100, "50 Ω") + L(460, 250, 490, 250);
  g += L(490, 70, 490, 250);
  // middle vertical 10 ohm
  g += L(330, 70, 330, 100) + rv(330, 100, 120, "10 Ω", "left") + L(330, 220, 330, 250);
  g += dot(330, 70) + dot(330, 250);
  // 80 ohm down to b
  g += L(490, 250, 490, 260) + rv(490, 260, 100, "80 Ω", "right") + L(490, 360, 490, 370) + L(60, 370, 490, 370);
  g += C(60, 370, 5, "#111") + T(46, 376, "b", 17, "end");
  g += T(320, 394, "", 16);
  return g;
})());

// 67. Fig 1 circuit for V1 and V2
await save("f8e2d4af0b7a", 600, 320, (() => {
  let g = "";
  // left and right vertical branches with V1, V2 boxes
  g += L(100, 80, 100, 110) + R(82, 110, 36, 80, "#fff") + T(70, 154, "V1", 16, "end") + L(100, 190, 100, 250);
  g += L(460, 80, 460, 110) + R(442, 110, 36, 80, "#fff") + T(490, 154, "V2", 16, "start") + L(460, 190, 460, 250);
  g += T(94, 120, "+", 15) + T(94, 185, "−", 15) + T(466, 120, "+", 15) + T(466, 185, "−", 15);
  // top elements 1V and 2V
  g += L(100, 80, 130, 80) + R(130, 64, 100, 32, "#fff") + T(180, 54, "1 V", 15) + T(138, 86, "+", 13) + T(222, 86, "−", 13);
  g += L(230, 80, 280, 80) + R(280, 64, 100, 32, "#fff") + T(330, 54, "2 V", 15) + T(288, 86, "+", 13) + T(372, 86, "−", 13);
  g += L(380, 80, 460, 80);
  // middle shunt 5V at x=280
  g += L(280, 96, 280, 120) + R(262, 120, 36, 80, "#fff") + T(252, 164, "5 V", 15, "end") + L(280, 200, 280, 250);
  g += T(274, 130, "+", 15) + T(274, 195, "−", 15);
  g += dot(280, 80);
  g += L(100, 250, 460, 250);
  g += T(280, 292, "Fig. 1", 18);
  return g;
})());

// 68. Fig 6 circuit for vo
await save("f97eac664649", 680, 360, (() => {
  let g = "";
  // bottom rail
  g += L(90, 290, 560, 290);
  // left 2A source branch
  g += L(90, 290, 90, 190) + isrc(90, 172, "up", "") + T(114, 178, "2 A", 15, "start") + L(90, 154, 90, 150) + L(90, 150, 200, 150);
  // 10 ohm shunt
  g += L(200, 150, 200, 160) + rv(200, 160, 90, "10 Ω", "left") + L(200, 250, 200, 290);
  g += dot(200, 150);
  // top branch with 4A source
  g += L(200, 150, 200, 70) + L(200, 70, 280, 70) + isrc(310, 70, "right", "") + L(340, 70, 560, 70) + T(310, 44, "4 A", 16);
  g += L(560, 70, 560, 150);
  // middle branch 8 ohm + 12V
  g += L(200, 150, 230, 150) + rh(230, 150, 100, "8 Ω") + L(330, 150, 390, 150);
  g += L(390, 150, 415, 150) + hs(433, 150, "", true) + T(433, 194, "12 V", 15) + L(451, 150, 560, 150);
  g += dot(560, 150);
  // 5 ohm load with vo
  g += L(560, 150, 560, 170) + rv(560, 170, 90, "5 Ω", "right") + L(560, 260, 560, 290);
  g += T(615, 200, "+", 15) + T(615, 220, "vo", 15) + T(615, 242, "−", 15);
  g += T(330, 330, "Fig. 6", 18);
  return g;
})());

// 69. Square cross-section dimension "SQ 25"
await save("fcc339602506", 480, 320, (() => {
  let g = "";
  g += R(140, 70, 160, 160);
  g += L(140, 260, 140, 290, 1.2) + L(300, 260, 300, 290, 1.2);
  g += arrow(140, 280, 300, 280, 1.8, 8) + arrow(300, 280, 140, 280, 1.8, 8);
  g += T(220, 272, "SQ 25", 18, "middle", `paint-order="stroke" stroke="#fff" stroke-width="5"`);
  return g;
})());
