import { describe, expect, it } from 'vitest';
import {
  CARRIED,
  DISPLAYED_PREFIX,
  MAX_TREE_NAME_LENGTH,
  addBranch,
  allTrunks,
  branchBearsPad,
  branchCarriesFoliage,
  branchLineage,
  branchOrder,
  inSubtreeOf,
  carriedTree,
  createTree,
  displayedPedestalKey,
  foliageDensity,
  foliagePads,
  isDisplayed,
  isSold,
  markDirty,
  needsWater,
  pickUpTree,
  placeTree,
  putDownTree,
  renameTree,
  setFoliage,
  setLocation,
  setTargetStyle,
  spawnTree,
  stripFoliage,
  strippableBranches,
  thinFoliage,
  treeOnPedestal,
  treesInRoom,
  trunkAttachFraction,
} from './tree';
import type { BonsaiTree, Branch, GameState } from './types';
import { addTree, potOf } from './pots';
import { createNewGameState } from './state';

const testState = createNewGameState();

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('expected a value');
  return v;
}

describe('createTree', () => {
  it('applies the prototype defaults', () => {
    const t = createTree('pine', 'seed', 7);
    expect(t.id).toBe(7);
    expect(t.name).toBe('');
    expect(t.ageDays).toBe(0);
    expect(t.vitality).toBe(100);
    expect(t.vigor).toBe(50);
    expect(t.waterLevel).toBe(50);
    expect(t.fertilizedUntilDay).toBe(0);
    expect(t.timeAccel).toBe(1.0);
    expect(t.trunk.taper).toBe(0.7);
    expect(t.trunk.movement).toEqual([]);
    // No pot until it is added to a state; it reads as a new pot, carried.
    expect(t.potId).toBe(-1);
    expect(t.potPosCm).toEqual({ x: 0, y: 0 });
    expect(potOf(testState, t)).toEqual({
      tier: 0,
      shape: 'round',
      soil: 0,
      lastRepotDay: 0,
      location: 'inventory',
    });
    expect(t.targetStyle).toBe('');
    expect(t.revision).toBe(0);
  });

  it('gives cuttings a small structure', () => {
    const t = createTree('juniper', 'cutting', 0);
    expect(t.trunk.heightCm).toBe(8);
    expect(t.trunk.girthMm).toBe(4);
    expect(foliageDensity(t)).toBe(0.25);
    expect(t.branches).toEqual([
      {
        id: 0,
        parentId: -1,
        trunkId: -1,
        originY: 3,
        angle: 45,
        length: 3,
        girth: 2,
        wired: false,
        bend: 0,
        bendV: 0,
        dead: false,
        foliage: 0.25,
      },
      {
        id: 1,
        parentId: -1,
        trunkId: -1,
        originY: 5,
        angle: 225,
        length: 2.5,
        girth: 2,
        wired: false,
        bend: 0,
        bendV: 0,
        dead: false,
        foliage: 0.25,
      },
    ]);
    // The constructor's own addBranch calls bump the counter, as they set mesh_dirty in GML.
    expect(t.revision).toBe(2);
  });

  it('starts seeds bare', () => {
    const t = createTree('maple', 'seed', 0);
    expect(t.trunk.heightCm).toBe(2);
    expect(t.trunk.girthMm).toBe(1.5);
    expect(foliageDensity(t)).toBe(0.1);
    expect(t.branches).toEqual([]);
  });
});

describe('addBranch', () => {
  it('uses girth = max(2, length * 0.3) and bumps revision', () => {
    const t = createTree('pine', 'seed', 0);
    expect(addBranch(t, -1, 8, 30, 12)).toBe(0);
    expect(addBranch(t, -1, 9, 90, 5)).toBe(1);
    expect(t.branches[0]?.girth).toBeCloseTo(3.6);
    expect(t.branches[1]?.girth).toBe(2);
    expect(t.revision).toBe(2);
  });

  it('grows a trunk branch from the main trunk and a twig from its parent trunk', () => {
    const t = createTree('pine', 'seed', 0);
    t.secondaryTrunks.push({
      heightCm: 5,
      girthMm: 2,
      taper: 0.7,
      movement: [],
      originCm: 1,
      angleDeg: 90,
    });
    addBranch(t, -1, 1, 0, 4);
    const first = t.branches[0];
    if (first) first.trunkId = 0;
    addBranch(t, 0, 2, 90, 1.5);
    addBranch(t, 1, 1, 90, 1);
    addBranch(t, -1, 1, 180, 4);
    expect(t.branches.map((b) => b.trunkId)).toEqual([0, 0, 0, -1]);
  });
});

describe('allTrunks', () => {
  it('is the main trunk alone for a new tree', () => {
    const t = createTree('juniper', 'cutting', 0);
    expect(t.secondaryTrunks).toEqual([]);
    expect(allTrunks(t)).toEqual([t.trunk]);
  });

  it('lists the main trunk first, then the secondaries in order', () => {
    const t = createTree('juniper', 'cutting', 0);
    const second = { heightCm: 6, girthMm: 3, taper: 0.5, movement: [], originCm: 2, angleDeg: 0 };
    const third = { ...second, heightCm: 4, angleDeg: 180 };
    t.secondaryTrunks.push(second, third);
    const trunks = allTrunks(t);
    expect(trunks).toHaveLength(3);
    expect(trunks[0]).toBe(t.trunk);
    expect(trunks[1]).toBe(second);
    expect(trunks[2]).toBe(third);
  });
});

describe('markDirty / needsWater', () => {
  it('markDirty increments revision', () => {
    const t = createTree('pine', 'seed', 0);
    markDirty(t);
    expect(t.revision).toBe(1);
  });

  it('needsWater below 30 only', () => {
    const t = createTree('pine', 'seed', 0);
    t.waterLevel = 30;
    expect(needsWater(t)).toBe(false);
    t.waterLevel = 29.9;
    expect(needsWater(t)).toBe(true);
  });
});

describe('spawnTree', () => {
  it('takes the next id and post-increments, without pushing', () => {
    const state = { nextTreeId: 4, trees: [] } as unknown as GameState;
    const a = spawnTree(state, 'juniper', 'cutting');
    const b = spawnTree(state, 'maple', 'seed');
    expect(a.id).toBe(4);
    expect(b.id).toBe(5);
    expect(state.nextTreeId).toBe(6);
    expect(state.trees).toEqual([]);
  });
});

describe('location helpers', () => {
  const state = createNewGameState();
  const at = (location: string) => {
    const t = createTree('juniper', 'seed', 0);
    addTree(state, t, location);
    return t;
  };

  it('shed is neither displayed nor sold', () => {
    const t = at('shed');
    expect(isDisplayed(state, t)).toBe(false);
    expect(displayedPedestalKey(state, t)).toBeUndefined();
    expect(isSold(state, t)).toBe(false);
  });

  it('displayed:lounge_mantel exposes the pedestal key', () => {
    const t = at(DISPLAYED_PREFIX + 'lounge_mantel');
    expect(isDisplayed(state, t)).toBe(true);
    expect(displayedPedestalKey(state, t)).toBe('lounge_mantel');
    expect(isSold(state, t)).toBe(false);
  });

  it('sold is sold', () => {
    const t = at('sold');
    expect(isSold(state, t)).toBe(true);
    expect(isDisplayed(state, t)).toBe(false);
  });
});

describe('setLocation', () => {
  it("moves the tree's pot and leaves the tree alone", () => {
    const state = createNewGameState();
    const t = must(state.trees[0]);
    const before = structuredClone(t);
    setLocation(state, t, 'garden');
    expect(t).toEqual(before);
    expect(state.pots).toEqual([{ ...must(state.pots[0]), location: 'garden' }]);
  });

  it('gives a tree not yet in a pot a new one', () => {
    const state = createNewGameState();
    const t = createTree('juniper', 'seed', 5);
    setLocation(state, t, 'garden');
    expect(t.potId).toBe(1);
    expect(state.nextPotId).toBe(2);
    expect(potOf(state, t).location).toBe('garden');
  });
});

describe('carrying, placing and putting down', () => {
  const world = (...locations: string[]) => {
    const state = createNewGameState();
    state.trees = [];
    for (const [id, location] of locations.entries()) {
      addTree(state, createTree('juniper', 'seed', id), location);
    }
    const trees = state.trees;
    const pick = (i: number): BonsaiTree => must(trees[i]);
    const loc = (t: BonsaiTree) => potOf(state, t).location;
    return { state, trees, pick, loc };
  };

  it('carries in the inventory location', () => {
    expect(CARRIED).toBe('inventory');
  });

  it('finds the floor trees of a room in order, the carried and the displayed trees', () => {
    const { state, trees } = world(
      'shed',
      'displayed:lounge_mantel',
      'inventory',
      'sold',
      'garden',
      'shed',
    );
    expect(treesInRoom(state, 'shed')).toEqual([trees[0], trees[5]]);
    expect(treeOnPedestal(state, 'lounge_mantel')).toBe(trees[1]);
    expect(treeOnPedestal(state, 'lounge_side_table')).toBeUndefined();
    expect(carriedTree(state)).toBe(trees[2]);
    expect(carriedTree(world('shed').state)).toBeUndefined();
  });

  it('picks up from the floor or a pedestal without touching the revision', () => {
    const { state, pick, loc } = world('shed', 'displayed:lounge_mantel');
    expect(pickUpTree(state, pick(0))).toBe(true);
    expect(loc(pick(0))).toBe('inventory');
    expect(pick(0).revision).toBe(0);
    expect(putDownTree(state, pick(0), 'shed')).toBe(true);
    expect(pickUpTree(state, pick(1))).toBe(true);
    expect(loc(pick(1))).toBe('inventory');
  });

  it('refuses a second pickup and changes nothing', () => {
    const { state, trees, pick, loc } = world('shed', 'displayed:lounge_mantel');
    expect(pickUpTree(state, pick(0))).toBe(true);
    expect(pickUpTree(state, pick(1))).toBe(false);
    expect(trees.map(loc)).toEqual(['inventory', 'displayed:lounge_mantel']);
  });

  it('places only a carried tree, only on an empty pedestal', () => {
    const { state, pick, loc } = world('shed', 'displayed:lounge_mantel');
    const floor = pick(0);
    expect(placeTree(state, floor, 'lounge_side_table')).toBe(false);
    expect(loc(floor)).toBe('shed');
    pickUpTree(state, floor);
    expect(placeTree(state, floor, 'lounge_mantel')).toBe(false);
    expect(loc(floor)).toBe('inventory');
    expect(placeTree(state, floor, 'lounge_side_table')).toBe(true);
    expect(loc(floor)).toBe('displayed:lounge_side_table');
    expect(carriedTree(state)).toBeUndefined();
  });

  it('puts down only a carried tree', () => {
    const { state, pick, loc } = world('displayed:lounge_mantel');
    const shown = pick(0);
    expect(putDownTree(state, shown, 'shed')).toBe(false);
    expect(loc(shown)).toBe('displayed:lounge_mantel');
    pickUpTree(state, shown);
    expect(putDownTree(state, shown, 'shed')).toBe(true);
    expect(loc(shown)).toBe('shed');
  });
});

describe('renameTree and setTargetStyle', () => {
  it('limits a name to 20 characters, as obj_ui_tree_rename', () => {
    expect(MAX_TREE_NAME_LENGTH).toBe(20);
    const t = createTree('juniper', 'seed', 0);
    expect(renameTree(t, 'Kaede')).toBe('Kaede');
    expect(t.name).toBe('Kaede');
    expect(renameTree(t, 'A'.repeat(20))).toBe('A'.repeat(20));
    expect(renameTree(t, 'abcdefghijklmnopqrstuvwxy')).toBe('abcdefghijklmnopqrst');
    expect(t.name).toBe('abcdefghijklmnopqrst');
    expect(renameTree(t, '')).toBe('');
  });

  it('sets and clears the target style without touching the revision', () => {
    const t = createTree('juniper', 'cutting', 0);
    const revision = t.revision;
    setTargetStyle(t, 'cascade');
    expect(t.targetStyle).toBe('cascade');
    setTargetStyle(t, '');
    expect(t.targetStyle).toBe('');
    expect(t.revision).toBe(revision);
  });
});

describe('foliage on each branch of any trunk', () => {
  function twinTrunkTree(): BonsaiTree {
    const t = createTree('pine', 'seed', 0);
    t.trunk.heightCm = 100;
    t.secondaryTrunks.push({
      heightCm: 10,
      girthMm: 4,
      taper: 0.5,
      movement: [],
      originCm: 40,
      angleDeg: 90,
    });
    return t;
  }

  function branchAt(t: BonsaiTree, index: number): Branch {
    const b = t.branches[index];
    if (!b) throw new Error('no branch');
    return b;
  }

  it('gives a twig high on a short secondary trunk foliage and a pad', () => {
    const t = twinTrunkTree();
    addBranch(t, -1, 8, 0, 4);
    branchAt(t, 0).trunkId = 0;
    addBranch(t, 0, 2, 0, 2);
    const twig = branchAt(t, 1);
    twig.trunkId = 0;
    // 8 cm is under 30% of the main trunk height (100 cm); only its own trunk height lifts it.
    expect(trunkAttachFraction(t, twig)).toBeCloseTo(0.8);
    expect(branchCarriesFoliage(t, twig)).toBe(true);
    expect(branchBearsPad(t, twig)).toBe(true);
  });

  it('gives a branch low on a secondary trunk foliage and a pad', () => {
    const t = twinTrunkTree();
    addBranch(t, -1, 3, 0, 4);
    const low = branchAt(t, 0);
    low.trunkId = 0;
    expect(trunkAttachFraction(t, low)).toBeCloseTo(0.3);
    expect(branchCarriesFoliage(t, low)).toBe(true);
    expect(branchBearsPad(t, low)).toBe(true);
  });

  it('gives a branch at the soil foliage, and its twig the pad', () => {
    const t = twinTrunkTree();
    addBranch(t, -1, 0, 0, 4);
    addBranch(t, 0, 2, 0, 2);
    expect(trunkAttachFraction(t, branchAt(t, 0))).toBe(0);
    expect(branchCarriesFoliage(t, branchAt(t, 0))).toBe(true);
    expect(branchCarriesFoliage(t, branchAt(t, 1))).toBe(true);
    expect(branchBearsPad(t, branchAt(t, 0))).toBe(false);
    expect(branchBearsPad(t, branchAt(t, 1))).toBe(true);
  });

  it('gives branches at any height of the main trunk foliage, and jin none', () => {
    const t = twinTrunkTree();
    addBranch(t, -1, 29, 0, 4);
    addBranch(t, -1, 31, 0, 4);
    addBranch(t, -1, 50, 0, 4);
    branchAt(t, 2).dead = true;
    expect(t.branches.map((b) => branchCarriesFoliage(t, b))).toEqual([true, true, false]);
    expect(t.branches.map((b) => branchBearsPad(t, b))).toEqual([true, true, false]);
  });
});

describe('twigs on twigs', () => {
  /** A trunk branch high on a 10 cm trunk, a twig on it, and a twig on that. */
  function ramified(): BonsaiTree {
    const t = createTree('juniper', 'seed', 0);
    t.trunk.heightCm = 10;
    addBranch(t, -1, 6, 0, 5);
    addBranch(t, 0, 3, 30, 3);
    addBranch(t, 1, 1, 60, 1);
    return t;
  }

  it('reads each branch order from its parent chain, and a broken chain as ending there', () => {
    const t = ramified();
    expect(t.branches.map((b) => branchOrder(t, b))).toEqual([0, 1, 2]);
    expect(branchLineage(t, must(t.branches[2])).map((b) => b.id)).toEqual([2, 1, 0]);
    expect(t.branches.map((b) => inSubtreeOf(t, b, 1))).toEqual([false, true, true]);
    must(t.branches[0]).parentId = 2; // a damaged cycle still ends
    expect(branchOrder(t, must(t.branches[2]))).toBe(3);
  });

  it('attaches every order at its trunk branch and bears the pad on the tip alone', () => {
    const t = ramified();
    expect(t.branches.map((b) => trunkAttachFraction(t, b))).toEqual([0.6, 0.6, 0.6]);
    expect(t.branches.map((b) => branchBearsPad(t, b))).toEqual([false, false, true]);
  });
});

describe('stripFoliage', () => {
  it('zeroes the branch and its twigs at every order, live only', () => {
    const tree = createTree('juniper', 'seed', 99);
    addBranch(tree, -1, 1, 0, 5);
    addBranch(tree, -1, 1.5, 180, 4);
    addBranch(tree, 0, 2, 0, 2);
    addBranch(tree, 2, 2, 0, 1);
    setFoliage(tree, 0.7);
    const dead = tree.branches[3];
    if (dead !== undefined) dead.dead = true;
    expect(strippableBranches(tree, 0).map((b) => b.id)).toEqual([0, 2]);
    stripFoliage(tree, 0);
    expect(tree.branches.map((b) => b.foliage)).toEqual([0, 0.7, 0, 0.7]);
  });

  it('strips nothing for a branch that does not exist', () => {
    const tree = createTree('juniper', 'seed', 99);
    addBranch(tree, -1, 1, 0, 5);
    setFoliage(tree, 0.7);
    stripFoliage(tree, 9);
    expect(tree.branches[0]?.foliage).toBe(0.7);
  });
});

describe('foliage pads', () => {
  /** On a 10 cm trunk: branch 0 high with twig 3 on it, branch 1 high, branch 2 low on the trunk. */
  function padded(): BonsaiTree {
    const t = createTree('juniper', 'seed', 0);
    t.trunk.heightCm = 10;
    addBranch(t, -1, 6, 0, 5);
    addBranch(t, -1, 8, 180, 4);
    addBranch(t, -1, 1, 90, 3);
    addBranch(t, 0, 3, 30, 2);
    return t;
  }

  it('derives the density as the mean of the pad-bearing tips alone', () => {
    const t = padded();
    [0.9, 0.2, 0.8, 0.6].forEach((f, i) => (must(t.branches[i]).foliage = f));
    expect(foliagePads(t)).toEqual([t.branches[1], t.branches[2], t.branches[3]]);
    expect(foliageDensity(t)).toBeCloseTo(1.6 / 3, 10);
    setFoliage(t, 0.3);
    expect(foliageDensity(t)).toBe(0.3);
  });

  it('counts the trunk tip as the one pad of a tree with none on a branch', () => {
    const t = createTree('juniper', 'seed', 0);
    expect(foliagePads(t)).toEqual([t.trunk]);
    addBranch(t, -1, 0.5, 0, 1);
    expect(foliagePads(t)).toEqual(t.branches);
    must(t.branches[0]).dead = true;
    expect(foliagePads(t)).toEqual([t.trunk]);
    t.trunk.foliage = 0.3;
    expect(foliageDensity(t)).toBe(0.3);
  });

  it("starts a twig at its parent's foliage and a trunk branch at the tree's density", () => {
    const t = createTree('juniper', 'seed', 0);
    t.trunk.heightCm = 10;
    addBranch(t, -1, 6, 0, 5);
    addBranch(t, -1, 8, 180, 4);
    must(t.branches[0]).foliage = 0.75;
    must(t.branches[1]).foliage = 0.25;
    addBranch(t, 0, 3, 30, 2);
    expect(t.branches[2]?.foliage).toBe(0.75);
    expect(foliageDensity(t)).toBe(0.5);
    addBranch(t, -1, 9, 90, 2);
    expect(t.branches[3]?.foliage).toBe(0.5);
  });

  it('thins only the pads a branch carries, every pad tree-wide, and the trunk tip of a bare tree', () => {
    const t = padded();
    setFoliage(t, 0.5);
    thinFoliage(t, 0.125, 0);
    expect(t.branches.map((b) => b.foliage)).toEqual([0.375, 0.5, 0.5, 0.375]);
    thinFoliage(t, 0.25);
    expect(t.branches.map((b) => b.foliage)).toEqual([0.125, 0.25, 0.25, 0.125]);
    expect(t.trunk.foliage).toBe(0.25);

    const bare = createTree('juniper', 'seed', 0);
    addBranch(bare, -1, 0.5, 0, 1);
    must(bare.branches[0]).dead = true;
    bare.trunk.foliage = 0.5;
    thinFoliage(bare, 0.125, 0);
    expect(foliageDensity(bare)).toBe(0.375);
    expect(bare.branches[0]?.foliage).toBe(0.1);
  });
});
