import { describe, expect, it } from 'vitest';
import { makePot, plantCutting, plantSeed } from './planting';
import { createNewGameState } from './state';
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
