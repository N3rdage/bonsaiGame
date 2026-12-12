import { describe, expect, it } from 'vitest';
import {
  FOREST_SEED_COUNTS,
  PLANTED_LOCATION,
  makePot,
  plantCutting,
  plantSeed,
  sowForest,
} from './planting';
import { FOREST_MIN_GAP_CM, MAX_FOREST_TREES } from './pots';
import { createNewGameState } from './state';
import type { GameState, PotShape } from './types';
import { TUTORIAL_DONE, TUTORIAL_PLANT, TUTORIAL_WATER } from './tutorial';

describe('makePot', () => {
  it('turns one clay into one pot and reports the counts after, two spaces after "pot"', () => {
    const state = createNewGameState();
    expect([state.inventory.clay, state.inventory.pot]).toEqual([5, 2]);
    expect(makePot(state)).toBe('Made a pot  (3 pots, 4 clay left)');
    expect([state.inventory.clay, state.inventory.pot]).toEqual([4, 3]);
  });

  it('refuses without clay and changes nothing', () => {
    const state = createNewGameState();
    state.inventory.clay = 0;
    const before = { ...state.inventory };
    expect(makePot(state)).toBe('Not enough clay to make a pot');
    expect(state.inventory).toEqual(before);
  });
});

describe('plantCutting', () => {
  const withCutting = () => {
    const state = createNewGameState();
    state.inventory.cutting_juniper = 2;
    state.inventory.fancy_pot = 1;
    state.inventory.soil_premium = 1;
    return state;
  };

  it('uses a pot and a cutting and puts New Juniper in the shed', () => {
    const state = withCutting();
    const before = { ...state.inventory };
    const tree = plantCutting(state, 'juniper', false, false);
    expect(state.inventory).toEqual({
      ...before,
      pot: before.pot - 1,
      cutting_juniper: before.cutting_juniper - 1,
    });
    expect(tree).toBe(state.trees[1]);
    expect(tree).toMatchObject({
      id: 1,
      speciesKey: 'juniper',
      origin: 'cutting',
      name: 'New Juniper',
      potId: 1,
      potPosCm: { x: 0, y: 0 },
      trunk: { heightCm: 8 },
    });
    expect(state.nextTreeId).toBe(2);
    // A pot of its own, beside Granny's.
    expect(state.pots).toEqual([
      { id: 0, tier: 0, shape: 'round', soil: 0, lastRepotDay: 0, location: 'shed' },
      { id: 1, tier: 0, shape: 'round', soil: 0, lastRepotDay: 0, location: 'shed' },
    ]);
    expect(state.nextPotId).toBe(2);
  });

  it('uses a fancy pot and premium soil when asked', () => {
    const state = withCutting();
    const before = { ...state.inventory };
    plantCutting(state, 'juniper', true, true);
    expect(state.inventory).toEqual({
      ...before,
      fancy_pot: 0,
      soil_premium: 0,
      cutting_juniper: before.cutting_juniper - 1,
    });
    expect(state.pots[1]).toMatchObject({ tier: 1, soil: 1 });
  });

  it('plants without soil when premium soil is asked for but out of stock', () => {
    const state = withCutting();
    state.inventory.soil_premium = 0;
    plantCutting(state, 'juniper', false, true);
    expect(state.pots[1]?.soil).toBe(0);
    expect(state.inventory.soil_premium).toBe(0);
  });

  it('refuses without the chosen pot kind, or without the cutting, and consumes nothing', () => {
    const state = withCutting();
    state.inventory.fancy_pot = 0;
    const before = { ...state.inventory };
    expect(plantCutting(state, 'juniper', true, true)).toBeUndefined();
    state.inventory.pot = 0;
    expect(plantCutting(state, 'juniper', false, true)).toBeUndefined();
    state.inventory.pot = before.pot;
    expect(plantCutting(state, 'maple', false, true)).toBeUndefined();
    expect(plantCutting(state, 'pine', false, true)).toBeUndefined();
    expect(state.inventory).toEqual(before);
    expect(state.trees).toHaveLength(1);
    expect(state.nextTreeId).toBe(1);
  });

  it('names a maple by its display name', () => {
    const state = createNewGameState();
    state.inventory.cutting_maple = 1;
    expect(plantCutting(state, 'maple', false, false)?.name).toBe('New Japanese Maple');
    expect(state.inventory.cutting_maple).toBe(0);
  });

  it('advances the tutorial only from its Plant step', () => {
    const state = withCutting();
    expect(state.tutorialStep).toBe(TUTORIAL_WATER);
    plantCutting(state, 'juniper', false, false);
    expect(state.tutorialStep).toBe(TUTORIAL_WATER);
    state.tutorialStep = TUTORIAL_PLANT;
    plantCutting(state, 'juniper', false, false);
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
  });
});

describe('plantSeed', () => {
  const withSeeds = () => {
    const state = createNewGameState();
    state.inventory.fancy_pot = 1;
    state.inventory.soil_premium = 1;
    return state;
  };

  it('uses a pot and the starting maple seed and puts a 2 cm sprout in the shed', () => {
    const state = withSeeds();
    const before = { ...state.inventory };
    expect(before.seed_maple).toBe(1);
    const tree = plantSeed(state, 'maple', false, false);
    expect(state.inventory).toEqual({ ...before, pot: before.pot - 1, seed_maple: 0 });
    expect(tree).toBe(state.trees[1]);
    expect(tree).toMatchObject({
      id: 1,
      speciesKey: 'maple',
      origin: 'seed',
      name: 'New Japanese Maple',
      potId: 1,
      vitality: 100,
      foliageDensity: 0.1,
      trunk: { heightCm: 2, girthMm: 1.5 },
      branches: [],
    });
    expect(state.nextTreeId).toBe(2);
  });

  it('plants a pine seed as a 2 cm pine sprout', () => {
    const state = withSeeds();
    state.inventory.seed_pine = 1;
    const before = { ...state.inventory };
    const tree = plantSeed(state, 'pine', false, false);
    expect(state.inventory).toEqual({ ...before, pot: before.pot - 1, seed_pine: 0 });
    expect(tree).toMatchObject({
      speciesKey: 'pine',
      origin: 'seed',
      name: 'New Pine',
      potId: 1,
      trunk: { heightCm: 2, girthMm: 1.5 },
      branches: [],
    });
  });

  it('uses a fancy pot and premium soil when asked', () => {
    const state = withSeeds();
    const before = { ...state.inventory };
    const tree = plantSeed(state, 'juniper', true, true);
    expect(state.inventory).toEqual({
      ...before,
      fancy_pot: 0,
      soil_premium: 0,
      seed_juniper: 0,
    });
    expect(tree?.name).toBe('New Juniper');
    expect(state.pots[1]).toMatchObject({ tier: 1, soil: 1 });
  });

  it('plants without soil when premium soil is asked for but out of stock', () => {
    const state = withSeeds();
    state.inventory.soil_premium = 0;
    plantSeed(state, 'maple', false, true);
    expect(state.pots[1]?.soil).toBe(0);
    expect(state.inventory.soil_premium).toBe(0);
  });

  it('refuses without the chosen pot kind, or without the seed, and consumes nothing', () => {
    const state = withSeeds();
    state.inventory.fancy_pot = 0;
    const before = { ...state.inventory };
    expect(plantSeed(state, 'maple', true, true)).toBeUndefined();
    state.inventory.pot = 0;
    expect(plantSeed(state, 'maple', false, true)).toBeUndefined();
    state.inventory.pot = before.pot;
    state.inventory.seed_juniper = 0;
    expect(plantSeed(state, 'juniper', false, true)).toBeUndefined();
    expect(plantSeed(state, 'pine', false, true)).toBeUndefined();
    expect(state.inventory).toEqual({ ...before, seed_juniper: 0 });
    expect(state.trees).toHaveLength(1);
    expect(state.nextTreeId).toBe(1);
  });

  it('advances the tutorial only from its Plant step', () => {
    const state = withSeeds();
    plantSeed(state, 'juniper', false, false);
    expect(state.tutorialStep).toBe(TUTORIAL_WATER);
    state.tutorialStep = TUTORIAL_PLANT;
    plantSeed(state, 'maple', false, false);
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
  });
});

describe('sowForest', () => {
  const withSeeds = () => {
    const state = createNewGameState();
    state.inventory.seed_juniper = 8;
    state.inventory.fancy_pot = 1;
    state.inventory.soil_premium = 2;
    return state;
  };

  it('allows three, five and seven seeds, the most a pot holds', () => {
    expect(FOREST_SEED_COUNTS).toEqual([3, 5, 7]);
    expect(FOREST_SEED_COUNTS.at(-1)).toBe(MAX_FOREST_TREES);
  });

  it('uses one pot, the seeds and one premium soil, and sows every tree in one pot', () => {
    const state = withSeeds();
    const before = { ...state.inventory };
    const potsBefore = state.pots.length;
    const trees = sowForest(state, 'juniper', 5, 'slab', false, true);
    expect(state.inventory).toEqual({
      ...before,
      pot: before.pot - 1,
      seed_juniper: 3,
      soil_premium: 1,
    });
    expect(trees).toHaveLength(5);
    expect(trees?.map((t) => t.name)).toEqual([
      'New Juniper 1',
      'New Juniper 2',
      'New Juniper 3',
      'New Juniper 4',
      'New Juniper 5',
    ]);
    expect(state.pots).toHaveLength(potsBefore + 1);
    const pot = state.pots.find((p) => p.id === trees?.[0]?.potId);
    expect(pot).toMatchObject({ tier: 0, shape: 'slab', soil: 1, location: PLANTED_LOCATION });
    for (const tree of trees ?? []) {
      expect(tree).toMatchObject({ origin: 'seed', potId: pot?.id, trunk: { heightCm: 2 } });
    }
  });

  it('uses a fancy pot when asked and no soil when none is asked for', () => {
    const state = withSeeds();
    const trees = sowForest(state, 'juniper', 3, 'oval', true, false);
    expect(state.inventory).toMatchObject({ fancy_pot: 0, seed_juniper: 5, soil_premium: 2 });
    expect(state.pots.find((p) => p.id === trees?.[0]?.potId)).toMatchObject({
      tier: 1,
      shape: 'oval',
      soil: 0,
    });
  });

  it('places the trunks apart, inside the pot', () => {
    for (const count of FOREST_SEED_COUNTS) {
      for (const shape of ['oval', 'slab'] as const) {
        const state = withSeeds();
        const trees = sowForest(state, 'juniper', count, shape, false, false) ?? [];
        const spots = trees.map((t) => t.potPosCm);
        expect(new Set(spots.map((p) => `${String(p.x)},${String(p.y)}`)).size).toBe(count);
        spots.forEach((a, i) => {
          for (const b of spots.slice(i + 1)) {
            expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(FOREST_MIN_GAP_CM);
          }
        });
      }
    }
  });

  it('leaves every tree in a pot that exists and no pot without a tree', () => {
    const state = withSeeds();
    sowForest(state, 'juniper', 7, 'oval', false, false);
    const ids = new Set(state.pots.map((p) => p.id));
    expect(state.trees.every((t) => ids.has(t.potId))).toBe(true);
    expect(state.pots.every((p) => state.trees.some((t) => t.potId === p.id))).toBe(true);
    expect(state.trees).toHaveLength(8);
  });

  it('refuses, consuming nothing, without the pot, enough seeds, an allowed count or a forest shape', () => {
    const refused = (
      change: (state: GameState) => void,
      count: number,
      shape: PotShape,
      fancy = false,
    ): void => {
      const state = withSeeds();
      change(state);
      const before = { ...state.inventory };
      expect(sowForest(state, 'juniper', count, shape, fancy, true)).toBeUndefined();
      expect(state.inventory).toEqual(before);
      expect(state.trees).toHaveLength(1);
      expect(state.pots).toHaveLength(1);
    };
    refused((s) => (s.inventory.pot = 0), 3, 'slab');
    refused((s) => (s.inventory.fancy_pot = 0), 3, 'slab', true);
    refused((s) => (s.inventory.seed_juniper = 4), 5, 'slab');
    refused(() => undefined, 4, 'slab');
    refused(() => undefined, 1, 'slab');
    refused(() => undefined, 3, 'round');
    refused(() => undefined, 3, 'cascade');
  });

  it('advances the tutorial from its Plant step', () => {
    const state = withSeeds();
    state.tutorialStep = TUTORIAL_PLANT;
    sowForest(state, 'juniper', 3, 'slab', false, false);
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
  });
});
