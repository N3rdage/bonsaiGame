import { describe, expect, it } from 'vitest';
import { repotTree } from './growth';
import { addTreeToPot } from './pots';
import {
  ROCK_HEIGHT_MAX_CM,
  ROCK_HEIGHT_MIN_CM,
  ROCK_ROOTS_MAX,
  ROCK_ROOTS_MIN,
  ROCK_WIDTH_MAX_CM,
  ROCK_WIDTH_MIN_CM,
  ROOT_ANGLE_JITTER_DEG,
  ROOT_START_GIRTH_MM,
  ROOT_START_LENGTH_CM,
  newRock,
  overRockCheck,
  plantOverNewRock,
  plantOverRock,
  rootPathLengthCm,
} from './rock';
import { createNewGameState } from './state';
import { createTree } from './tree';
import type { BonsaiTree, GameState, Rng, Rock } from './types';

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

describe('newRock', () => {
  it('pins the bands', () => {
    expect([ROCK_HEIGHT_MIN_CM, ROCK_HEIGHT_MAX_CM]).toEqual([6, 9]);
    expect([ROCK_WIDTH_MIN_CM, ROCK_WIDTH_MAX_CM]).toEqual([12, 16]);
  });

  it('gives the minimums for an rng of 0', () => {
    expect(newRock(() => 0)).toEqual({ heightCm: 6, widthCm: 12, seed: 0 });
  });

  it('gives at most the maximums for an rng just below 1', () => {
    const rock = newRock(() => 0.999999);
    expect(rock.heightCm).toBe(ROCK_HEIGHT_MAX_CM);
    expect(rock.widthCm).toBe(ROCK_WIDTH_MAX_CM);
    expect(rock.seed).toBe(9999);
  });

  it('stays in the bands for random draws', () => {
    for (let i = 0; i < 200; i++) {
      const rock = newRock();
      expect(rock.heightCm).toBeGreaterThanOrEqual(ROCK_HEIGHT_MIN_CM);
      expect(rock.heightCm).toBeLessThanOrEqual(ROCK_HEIGHT_MAX_CM);
      expect(rock.widthCm).toBeGreaterThanOrEqual(ROCK_WIDTH_MIN_CM);
      expect(rock.widthCm).toBeLessThanOrEqual(ROCK_WIDTH_MAX_CM);
      expect(Number.isInteger(rock.seed)).toBe(true);
    }
  });
});

const SPRING = 120;

function fixture(): { state: GameState; tree: BonsaiTree } {
  const state = createNewGameState();
  state.day = SPRING;
  state.inventory.pot = 2;
  state.inventory.rock = 2;
  const tree = state.trees[0];
  if (!tree) throw new Error('no starter');
  return { state, tree };
}

describe('overRockCheck and plantOverNewRock', () => {
  it('is ok for a lone tree with a rock in stock', () => {
    const { state, tree } = fixture();
    expect(overRockCheck(tree, state)).toBe('ok');
  });

  it('names each refusal', () => {
    const none = fixture();
    none.state.inventory.rock = 0;
    expect(overRockCheck(none.tree, none.state)).toBe('no_rock');
    const on = fixture();
    plantOverRock(on.tree, ROCK);
    expect(overRockCheck(on.tree, on.state)).toBe('on_rock');
    const forest = fixture();
    addTreeToPot(forest.state, createTree('juniper', 'seed', 5), forest.tree);
    expect(overRockCheck(forest.tree, forest.state)).toBe('in_forest');
  });

  it('consumes one rock and plants the tree over it', () => {
    const { state, tree } = fixture();
    expect(plantOverNewRock(tree, state)).toBe('ok');
    expect(state.inventory.rock).toBe(1);
    expect(tree.rock).not.toBeNull();
  });

  it('refuses, changing nothing, when the check is not ok', () => {
    const { state, tree } = fixture();
    state.inventory.rock = 0;
    const before = structuredClone(tree);
    expect(plantOverNewRock(tree, state)).toBe('no_rock');
    expect(tree).toEqual(before);
  });
});

describe('repotTree over a rock', () => {
  it('consumes one rock and one pot and plants the tree over a rock in the bands', () => {
    const { state, tree } = fixture();
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, false, true)).toBe(true);
    expect(state.inventory.pot).toBe(1);
    expect(state.inventory.rock).toBe(1);
    expect(tree.rock?.heightCm).toBeGreaterThanOrEqual(ROCK_HEIGHT_MIN_CM);
    expect(tree.rock?.heightCm).toBeLessThanOrEqual(ROCK_HEIGHT_MAX_CM);
    expect(tree.rock?.widthCm).toBeGreaterThanOrEqual(ROCK_WIDTH_MIN_CM);
    expect(tree.rock?.widthCm).toBeLessThanOrEqual(ROCK_WIDTH_MAX_CM);
    expect(tree.roots.length).toBeGreaterThanOrEqual(ROCK_ROOTS_MIN);
    expect(tree.roots.length).toBeLessThanOrEqual(ROCK_ROOTS_MAX);
  });

  it('leaves the rock alone when it is not asked for', () => {
    const { state, tree } = fixture();
    expect(repotTree(tree, state, 0)).toBe(true);
    expect(state.inventory.rock).toBe(2);
    expect(tree.rock).toBeNull();
  });

  const refusals: [string, (s: GameState, t: BonsaiTree) => void][] = [
    ['with no rock', (s) => void (s.inventory.rock = 0)],
    [
      'in a forest',
      (s, t) => {
        addTreeToPot(s, createTree('juniper', 'seed', 5), t);
      },
    ],
    [
      'on a rock already',
      (_, t) => {
        plantOverRock(t, ROCK);
      },
    ],
    ['out of season', (s) => void (s.day = 150)],
  ];
  it.each(refusals)('refuses %s, changing and consuming nothing', (_name, spoil) => {
    const { state, tree } = fixture();
    spoil(state, tree);
    const inventory = { ...state.inventory };
    const before = structuredClone(tree);
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, false, true)).toBe(false);
    expect(state.inventory).toEqual(inventory);
    expect(tree).toEqual(before);
  });
});
