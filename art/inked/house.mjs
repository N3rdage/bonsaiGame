/* eslint-disable no-console -- reports each sheet a house generator writes. */
// Drawing the house caps' (houseCaps.mjs) and the greenhouse's (greenhouse.mjs)
// generators share: the ink widths, the 8 px cap of a plastered wall, and the
// loop that writes a generator's sheets.

import { join } from 'node:path';

import { joinStrip, writePng } from './canvas.mjs';
import { createPage, finish } from './index.mjs';

const OUT = join(import.meta.dirname, '..', '..', 'public', 'assets');

/** Ink widths, art px: an outline, a tile's seams, a small mark. */
export const OUTLINE = 2.6;
export const SEAM = 1.8;
export const MARK = 1.5;

export const rect = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

/** One straight ink line from (x0, y0) to (x1, y1). */
export const seg = (k, x0, y0, x1, y1, width = SEAM) =>
  k.line(
    [
      [x0, y0],
      [x1, y1],
    ],
    width,
  );

/**
 * A house wall's 8 px cap: the top of a 25 cm plastered wall seen from above,
 * both edges inked, its far half hatched, and a hairline crack in the plaster
 * at `crack` along it. `vertical` gives the side walls' 8 x 16 tile, else the
 * south wall's 16 x 8; `origin` is where the run starts in the room.
 */
export function capTile(seed, vertical, origin, crack) {
  const [w, h] = vertical ? [8, 16] : [16, 8];
  const page = createPage(w, h, { seed, origin });
  const { k } = page;
  const P = (pts) => (vertical ? pts.map(([a, b]) => [b, a]) : pts);
  k.shape(P(rect(-1, 0.6, 18, 6.8)), 'render', { edges: false, hatching: P(rect(-1, 4.4, 18, 3)) });
  for (const across of [0.6, 7.4])
    k.line(
      P([
        [-1, across],
        [17, across],
      ]),
      OUTLINE,
    );
  k.line(
    P([
      [crack, 1.4],
      [crack + 0.8, 3.4],
      [crack + 0.4, 5],
    ]),
    1,
  );
  return finish(page);
}

/** Three variants drawn by `tile(i)`, each on its own page, joined into one strip. */
export const variants = (tile) => joinStrip([0, 1, 2].map(tile));

/** Writes each `[name, draw]` sheet to public/assets/<name>.png and reports it. */
export function writeSheets(sheets) {
  for (const [name, draw] of sheets) {
    const canvas = draw();
    writePng(join(OUT, `${name}.png`), canvas);
    console.log(`public/assets/${name}.png  ${String(canvas.width)}x${String(canvas.height)}`);
  }
}
