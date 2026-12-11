import { describe, expect, it } from 'vitest';
import {
  FOREST_COMPOSITION_WEIGHT,
  FOREST_DOMINANT_RATIO,
  FOREST_HEIGHT_SPREAD_BAND,
  FOREST_TREE_BONUS,
  FOREST_TREE_WEIGHT,
  compositionCriteria,
  forestMult,
  forestTotal,
  scorePot,
} from './forestScore';
import { addTree, ownPot } from './pots';
import { scoreTree } from './scoring';
import { createNewGameState } from './state';
import { spawnTree } from './tree';
import type { BonsaiTree, GameState } from './types';

/** A pot in the shed holding one tree per height, trunks 5 cm apart along x unless `crammed`. */
function forestOf(heights: number[], crammed = false): { state: GameState; trees: BonsaiTree[] } {
  const state = createNewGameState();
  state.trees = [];
  state.pots = [];
  const trees = heights.map((h, i) => {
    const tree = spawnTree(state, 'juniper', 'seed');
    tree.trunk.heightCm = h;
    if (i === 0) addTree(state, tree, 'shed');
    else {
      const first = state.trees[0];
      if (first === undefined) throw new Error('no host');
      state.trees.push(tree);
      tree.potId = ownPot(state, first).id;
    }
    tree.potPosCm = { x: crammed ? i * 0.5 : i * 5, y: 0 };
    return tree;
  });
  return { state, trees };
}

const value = (trees: BonsaiTree[], label: string): number =>
  compositionCriteria(trees).find((c) => c.label === label)?.value ?? NaN;

describe('forest numbers', () => {
  it('pins the weights, ratio, band and bonus', () => {
    expect(FOREST_TREE_WEIGHT).toBe(0.6);
    expect(FOREST_COMPOSITION_WEIGHT).toBe(0.4);
    expect(FOREST_DOMINANT_RATIO).toBe(1.25);
    expect(FOREST_HEIGHT_SPREAD_BAND).toEqual({ lo: 0.25, hi: 0.5, falloff: 0.25 });
    expect(FOREST_TREE_BONUS).toBe(0.1);
    expect(forestMult(1)).toBe(1);
    expect(forestMult(5)).toBeCloseTo(1.4);
  });
});

describe('composition criteria', () => {
  it('scores odd counts 1 and even counts 0', () => {
    expect(value(forestOf([20, 10, 15]).trees, 'Odd count')).toBe(1);
    expect(value(forestOf([20, 10]).trees, 'Odd count')).toBe(0);
  });

  it('scores a dominant tree 1 at the ratio, 0 at equal heights, linearly between', () => {
    expect(value(forestOf([25, 20, 10]).trees, 'Dominant tree')).toBe(1);
    expect(value(forestOf([30, 20, 10]).trees, 'Dominant tree')).toBe(1);
    expect(value(forestOf([20, 20, 10]).trees, 'Dominant tree')).toBe(0);
    expect(value(forestOf([22.5, 20, 10]).trees, 'Dominant tree')).toBeCloseTo(0.5);
  });

  it('scores equal heights 0 and a varied set 1 on the spread of heights', () => {
    expect(value(forestOf([15, 15, 15]).trees, 'Spread of heights')).toBe(0);
    expect(value(forestOf([30, 22, 18, 14, 10]).trees, 'Spread of heights')).toBe(1);
  });

  it('scores spacing as the fraction of pairs at least the minimum gap apart', () => {
    expect(value(forestOf([30, 20, 10]).trees, 'Spacing')).toBe(1);
    expect(value(forestOf([30, 20, 10], true).trees, 'Spacing')).toBe(0);
    const { trees } = forestOf([30, 20, 10]);
    const last = trees[2];
    if (last === undefined) throw new Error('no tree');
    last.potPosCm = { x: 10.5, y: 0 };
    expect(value(trees, 'Spacing')).toBeCloseTo(1);
    last.potPosCm = { x: 6, y: 0 };
    expect(value(trees, 'Spacing')).toBeCloseTo(2 / 3);
  });
});

describe('scorePot', () => {
  it('is exactly scoreTree for a tree alone', () => {
    const { state, trees } = forestOf([20]);
    const tree = trees[0];
    if (tree === undefined) throw new Error('no tree');
    expect(scorePot(state, tree)).toEqual({
      total: scoreTree(tree, state).total,
      composition: 1,
      criteria: [],
    });
  });

  it('gives a textbook five-tree forest a composition of 1', () => {
    const { state, trees } = forestOf([30, 22, 18, 14, 10]);
    const tree = trees[0];
    if (tree === undefined) throw new Error('no tree');
    const score = scorePot(state, tree);
    expect(score.composition).toBe(1);
    const average = trees.reduce((s, t) => s + scoreTree(t, state).total, 0) / trees.length;
    expect(score.total).toBe(Math.floor(0.6 * average + 40));
  });

  it('scores a cramped forest of three equal trees low on composition', () => {
    const { state, trees } = forestOf([15, 15, 15], true);
    const tree = trees[0];
    if (tree === undefined) throw new Error('no tree');
    const score = scorePot(state, tree);
    expect(score.composition).toBeCloseTo(0.25);
    const average = trees.reduce((s, t) => s + scoreTree(t, state).total, 0) / trees.length;
    expect(score.total).toBe(Math.floor(0.6 * average + 10));
  });
});

describe('forestTotal', () => {
  it('keeps a score that is exactly whole, despite float error', () => {
    expect(FOREST_TREE_WEIGHT * (110 / 3)).toBeLessThan(22);
    expect(forestTotal((36 + 37 + 37) / 3, 0)).toBe(22);
    expect(forestTotal((11 + 12 + 12) / 3, 0)).toBe(7);
    expect(forestTotal(110 / 3, 1)).toBe(62);
  });

  it('still floors a fractional score down', () => {
    expect(forestTotal(51, 0)).toBe(30);
    expect(forestTotal(52, 0)).toBe(31);
    expect(forestTotal(50, 0.5)).toBe(50);
  });
});
