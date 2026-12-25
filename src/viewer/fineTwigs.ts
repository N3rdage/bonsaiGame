/**
 * Fine twigs at the tips of the Real finish's bare trees, as a flat
 * triangle-list array. Pure: no three.js import, so it is unit-tested in Node.
 *
 * The sim's branches end where its pads sit, so a deciduous tree in winter
 * would show only those few straight tubes. Each branch that bears a pad
 * (`branchBearsPad`) gets a seeded spray of fine twigs drawn from its outer
 * part (`from` out to the tip, about where the pad's leaves sit in other
 * seasons): `perPad` twigs leave the branch at alternating sides, each forks `forks` times into two, shorter and
 * thinner at each fork, and the last tips may carry a small bud. They are
 * drawing only: derived from the tree as it is, never stored, never scored,
 * and identical on every build (the seed is the pad's `foliageSeed` salted).
 * A branch with no pad gets none. Each species' shape is a `FineTwigParams`
 * in `FINE_TWIGS`, so another species takes the same generator with its own
 * numbers; a species with no entry draws none.
 *
 * Twigs are drawn in every season: bare in winter (`buildSeasonTwigMesh`), and
 * in leaf with the leaves hanging from them (src/viewer/realLeaves.ts). A small
 * tree's sprays are shorter and finer (`twigParamsFor`).
 */

import type { BonsaiTree, Branch, SpeciesKey, Vec3 } from '../sim/types';
import { branchFrameAt } from '../sim/geometry';
import type { Season } from '../sim/seasons';
import { getSpecies, speciesSeasonalColor } from '../sim/species';
import { branchBearsPad } from '../sim/tree';
import { foliageSeed } from './foliageMesh';
import { TriangleList, unit, type MeshArrays } from './meshArrays';
import type { Rgb } from './potPalette';
import { realDetailScale, realGrowthScale } from './realScale';
import { seededRandom, type SeededRandom } from './seededRandom';
import {
  BARK_TILE_LENGTH,
  branchBaseRadius,
  branchRadiusAt,
  buildRingWithBasis,
  realSpeciesBark,
  referenceBasis,
  stitchRings,
} from './treeMesh';

/** A small bud at each last twig tip: a spindle `length` long, at most `radius` times the tip's radius across. */
export interface FineTwigBud {
  readonly length: number;
  readonly radius: number;
  readonly colour: Rgb;
}

/** One species' fine twigs. Lengths and radii are display units; angles are degrees. */
export interface FineTwigParams {
  /** Twigs leaving each pad-bearing branch, spread evenly from `from` out to its tip. */
  readonly perPad: number;
  /** Where along the branch (0 at its base, 1 at its tip) the first twigs leave it. */
  readonly from: number;
  /** Each twig starts this many of its base radii back inside the branch or twig it grows from, so the join reads grown, not stuck on. */
  readonly sink: number;
  /** Times each twig forks into two, so a spray is `forks + 1` orders deep. */
  readonly forks: number;
  /** A first twig's length. */
  readonly length: number;
  /** Each fork's twigs are this fraction of their parent's length. */
  readonly lengthFalloff: number;
  /** A first twig's base radius as a fraction of the branch's radius where it leaves. */
  readonly radiusFraction: number;
  /** A twig's tip radius as a fraction of its base; a fork's twigs start at its parent's tip radius. */
  readonly taper: number;
  /** No twig is drawn thinner than this. */
  readonly minRadius: number;
  /** A first twig turns from the branch's heading by up to this, to its own side. */
  readonly spreadDeg: number;
  /** A fork's two twigs part by about this either side of their parent's heading. */
  readonly forkDeg: number;
  /** A twig rises by up to this above its heading (and dips by up to a third of it). */
  readonly liftDeg: number;
  /** Points around each twig's rings. */
  readonly ringSegments: number;
  /** The bud at the last tips in winter, or none. */
  readonly bud?: FineTwigBud;
}

/** The maple's: six twigs a pad from 0.12 of the branch out, each forking twice into slim, upswept pairs, with small russet buds. */
export const MAPLE_FINE_TWIGS: FineTwigParams = {
  perPad: 6,
  from: 0.12,
  sink: 2,
  forks: 2,
  length: 0.06,
  lengthFalloff: 0.68,
  radiusFraction: 0.75,
  taper: 0.65,
  minRadius: 0.0018,
  spreadDeg: 55,
  forkDeg: 28,
  liftDeg: 25,
  ringSegments: 3,
  bud: { length: 0.008, radius: 1.8, colour: { r: 100, g: 64, b: 46 } },
};

/** The pine's: five short, stout shoots a pad from 0.15 of the branch out, each forking once at a wide angle, upswept, that carry the needle bundles at their ends. */
export const PINE_FINE_TWIGS: FineTwigParams = {
  perPad: 5,
  from: 0.15,
  sink: 2,
  forks: 1,
  length: 0.045,
  lengthFalloff: 0.7,
  radiusFraction: 0.65,
  taper: 0.75,
  minRadius: 0.0022,
  spreadDeg: 45,
  forkDeg: 32,
  liftDeg: 22,
  ringSegments: 3,
};

/** The species that draw fine twigs in the Real finish, with their shapes. */
export const FINE_TWIGS: Partial<Record<SpeciesKey, FineTwigParams>> = {
  maple: MAPLE_FINE_TWIGS,
  pine: PINE_FINE_TWIGS,
};

/** Mixed into a pad's foliage seed for its twigs' stream, so they never share the leaves' numbers. */
export const TWIG_SEED_SALT = 0x2c1b3c6d;

/** One straight, tapered twig: `from` (sunk `sink` base radii into its parent) to `to`, radius `r0` to `r1`; `tip` when nothing forks from it. */
export interface TwigSegment {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly r0: number;
  readonly r1: number;
  readonly tip: boolean;
  /** The id of the pad-bearing branch whose spray this twig belongs to. */
  readonly pad: number;
  /** How many forks lie between this twig and the branch: 0 for a first twig. */
  readonly order: number;
  /** The index (in `fineTwigSegments`) of the twig this one forks from, or -1 for a first twig. */
  readonly parent: number;
}

const UP: Vec3 = { x: 0, y: 0, z: 1 };
const rad = (deg: number): number => (deg * Math.PI) / 180;

function add(a: Vec3, b: Vec3, k = 1): Vec3 {
  return { x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k };
}

function scale(a: Vec3, k: number): Vec3 {
  return { x: a.x * k, y: a.y * k, z: a.z * k };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

/** `dir` turned by `angle` radians toward the unit vector `side` (perpendicular to it). */
function turn(dir: Vec3, side: Vec3, angle: number): Vec3 {
  return unit(add(scale(dir, Math.cos(angle)), side, Math.sin(angle)));
}

/** `dir` raised by `angle` radians toward vertical (lowered when negative). */
function lift(dir: Vec3, angle: number): Vec3 {
  return unit(add(dir, UP, Math.tan(angle)));
}

function grow(
  out: TwigSegment[],
  rng: SeededRandom,
  p: FineTwigParams,
  pad: number,
  from: Vec3,
  dir: Vec3,
  length: number,
  r0: number,
  forksLeft: number,
  parent: number,
  offset: number,
): void {
  const to = add(from, dir, length);
  const r1 = Math.max(p.minRadius, r0 * p.taper);
  const self = offset + out.length;
  out.push({
    from: add(from, dir, -p.sink * r0),
    to,
    r0,
    r1,
    tip: forksLeft === 0,
    pad,
    order: p.forks - forksLeft,
    parent,
  });
  if (forksLeft === 0) return;
  // The fork's plane: a seeded roll about the parent's heading.
  const { u, v } = referenceBasis(dir);
  const roll = rng.range(0, 2 * Math.PI);
  const side = unit(add(scale(u, Math.cos(roll)), v, Math.sin(roll)));
  for (const sign of [1, -1]) {
    const angle = sign * rad(p.forkDeg) * rng.range(0.7, 1.2);
    const child = lift(turn(dir, side, angle), rad(p.liftDeg) * rng.range(0, 0.5));
    const childLength = length * p.lengthFalloff * rng.range(0.85, 1.15);
    grow(out, rng, p, pad, to, child, childLength, r1, forksLeft - 1, self, offset);
  }
}

/** One pad-bearing branch's twigs, from its own stream. */
function branchTwigs(
  tree: BonsaiTree,
  branch: Branch,
  p: FineTwigParams,
  offset: number,
): TwigSegment[] {
  const out: TwigSegment[] = [];
  const rng = seededRandom(foliageSeed(tree, branch) ^ TWIG_SEED_SALT);
  const base = branchBaseRadius(tree, branch);
  let sideSign = rng.next() < 0.5 ? 1 : -1;
  for (let k = 0; k < p.perPad; k++) {
    // Stratified from `from` out to the tip; the last starts at the tip itself.
    const t =
      k === p.perPad - 1 ? 1 : p.from + (1 - p.from) * ((k + rng.range(0.2, 0.8)) / (p.perPad - 1));
    const { pos, tangent } = branchFrameAt(tree, branch, t);
    const flat = cross(tangent, UP);
    const side = Math.hypot(flat.x, flat.y, flat.z) > 0.05 ? unit(flat) : { x: 1, y: 0, z: 0 };
    // The tip's twig runs on about the branch's heading; the others turn out to alternate sides.
    const spread = k === p.perPad - 1 ? rng.range(-0.25, 0.25) : sideSign * rng.range(0.5, 1);
    const heading = turn(tangent, side, rad(p.spreadDeg) * spread);
    const dir = lift(heading, rad(p.liftDeg) * rng.range(-1 / 3, 1));
    const r0 = Math.max(p.minRadius, branchRadiusAt(branch, t, base) * p.radiusFraction);
    grow(
      out,
      rng,
      p,
      branch.id,
      pos,
      dir,
      p.length * rng.range(0.85, 1.15),
      r0,
      p.forks,
      -1,
      offset,
    );
    sideSign = -sideSign;
  }
  return out;
}

/**
 * `params` sized to `tree` (`realGrowthScale`): a smaller tree's twigs are
 * shorter in proportion, and the thinnest twig and the bud shrink with them,
 * to at least `REAL_DETAIL_FLOOR` of theirs. The twigs per pad and their forks
 * stay, so a small tree's sprays are as full as a grown one's, only smaller. A
 * full-size tree takes `params` as they are.
 */
export function twigParamsFor(tree: BonsaiTree, params: FineTwigParams): FineTwigParams {
  const k = realGrowthScale(tree);
  if (k === 1) return params;
  const detail = realDetailScale(k);
  const { bud } = params;
  return {
    ...params,
    length: params.length * k,
    minRadius: params.minRadius * detail,
    ...(bud ? { bud: { ...bud, length: bud.length * detail } } : {}),
  };
}

/**
 * Every pad-bearing live branch's twigs, in branch order; none for a branch
 * that bears no pad. Sprays are sized to the tree (`twigParamsFor`).
 */
export function fineTwigSegments(tree: BonsaiTree, params: FineTwigParams): TwigSegment[] {
  const sized = twigParamsFor(tree, params);
  const out: TwigSegment[] = [];
  for (const b of tree.branches) {
    if (!b.dead && branchBearsPad(tree, b)) out.push(...branchTwigs(tree, b, sized, out.length));
  }
  return out;
}

/** A twig's tube, two rings square to it, with bark texture coordinates along it. */
function addTwig(list: TriangleList, s: TwigSegment, segments: number, bark: Rgb): void {
  const dir = unit({ x: s.to.x - s.from.x, y: s.to.y - s.from.y, z: s.to.z - s.from.z });
  const { u, v } = referenceBasis(dir);
  const a = buildRingWithBasis(s.from, s.r0, segments, u, v);
  const b = buildRingWithBasis(s.to, s.r1, segments, u, v);
  const length = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y, s.to.z - s.from.z);
  stitchRings(list, a, b, bark, 0, length / BARK_TILE_LENGTH);
}

/** A bud on a tip: the tip's ring swelling to `bud.radius` of it, then closing to a point. */
function addBud(list: TriangleList, s: TwigSegment, segments: number, bud: FineTwigBud): void {
  const dir = unit({ x: s.to.x - s.from.x, y: s.to.y - s.from.y, z: s.to.z - s.from.z });
  const { u, v } = referenceBasis(dir);
  const swell = add(s.to, dir, bud.length * 0.35);
  const point = add(s.to, dir, bud.length);
  const neck = buildRingWithBasis(s.to, s.r1, segments, u, v);
  const belly = buildRingWithBasis(swell, s.r1 * bud.radius, segments, u, v);
  stitchRings(list, neck, belly, bud.colour);
  const normals = belly.map((p) => unit({ x: p.x - swell.x, y: p.y - swell.y, z: p.z - swell.z }));
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    const p1 = belly[i];
    const p2 = belly[j];
    const n1 = normals[i];
    const n2 = normals[j];
    if (!p1 || !p2 || !n1 || !n2) continue;
    list.vertex(p1, bud.colour, n1);
    list.vertex(p2, bud.colour, n2);
    list.vertex(point, bud.colour, dir);
  }
}

/** The twigs of `fineTwigSegments` as bark tubes in `bark`, with `params.bud` on every last tip when `buds`. */
export function buildFineTwigMesh(
  tree: BonsaiTree,
  params: FineTwigParams,
  bark: Rgb | ((s: TwigSegment) => Rgb),
  buds = false,
  keep?: ReadonlySet<number>,
): MeshArrays {
  const list = new TriangleList();
  fineTwigSegments(tree, params).forEach((s, i) => {
    if (keep && !keep.has(i)) return;
    addTwig(list, s, params.ringSegments, typeof bark === 'function' ? bark(s) : bark);
    if (buds && s.tip && params.bud) addBud(list, s, params.ringSegments, params.bud);
  });
  return list.build();
}

/**
 * The Real finish's fine twigs for `tree` in `season`, in its Real branch bark
 * (`realSpeciesBark`) with buds: drawn only while its species is bare that
 * season and has a `FINE_TWIGS` entry, else empty.
 */
export function buildSeasonTwigMesh(tree: BonsaiTree, season: Season): MeshArrays {
  const params = FINE_TWIGS[tree.speciesKey];
  const bare = speciesSeasonalColor(getSpecies(tree.speciesKey), season) === undefined;
  if (!params || !bare) return new TriangleList().build();
  return buildFineTwigMesh(tree, params, realSpeciesBark(tree.speciesKey).branch, true);
}
