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
import { YEAR_LENGTH } from './seasons';
import { createNewGameState } from './state';
import { TUTORIAL_DONE } from './tutorial';
import type { GameState } from './types';

export interface Scenario {
  readonly summary: string;
  readonly build: () => GameState;
}

export const SCENARIOS = {
  'juniper-repot-cutting': {
    summary: "Granny's juniper a year old and ready to repot, in spring, with cuttings and pots.",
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
      return state;
    },
  },
} as const satisfies Record<string, Scenario>;

export type ScenarioKey = keyof typeof SCENARIOS;

export function isScenarioKey(value: string | null): value is ScenarioKey {
  return value !== null && Object.hasOwn(SCENARIOS, value);
}
