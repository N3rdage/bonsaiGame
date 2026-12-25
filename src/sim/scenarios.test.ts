import { describe, expect, it } from 'vitest';
import { repotCheck } from './growth';
import { ROOT_START_LENGTH_CM } from './rock';
import {
  LEFT_ALONE_DAYS,
  LEFT_ALONE_SPECIES,
  SCENARIOS,
  SCENARIO_ROCK,
  SCENARIO_RAMIFIED_GIRTH_MM,
  SCENARIO_RAMIFIED_HEIGHT_CM,
  SCENARIO_ROOT_GROWN_CM,
  isScenarioKey,
  type ScenarioKey,
} from './scenarios';
import { SAVE_VERSION, deserializeSave, serializeState } from './save';
import { seasonForDay } from './seasons';
import { START_ROOM } from './state';
import { timeOfDay } from './timeOfDay';
import { branchBearsPad, branchCarriesFoliage, branchOrder } from './tree';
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

  it('ramified-juniper is a mature juniper with twigs down to order 3 and uneven pads', () => {
    const state = SCENARIOS['ramified-juniper'].build();
    const tree = state.trees[0];
    if (tree === undefined) throw new Error('no tree');
    expect(tree.speciesKey).toBe('juniper');
    expect(tree.trunk.heightCm).toBe(SCENARIO_RAMIFIED_HEIGHT_CM);
    expect(tree.trunk.girthMm).toBe(SCENARIO_RAMIFIED_GIRTH_MM);
    const orders = tree.branches.map((b) => branchOrder(tree, b));
    expect(Math.max(...orders)).toBe(3);
    expect(orders.filter((o) => o === 0).length).toBeGreaterThanOrEqual(4);
    const pads = tree.branches.filter((b) => branchBearsPad(tree, b)).map((b) => b.foliage);
    expect(pads.length).toBeGreaterThanOrEqual(6);
    expect(Math.max(...pads) - Math.min(...pads)).toBeGreaterThanOrEqual(0.5);
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
  });

  it('ramified-maple is the ramified start as a maple grown from seed', () => {
    const juniper = SCENARIOS['ramified-juniper'].build().trees[0];
    const state = SCENARIOS['ramified-maple'].build();
    const tree = state.trees[0];
    if (tree === undefined || juniper === undefined) throw new Error('no tree');
    expect(tree.speciesKey).toBe('maple');
    expect(tree.origin).toBe('seed');
    expect(tree.trunk).toEqual(juniper.trunk);
    expect(tree.branches).toEqual(juniper.branches);
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
  });

  it('young-maple is a summer seedling 280 days old and 7 cm tall, with long low branches, all leafy', () => {
    const state = SCENARIOS['young-maple'].build();
    const tree = state.trees[0];
    if (tree === undefined) throw new Error('no tree');
    expect(tree.speciesKey).toBe('maple');
    expect(tree.origin).toBe('seed');
    expect(tree.ageDays).toBe(280);
    expect(tree.trunk.heightCm).toBeCloseTo(7.1);
    expect(seasonForDay(state.day)).toBe('summer');
    expect(tree.branches.every((b) => branchCarriesFoliage(tree, b))).toBe(true);
    expect(tree.branches.some((b) => b.length > tree.trunk.heightCm && b.parentId === -1)).toBe(
      true,
    );
    expect(tree.branches.some((b) => branchBearsPad(tree, b))).toBe(true);
  });

  it('mid-maple is a summer maple about half the ramified maple height', () => {
    const state = SCENARIOS['mid-maple'].build();
    const tree = state.trees[0];
    if (tree === undefined) throw new Error('no tree');
    expect(tree.speciesKey).toBe('maple');
    expect(seasonForDay(state.day)).toBe('summer');
    expect(tree.trunk.heightCm).toBe(SCENARIO_RAMIFIED_HEIGHT_CM / 2);
    expect(tree.branches.filter((b) => branchBearsPad(tree, b)).length).toBeGreaterThanOrEqual(3);
  });

  it('ramified-pine is the ramified start as a pine grown from seed', () => {
    const juniper = SCENARIOS['ramified-juniper'].build().trees[0];
    const tree = SCENARIOS['ramified-pine'].build().trees[0];
    if (tree === undefined || juniper === undefined) throw new Error('no tree');
    expect(tree.speciesKey).toBe('pine');
    expect(tree.origin).toBe('seed');
    expect(tree.trunk).toEqual(juniper.trunk);
    expect(tree.branches).toEqual(juniper.branches);
  });

  it("young-pine and mid-pine are the young and mid maples' shapes as pines", () => {
    for (const [pine, maple] of [
      ['young-pine', 'young-maple'],
      ['mid-pine', 'mid-maple'],
    ] as const) {
      const state = SCENARIOS[pine].build();
      const tree = state.trees[0];
      const other = SCENARIOS[maple].build().trees[0];
      if (tree === undefined || other === undefined) throw new Error('no tree');
      expect(tree.speciesKey).toBe('pine');
      expect(tree.origin).toBe('seed');
      expect(seasonForDay(state.day)).toBe('summer');
      expect(tree.trunk).toEqual(other.trunk);
      expect(tree.branches).toEqual(other.branches);
    }
  });

  it("young-juniper and mid-juniper are the young and mid maples' shapes as junipers", () => {
    for (const [juniper, maple] of [
      ['young-juniper', 'young-maple'],
      ['mid-juniper', 'mid-maple'],
    ] as const) {
      const state = SCENARIOS[juniper].build();
      const tree = state.trees[0];
      const other = SCENARIOS[maple].build().trees[0];
      if (tree === undefined || other === undefined) throw new Error('no tree');
      expect(tree.speciesKey).toBe('juniper');
      expect(tree.origin).toBe('seed');
      expect(seasonForDay(state.day)).toBe('summer');
      expect(tree.ageDays).toBe(other.ageDays);
      expect(tree.trunk).toEqual(other.trunk);
      expect(tree.branches).toEqual(other.branches);
      expect(tree.branches.some((b) => branchBearsPad(tree, b))).toBe(true);
    }
    expect(SCENARIOS['young-juniper'].build().trees[0]?.trunk.heightCm).toBeCloseTo(7.1);
    expect(SCENARIOS['mid-juniper'].build().trees[0]?.trunk.heightCm).toBe(
      SCENARIO_RAMIFIED_HEIGHT_CM / 2,
    );
  });

  it('ramified-maple-winter is the ramified maple on the first day of winter', () => {
    const state = SCENARIOS['ramified-maple-winter'].build();
    expect(seasonForDay(state.day)).toBe('winter');
    expect(seasonForDay(state.day - 1)).toBe('autumn');
    expect(state.trees).toEqual(SCENARIOS['ramified-maple'].build().trees);
  });

  it('garden-dusk is autumn at mid-dusk, past the tutorial, starting in the shed', () => {
    const state = SCENARIOS['garden-dusk'].build();
    expect(seasonForDay(state.day)).toBe('autumn');
    expect(timeOfDay(state.timeOfDayS).phase).toBe('dusk');
    expect(state.timeOfDayS).toBe(645);
    expect(state.room).toBe(START_ROOM);
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
  });

  it('bedroom-night is autumn at night in the bedroom, past the tutorial', () => {
    const state = SCENARIOS['bedroom-night'].build();
    expect(seasonForDay(state.day)).toBe('autumn');
    expect(timeOfDay(state.timeOfDayS).phase).toBe('night');
    expect(state.room).toBe('bedroom');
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
    expect(isScenarioKey('ramified-juniper')).toBe(true);
    expect(isScenarioKey('ramified-maple')).toBe(true);
    expect(isScenarioKey('garden-dusk')).toBe(true);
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

  it.each(
    LEFT_ALONE_SPECIES.flatMap((species) =>
      LEFT_ALONE_DAYS.map((days) => [species, days] as const),
    ),
  )(
    'left-alone-%s-%i is a seed tree of that species and age, in the starter pot',
    (species, days) => {
      const state = SCENARIOS[`left-alone-${species}-${String(days)}` as ScenarioKey].build();
      const tree = state.trees[0];
      expect(state.trees).toHaveLength(1);
      expect(tree?.speciesKey).toBe(species);
      expect(tree?.origin).toBe('seed');
      expect(tree?.ageDays).toBe(days);
      expect(state.day).toBe(days);
      expect(state.pots.some((pot) => pot.id === tree?.potId)).toBe(true);
      expect(state.tutorialStep).toBe(TUTORIAL_DONE);
    },
  );
});
