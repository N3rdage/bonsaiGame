/**
 * The Real finish's leaves on its fine twigs, as flat triangle-list arrays.
 * Pure: no three.js import, so it is unit-tested in Node.
 *
 * A species with fine twigs (`FINE_TWIGS`: the maple and the pine) hangs each
 * leaf from a twig by its stalk instead of scattering it around the branch. Every leaf sits
 * on a twig of its pad's spray (`fineTwigSegments`): at the twig's end, in
 * opposite pairs, the stalk's base on the twig's centreline. The maple's stalk
 * runs out from the twig and a little down (`LeafPlacement.end`), the blade
 * hangs from its end, drooping a little and turned up toward the light, each
 * with its own seeded turn. The pine's needle bundle is the same with a short
 * sheath for the stalk, pointing on along the twig and a little up, the needles
 * standing straight out of it. A pad's leaf count is the scattered build's
 * (`padLeafCount`, `fitLeafBudget`) times the species' `cluster` (`LEAF_STYLES`), and
 * every twig tip is leafed before any takes a second. Blades, stalks and
 * twigs are drawn in proportion to the tree's height (`realGrowthScale`), as
 * many twigs as at full size and `realCountBoost` times the blades, so a small
 * maple's pads are as full for their size as a grown one's. No blade dips
 * below `SOIL_CLEARANCE`. The leaves' own and the stalks' positions are a
 * function of the tree, never stored, identical on every build.
 *
 * The blade is one window of the species' card (`CARD_WINDOWS`: a maple leaf of
 * the palmate card, a needle bundle of the needle card) folded into a shallow
 * V; the stalks are thin ribbons in the twigs' mesh and bark material, in the
 * season's stalk colour (`STALK_COLOURS`, `SHOOT_COLOURS`). A species with no
 * fine twigs keeps `buildFoliageMesh`'s tufts.
 */

import type { BonsaiTree, Branch, LeafCard, SpeciesKey, Vec3 } from '../sim/types';
import { branchPoint } from '../sim/geometry';
import type { Season } from '../sim/seasons';
import { getSpecies, speciesSeasonalColor } from '../sim/species';
import { branchBearsPad } from '../sim/tree';
import {
  AUTUMN_SEED_SALT,
  AUTUMN_VARIED_SPECIES,
  LEAF_CARDS,
  LEAF_SPREAD,
  PAD_START,
  TUFT_FOLD_DEG,
  TUFT_SEED_STRIDE,
  TUFT_SIZE,
  autumnLeafColour,
  buildFoliageMesh,
  fitLeafBudget,
  foliageSeed,
  hexToRgb,
  leafHalfSize,
  leafNormal,
  padLeafCount,
  realSeasonalColour,
  treeLeafBudget,
  tuftShade,
} from './foliageMesh';
import { FINE_TWIGS, buildFineTwigMesh, buildSeasonTwigMesh, fineTwigSegments } from './fineTwigs';
import type { TwigSegment } from './fineTwigs';
import { TriangleList, unit, type MeshArrays } from './meshArrays';
import type { Rgb } from './potPalette';
import { realCountBoost, realDetailScale, realGrowthScale, realLeafScale } from './realScale';
import { seededRandom } from './seededRandom';
import {
  BARK_TILE_LENGTH,
  buildRingWithBasis,
  realSpeciesBark,
  referenceBasis,
  stitchRings,
} from './treeMesh';

/** The soil surface, in display units: the tree's base stands at z = 0 and no leaf blade comes lower than `SOIL_CLEARANCE` above it. */
export const SOIL_Z = 0;
export const SOIL_CLEARANCE = 0.03;
/** The maple's stalk length as a multiple of the leaf's half-size, from `STALK_LENGTH_MIN` to `STALK_LENGTH_MAX`. */
export const STALK_LENGTH_MIN = 0.9;
export const STALK_LENGTH_MAX = 1.3;
/** A stalk's radius at its base and at the blade, display units, and the points around it. */
export const STALK_RADIUS_BASE = 0.0016;
export const STALK_RADIUS_TIP = 0.001;
export const STALK_RING_SEGMENTS = 2;
/** The blade's axis droops by this much of its length below level, and its face turns up by a seeded roll about the axis up to this, in degrees. */
export const BLADE_DROOP = 0.2;
export const BLADE_ROLL_DEG = 35;
/** The maple's blade card height as a multiple of `TUFT_SIZE` times the leaf's half-size, between these. */
export const BLADE_SIZE_MIN = 1.45;
export const BLADE_SIZE_MAX = 1.9;
/**
 * A blade shows a window of the maple card in `realLeafCards.png` (a card is
 * five separate leaves, each on its own petiole, `art/real/juniper.mjs`): one
 * leaf or two, cut to their box, in card pixels (the card is 128 square, y
 * down), with `fx`, `fy` the lowest point of the lowest petiole, where the
 * stalk meets the blade. So every stalk ends on a leaf's own petiole and no
 * window holds a leaf cut through or one with no stalk.
 */
export interface BladeWindow {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly fx: number;
  readonly fy: number;
}
const CARD_PX = 128;
export const BLADE_WINDOWS: readonly BladeWindow[] = [
  { x0: 83, x1: 116, y0: 83, y1: 128, fx: 99, fy: 127 },
  { x0: 86, x1: 116, y0: 45, y1: 82, fx: 113, fy: 80 },
  { x0: 96, x1: 123, y0: 3, y1: 40, fx: 103, fy: 38 },
  { x0: 9, x1: 43, y0: 17, y1: 65, fx: 30, fy: 63 },
  { x0: 16, x1: 42, y0: 78, y1: 113, fx: 34, fy: 111 },
  { x0: 85, x1: 123, y0: 3, y1: 82, fx: 113, fy: 80 },
  { x0: 9, x1: 43, y0: 17, y1: 113, fx: 34, fy: 111 },
];
/**
 * The needle card's windows: its six bundles, a grid of three columns and two
 * rows of cells 42 by 64 px, each bundle standing on its cell's foot, `fx` the
 * middle of the cell, where the blade folds.
 */
export const NEEDLE_WINDOWS: readonly BladeWindow[] = [0, 1].flatMap((row) =>
  [0, 1, 2].map((col) => ({
    x0: col * 42 + 1,
    x1: col * 42 + 41,
    y0: row * 64,
    y1: row * 64 + 64,
    fx: col * 42 + 21,
    fy: row * 64 + 62,
  })),
);
/** The windows of each card a Real species' blades are cut from. */
const CARD_WINDOWS: Partial<Record<LeafCard, readonly BladeWindow[]>> = {
  palmate: BLADE_WINDOWS,
  needle: NEEDLE_WINDOWS,
};
/**
 * Leaves per wanted leaf on a full-size tree: a maple carries a cluster of
 * several at each shoot tip, so each of a pad's wanted leaves is this many
 * blades on its twigs.
 */
export const LEAF_CLUSTER = 3.2;
/**
 * How a species' leaves are placed on its twigs: its card, the blades per
 * wanted leaf on a full-size tree (`cluster`: a maple carries several at each
 * shoot tip), the stalk's length as a multiple of the blade's half-size, the
 * blade card's height as a multiple of `TUFT_SIZE` times the leaf's half-size,
 * the stalk's direction as weights of the twig's heading, the way out of it
 * and straight down, and how far the blade's axis droops below level
 * (`null`: it carries straight on along the stalk).
 */
export interface LeafStyle {
  readonly card: LeafCard;
  readonly cluster: number;
  readonly stalk: readonly [number, number];
  readonly size: readonly [number, number];
  readonly along: number;
  readonly out: number;
  readonly down: number;
  readonly droop: number | null;
}
/** The maple's leaves hang by long stalks and droop; the pine's needle bundles stand on short sheaths along the twig, a little up. */
export const LEAF_STYLES: Partial<Record<SpeciesKey, LeafStyle>> = {
  maple: {
    card: 'palmate',
    cluster: LEAF_CLUSTER,
    stalk: [STALK_LENGTH_MIN, STALK_LENGTH_MAX],
    size: [BLADE_SIZE_MIN, BLADE_SIZE_MAX],
    along: 0.6,
    out: 0.8,
    down: 0.2,
    droop: BLADE_DROOP,
  },
  pine: {
    card: 'needle',
    cluster: 1,
    stalk: [0.12, 0.25],
    size: [1.2, 1.6],
    along: 1,
    out: 0.35,
    down: -0.2,
    droop: null,
  },
};

/** Mixed into a pad's foliage seed for its leaves' stalk stream, so it never shares the twigs' or the tufts' numbers. */
export const STALK_SEED_SALT = 0x3a8f05c9;

/** The maple's stalk colours of each season: a petiole is green in spring, reddish green in summer, red in autumn. */
export const STALK_COLOURS: Readonly<Record<Season, Rgb>> = {
  spring: { r: 128, g: 150, b: 80 },
  summer: { r: 142, g: 134, b: 78 },
  autumn: { r: 186, g: 84, b: 62 },
  winter: { r: 150, g: 110, b: 80 },
};

/**
 * The colours of a pine's current-year shoots and needle sheaths: pale
 * green-brown under the spring candles, a warm brown the rest of the year.
 */
export const SHOOT_COLOURS: Partial<Record<SpeciesKey, Readonly<Record<Season, Rgb>>>> = {
  pine: {
    spring: { r: 150, g: 140, b: 96 },
    summer: { r: 128, g: 92, b: 66 },
    autumn: { r: 128, g: 92, b: 66 },
    winter: { r: 110, g: 78, b: 58 },
  },
};

/** The stalk and shoot colour of `species` in `season`. */
function shootColour(species: SpeciesKey, season: Season): Rgb {
  return SHOOT_COLOURS[species]?.[season] ?? STALK_COLOURS[season];
}

/** One leaf: where its stalk starts on a twig, where it ends, and the blade that hangs from it. */
export interface LeafPlacement {
  /** The id of the pad-bearing branch whose spray carries it. */
  readonly pad: number;
  /** The leaf's index among its pad's leaves. */
  readonly index: number;
  /** The twig it hangs from: an index into `fineTwigSegments`. */
  readonly twig: number;
  /** The stalk's base, on that twig's centreline. */
  readonly base: Vec3;
  /** The stalk's end, where the blade's foot is. */
  readonly end: Vec3;
  /** The blade's unit axis, from its foot to its tip. */
  readonly axis: Vec3;
  /** The blade's unit face normal, turned up. */
  readonly normal: Vec3;
  /** The blade's half card height, display units: its size. */
  readonly half: number;
  /** The blade's window of the card: an index into `CARD_WINDOWS` of its species' card. */
  readonly window: number;
  /** The card the blade is cut from. */
  readonly card: LeafCard;
}

const DOWN: Vec3 = { x: 0, y: 0, z: -1 };

function add(a: Vec3, b: Vec3, k = 1): Vec3 {
  return { x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

/** The part of a leaf a blade is built from. */
type Blade = Pick<LeafPlacement, 'end' | 'axis' | 'normal' | 'half' | 'window' | 'card'>;

function windowOf(p: Blade): BladeWindow {
  const windows = CARD_WINDOWS[p.card] ?? BLADE_WINDOWS;
  const w = windows[p.window] ?? windows[0];
  if (!w) throw new Error('no blade windows');
  return w;
}

/** The card texture coordinates (u across, v up) of a window's point `s` across and `t` up. */
function windowUv(w: BladeWindow, s: number, t: number): { u: number; v: number } {
  return {
    u: (w.x0 + s * (w.x1 - w.x0)) / CARD_PX,
    v: 1 - (w.y0 + (1 - t) * (w.y1 - w.y0)) / CARD_PX,
  };
}

/**
 * A point on a blade's folded card: `s` across its window (0 and 1 its edges,
 * 0.5 its fold) and `t` up it (0 its foot, 1 its top), the card drawn at the
 * scale of the whole card's `2 * half` tall with the petiole's lowest point on
 * the stalk's end; the edges stand off the fold along the face normal as the
 * tuft cards' do.
 */
function bladePoint(p: Blade, aspect: number, s: number, t: number): Vec3 {
  const w = windowOf(p);
  const { u, v } = windowUv(w, s, t);
  const along = (v - (1 - w.fy / CARD_PX)) * 2 * p.half;
  const across = (u - w.fx / CARD_PX) * 2 * p.half * aspect;
  const fold = (TUFT_FOLD_DEG * Math.PI) / 180;
  const width = ((w.x1 - w.x0) / CARD_PX) * p.half * aspect;
  const lift = width * Math.sin(fold) * 0.5 * (s === 0.5 ? -1 : 1);
  return add(add(add(p.end, p.axis, along), cross(p.axis, p.normal), across), p.normal, lift);
}

/** A blade's middle. */
function bladeCentre(p: Blade, aspect: number): Vec3 {
  return bladePoint(p, aspect, 0.5, 0.5);
}

/** The lowest z of a blade's corners and fold. */
function lowestBladeZ(p: Blade, aspect: number): number {
  let low = Infinity;
  for (const s of [0, 0.5, 1]) {
    for (const t of [0, 1]) low = Math.min(low, bladePoint(p, aspect, s, t).z);
  }
  return low;
}

/**
 * The sites for `count` leaves on one pad's twigs, as `[segment, side]` pairs
 * (side 1 or -1: a pair is the two sides of one twig end): the last tips first,
 * then the ends of the forks inside them, then of the first twigs, each group
 * spread evenly over its twigs when it cannot be filled.
 */
function leafSites(
  pad: readonly { s: TwigSegment; i: number }[],
  count: number,
): { twig: number; side: number; round: number }[] {
  const tips = pad.filter(({ s }) => s.tip);
  const forks = pad.filter(({ s }) => !s.tip && s.order > 0);
  const firsts = pad.filter(({ s }) => !s.tip && s.order === 0);
  // Every tip's first side before any tip's second, so a tip is never bare while another has a pair.
  const groups = [tips, tips, forks, forks, firsts, firsts].map((g, k) =>
    g.map(({ i }) => ({ twig: i, side: k % 2 === 0 ? 1 : -1 })),
  );
  const out: { twig: number; side: number; round: number }[] = [];
  if (groups.every((g) => g.length === 0)) return out;
  for (let round = 0; out.length < count; round++) {
    for (const sites of groups) {
      const take = Math.min(count - out.length, sites.length);
      for (let k = 0; k < take; k++) {
        const site = sites[Math.floor(((k + 0.5) * sites.length) / take)];
        if (site) out.push({ ...site, round });
      }
    }
  }
  return out;
}

/** Every pad-bearing branch of `tree`, with its leaf count, as the scattered build counts them. */
function padCounts(tree: BonsaiTree): { pad: Branch; count: number }[] {
  const scale = getSpecies(tree.speciesKey).look.leafCountScale;
  const pads = tree.branches.filter((b) => branchBearsPad(tree, b));
  const counts = fitLeafBudget(
    pads.map((b) => padLeafCount(b.length, b.foliage, scale)),
    treeLeafBudget(tree),
  );
  return pads.map((pad, i) => ({ pad, count: counts[i] ?? 0 }));
}

/**
 * Every leaf of `tree` in `season`: empty for a species with no fine twigs and
 * while the species is bare. Each hangs from a twig by its stalk and clears the
 * soil by `SOIL_CLEARANCE`; a site whose blade would come lower is left bare.
 */
export function realLeafPlacements(tree: BonsaiTree, season: Season): LeafPlacement[] {
  const params = FINE_TWIGS[tree.speciesKey];
  const style = LEAF_STYLES[tree.speciesKey];
  const species = getSpecies(tree.speciesKey);
  if (!params || !style || speciesSeasonalColor(species, season) === undefined) return [];
  const windows = CARD_WINDOWS[style.card] ?? BLADE_WINDOWS;
  const segments = fineTwigSegments(tree, params);
  const k = realGrowthScale(tree);
  const out: LeafPlacement[] = [];
  for (const { pad, count } of padCounts(tree)) {
    const own = segments.flatMap((s, i) => (s.pad === pad.id ? [{ s, i }] : []));
    const seed = foliageSeed(tree, pad);
    const size =
      leafHalfSize(pad.foliage, species.look.leafSizeScale) * realLeafScale(k, style.card);
    const blades = Math.round(count * style.cluster * realCountBoost(k));
    leafSites(own, blades).forEach(({ twig, side, round }, index) => {
      const segment = segments[twig];
      if (!segment) return;
      const rng = seededRandom(seed * TUFT_SEED_STRIDE + index + STALK_SEED_SALT);
      const dir = unit({
        x: segment.to.x - segment.from.x,
        y: segment.to.y - segment.from.y,
        z: segment.to.z - segment.from.z,
      });
      // The pair's two leaves share the twig's roll, so they face opposite ways.
      const { u, v } = referenceBasis(dir);
      const roll =
        seededRandom(twig * 40503 + seed + STALK_SEED_SALT).range(0, 2 * Math.PI) + round * 2.1;
      const out0 = add(
        { x: u.x * Math.cos(roll), y: u.y * Math.cos(roll), z: u.z * Math.cos(roll) },
        v,
        Math.sin(roll),
      );
      const stalk = unit(
        add(
          add(
            { x: dir.x * style.along, y: dir.y * style.along, z: dir.z * style.along },
            out0,
            style.out * side,
          ),
          DOWN,
          style.down + rng.range(-0.1, 0.1),
        ),
      );
      const back = segment.tip && round === 0 ? 0 : rng.range(0, 0.45);
      const base = {
        x: segment.to.x + (segment.from.x - segment.to.x) * back,
        y: segment.to.y + (segment.from.y - segment.to.y) * back,
        z: segment.to.z + (segment.from.z - segment.to.z) * back,
      };
      const end = add(base, stalk, size * rng.range(...style.stalk));
      const level = Math.hypot(stalk.x, stalk.y) > 0.2 ? stalk : add(stalk, out0, 1);
      const axis =
        style.droop === null
          ? stalk
          : unit({ x: level.x, y: level.y, z: Math.hypot(level.x, level.y) * -style.droop });
      const lit = unit(add({ x: 0, y: 0, z: 1 }, axis, -axis.z));
      const turn = (rng.range(-1, 1) * BLADE_ROLL_DEG * Math.PI) / 180;
      const side2 = cross(axis, lit);
      const normal = unit(
        add(
          { x: lit.x * Math.cos(turn), y: lit.y * Math.cos(turn), z: lit.z * Math.cos(turn) },
          side2,
          Math.sin(turn),
        ),
      );
      const half = size * TUFT_SIZE * rng.range(...style.size);
      const window = Math.floor(rng.range(0, windows.length));
      const card = style.card;
      const leaf = { pad: pad.id, index, twig, base, end, axis, normal, half, window, card };
      if (lowestBladeZ(leaf, species.look.leafAspect) - SOIL_Z < SOIL_CLEARANCE) return;
      out.push(leaf);
    });
  }
  return out;
}

/**
 * The branch centreline's point each leaf of `pad` is shaded from: the one of
 * eight along its pad nearest the leaf, so a pad is darker inside.
 */
function centrelineSamples(tree: BonsaiTree, pad: Branch): Vec3[] {
  return Array.from({ length: 8 }, (_, k) =>
    branchPoint(tree, pad, PAD_START + ((1 - PAD_START) * k) / 7),
  );
}

function nearest(points: readonly Vec3[], p: Vec3): Vec3 {
  let best = points[0] ?? p;
  let bestD = Infinity;
  for (const q of points) {
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return best;
}

/**
 * The leaf blades of `placements`, which are `realLeafPlacements(tree, season)`:
 * one window of the species' card each, folded along its axis, tinted the season's Real colour
 * (each leaf its own in a maple's autumn) and darkened toward its pad's inside
 * (`tuftShade`).
 */
export function buildRealLeafMesh(
  tree: BonsaiTree,
  season: Season,
  placements: readonly LeafPlacement[],
): MeshArrays {
  const list = new TriangleList();
  const species = getSpecies(tree.speciesKey);
  const hex = realSeasonalColour(species.key, season);
  if (hex === undefined || placements.length === 0) return list.build();
  const col = hexToRgb(hex);
  const varied = season === 'autumn' && AUTUMN_VARIED_SPECIES.includes(species.key);
  const slot = LEAF_CARDS.indexOf(species.look.leafCard);
  const aspect = species.look.leafAspect;
  const k = realGrowthScale(tree);
  const samples = new Map<number, Vec3[]>();
  for (const leaf of placements) {
    const pad = tree.branches[leaf.pad];
    if (!pad) continue;
    const line = samples.get(pad.id) ?? centrelineSamples(tree, pad);
    samples.set(pad.id, line);
    const tint = varied
      ? autumnLeafColour(
          col,
          seededRandom((foliageSeed(tree, pad) * TUFT_SEED_STRIDE + leaf.index) ^ AUTUMN_SEED_SALT),
        )
      : col;
    const centre = bladeCentre(leaf, aspect);
    const win = windowOf(leaf);
    const axisPoint = nearest(line, centre);
    // The leaf's offset from its pad's centreline at full size, so the normal leans as it does there.
    const n = leafNormal({
      x: (centre.x - axisPoint.x) / k,
      y: (centre.y - axisPoint.y) / k,
      z: (centre.z - axisPoint.z) / k,
    });
    const columns = [0, 0.5, 1];
    for (let q = 0; q < 2; q++) {
      const a = columns[q];
      const b = columns[q + 1];
      if (a === undefined || b === undefined) continue;
      const corner = (s: number, t: number) => ({
        p: bladePoint(leaf, aspect, s, t),
        ...windowUv(win, s, t),
      });
      const quad = [corner(a, 0), corner(b, 0), corner(b, 1), corner(a, 1)];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const at = quad[i];
        if (!at) continue;
        const shade = tuftShade(at.p, axisPoint, LEAF_SPREAD * k);
        const tinted = { r: tint.r * shade, g: tint.g * shade, b: tint.b * shade };
        list.vertex(at.p, tinted, n, (slot + at.u) / LEAF_CARDS.length, at.v);
      }
    }
  }
  return list.build();
}

/** The stalks of `placements` as thin two-sided ribbons, in the season's stalk colour, as thick as `realDetailScale(k)` of `STALK_RADIUS_BASE` and `STALK_RADIUS_TIP`. */
function buildStalkMesh(
  placements: readonly LeafPlacement[],
  species: SpeciesKey,
  season: Season,
  k: number,
): MeshArrays {
  const list = new TriangleList();
  const colour = shootColour(species, season);
  const detail = realDetailScale(k);
  for (const leaf of placements) {
    const dir = unit({
      x: leaf.end.x - leaf.base.x,
      y: leaf.end.y - leaf.base.y,
      z: leaf.end.z - leaf.base.z,
    });
    const { u, v } = referenceBasis(dir);
    const a = buildRingWithBasis(leaf.base, STALK_RADIUS_BASE * detail, STALK_RING_SEGMENTS, u, v);
    const b = buildRingWithBasis(leaf.end, STALK_RADIUS_TIP * detail, STALK_RING_SEGMENTS, u, v);
    const length = Math.hypot(
      leaf.end.x - leaf.base.x,
      leaf.end.y - leaf.base.y,
      leaf.end.z - leaf.base.z,
    );
    stitchRings(list, a, b, colour, 0, length / BARK_TILE_LENGTH);
  }
  return list.build();
}

function concat(a: MeshArrays, b: MeshArrays): MeshArrays {
  const join = (x: Float32Array, y: Float32Array): Float32Array => {
    const out = new Float32Array(x.length + y.length);
    out.set(x);
    out.set(y, x.length);
    return out;
  };
  return {
    positions: join(a.positions, b.positions),
    normals: join(a.normals, b.normals),
    colors: join(a.colors, b.colors),
    uvs: join(a.uvs, b.uvs),
  };
}

/**
 * The Real finish's foliage for `tree` in `season`: its leaves on their twigs
 * (`buildRealLeafMesh` of `placements`, which are `realLeafPlacements(tree, season)`)
 * for a species with fine twigs, else `buildFoliageMesh`'s tufts.
 */
export function buildRealFoliageMesh(
  tree: BonsaiTree,
  season: Season,
  placements: readonly LeafPlacement[],
): MeshArrays {
  return FINE_TWIGS[tree.speciesKey]
    ? buildRealLeafMesh(tree, season, placements)
    : buildFoliageMesh(tree, season, { tufts: true, scale: realGrowthScale(tree) });
}

/**
 * The Real finish's twigs for `tree` in `season`, in its Real branch bark: bare
 * with buds in winter, and in leaf without buds, with the stalks of `placements`
 * (`realLeafPlacements(tree, season)`); empty for a species with no fine twigs.
 */
export function buildRealTwigMesh(
  tree: BonsaiTree,
  season: Season,
  placements: readonly LeafPlacement[],
): MeshArrays {
  const params = FINE_TWIGS[tree.speciesKey];
  if (!params) return new TriangleList().build();
  if (speciesSeasonalColor(getSpecies(tree.speciesKey), season) === undefined) {
    return buildSeasonTwigMesh(tree, season);
  }
  const bark = realSpeciesBark(tree.speciesKey).branch;
  // Only the twigs that carry a leaf, and the twigs they grow from, are drawn: no twig ends bare.
  const segments = fineTwigSegments(tree, params);
  const keep = new Set<number>();
  for (const leaf of placements) {
    for (let i = leaf.twig; i >= 0 && !keep.has(i); i = segments[i]?.parent ?? -1) keep.add(i);
  }
  // The current year's shoots are the colour of the stalks, the older wood greyer toward the branch.
  const shoot = shootColour(tree.speciesKey, season);
  const twigColour = (s: TwigSegment): Rgb => {
    const k = [0.45, 0.8, 1][Math.min(s.order, 2)] ?? 1;
    return {
      r: bark.r + (shoot.r - bark.r) * k,
      g: bark.g + (shoot.g - bark.g) * k,
      b: bark.b + (shoot.b - bark.b) * k,
    };
  };
  return concat(
    buildFineTwigMesh(tree, params, twigColour, false, keep),
    buildStalkMesh(placements, tree.speciesKey, season, realGrowthScale(tree)),
  );
}
