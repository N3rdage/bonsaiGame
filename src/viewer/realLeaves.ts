/**
 * The Real finish's leaves on its fine twigs, as flat triangle-list arrays.
 * Pure: no three.js import, so it is unit-tested in Node.
 *
 * A species with fine twigs (`FINE_TWIGS`: the maple) hangs each leaf from a
 * twig by its stalk instead of scattering it around the branch. Every leaf sits
 * on a twig of its pad's spray (`fineTwigSegments`): at the twig's end, in
 * opposite pairs, the stalk's base on the twig's centreline. The stalk runs out
 * from the twig and a little down (`LeafPlacement.end`), the blade hangs from
 * its end, drooping a little and turned up toward the light, each with its own
 * seeded turn. A pad's leaf count and size are those of the scattered build
 * (`padLeafCount`, `fitLeafBudget`, `leafHalfSize`), capped by the sites its
 * twigs offer, so the leaf budget holds; a small tree's short sprays
 * (`twigParamsFor`) carry few leaves, close to their twigs. No blade dips
 * below `SOIL_CLEARANCE`. The leaves' own and the stalks' positions are a
 * function of the tree, never stored, identical on every build.
 *
 * The blade is one palmate card folded into a shallow V; the stalks are thin
 * tubes in the twigs' mesh and bark material, tinted a reddish green. A species
 * with no fine twigs keeps `buildFoliageMesh`'s tufts.
 */

import type { BonsaiTree, Branch, Vec3 } from '../sim/types';
import { branchPoint } from '../sim/geometry';
import type { Season } from '../sim/seasons';
import { getSpecies, speciesSeasonalColor } from '../sim/species';
import { branchBearsPad } from '../sim/tree';
import {
  AUTUMN_SEED_SALT,
  AUTUMN_VARIED_SPECIES,
  LEAF_CARDS,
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
/** A stalk's length as a multiple of the leaf's half-size, from `STALK_LENGTH_MIN` to `STALK_LENGTH_MAX`. */
export const STALK_LENGTH_MIN = 0.9;
export const STALK_LENGTH_MAX = 1.3;
/** A stalk's radius at its base and at the blade, display units, and the points around it. */
export const STALK_RADIUS_BASE = 0.0016;
export const STALK_RADIUS_TIP = 0.001;
export const STALK_RING_SEGMENTS = 3;
/** The blade's axis droops by this much of its length below level, and its face turns up by a seeded roll about the axis up to this, in degrees. */
export const BLADE_DROOP = 0.2;
export const BLADE_ROLL_DEG = 35;
/** A blade's length as a multiple of `TUFT_SIZE` times the leaf's half-size, between these. */
export const BLADE_SIZE_MIN = 0.9;
export const BLADE_SIZE_MAX = 1.15;
/** Where the palmate card's lobes fan from, as a fraction of the card's height up from its foot. */
export const BLADE_PIVOT = 0.375;
/** Mixed into a pad's foliage seed for its leaves' stalk stream, so it never shares the twigs' or the tufts' numbers. */
export const STALK_SEED_SALT = 0x3a8f05c9;

/** The stalk colours of each season: a petiole is green in spring, reddish green in summer, red in autumn. */
export const STALK_COLOURS: Readonly<Record<Season, Rgb>> = {
  spring: { r: 150, g: 150, b: 84 },
  summer: { r: 168, g: 124, b: 84 },
  autumn: { r: 186, g: 84, b: 62 },
  winter: { r: 150, g: 110, b: 80 },
};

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
  /** The blade's half-length, display units. */
  readonly half: number;
}

const DOWN: Vec3 = { x: 0, y: 0, z: -1 };

function add(a: Vec3, b: Vec3, k = 1): Vec3 {
  return { x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

/** The part of a leaf a blade is built from. */
type Blade = Pick<LeafPlacement, 'end' | 'axis' | 'normal' | 'half'>;

/** A blade's centre: its palmate card's pivot, where the lobes fan from, sits at the stalk's end. */
function bladeCentre(p: Blade): Vec3 {
  return add(p.end, p.axis, p.half * (1 - 2 * BLADE_PIVOT));
}

/**
 * A point on a blade's folded card: `x` across it (-1 and 1 its edges, 0 its
 * fold) and `y` along it (-1 its foot, 1 its tip), the edges standing off the
 * fold along the face normal as the tuft cards' do.
 */
function bladePoint(p: Blade, aspect: number, x: number, y: number): Vec3 {
  const across = cross(p.axis, p.normal);
  const width = p.half * aspect;
  const fold = (TUFT_FOLD_DEG * Math.PI) / 180;
  const lift = width * Math.sin(fold) * 0.5 * (x === 0 ? -1 : 1);
  const side = add(bladeCentre(p), across, x * width * Math.cos(fold));
  return add(add(side, p.axis, y * p.half), p.normal, lift);
}

/** The lowest z of a blade's corners and fold. */
function lowestBladeZ(p: Blade, aspect: number): number {
  let low = Infinity;
  for (const x of [-1, 0, 1]) {
    for (const y of [-1, 1]) low = Math.min(low, bladePoint(p, aspect, x, y).z);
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
): [number, number][] {
  const groups: { i: number }[][] = [
    pad.filter(({ s }) => s.tip),
    pad.filter(({ s }) => !s.tip && s.order > 0),
    pad.filter(({ s }) => !s.tip && s.order === 0),
  ];
  const out: [number, number][] = [];
  for (const group of groups) {
    const sites = group.flatMap(({ i }): [number, number][] => [
      [i, 1],
      [i, -1],
    ]);
    const take = Math.min(count - out.length, sites.length);
    for (let k = 0; k < take; k++) {
      const site = sites[Math.floor(((k + 0.5) * sites.length) / take)];
      if (site) out.push(site);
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
  const species = getSpecies(tree.speciesKey);
  if (!params || speciesSeasonalColor(species, season) === undefined) return [];
  const segments = fineTwigSegments(tree, params);
  const out: LeafPlacement[] = [];
  for (const { pad, count } of padCounts(tree)) {
    const own = segments.flatMap((s, i) => (s.pad === pad.id ? [{ s, i }] : []));
    const seed = foliageSeed(tree, pad);
    const size = leafHalfSize(pad.foliage, species.look.leafSizeScale);
    leafSites(own, count).forEach(([twig, side], index) => {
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
      const roll = seededRandom(twig * 40503 + seed + STALK_SEED_SALT).range(0, 2 * Math.PI);
      const out0 = add(
        { x: u.x * Math.cos(roll), y: u.y * Math.cos(roll), z: u.z * Math.cos(roll) },
        v,
        Math.sin(roll),
      );
      const stalk = unit(
        add(
          add({ x: dir.x * 0.6, y: dir.y * 0.6, z: dir.z * 0.6 }, out0, 0.8 * side),
          DOWN,
          0.2 + rng.range(-0.1, 0.1),
        ),
      );
      const back = segment.tip ? 0 : rng.range(0, 0.3);
      const base = {
        x: segment.to.x + (segment.from.x - segment.to.x) * back,
        y: segment.to.y + (segment.from.y - segment.to.y) * back,
        z: segment.to.z + (segment.from.z - segment.to.z) * back,
      };
      const end = add(base, stalk, size * rng.range(STALK_LENGTH_MIN, STALK_LENGTH_MAX));
      const level = Math.hypot(stalk.x, stalk.y) > 0.2 ? stalk : add(stalk, out0, 1);
      const axis = unit({ x: level.x, y: level.y, z: Math.hypot(level.x, level.y) * -BLADE_DROOP });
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
      const half = size * TUFT_SIZE * rng.range(BLADE_SIZE_MIN, BLADE_SIZE_MAX);
      const leaf = { pad: pad.id, index, twig, base, end, axis, normal, half };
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
 * The leaf blades of `realLeafPlacements`: one palmate card each, folded along
 * its axis, tinted the season's Real colour (each leaf its own in a maple's
 * autumn) and darkened toward its pad's inside (`tuftShade`).
 */
export function buildRealLeafMesh(tree: BonsaiTree, season: Season): MeshArrays {
  const list = new TriangleList();
  const species = getSpecies(tree.speciesKey);
  const hex = realSeasonalColour(species.key, season);
  const placements = realLeafPlacements(tree, season);
  if (hex === undefined || placements.length === 0) return list.build();
  const col = hexToRgb(hex);
  const varied = season === 'autumn' && AUTUMN_VARIED_SPECIES.includes(species.key);
  const slot = LEAF_CARDS.indexOf(species.look.leafCard);
  const aspect = species.look.leafAspect;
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
    const centre = bladeCentre(leaf);
    const axisPoint = nearest(line, centre);
    const n = leafNormal({
      x: centre.x - axisPoint.x,
      y: centre.y - axisPoint.y,
      z: centre.z - axisPoint.z,
    });
    const columns = [
      { x: -1, u: 0 },
      { x: 0, u: 0.5 },
      { x: 1, u: 1 },
    ] as const;
    for (let q = 0; q < 2; q++) {
      const a = columns[q];
      const b = columns[q + 1];
      if (!a || !b) continue;
      const quad = [
        { p: bladePoint(leaf, aspect, a.x, -1), u: a.u, v: 0 },
        { p: bladePoint(leaf, aspect, b.x, -1), u: b.u, v: 0 },
        { p: bladePoint(leaf, aspect, b.x, 1), u: b.u, v: 1 },
        { p: bladePoint(leaf, aspect, a.x, 1), u: a.u, v: 1 },
      ];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const at = quad[i];
        if (!at) continue;
        const shade = tuftShade(at.p, axisPoint);
        const tinted = { r: tint.r * shade, g: tint.g * shade, b: tint.b * shade };
        list.vertex(at.p, tinted, n, (slot + at.u) / LEAF_CARDS.length, at.v);
      }
    }
  }
  return list.build();
}

/** The stalks of `realLeafPlacements` as thin tubes, in the season's stalk colour. */
function buildStalkMesh(tree: BonsaiTree, season: Season): MeshArrays {
  const list = new TriangleList();
  const colour = STALK_COLOURS[season];
  for (const leaf of realLeafPlacements(tree, season)) {
    const dir = unit({
      x: leaf.end.x - leaf.base.x,
      y: leaf.end.y - leaf.base.y,
      z: leaf.end.z - leaf.base.z,
    });
    const { u, v } = referenceBasis(dir);
    const a = buildRingWithBasis(leaf.base, STALK_RADIUS_BASE, STALK_RING_SEGMENTS, u, v);
    const b = buildRingWithBasis(leaf.end, STALK_RADIUS_TIP, STALK_RING_SEGMENTS, u, v);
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
 * (`buildRealLeafMesh`) for a species with fine twigs, else `buildFoliageMesh`'s tufts.
 */
export function buildRealFoliageMesh(tree: BonsaiTree, season: Season): MeshArrays {
  return FINE_TWIGS[tree.speciesKey]
    ? buildRealLeafMesh(tree, season)
    : buildFoliageMesh(tree, season, { tufts: true });
}

/**
 * The Real finish's twigs for `tree` in `season`, in its Real branch bark: bare
 * with buds in winter, and in leaf without buds, with the leaves' stalks;
 * empty for a species with no fine twigs.
 */
export function buildRealTwigMesh(tree: BonsaiTree, season: Season): MeshArrays {
  const params = FINE_TWIGS[tree.speciesKey];
  if (!params) return new TriangleList().build();
  if (speciesSeasonalColor(getSpecies(tree.speciesKey), season) === undefined) {
    return buildSeasonTwigMesh(tree, season);
  }
  const bark = realSpeciesBark(tree.speciesKey).branch;
  return concat(buildFineTwigMesh(tree, params, bark), buildStalkMesh(tree, season));
}
