/* eslint-disable no-console -- reports each sheet `npm run art:garden` writes. */
// The back garden's lawn, fences and the greenhouse's frame rails, drawn in Inked
// (art/inked/README.md) at the scale rule's heights and written to
// public/assets/. Sizes in logical px:
//   spr_floor_garden     3 variants of a 16 x 16 lawn tile, scattered by the
//                        floor's hash (src/world/assets.ts's `floorFrame`)
//   spr_fence            3 variants of the fence's face seen front-on, 16 x 16:
//                        a 0.75 m paling fence fills the band, standing on its
//                        bottom edge
//   spr_fence_v          3 variants of a north-south fence in three-quarter
//                        view, 16 x 16: the palings' tops, a line down the band
//   spr_fence_corner     the ring's corners, 16 x 16, 4 frames: NW, NE, SW, SE
//   spr_greenhouse_cap   3 variants of the frame rail on its north edge, 16 x 8
//   spr_greenhouse_cap_v 3 variants of the rails on its east and west edges, 8 x 16
//
// A repeated tile has three variants, each on its own page and seed, joined
// into one strip. Every page has its own seed in SEEDS, written out, and its
// origin where it lands in the garden (a tile's where its run starts).
// Everything is seeded: a rerun reproduces the PNGs byte for byte.

import { join } from 'node:path';

import { joinStrip, writePng } from './canvas.mjs';
import { createPage, finish } from './index.mjs';

const OUT = join(import.meta.dirname, '..', '..', 'public', 'assets');

/** One seed per page, written out so adding a page never moves another's. */
const SEEDS = {
  lawn: [0x6a00, 0x6a01, 0x6a02],
  fence: [0x6a10, 0x6a11, 0x6a12],
  fenceV: [0x6a20, 0x6a21, 0x6a22],
  corner: [0x6a30, 0x6a31, 0x6a32, 0x6a33],
  greenhouseCap: [0x6ae0, 0x6ae1, 0x6ae2],
  greenhouseCapV: [0x6af0, 0x6af1, 0x6af2],
};

/** Ink widths, art px: an outline, a tile's seams, a small mark, a blade of grass. */
const OUTLINE = 2.6;
const SEAM = 1.0;
const MARK = 1.5;
const BLADE = 1.2;
const rect = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
/** One straight ink line from (x0, y0) to (x1, y1). */
const seg = (k, x0, y0, x1, y1, width = SEAM) =>
  k.line(
    [
      [x0, y0],
      [x1, y1],
    ],
    width,
  );

/** A tuft of three blades rising from (x, y). */
const tuft = (k, x, y) => {
  seg(k, x, y, x - 0.8, y - 2, BLADE);
  seg(k, x + 0.6, y, x + 0.7, y - 2.6, BLADE);
  seg(k, x + 1.2, y, x + 2, y - 1.8, BLADE);
};

/** The lawn under a tile: the `outside` wash edge to edge, its rim pooled off the page. */
const lawn = (k) => k.box(-1, -1, 18, 18, 'outside', { edges: false });

// The lawn: the wash and a few blades, one plane with a little life. Per
// variant: a tuft or none, and the single blades; one variant is nearly bare.
const LAWN_VARIANTS = [
  { tufts: [[11, 12]], blades: [[4, 6]] },
  { tufts: [], blades: [[6, 10]] },
  {
    tufts: [],
    blades: [
      [3, 13],
      [12, 4],
    ],
  },
];

function lawnTile(i) {
  const page = createPage(16, 16, { seed: SEEDS.lawn[i], origin: [32, 288] });
  const { k } = page;
  const v = LAWN_VARIANTS[i];
  lawn(k);
  for (const [x, y] of v.tufts) tuft(k, x, y);
  for (const [x, y] of v.blades) seg(k, x, y, x + 0.5, y - 1.8, BLADE);
  return finish(page);
}

/** A shadow on the lawn: a second layer of its wash over `pts`, no ink. */
const lawnShade = (k, pts) => k.shape(pts, 'outside', { edges: false, paper: false });

/**
 * Palings 4 px wide from x `from` to `to`, their pointed tops at y `top` (one
 * per paling, 1 to 2 px down), standing on the tile's bottom edge.
 */
function palings(k, from, to, tops) {
  for (let x = from, n = 0; x < to; x += 4, n += 1) {
    const top = tops[n % tops.length];
    k.shape(
      [
        [x + 0.3, top + 0.9],
        [x + 2, top],
        [x + 3.7, top + 0.9],
        [x + 3.7, 15.7],
        [x + 0.3, 15.7],
      ],
      'wood',
      { width: SEAM },
    );
  }
}

/** The two rails across the palings from x `from` to `to`. */
function rails(k, from, to) {
  for (const y of [4.5, 11]) k.box(from, y, to - from, 1.8, 'top', { width: SEAM, wear: false });
}

// The fence's face, front-on: palings on two rails, the ground's shadow
// along its foot. Per variant: the palings' tops.
const FENCE_TOPS = [
  [1, 1.6, 1.2, 1.9],
  [1.8, 1.1, 1.5, 1],
  [1.3, 1.9, 1, 1.5],
];

function fenceTile(i) {
  const page = createPage(16, 16, { seed: SEEDS.fence[i], origin: [208, 496] });
  const { k } = page;
  lawn(k);
  palings(k, 0, 16, FENCE_TOPS[i]);
  rails(k, -1, 17);
  lawnShade(k, rect(-1, 14.6, 18, 1.4));
  return finish(page);
}

// A north-south fence in three-quarter view: the palings' tops, a 4 px strip
// down the middle of the band, each paling's top a seam across it, and the
// fence's shadow on the lawn east of it. Per variant: where the seams fall
// and, in one, a post.
const FENCE_V_VARIANTS = [
  { seams: [2.5, 6.5, 10.5, 14.5], post: null },
  { seams: [0.5, 4.5, 8.5, 12.5], post: 6 },
  { seams: [3.5, 7.5, 11.5, 15.5], post: null },
];

/** The fence's strip down x 6..10 from y `y0` to `y1`, its seams across it. */
function fenceStrip(k, y0, y1, seams) {
  lawnShade(k, rect(10, y0, 2.4, y1 - y0));
  k.box(6, y0, 4, y1 - y0, 'wood', { edges: false, wear: false });
  seg(k, 6, y0, 6, y1, MARK);
  seg(k, 10, y0, 10, y1, MARK);
  for (const y of seams) if (y > y0 && y < y1) seg(k, 6, y, 10, y);
}

function fenceVTile(i) {
  const page = createPage(16, 16, { seed: SEEDS.fenceV[i], origin: [448, 256] });
  const { k } = page;
  const v = FENCE_V_VARIANTS[i];
  lawn(k);
  fenceStrip(k, -1, 17, v.seams);
  if (v.post !== null) k.box(5, v.post, 6, 4, 'top', { width: SEAM });
  return finish(page);
}

// The corners: the fence's face along the row's half of the tile, the
// column's strip from the corner post to the tile's edge, and the corner post
// over both. Frames NW, NE, SW, SE: whether the row runs east (west corners)
// and the column south (north corners).
const CORNERS = [
  { east: true, south: true, origin: [0, 0] },
  { east: false, south: true, origin: [448, 0] },
  { east: true, south: false, origin: [0, 496] },
  { east: false, south: false, origin: [448, 496] },
];

function cornerTile(i) {
  const { east, south, origin } = CORNERS[i];
  const page = createPage(16, 16, { seed: SEEDS.corner[i], origin });
  const { k } = page;
  lawn(k);
  if (south) fenceStrip(k, 8, 17, [12.5]);
  else fenceStrip(k, -1, 8, [2.5]);
  const [from, to] = east ? [8, 16] : [0, 8];
  palings(k, from, to, FENCE_TOPS[i % 3]);
  rails(k, east ? 8 : -1, east ? 17 : 8);
  lawnShade(k, rect(from, 14.6, 8, 1.4));
  k.box(5.2, 0.4, 5.6, 15.3, 'top', { width: MARK, wear: false });
  seg(k, 5.2, 2, 10.8, 2);
  return finish(page);
}

// A wall's cap seen from above: a beam with both edges inked, a butt joint,
// `wash` its material and `hatching` its shade. `vertical` turns the 16 x 8
// tile into an 8 x 16 one.
function capTile({ seed, origin, vertical, wash, hatching, joint }) {
  const [w, h] = vertical ? [8, 16] : [16, 8];
  const page = createPage(w, h, { seed, origin });
  const { k } = page;
  const P = (pts) => (vertical ? pts.map(([a, b]) => [b, a]) : pts);
  k.shape(P(rect(-1, 0.6, 18, 6.8)), wash, { edges: false, hatching });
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
      [joint, 0.8],
      [joint, 7.2],
    ]),
    SEAM,
  );
  return finish(page);
}

const CAP_JOINTS = [6, 12, 3];

const strip = (n, draw) => () => joinStrip(Array.from({ length: n }, (_, i) => draw(i)));

const SHEETS = [
  ['spr_floor_garden', strip(3, lawnTile)],
  ['spr_fence', strip(3, fenceTile)],
  ['spr_fence_v', strip(3, fenceVTile)],
  ['spr_fence_corner', strip(4, cornerTile)],
  [
    'spr_greenhouse_cap',
    strip(3, (i) =>
      capTile({
        seed: SEEDS.greenhouseCap[i],
        origin: [256, 304],
        vertical: false,
        wash: 'paint',
        hatching: rect(-1, 5, 18, 2.4),
        joint: CAP_JOINTS[i],
      }),
    ),
  ],
  [
    'spr_greenhouse_cap_v',
    strip(3, (i) =>
      capTile({
        seed: SEEDS.greenhouseCapV[i],
        origin: [256, 304],
        vertical: true,
        wash: 'paint',
        hatching: rect(5, -1, 2.4, 18),
        joint: CAP_JOINTS[i],
      }),
    ),
  ],
];

for (const [name, draw] of SHEETS) {
  const canvas = draw();
  writePng(join(OUT, `${name}.png`), canvas);
  console.log(`public/assets/${name}.png  ${String(canvas.width)}x${String(canvas.height)}`);
}
