import { describe, expect, it } from 'vitest';
import { repotTree } from './growth';
import { addTreeToPot } from './pots';
import {
  ROCK_HEIGHT_MAX_CM,
  ROCK_HEIGHT_MIN_CM,
  ROCK_ROOTS_CAP,
  ROCK_ROOTS_MAX,
  ROCK_ROOTS_MIN,
  ROCK_WIDTH_MAX_CM,
  ROCK_WIDTH_MIN_CM,
  ROOT_ANGLE_JITTER_DEG,
  ROOT_REMOVE_MIN_ROOTS,
  ROOT_REMOVE_VITALITY,
  ROOT_REVEAL_CHANCE,
  ROOT_START_GIRTH_MM,
  ROOT_START_LENGTH_CM,
  newRock,
  overRockCheck,
  plantOverNewRock,
  plantOverRock,
  removeRoot,
  removeRootCheck,
  rootPathLengthCm,
  UNCOVER_EXTRA_STEP_VITALITY,
  UNCOVER_MAX_STEPS,
  UNCOVER_STEP_CM,
  uncoverCheck,
  uncoverCheckAfterRemoval,
  uncoverRoots,
} from './rock';
import { createNewGameState } from './state';
import { createTree } from './tree';
import type { BonsaiTree, GameState, Rng, Rock } from './types';

const ROCK: Rock = { heightCm: 8, widthCm: 10, seed: 7 };
/** An rng that never reveals a root. */
const NEVER: Rng = () => 0.99;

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

/** A fixture tree over a rock with roots of [lengthCm, exposedCm]. */
function onRock(...roots: [number, number][]): { state: GameState; tree: BonsaiTree } {
  const f = fixture();
  plantOverRock(f.tree, ROCK, () => 0.5);
  f.tree.roots = roots.map(([lengthCm, exposedCm]) => ({
    angleDeg: 0,
    lengthCm,
    girthMm: 1,
    exposedCm,
  }));
  return f;
}

describe('uncovering roots', () => {
  it('pins the numbers', () => {
    expect(UNCOVER_STEP_CM).toBe(2);
    expect(UNCOVER_MAX_STEPS).toBe(3);
    expect(UNCOVER_EXTRA_STEP_VITALITY).toBe(10);
  });

  it('checks for a rock and for a root left to bare', () => {
    expect(uncoverCheck(fixture().tree)).toBe('no_rock');
    expect(uncoverCheck(onRock([10, 0]).tree)).toBe('ok');
    expect(uncoverCheck(onRock([10, 10], [6, 6]).tree)).toBe('all_exposed');
    expect(uncoverCheck(onRock([10, 10], [6, 5]).tree)).toBe('ok');
    expect(uncoverCheck(onRock().tree)).toBe('all_exposed');
  });

  it('bares each root by steps times the step, capped at its length', () => {
    const { tree } = onRock([20, 3], [4, 1], [5, 5]);
    expect(uncoverRoots(tree, 2, NEVER)).toBe('ok');
    expect(tree.roots.map((r) => r.exposedCm)).toEqual([7, 4, 5]);
    expect(uncoverRoots(tree, 3, NEVER)).toBe('ok');
    expect(tree.roots.map((r) => r.exposedCm)).toEqual([13, 4, 5]);
  });

  it('costs nothing for one step, 10 vitality for two and 20 for three', () => {
    for (const [steps, lost] of [
      [1, 0],
      [2, 10],
      [3, 20],
    ] as const) {
      const { tree } = onRock([30, 0]);
      tree.vitality = 80;
      uncoverRoots(tree, steps, NEVER);
      expect(tree.vitality).toBe(80 - lost);
    }
  });

  it('clamps vitality at 0', () => {
    const { tree } = onRock([30, 0]);
    tree.vitality = 5;
    uncoverRoots(tree, 3, NEVER);
    expect(tree.vitality).toBe(0);
  });

  it('refuses, changing nothing, with no rock, nothing to bare or steps out of range', () => {
    const cases: [BonsaiTree, number, string][] = [
      [fixture().tree, 1, 'no_rock'],
      [onRock([5, 5]).tree, 1, 'all_exposed'],
      [onRock([10, 0]).tree, 0, 'bad_steps'],
      [onRock([10, 0]).tree, 4, 'bad_steps'],
      [onRock([10, 0]).tree, 1.5, 'bad_steps'],
      [onRock([10, 0]).tree, -1, 'bad_steps'],
    ];
    for (const [tree, steps, status] of cases) {
      const before = structuredClone(tree);
      expect(uncoverRoots(tree, steps)).toBe(status);
      expect(tree).toEqual(before);
    }
  });
});

describe('repotTree uncovering roots', () => {
  it('uncovers after the pot is set, consuming only the pot', () => {
    const { state, tree } = onRock([10, 0]);
    tree.vitality = 90;
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, false, false, 2)).toBe(true);
    expect(state.inventory.pot).toBe(1);
    expect(state.inventory.rock).toBe(2);
    expect(tree.roots[0]?.exposedCm).toBe(4);
    expect(tree.vitality).toBe(80);
  });

  it('leaves the roots alone when not asked', () => {
    const { state, tree } = onRock([10, 0]);
    expect(repotTree(tree, state, 0)).toBe(true);
    expect(tree.roots[0]?.exposedCm).toBe(0);
  });

  const refusals: [string, (s: GameState, t: BonsaiTree) => void, boolean, number][] = [
    ['with no rock under the tree', (_, t) => void (t.rock = null), false, 1],
    [
      'with every root bare',
      (_, t) => {
        for (const r of t.roots) r.exposedCm = r.lengthCm;
      },
      false,
      1,
    ],
    ['with too many steps', () => undefined, false, UNCOVER_MAX_STEPS + 1],
    ['out of season', (s) => void (s.day = 150), false, 1],
    ['together with planting over a new rock', () => undefined, true, 1],
  ];
  it.each(refusals)('refuses %s, changing and consuming nothing', (_n, spoil, overRock, steps) => {
    const { state, tree } = onRock([10, 0]);
    spoil(state, tree);
    const inventory = { ...state.inventory };
    const before = structuredClone(tree);
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, false, overRock, steps)).toBe(false);
    expect(state.inventory).toEqual(inventory);
    expect(tree).toEqual(before);
  });
});

/** A fixture tree on a rock with roots at `angles`, each 10 cm long, 2 mm thick and unexposed. */
function rootsAt(...angles: number[]): { state: GameState; tree: BonsaiTree } {
  const f = onRock();
  f.tree.trunk.girthMm = 20;
  f.tree.roots = angles.map((angleDeg) => ({ angleDeg, lengthCm: 10, girthMm: 2, exposedCm: 0 }));
  return f;
}

describe('a new root showing', () => {
  it('pins the numbers', () => {
    expect(ROOT_REVEAL_CHANCE).toBe(0.25);
    expect(ROCK_ROOTS_CAP).toBe(7);
  });

  it('shows one when the draw is below the chance, and none at or above it', () => {
    const shown = rootsAt(0, 120, 240).tree;
    uncoverRoots(shown, 1, () => ROOT_REVEAL_CHANCE - 0.01);
    expect(shown.roots).toHaveLength(4);
    const hidden = rootsAt(0, 120, 240).tree;
    uncoverRoots(hidden, 1, () => ROOT_REVEAL_CHANCE);
    expect(hidden.roots).toHaveLength(3);
  });

  it('draws once for each step', () => {
    const tree = rootsAt(0, 120, 240).tree;
    uncoverRoots(tree, 3, sequence(0.1, 0.9, 0.1));
    expect(tree.roots).toHaveLength(5);
  });

  it('lands in the middle of the widest gap, wrapping past 360', () => {
    const tree = rootsAt(0, 90, 180).tree;
    uncoverRoots(tree, 1, () => 0);
    expect(tree.roots[3]?.angleDeg).toBe(270);
    const wrapped = rootsAt(100, 200, 300).tree;
    uncoverRoots(wrapped, 1, () => 0);
    expect(wrapped.roots[3]?.angleDeg).toBe(20);
  });

  it('starts as short as the shortest root, a new root thick, bare as far as the soil came down', () => {
    const tree = rootsAt(0, 120).tree;
    tree.roots[1] = { angleDeg: 120, lengthCm: 3, girthMm: 2, exposedCm: 0 };
    uncoverRoots(tree, 2, sequence(0, 0.9));
    expect(tree.roots[2]).toEqual({
      angleDeg: 240,
      lengthCm: 3,
      girthMm: ROOT_START_GIRTH_MM,
      exposedCm: 3,
    });
  });

  it('is no thicker than the trunk', () => {
    const tree = rootsAt(0, 120).tree;
    tree.trunk.girthMm = 0.4;
    uncoverRoots(tree, 1, () => 0);
    expect(tree.roots[2]?.girthMm).toBe(0.4);
  });

  it('stops at the cap', () => {
    const tree = rootsAt(0, 51, 103, 154, 206, 257).tree;
    uncoverRoots(tree, 3, () => 0);
    expect(tree.roots).toHaveLength(ROCK_ROOTS_CAP);
  });

  it('does not show a root when the uncovering is refused', () => {
    const tree = onRock([5, 5]).tree;
    expect(uncoverRoots(tree, 1, () => 0)).toBe('all_exposed');
    expect(tree.roots).toHaveLength(1);
  });
});

describe('removing a root', () => {
  it('pins the numbers', () => {
    expect(ROOT_REMOVE_MIN_ROOTS).toBe(1);
    expect(ROOT_REMOVE_VITALITY).toBe(5);
  });

  it('checks for a rock and a root to spare', () => {
    expect(removeRootCheck(fixture().tree)).toBe('no_rock');
    expect(removeRootCheck(onRock([10, 0]).tree)).toBe('last_root');
    expect(removeRootCheck(onRock([10, 0], [10, 0]).tree)).toBe('ok');
  });

  it('removes the thinnest root, the shortest of equals, then the first, for 5 vitality', () => {
    const { tree } = onRock();
    tree.vitality = 50;
    tree.roots = [
      { angleDeg: 0, lengthCm: 4, girthMm: 2, exposedCm: 0 },
      { angleDeg: 90, lengthCm: 9, girthMm: 1, exposedCm: 0 },
      { angleDeg: 180, lengthCm: 5, girthMm: 1, exposedCm: 0 },
      { angleDeg: 270, lengthCm: 5, girthMm: 1, exposedCm: 0 },
    ];
    const rev = tree.revision;
    expect(removeRoot(tree)).toBe('ok');
    expect(tree.roots.map((r) => r.angleDeg)).toEqual([0, 90, 270]);
    expect(tree.vitality).toBe(45);
    expect(tree.revision).toBeGreaterThan(rev);
    removeRoot(tree);
    expect(tree.roots.map((r) => r.angleDeg)).toEqual([0, 90]);
  });

  it('floors vitality at 0', () => {
    const { tree } = onRock([10, 0], [10, 0]);
    tree.vitality = 3;
    removeRoot(tree);
    expect(tree.vitality).toBe(0);
  });

  it('refuses at one root and off a rock, changing nothing', () => {
    for (const [tree, status] of [
      [onRock([10, 0]).tree, 'last_root'],
      [fixture().tree, 'no_rock'],
    ] as const) {
      const before = structuredClone(tree);
      expect(removeRoot(tree)).toBe(status);
      expect(tree).toEqual(before);
    }
  });
});

describe('repotTree removing a root', () => {
  it('removes a root and uncovers after, consuming only the pot', () => {
    const { state, tree } = onRock([10, 0], [10, 0], [10, 0]);
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, false, false, 1, true, NEVER)).toBe(true);
    expect(state.inventory.pot).toBe(1);
    expect(tree.roots).toHaveLength(2);
    expect(tree.roots[0]?.exposedCm).toBe(2);
  });

  it('removes before it uncovers, so a root just shown is never the one removed', () => {
    const { state, tree } = onRock([10, 0], [10, 0], [10, 0]);
    for (const root of tree.roots) root.girthMm = 3;
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, false, false, 1, true, () => 0)).toBe(true);
    const girths = tree.roots.map((r) => r.girthMm).sort((a, b) => a - b);
    expect(girths).toEqual([ROOT_START_GIRTH_MM, 3, 3]);
  });

  it('checks the uncovering on the roots left after the removal', () => {
    const { state, tree } = onRock([10, 10], [10, 2]);
    tree.roots[0] = { angleDeg: 0, lengthCm: 10, girthMm: 3, exposedCm: 10 };
    expect(uncoverCheck(tree)).toBe('ok');
    expect(uncoverCheckAfterRemoval(tree)).toBe('all_exposed');
    const inventory = { ...state.inventory };
    const before = structuredClone(tree);
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, false, false, 1, true, NEVER)).toBe(false);
    expect(state.inventory).toEqual(inventory);
    expect(tree).toEqual(before);
    expect(uncoverCheckAfterRemoval(onRock([10, 2]).tree)).toBe('ok');
  });

  it('shows a new root through the rng it is given', () => {
    const { state, tree } = onRock([10, 0], [10, 0]);
    repotTree(tree, state, 0, 0, 'round', 0, 0, false, false, 1, false, () => 0);
    expect(tree.roots).toHaveLength(3);
  });

  it('refuses the whole repot at one root, changing and consuming nothing', () => {
    const { state, tree } = onRock([10, 0]);
    const inventory = { ...state.inventory };
    const before = structuredClone(tree);
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, false, false, 1, true)).toBe(false);
    expect(state.inventory).toEqual(inventory);
    expect(tree).toEqual(before);
  });

  it('refuses the whole repot off a rock', () => {
    const { state, tree } = fixture();
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, false, false, 0, true)).toBe(false);
    expect(state.inventory.pot).toBe(2);
  });
});
