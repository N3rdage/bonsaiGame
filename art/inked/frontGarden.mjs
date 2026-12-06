/* eslint-disable no-console -- reports each sheet `npm run art:front-garden` writes. */
// The front garden's low fence, drawn in Inked (art/inked/README.md) at the
// scale rule's sizes and written to public/assets/. Sizes in logical px:
//   spr_fence_low    3 variants of the low front fence, 16 x 16, cut out:
//                    0.5 m pickets on two rails standing on the tile's bottom
//                    edge, transparent above them so the lawn shows
//
// A repeated tile has three variants, each on its own page and seed, joined
// into one strip. Every page has its own seed in SEEDS, written out, and its
// origin where it lands in the front garden (a tile's where its run starts).
// Everything is seeded: a rerun reproduces the PNGs byte for byte.

import { join } from 'node:path';

import { joinStrip, writePng } from './canvas.mjs';
import { createPage, finishCutOut } from './index.mjs';

const OUT = join(import.meta.dirname, '..', '..', 'public', 'assets');

/** One seed per page, written out so adding a page never moves another's. */
const SEEDS = {
  fenceLow: [0x6c10, 0x6c11, 0x6c12],
};

/** The seam ink width, art px. */
const SEAM = 1.0;

const rect = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

// The low front fence, 0.5 m: timber pickets 2.4 px wide on a 4 px
// pitch, pointed, on two rails, standing on the tile's bottom edge. The lawn
// is laid behind the rails so the gaps between them show it; above the top
// rail the page is cut away, so the lawn under the tile shows there. Per
// variant: the pickets' tops.
const PICKET_TOPS = [
  [5, 5.6, 5.2, 5.8],
  [5.7, 5.1, 5.5, 5],
  [5.3, 5.9, 5, 5.5],
];

function fenceLowTile(i) {
  const page = createPage(16, 16, { seed: SEEDS.fenceLow[i], origin: [0, 96] });
  const { k } = page;
  k.box(-1, 7, 18, 10, 'outside', { edges: false });
  k.shape(rect(-1, 14.6, 18, 1.4), 'outside', { edges: false, paper: false });
  for (let n = 0; n < 4; n += 1) {
    const x = n * 4 + 0.8;
    const top = PICKET_TOPS[i][n];
    k.shape(
      [
        [x, top + 1.2],
        [x + 1.2, top],
        [x + 2.4, top + 1.2],
        [x + 2.4, 15.7],
        [x, 15.7],
      ],
      'wood',
      { width: SEAM },
    );
  }
  for (const y of [8, 12.4]) k.box(-1, y, 18, 1.5, 'top', { width: SEAM, wear: false });
  return finishCutOut(page);
}

const strip = (n, draw) => () => joinStrip(Array.from({ length: n }, (_, i) => draw(i)));

const SHEETS = [['spr_fence_low', strip(3, fenceLowTile)]];

for (const [name, draw] of SHEETS) {
  const canvas = draw();
  writePng(join(OUT, `${name}.png`), canvas);
  console.log(`public/assets/${name}.png  ${String(canvas.width)}x${String(canvas.height)}`);
}
