/**
 * How big what grows on a tree is drawn in the Real finish, as one share of
 * its full size. Pure: no three.js import, so it is unit-tested in Node.
 *
 * Leaves, cords, stalks, twigs and buds are all drawn in proportion to the
 * tree's height, so a seedling does not carry a grown tree's leaves. The height
 * is what the twigs already shrink with and what the camera frames, so a tree
 * and what it bears keep one scale on screen. The share is linear in height,
 * the owner's word being "proportional", between a floor (a seedling's leaves
 * stay readable) and 1 at `REAL_FULL_TREE_CM`, where the look is the unscaled
 * one. It takes only the tree, nothing of its species, so every species draws
 * with the same rule. The sim keeps its real sizes and counts: this is drawing
 * only, and the Inked finish never reads it.
 */

import type { BonsaiTree } from '../sim/types';

/** A tree this tall (cm) or taller is drawn at full size. */
export const REAL_FULL_TREE_CM = 30;
/** The smallest share of full size: a 7 cm seedling is drawn at this, a 15 cm tree at 0.5. */
export const REAL_MIN_SCALE = 0.25;
/** Fine detail (twig and stalk thickness, buds) never goes below this share of its full size, so nothing shrinks out of sight. */
export const REAL_DETAIL_FLOOR = 0.5;
/** A pad of smaller leaves carries at most this many times its leaves, so a seedling's frame cost stays near a grown tree's. */
export const REAL_COUNT_BOOST_MAX = 3;

/** The share of full size `tree`'s growth is drawn at: height over `REAL_FULL_TREE_CM`, from `REAL_MIN_SCALE` to 1. */
export function realGrowthScale(tree: BonsaiTree): number {
  return Math.min(1, Math.max(REAL_MIN_SCALE, tree.trunk.heightCm / REAL_FULL_TREE_CM));
}

/** The share fine detail is drawn at for growth scale `k`: `k`, but at least `REAL_DETAIL_FLOOR`. */
export function realDetailScale(k: number): number {
  return Math.max(REAL_DETAIL_FLOOR, k);
}

/**
 * How many times a pad's leaves are drawn at growth scale `k`: smaller leaves
 * need more of them to keep the pad full, `1 / k` of them, up to
 * `REAL_COUNT_BOOST_MAX`.
 */
export function realCountBoost(k: number): number {
  return Math.min(REAL_COUNT_BOOST_MAX, 1 / k);
}
