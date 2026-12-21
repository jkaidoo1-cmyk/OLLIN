/** Attach the second batch of redrawn figures and list what still needs a figure. */
import { readFileSync, writeFileSync } from "node:fs";

const STAGE = ".cache/y2s2-extracted.json";
const stage = JSON.parse(readFileSync(STAGE, "utf8"));
const fig = (src) => ({ kind: "image", src, caption: "Picture from the paper, page 1", labels: [], values: [] });

const rules = [
  [/liquid A weighs 8\.4 kN/, "/papers/manometer-abm-v5.jpg"],
  [/represents a gate, 2 ft wide perpendicular/, "/papers/gate-hinge-v5.jpg"],
  [/Find \( a \) the pressure on the bottom of the tank/, "/papers/cubic-tank-v5.jpg"],
  [/Find \( b \) the force exerted by the fluids on a tank wall/, "/papers/cubic-tank-v5.jpg"],
  [/Find \( c \) the location of the center of pressure on a wall/, "/papers/cubic-tank-v5.jpg"],
  [/If a 200-N force F1 is applied to the piston/, "/papers/two-piston-v5.jpg"],
  [/load of mass 10 kg is situated on a piston/, "/papers/piston-reservoir-v5.jpg"],
  [/device shown consists of a disk that is rotated by a shaft/, "/papers/cylinder-pipe-v5.jpg"],
  [/cylinder falling inside a pipe/, "/papers/cylinder-pipe-v5.jpg"],
  [/What is the pressure at the center of pipe B/, "/papers/pipe-b-v5.jpg"],
  [/difference in pressure and \( b \) the difference in piezometric head between points A and B/, "/papers/inverted-oil-v5.jpg"],
];

let attached = 0;
const fm = stage.courses["Fluid Mechanics"];
for (const q of fm.questions) {
  if (q.figure?.src) continue;
  const text = q.question || "";
  for (const [re, src] of rules) {
    if (re.test(text)) {
      q.figure = fig(src);
      q.hold = false;
      attached++;
      break;
    }
  }
}
writeFileSync(STAGE, JSON.stringify(stage, null, 1));
console.log("newly attached:", attached);
console.log("fluid with figure:", fm.questions.filter((q) => q.figure?.src).length, "held:", fm.questions.filter((q) => q.hold).length, "total:", fm.questions.length);
for (const [subj, b] of Object.entries(stage.courses)) {
  console.log(`${subj}: ${b.questions.length} q, src ${b.sources?.length ?? 0}`);
}
