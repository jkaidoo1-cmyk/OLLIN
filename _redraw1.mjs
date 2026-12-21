import { save, T, L, P, C, R, arrow, dim, rh, rv, ch, cv, vs, hs, isrc, dot } from "./_figlib.mjs";

// 1. PSPICE dependent source symbols I-IV
await save("05f288c751d2", 760, 300, (() => {
  const boxes = [];
  const xs = [60, 230, 400, 570];
  const labels = ["I", "II", "III", "IV"];
  xs.forEach((cx, i) => {
    const cy = 150;
    let g = `<polygon points="${cx},${cy - 46} ${cx + 50},${cy} ${cx},${cy + 46} ${cx - 50},${cy}" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
    g += L(cx - 80, cy - 16, cx - 50, cy - 16) + L(cx - 80, cy + 16, cx - 50, cy + 16);
    g += L(cx + 50, cy - 16, cx + 80, cy - 16) + L(cx + 50, cy + 16, cx + 80, cy + 16);
    g += T(cx - 62, cy - 15, "+", 15) + T(cx - 62, cy + 30, "−", 15);
    if (i === 0) { g += T(cx + 64, cy - 15, "+", 15) + T(cx + 64, cy + 30, "−", 15); } // VCVS
    if (i === 1) { g += arrow(cx - 22, cy, cx + 24, cy, 2.2, 9); } // VCCS
    if (i === 2) { g += arrow(cx - 70, cy - 16, cx - 54, cy - 16, 1.6, 7) + T(cx + 64, cy - 15, "+", 15) + T(cx + 64, cy + 30, "−", 15); } // CCVS
    if (i === 3) { g += arrow(cx - 70, cy - 16, cx - 54, cy - 16, 1.6, 7) + arrow(cx - 22, cy, cx + 24, cy, 2.2, 9); } // CCCS
    g += T(cx, 250, labels[i], 22);
    boxes.push(g);
  });
  return boxes.join("") + T(380, 286, "Fig. 5", 18);
})());

// 2/10/47. Light ends distillation train
for (const hash of ["077c1c166500", "21298a8bec13", "b489444e86b1"]) {
  await save(hash, 760, 450, (() => {
    let g = T(380, 32, "Light ends distillation train", 20);
    const cols = [140, 300, 460, 620];
    const names = ["Unit I", "Unit II", "Unit III", "Unit IV"];
    const tops = ["C1", "C2", "C3", "C4"];
    cols.forEach((x, i) => {
      g += R(x - 34, 130, 68, 190, "#eef3fa");
      g += L(x - 34, 170, x + 34, 170, 1.2) + L(x - 34, 280, x + 34, 280, 1.2);
      g += T(x, 112, names[i], 18);
      g += L(x, 130, x, 90) + arrow(x, 90, x, 62, 2, 8) + T(x + 34, 70, tops[i], 15);
      if (i < 3) {
        g += L(x, 320, x, 372) + L(x, 372, cols[i + 1], 372) + L(cols[i + 1], 372, cols[i + 1], 320);
        g += T((x + cols[i + 1]) / 2, 362, "bottoms", 14);
      }
    });
    g += arrow(50, 220, 100, 220, 2, 8) + T(48, 205, "Feed", 16, "start");
    g += L(620, 320, 620, 390) + arrow(620, 360, 620, 405, 2, 8) + T(650, 400, "C5+", 15, "start");
    g += T(380, 436, "Figure 1", 18);
    return g;
  })());
}

// 3. Fig 7 superposition circuit
await save("0984c8a9b6ae", 560, 400, (() => {
  let g = "";
  // rails
  g += L(70, 70, 70, 330) + L(490, 70, 490, 330) + L(70, 330, 490, 330);
  g += rh(70, 70, 420, "", "top");
  // 6 ohm on top branch: rebuild top rail with resistor
  g = L(70, 70, 170, 70) + rh(170, 70, 150, "6 Ω") + L(320, 70, 490, 70);
  g += L(70, 70, 70, 330) + L(490, 70, 490, 330) + L(70, 330, 490, 330);
  // 20 V source on left
  g += L(70, 110, 70, 172) + vs(70, 190, "20 V", "+", "left") + L(70, 208, 70, 330);
  // 3 ohm + vo right
  g += L(490, 70, 490, 100) + rv(490, 100, 120, "3 Ω", "right") + L(490, 220, 490, 330);
  g += T(545, 150, "+", 16) + T(545, 172, "vo", 16) + T(545, 196, "−", 16);
  // 2 A branch arrow left
  g += L(70, 150, 250, 150) + isrc(280, 150, "left", "2 A") + L(310, 150, 490, 150);
  // 4 ohm + 2 ohm branch
  g += L(70, 240, 130, 240) + rh(130, 240, 110, "4 Ω") + L(240, 240, 300, 240) + rh(300, 240, 110, "2 Ω") + L(410, 240, 490, 240);
  g += dot(270, 240);
  // 1 A branch upward
  g += L(270, 330, 270, 290) + isrc(270, 272, "up", "1 A");
  g += T(280, 385, "Fig. 7", 18);
  return g;
})());

// 4. Q4 parallel dimensioning (two figures)
await save("09a0f1b6427a", 680, 400, (() => {
  let g = "";
  // left rectangle 35 x 50
  g += R(90, 60, 140, 200);
  g += L(90, 140, 230, 60);
  g += dim(60, 60, 60, 260, "50", -16) + L(60, 60, 90, 60, 1.2) + L(60, 260, 90, 260, 1.2);
  g += dim(90, 290, 230, 290, "35", 0) + L(90, 260, 90, 300, 1.2) + L(230, 260, 230, 300, 1.2);
  // right figure 50 square with inner panel
  g += R(370, 60, 200, 200);
  g += L(470, 60, 470, 260) + L(470, 160, 570, 160);
  g += dim(470, 290, 570, 290, "25", 0) + L(470, 260, 470, 300, 1.2) + L(570, 260, 570, 300, 1.2);
  g += dim(370, 320, 570, 320, "50", 0) + L(370, 260, 370, 330, 1.2) + L(570, 260, 570, 330, 1.2);
  return g;
})());

// 5. Tangent from a point outside a circle
await save("0a1d062feb7b", 480, 400, (() => {
  let g = "";
  g += C(170, 270, 105);
  g += dot(170, 270) + T(150, 265, "O", 18, "end");
  g += C(390, 110, 5, "#111") + T(400, 106, "A", 18, "start");
  g += L(170, 270, 390, 110, 2.2, "8 5");
  g += T(270, 180, "OA", 16);
  return g;
})());

// 6/44. Four battery/solar panels in series
for (const [hash, cap] of [["0caa1b08343d", "Figure 4"], ["a733d4b78671", "Figure 1"]]) {
  await save(hash, 660, 280, (() => {
    let g = "";
    const xs = [50, 200, 350, 500];
    xs.forEach((x, i) => {
      g += R(x, 90, 105, 75, "#eef3fa");
      g += L(x + 30, 90, x + 30, 165, 1) + L(x + 52, 90, x + 52, 165, 1) + L(x + 75, 90, x + 75, 165, 1);
      g += T(x - 8, 135, "−", 18) + T(x + 113, 135, "+", 18);
      if (i < 3) g += L(x + 115, 128, xs[i + 1] - 4, 128);
    });
    g += L(xs[0] - 8, 128, 20, 128) + L(xs[3] + 113, 128, 630, 128);
    g += C(20, 128, 4, "#111") + C(630, 128, 4, "#111");
    g += T(330, 230, cap, 18);
    return g;
  })());
}

// 7/28. Simply supported beam with UDL on right half
for (const [hash, cap] of [["1058cdcc0842", "Figure Q3(b)"], ["69e83578195e", "Figure Q3(a)"]]) {
  await save(hash, 640, 300, (() => {
    let g = "";
    g += L(80, 120, 540, 120, 3);
    // supports
    g += `<polygon points="80,122 65,150 95,150" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
    g += `<polygon points="540,122 525,150 555,150" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
    g += C(530, 156, 5) + C(550, 156, 5);
    g += L(65, 150, 95, 150) + L(525, 150, 555, 150);
    g += T(70, 172, "A", 18) + T(550, 172, "B", 18);
    // UDL from C (310) to B (540)
    g += L(310, 70, 540, 70, 2);
    for (let x = 320; x <= 540; x += 36) g += arrow(x, 72, x, 112, 1.8, 8);
    g += arrow(310, 50, 310, 66, 1.8, 8) ;
    g += L(310, 70, 310, 70, 2);
    g += arrow(310, 50, 310, 66, 1.8, 8);
    g += T(400, 48, "q = 5 kN/m", 17);
    g += dot(310, 120) + T(310, 150, "C", 18);
    g += dim(80, 240, 540, 240, "200 cm", 0);
    g += L(80, 130, 80, 250, 1.2) + L(540, 160, 540, 250, 1.2);
    g += T(320, 285, cap, 17);
    return g;
  })());
}

// 8. Steel rod AB with eccentric axial load
await save("165fb113a661", 520, 380, (() => {
  let g = "";
  // fixed top support
  g += L(170, 40, 330, 40, 3);
  for (let x = 180; x <= 320; x += 20) g += L(x, 28, x - 10, 44, 1.5);
  g += R(225, 40, 34, 250, "#eef3fa");
  g += T(205, 62, "A", 18, "end") + T(275, 305, "B", 18, "start");
  g += dot(242, 165) + T(265, 170, "C", 18, "start");
  // eccentricity e line and load P
  g += L(259, 290, 310, 290, 1.2, "6 4");
  g += arrow(310, 290, 310, 345, 2.2, 9);
  g += T(325, 330, "P", 17, "start");
  g += L(242, 300, 310, 300, 1.2, "4 4");
  g += dim(242, 322, 310, 322, "e", 0);
  g += T(360, 120, "30 mm", 16, "start") + L(259, 130, 355, 120, 1.5) + L(259, 130, 330, 112, 1.5);
  return g;
})());

// 9. Fig 6 circuit for R
await save("1ad97188575c", 540, 320, (() => {
  let g = "";
  g += L(90, 80, 90, 240) + L(450, 80, 450, 240);
  g += L(90, 80, 150, 80) + rh(150, 80, 110, "R") + L(260, 80, 290, 80) + rh(290, 80, 110, "10 Ω") + L(400, 80, 450, 80);
  g += T(205, 112, "+ 10 V −", 15);
  g += L(90, 240, 450, 240);
  g += L(90, 120, 90, 140) + vs(90, 160, "20 V", "+", "left") + L(90, 180, 90, 240);
  g += L(450, 120, 450, 140) + vs(450, 160, "30 V", "−", "right") + L(450, 180, 450, 240);
  g += T(270, 290, "Fig. 6", 18);
  return g;
})());

// 11. Fig 7 ladder network
await save("22c60319e1a2", 700, 380, (() => {
  let g = "";
  // top rail with 3 resistors
  g += L(90, 70, 130, 70) + rh(130, 70, 110, "20 Ω") + L(240, 70, 300, 70) + rh(300, 70, 110, "28 Ω") + L(410, 70, 470, 70) + rh(470, 70, 110, "60 Ω") + L(580, 70, 620, 70);
  // bottom rail
  g += L(90, 310, 240, 310) + rh(240, 310, 150, "52 Ω") + L(390, 310, 430, 310) + rh(430, 310, 150, "20 Ω") + L(580, 310, 620, 310);
  // vertical shunts
  g += L(240, 70, 240, 110) + rv(240, 110, 160, "160 Ω") + L(240, 270, 240, 310);
  g += L(390, 70, 390, 110) + rv(390, 110, 160, "160 Ω") + L(390, 270, 390, 310);
  g += L(620, 70, 620, 110) + rv(620, 110, 160, "80 Ω") + L(620, 270, 620, 310);
  // source left
  g += L(90, 70, 90, 130) + vs(90, 150, "200 V", "+", "left") + L(90, 170, 90, 310);
  g += dot(240, 70) + dot(390, 70) + dot(620, 70) + dot(240, 310) + dot(390, 310) + dot(620, 310);
  g += T(350, 365, "Fig. 7", 18);
  return g;
})());

// 12. Gray code logic circuit
await save("251275c11452", 600, 360, (() => {
  let g = "";
  const xor = (cx, cy) => {
    const w = 74, h = 46, x = cx - w / 2, x2 = cx + w / 2;
    return `<path d="M${x},${cy - h / 2} Q${x + 14},${cy} ${x},${cy + h / 2}" fill="none" stroke="#111" stroke-width="2.5"/>` +
      `<path d="M${x},${cy - h / 2} Q${x + w * 0.65},${cy - h / 2} ${x2},${cy} Q${x + w * 0.65},${cy + h / 2} ${x},${cy + h / 2}" fill="none" stroke="#111" stroke-width="2.5"/>` +
      `<path d="M${x - 9},${cy - h / 2} Q${x + 5},${cy} ${x - 9},${cy + h / 2}" fill="none" stroke="#111" stroke-width="2.5"/>`;
  };
  g += T(50, 62, "y1", 18, "end") + T(50, 162, "y2", 18, "end") + T(50, 262, "y3", 18, "end");
  g += dot(140, 56);
  g += L(60, 56, 140, 56) + L(140, 56, 540, 56) + T(555, 62, "x1", 18, "start");
  g += L(140, 56, 140, 105) + L(140, 105, 230, 105);
  g += L(60, 156, 230, 156);
  g += xor(270, 130);
  g += L(307, 130, 380, 130) + dot(380, 130);
  g += L(380, 130, 380, 215) + L(380, 215, 353, 215);
  g += L(380, 130, 380, 180) + L(380, 180, 540, 180) + T(555, 186, "x2", 18, "start");
  g += L(60, 245, 353, 245);
  g += xor(390, 230);
  g += L(427, 230, 540, 230) + T(555, 236, "x3", 18, "start");
  // fix XOR2 inputs: top from node (380,190) enters at x=353 y=195; y3 enters y=225
  g += T(300, 330, "Fig. 1", 18);
  return g;
})());

// 13. Fig 4 KCL network
await save("25bd0719a739", 700, 380, (() => {
  let g = "";
  g += L(90, 70, 610, 70) + L(90, 70, 90, 330) + L(610, 70, 610, 330) + L(90, 330, 610, 330);
  g += arrow(300, 48, 370, 48, 2.2, 9) + T(335, 38, "2 A", 16);
  // horizontal middle row y=150
  g += L(90, 150, 150, 150) + rh(150, 150, 120, "") + L(270, 150, 310, 150) + rh(310, 150, 120, "") + L(430, 150, 470, 150) + rh(470, 150, 110, "") + L(580, 150, 610, 150);
  g += arrow(210, 124, 150, 124, 1.8, 7) + T(180, 114, "I2", 16);
  g += arrow(340, 124, 400, 124, 1.8, 7) + T(370, 114, "7 A", 16);
  g += arrow(540, 124, 480, 124, 1.8, 7) + T(510, 114, "I4", 16);
  // vertical branches middle to bottom
  g += arrow(90, 250, 90, 190, 1.8, 8) + T(112, 220, "I1", 16);
  g += arrow(290, 190, 290, 250, 1.8, 8) + T(312, 220, "3 A", 15);
  g += L(290, 150, 290, 330);
  g += arrow(450, 190, 450, 250, 1.8, 8) + T(472, 220, "I3", 16);
  g += L(450, 150, 450, 330);
  g += arrow(610, 190, 610, 250, 1.8, 8) + T(588, 220, "4 A", 15, "end");
  g += dot(290, 150) + dot(450, 150);
  g += T(350, 366, "Fig. 4", 18);
  return g;
})());

// 14. LabVIEW numeric constant 10.0
await save("2663ca96d9e4", 520, 280, (() => {
  let g = "";
  g += R(110, 90, 180, 70, "#f4a63a");
  g += T(200, 135, "10.0", 30);
  g += L(290, 125, 380, 125) + R(380, 105, 40, 40, "#fff");
  g += T(260, 230, "Figure 1: Block diagram numeric constant", 16);
  return g;
})());

// 15. Q5 chain dimensioning figures
await save("267a8c1e12f2", 700, 440, (() => {
  let g = "";
  // left: 40 x 75 with two dashed horizontal lines
  g += R(90, 60, 150, 270);
  g += L(90, 140, 240, 140, 2, "10 6") + L(90, 215, 240, 215, 2, "10 6");
  g += dim(58, 60, 58, 330, "75", -20) + L(58, 60, 90, 60, 1.2) + L(58, 330, 90, 330, 1.2);
  g += dim(90, 360, 240, 360, "40", 0) + L(90, 330, 90, 370, 1.2) + L(240, 330, 240, 370, 1.2);
  // right arch figure
  g += R(360, 70, 210, 260);
  // arch cut-out legs and semicircle
  g += L(414, 330, 414, 180) + L(516, 330, 516, 180);
  g += `<path d="M414,180 A51,51 0 0 1 516,180" fill="none" stroke="#111" stroke-width="2.5"/>`;
  g += L(380, 180, 550, 180, 1.5, "12 4 3 4") + L(465, 110, 465, 250, 1.5, "12 4 3 4");
  // diameter leader
  g += arrow(465, 180, 501, 144, 1.8, 8) + T(500, 168, "Ø40", 15, "start");
  // chain dims
  const xs = [360, 408, 420, 516, 528, 570];
  const labels = ["20", "5", "40", "5", "15"];
  xs.forEach((x, i) => { g += L(x, 330, x, 380, 1.2); });
  for (let i = 0; i < 5; i++) g += dim(xs[i], 372, xs[i + 1], 372, labels[i], 0, 14);
  return g;
})());

// 16. Wooden cylinder in a fluid bath
await save("2c708c2208da", 560, 400, (() => {
  let g = "";
  // tank
  g += P("80,140 80,350 440,350 440,140");
  g += `<rect x="80" y="190" width="360" height="160" fill="#dbe7f5" stroke="none"/>`;
  g += P("80,140 80,350 440,350 440,140");
  g += L(80, 190, 440, 190, 2);
  g += T(120, 178, "fluid", 16, "start");
  // cylinder
  g += R(230, 70, 80, 190, "#e6d2ad");
  g += T(270, 58, "wooden cylinder", 15);
  g += arrow(350, 110, 350, 160, 2, 8) + arrow(350, 180, 350, 130, 2, 8);
  g += T(395, 150, "vertical", 15, "start") + T(395, 168, "oscillation", 15, "start");
  g += T(210, 300, "Figure Q3(b)", 16, "start");
  return g;
})());

// 17/23. Goodman diagram
for (const hash of ["31d94c0bfe7e", "566363a573a8"]) {
  await save(hash, 540, 430, (() => {
    let g = "";
    g += arrow(90, 350, 90, 60, 2.2, 10) + arrow(90, 350, 490, 350, 2.2, 10);
    g += T(70, 52, "σa", 18, "end") + T(500, 368, "σm", 18, "start");
    // Goodman line from (90,120) to (410,350)
    g += L(90, 120, 410, 350, 3);
    g += T(260, 200, "Goodman line", 16, "start", `transform="rotate(37 260 200)"`);
    // axes labels
    g += T(76, 126, "σe", 16, "end") + T(410, 372, "σu", 16);
    // operating point
    g += dot(240, 260) + T(250, 252, "P", 16, "start");
    g += L(240, 260, 240, 350, 1.5, "6 4") + L(240, 260, 90, 260, 1.5, "6 4");
    g += T(240, 366, "σm", 15) + T(74, 265, "σa", 15, "end");
    // safe region label
    g += T(150, 300, "safe region", 15, "start");
    g += T(290, 410, "Figure: Goodman diagram", 16);
    return g;
  })());
}

// 18. Fig 13 Thevenin/Norton circuit
await save("38abd1e9a6e6", 660, 360, (() => {
  let g = "";
  // left source branch
  g += L(90, 90, 90, 130) + vs(90, 150, "20 V", "+", "left") + L(90, 170, 90, 280);
  // top
  g += L(90, 90, 110, 90) + rh(110, 90, 130, "10 Ω") + L(240, 90, 290, 90) + dot(290, 90) + T(290, 74, "a", 17);
  g += L(290, 90, 310, 90) + rh(310, 90, 110, "6 Ω") + L(420, 90, 450, 90) + dot(450, 90) + T(450, 74, "b", 17);
  g += L(450, 90, 570, 90);
  // ix arrow left under 6 ohm
  g += arrow(425, 122, 345, 122, 2, 8) + T(385, 140, "ix", 16);
  // shunts
  g += L(290, 90, 290, 120) + rv(290, 120, 120, "10 Ω", "left") + L(290, 240, 290, 280);
  g += L(450, 90, 450, 120) + rv(450, 120, 120, "5 Ω", "left") + L(450, 240, 450, 280);
  // right 2A source
  g += L(570, 90, 570, 150) + isrc(570, 166, "up", "2 A");
  g += L(570, 182, 570, 280);
  // bottom rail
  g += L(90, 280, 570, 280);
  g += T(330, 340, "Fig. 13", 18);
  return g;
})());

// 19. Stepped shaft 30 mm to 25 mm, fillet r = 2.25 mm
await save("3b4ef82be817", 640, 300, (() => {
  let g = "";
  g += R(90, 85, 220, 130, "#eef3fa");
  g += R(310, 106, 220, 88, "#eef3fa");
  // fillet curves
  g += `<path d="M310,85 Q326,100 330,106" fill="none" stroke="#111" stroke-width="2.5"/>`;
  g += `<path d="M310,215 Q326,200 330,194" fill="none" stroke="#111" stroke-width="2.5"/>`;
  // break lines
  g += `<path d="M90,85 Q70,115 98,145 Q72,180 90,215" fill="none" stroke="#111" stroke-width="2.5"/>`;
  g += `<path d="M530,106 Q552,140 525,165 Q552,185 530,194" fill="none" stroke="#111" stroke-width="2.5"/>`;
  g += dim(180, 85, 180, 215, "⌀30 mm", 0, 16);
  g += dim(440, 106, 440, 194, "⌀25 mm", 0, 16);
  g += arrow(470, 40, 322, 92, 1.8, 8) + T(480, 44, "r = 2.25 mm", 16, "start");
  return g;
})());

// 20. Tank with manometer
await save("3ca84663607d", 600, 440, (() => {
  let g = "";
  // tank
  g += P("80,90 80,350 320,350 320,90");
  // liquids
  g += `<rect x="80" y="205" width="240" height="145" fill="#c9d6f0" stroke="none"/>`;
  g += `<rect x="80" y="160" width="240" height="45" fill="#a9c6ee" stroke="none"/>`;
  g += P("80,90 80,350 320,350 320,90");
  g += L(80, 160, 320, 160, 2) + L(80, 205, 320, 205, 1.5, "7 4");
  g += T(110, 240, "S.G = 3.0", 15, "start") + T(260, 160, "water 15 cm", 14, "end");
  g += dim(330, 205, 330, 350, "30 cm", 0, 14);
  // manometer tube
  g += L(320, 320, 400, 320) + L(400, 320, 400, 395) + L(460, 395, 460, 250) + L(400, 395, 460, 395);
  g += `<rect x="400" y="320" width="14" height="66" fill="#c9d6f0" stroke="none"/>`;
  g += `<rect x="453" y="320" width="14" height="75" fill="#c9d6f0" stroke="none"/>`;
  g += L(330, 300, 480, 300, 1.5, "6 4") + L(330, 320, 480, 320, 1.5, "6 4");
  g += arrow(445, 320, 445, 300, 1.5, 7) + arrow(480, 300, 480, 320, 1.5, 7);
  g += T(492, 314, "Δh = 5 cm", 14, "start");
  g += T(200, 420, "Figure P2.3", 16);
  return g;
})());

// 21. Phase diagram with bubble and dew curves meeting
await save("4d1bc8f0eac2", 540, 420, (() => {
  let g = "";
  g += arrow(90, 350, 90, 55, 2.2, 10) + arrow(90, 350, 500, 350, 2.2, 10);
  g += T(78, 48, "P", 18, "end") + T(505, 368, "T", 18, "start");
  // bubble curve (upper) and dew curve (lower) meeting at C
  g += `<path d="M120,330 Q200,220 380,110" fill="none" stroke="#111" stroke-width="3"/>`;
  g += `<path d="M120,345 Q260,270 380,110" fill="none" stroke="#111" stroke-width="3" stroke-dasharray="1 0"/>`;
  g += dot(380, 110) + T(394, 106, "C", 18, "start");
  g += L(380, 110, 380, 350, 1.3, "6 4") + L(380, 110, 90, 110, 1.3, "6 4");
  g += T(300, 175, "bubble point curve", 15, "start", `transform="rotate(-33 300 175)"`);
  g += T(255, 300, "dew point curve", 15, "start", `transform="rotate(-33 255 300)"`);
  g += T(140, 160, "liquid", 15) + T(200, 300, "two-phase", 15) + T(430, 300, "vapour", 15);
  return g;
})());

// 22. Dimension chain (maximum measurable length)
await save("52b2987921a3", 580, 300, (() => {
  let g = "";
  g += R(80, 90, 420, 60, "#eef3fa");
  g += L(80, 180, 80, 240, 1.2) + L(220, 150, 220, 240, 1.2) + L(360, 150, 360, 240, 1.2) + L(500, 150, 500, 240, 1.2);
  g += dim(80, 230, 220, 230, "3 dm", 0, 14) + dim(220, 230, 360, 230, "4 dm", 0, 14) + dim(360, 230, 500, 230, "5 dm", 0, 14);
  g += T(290, 278, "Figure", 16);
  return g;
})());

// 24/59. Pencil hardness scale
for (const hash of ["5e2d1ea86068", "de9d2a65b5f0"]) {
  await save(hash, 620, 240, (() => {
    let g = "";
    const grades = ["4H", "3H", "2H", "H", "HB", "B", "2B", "3B", "4B"];
    grades.forEach((gr, i) => {
      const x = 40 + i * 62, y = 100;
      g += `<polygon points="${x},${y} ${x + 44},${y} ${x + 44},${y + 22} ${x},${y + 22}" fill="#f4c542" stroke="#111" stroke-width="2"/>`;
      g += `<polygon points="${x},${y} ${x - 18},${y + 11} ${x},${y + 22}" fill="#f4c542" stroke="#111" stroke-width="2"/>`;
      g += `<polygon points="${x - 18},${y + 11} ${x - 24},${y + 11} ${x - 18},${y + 9} ${x - 18},${y + 13}" fill="#111"/>`;
      g += T(x + 22, y + 48, gr, 17);
    });
    g += arrow(60, 190, 300, 190, 1.8, 8) + T(60, 215, "Harder", 15, "start") + arrow(560, 190, 320, 190, 1.8, 8) + T(560, 215, "Softer", 15, "end");
    return g;
  })());
}

// 25. Wire in a magnetic field
await save("5ed469d3c777", 520, 400, (() => {
  let g = "";
  for (let x = 80; x <= 420; x += 42) for (let y = 70; y <= 310; y += 40) g += C(x, y, 3.2, "#111", 1);
  g += L(250, 45, 250, 330, 3.5);
  g += arrow(250, 170, 250, 95, 2.2, 10) + T(265, 120, "I", 17, "start");
  g += T(95, 50, "B (out of page)", 16, "start");
  g += C(92, 34, 3, "#111", 1);
  return g;
})());

// 26. Repetitive dimension
await save("65cc82976a14", 600, 320, (() => {
  let g = "";
  g += R(90, 90, 360, 80, "#eef3fa");
  // chain of equal 10 segments
  const x0 = 90, seg = 50;
  for (let i = 0; i <= 6; i++) g += L(x0 + i * seg, 170, x0 + i * seg, 230, 1.2);
  g += dim(x0, 220, x0 + 3 * seg, 220, "10", 0, 14);
  for (let i = 1; i < 6; i += 2) g += dim(x0 + i * seg, 220, x0 + (i + 1) * seg, 220, "10", 0, 14);
  g += dim(90, 260, 450, 260, "70", 0, 15);
  g += dim(70, 90, 70, 170, "30", -16, 15);
  g += T(270, 298, "Figure", 16);
  return g;
})());

// 27. Matching figure (lines and centre lines)
await save("660e67cabf70", 700, 480, (() => {
  let g = "";
  // plate outline
  g += `<rect x="140" y="100" width="400" height="140" fill="#fff" stroke="#111" stroke-width="4"/>`;
  // holes
  g += C(230, 170, 22, "#fff", 4) + C(450, 170, 22, "#fff", 4);
  // centre lines
  g += L(110, 170, 570, 170, 1.5, "18 5 3 5");
  g += L(230, 40, 230, 300, 1.5, "18 5 3 5") + L(450, 40, 450, 300, 1.5, "18 5 3 5");
  // hidden outline
  g += L(320, 100, 320, 240, 2, "10 6") + L(370, 100, 370, 240, 2, "10 6");
  // leaders
  g += P("230,100 250,60 300,60") + T(320, 66, "a", 17);
  g += P("320,130 350,86 400,86") + T(420, 92, "b", 17);
  g += P("400,100 430,62 480,62") + T(400, 50, "c", 17);
  g += P("540,100 590,100 610,70") + T(624, 70, "d", 17);
  g += L(590, 100, 620, 100, 1.3) + L(590, 240, 620, 240, 1.3);
  g += dim(605, 100, 605, 240, "e", 18, 16);
  // table
  const rows = [["a.", "iv.", "Centre line"], ["b.", "iii.", "Hidden outline"], ["d.", "ii.", "Extension line"], ["e.", "i.", "Dimension line"]];
  rows.forEach((r, i) => {
    const y = 340 + i * 34;
    g += R(100, y, 500, 34, "#fff", 1.5);
    g += T(160, y + 23, r[0], 16) + T(240, y + 23, r[1], 16) + T(300, y + 23, r[2], 16, "start");
  });
  g += L(200, 340, 200, 476, 1.5) + L(280, 340, 280, 476, 1.5);
  return g;
})());

// 29. Graph search frontier
await save("6fe7fec40120", 580, 380, (() => {
  let g = "";
  const node = (x, y, label, kind) => {
    const fill = kind === "start" ? "#cfe0ff" : kind === "frontier" ? "#ffe9b0" : "#e8e8e8";
    const dash = kind === "frontier" ? `stroke-dasharray="6 4"` : "";
    return `<circle cx="${x}" cy="${y}" r="28" fill="${fill}" stroke="#111" stroke-width="2.5" ${dash}/>` + T(x, y + 6, label, 18);
  };
  const edges = [[110, 180, 250, 100], [110, 180, 250, 260], [250, 100, 400, 100], [250, 100, 400, 260], [250, 260, 400, 260], [400, 100, 500, 180], [400, 260, 500, 180]];
  edges.forEach((e) => g += L(e[0], e[1], e[2], e[3], 2));
  g += node(110, 180, "S", "start") + node(250, 100, "A", "frontier") + node(250, 260, "B", "frontier") + node(400, 100, "C", "") + node(400, 260, "D", "") + node(500, 180, "G", "");
  g += R(40, 320, 22, 22, "#cfe0ff", 1.5) + T(74, 338, "Expanded", 15, "start") + R(200, 320, 22, 22, "#ffe9b0", 1.5) + T(234, 338, "Frontier", 15, "start") + R(360, 320, 22, 22, "#e8e8e8", 1.5) + T(394, 338, "Unvisited", 15, "start");
  return g;
})());

// 30. Timber beam loading and cross-section
await save("706b5a9b6fe4", 620, 380, (() => {
  let g = "";
  g += L(80, 100, 540, 100, 3);
  g += `<polygon points="80,102 65,130 95,130" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
  g += `<polygon points="540,102 525,130 555,130" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
  g += C(530, 136, 5) + C(550, 136, 5);
  g += T(72, 150, "A", 17) + T(552, 150, "B", 17);
  g += L(80, 50, 540, 50, 2);
  for (let x = 90; x <= 530; x += 40) g += arrow(x, 52, x, 92, 1.8, 8);
  g += T(310, 36, "uniformly distributed load", 16);
  // cross-section
  g += R(260, 200, 100, 130, "#e6d2ad");
  g += dim(230, 200, 230, 330, "h", -14, 16) + dim(260, 355, 360, 355, "b", 0, 16);
  g += T(310, 190, "rectangular cross-section", 15);
  g += T(310, 375, "Figure Q4(c)", 16);
  return g;
})());

// 31. Fig 7 equivalent resistance 100 ohm

await save("7186f4c33313", 600, 320, (() => {
  let g = "";
  g += C(50, 160, 5, "#111") + T(40, 166, "a", 17, "end");
  g += rh(50, 160, 170, "40 Ω");
  g += dot(220, 160);
  g += L(220, 160, 220, 80) + rh(220, 80, 150, "60 Ω") + L(370, 80, 370, 160) + dot(370, 160);
  g += L(220, 160, 220, 240) + rh(220, 240, 150, "120 Ω") + L(370, 240, 370, 160);
  g += rh(370, 160, 160, "20 Ω");
  g += C(530, 160, 5, "#111") + T(540, 166, "b", 17, "start");
  g += T(300, 300, "Fig. 7", 18);
  return g;
})());

// 32. Fig 8 equivalent resistance and current
await save("7250b53c96f3", 600, 300, (() => {
  let g = "";
  g += L(90, 120, 90, 260) + L(490, 120, 490, 260) + L(90, 260, 490, 260);
  g += L(90, 120, 130, 120) + rh(130, 120, 110, "4 Ω") + L(240, 120, 300, 120) + rh(300, 120, 110, "6 Ω") + L(410, 120, 490, 120);
  g += arrow(425, 142, 480, 142, 1.8, 8) + T(455, 162, "I", 16);
  g += L(90, 140, 90, 150) + vs(90, 168, "15 V", "+", "left") + L(90, 186, 90, 260);
  g += T(300, 286, "Fig. 8", 18);
  return g;
})());

// 33. Figure 7 capacitor network (Ceq = 0.5 F)
await save("763be3a659c3", 560, 280, (() => {
  let g = "";
  // loop: top wire with two series capacitors and output across right? draw simple series across terminals
  g += C(70, 150, 5, "#111") + T(56, 156, "A", 17, "end");
  g += L(70, 150, 170, 150) + ch(196, 150, "1 F") + L(222, 150, 300, 150) + ch(326, 150, "1 F") + L(352, 150, 480, 150);
  g += C(480, 150, 5, "#111") + T(494, 156, "B", 17, "start");
  g += T(280, 240, "Figure 7: Circuit for question 40", 16);
  return g;
})());

// 34. Beam Q4 (simply supported, loaded)
await save("805c30504b31", 640, 300, (() => {
  let g = "";
  g += L(80, 120, 560, 120, 3);
  g += `<polygon points="80,122 65,150 95,150" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
  g += `<polygon points="560,122 545,150 575,150" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
  g += C(550, 156, 5) + C(570, 156, 5);
  g += T(70, 172, "A", 18) + T(570, 172, "B", 18);
  g += L(80, 60, 560, 60, 2);
  for (let x = 92; x <= 550; x += 38) g += arrow(x, 62, x, 112, 1.8, 8);
  g += T(320, 46, "load", 16);
  g += dot(320, 120) + T(320, 150, "C", 17);
  g += T(320, 250, "Figure Q4", 17);
  return g;
})());

// 35. Beam Q3(a) symmetric central UDL
await save("81daa780a971", 660, 320, (() => {
  let g = "";
  g += L(80, 140, 580, 140, 3);
  g += `<polygon points="80,142 65,170 95,170" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
  g += `<polygon points="580,142 565,170 595,170" fill="#fff" stroke="#111" stroke-width="2.5"/>`;
  g += C(570, 176, 5) + C(590, 176, 5);
  g += T(70, 192, "A", 18) + T(592, 192, "B", 18);
  // UDL from x=160 to x=500
  g += L(160, 70, 500, 70, 2);
  for (let x = 170; x <= 500; x += 33) g += arrow(x, 72, x, 132, 1.8, 8);
  g += T(330, 54, "q", 17);
  g += T(120, 200, "b", 15) + T(540, 200, "b", 15);
  g += dim(80, 260, 580, 260, "L", 0);
  g += L(160, 150, 160, 270, 1.2) + L(500, 150, 500, 270, 1.2);
  g += T(330, 300, "Figure Q3(a)", 17);
  return g;
})());
