/* eslint-disable no-console -- reports each sheet `npm run art:shed` writes. */
// The shed's wall caps, drawn in Inked (art/inked/README.md) and written to
// public/assets/, sizes in logical px:
//   spr_shed_cap        3 variants of the south wall's 8 px cap, 16 wide
//   spr_shed_cap_v      3 variants of the side walls' 8 px cap, 16 tall
// Each variant is on its own page and seed, joined into one strip, with its
// origin where it lands in the shed.
// Everything is seeded: a rerun reproduces the PNGs byte for byte.

import { join } from 'node:path';

import { joinStrip, writePng } from './canvas.mjs';
import { createPage, finish } from './index.mjs';

const OUT = join(import.meta.dirname, '..', '..', 'public', 'assets');

/** One seed per page, written out so adding a page never moves another's. */
const SEEDS = {
  cap: [0x5d20, 0x5d21, 0x5d22],
  capV: [0x5d30, 0x5d31, 0x5d32],
};

/** Ink widths, art px: an outline, a tile's seams, a small mark. */
const OUTLINE = 2.6;
const SEAM = 1.0;

const rect = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

// The caps: the top of a 25 cm wall seen from above, a beam with both its
// edges inked and its shadow hatched, and a butt joint per variant. `along`
// is x for the south wall's 16 x 8 tile, y for a side wall's 8 x 16.
const CAP_JOINTS = [5, 11, 8];

function capTile(i, vertical) {
  const [w, h] = vertical ? [8, 16] : [16, 8];
  const seed = (vertical ? SEEDS.capV : SEEDS.cap)[i];
  const page = createPage(w, h, { seed, origin: vertical ? [88, 16] : [88, 208] });
  const { k } = page;
  const P = (pts) => (vertical ? pts.map(([a, b]) => [b, a]) : pts);
  k.shape(P(rect(-1, 0.6, 18, 6.8)), 'cap', { edges: false, hatching: 'shadow' });
  for (const across of [0.6, 7.4])
    k.line(
      P([
        [-1, across],
        [17, across],
      ]),
      OUTLINE,
    );
  const j = CAP_JOINTS[i];
  k.line(
    P([
      [j, 0.8],
      [j, 7.2],
    ]),
    SEAM,
  );
  return finish(page);
}
const SHEETS = [
  ['spr_shed_cap', () => joinStrip([0, 1, 2].map((i) => capTile(i, false)))],
  ['spr_shed_cap_v', () => joinStrip([0, 1, 2].map((i) => capTile(i, true)))],
];

for (const [name, draw] of SHEETS) {
  const canvas = draw();
  writePng(join(OUT, `${name}.png`), canvas);
  console.log(`public/assets/${name}.png  ${String(canvas.width)}x${String(canvas.height)}`);
}
