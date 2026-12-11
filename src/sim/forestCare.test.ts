import { describe, expect, it } from 'vitest';
import {
  FERTILIZER_DAYS,
  WATER_POUR,
  fertilizeTree,
  joinForest,
  skipTimeCost,
  skipTreeTime,
  waterTree,
} from './growth';
import { addTree, ownPot, treesInPot } from './pots';
import { createNewGameState } from './state';
import { spawnTree } from './tree';
import type { BonsaiTree, GameState } from './types';

/** Day 113 is the first day of the second spring: repot-season for joining, growing for fertiliser. */
const SPRING = 113;
const WINTER = 90;

function emptyState(day = SPRING): GameState {
  const state = createNewGameState();
  state.trees = [];
  state.pots = [];
  state.day = day;
  state.inventory.pot = 5;
  state.inventory.fertilizer = 20;
  return state;
}

function plant(state: GameState): BonsaiTree {
  const tree = spawnTree(state, 'juniper', 'seed');
  tree.trunk.heightCm = 10;
  addTree(state, tree, 'shed');
  return tree;
}

/** The `i`th of `trees`. */
function nth(trees: readonly BonsaiTree[], i: number): BonsaiTree {
  const tree = trees[i];
  if (!tree) throw new Error(`no tree ${String(i)}`);
  return tree;
}

/** A forest of `count` trees in one oval pot, joined in spring. */
function forest(state: GameState, count: number): BonsaiTree[] {
  const host = plant(state);
  ownPot(state, host).shape = 'oval';
  for (let i = 1; i < count; i++) {
    ownPot(state, host).lastRepotDay = 0;
    expect(joinForest(plant(state), host, state)).toBe('ok');
  }
  expect(treesInPot(state, host)).toHaveLength(count);
  return treesInPot(state, host);
}

describe('care on a forest', () => {
  it('one pour waters every tree, each keeping its own level', () => {
    const state = emptyState();
    const trees = forest(state, 3);
    trees.forEach((t, i) => {
      t.waterLevel = 10 + i * 40;
      t.lastWateredDay = 0;
    });
    waterTree(nth(trees, 0), state);
    expect(trees.map((t) => t.waterLevel)).toEqual([
      10 + WATER_POUR,
      Math.min(100, 50 + WATER_POUR),
      100,
    ]);
    expect(trees.every((t) => t.lastWateredDay === SPRING)).toBe(true);
  });

  it('one fertiliser feeds the whole pot', () => {
    const state = emptyState();
    const trees = forest(state, 4);
    expect(fertilizeTree(nth(trees, 2), state)).toBe(true);
    expect(state.inventory.fertilizer).toBe(19);
    for (const t of trees) {
      expect(t.fertilizedUntilDay).toBe(SPRING + FERTILIZER_DAYS);
      expect(t.lastFedDay).toBe(SPRING);
    }
  });

  it('fertilising refuses when dormant or out of fertiliser, consuming nothing', () => {
    const state = emptyState();
    const trees = forest(state, 2);
    state.inventory.fertilizer = 0;
    expect(fertilizeTree(nth(trees, 0), state)).toBe(false);
    state.inventory.fertilizer = 3;
    state.day = WINTER;
    expect(fertilizeTree(nth(trees, 0), state)).toBe(false);
    expect(state.inventory.fertilizer).toBe(3);
    expect(trees.every((t) => t.lastFedDay !== WINTER)).toBe(true);
  });

  it('a time skip costs the tree count times the single cost and ages every tree', () => {
    const state = emptyState();
    const trees = forest(state, 3);
    const ages = trees.map((t) => t.ageDays);
    expect(skipTreeTime(nth(trees, 1), state, 7, () => 0.5)).toBe(true);
    expect(state.inventory.fertilizer).toBe(20 - skipTimeCost(7) * 3);
    trees.forEach((t, i) => {
      expect(t.ageDays).toBe((ages[i] ?? -1) + 7);
    });
  });

  it('a skip short of fertiliser consumes nothing and ticks nothing', () => {
    const state = emptyState();
    const trees = forest(state, 3);
    state.inventory.fertilizer = skipTimeCost(7) * 3 - 1;
    const before = state.inventory.fertilizer;
    const ages = trees.map((t) => t.ageDays);
    expect(skipTreeTime(nth(trees, 0), state, 7)).toBe(false);
    expect(state.inventory.fertilizer).toBe(before);
    expect(trees.map((t) => t.ageDays)).toEqual(ages);
  });

  it('a tree alone is unchanged: one pour, one fertiliser, one skip cost', () => {
    const state = emptyState();
    const alone = plant(state);
    const other = plant(state);
    alone.waterLevel = 20;
    other.waterLevel = 20;
    waterTree(alone, state);
    expect(alone.waterLevel).toBe(20 + WATER_POUR);
    expect(other.waterLevel).toBe(20);
    expect(fertilizeTree(alone, state)).toBe(true);
    expect(other.fertilizedUntilDay).not.toBe(SPRING + FERTILIZER_DAYS);
    expect(state.inventory.fertilizer).toBe(19);
    expect(skipTreeTime(alone, state, 7)).toBe(true);
    expect(state.inventory.fertilizer).toBe(19 - skipTimeCost(7));
  });
});
