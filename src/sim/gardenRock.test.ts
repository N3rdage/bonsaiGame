import { describe, expect, it } from 'vitest';
import { GARDEN_ROCK_FOUND_MESSAGE, GARDEN_ROCK_GONE_MESSAGE, takeGardenRock } from './gardenRock';
import { deserializeSave, serializeState } from './save';
import { createNewGameState } from './state';

const NOW = new Date(2026, 0, 2, 3, 4);

describe('takeGardenRock', () => {
  it('starts a new game with the rock not yet found', () => {
    expect(createNewGameState().gardenRockFound).toBe(false);
  });

  it('adds exactly one rock and records it found the first time', () => {
    const state = createNewGameState();
    const before = { ...state.inventory };
    expect(takeGardenRock(state)).toBe(GARDEN_ROCK_FOUND_MESSAGE);
    expect(GARDEN_ROCK_FOUND_MESSAGE).toBe('Found a rock');
    expect(state.inventory).toEqual({ ...before, rock: before.rock + 1 });
    expect(state.gardenRockFound).toBe(true);
  });

  it('adds nothing the second time', () => {
    const state = createNewGameState();
    takeGardenRock(state);
    const after = { ...state.inventory };
    expect(takeGardenRock(state)).toBe(GARDEN_ROCK_GONE_MESSAGE);
    expect(state.inventory).toEqual(after);
    expect(state.gardenRockFound).toBe(true);
  });

  it('stays found across a save and load', () => {
    const state = createNewGameState();
    takeGardenRock(state);
    const loaded = deserializeSave(serializeState(state, NOW));
    expect(loaded.gardenRockFound).toBe(true);
    expect(takeGardenRock(loaded)).toBe(GARDEN_ROCK_GONE_MESSAGE);
    expect(loaded.inventory.rock).toBe(state.inventory.rock);
  });
});
