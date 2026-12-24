import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";
for (const width of [180, 192, 512]) {
  const p = new PNG({ width, height: width });
  for (let i = 0; i < width * width; i++) {
    const x = ((i % width) + 0.5) / width,
      y = (Math.floor(i / width) + 0.5) / width;
    const leaf = (a, b, r, l, h) =>
      ((x - a) * Math.cos(r) + (y - b) * Math.sin(r)) ** 2 / l ** 2 +
        ((x - a) * Math.sin(r) - (y - b) * Math.cos(r)) ** 2 / h ** 2 <
      1;
    const color = leaf(0.62, 0.38, -0.8, 0.2, 0.085)
      ? [224, 235, 198]
      : leaf(0.38, 0.51, 0.7, 0.16, 0.073)
        ? [161, 196, 161]
        : Math.abs(y - 0.699) < 0.026 && Math.abs(x - 0.5) < 0.205
          ? [248, 205, 131]
          : [32, 72, 57];
    p.data.set([...color, 255], 4 * i);
  }
  writeFileSync("public/" + width + ".png", PNG.sync.write(p));
}
let seed = 43;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const slope = (x, j) =>
  [
    330 - x * 0.105 + 26 * Math.sin(x / 90),
    302 + x * 0.19 + 32 * Math.sin(x / 104),
    510 - x * 0.21 + 33 * Math.sin(x / 108),
    365 + x * 0.36 + 20 * Math.sin(x / 96),
    620 - x * 0.27 + 14 * Math.cos(x / 75),
  ][j];
const forest = ["#9fad94", "#81987e", "#557e69", "#365f51", "#1e493e"]
  .map((fill, j) => {
    let s = '<g fill="' + fill + '"><path d="M0 700';
    for (let x = 0; x <= 800; x += 4)
      s += " L" + x + " " + Math.round(slope(x, j));
    s += ' V700Z"/>';
    for (let x = 0; x < 805; x += 3 + rand() * 6) {
      const h =
        (8 + rand() * 13) * (1 + j * j * 0.26) * (1 + Math.abs(x - 400) / 430);
      s +=
        '<use href="#fir" transform="translate(' +
        Math.round(x) +
        " " +
        Math.round(slope(x, j) + 4) +
        ") scale(" +
        (h / 100).toFixed(2) +
        ')"/>';
    }
    return s + "</g>";
  })
  .join("");
writeFileSync(
  "public/valley.svg",
  `<svg viewBox="0 0 800 640" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#c4d9cd"/><stop offset=".52" stop-color="#fbe8c3"/></linearGradient>
<path id="fir" d="M0 -100L-11 -61L-6 -64L-17 -40L-10 -43L-22 -17L-14 -21L-26 0H26L14 -21L22 -17L10 -43L17 -40L6 -64L11 -61Z"/>
<filter id="grain"><feTurbulence baseFrequency=".52" numOctaves="3" stitchTiles="stitch"/></filter></defs>
<path fill="url(#sky)" d="M0 0H800V640H0Z"/>
<circle fill="#fff4d1" cx="512" cy="201" r="84"/>
<g fill="#fff9de" opacity=".55"><path d="M0 165Q90 157 145 163Q182 139 223 157Q271 152 340 165Z"/><path d="M530 198Q610 190 635 192Q700 158 740 189L800 193V198Z"/></g>
<path fill="#bbc2a4" d="M0 204L116 240L206 215L335 268L410 242L469 249L640 192L800 235V540H0Z"/>
<path fill="#a6b39b" d="M0 223L74 187L128 211L157 212L314 269L385 276L496 313L800 238V530H0Z"/>
${forest}
<path fill="#d8d9b5" d="M370 365Q560 362 458 385C315 415 780 398 490 482Q389 515 730 640H289C60 488 744 434 444 411Q332 400 441 380Q503 367 370 365Z"/>
<path fill="#88aa97" d="M498 445Q185 512 545 640H10Q95 542 498 445Z"/>
<path fill="#204d3d" d="M0 461Q209 481 446 640H0Z"/><path fill="#143c34" d="M800 420Q663 458 558 640H800Z"/>
<g fill="#143c34"><use href="#fir" transform="translate(106 562) scale(2.8)"/><use href="#fir" transform="translate(174 567) scale(1.85)"/><use href="#fir" transform="translate(715 579) scale(2.6)"/></g>
<g stroke="#345647" stroke-width="3.4" stroke-linecap="round" fill="none"><path d="M291 178q12 -1 20 9q5 -13 18 -17M354 143q11 1 15 7q4 -8 13 -10M357 199q7 -2 13 5q4 -9 12 -9"/></g>
<rect width="100%" height="100%" filter="url(#grain)" opacity=".21" style="mix-blend-mode:multiply"/></svg>`,
);
