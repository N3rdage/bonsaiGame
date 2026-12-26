/**
 * How big what grows on a tree is drawn, as one share of its full size. Pure:
 * no three.js import, so it is unit-tested in Node.
 *
 * Leaves are drawn in proportion to the tree's height in both of the viewer's
 * finishes (the rooms draw them at full size: `ROOM_FOLIAGE` in
 * `src/world3d/treeMeshes.ts`); in the Real finish so are cords, stalks, twigs
 * and buds too, so a seedling does not carry a grown tree's leaves. The height
 * is what the twigs already shrink with and what the camera frames, so a tree
 * and what it bears keep one scale on screen. The share is the square root of
 * height over `REAL_FULL_TREE_CM`, from a floor up to 1 at that height, where
 * the look is the unscaled one: strictly linear shrank a 7 cm seedling's leaves
 * to a quarter, specks on a bare frame at the default view, while real leaves
 * shrink less than the tree does. The floor keeps a seedling's leaves readable. It takes only the tree, nothing of its species, so every species draws
 * with the same rule. The sim keeps its real sizes and counts: this is drawing
 * only.
 */

import type { BonsaiTree, LeafCard } from '../sim/types';

/** A tree this tall (cm) or taller is drawn at full size. */
export const REAL_FULL_TREE_CM = 30;
/** The smallest share of full size, reached at about 6 cm; a 7.1 cm seedling is drawn at about 0.49, a 15 cm tree at about 0.71. */
export const REAL_MIN_SCALE = 0.45;
/** Fine detail (twig and stalk thickness, buds) never goes below this share of its full size, so nothing shrinks out of sight. */
export const REAL_DETAIL_FLOOR = 0.5;
/** A pad of smaller leaves carries at most this many times its leaves, so a seedling's frame cost stays near a grown tree's. */
export const REAL_COUNT_BOOST_MAX = 2.25;

/** The share of full size `tree`'s growth is drawn at: the square root of height over `REAL_FULL_TREE_CM`, from `REAL_MIN_SCALE` to 1. */
export function realGrowthScale(tree: BonsaiTree): number {
  const share = Math.sqrt(Math.max(0, tree.trunk.heightCm) / REAL_FULL_TREE_CM);
  return Math.min(1, Math.max(REAL_MIN_SCALE, share));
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

/**
 * The share of full size a leaf of `card` is drawn at for growth scale `k`: `k`
 * for a broad leaf, `sqrt(k)` for a needle, whose bundles are thin and would
 * thin out to nothing at `k`, so a young pine keeps readable needles. Leaf size
 * and scatter take this share; the count boost stays on `k`.
 */
export function realLeafScale(k: number, card: LeafCard): number {
  return card === 'needle' ? Math.sqrt(k) : k;
}
