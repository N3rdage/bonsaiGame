import { describe, expect, it } from 'vitest';
import { repotTree } from './growth';
import { addTree } from './pots';
import { MAX_SAVE_HISTORY, deserializeSave, serializeState } from './save';
import { createNewGameState } from './state';
import { TRAINING_LOG_KEEP, addBranch, createTree } from './tree';
import {
  activeWireForBranch,
  applyWire,
  clipBranch,
  isPruneSeason,
  pruneBranch,
  removeWire,
} from './training';
import type { BonsaiTree, GameState } from './types';

const ACTIONS = MAX_SAVE_HISTORY + 5;

function fixture(): { state: GameState; tree: BonsaiTree } {
  const state = createNewGameState();
  state.day = 10;
  const tree = createTree('juniper', 'seed', 99);
  addBranch(tree, -1, 1, 0, 5);
  addBranch(tree, -1, 1.5, 180, 4);
  addBranch(tree, -1, 1.8, 90, 6);
  state.trees = [];
  addTree(state, tree, 'shed');
  return { state, tree };
}

/** The tree after a save and load through the real save path. */
function reloaded(state: GameState): BonsaiTree {
  const tree = deserializeSave(serializeState(state, new Date(2026, 0, 2))).trees[0];
  if (tree === undefined) throw new Error('expected a tree');
  return tree;
}

describe('bounded training histories', () => {
  it('keeps the log window below the load cap', () => {
    expect(TRAINING_LOG_KEEP).toBeLessThan(MAX_SAVE_HISTORY);
  });

  it('bounds clipsHistory and the save still loads', () => {
    const { state, tree } = fixture();
    for (let i = 0; i < ACTIONS; i++) clipBranch(tree, state, 0, 0.1);
    expect(tree.clipsHistory).toHaveLength(TRAINING_LOG_KEEP);
    expect(reloaded(state).clipsHistory).toHaveLength(TRAINING_LOG_KEEP);
  });

  it('bounds prunesHistory and the save still loads', () => {
    const { state, tree } = fixture();
    state.day = 100;
    expect(isPruneSeason(state.day)).toBe(true);
    for (let i = 0; i < ACTIONS; i++) {
      addBranch(tree, -1, 1, 0, 5);
      expect(pruneBranch(tree, state, tree.branches.length - 1)).toBe(true);
    }
    expect(tree.prunesHistory).toHaveLength(TRAINING_LOG_KEEP);
    expect(reloaded(state).prunesHistory).toHaveLength(TRAINING_LOG_KEEP);
  });

  it('bounds repotsHistory and the save still loads', () => {
    const { state, tree } = fixture();
    state.inventory.pot = ACTIONS;
    for (let i = 0; i < ACTIONS; i++) {
      state.day = 113 + 112 * i;
      expect(repotTree(tree, state, 0)).toBe(true);
    }
    expect(tree.repotsHistory).toHaveLength(TRAINING_LOG_KEEP);
    expect(reloaded(state).repotsHistory).toHaveLength(TRAINING_LOG_KEEP);
  });

  it('holds at most one wire record per branch across wire and remove cycles', () => {
    const { state, tree } = fixture();
    state.inventory.wire = ACTIONS;
    for (let i = 0; i < ACTIONS; i++) {
      const id = i % 3;
      if (i % 2 === 0) removeWire(tree, state, id);
      applyWire(tree, state, id, 10, 0);
    }
    expect(tree.wiresApplied.length).toBeLessThanOrEqual(tree.branches.length);
    expect(reloaded(state).wiresApplied.length).toBeLessThanOrEqual(tree.branches.length);
  });

  it('keeps one active record when a wired branch is bent again', () => {
    const { state, tree } = fixture();
    applyWire(tree, state, 1, 15, 5);
    state.day = 20;
    applyWire(tree, state, 1, 30, -10);
    expect(tree.wiresApplied).toEqual([
      { branchId: 1, appliedDay: 10, removedDay: -1, bendTarget: 30, bendTargetV: -10 },
    ]);
    removeWire(tree, state, 1);
    expect(activeWireForBranch(tree, 1)).toBeUndefined();
  });

  it('takes off every active record of a branch, as a save with one per bend click holds', () => {
    const { state, tree } = fixture();
    const wire = { branchId: 2, removedDay: -1, bendTarget: 15, bendTargetV: 0 };
    tree.wiresApplied = [
      { ...wire, appliedDay: 3 },
      { ...wire, appliedDay: 4 },
    ];
    removeWire(tree, state, 2);
    expect(tree.wiresApplied.map((w) => w.removedDay)).toEqual([10, 10]);
    state.day = 12;
    applyWire(tree, state, 2, 15);
    expect(activeWireForBranch(tree, 2)?.appliedDay).toBe(12);
  });
});
