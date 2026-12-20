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
