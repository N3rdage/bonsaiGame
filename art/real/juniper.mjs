/* eslint-disable no-console -- reports each texture `npm run art:real` writes. */
// The 3D viewer's Real finish textures for junipers, maples and pines, generated
// rather than drawn, written beside the viewer that imports them:
//   src/viewer/realBark.png       stringy, peeling juniper bark: long fibrous
//                                 strips along the grain, dark crevices between
//                                 them, light peeling edges
//   src/viewer/realBarkNormal.png the tangent-space normal map of the same
//                                 height field
//   src/viewer/realMapleBark.png  smooth, fine-grained maple bark: faint
//                                 streaks along the grain, short lenticel marks
//                                 across it, lighter and darker patches
//   src/viewer/realMapleBarkNormal.png its normal map, gentler than the juniper's
//   src/viewer/realPineBark.png   plated, craggy pine bark: staggered plates, long
//                                 down the grain, with dark fissures between them
//   src/viewer/realPineBarkNormal.png its normal map
//   src/viewer/realLeafCards.png  the leaf atlas (scale, palmate, needle slots
//                                 side by side, as `leafCards.png`): the
//                                 juniper's whipcord in the scale slot (tight
//                                 bunches of short cords of tiny scales, each
//                                 curling back toward its bunch), six bundles of
//                                 long, hair-thin needles fanning from a short
//                                 sheath in the needle slot, and small maple
//                                 leaves in the palmate slot (five pointed lobes
//                                 each, on thin petioles, three to a half card,
//                                 clear of the middle column), crisp alpha
//   src/viewer/realGround.png     the round slab the pot stands on, cut out as
//                                 `ground.png` is, wood with a soft contact
//                                 shadow under the pot
//   src/viewer/realBackdrop.png   the surround: soft studio neutral, tiling
//                                 seamlessly, the mean colour of `backdrop.png`
//   src/viewer/realPot.png        the pot atlas, in quarters: the soil (crumbly warm
//                                 brown earth with pale grit, an inscribed circle),
//                                 fired clay (fine grain, gentle mottle) and glaze
//                                 (near uniform, in both top quarters); the clay
//                                 and glaze near white
//   src/viewer/realPotRoughness.png the same layout as roughness (G channel): clay
//                                 about 0.9, soil 1, glaze about 0.25
// Bark is near neutral and bright (mean about 0.8 of white, the maple's 0.62, the pine's 0.55, a faint warm cast)
// and the leaf cards a darker 0.5, shaded along each cord or leaf: the viewer tints
// them with each species' vertex colours.
// The bark runs its grain down the texture's v axis, the axis along a tube
// (`treeMesh.ts`). Everything is seeded: a rerun reproduces the PNGs byte for byte.

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { writePng } from '../inked/canvas.mjs';
import { seeded } from '../inked/seeded.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'viewer');

/** One seed per texture, so adding a texture never moves another's. */
const SEEDS = {
  bark: 0x4a1d,
  ground: 0x2be7,
  backdrop: 0x58f0,
  soil: 0x3c75,
  pot: 0x7a21,
  mapleBark: 0x6e0b,
  mapleLeaves: 0x1f9d,
  juniperCords: 0x2d4b,
  pineBark: 0x5c13,
  pineNeedles: 0x37a9,
};

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const byte = (v) => Math.round(clamp(v) * 255);
/** A faint warm cast on a neutral value, per channel. */
const WARM = [1, 0.978, 0.935];

/**
 * Periodic value noise on a `fx` by `fy` lattice over the unit square: it
 * repeats every 1 in u and v, so anything built from it tiles seamlessly.
 */
function noise(rand, fx, fy) {
  const lattice = Array.from({ length: fx * fy }, () => rand());
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * fx;
    const y = (((v % 1) + 1) % 1) * fy;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = fade(x - x0);
    const ty = fade(y - y0);
    const at = (i, j) => lattice[(j % fy) * fx + (i % fx)];
    const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
    const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
    return top * (1 - ty) + bottom * ty;
  };
}

/** A field sampled on a `size` square grid, `f(u, v)` at each texel's centre. */
function sample(size, f) {
  const field = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) field[y * size + x] = f((x + 0.5) / size, (y + 0.5) / size);
  }
  return field;
}

/** Scales `values` in place so their mean is `mean`, then clips to 1; repeated, since the clip lowers the mean. */
function setMean(values, mean) {
  for (let pass = 0; pass < 4; pass += 1) {
    let sum = 0;
    for (const v of values) sum += v;
    const k = mean / (sum / values.length);
    for (let i = 0; i < values.length; i += 1) values[i] = Math.min(1, values[i] * k);
  }
}

/** An RGBA canvas from a luminance field and an optional alpha field, with the warm cast. */
function toCanvas(size, lum, alpha) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    for (let c = 0; c < 3; c += 1) data[i * 4 + c] = byte(lum[i] * WARM[c]);
    data[i * 4 + 3] = alpha ? byte(alpha[i]) : 255;
  }
  return { width: size, height: size, data };
}

// ---------------------------------------------------------------------------
// Bark

const BARK_SIZE = 256;

/**
 * The bark's height field in [0, 1] and its albedo luminance. Strips are the
 * ridges of noise stretched along v: many cells around the tube (u), few
 * along it. A second, slower noise breaks each strip into lengths whose
 * ends curl up as light peeling edges.
 */
function bark() {
  const rand = seeded(SEEDS.bark);
  const strips = noise(rand, 20, 2);
  const strips1 = noise(rand, 41, 3);
  const strips2 = noise(rand, 30, 3);
  const fibres = noise(rand, 90, 5);
  const breaks = noise(rand, 5, 11);
  const sway = noise(rand, 3, 2);
  const mottle = noise(rand, 6, 6);

  const ridge = (n) => 1 - Math.abs(2 * n - 1);
  const height = new Float32Array(BARK_SIZE * BARK_SIZE);
  const lum = new Float32Array(BARK_SIZE * BARK_SIZE);
  for (let y = 0; y < BARK_SIZE; y += 1) {
    for (let x = 0; x < BARK_SIZE; x += 1) {
      const u =
        (x + 0.5) / BARK_SIZE + 0.04 * (sway((x + 0.5) / BARK_SIZE, (y + 0.5) / BARK_SIZE) - 0.5);
      const v = (y + 0.5) / BARK_SIZE;
      const r1 = ridge(0.6 * strips(u, v) + 0.4 * strips1(u, v));
      const r2 = ridge(strips2(u, v));
      const f = fibres(u, v);
      const peel = 0.5 + 0.5 * smooth(0.35, 0.75, breaks(u, v));
      // The strip's body, domed between its two crevices, with finer strands on it.
      const body = smooth(0.0, 0.3, r1) * (0.62 + 0.38 * r2);
      const h = clamp(0.2 + 0.62 * body * (0.55 + 0.45 * peel) + 0.18 * f * body);
      height[y * BARK_SIZE + x] = h;
      const crevice = 0.3 + 0.7 * smooth(0.0, 0.22, r1);
      const edge = 0.14 * smooth(0.5, 0.75, r1) * (1 - smooth(0.75, 1, r1)) * peel;
      const strand = 0.9 + 0.2 * f;
      const mot = 0.94 + 0.12 * mottle(u, v);
      lum[y * BARK_SIZE + x] = (0.4 + 0.6 * h + edge) * crevice * strand * mot;
    }
  }
  // Detail spans a fixed band below white, so the mean lands near 0.8 without clipping.
  let top = 0;
  for (const v of lum) top = Math.max(top, v);
  for (let i = 0; i < lum.length; i += 1) lum[i] = 0.2 + 0.8 * (lum[i] / top) ** 1.6;
  setMean(lum, 0.8);
  return { height, albedo: toCanvas(BARK_SIZE, lum) };
}

/** Lenticels on the maple's bark: short, faint marks across the grain. */
const MAPLE_LENTICELS = 70;
/** The maple bark's mean, darker than the juniper's: its pale grey vertex colour would otherwise read near white. */
const MAPLE_BARK_MEAN = 0.62;

/**
 * The maple's height field and albedo luminance: smooth, fine-grained grey
 * bark, nearly flat. Fine, faint streaks run along v, broken into short
 * lengths; lenticels are short, slightly raised marks across the grain (u),
 * a little darker; a gentle, slow mottle gives lighter and darker patches.
 */
function mapleBark() {
  const rand = seeded(SEEDS.mapleBark);
  const streaks = noise(rand, 64, 4);
  const fine = noise(rand, 128, 16);
  const breaks = noise(rand, 16, 24);
  const mottle = noise(rand, 5, 4);
  const patches = noise(rand, 11, 9);
  const marks = Array.from({ length: MAPLE_LENTICELS }, () => ({
    u: rand(),
    v: rand(),
    half: 0.012 + 0.02 * rand(),
    thick: 0.0025 + 0.002 * rand(),
  }));
  /** The shortest way from a to b on the unit circle. */
  const wrap = (d) => d - Math.round(d);
  const height = new Float32Array(BARK_SIZE * BARK_SIZE);
  const lum = new Float32Array(BARK_SIZE * BARK_SIZE);
  for (let y = 0; y < BARK_SIZE; y += 1) {
    for (let x = 0; x < BARK_SIZE; x += 1) {
      const u = (x + 0.5) / BARK_SIZE;
      const v = (y + 0.5) / BARK_SIZE;
      const streak = (streaks(u, v) - 0.5) * smooth(0.3, 0.7, breaks(u, v));
      let lenticel = 0;
      for (const m of marks) {
        const du = wrap(u - m.u) / m.half;
        const dv = wrap(v - m.v) / m.thick;
        lenticel = Math.max(lenticel, clamp(1 - du * du - dv * dv));
      }
      const h = clamp(0.5 + 0.32 * streak + 0.12 * (fine(u, v) - 0.5) + 0.3 * lenticel);
      height[y * BARK_SIZE + x] = h;
      const tone =
        (0.9 + 0.36 * (mottle(u, v) - 0.5) + 0.24 * (patches(u, v) - 0.5)) *
        (1 + 0.38 * streak + 0.1 * (fine(u, v) - 0.5)) *
        (1 - 0.3 * lenticel);
      lum[y * BARK_SIZE + x] = tone;
    }
  }
  setMean(lum, MAPLE_BARK_MEAN);
  return { height, albedo: toCanvas(BARK_SIZE, lum) };
}

/** Plates of the pine's bark: a jittered lattice of this many across and down the tile, so a plate is longer down the grain than across. */
const PINE_PLATES_ACROSS = 7;
const PINE_PLATES_DOWN = 8;
/** The pine bark's mean: dark, between the maple's and the juniper's, as its red-brown vertex colour is already deep. */
const PINE_BARK_MEAN = 0.55;

/**
 * The pine's height field and albedo luminance: plated, craggy bark. A
 * periodic jittered lattice of plates, each longer down the grain (v) than across; the
 * height rises from a deep fissure along the plates' meeting lines to a
 * rounded, rough top, each plate at its own level, and the albedo is darkest in
 * the fissures and lighter on the plates' raised tops, with a slow mottle and
 * fine grit.
 */
function pineBark() {
  const rand = seeded(SEEDS.pineBark);
  const centres = [];
  for (let j = 0; j < PINE_PLATES_DOWN; j += 1) {
    for (let i = 0; i < PINE_PLATES_ACROSS; i += 1) {
      // Alternate rows sit half a plate over, so plates stagger like scales.
      const stagger = j % 2 === 0 ? 0 : 0.5;
      centres.push({
        u: (i + stagger + 0.2 + 0.6 * rand()) / PINE_PLATES_ACROSS,
        v: (j + 0.2 + 0.6 * rand()) / PINE_PLATES_DOWN,
        level: rand(),
      });
    }
  }
  const mottle = noise(rand, 4, 3);
  const grit = noise(rand, 96, 48);
  const rough = noise(rand, 24, 12);
  const warpU = noise(rand, 6, 6);
  const warpV = noise(rand, 7, 5);
  const wrap = (d) => d - Math.round(d);
  const height = new Float32Array(BARK_SIZE * BARK_SIZE);
  const lum = new Float32Array(BARK_SIZE * BARK_SIZE);
  for (let y = 0; y < BARK_SIZE; y += 1) {
    for (let x = 0; x < BARK_SIZE; x += 1) {
      const u0 = (x + 0.5) / BARK_SIZE;
      const v0 = (y + 0.5) / BARK_SIZE;
      // The plates are found through a slow wobble, so their edges are ragged, not straight.
      const u = u0 + 0.025 * (warpU(u0, v0) - 0.5);
      const v = v0 + 0.03 * (warpV(u0, v0) - 0.5);
      let nearest = Infinity;
      let second = Infinity;
      let level = 0;
      for (const c of centres) {
        const du = wrap(u - c.u) * PINE_PLATES_ACROSS;
        const dv = wrap(v - c.v) * PINE_PLATES_DOWN * 0.4;
        const d = Math.hypot(du, dv);
        if (d < nearest) {
          second = nearest;
          nearest = d;
          level = c.level;
        } else if (d < second) {
          second = d;
        }
      }
      // 0 on the meeting line between two plates, up to 1 well inside one.
      const top = smooth(0.02, 0.4, second - nearest);
      const h = clamp(0.1 + 0.55 * top + 0.12 * level * top + 0.22 * (rough(u0, v0) - 0.5) * top);
      height[y * BARK_SIZE + x] = h;
      lum[y * BARK_SIZE + x] =
        (0.4 + 0.6 * top) *
        (0.8 + 0.4 * level) *
        (0.9 + 0.3 * (mottle(u0, v0) - 0.5)) *
        (1 + 0.3 * (grit(u0, v0) - 0.5));
    }
  }
  setMean(lum, PINE_BARK_MEAN);
  return { height, albedo: toCanvas(BARK_SIZE, lum) };
}

/** A tangent-space normal map of `height`, wrapping at the edges, +Y up in v as three.js reads it. */
function normalMap(size, height, strength) {
  const data = new Uint8ClampedArray(size * size * 4);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = ((at(x + 1, y) - at(x - 1, y)) / 2) * strength;
      // Image rows run down while v runs up.
      const dy = ((at(x, y - 1) - at(x, y + 1)) / 2) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((-dx / len) * 127.5 + 127.5);
      data[i + 1] = Math.round((-dy / len) * 127.5 + 127.5);
      data[i + 2] = Math.round((1 / len) * 127.5 + 127.5);
      data[i + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

// ---------------------------------------------------------------------------
// Foliage

const CARD = 128;
/** The leaf cards' mean luminance over their covered texels: a deep green once tinted. */
const LEAF_MEAN = 0.5;
const CARDS = 3;
const SS = 4;

/** The juniper's (scale) slot: bunches of short cords, each bunch from one point, every cord curling as it goes. */
const BUNCHES = 8;
const CORDS_PER_BUNCH = 5;

/**
 * The juniper's whipcord card, a card square: `BUNCHES` tight bunches of
 * `CORDS_PER_BUNCH` short cords, each a narrow rope of tiny overlapping scales
 * that thins to its tip and forks once or twice. A bunch fans from one point
 * and every cord curls back toward it, its forks curling the same way, so no
 * cord runs long and straight. Scales are domed and lit from the top left, dark
 * at their rims and where one tucks under the next, drawn base to tip so the
 * tip scales lie over the ones behind; a cord is darker at its foot than at its
 * lit tip.
 */
function sprayCard(rand) {
  const side = CARD * SS;
  const lum = new Float32Array(side * side);
  const cover = new Uint8Array(side * side);

  const light = { x: -0.6, y: -0.8 };
  /** One scale lobe: an ellipse `rx` along `angle` and `ry` across, centred (cx, cy), in card px. */
  const lobe = (cx, cy, angle, rx, ry, shade = 1) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const reach = Math.max(rx, ry) * SS + 2;
    const px = cx * SS;
    const py = cy * SS;
    // Lit toward the card's top and the spray's tips, shaded toward its base and stem.
    const tone =
      (0.9 + 0.2 * rand()) * (0.62 + 0.38 * smooth(CARD * 0.95, CARD * 0.05, cy)) * shade;
    for (let y = Math.max(0, Math.floor(py - reach)); y < Math.min(side, py + reach); y += 1) {
      for (let x = Math.max(0, Math.floor(px - reach)); x < Math.min(side, px + reach); x += 1) {
        const dx = (x + 0.5 - px) / SS;
        const dy = (y + 0.5 - py) / SS;
        const lx = (dx * cos + dy * sin) / rx;
        const ly = (-dx * sin + dy * cos) / ry;
        // A pointed tip: the lobe narrows toward +lx.
        const d2 = lx * lx + ly * ly * (1 + 0.6 * clamp(lx, 0, 1));
        if (d2 >= 1) continue;
        const dome = Math.sqrt(1 - d2);
        const nx = (lx * cos - ly * sin) * rx;
        const ny = (lx * sin + ly * cos) * ry;
        const facing = (nx * light.x + ny * light.y) / Math.hypot(rx, ry);
        const rim = 0.55 + 0.45 * smooth(0, 0.55, dome);
        const tucked = 0.55 + 0.45 * smooth(-0.9, 0.3, lx);
        lum[y * side + x] = tone * (0.55 + 0.3 * dome + 0.22 * facing) * rim * tucked;
        cover[y * side + x] = 1;
      }
    }
  };
  const STEP = 1.1;
  /**
   * A cord from (x, y) heading `angle`, `length` long, curling by `bend` per
   * step: a rope of small scales either side of its line in turn, `width`
   * across at its foot and thinning to its tip, forking once or twice.
   */
  const cord = (x, y, angle, length, bend, width, shade, depth) => {
    const steps = [];
    let a = angle;
    for (let s = 0; s * STEP < length; s += 1) {
      steps.push({ x, y, a, t: (s * STEP) / length });
      x += Math.cos(a) * STEP;
      y += Math.sin(a) * STEP;
      a += bend + (rand() - 0.5) * 0.1;
    }
    steps.forEach((p, i) => {
      const w = width * (1 - 0.45 * p.t);
      const sign = i % 2 === 0 ? 1 : -1;
      const off = w * 0.22;
      lobe(
        p.x + Math.cos(p.a + (sign * Math.PI) / 2) * off,
        p.y + Math.sin(p.a + (sign * Math.PI) / 2) * off,
        p.a + sign * 0.35,
        w * 0.75,
        w * 0.42,
        shade * (0.86 + 0.14 * p.t),
      );
    });
    if (depth >= 2) return;
    const forks = depth === 0 ? 2 + Math.floor(rand() * 2) : 1 + (rand() < 0.4 ? 1 : 0);
    let side = rand() < 0.5 ? -1 : 1;
    for (let f = 0; f < forks; f += 1) {
      const p = steps[Math.floor(steps.length * (0.2 + 0.5 * rand()))];
      if (!p) continue;
      side = -side;
      const turn = side * (0.4 + 0.4 * rand());
      const reach = length * (1 - p.t) * (0.6 + 0.4 * rand());
      if (reach < 6) continue;
      cord(
        p.x,
        p.y,
        p.a + turn,
        reach,
        // A cord's forks curl the way it does, a little tighter.
        bend * 1.15,
        width * (1 - 0.45 * p.t) * 0.85,
        shade,
        depth + 1,
      );
    }
  };
  for (let b = 0; b < BUNCHES; b += 1) {
    const at = (b + 0.15 + 0.7 * rand()) / BUNCHES;
    const bx = CARD * (0.08 + 0.84 * at);
    const by = CARD * (0.35 + 0.6 * ((b * 0.618 + 0.5 * rand()) % 1));
    const heading = -Math.PI / 2 + (at - 0.5) * 1.2 + (rand() - 0.5) * 0.6;
    for (let k = 0; k < CORDS_PER_BUNCH; k += 1) {
      const fan = (k / (CORDS_PER_BUNCH - 1) - 0.5) * 1.3 + (rand() - 0.5) * 0.3;
      // Each cord curls back toward the bunch it fans out of, so a bunch reads as a loose fist.
      const curl = (fan >= 0 ? -1 : 1) * (0.07 + 0.05 * rand());
      cord(
        bx + (rand() - 0.5) * 5,
        by + (rand() - 0.5) * 5,
        heading + fan,
        CARD * (0.17 + 0.1 * rand()),
        curl,
        3 + 0.6 * rand(),
        0.85 + 0.15 * rand(),
        1,
      );
    }
  }

  return downsample(lum, cover);
}

/**
 * Down to card size from `SS` samples a texel: the colour of the covered
 * samples (-1 where none is), the coverage as a steep alpha.
 */
function downsample(lum, cover) {
  const side = CARD * SS;
  const out = new Float32Array(CARD * CARD);
  const alpha = new Float32Array(CARD * CARD);
  for (let y = 0; y < CARD; y += 1) {
    for (let x = 0; x < CARD; x += 1) {
      let sum = 0;
      let n = 0;
      for (let j = 0; j < SS; j += 1) {
        for (let i = 0; i < SS; i += 1) {
          const k = (y * SS + j) * side + x * SS + i;
          if (cover[k]) {
            sum += lum[k];
            n += 1;
          }
        }
      }
      out[y * CARD + x] = n > 0 ? sum / n : -1;
      alpha[y * CARD + x] = clamp((n / (SS * SS) - 0.5) * 4 + 0.5);
    }
  }
  return { lum: out, alpha };
}

/** Maple leaves on one card, in each half of it: the tuft folds its cards down the middle, between the halves. */
const MAPLE_LEAVES_PER_HALF = 3;
/** The clear column down the card's middle, in card px either side of it, where the fold runs. */
const MAPLE_FOLD_GAP = 4;
/** Each lobe's length as a share of the leaf's: the middle one longest, the outer pair shortest. */
const MAPLE_LOBES = [0.62, 0.86, 1, 0.86, 0.62];
/** The angle between neighbouring lobes, in radians. */
const MAPLE_LOBE_SPREAD = 0.78;

/**
 * Small Japanese maple leaves, a card square: `MAPLE_LEAVES_PER_HALF` in each
 * half, each at its own angle and size with open air between them, and none
 * across the middle column, where a tuft card folds. A leaf is five separate
 * pointed, finely toothed lobes cut nearly to its centre, on a thin petiole
 * that runs down toward the card's foot. Each lobe is folded a little along
 * its midrib, one side lit from the top left, and darker toward the stem, with
 * a faint midrib and a vein or two either side. Leaves differ a little in
 * tone; the vertex colour gives them their hue.
 */
function mapleCard(rand) {
  const side = CARD * SS;
  const lum = new Float32Array(side * side);
  const cover = new Uint8Array(side * side);
  /** Writes `tone(x, y)` (card px) where `inside(x, y)` holds, within the box around (cx, cy) of half-size `reach`. */
  const paint = (cx, cy, reach, inside, tone) => {
    for (
      let y = Math.max(0, Math.floor((cy - reach) * SS));
      y < Math.min(side, (cy + reach) * SS);
      y += 1
    ) {
      for (
        let x = Math.max(0, Math.floor((cx - reach) * SS));
        x < Math.min(side, (cx + reach) * SS);
        x += 1
      ) {
        const px = (x + 0.5) / SS;
        const py = (y + 0.5) / SS;
        if (!inside(px, py)) continue;
        lum[y * side + x] = tone(px, py);
        cover[y * side + x] = 1;
      }
    }
  };

  const placed = [];
  for (let half = 0; half < 2; half += 1) {
    const x0 = half === 0 ? 4 : CARD / 2 + MAPLE_FOLD_GAP;
    const x1 = half === 0 ? CARD / 2 - MAPLE_FOLD_GAP : CARD - 4;
    let leaves = 0;
    for (let attempt = 0; attempt < 400 && leaves < MAPLE_LEAVES_PER_HALF; attempt += 1) {
      const size = CARD * (0.14 + 0.06 * rand());
      const cx = x0 + 0.85 * size + rand() * (x1 - x0 - 1.7 * size);
      const cy = size + rand() * (CARD * 0.86 - size);
      // Lobes point up, each leaf turned its own way.
      const angle = -Math.PI / 2 + (rand() - 0.5) * 1.3;
      if (placed.some((p) => Math.hypot(p.cx - cx, p.cy - cy) < (p.size + size) * 0.9)) continue;
      placed.push({ cx, cy, size, angle, tone: 0.86 + 0.24 * rand() });
      leaves += 1;
    }
  }

  const light = { x: -0.6, y: -0.8 };
  for (const leaf of placed) {
    const { cx, cy, size, angle, tone } = leaf;
    // The petiole: a thin, slightly curved stalk from the leaf's centre down toward the card's foot.
    const stalk = size * (0.7 + 0.4 * rand());
    const lean = (rand() - 0.5) * 0.6;
    const dir = { x: -Math.cos(angle) + lean, y: -Math.sin(angle) };
    const dirLen = Math.hypot(dir.x, dir.y);
    for (let s = 0; s <= stalk; s += 0.25) {
      const t = s / stalk;
      const sx = cx + (dir.x / dirLen) * s + 0.08 * stalk * t * t * Math.sign(lean);
      const sy = cy + (dir.y / dirLen) * s;
      const r = 0.75 - 0.2 * t;
      paint(
        sx,
        sy,
        1,
        (x, y) => Math.hypot(x - sx, y - sy) < r,
        () => 0.34 * tone,
      );
    }
    MAPLE_LOBES.forEach((share, k) => {
      const a = angle + (k - 2) * MAPLE_LOBE_SPREAD + (rand() - 0.5) * 0.12;
      const length = size * share * (0.92 + 0.16 * rand());
      const width = length * 0.32;
      const along = { x: Math.cos(a), y: Math.sin(a) };
      const teeth = 5 + 2 * rand();
      /** The lobe's half-width at a share `f` of its length: narrow at the centre, widest a third out, pointed at the tip, toothed. */
      const halfWidth = (f) =>
        width *
        1.6 *
        Math.sqrt(clamp(f + 0.04)) *
        (1 - f) ** 1.15 *
        (1 + 0.09 * Math.sin(f * teeth * 2 * Math.PI));
      const local = (x, y) => {
        const dx = x - cx;
        const dy = y - cy;
        return { a: dx * along.x + dy * along.y, b: -dx * along.y + dy * along.x };
      };
      paint(
        cx,
        cy,
        length + 1,
        (x, y) => {
          const { a: l, b } = local(x, y);
          return l > -0.5 && l < length && Math.abs(b) < halfWidth(clamp(l / length));
        },
        (x, y) => {
          const { a: l, b } = local(x, y);
          const f = clamp(l / length);
          const across = b / Math.max(0.3, halfWidth(f));
          // The lobe's two halves face a little apart about the midrib: one toward the light.
          const facing = Math.sign(b) * (-along.y * light.x + along.x * light.y);
          const fold = 1 + 0.1 * facing * Math.abs(across);
          const stem = 0.72 + 0.28 * smooth(0, 0.55, f);
          const midrib = Math.abs(b) < 0.35 ? 0.82 : 1;
          const vein =
            Math.abs(Math.abs(b) - (l - length * 0.25) * 0.55) < 0.25 && f > 0.25 ? 0.9 : 1;
          const rim = 0.9 + 0.1 * smooth(1, 0.7, Math.abs(across));
          return tone * fold * stem * midrib * vein * rim;
        },
      );
    });
  }
  return downsample(lum, cover);
}

/** The pine card's bundles: a grid of this many columns and rows, each cell one bundle standing on its foot, the fold's column through its middle. */
const PINE_COLUMNS = 3;
const PINE_ROWS = 2;
const PINE_NEEDLES = 6;
/** A bundle's needles: how long they run, as a share of the cell's height, and how far the outer ones fan, in radians. */
const PINE_NEEDLE_LENGTH = 0.9;
const PINE_FAN = 0.34;

/**
 * Pine needle bundles on one card, a card square: `PINE_COLUMNS` by
 * `PINE_ROWS` cells, each holding one bundle, `PINE_NEEDLES` long, straight,
 * hair-thin needles fanning from a short dark sheath at the cell's foot and
 * bending a little, each at its own length and curve, tapering to a point. A
 * needle is lit along one edge and darker toward the sheath, so the bundle
 * reads as separate needles with air between them, nowhere a flat sheet.
 */
function needleCard(rand) {
  const side = CARD * SS;
  const lum = new Float32Array(side * side);
  const cover = new Uint8Array(side * side);
  const cellW = CARD / PINE_COLUMNS;
  const cellH = CARD / PINE_ROWS;
  /** A disc of radius `r` (card px) at (cx, cy), shaded `tone(dx)` by its offset across. */
  const disc = (cx, cy, r, tone) => {
    const reach = Math.ceil(r * SS) + 1;
    const px = Math.floor(cx * SS);
    const py = Math.floor(cy * SS);
    for (let y = Math.max(0, py - reach); y < Math.min(side, py + reach); y += 1) {
      for (let x = Math.max(0, px - reach); x < Math.min(side, px + reach); x += 1) {
        const dx = (x + 0.5) / SS - cx;
        const dy = (y + 0.5) / SS - cy;
        if (dx * dx + dy * dy > r * r) continue;
        lum[y * side + x] = tone(dx / r);
        cover[y * side + x] = 1;
      }
    }
  };
  for (let row = 0; row < PINE_ROWS; row += 1) {
    for (let col = 0; col < PINE_COLUMNS; col += 1) {
      const bx = (col + 0.5) * cellW;
      const by = (row + 1) * cellH - 2;
      const length = cellH * PINE_NEEDLE_LENGTH;
      for (let n = 0; n < PINE_NEEDLES; n += 1) {
        const fan = (n / (PINE_NEEDLES - 1) - 0.5) * 2 * PINE_FAN + (rand() - 0.5) * 0.06;
        const bend = (rand() - 0.5) * 0.18;
        const reach = length * (0.8 + 0.2 * rand());
        const shade = 0.85 + 0.15 * rand();
        let x = bx;
        let y = by;
        for (let s = 0; s * 0.5 < reach; s += 1) {
          const t = (s * 0.5) / reach;
          const a = fan + bend * t;
          x += Math.sin(a) * 0.5;
          y -= Math.cos(a) * 0.5;
          const r = 0.6 + 0.6 * (1 - t);
          disc(x, y, r, (dx) => shade * (0.45 + 0.55 * t) * (0.75 - 0.25 * dx));
        }
      }
      for (let s = 0; s < 6; s += 1) disc(bx, by - s * 0.5, 1.5, () => 0.28);
    }
  }
  return downsample(lum, cover);
}

/** `card`'s luminance scaled so its covered texels average `LEAF_MEAN`, as atlas bytes for one slot's column `x` of row `y`. */
function cardSampler({ lum, alpha }) {
  const colour = Float32Array.from(lum, (v) => Math.max(v, 0));
  let sum = 0;
  let count = 0;
  for (let i = 0; i < colour.length; i += 1) {
    if (alpha[i] > 0.5) {
      sum += colour[i];
      count += 1;
    }
  }
  const k = LEAF_MEAN / (sum / count);
  return (x, y) => {
    const src = y * CARD + x;
    // Transparent texels carry the card's mean colour, so mipmaps do not fringe dark.
    return [lum[src] < 0 ? LEAF_MEAN : Math.min(1, colour[src] * k), alpha[src]];
  };
}

/**
 * The leaf atlas, near neutral: the juniper's whipcord in the scale slot, the
 * maple's leaves in the palmate slot and the pine's needle bundles in the
 * needle slot, each card scaled to the same mean.
 */
function leafCards() {
  const cords = cardSampler(sprayCard(seeded(SEEDS.juniperCords)));
  const maple = cardSampler(mapleCard(seeded(SEEDS.mapleLeaves)));
  const needles = cardSampler(needleCard(seeded(SEEDS.pineNeedles)));
  const slots = [cords, maple, needles];
  const width = CARD * CARDS;
  const data = new Uint8ClampedArray(width * CARD * 4);
  for (let y = 0; y < CARD; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [v, a] = slots[Math.floor(x / CARD)](x % CARD, y);
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) data[i + c] = byte(v * WARM[c]);
      data[i + 3] = byte(a);
    }
  }
  return { width, height: CARD, data };
}

// ---------------------------------------------------------------------------
// Slab and backdrop

/** The slab and its shadow in art px, `GROUND_*` and the Inked `GROUND` table of `art/inked/viewer.mjs`, at four art px per logical px. */
const SLAB = { size: 256, disc: 116, shadow: { cx: 126.64, cy: 137.44, r: 82.04 } };

/** A walnut slab cut out as a disc, its grain running across, with the pot's soft shadow on it. */
function ground() {
  const rand = seeded(SEEDS.ground);
  const { size, disc, shadow } = SLAB;
  const grain = noise(rand, 3, 24);
  const fine = noise(rand, 6, 90);
  const cloud = noise(rand, 4, 4);
  const lum = new Float32Array(size * size);
  const alpha = new Float32Array(size * size);
  const wood = [0.5, 0.36, 0.25];
  const data = new Uint8ClampedArray(size * size * 4);
  const mid = size / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const r = Math.hypot(x + 0.5 - mid, y + 0.5 - mid);
      const stripe = 0.5 + 0.5 * Math.sin(v * 70 + 6 * grain(u, v));
      let tone = 0.74 + 0.18 * grain(u, v) + 0.1 * stripe * fine(u, v) + 0.08 * cloud(u, v);
      // A rounded edge: a lit bevel, then a dark undercut at the rim.
      tone *= 1 + 0.16 * smooth(disc - 9, disc - 3, r) - 0.3 * smooth(disc - 3, disc, r);
      // The pot's shadow: a wide soft pool and a darker core where it sits.
      const away = Math.hypot(x + 0.5 - shadow.cx, y + 0.5 - shadow.cy) / shadow.r;
      tone *= 1 - 0.38 * (1 - smooth(0.35, 1.05, away)) - 0.12 * (1 - smooth(0, 0.6, away));
      lum[y * size + x] = tone;
      alpha[y * size + x] = clamp(disc + 0.5 - r);
    }
  }
  for (let i = 0; i < size * size; i += 1) {
    for (let c = 0; c < 3; c += 1) data[i * 4 + c] = byte(lum[i] * wood[c] * 1.4);
    data[i * 4 + 3] = alpha[i] > 0.5 ? 255 : 0;
  }
  return { width: size, height: size, data };
}

/**
 * The pot's soil, mapped onto the soil disc as a circle inscribed in its
 * square region of the pot atlas (`potGeometry.ts`): crumbly earth, darker
 * clods and pale grit. It multiplies the soil's vertex colour, so it is a warm
 * brown a little under white. Outside the circle it is plain white.
 */
function soil() {
  const rand = seeded(SEEDS.soil);
  const size = POT_REGION;
  const clods = noise(rand, 6, 6);
  const crumb = noise(rand, 24, 24);
  const grain = noise(rand, 64, 64);
  const grit = noise(rand, 48, 48);
  const earth = [1, 0.8, 0.62];
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const outside = Math.hypot(u - 0.5, v - 0.5) > 0.54;
      const speck = smooth(0.82, 0.92, grit(u, v));
      const tone = 0.5 + 0.3 * clods(u, v) + 0.25 * crumb(u, v) + 0.15 * grain(u, v) + 0.3 * speck;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        data[i + c] = outside ? 255 : byte(tone * (speck > 0.5 ? 1 : earth[c]) * 0.85);
      }
      data[i + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

/** A region of the pot atlas, in texels square; the atlas is two by two of them. */
const POT_REGION = 128;

/**
 * The pot atlas and its roughness map, `POT_UV_REGIONS` in
 * `src/viewer/potGeometry.ts` (v up, so image rows run top to bottom as the
 * glaze, then the soil and the clay): the soil bottom left, the clay bottom
 * right, the glaze top left, and the glaze again top right, a region no pot
 * maps. Every pot uv stays `POT_REGION_GUTTER_PX` (4 texels) inside its
 * region, so filtering keeps to that region down to mip level 3 and no surface
 * picks up a neighbour's colour or roughness at viewer sizes. Both maps tile their clay and glaze
 * periodically, so the grain wraps around the pot. The albedo is near white, a
 * neutral that multiplies the pot's vertex colours, so any pot colour works.
 * Clay is a fine matt grain under a gentle low-frequency mottle (about 8%
 * either way) and rough, about 0.9; glaze is nearly uniform, smooth, about
 * 0.25; soil is rough, 1. three.js reads the roughness from the G channel.
 */
function pot() {
  const size = POT_REGION * 2;
  const albedo = new Uint8ClampedArray(size * size * 4).fill(255);
  const roughness = new Uint8ClampedArray(size * size * 4).fill(255);
  /** Fills the region whose top left texel is (x0, y0) with `f(u, v)` as [albedo, roughness]. */
  const fill = (x0, y0, f) => {
    for (let y = 0; y < POT_REGION; y += 1) {
      for (let x = 0; x < POT_REGION; x += 1) {
        const [a, r] = f((x + 0.5) / POT_REGION, (y + 0.5) / POT_REGION);
        const i = ((y0 + y) * size + x0 + x) * 4;
        for (let c = 0; c < 3; c += 1) {
          albedo[i + c] = byte(a);
          roughness[i + c] = byte(r);
        }
      }
    }
  };

  const rand = seeded(SEEDS.pot);
  const mottle = noise(rand, 4, 4);
  const cloud = noise(rand, 12, 12);
  const grain = noise(rand, 64, 64);
  const fleck = noise(rand, 96, 96);
  fill(POT_REGION, POT_REGION, (u, v) => [
    0.93 + 0.14 * (mottle(u, v) - 0.5) + 0.06 * (cloud(u, v) - 0.5) + 0.07 * (grain(u, v) - 0.5),
    0.9 + 0.08 * (fleck(u, v) - 0.5),
  ]);
  const sheen = noise(rand, 3, 3);
  const ripple = noise(rand, 8, 8);
  const glaze = (u, v) => [
    0.97 + 0.04 * (sheen(u, v) - 0.5) + 0.01 * (ripple(u, v) - 0.5),
    0.25 + 0.04 * (ripple(u, v) - 0.5),
  ];
  fill(0, 0, glaze);
  // The unused top right repeats the glaze, so the atlas has no empty region for the smallest mips to blend in.
  fill(POT_REGION, 0, glaze);

  const earth = soil();
  for (let y = 0; y < POT_REGION; y += 1) {
    for (let x = 0; x < POT_REGION; x += 1) {
      const from = (y * POT_REGION + x) * 4;
      const to = ((POT_REGION + y) * size + x) * 4;
      albedo.set(earth.data.subarray(from, from + 4), to);
      // Rough, matt earth.
      roughness.set([255, 255, 255, 255], to);
    }
  }
  return {
    albedo: { width: size, height: size, data: albedo },
    roughness: { width: size, height: size, data: roughness },
  };
}

/** The mean colour of `backdrop.png` (`BACKDROP_MEAN_RGB` in `src/viewer/ground.ts`), which the viewer's tint is built on. */
const BACKDROP_MEAN = [117, 106, 96];

/** Soft studio neutral: broad, gentle tonal drifts and a fine grain, tiling seamlessly, at the Inked backdrop's mean. */
function backdrop() {
  const rand = seeded(SEEDS.backdrop);
  const size = 256;
  const broad = noise(rand, 2, 2);
  const mid = noise(rand, 5, 5);
  const grain = noise(rand, 128, 128);
  const lum = sample(
    size,
    (u, v) => 0.9 + 0.14 * broad(u, v) + 0.06 * mid(u, v) + 0.03 * grain(u, v),
  );
  const data = new Uint8ClampedArray(size * size * 4);
  for (let c = 0; c < 3; c += 1) {
    let sum = 0;
    for (const v of lum) sum += v;
    const k = BACKDROP_MEAN[c] / (sum / lum.length);
    for (let i = 0; i < size * size; i += 1) data[i * 4 + c] = Math.round(lum[i] * k);
  }
  for (let i = 0; i < size * size; i += 1) data[i * 4 + 3] = 255;
  return { width: size, height: size, data };
}

const barkTextures = bark();
const potTextures = pot();
const mapleBarkTextures = mapleBark();
const pineBarkTextures = pineBark();
const files = [
  ['realBark.png', barkTextures.albedo],
  ['realBarkNormal.png', normalMap(BARK_SIZE, barkTextures.height, 7)],
  ['realMapleBark.png', mapleBarkTextures.albedo],
  ['realMapleBarkNormal.png', normalMap(BARK_SIZE, mapleBarkTextures.height, 5)],
  ['realPineBark.png', pineBarkTextures.albedo],
  ['realPineBarkNormal.png', normalMap(BARK_SIZE, pineBarkTextures.height, 6)],
  ['realLeafCards.png', leafCards()],
  ['realGround.png', ground()],
  ['realBackdrop.png', backdrop()],
  ['realPot.png', potTextures.albedo],
  ['realPotRoughness.png', potTextures.roughness],
];
for (const [name, canvas] of files) {
  writePng(join(OUT, name), canvas);
  console.log(`wrote src/viewer/${name} (${String(canvas.width)} x ${String(canvas.height)})`);
}
