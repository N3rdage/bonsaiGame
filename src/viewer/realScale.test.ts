import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../sim/scenarios';
import type { BonsaiTree } from '../sim/types';
import {
  REAL_COUNT_BOOST_MAX,
  REAL_DETAIL_FLOOR,
  REAL_FULL_TREE_CM,
  REAL_MIN_SCALE,
  realCountBoost,
  realDetailScale,
  realGrowthScale,
  realLeafScale,
} from './realScale';

function treeOf(key: 'ramified-juniper' | 'ramified-maple', heightCm: number): BonsaiTree {
  const tree = SCENARIOS[key].build().trees[0];
  if (!tree) throw new Error('no tree');
  tree.trunk.heightCm = heightCm;
  return tree;
}

describe('the Real growth scale', () => {
  it('is 1 from the full tree height up, so the 30 cm trees look as they always did', () => {
    expect(REAL_FULL_TREE_CM).toBe(30);
    expect(realGrowthScale(treeOf('ramified-maple', 30))).toBe(1);
    expect(realGrowthScale(treeOf('ramified-juniper', 55))).toBe(1);
  });

  it('is the square root of height over full height between the floor and 1', () => {
    expect(REAL_MIN_SCALE).toBe(0.45);
    expect(realGrowthScale(treeOf('ramified-maple', 15))).toBeCloseTo(Math.SQRT1_2, 12);
    expect(realGrowthScale(treeOf('ramified-maple', 7.5))).toBeCloseTo(0.5, 12);
    expect(realGrowthScale(treeOf('ramified-maple', 7.1))).toBeCloseTo(Math.sqrt(7.1 / 30), 12);
    expect(realGrowthScale(treeOf('ramified-maple', 5))).toBe(REAL_MIN_SCALE);
    expect(realGrowthScale(treeOf('ramified-maple', 0))).toBe(REAL_MIN_SCALE);
  });

  it('is the same for every species at the same height', () => {
    for (const cm of [3, 7.1, 12, 15, 22, 30, 41]) {
      expect(realGrowthScale(treeOf('ramified-juniper', cm))).toBe(
        realGrowthScale(treeOf('ramified-maple', cm)),
      );
    }
  });

  it('is monotonic, bounded and continuous in height', () => {
    const t = treeOf('ramified-juniper', 1);
    let previous = REAL_MIN_SCALE;
    for (let cm = 0; cm <= 45; cm += 0.05) {
      t.trunk.heightCm = cm;
      const k = realGrowthScale(t);
      expect(k).toBeGreaterThanOrEqual(REAL_MIN_SCALE);
      expect(k).toBeLessThanOrEqual(1);
      expect(k).toBeGreaterThanOrEqual(previous);
      // The steepest step, at the floor (about 6 cm), is under 0.002 for 0.05 cm.
      expect(k - previous).toBeLessThanOrEqual(0.002);
      previous = k;
    }
  });

  it('keeps fine detail from vanishing: never under its floor, and k above it', () => {
    expect(realDetailScale(REAL_MIN_SCALE)).toBe(REAL_DETAIL_FLOOR);
    expect(realDetailScale(0.7)).toBe(0.7);
    expect(realDetailScale(1)).toBe(1);
  });

  it('boosts the leaf count by 1 over the scale, up to its cap', () => {
    expect(realCountBoost(1)).toBe(1);
    expect(realCountBoost(0.5)).toBe(2);
    expect(realCountBoost(REAL_MIN_SCALE)).toBeCloseTo(1 / REAL_MIN_SCALE, 12);
    expect(realCountBoost(REAL_MIN_SCALE)).toBeLessThanOrEqual(REAL_COUNT_BOOST_MAX);
    expect(realCountBoost(0.25)).toBe(REAL_COUNT_BOOST_MAX);
  });

  it('draws broad leaves at k and needles at sqrt(k)', () => {
    const k = realGrowthScale(treeOf('ramified-maple', 7.1));
    expect(k).toBeCloseTo(0.49, 2);
    expect(realLeafScale(k, 'scale')).toBe(k);
    expect(realLeafScale(k, 'palmate')).toBe(k);
    expect(realLeafScale(k, 'needle')).toBeCloseTo(Math.sqrt(k), 12);
    expect(realLeafScale(k, 'needle')).toBeCloseTo(0.7, 2);
    const k15 = realGrowthScale(treeOf('ramified-maple', 15));
    expect(realLeafScale(k15, 'needle')).toBeCloseTo(Math.sqrt(Math.SQRT1_2), 12);
  });

  it('draws a 30 cm tree at 1 for every card', () => {
    const k = realGrowthScale(treeOf('ramified-maple', 30));
    expect(realLeafScale(k, 'needle')).toBe(1);
    expect(realLeafScale(k, 'scale')).toBe(1);
  });
});
