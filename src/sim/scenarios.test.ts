import { describe, expect, it } from 'vitest';
import { repotCheck } from './growth';
import { ROOT_START_LENGTH_CM } from './rock';
import {
  SCENARIOS,
  SCENARIO_ROCK,
  SCENARIO_ROOT_GROWN_CM,
  isScenarioKey,
  type ScenarioKey,
} from './scenarios';
import { SAVE_VERSION, deserializeSave, serializeState } from './save';
import { seasonForDay } from './seasons';
import { START_ROOM } from './state';
import { TUTORIAL_DONE } from './tutorial';

const KEYS = Object.keys(SCENARIOS) as ScenarioKey[];

describe('scenarios', () => {
  it.each(KEYS)('%s survives a save round trip at the current version', (key) => {
    const state = SCENARIOS[key].build();
    const text = serializeState(state, new Date(0));
    expect((JSON.parse(text) as { version: number }).version).toBe(SAVE_VERSION);
    expect(deserializeSave(text)).toEqual(state);
  });

  it('juniper-repot-cutting is spring, repottable, stocked and past the tutorial', () => {
    const state = SCENARIOS['juniper-repot-cutting'].build();
    const tree = state.trees[0];
    expect(seasonForDay(state.day)).toBe('spring');
    expect(tree && repotCheck(tree, state)).toBe('ok');
    expect(state.inventory.cutting_juniper).toBeGreaterThanOrEqual(1);
    expect(state.inventory.pot).toBeGreaterThanOrEqual(1);
    expect(state.inventory.rock).toBeGreaterThanOrEqual(1);
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
    expect(state.room).toBe(START_ROOM);
  });

  it('root-over-rock plants the starter over a rock with grown, partly bare roots', () => {
    const state = SCENARIOS['root-over-rock'].build();
    const tree = state.trees[0];
    expect(tree?.rock).toEqual(SCENARIO_ROCK);
    expect(tree?.roots).toHaveLength(SCENARIO_ROOT_GROWN_CM.length);
    for (const root of tree?.roots ?? []) {
      expect(root.lengthCm).toBeGreaterThan(ROOT_START_LENGTH_CM);
      expect(root.exposedCm).toBeGreaterThan(0);
      expect(root.exposedCm).toBeLessThanOrEqual(root.lengthCm);
      expect(root.girthMm).toBeLessThanOrEqual(tree?.trunk.girthMm ?? 0);
    }
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
  });

  it('root-over-rock-repot is the root-over-rock tree in spring, repottable, with pots', () => {
    const state = SCENARIOS['root-over-rock-repot'].build();
    const tree = state.trees[0];
    expect(seasonForDay(state.day)).toBe('spring');
    expect(tree && repotCheck(tree, state)).toBe('ok');
    expect(tree?.rock).toEqual(SCENARIO_ROCK);
    expect(tree?.roots).toEqual(SCENARIOS['root-over-rock'].build().trees[0]?.roots);
    expect(state.inventory.pot).toBeGreaterThanOrEqual(1);
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
  });

  it('root-over-rock is the same game each time', () => {
    expect(SCENARIOS['root-over-rock'].build().trees).toEqual(
      SCENARIOS['root-over-rock'].build().trees,
    );
  });

  it('accepts a scenario key and nothing else', () => {
    expect(isScenarioKey('root-over-rock')).toBe(true);
    expect(isScenarioKey('juniper-repot-cutting')).toBe(true);
    expect(isScenarioKey('nope')).toBe(false);
    expect(isScenarioKey('toString')).toBe(false);
    expect(isScenarioKey(null)).toBe(false);
  });

  it('builds an independent state each time', () => {
    const a = SCENARIOS['juniper-repot-cutting'].build();
    const b = SCENARIOS['juniper-repot-cutting'].build();
    a.inventory.pot = 99;
    a.trees.length = 0;
    expect(b.inventory.pot).not.toBe(99);
    expect(b.trees).toHaveLength(1);
  });
});
