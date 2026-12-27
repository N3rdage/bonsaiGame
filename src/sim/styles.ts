/**
 * Traditional bonsai styles. The player picks a target style per tree
 * (BonsaiTree.targetStyle), and the scorer feeds the tree into the style's
 * `score(tree)` function as one weighted criterion.
 *
 * Each style's `score(tree)` returns a 0..1 conformance value. Trunk-shape
 * styles (informal_upright, slanting, cascade, and windswept's lean) read the trunk's curve via
 * trunkFrames(tree), the same parallel-transported frame walk that drives the
 * renderer, so what the player sees IS what they're scored on. The
 * formal_upright also reads the crown's triangular outline through crownShape. The
 * multi-trunk styles (twin_trunk, clump, and windswept's secondary trunks)
 * read each secondary trunk's frames the same way, through trunkFramesOf.
 *
 * Ported from archive/gamemaker/scripts/scr_styles_data/scr_styles_data.gml.
 */

import type { BonsaiTree, GameState, Style, StyleKey } from './types';
import { DISPLAY_SCALE, trunkFrames, trunkFramesOf } from './geometry';
import { crownShape } from './crownShape';
import { potFouling } from './pots';
import { rootPathLengthCm } from './rock';
import { branchBearsPad, trunkAttachFraction, trunkBranches, twigsOf } from './tree';
import { clamp, darccos, dcos, degToRad } from './vec3';

/** Lean from vertical, in degrees, of a tangent's z component. */
function leanDeg(tangentZ: number): number {
  return darccos(clamp(tangentZ, -1, 1));
}

/** A broom's top third: branches from this fraction of trunk height up. */
export const BROOM_UPPER_FRACTION = 0.66;
/** What a broom's branches (high and spread) earn on their own; its crown earns the rest. */
export const BROOM_BRANCH_SHARE = 0.5;

/**
 * A broom's crown, 0..1: the mean of the share of its top-third branches that
 * carry a twig and the share of its pad-bearing length (twigs, or branches
 * with none) that grows from the top third.
 */
export function broomCrown(tree: BonsaiTree): number {
  const upper = trunkBranches(tree).filter(
    (b) => b.originY / tree.trunk.heightCm >= BROOM_UPPER_FRACTION,
  );
  const twigged = upper.filter((b) => twigsOf(tree, b.id).length > 0).length;
  const twigShare = upper.length === 0 ? 0 : twigged / upper.length;

  let padCm = 0;
  let highPadCm = 0;
  for (const branch of tree.branches) {
    if (!branchBearsPad(tree, branch)) continue;
    padCm += branch.length;
    if (trunkAttachFraction(tree, branch) >= BROOM_UPPER_FRACTION) highPadCm += branch.length;
  }
  const padCover = padCm > 0 ? highPadCm / padCm : 0;
  return (twigShare + padCover) / 2;
}

/** A literati's green grows from the top of the trunk: branches from this fraction of its height up. */
export const LITERATI_UPPER_FRACTION = 0.6;
/** A literati's trunk, height against girth (mm of height per mm of girth), scores full marks in this band, falling to nothing `falloff` either side. */
export const LITERATI_SLENDER_BAND = { lo: 10, hi: 16, falloff: 5 } as const;
/** A literati's count of trunk branches scores full marks in this band, falling to nothing `falloff` either side. */
export const LITERATI_BRANCH_BAND = { lo: 2, hi: 4, falloff: 3 } as const;
/** What a literati with its green at the top earns before its trunk and branches count; the green gates the whole score. */
export const LITERATI_BASE_SHARE = 0.5;
/** What a slender trunk earns a literati. */
export const LITERATI_SLENDER_SHARE = 0.3;
/** What few branches earn a literati. */
export const LITERATI_FEW_SHARE = 0.2;

/**
 * The share, 0..1, of a tree's foliage that grows from the top of its trunk
 * (LITERATI_UPPER_FRACTION up). Each pad counts as its foliage times its
 * length, so stripped branches count as bare; jin and pruned branches bear no
 * pad. 0 when nothing bears foliage.
 */
export function literatiGreenAtTop(tree: BonsaiTree): number {
  let total = 0;
  let top = 0;
  for (const branch of tree.branches) {
    if (!branchBearsPad(tree, branch)) continue;
    const green = branch.foliage * branch.length;
    total += green;
    if (trunkAttachFraction(tree, branch) >= LITERATI_UPPER_FRACTION) top += green;
  }
  return total > 0 ? top / total : 0;
}

/**
 * What the crown's triangular silhouette (`crownShape(tree).triangleFit`) earns a formal
 * upright tree; the branches' alternation earns the rest.
 */
export const FORMAL_UPRIGHT_CROWN_SHARE = 0.25;

/** What a windswept tree's sweep earns with an upright trunk; the trunk's lean earns the rest. */
export const WINDSWEPT_BRANCH_SHARE = 0.4;
/** A windswept trunk's top leans in this band, in degrees, falling to nothing `falloff` either side. */
export const WINDSWEPT_LEAN_BAND = { lo: 15, hi: 45, falloff: 15 } as const;

/** 1 inside WINDSWEPT_LEAN_BAND, linear to 0 at `falloff` degrees outside it. */
export function windsweptLeanBand(lean: number): number {
  const { lo, hi, falloff } = WINDSWEPT_LEAN_BAND;
  return band(lean, lo, hi, falloff);
}

/** 1 inside [lo, hi], linear to 0 at `falloff` outside it. */
function band(value: number, lo: number, hi: number, falloff: number): number {
  return Math.max(0, 1 - Math.max(lo - value, value - hi, 0) / falloff);
}

/** A secondary trunk's top leaning less than this, in degrees from vertical, leans no way. */
export const SECONDARY_UPRIGHT_DEG = 1;

/**
 * The world heading, in radians, the top of secondary trunk `trunkId` leans
 * toward; undefined when its top stands within SECONDARY_UPRIGHT_DEG of vertical.
 */
function secondaryLeanHeading(tree: BonsaiTree, trunkId: number): number | undefined {
  const frames = trunkFramesOf(tree, trunkId);
  const apex = frames[frames.length - 1];
  if (apex === undefined || leanDeg(apex.tangent.z) < SECONDARY_UPRIGHT_DEG) return undefined;
  return Math.atan2(apex.tangent.y, apex.tangent.x);
}

/**
 * Where the top of secondary trunk `trunkId` sits beside the main trunk, as a
 * horizontal offset in world units: from the main trunk's sample nearest its
 * top's height to its top.
 */
export function secondaryTopOffset(
  tree: BonsaiTree,
  trunkId: number,
): { readonly x: number; readonly y: number } {
  const own = trunkFramesOf(tree, trunkId);
  const top = own[own.length - 1];
  if (top === undefined) return { x: 0, y: 0 };
  let nearest = top.pos;
  let gap = Infinity;
  for (const frame of trunkFrames(tree)) {
    const dz = Math.abs(frame.pos.z - top.pos.z);
    if (dz < gap) {
      gap = dz;
      nearest = frame.pos;
    }
  }
  return { x: top.pos.x - nearest.x, y: top.pos.y - nearest.y };
}

/** A twin trunk's secondary splits at or below this fraction of the main trunk's height, falling to nothing `falloff` higher. */
export const TWIN_TRUNK_SPLIT = { hi: 0.2, falloff: 0.2 } as const;
/** A twin trunk's secondary is this fraction of the main trunk's height, falling to nothing `falloff` either side. */
export const TWIN_TRUNK_HEIGHT_BAND = { lo: 0.6, hi: 0.85, falloff: 0.25 } as const;
/** A clump's count of secondary trunks scores full marks in this band, falling to nothing `falloff` either side. */
export const CLUMP_TRUNK_BAND = { lo: 2, hi: 4, falloff: 2 } as const;

/** A root-over-rock tree's count of roots scores full marks in this band, falling to nothing `falloff` either side. */
export const ROOT_OVER_ROCK_ROOT_BAND = { lo: 3, hi: 5, falloff: 2 } as const;
/** A root-over-rock tree's mean root girth, as a fraction of the trunk's girth, scores full marks in this band, falling to nothing `falloff` either side. */
export const ROOT_OVER_ROCK_GIRTH_BAND = { lo: 0.3, hi: 0.7, falloff: 0.3 } as const;

export const STYLE_KEYS: readonly StyleKey[] = [
  'formal_upright',
  'informal_upright',
  'slanting',
  'cascade',
  'broom',
  'windswept',
  'twin_trunk',
  'clump',
  'root_over_rock',
  'literati',
];

export const STYLES: Record<StyleKey, Style> = {
  formal_upright: {
    key: 'formal_upright',
    displayName: 'Formal Upright (Chokkan)',
    description: 'Straight vertical trunk; branches alternating evenly.',
    score(tree: BonsaiTree): number {
      // Reward consecutive branches (sorted by height) that point in
      // opposite directions.
      const sorted = trunkBranches(tree).sort((a, b) => a.originY - b.originY);
      const n = sorted.length;
      if (n < 2) return 0.5;

      let sum = 0;
      for (let i = 0; i < n - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        if (a === undefined || b === undefined) continue;
        let diff = Math.abs(a.angle - b.angle);
        diff = Math.min(diff, 360 - diff); // shortest arc, [0..180]
        sum += diff / 180; // 1.0 when opposite, 0 when same dir
      }
      const alternation = sum / (n - 1);
      return (
        (1 - FORMAL_UPRIGHT_CROWN_SHARE) * alternation +
        FORMAL_UPRIGHT_CROWN_SHARE * crownShape(tree).triangleFit
      );
    },
  },
  informal_upright: {
    key: 'informal_upright',
    displayName: 'Informal Upright (Moyogi)',
    description: 'Gently curved trunk; the most natural form.',
    score(tree: BonsaiTree): number {
      // Reward visible curve along the trunk that returns to vertical at the
      // apex: the S-curve silhouette of a Moyogi. Two factors multiplied:
      //  - max lean along the trunk peaks at ~25 degrees (gentle curve)
      //  - apex lean stays near vertical
      const frames = trunkFrames(tree);
      const apex = frames[frames.length - 1];
      if (frames.length < 2 || apex === undefined) return 0;
      let maxLean = 0;
      for (const frame of frames) {
        const l = leanDeg(frame.tangent.z);
        if (l > maxLean) maxLean = l;
      }
      const apexLean = leanDeg(apex.tangent.z);
      const curveScore = Math.max(0, 1 - Math.abs(maxLean - 25) / 25);
      const uprightScore = Math.max(0, 1 - apexLean / 30);
      return curveScore * uprightScore;
    },
  },
  slanting: {
    key: 'slanting',
    displayName: 'Slanting (Shakan)',
    description: 'Trunk leans noticeably to one side.',
    score(tree: BonsaiTree): number {
      // Reward an apex that leans in the 25..45 degree band, with bend
      // events all pointing the same direction (no S-curve).
      const frames = trunkFrames(tree);
      const apex = frames[frames.length - 1];
      if (frames.length < 2 || apex === undefined) return 0;
      const apexLean = leanDeg(apex.tangent.z);

      // Plateau 25..45 degrees, falls off outside.
      const leanScore = Math.max(0, 1 - Math.max(Math.abs(apexLean - 35) - 10, 0) / 30);

      // Direction consistency: cosine-mean of bend-event angles relative to
      // the first event. 1 = perfectly aligned, 0 or negative = scattered or
      // reversing.
      const movement = tree.trunk.movement;
      const firstEvent = movement[0];
      if (firstEvent === undefined) return 0;
      const ref = firstEvent.angleDeg;
      let consistent = 0;
      for (const ev of movement) {
        consistent += dcos(ev.angleDeg - ref);
      }
      const consistency = Math.max(0, consistent / movement.length);

      return leanScore * consistency;
    },
  },
  cascade: {
    key: 'cascade',
    displayName: 'Cascade (Kengai)',
    description: "Main growth descends below the pot's rim.",
    score(tree: BonsaiTree, state: GameState): number {
      // Reward the trunk tip dropping below the base. Full marks at a drop
      // equal to ~half the trunk's arc length below the base (a textbook
      // Kengai descent). Linear scale below that. The drop is then multiplied
      // by the share of every trunk's below-soil samples that clear the pot's
      // rim (potFouling): a trunk running down through the pot scores in
      // proportion to how little of its descent is inside it.
      const frames = trunkFrames(tree);
      const base = frames[0];
      const apex = frames[frames.length - 1];
      if (frames.length < 2 || base === undefined || apex === undefined) return 0;
      const drop = base.pos.z - apex.pos.z;
      if (drop <= 0) return 0;
      const arc = (tree.trunk.heightCm / 100) * DISPLAY_SCALE;
      if (arc <= 0) return 0;
      const { fouled, below } = potFouling(tree, state);
      const clearance = below === 0 ? 1 : 1 - fouled / below;
      return clamp(drop / (arc * 0.5), 0, 1) * clearance;
    },
  },
  broom: {
    key: 'broom',
    displayName: 'Broom (Hokidachi)',
    description: 'Straight trunk fans into a dome of branches.',
    score(tree: BonsaiTree): number {
      const branches = trunkBranches(tree);
      const n = branches.length;
      if (n === 0 || tree.trunk.heightCm <= 0) return 0;

      // The branch part, two factors multiplied: branches in the upper third
      // of the trunk, and a wide radial spread of angles. It earns
      // BROOM_BRANCH_SHARE on its own; the crown (twigs and pads up top)
      // earns the rest.
      let upper = 0;
      let sx = 0;
      let sy = 0;
      for (const branch of branches) {
        const t = branch.originY / tree.trunk.heightCm;
        if (t >= BROOM_UPPER_FRACTION) upper += 1;
        const a = degToRad(branch.angle);
        sx += Math.cos(a);
        sy += Math.sin(a);
      }
      const upperFrac = upper / n;
      const r = Math.sqrt(sx * sx + sy * sy) / n;
      const spread = 1 - r; // 1 = wide, 0 = bunched
      return (
        upperFrac * spread * (BROOM_BRANCH_SHARE + (1 - BROOM_BRANCH_SHARE) * broomCrown(tree))
      );
    },
  },
  windswept: {
    key: 'windswept',
    displayName: 'Windswept (Fukinagashi)',
    description: 'All growth swept in one direction.',
    score(tree: BonsaiTree): number {
      if (trunkBranches(tree).length < 2) return 0.5;

      // Sweep: the mean resultant length of every branch's and twig's
      // heading (1 = all one way, 0 = scattered). Branch and twig angles are
      // both world headings, so they sum directly. Each secondary trunk adds
      // the heading its top leans toward, so one leaning with the rest adds
      // to the sweep and one leaning against it takes away. A secondary
      // wired back upright leans no way and adds nothing.
      const headings = tree.branches.map((branch) => degToRad(branch.angle));
      tree.secondaryTrunks.forEach((_, trunkId) => {
        const heading = secondaryLeanHeading(tree, trunkId);
        if (heading !== undefined) headings.push(heading);
      });
      let sx = 0;
      let sy = 0;
      for (const a of headings) {
        sx += Math.cos(a);
        sy += Math.sin(a);
      }
      const sweep = Math.sqrt(sx * sx + sy * sy) / headings.length;

      // Lean: the trunk's top leaning in the band, the way the growth is
      // swept. An upright trunk has no lean to agree with.
      const frames = trunkFrames(tree);
      const apex = frames[frames.length - 1];
      if (apex === undefined) return 0;
      const leanBand = windsweptLeanBand(leanDeg(apex.tangent.z));
      const agreement = Math.max(
        0,
        Math.cos(Math.atan2(apex.tangent.y, apex.tangent.x) - Math.atan2(sy, sx)),
      );
      const leanPart = leanBand * agreement;
      return sweep * (WINDSWEPT_BRANCH_SHARE + (1 - WINDSWEPT_BRANCH_SHARE) * leanPart);
    },
  },
  twin_trunk: {
    key: 'twin_trunk',
    displayName: 'Twin Trunk (Sokan)',
    description: 'Two trunks from one root, the second smaller.',
    score(tree: BonsaiTree): number {
      // Exactly one secondary trunk, else 0. Then four factors multiplied:
      //  - split: where it leaves the main trunk, as a fraction of the main
      //    trunk's height, at or below TWIN_TRUNK_SPLIT.hi
      //  - height: its height over the main trunk's in TWIN_TRUNK_HEIGHT_BAND
      //  - thinner: 1 when its girth is below the main trunk's, else 0
      //  - clear: 1 when its top stays on the side it split toward (its
      //    secondaryTopOffset points along its heading), 0 when it crosses
      const [twin] = tree.secondaryTrunks;
      const main = tree.trunk;
      if (twin === undefined || tree.secondaryTrunks.length !== 1 || main.heightCm <= 0) return 0;
      const { hi, falloff } = TWIN_TRUNK_SPLIT;
      const split = band(twin.originCm / main.heightCm, 0, hi, falloff);
      const ratio = TWIN_TRUNK_HEIGHT_BAND;
      const height = band(twin.heightCm / main.heightCm, ratio.lo, ratio.hi, ratio.falloff);
      const thinner = twin.girthMm < main.girthMm ? 1 : 0;
      const offset = secondaryTopOffset(tree, 0);
      const a = degToRad(twin.angleDeg);
      const clear = offset.x * Math.cos(a) + offset.y * Math.sin(a) > 0 ? 1 : 0;
      return split * height * thinner * clear;
    },
  },
  clump: {
    key: 'clump',
    displayName: 'Clump (Kabudachi)',
    description: 'Three to five trunks from one root.',
    score(tree: BonsaiTree): number {
      // Three factors multiplied:
      //  - count: the number of secondary trunks in CLUMP_TRUNK_BAND
      //  - shorter: the share of secondaries shorter than the main trunk
      //  - spread: 1 minus the mean resultant length of the directions of
      //    their secondaryTopOffsets (1 = tops all round the main trunk,
      //    0 = all to one side)
      const n = tree.secondaryTrunks.length;
      if (n === 0) return 0;
      const { lo, hi, falloff } = CLUMP_TRUNK_BAND;
      const count = band(n, lo, hi, falloff);
      const shorter =
        tree.secondaryTrunks.filter((t) => t.heightCm < tree.trunk.heightCm).length / n;
      let sx = 0;
      let sy = 0;
      tree.secondaryTrunks.forEach((_, trunkId) => {
        const { x, y } = secondaryTopOffset(tree, trunkId);
        const len = Math.hypot(x, y);
        if (len === 0) return;
        sx += x / len;
        sy += y / len;
      });
      const spread = 1 - Math.hypot(sx, sy) / n;
      return count * shorter * spread;
    },
  },
  root_over_rock: {
    key: 'root_over_rock',
    displayName: 'Root over Rock (Sekijoju)',
    description: 'Roots clasp a rock on their way down to the soil.',
    score(tree: BonsaiTree): number {
      // No rock or no roots scores 0. Then three factors multiplied:
      //  - count: the number of roots in ROOT_OVER_ROCK_ROOT_BAND
      //  - exposure: the mean over roots of the share of the rock's path
      //    (rootPathLengthCm) the root shows bare, at most 1 each
      //  - girth: the mean root girth over the trunk's girth in
      //    ROOT_OVER_ROCK_GIRTH_BAND (0 for a trunk with no girth)
      const { rock, roots } = tree;
      if (rock === null || roots.length === 0 || tree.trunk.girthMm <= 0) return 0;
      const rootBand = ROOT_OVER_ROCK_ROOT_BAND;
      const count = band(roots.length, rootBand.lo, rootBand.hi, rootBand.falloff);
      const path = rootPathLengthCm(rock);
      const exposure =
        roots.reduce((sum, root) => sum + Math.min(1, root.exposedCm / path), 0) / roots.length;
      const meanGirth = roots.reduce((sum, root) => sum + root.girthMm, 0) / roots.length;
      const g = ROOT_OVER_ROCK_GIRTH_BAND;
      const girth = band(meanGirth / tree.trunk.girthMm, g.lo, g.hi, g.falloff);
      return count * exposure * girth;
    },
  },
  literati: {
    key: 'literati',
    displayName: 'Literati (Bunjin)',
    description: 'A tall, slender trunk with few branches; its green only near the top.',
    score(tree: BonsaiTree): number {
      // The green at the top of the trunk gates the score: with none up
      // there it is 0. What it multiplies is a base share plus two parts: a
      // slender trunk (height against girth in LITERATI_SLENDER_BAND) and
      // few branches (LITERATI_BRANCH_BAND).
      const { heightCm, girthMm } = tree.trunk;
      const { lo: sLo, hi: sHi, falloff: sFall } = LITERATI_SLENDER_BAND;
      const slender = girthMm > 0 ? band((heightCm * 10) / girthMm, sLo, sHi, sFall) : 0;
      const { lo: bLo, hi: bHi, falloff: bFall } = LITERATI_BRANCH_BAND;
      const few = band(trunkBranches(tree).length, bLo, bHi, bFall);
      return (
        literatiGreenAtTop(tree) *
        (LITERATI_BASE_SHARE + LITERATI_SLENDER_SHARE * slender + LITERATI_FEW_SHARE * few)
      );
    },
  },
};

export function getStyle(key: StyleKey): Style {
  return STYLES[key];
}

/** Lookup by an untrusted string (e.g. a save's targetStyle); undefined when unknown. */
export function findStyle(key: string): Style | undefined {
  return STYLE_KEYS.includes(key as StyleKey) ? STYLES[key as StyleKey] : undefined;
}
