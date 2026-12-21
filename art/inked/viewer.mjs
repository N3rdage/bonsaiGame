/* eslint-disable no-console -- reports each texture `npm run art:viewer` writes. */
// The 3D viewer's textures, drawn in Inked (art/inked/README.md) and
// written beside the viewer that imports them:
//   src/viewer/leafCards.png the three leaf cards (scale, palmate, needle
//                            fascicle) side by side, cut out of their paper,
//                            crisp alpha for the foliage pass's alpha test
//   src/viewer/bark.png      bark with ink grain, repeated mirrored along and
//                            around every trunk, branch and wire tube
//   src/viewer/ground.png    the round wooden slab the pot stands on, cut out,
//                            the pot's ground shadow washed into it
//   src/viewer/backdrop.png  the surround: the page washed all over in
//                            `surroundWash`, tiled behind everything
// Leaf cards and bark are washed near neutral (`leaf`, `bark` in style.mjs)
// because the viewer tints them with each species' colours; a card and the
// bark are 32 logical px square, so 128 art px. Ground and backdrop are 64 logical px, 256
// art px. Everything is seeded: a rerun reproduces the PNGs byte for byte.

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { writePng } from './canvas.mjs';
import { createPage, finish, finishCutOut } from './index.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'viewer');
const SIZE = 32;

/** One seed per texture, written out so adding a texture never moves another's. */
const SEEDS = {
  leafCards: 0x7e1f,
  bark: 0xb3a4,
  ground: 0x6d52,
  backdrop: 0xd0c8,
};

// The viewer shows these textures five or six times smaller than they are
// drawn (a leaf quad is some 20 px on screen), so their ink is drawn that much
// heavier than a room's, to land on screen at a room's 1.5 to 4 px.
const OUTLINE_WIDTH = 9;
const MARK_WIDTH = 5;
const HATCH = { spacing: 3.2, width: 4.5 };

/**
 * The leaf cards, side by side in one atlas page: scale foliage (junipers),
 * a palmate leaf (maples) and a needle fascicle (pines), each a CARD square
 * with its own transparent margin, in the order of `LEAF_CARDS` in
 * `src/viewer/foliageMesh.ts`. Coordinates below are within one card.
 */
const CARD = 32;
const CARDS = 3;

/** Scale foliage: a spray of overlapping scale lobes up a bending stem, the lower ones hatched on their shadow side. */
const SCALES = [
  { cx: 16, cy: 25, rx: 5.5, ry: 4, lobes: 7, hatching: HATCH },
  { cx: 10, cy: 20, rx: 4.5, ry: 3.5, lobes: 6, hatching: HATCH },
  { cx: 22, cy: 19, rx: 4.8, ry: 3.5, lobes: 6 },
  { cx: 15, cy: 14, rx: 5, ry: 3.6, lobes: 6 },
  { cx: 22, cy: 10, rx: 3.8, ry: 3, lobes: 5 },
  { cx: 12, cy: 8, rx: 3.6, ry: 3, lobes: 5 },
  { cx: 17, cy: 5, rx: 3, ry: 2.4, lobes: 5 },
];

function scaleCard(k, ox) {
  for (const { cx, cy, rx, ry, lobes, hatching } of SCALES) {
    k.blob(ox + cx, cy, rx, ry, 'leaf', { bump: 0.25, lobes, hatching, width: OUTLINE_WIDTH - 2 });
  }
}

/** A palmate leaf: five pointed lobes fanned from the stalk's top, a vein up each. */
const PALM = {
  centre: [16, 20],
  angles: [-172, -130, -90, -50, -8],
  reach: [13, 14, 14, 14, 13],
};

function palmateCard(k, ox) {
  const cx = ox + PALM.centre[0];
  const cy = PALM.centre[1];
  const rad = PALM.angles.map((d) => (d * Math.PI) / 180);
  const pts = [];
  rad.forEach((a, i) => {
    if (i > 0) {
      const mid = (a + rad[i - 1]) / 2;
      pts.push([cx + Math.cos(mid) * 5, cy + Math.sin(mid) * 5]);
    }
    pts.push([cx + Math.cos(a) * PALM.reach[i], cy + Math.sin(a) * PALM.reach[i]]);
  });
  pts.push([cx + 3, cy + 4], [cx, cy + 5], [cx - 3, cy + 4]);
  k.shape(pts, 'leaf', { width: OUTLINE_WIDTH - 2, wear: false });
  rad.forEach((a, i) => {
    const r = PALM.reach[i] * 0.6;
    k.line(
      [
        [cx, cy],
        [cx + Math.cos(a) * r, cy + Math.sin(a) * r],
      ],
      MARK_WIDTH - 1,
    );
  });
  k.line(
    [
      [cx, cy],
      [cx, 30],
    ],
    MARK_WIDTH,
  );
}

/** Needle fascicle: needles fanned out of a small sheath, drawn as pen lines; the angles are degrees off vertical. */
const NEEDLES = [-22, -11, 0, 11, 22];

function needleCard(k, ox) {
  const bx = ox + 16;
  for (const deg of NEEDLES) {
    const a = (deg * Math.PI) / 180;
    const len = 25 - Math.abs(deg) * 0.12;
    const tip = [bx + Math.sin(a) * len, 27 - Math.cos(a) * len];
    k.line(
      [[bx, 27], [(bx + tip[0]) / 2 + Math.sign(deg) * 0.6, (27 + tip[1]) / 2], tip],
      MARK_WIDTH,
    );
  }
  k.blob(bx, 28.5, 3, 1.8, 'leaf', { width: OUTLINE_WIDTH - 3 });
}

function leafCards() {
  const page = createPage(CARD * CARDS, CARD, { seed: SEEDS.leafCards });
  const { k } = page;
  scaleCard(k, 0);
  palmateCard(k, CARD);
  needleCard(k, 2 * CARD);
  return finishCutOut(page);
}

/** Bark grain: long wobbling lines down the texture (along the tube), at these x positions. */
const GRAIN = [
  { x: 3, sway: 0.8 },
  { x: 11, sway: -1 },
  { x: 19, sway: 0.7 },
  { x: 27, sway: -0.8 },
];

/** Short splits between the grain lines: x, top y, length. */
const SPLITS = [
  [7, 4, 6],
  [15, 18, 7],
  [23, 8, 5],
  [30.5, 22, 6],
];

/** Patches of hatching in the bark's furrows. */
const FURROWS = [
  [
    [13, 5],
    [17.5, 5],
    [17.5, 12],
    [13, 12],
  ],
  [
    [21, 20],
    [25.5, 20],
    [25.5, 27],
    [21, 27],
  ],
];

function bark() {
  const page = createPage(SIZE, SIZE, { seed: SEEDS.bark });
  const { k } = page;
  k.box(-1, -1, SIZE + 2, SIZE + 2, 'bark', { edges: false });
  for (const { x, sway } of GRAIN) {
    k.line(
      [
        [x, -2],
        [x + sway, 8],
        [x - sway, 16],
        [x + sway, 24],
        [x, SIZE + 2],
      ],
      OUTLINE_WIDTH - 2,
    );
  }
  for (const [x, y, h] of SPLITS) {
    k.line(
      [
        [x, y],
        [x + 0.3, y + h],
      ],
      MARK_WIDTH,
    );
  }
  for (const furrow of FURROWS) k.hatchIn(furrow, HATCH);
  return finish(page);
}

/**
 * The slab and its shadow, logical px. `src/viewer/ground.ts` derives these
 * from the pot's geometry and the light (`groundShadowPx`), and its test pins
 * them to this table: the slab's radius `GROUND_DISC_PX` in a page
 * `GROUND_TEXTURE_SIZE` square, the pool centred where the pot's mid-height
 * falls away from the light.
 */
const GROUND = {
  size: 64,
  disc: 29,
  shadow: { cx: 31.66, cy: 34.36, r: 20.51 },
};

function ground() {
  const { size, disc, shadow } = GROUND;
  const page = createPage(size, size, { seed: SEEDS.ground });
  const { k } = page;
  k.blob(size / 2, size / 2, disc, disc, 'floor');
  k.groundShadow(shadow.cx, shadow.cy, shadow.r, shadow.r);
  return finishCutOut(page);
}

/** The backdrop: one grain period square, washed all over in the surround wash. */
const BACKDROP = { size: 64, oversize: 16 };

function backdrop() {
  const { size, oversize } = BACKDROP;
  const page = createPage(size, size, { seed: SEEDS.backdrop, origin: [0, 0] });
  page.k.box(-oversize, -oversize, size + 2 * oversize, size + 2 * oversize, 'surroundWash', {
    edges: false,
    wear: false,
  });
  return finish(page);
}

for (const [name, draw] of [
  ['leafCards', leafCards],
  ['bark', bark],
  ['ground', ground],
  ['backdrop', backdrop],
]) {
  const canvas = draw();
  writePng(join(OUT, `${name}.png`), canvas);
  console.log(`src/viewer/${name}.png  ${String(canvas.width)}x${String(canvas.height)}`);
}
