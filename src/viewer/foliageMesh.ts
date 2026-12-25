/**
 * Foliage pads as flat textured triangle-list arrays. Pure: no three.js
 * import, so it is unit-tested in Node.
 *
 * Every branch that bears a pad (`branchBearsPad`: a foliage-carrying tip, at
 * any order) has a pad of leaves along its outer half (`branchPoint` from
 * t = 0.5 to t = 1), scattered wider than tall, so the pad follows a bent or
 * wired branch and a clipped branch has a shorter, smaller one. A branch with
 * twigs leaves its foliage to them. A pad's leaf count and size come from its
 * own foliage and its branch's length, never below the tuft the prototype put
 * at a branch tip, and the tree's pads share a leaf budget
 * (`treeLeafBudget`): deeper twigs spread the same leaves over finer pads.
 *
 * The leaf shape and numbers come from `add_foliage_cluster`, `_add_quad_xz`,
 * `_add_quad_yz` and the foliage at the end of `build_branch` in
 * archive/gamemaker/scripts/scr_bonsai_mesh/scr_bonsai_mesh.gml. Each leaf is
 * two crossed quads textured with the species' leaf card and tinted by the
 * species' seasonal colour through the vertex colour; the species' `look`
 * picks the card, stretches the quads (leaf aspect) and scales leaf size and count, all 1 for
 * the juniper, which is the prototype's leaf. The season is an input:
 * nothing here reads a day counter.
 *
 * The Real finish builds each leaf as a tuft instead (`tufts`): the leaf keeps
 * its place and shading normal, but becomes `TUFT_CARDS` narrow cards crossed
 * along their length, each folded into a shallow V and showing its own seeded,
 * possibly mirrored strip of the leaf card's slot, so no card is seen as one
 * flat plane from any side. Vertex colours darken toward the branch's
 * centreline and the pad's underside (`tuftShade`), so a pad has a shadowed
 * inside behind its lit outer twigs. The tuft's randomness comes from a
 * second stream per leaf, so the leaves' places are those of the Inked build.
 * A maple's Real autumn leaves each turn their own shade (`autumnLeafColour`)
 * from a third stream per leaf, which leaves the tufts' shapes as they are.
 */

import type { BonsaiTree, Branch, LeafCard, SpeciesKey, SpeciesLook, Vec3 } from '../sim/types';
import { DISPLAY_SCALE, branchPoint } from '../sim/geometry';
import type { Season } from '../sim/seasons';
import { getSpecies, speciesSeasonalColor } from '../sim/species';
import { branchBearsPad, trunkBranches } from '../sim/tree';
import { TriangleList, unit, type MeshArrays } from './meshArrays';
import type { Rgb } from './potPalette';
import { realCountBoost, realGrowthScale } from './realScale';
import { seededRandom, type SeededRandom } from './seededRandom';

/** Leaves per cluster: floor(base + density * per-density). */
export const LEAF_COUNT_BASE = 4;
export const LEAF_COUNT_PER_DENSITY = 6;
/** Leaf half-size in display units: (base + density * per-density) * DISPLAY_SCALE. */
export const LEAF_SIZE_BASE = 0.008;
export const LEAF_SIZE_PER_DENSITY = 0.006;
/** Horizontal leaf scatter around the branch's centreline; vertical is half this. */
export const LEAF_SPREAD = 0.025 * DISPLAY_SCALE;
/** A pad runs from this fraction of the branch's length out to the tip. */
export const PAD_START = 0.5;
/** Pad leaves per cm of branch length: base + density * per-density, before the species' count scale. */
export const PAD_LEAVES_PER_CM_BASE = 2.5;
export const PAD_LEAVES_PER_CM_PER_DENSITY = 5;
/** No branch carries more leaves than this, however long it grows. */
export const PAD_LEAF_CAP = 120;
/**
 * A pad's foliage at which it is drawn with all its leaves: a seedling's
 * starting foliage, so no pad at or above it changes. Below it the count falls
 * in proportion, to none at 0, so a stripped pad is drawn bare and leafs out
 * again as its foliage regrows.
 */
export const PAD_REGROW_FULL = 0.1;
/** Two crossed quads of two triangles each. */
export const VERTICES_PER_LEAF = 12;
/** Cards in one tuft (Real finish): each leaf becomes this many narrow cards, crossed along their length. */
export const TUFT_CARDS = 2;
/** Vertices of one tuft card: two quads of two triangles, the card folded along its length. */
export const VERTICES_PER_TUFT_CARD = 12;
/** A tuft card's smallest and largest size, as a multiple of `TUFT_SIZE`. */
export const TUFT_SIZE_MIN = 0.8;
export const TUFT_SIZE_MAX = 1.2;
/**
 * A tuft card's half-length at multiple 1, as a fraction of the leaf's
 * half-size, before it is cut to its window. Its half-width is the window's
 * share of the same size, stretched by the leaf aspect, so a card is a narrow
 * strip of the spray, about twice as long as it is wide.
 */
export const TUFT_SIZE = 1.25;
/** A tuft's centre sits within this many leaf half-sizes of the leaf's centre, on every axis. */
export const TUFT_OFFSET = 0.5;
/** A tuft's pitch and roll are drawn from plus or minus this, in degrees; its yaw about vertical from the full turn. */
export const TUFT_TILT_DEG = 40;
/**
 * How far each half of a tuft card folds back from flat, in degrees: the card
 * is a shallow V along its length, so no card is ever seen as one plane.
 */
export const TUFT_FOLD_DEG = 35;
/**
 * The share of the leaf card's slot a tuft card shows across (a narrow strip,
 * from `TUFT_WINDOW_ACROSS_MIN` to `TUFT_WINDOW_ACROSS_MAX`) and down (from
 * `TUFT_WINDOW_DOWN_MIN` to all of it); the card is cut to the same share of
 * its size, so the spray keeps its scale on every card.
 */
export const TUFT_WINDOW_ACROSS_MIN = 0.4;
export const TUFT_WINDOW_ACROSS_MAX = 0.6;
export const TUFT_WINDOW_DOWN_MIN = 0.75;
/**
 * The palmate card shows whole: its maple leaves sit in its two halves, clear
 * of the middle column the card folds along, so each half holds its few small
 * leaves at its own angle and no strip cuts a leaf through. Its cards are
 * drawn at `size` of a strip card's length: a whole card is about twice as
 * wide as a strip, so this keeps the transparent area each one draws down.
 */
export const TUFT_WINDOW_WHOLE: TuftWindow = { acrossMin: 1, acrossMax: 1, downMin: 1, size: 0.85 };
/**
 * The share of a slot a tuft card shows across (from `acrossMin` to
 * `acrossMax`) and down (from `downMin` to all of it), and the card's length
 * as a multiple of `TUFT_SIZE`'s.
 */
export interface TuftWindow {
  readonly acrossMin: number;
  readonly acrossMax: number;
  readonly downMin: number;
  readonly size: number;
}
const TUFT_WINDOW_STRIP: TuftWindow = {
  acrossMin: TUFT_WINDOW_ACROSS_MIN,
  acrossMax: TUFT_WINDOW_ACROSS_MAX,
  downMin: TUFT_WINDOW_DOWN_MIN,
  size: 1,
};
/** Each leaf card's tuft window: a narrow strip of the juniper's spray, the maple's card whole. */
export const TUFT_WINDOWS: Readonly<Record<LeafCard, TuftWindow>> = {
  scale: TUFT_WINDOW_STRIP,
  palmate: TUFT_WINDOW_WHOLE,
  needle: TUFT_WINDOW_STRIP,
};
/**
 * Depth inside a pad: a tuft vertex's colour is scaled from `TUFT_SHADE_INNER`
 * on the branch's centreline up to 1 at the edge of the leaf scatter
 * (`LEAF_SPREAD` across, half that up and down), and below the centreline it
 * loses up to `TUFT_SHADE_UNDER` more, so a pad is darker inside and beneath.
 */
export const TUFT_SHADE_INNER = 0.5;
export const TUFT_SHADE_UNDER = 0.25;
/** Seeds a leaf's tuft stream: the branch's foliage seed times this plus the leaf's index. */
export const TUFT_SEED_STRIDE = 7919;
/** Mixed into a leaf's tuft seed for its autumn colour stream, so its colour never moves its tuft's shape. */
export const AUTUMN_SEED_SALT = 0x5bd1e995;
/** The species whose leaves turn each its own shade in autumn, in the Real finish. */
export const AUTUMN_VARIED_SPECIES: readonly SpeciesKey[] = ['maple'];
/** The autumn reds a leaf turns toward from its species' colour, anywhere from scarlet to crimson. */
export const AUTUMN_SCARLET: Rgb = { r: 236, g: 40, b: 22 };
export const AUTUMN_CRIMSON: Rgb = { r: 200, g: 18, b: 40 };
/** The few leaves that turn orange instead, and how far: from half to most of the way. */
export const AUTUMN_ORANGE: Rgb = { r: 240, g: 124, b: 28 };
export const AUTUMN_ORANGE_SHARE = 0.15;
/** A leaf's autumn value is scaled by a seeded factor between these: bright, never brown. */
export const AUTUMN_VALUE_MIN = 0.95;
export const AUTUMN_VALUE_MAX = 1.2;

/**
 * One leaf's autumn colour, drawn from `rng` (its own colour stream): `col`
 * mixed 60 to 100% of the way toward a red between `AUTUMN_SCARLET` and
 * `AUTUMN_CRIMSON`, or, for `AUTUMN_ORANGE_SHARE` of leaves, 50 to 80% toward
 * `AUTUMN_ORANGE`, then scaled between `AUTUMN_VALUE_MIN` and
 * `AUTUMN_VALUE_MAX`, at most 255.
 */
export function autumnLeafColour(col: Rgb, rng: SeededRandom): Rgb {
  const orange = rng.next() < AUTUMN_ORANGE_SHARE;
  const red = rng.next();
  const toward: Rgb = orange
    ? AUTUMN_ORANGE
    : {
        r: AUTUMN_SCARLET.r + (AUTUMN_CRIMSON.r - AUTUMN_SCARLET.r) * red,
        g: AUTUMN_SCARLET.g + (AUTUMN_CRIMSON.g - AUTUMN_SCARLET.g) * red,
        b: AUTUMN_SCARLET.b + (AUTUMN_CRIMSON.b - AUTUMN_SCARLET.b) * red,
      };
  const t = orange ? rng.range(0.5, 0.8) : rng.range(0.6, 1);
  const value = rng.range(AUTUMN_VALUE_MIN, AUTUMN_VALUE_MAX);
  const mix = (a: number, b: number): number => Math.min(255, (a + (b - a) * t) * value);
  return { r: mix(col.r, toward.r), g: mix(col.g, toward.g), b: mix(col.b, toward.b) };
}

/** Parses a `#rrggbb` colour into 0..255 channels. */
export function hexToRgb(hex: string): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m?.[1] || !m[2] || !m[3]) throw new Error(`not a #rrggbb colour: ${hex}`);
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

/** The prototype's count, scaled by the species' `leafCountScale` and floored again. */
export function leafCount(density: number, countScale = 1): number {
  return Math.floor(Math.floor(LEAF_COUNT_BASE + density * LEAF_COUNT_PER_DENSITY) * countScale);
}

/** The prototype's half-size (a leaf's half-height), scaled by the species' `leafSizeScale`. */
export function leafHalfSize(density: number, sizeScale = 1): number {
  return (LEAF_SIZE_BASE + density * LEAF_SIZE_PER_DENSITY) * DISPLAY_SCALE * sizeScale;
}

/**
 * Leaves in one branch's pad: the per-cm rate times the branch's length, scaled
 * by the species, never fewer than the prototype's tip tuft (`leafCount`) and
 * never more than `PAD_LEAF_CAP`. A pad below `PAD_REGROW_FULL` carries that
 * share of them, rounded down, so one at 0 has none.
 */
export function padLeafCount(lengthCm: number, density: number, countScale = 1): number {
  const perCm = PAD_LEAVES_PER_CM_BASE + density * PAD_LEAVES_PER_CM_PER_DENSITY;
  const grown = Math.floor(Math.max(0, lengthCm) * perCm * countScale);
  const full = Math.min(PAD_LEAF_CAP, Math.max(leafCount(density, countScale), grown));
  if (density >= PAD_REGROW_FULL) return full;
  return Math.floor((full * Math.max(0, density)) / PAD_REGROW_FULL);
}

/**
 * The most leaves a tree's foliage holds: `PAD_LEAF_CAP` for each of its live
 * trunk branches, and for one at least, so ramifying a branch into twigs
 * shares its leaves out and never adds any.
 */
export function treeLeafBudget(tree: BonsaiTree): number {
  return PAD_LEAF_CAP * Math.max(1, trunkBranches(tree).length);
}

/**
 * Each pad's leaf count: `wanted` as it is when it fits `budget`, else every
 * count scaled down together and rounded down, then each pad that wanted a
 * leaf raised to one, and the largest pads (the lowest index among equals)
 * give up one leaf at a time until the sum fits. A pad that wants none stays
 * at none. When one leaf per wanting pad alone passes the budget, every such
 * pad keeps its one; that does not happen in practice, as a trunk branch
 * carries at most 1 + 4 + 8 + 16 = 29 branches (at most 16 of them pads)
 * against its share of 120 leaves.
 */
export function fitLeafBudget(wanted: readonly number[], budget: number): number[] {
  const total = wanted.reduce((sum, n) => sum + n, 0);
  if (total <= budget) return [...wanted];
  const counts = wanted.map((n) => (n >= 1 ? Math.max(1, Math.floor((n * budget) / total)) : 0));
  let excess = counts.reduce((sum, n) => sum + n, 0) - budget;
  while (excess > 0) {
    let largest = 0;
    counts.forEach((n, i) => {
      if (n > (counts[largest] ?? 0)) largest = i;
    });
    if ((counts[largest] ?? 0) <= 1) break;
    counts[largest] = (counts[largest] ?? 0) - 1;
    excess--;
  }
  return counts;
}

/** Stable per-branch seed, so rebuilds never reroll the leaves (the prototype's jitter fix). */
export function foliageSeed(tree: BonsaiTree, branch: Branch): number {
  return tree.id * 1000 + branch.id;
}

/** The cards in the order they sit left to right in `leafCards.png` (drawn by art/inked/viewer.mjs). */
export const LEAF_CARDS: readonly LeafCard[] = ['scale', 'palmate', 'needle'];

const UV = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 0],
  [1, 1],
  [0, 1],
] as const;

function addQuad(
  list: TriangleList,
  corners: readonly [Vec3, Vec3, Vec3, Vec3],
  c: Rgb,
  n: Vec3,
  slot: number,
): void {
  const [p1, p2, p3, p4] = corners;
  [p1, p2, p3, p1, p3, p4].forEach((p, i) => {
    const [u, v] = UV[i] ?? [0, 0];
    list.vertex(p, c, n, (slot + u) / LEAF_CARDS.length, v);
  });
}

/**
 * One leaf: `_add_quad_xz` then `_add_quad_yz` around `c`, two upright quads
 * crossed about the vertical (z) axis. Each is `s` half-tall in z and
 * `aspect * s` half-wide across (x for the first, y for the second), so an
 * aspect of 1 is the prototype's square leaf, above 1 a broad leaf and below 1
 * a tall needle tuft. Both quads take the shading normal `n` and show the
 * leaf `card`'s slot of the atlas.
 */
export function addLeaf(
  list: TriangleList,
  c: Vec3,
  s: number,
  aspect: number,
  col: Rgb,
  n: Vec3,
  card: LeafCard = 'scale',
): void {
  const w = aspect * s;
  const slot = LEAF_CARDS.indexOf(card);
  addQuad(
    list,
    [
      { x: c.x - w, y: c.y, z: c.z - s },
      { x: c.x + w, y: c.y, z: c.z - s },
      { x: c.x + w, y: c.y, z: c.z + s },
      { x: c.x - w, y: c.y, z: c.z + s },
    ],
    col,
    n,
    slot,
  );
  addQuad(
    list,
    [
      { x: c.x, y: c.y - w, z: c.z - s },
      { x: c.x, y: c.y + w, z: c.z - s },
      { x: c.x, y: c.y + w, z: c.z + s },
      { x: c.x, y: c.y - w, z: c.z + s },
    ],
    col,
    n,
    slot,
  );
}

/** Rotates `v` by pitch about x, then roll about y, then yaw about z (all radians). */
function rotate(v: Vec3, pitch: number, roll: number, yaw: number): Vec3 {
  const y1 = v.y * Math.cos(pitch) - v.z * Math.sin(pitch);
  const z1 = v.y * Math.sin(pitch) + v.z * Math.cos(pitch);
  const x2 = v.x * Math.cos(roll) + z1 * Math.sin(roll);
  const z2 = -v.x * Math.sin(roll) + z1 * Math.cos(roll);
  return {
    x: x2 * Math.cos(yaw) - y1 * Math.sin(yaw),
    y: x2 * Math.sin(yaw) + y1 * Math.cos(yaw),
    z: z2,
  };
}

/**
 * How dark a tuft vertex at `p` is drawn, as a multiple of the leaf colour,
 * with `axis` the branch's centreline point its leaf was scattered from:
 * `TUFT_SHADE_INNER` on the centreline, 1 at the scatter's edge and beyond,
 * and up to `TUFT_SHADE_UNDER` less below the centreline. `spread` is the
 * scatter's reach, `LEAF_SPREAD` unless the pad's was scaled down.
 */
export function tuftShade(p: Vec3, axis: Vec3, spread = LEAF_SPREAD): number {
  const dx = (p.x - axis.x) / spread;
  const dy = (p.y - axis.y) / spread;
  const dz = (p.z - axis.z) / (spread * 0.5);
  const out = Math.min(1, Math.hypot(dx, dy, dz));
  const under = Math.min(1, Math.max(0, -dz));
  return (TUFT_SHADE_INNER + (1 - TUFT_SHADE_INNER) * out) * (1 - TUFT_SHADE_UNDER * under);
}

/**
 * One leaf as a tuft: `TUFT_CARDS` narrow cards drawn from `rng` (the leaf's
 * own stream), sharing one centre near the leaf's centre `c` and one turn and
 * tilt, the second card turned a right angle about the first's length so the
 * two cross. Each card is folded along its length into a shallow V
 * (`TUFT_FOLD_DEG` a side), is its own length (a multiple of `TUFT_SIZE` of
 * the leaf's half-size `s`) and shows a seeded window of the leaf `card`'s
 * slot (`TUFT_WINDOWS`: a narrow strip, or the whole card), mirrored or not,
 * cut to the window's share of its size and
 * stretched by `aspect` across. Every vertex takes the shading normal `n` and
 * the leaf colour `col` darkened by `tuftShade` from `axis`, the centreline
 * point the leaf was scattered from, within the scatter's reach `spread`.
 */
export function addTuft(
  list: TriangleList,
  c: Vec3,
  s: number,
  aspect: number,
  col: Rgb,
  n: Vec3,
  card: LeafCard,
  rng: SeededRandom,
  axis: Vec3 = c,
  spread = LEAF_SPREAD,
): void {
  const slot = LEAF_CARDS.indexOf(card);
  const strip = TUFT_WINDOWS[card];
  const tilt = (TUFT_TILT_DEG * Math.PI) / 180;
  const fold = (TUFT_FOLD_DEG * Math.PI) / 180;
  const centre = {
    x: c.x + rng.range(-1, 1) * TUFT_OFFSET * s,
    y: c.y + rng.range(-1, 1) * TUFT_OFFSET * s,
    z: c.z + rng.range(-1, 1) * TUFT_OFFSET * s,
  };
  const yaw = rng.range(0, 2 * Math.PI);
  const pitch = rng.range(-tilt, tilt);
  const roll = rng.range(-tilt, tilt);
  for (let k = 0; k < TUFT_CARDS; k++) {
    const half = s * TUFT_SIZE * strip.size * rng.range(TUFT_SIZE_MIN, TUFT_SIZE_MAX);
    const fu = rng.range(strip.acrossMin, strip.acrossMax);
    const fv = rng.range(strip.downMin, 1);
    const u0 = rng.range(0, 1 - fu);
    const v0 = rng.range(0, 1 - fv);
    const flipU = rng.next() < 0.5;
    const flipV = rng.next() < 0.5;
    const w = aspect * half * fu;
    const h = half * fv;
    // The edges fold back by `fold`; the card is shifted forward by half that depth so it stays centred.
    const ex = w * Math.cos(fold);
    const ey = w * Math.sin(fold) * 0.5;
    const turn = (k * Math.PI) / 2;
    const corner = (x: number, z: number, edge: boolean): Vec3 => {
      const y = edge ? ey : -ey;
      const local = {
        x: x * Math.cos(turn) - y * Math.sin(turn),
        y: x * Math.sin(turn) + y * Math.cos(turn),
        z,
      };
      const r = rotate(local, pitch, roll, yaw);
      return { x: centre.x + r.x, y: centre.y + r.y, z: centre.z + r.z };
    };
    // Across the card: the left edge, the fold, the right edge, at u 0, 0.5, 1 of its strip.
    const across = [
      { x: -ex, edge: true, u: 0 },
      { x: 0, edge: false, u: 0.5 },
      { x: ex, edge: true, u: 1 },
    ] as const;
    for (let q = 0; q < 2; q++) {
      const a = across[q];
      const b = across[q + 1];
      if (!a || !b) continue;
      const quad = [
        { p: corner(a.x, -h, a.edge), u: a.u, v: 0 },
        { p: corner(b.x, -h, b.edge), u: b.u, v: 0 },
        { p: corner(b.x, h, b.edge), u: b.u, v: 1 },
        { p: corner(a.x, h, a.edge), u: a.u, v: 1 },
      ];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const at = quad[i];
        if (!at) continue;
        const su = u0 + fu * (flipU ? 1 - at.u : at.u);
        const sv = v0 + fv * (flipV ? 1 - at.v : at.v);
        const shade = tuftShade(at.p, axis, spread);
        const tinted = { r: col.r * shade, g: col.g * shade, b: col.b * shade };
        list.vertex(at.p, tinted, n, (slot + su) / LEAF_CARDS.length, sv);
      }
    }
  }
}

/** How far the leaf normals lean up from the pad's centreline, in display units: the tops of pads catch the light. */
export const LEAF_NORMAL_LIFT = LEAF_SPREAD * 0.5;

/**
 * A leaf's shading normal: out from the branch's centreline (offset `o`),
 * leaning up by `LEAF_NORMAL_LIFT`, so a pad shades as one rounded mass
 * whichever way its crossed quads happen to face.
 */
export function leafNormal(o: Vec3): Vec3 {
  return unit({ x: o.x, y: o.y, z: o.z + LEAF_NORMAL_LIFT });
}

/**
 * One branch's pad of `count` leaves, sized by the branch's own foliage:
 * seeded leaves along its outer half, each scattered around the centreline
 * (wider than tall) and shaded by its offset from it. With `varied` (tufts
 * only), each leaf takes its own `autumnLeafColour`. `scale` (the tree's
 * `realGrowthScale`, in both finishes) multiplies the leaf scatter and, unless
 * `sizeScale` says otherwise, the leaf size; `sizeScale` (default `scale`) lets
 * a pad that could not take its full count draw larger leaves. Both leave the leaves' places along the branch and their random streams as
 * they are.
 */
export function addFoliagePad(
  list: TriangleList,
  tree: BonsaiTree,
  branch: Branch,
  count: number,
  col: Rgb,
  look: SpeciesLook,
  tufts = false,
  varied = false,
  scale = 1,
  sizeScale = scale,
): void {
  const rng = seededRandom(foliageSeed(tree, branch));
  const size = leafHalfSize(branch.foliage, look.leafSizeScale) * sizeScale;
  for (let i = 0; i < count; i++) {
    // Stratified along the pad so leaves cover it evenly rather than clumping.
    const t = PAD_START + (1 - PAD_START) * ((i + rng.next()) / count);
    const centre = branchPoint(tree, branch, t);
    const ox = rng.range(-LEAF_SPREAD, LEAF_SPREAD);
    const oy = rng.range(-LEAF_SPREAD, LEAF_SPREAD);
    const oz = rng.range(-LEAF_SPREAD * 0.5, LEAF_SPREAD * 0.5);
    const c = { x: centre.x + ox * scale, y: centre.y + oy * scale, z: centre.z + oz * scale };
    const n = leafNormal({ x: ox, y: oy, z: oz });
    if (tufts) {
      const tuftSeed = foliageSeed(tree, branch) * TUFT_SEED_STRIDE + i;
      const leafCol = varied
        ? autumnLeafColour(col, seededRandom(tuftSeed ^ AUTUMN_SEED_SALT))
        : col;
      const tuftRng = seededRandom(tuftSeed);
      const spread = LEAF_SPREAD * scale;
      addTuft(list, c, size, look.leafAspect, leafCol, n, look.leafCard, tuftRng, centre, spread);
    } else {
      addLeaf(list, c, size, look.leafAspect, col, n, look.leafCard);
    }
  }
}

/** How a foliage mesh is built. */
export interface FoliageOptions {
  /** Build each leaf as a tuft of small uneven cards (the Real finish) rather than two crossed quads. */
  readonly tufts?: boolean;
  /**
   * The tree's `realGrowthScale` (the default, in both finishes), which
   * multiplies each leaf's size and scatter, and below 1 raises each pad's
   * leaves by `realCountBoost` (within `PAD_LEAF_CAP` and the tree's leaf
   * budget) so the smaller pad stays as full. A pad the cap or budget leaves
   * short of its boosted count draws its leaves larger by the square root of
   * the shortfall, never past their unscaled size, so it still covers what
   * the full boost would.
   */
  readonly scale?: number;
}

/**
 * The Real finish's own leaf colours where the species table's would read too
 * dark under its lighting: the maple's deep summer green is near black against
 * the dark backdrop, so Real lifts it a little. `tuftShade` still darkens each
 * pad's inside, so the leaves separate.
 */
export const REAL_SEASON_COLOURS: Partial<Record<SpeciesKey, Partial<Record<Season, string>>>> = {
  maple: { summer: '#66a25e' },
};

/** A species' leaf colour in `season` in the Real finish: its `REAL_SEASON_COLOURS` entry, else the species table's. */
export function realSeasonalColour(key: SpeciesKey, season: Season): string | undefined {
  return REAL_SEASON_COLOURS[key]?.[season] ?? speciesSeasonalColor(getSpecies(key), season);
}

/** Every pad for `season` (its leaves as tufts when `options.tufts`), each by its own foliage within the tree's leaf budget; empty when the species is bare that season. */
export function buildFoliageMesh(
  tree: BonsaiTree,
  season: Season,
  options: FoliageOptions = {},
): MeshArrays {
  const list = new TriangleList();
  const species = getSpecies(tree.speciesKey);
  const tufts = options.tufts === true;
  const hex = tufts
    ? realSeasonalColour(species.key, season)
    : speciesSeasonalColor(species, season);
  if (hex === undefined) return list.build();
  const col = hexToRgb(hex);
  const pads = tree.branches.filter((b) => branchBearsPad(tree, b));
  const budget = treeLeafBudget(tree);
  const fitted = fitLeafBudget(
    pads.map((b) => padLeafCount(b.length, b.foliage, species.look.leafCountScale)),
    budget,
  );
  const scale = options.scale ?? realGrowthScale(tree);
  const wanted = scale < 1 ? fitted.map((n) => Math.round(n * realCountBoost(scale))) : fitted;
  const counts =
    scale < 1
      ? fitLeafBudget(
          wanted.map((n) => Math.min(PAD_LEAF_CAP, n)),
          budget,
        )
      : fitted;
  const varied = tufts && season === 'autumn' && AUTUMN_VARIED_SPECIES.includes(species.key);
  pads.forEach((branch, i) => {
    const drawn = counts[i] ?? 0;
    const want = wanted[i] ?? 0;
    const sizeScale =
      scale < 1 && drawn > 0 && drawn < want ? Math.min(1, scale * Math.sqrt(want / drawn)) : scale;
    addFoliagePad(list, tree, branch, drawn, col, species.look, tufts, varied, scale, sizeScale);
  });
  return list.build();
}
