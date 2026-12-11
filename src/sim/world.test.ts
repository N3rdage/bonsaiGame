import { describe, expect, it } from 'vitest';
import { scorePot } from './forestScore';
import { scoreTree } from './scoring';
import { createNewGameState } from './state';
import { createTree, setLocation } from './tree';
import { ownPot } from './pots';
import type { GameState } from './types';
import {
  DISPLAY_REVENUE_RATE,
  FANCY_POT_REVENUE_MULT,
  advanceDayAllTrees,
  roundHalfToEven,
} from './world';

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('expected a value');
  return v;
}

/** Deterministic rng that never triggers natural branch spawns. */
const rng = () => 0.999;

function stateWith(...locations: string[]): GameState {
  const state = createNewGameState();
  state.trees = locations.map((loc, i) => {
    const t = createTree('juniper', 'cutting', i);
    setLocation(state, t, loc);
    return t;
  });
  state.day = 10;
  return state;
}

describe('advanceDayAllTrees', () => {
  it('moves the calendar and ticks every tree once per day', () => {
    const state = stateWith('shed', 'garden');
    const before = state.trees.map((t) => t.ageDays);
    advanceDayAllTrees(state, 3, rng);
    expect(state.day).toBe(13);
    state.trees.forEach((t, i) => {
      expect(t.ageDays).toBe((before[i] ?? 0) + 3);
    });
  });

  it('pays round(total * 0.1) per day for a displayed tree', () => {
    const state = stateWith('displayed:lounge_mantel');
    const money = state.money;
    const revenue = advanceDayAllTrees(state, 3, rng);
    const tree = must(state.trees[0]);
    const expected = Math.round(scoreTree(tree, state).total * DISPLAY_REVENUE_RATE) * 3;
    expect(revenue).toBe(expected);
    expect(revenue).toBeGreaterThan(0);
    expect(state.money - money).toBe(revenue);
  });

  it('pays the 1.25x rate for a fancy pot', () => {
    const state = stateWith('displayed:lounge_mantel');
    ownPot(state, must(state.trees[0])).tier = 1;
    const money = state.money;
    const revenue = advanceDayAllTrees(state, 2, rng);
    const total = scoreTree(must(state.trees[0]), state).total;
    expect(revenue).toBe(Math.round(total * DISPLAY_REVENUE_RATE * FANCY_POT_REVENUE_MULT) * 2);
    expect(state.money - money).toBe(revenue);
  });

  it('does nothing while paused, and resumes once unpaused', () => {
    const state = stateWith('shed', 'displayed:lounge_mantel');
    state.paused = true;
    const trees = structuredClone(state.trees);
    const money = state.money;
    expect(advanceDayAllTrees(state, 3, rng)).toBe(0);
    expect(state.day).toBe(10);
    expect(state.trees).toEqual(trees);
    expect(state.money).toBe(money);

    state.paused = false;
    expect(advanceDayAllTrees(state, 3, rng)).toBeGreaterThan(0);
    expect(state.day).toBe(13);
    expect(must(state.trees[0]).ageDays).toBe(must(trees[0]).ageDays + 3);
    expect(state.money).toBeGreaterThan(money);
  });

  it('pays nothing for trees that are not displayed', () => {
    const state = stateWith('shed', 'inventory', 'sold');
    const money = state.money;
    expect(advanceDayAllTrees(state, 5, rng)).toBe(0);
    expect(state.money).toBe(money);
  });
});

describe('display revenue for a forest', () => {
  function forestOnPedestal(heights: number[]): GameState {
    const state = stateWith('displayed:lounge_mantel');
    const host = must(state.trees[0]);
    host.trunk.heightCm = must(heights[0]);
    host.potPosCm = { x: 0, y: 0 };
    heights.slice(1).forEach((heightCm, i) => {
      const t = createTree('juniper', 'cutting', i + 10);
      t.trunk.heightCm = heightCm;
      t.potId = host.potId;
      t.potPosCm = { x: (i + 1) * 6, y: 0 };
      state.trees.push(t);
    });
    return state;
  }

  it('pays the pot once, on the forest score, with the tree bonus', () => {
    const state = forestOnPedestal([30, 20, 12]);
    const score = scorePot(state, must(state.trees[0])).total;
    const revenue = advanceDayAllTrees(state, 2, rng);
    expect(revenue).toBe(roundHalfToEven(score * DISPLAY_REVENUE_RATE * 1.2) * 2);
  });

  it('adds the fancy pot multiplier to the tree bonus', () => {
    const state = forestOnPedestal([30, 20, 12]);
    ownPot(state, must(state.trees[0])).tier = 1;
    const score = scorePot(state, must(state.trees[0])).total;
    const revenue = advanceDayAllTrees(state, 1, rng);
    expect(revenue).toBe(
      roundHalfToEven(score * DISPLAY_REVENUE_RATE * FANCY_POT_REVENUE_MULT * 1.2),
    );
  });

  it('pays a lone tree as before', () => {
    const state = stateWith('displayed:lounge_mantel');
    const revenue = advanceDayAllTrees(state, 1, rng);
    expect(revenue).toBe(
      roundHalfToEven(scoreTree(must(state.trees[0]), state).total * DISPLAY_REVENUE_RATE),
    );
  });
});
