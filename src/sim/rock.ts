/**
 * Root over rock: a tree planted over a rock stands on its top, and its
 * exposed roots run from the trunk base down the rock's face to the soil.
 * Growth (growth.ts) lengthens and thickens the roots; this module plants the
 * tree over the rock and measures the rock.
 */

import { inventoryHas, inventoryRemove } from './inventory';
import { baseHeading, inForest } from './pots';
import { markDirty } from './tree';
import type { BonsaiTree, GameState, Rng, Rock, Root } from './types';

/** A tree planted over a rock starts with ROCK_ROOTS_MIN to ROCK_ROOTS_MAX roots. */
export const ROCK_ROOTS_MIN = 3;
export const ROCK_ROOTS_MAX = 5;
/** A new rock's height and width bands, cm; a new rock's size is whole cm within them. */
export const ROCK_HEIGHT_MIN_CM = 6;
export const ROCK_HEIGHT_MAX_CM = 9;
export const ROCK_WIDTH_MIN_CM = 12;
export const ROCK_WIDTH_MAX_CM = 16;
/** A new rock's seed is a whole number below this. */
const ROCK_SEED_LIMIT = 10000;
/** A new root's length, cm: a stub over the rock's top. */
export const ROOT_START_LENGTH_CM = 1;
/** A new root's girth, mm, no thicker than the trunk. */
export const ROOT_START_GIRTH_MM = 1;
/** Degrees either side of its even share of the circle a new root's heading may turn. */
export const ROOT_ANGLE_JITTER_DEG = 15;

/**
 * The length of a root's path from the rock's top down its face to the soil,
 * cm: the rock's height plus half its width, for the run across the top to
 * the rock's edge.
 */
export function rootPathLengthCm(rock: Rock): number {
  return rock.heightCm + rock.widthCm / 2;
}

/**
 * Plants `tree` over `rock`, replacing any rock and roots it had: it gets
 * ROCK_ROOTS_MIN to ROCK_ROOTS_MAX new roots, spread evenly around the trunk
 * base from a random heading, each turned up to ROOT_ANGLE_JITTER_DEG either
 * way, ROOT_START_LENGTH_CM long, ROOT_START_GIRTH_MM thick (or the trunk's
 * girth, if thinner) and with none of it yet above the soil.
 */
export function plantOverRock(tree: BonsaiTree, rock: Rock, rng: Rng = Math.random): void {
  const span = ROCK_ROOTS_MAX - ROCK_ROOTS_MIN + 1;
  const count = ROCK_ROOTS_MIN + Math.min(span - 1, Math.floor(rng() * span));
  const start = rng() * 360;
  const roots: Root[] = [];
  for (let i = 0; i < count; i++) {
    const jitter = (rng() * 2 - 1) * ROOT_ANGLE_JITTER_DEG;
    roots.push({
      angleDeg: baseHeading(start + (i * 360) / count + jitter),
      lengthCm: ROOT_START_LENGTH_CM,
      girthMm: Math.min(ROOT_START_GIRTH_MM, tree.trunk.girthMm),
      exposedCm: 0,
    });
  }
  tree.rock = { ...rock };
  tree.roots = roots;
  markDirty(tree);
}

function drawWholeCm(min: number, max: number, rng: Rng): number {
  return min + Math.min(max - min, Math.floor(rng() * (max - min + 1)));
}

/**
 * A new rock from the shop: height and width drawn uniformly, in whole cm,
 * from the ROCK_HEIGHT and ROCK_WIDTH bands, and a whole-number seed for its
 * look.
 */
export function newRock(rng: Rng = Math.random): Rock {
  return {
    heightCm: drawWholeCm(ROCK_HEIGHT_MIN_CM, ROCK_HEIGHT_MAX_CM, rng),
    widthCm: drawWholeCm(ROCK_WIDTH_MIN_CM, ROCK_WIDTH_MAX_CM, rng),
    seed: Math.min(ROCK_SEED_LIMIT - 1, Math.floor(rng() * ROCK_SEED_LIMIT)),
  };
}

export type OverRockStatus = 'ok' | 'in_forest' | 'on_rock' | 'no_rock';

/**
 * Whether `tree` can be planted over a rock from the inventory: not in a
 * forest, not already over a rock (its roots would be thrown away), and a
 * rock in stock. The season is the repot's own gate.
 */
export function overRockCheck(tree: BonsaiTree, state: GameState): OverRockStatus {
  if (inForest(state, tree)) return 'in_forest';
  if (tree.rock !== null) return 'on_rock';
  if (!inventoryHas(state.inventory, 'rock', 1)) return 'no_rock';
  return 'ok';
}

/**
 * Plant `tree` over a new rock taken from the inventory (`plantOverRock`).
 * Consumes the rock. Refuses, changing nothing, unless `overRockCheck` is
 * `ok`. The repot's season gate is `repotTree`'s.
 */
export function plantOverNewRock(
  tree: BonsaiTree,
  state: GameState,
  rng: Rng = Math.random,
): OverRockStatus {
  const status = overRockCheck(tree, state);
  if (status !== 'ok') return status;
  if (!inventoryRemove(state.inventory, 'rock', 1)) return 'no_rock';
  plantOverRock(tree, newRock(rng), rng);
  return 'ok';
}

/** Cm of soil one uncovering step takes down, baring that much more of every root. */
export const UNCOVER_STEP_CM = 2;
/** The most steps one repot may take. */
export const UNCOVER_MAX_STEPS = 3;
/**
 * Vitality lost for every step past the first in one repot. A repot comes at
 * most once a year (spring is 28 days and the repot cooldown is 60), so steps
 * past the first in one repot are more than one step a year: the first is
 * free, the rest stress the tree.
 */
export const UNCOVER_EXTRA_STEP_VITALITY = 10;

export type UncoverStatus = 'ok' | 'no_rock' | 'all_exposed';

/**
 * Whether the roots of `tree` can be uncovered: it stands on a rock, and some
 * root is not yet bare to its full length. A rock with no roots has nothing
 * left to uncover.
 */
export function uncoverCheck(tree: BonsaiTree): UncoverStatus {
  if (tree.rock === null) return 'no_rock';
  if (tree.roots.every((root) => root.exposedCm >= root.lengthCm)) return 'all_exposed';
  return 'ok';
}

/** Whether `steps` is a whole number of uncovering steps a repot may take. */
export function uncoverStepsValid(steps: number): boolean {
  return Number.isInteger(steps) && steps >= 1 && steps <= UNCOVER_MAX_STEPS;
}

/** Chance, per uncovering step, that the bared soil shows a new root. */
export const ROOT_REVEAL_CHANCE = 0.25;
/**
 * The most roots a tree on a rock may have: where the root-over-rock count
 * factor reaches 0, so a player can overshoot and has a reason to remove one.
 */
export const ROCK_ROOTS_CAP = 7;

/** The heading at the middle of the widest angular gap between the (some) `roots`, degrees. */
function widestGapHeading(roots: readonly Root[]): number {
  const headings = roots.map((root) => baseHeading(root.angleDeg)).sort((a, b) => a - b);
  const first = headings[0] ?? 0;
  let best = 0;
  let bestGap = -1;
  headings.forEach((heading, i) => {
    const next = headings[i + 1] ?? first + 360;
    if (next - heading > bestGap) {
      bestGap = next - heading;
      best = heading + bestGap / 2;
    }
  });
  return baseHeading(best);
}

/**
 * Take the soil down `steps` steps of UNCOVER_STEP_CM: every root's
 * `exposedCm` rises by that much, capped at its length. Every step past the
 * first costs UNCOVER_EXTRA_STEP_VITALITY vitality, to a floor of 0. Then each
 * step has a ROOT_REVEAL_CHANCE (drawn with `rng`) of showing a new root, while
 * the tree has fewer than ROCK_ROOTS_CAP: it lies in the middle of the widest
 * gap between the roots, as long as the shortest root, as thick as a new root
 * (or the trunk, if thinner), and bare as far as the soil came down. Refuses,
 * changing nothing, unless `uncoverCheck` is `ok` (returning its status) and
 * `steps` is valid (returning `bad_steps`). The repot's season gate is
 * `repotTree`'s.
 */
export function uncoverRoots(
  tree: BonsaiTree,
  steps: number,
  rng: Rng = Math.random,
): UncoverStatus | 'bad_steps' {
  const status = uncoverCheck(tree);
  if (status !== 'ok') return status;
  if (!uncoverStepsValid(steps)) return 'bad_steps';
  const bared = steps * UNCOVER_STEP_CM;
  for (const root of tree.roots) {
    root.exposedCm = Math.min(root.lengthCm, root.exposedCm + bared);
  }
  for (let step = 0; step < steps; step++) {
    if (rng() >= ROOT_REVEAL_CHANCE || tree.roots.length >= ROCK_ROOTS_CAP) continue;
    // A tree with no roots has nothing to uncover, so there is always a root to go by here.
    const lengthCm = Math.min(...tree.roots.map((root) => root.lengthCm));
    tree.roots.push({
      angleDeg: widestGapHeading(tree.roots),
      lengthCm,
      girthMm: Math.min(ROOT_START_GIRTH_MM, tree.trunk.girthMm),
      exposedCm: Math.min(lengthCm, bared),
    });
  }
  tree.vitality = Math.max(0, tree.vitality - (steps - 1) * UNCOVER_EXTRA_STEP_VITALITY);
  markDirty(tree);
  return 'ok';
}

/** A tree on a rock keeps at least this many roots. */
export const ROOT_REMOVE_MIN_ROOTS = 1;
/** Vitality lost by removing a root, to a floor of 0. */
export const ROOT_REMOVE_VITALITY = 5;

export type RemoveRootStatus = 'ok' | 'no_rock' | 'last_root';

/** Whether a root of `tree` can be removed: it stands on a rock and keeps ROOT_REMOVE_MIN_ROOTS. */
export function removeRootCheck(tree: BonsaiTree): RemoveRootStatus {
  if (tree.rock === null) return 'no_rock';
  if (tree.roots.length <= ROOT_REMOVE_MIN_ROOTS) return 'last_root';
  return 'ok';
}

/** The index of the root `removeRoot` takes: the thinnest, the shortest of equals, then the first. */
function rootToRemove(roots: readonly Root[]): number {
  let pick = 0;
  roots.forEach((root, i) => {
    const best = roots[pick];
    if (
      best !== undefined &&
      (root.girthMm < best.girthMm ||
        (root.girthMm === best.girthMm && root.lengthCm < best.lengthCm))
    ) {
      pick = i;
    }
  });
  return pick;
}

/**
 * `uncoverCheck` for `tree` as it will be once `removeRoot` has taken its
 * root: a repot that removes a root and uncovers in one go is checked on what
 * is left, so it never removes the last root with soil left on it and then
 * uncovers nothing. Without a root to spare it is `uncoverCheck` itself.
 */
export function uncoverCheckAfterRemoval(tree: BonsaiTree): UncoverStatus {
  if (removeRootCheck(tree) !== 'ok') return uncoverCheck(tree);
  const pick = rootToRemove(tree.roots);
  return uncoverCheck({ ...tree, roots: tree.roots.filter((_, i) => i !== pick) });
}

/**
 * Remove the thinnest root of `tree` (the shortest of equals, then the lowest
 * index), at a cost of ROOT_REMOVE_VITALITY vitality, to a floor of 0. Refuses,
 * changing nothing, unless `removeRootCheck` is `ok`. The repot's season gate
 * is `repotTree`'s.
 */
export function removeRoot(tree: BonsaiTree): RemoveRootStatus {
  const status = removeRootCheck(tree);
  if (status !== 'ok') return status;
  tree.roots.splice(rootToRemove(tree.roots), 1);
  tree.vitality = Math.max(0, tree.vitality - ROOT_REMOVE_VITALITY);
  markDirty(tree);
  return 'ok';
}
