import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createInventory } from './inventory';
import { deserializeSave } from './save';
import { scorePot } from './forestScore';
import { scoreTree } from './scoring';
import { SHOP_CATALOGUE, sellPrice, sellTree, shopBuy } from './shop';
import { createNewGameState } from './state';
import { addTree, potOf } from './pots';
import { carriedTree, pickUpTree, spawnTree } from './tree';
import type { GameState } from './types';
import { roundHalfToEven } from './world';

function makeState(money: number): GameState {
  return {
    day: 0,
    timeOfDayS: 0,
    room: 'shed',
    money,
    inventory: createInventory(),
    trees: [],
    nextTreeId: 0,
    pots: [],
    nextPotId: 0,
    tutorialStep: -1,
    seasonTipShown: false,
    gardenRockFound: false,
    placed: [],
    nextPlacedId: 0,
    paused: false,
  };
}

describe('SHOP_CATALOGUE', () => {
  it('has the prototype items, prices and order, then the furniture', () => {
    expect(SHOP_CATALOGUE.map((i) => [i.key, i.label, i.price, i.section])).toEqual([
      ['clay', 'Clay', 4, 'supplies'],
      ['pot', 'Pot', 12, 'supplies'],
      ['wire', 'Wire', 8, 'supplies'],
      ['fertilizer', 'Fertilizer', 10, 'supplies'],
      ['fancy_pot', 'Fancy Pot', 80, 'supplies'],
      ['soil_premium', 'Akadama Mix', 18, 'supplies'],
      ['rock', 'Rock', 20, 'supplies'],
      ['seed_juniper', 'Juniper Seed', 9, 'seeds'],
      ['seed_maple', 'Maple Seed', 9, 'seeds'],
      ['seed_pine', 'Pine Seed', 9, 'seeds'],
      ['pedestal', 'Pedestal', 30, 'furniture'],
      ['floor_shelf', 'Floor shelf', 50, 'furniture'],
    ]);
  });
});

function day14(): GameState {
  const text = readFileSync(
    new URL('./__fixtures__/prototype-save-v1-day14.json', import.meta.url),
    'utf8',
  );
  return deserializeSave(text);
}

describe('sellPrice and sellTree', () => {
  it('prices a tree at twice its score, rounded half to even', () => {
    const fresh = createNewGameState();
    const starter = fresh.trees[0];
    if (!starter) throw new Error('no starter');
    expect(scoreTree(starter, fresh).total).toBe(74);
    expect(sellPrice(starter, fresh)).toBe(148);
    // scoreTree floors its total, so the GML's round never meets a half here.
    const saved = day14();
    expect(
      saved.trees.map((t) => [t.name, scoreTree(t, saved).total, sellPrice(t, saved)]),
    ).toEqual([
      ['Starter', 50, 100],
      ['Fancy #1', 63, 126],
    ]);
  });

  it('sells once: location sold, money added; a second sale refuses and changes nothing', () => {
    const state = day14();
    const tree = state.trees[0];
    if (!tree) throw new Error('no fixture tree');
    const price = sellPrice(tree, state);
    expect(sellTree(state, tree)).toBe(price);
    expect(potOf(state, tree).location).toBe('sold');
    expect(state.money).toBe(132 + price);
    expect(state.trees).toContain(tree);
    expect(sellTree(state, tree)).toBeUndefined();
    expect(state.money).toBe(132 + price);
  });

  it('selling the carried tree leaves nothing carried', () => {
    const state = createNewGameState();
    const tree = state.trees[0];
    if (!tree) throw new Error('no starter');
    expect(pickUpTree(state, tree)).toBe(true);
    expect(carriedTree(state)).toBe(tree);
    expect(sellTree(state, tree)).toBe(sellPrice(tree, state));
    expect(carriedTree(state)).toBeUndefined();
  });
});

describe('shopBuy', () => {
  it('debits money and adds stock', () => {
    const state = makeState(100);
    expect(shopBuy(state, 'pot', 3, 12)).toBe(true);
    expect(state.money).toBe(64);
    expect(state.inventory.pot).toBe(5);
  });

  it('sells a rock at $20, crediting one rock', () => {
    const state = makeState(100);
    expect(shopBuy(state, 'rock', 1, 20)).toBe(true);
    expect(state.money).toBe(80);
    expect(state.inventory.rock).toBe(1);
  });

  it('allows spending exactly all the money', () => {
    const state = makeState(80);
    expect(shopBuy(state, 'fancy_pot', 1, 80)).toBe(true);
    expect(state.money).toBe(0);
    expect(state.inventory.fancy_pot).toBe(1);
  });

  it('sells seed packets at $9, crediting the seed and nothing else', () => {
    for (const key of ['seed_juniper', 'seed_maple', 'seed_pine'] as const) {
      const state = makeState(100);
      const before = { ...state.inventory };
      const item = SHOP_CATALOGUE.find((i) => i.key === key);
      expect(item?.price).toBe(9);
      expect(shopBuy(state, key, 1, item?.price ?? 0)).toBe(true);
      expect(state.money).toBe(91);
      expect(state.inventory).toEqual({ ...before, [key]: before[key] + 1 });
    }
  });

  it('sells a pedestal at $30 and a floor shelf at $50, crediting that piece only', () => {
    for (const [key, price] of [
      ['pedestal', 30],
      ['floor_shelf', 50],
    ] as const) {
      const state = makeState(100);
      const before = { ...state.inventory };
      expect(SHOP_CATALOGUE.find((i) => i.key === key)?.price).toBe(price);
      expect(shopBuy(state, key, 1, price)).toBe(true);
      expect(state.money).toBe(100 - price);
      expect(state.inventory).toEqual({ ...before, [key]: before[key] + 1 });
    }
  });

  it('refuses when too poor and changes nothing', () => {
    const state = makeState(79);
    expect(shopBuy(state, 'fancy_pot', 1, 80)).toBe(false);
    expect(state.money).toBe(79);
    expect(state.inventory.fancy_pot).toBe(0);
  });
});

describe('sellPrice for a forest', () => {
  it('is round(forest score * 2 * (1 + 0.1 * (n - 1))), and a lone tree is round(score * 2)', () => {
    const state = createNewGameState();
    state.trees = [];
    state.pots = [];
    const host = spawnTree(state, 'juniper', 'seed');
    host.trunk.heightCm = 30;
    addTree(state, host, 'shed');
    expect(sellPrice(host, state)).toBe(scoreTree(host, state).total * 2);

    [18, 10].forEach((heightCm, i) => {
      const t = spawnTree(state, 'juniper', 'seed');
      t.trunk.heightCm = heightCm;
      state.trees.push(t);
      t.potId = host.potId;
      t.potPosCm = { x: (i + 1) * 6, y: 0 };
    });
    const score = scorePot(state, host).total;
    const price = roundHalfToEven(score * 2 * 1.2);
    expect(sellPrice(host, state)).toBe(price);
    expect(sellTree(state, host)).toBe(price);
    expect(state.trees.every((t) => potOf(state, t).location === 'sold')).toBe(true);
  });
});
