import { describe, expect, it } from 'vitest';
import {
  ROCK_ROOTS_MAX,
  ROCK_ROOTS_MIN,
  ROOT_ANGLE_JITTER_DEG,
  ROOT_START_GIRTH_MM,
  ROOT_START_LENGTH_CM,
  plantOverRock,
  rootPathLengthCm,
} from './rock';
import { createTree } from './tree';
import type { Rng, Rock } from './types';

const ROCK: Rock = { heightCm: 8, widthCm: 10, seed: 7 };

/** Returns `values` in turn, then the last one forever. */
function sequence(...values: number[]): Rng {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)] ?? 0;
}

describe('rock constants', () => {
  it('pins the numbers', () => {
    expect(ROCK_ROOTS_MIN).toBe(3);
    expect(ROCK_ROOTS_MAX).toBe(5);
    expect(ROOT_START_LENGTH_CM).toBe(1);
    expect(ROOT_START_GIRTH_MM).toBe(1);
    expect(ROOT_ANGLE_JITTER_DEG).toBe(15);
  });
});

describe('rootPathLengthCm', () => {
  it('is the rock height plus half its width', () => {
    expect(rootPathLengthCm(ROCK)).toBe(13);
    expect(rootPathLengthCm({ heightCm: 5, widthCm: 4, seed: 0 })).toBe(7);
  });
});

describe('plantOverRock', () => {
  it('sets a copy of the rock and marks the tree dirty', () => {
    const tree = createTree('juniper', 'cutting', 1);
    const rev = tree.revision;
    plantOverRock(tree, ROCK, () => 0.5);
    expect(tree.rock).toEqual(ROCK);
    expect(tree.rock).not.toBe(ROCK);
    expect(tree.revision).toBeGreaterThan(rev);
  });

  it('seeds ROCK_ROOTS_MIN to ROCK_ROOTS_MAX roots from the first draw', () => {
    for (const [roll, count] of [
      [0, 3],
      [0.34, 4],
      [0.99, 5],
    ] as const) {
      const tree = createTree('juniper', 'cutting', 1);
      plantOverRock(tree, ROCK, sequence(roll, 0, 0.5));
      expect(tree.roots).toHaveLength(count);
    }
  });

  it('spreads the roots evenly from a random heading, each jittered', () => {
    const tree = createTree('juniper', 'cutting', 1);
    // 4 roots, starting at 90 degrees, jitter draws 0.5 (none) then 1 (+15).
    plantOverRock(tree, ROCK, sequence(0.5, 0.25, 0.5, 1, 0.5, 0.5));
    expect(tree.roots.map((r) => r.angleDeg)).toEqual([90, 195, 270, 0]);
  });

  it('starts each root short, thin and buried', () => {
    const tree = createTree('juniper', 'cutting', 1);
    plantOverRock(tree, ROCK, () => 0.3);
    for (const root of tree.roots) {
      expect(root.lengthCm).toBe(ROOT_START_LENGTH_CM);
      expect(root.girthMm).toBe(ROOT_START_GIRTH_MM);
      expect(root.exposedCm).toBe(0);
    }
  });

  it('starts a root no thicker than the trunk', () => {
    const tree = createTree('juniper', 'cutting', 1);
    tree.trunk.girthMm = 0.5;
    plantOverRock(tree, ROCK, () => 0.3);
    for (const root of tree.roots) expect(root.girthMm).toBe(0.5);
  });

  it('is deterministic given the rng', () => {
    const a = createTree('maple', 'seed', 1);
    const b = createTree('maple', 'seed', 1);
    let s1 = 1;
    let s2 = 1;
    const lcg = (s: number): number => (s * 16807) % 2147483647;
    plantOverRock(a, ROCK, () => (s1 = lcg(s1)) / 2147483647);
    plantOverRock(b, ROCK, () => (s2 = lcg(s2)) / 2147483647);
    expect(a.roots).toEqual(b.roots);
  });

  it('replaces any roots the tree had', () => {
    const tree = createTree('juniper', 'cutting', 1);
    plantOverRock(tree, ROCK, () => 0.99);
    plantOverRock(tree, { heightCm: 4, widthCm: 6, seed: 1 }, () => 0);
    expect(tree.roots).toHaveLength(ROCK_ROOTS_MIN);
    expect(tree.rock?.heightCm).toBe(4);
  });
});
