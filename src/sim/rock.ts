/**
 * Root over rock: a tree planted over a rock stands on its top, and its
 * exposed roots run from the trunk base down the rock's face to the soil.
 * Growth (growth.ts) lengthens and thickens the roots; this module plants the
 * tree over the rock and measures the rock.
 */

import { baseHeading } from './pots';
import { markDirty } from './tree';
import type { BonsaiTree, Rng, Rock, Root } from './types';

/** A tree planted over a rock starts with ROCK_ROOTS_MIN to ROCK_ROOTS_MAX roots. */
export const ROCK_ROOTS_MIN = 3;
export const ROCK_ROOTS_MAX = 5;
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
