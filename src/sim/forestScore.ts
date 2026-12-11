/**
 * Scoring a pot of several trees (a forest). Derived from the trees on demand
 * and never persisted. A tree alone in its pot scores exactly as `scoreTree`
 * does.
 *
 * Forest score = FOREST_TREE_WEIGHT * the average of the trees' own scores
 *              + FOREST_COMPOSITION_WEIGHT * composition * 100, floored.
 *
 * Composition is the mean of four criteria, each 0..1:
 *  - odd count: 1 for an odd number of trees, else 0;
 *  - dominant tree: the tallest trunk over the next tallest, 0 at equal
 *    heights, rising linearly to 1 at FOREST_DOMINANT_RATIO;
 *  - spread of heights: the coefficient of variation of the trunk heights
 *    (standard deviation over mean) in FOREST_HEIGHT_SPREAD_BAND scores 1,
 *    falling linearly to 0 over the band's falloff either side;
 *  - spacing: the fraction of trunk pairs at least FOREST_MIN_GAP_CM apart.
 */

import { FOREST_MIN_GAP_CM, treesInPot } from './pots';
import { scoreBand, scoreTree } from './scoring';
import type { BonsaiTree, GameState, ScoreCriterion } from './types';

/** How much the trees' average own score counts in a forest's score. */
export const FOREST_TREE_WEIGHT = 0.6;
/** How much the composition counts in a forest's score. */
export const FOREST_COMPOSITION_WEIGHT = 0.4;
/** The tallest trunk this many times the next tallest earns the full dominant-tree mark. */
export const FOREST_DOMINANT_RATIO = 1.25;
/** The coefficient of variation of trunk heights that scores fully, and the falloff either side. */
export const FOREST_HEIGHT_SPREAD_BAND = { lo: 0.25, hi: 0.5, falloff: 0.25 } as const;
/** Each tree beyond the first adds this fraction to a forest's display revenue and sale price. */
export const FOREST_TREE_BONUS = 0.1;

export interface ForestScore {
  /** 0..100, floored. */
  total: number;
  /** Composition, 0..1; 1 for a tree alone. */
  composition: number;
  /** The four composition criteria, empty for a tree alone. */
  criteria: ScoreCriterion[];
}

/** The multiplier on revenue and price for a pot of `count` trees: 1 for one tree. */
export function forestMult(count: number): number {
  return 1 + FOREST_TREE_BONUS * (count - 1);
}

function criterion(label: string, value: number): ScoreCriterion {
  return { label, value, weight: 1, points: 0, isMultiplier: false };
}

/** The four composition criteria for the trees of one pot (two or more). */
export function compositionCriteria(trees: readonly BonsaiTree[]): ScoreCriterion[] {
  const heights = trees.map((t) => t.trunk.heightCm).sort((a, b) => b - a);
  const n = heights.length;
  const tallest = heights[0] ?? 0;
  const next = heights[1] ?? 0;
  const dominant =
    next > 0 ? Math.min(1, Math.max(0, (tallest / next - 1) / (FOREST_DOMINANT_RATIO - 1))) : 1;

  const mean = heights.reduce((s, h) => s + h, 0) / n;
  const variance = heights.reduce((s, h) => s + (h - mean) ** 2, 0) / n;
  const spread =
    mean > 0
      ? scoreBand(
          Math.sqrt(variance) / mean,
          FOREST_HEIGHT_SPREAD_BAND.lo,
          FOREST_HEIGHT_SPREAD_BAND.hi,
          FOREST_HEIGHT_SPREAD_BAND.falloff,
        )
      : 0;

  let pairs = 0;
  let apart = 0;
  trees.forEach((a, i) => {
    for (const b of trees.slice(i + 1)) {
      pairs++;
      const gap = Math.hypot(a.potPosCm.x - b.potPosCm.x, a.potPosCm.y - b.potPosCm.y);
      if (gap >= FOREST_MIN_GAP_CM) apart++;
    }
  });

  return [
    criterion('Odd count', n % 2 === 1 ? 1 : 0),
    criterion('Dominant tree', dominant),
    criterion('Spread of heights', spread),
    criterion('Spacing', pairs > 0 ? apart / pairs : 1),
  ];
}

/** The score of the pot `tree` stands in. */
export function scorePot(state: GameState, tree: BonsaiTree): ForestScore {
  const trees = treesInPot(state, tree);
  if (trees.length < 2) {
    return { total: scoreTree(tree, state).total, composition: 1, criteria: [] };
  }
  const criteria = compositionCriteria(trees);
  const composition = criteria.reduce((s, c) => s + c.value, 0) / criteria.length;
  const average = trees.reduce((s, t) => s + scoreTree(t, state).total, 0) / trees.length;
  return { total: forestTotal(average, composition), composition, criteria };
}

/** Slack added before flooring, so a score that is exactly whole is not lost to float error. */
const FLOOR_EPSILON = 1e-9;

/**
 * The forest score from the trees' average own score and the composition
 * (0..1), floored. The weighted sum can land a hair under a whole number in
 * floating point (three trees summing to 110: 0.6 * 110 / 3 is 21.999...), so
 * it takes FLOOR_EPSILON before the floor.
 */
export function forestTotal(average: number, composition: number): number {
  return Math.floor(
    FOREST_TREE_WEIGHT * average + FOREST_COMPOSITION_WEIGHT * composition * 100 + FLOOR_EPSILON,
  );
}
