/**
 * Seeded starts: prepared game states a PR preview can open with
 * `?scenario=<key>` (src/platform/scenarioParam.ts), so a feature that needs an
 * old tree, a season, an expired cooldown or stock is reachable without set-up
 * taps. Each builder starts from a new game and adjusts it with the sim's own
 * functions; none is a save and none is ever stored.
 */

import { repotCheck } from './growth';
import { markRepotted } from './pots';
import { inventoryAdd } from './inventory';
import { plantOverRock } from './rock';
import { YEAR_LENGTH } from './seasons';
import { createNewGameState } from './state';
import { markDirty } from './tree';
import { TUTORIAL_DONE } from './tutorial';
import type { GameState, Rock } from './types';

export interface Scenario {
  readonly summary: string;
  readonly build: () => GameState;
}

/** The rock of the root-over-rock start: 7 cm tall, 14 cm across, so it fits the 20 cm starter pot. */
export const SCENARIO_ROCK: Rock = { heightCm: 7, widthCm: 14, seed: 11 };
/** The draws of the root-over-rock start's planting: four roots, from a heading of 36 degrees. */
const SCENARIO_ROOT_DRAWS = [0.5, 0.1, 0.3, 0.7, 0.4, 0.8];
/** [lengthCm, exposedCm] of each of its roots: grown down the rock's face, most of it showing. */
export const SCENARIO_ROOT_GROWN_CM: readonly (readonly [number, number])[] = [
  [13, 9],
  [14, 11],
  [12, 8],
  [14, 6],
];
export const SCENARIO_ROOT_GIRTH_MM = 6;

/** A new game whose starter juniper is planted over the scenario rock, its roots grown and partly bare. */
function rootOverRockState(): GameState {
  const state = createNewGameState();
  state.tutorialStep = TUTORIAL_DONE;
  const tree = state.trees[0];
  if (tree === undefined) throw new Error('a new game has no starter tree');
  let draw = 0;
  plantOverRock(
    tree,
    SCENARIO_ROCK,
    () => SCENARIO_ROOT_DRAWS[draw++ % SCENARIO_ROOT_DRAWS.length] ?? 0,
  );
  tree.roots.forEach((root, i) => {
    const [lengthCm, exposedCm] = SCENARIO_ROOT_GROWN_CM[i] ?? [root.lengthCm, 0];
    root.lengthCm = lengthCm;
    root.exposedCm = exposedCm;
    root.girthMm = Math.min(SCENARIO_ROOT_GIRTH_MM, tree.trunk.girthMm);
  });
  markDirty(tree);
  return state;
}

export const SCENARIOS = {
  'root-over-rock': {
    summary: "Granny's juniper planted over a rock, its roots grown down the rock and partly bare.",
    build: rootOverRockState,
  },
  'root-over-rock-repot': {
    summary:
      "Granny's juniper over a rock, its roots partly bare, a year old and ready to repot in spring, with pots.",
    build: () => {
      const state = rootOverRockState();
      state.day = YEAR_LENGTH + 1; // the first day of spring, year 2
      const tree = state.trees[0];
      if (tree === undefined) throw new Error('a new game has no starter tree');
      tree.ageDays = YEAR_LENGTH; // planted a year ago
      markRepotted(state, tree, 1); // far beyond the repot cooldown
      if (repotCheck(tree, state) !== 'ok') throw new Error('the starter tree cannot be repotted');
      inventoryAdd(state.inventory, 'pot', 2);
      return state;
    },
  },
  'juniper-repot-cutting': {
    summary:
      "Granny's juniper a year old and ready to repot, in spring, with cuttings, pots and a rock.",
    build: () => {
      const state = createNewGameState();
      state.day = YEAR_LENGTH + 1; // the first day of spring, year 2
      state.tutorialStep = TUTORIAL_DONE;
      const tree = state.trees[0];
      if (tree === undefined) throw new Error('a new game has no starter tree');
      tree.ageDays = YEAR_LENGTH; // planted a year ago
      markRepotted(state, tree, 1); // far beyond the repot cooldown
      if (repotCheck(tree, state) !== 'ok') throw new Error('the starter tree cannot be repotted');
      inventoryAdd(state.inventory, 'cutting_juniper', 2);
      inventoryAdd(state.inventory, 'pot', 2);
      inventoryAdd(state.inventory, 'rock', 1);
      return state;
    },
  },
} as const satisfies Record<string, Scenario>;

export type ScenarioKey = keyof typeof SCENARIOS;

export function isScenarioKey(value: string | null): value is ScenarioKey {
  return value !== null && Object.hasOwn(SCENARIOS, value);
}
