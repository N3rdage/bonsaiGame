/**
 * Seeded starts: prepared game states a PR preview can open with
 * `?scenario=<key>` (src/platform/scenarioParam.ts), so a feature that needs an
 * old tree, a season, an expired cooldown or stock is reachable without set-up
 * taps. Each builder starts from a new game and adjusts it with the sim's own
 * functions; none is a save and none is ever stored.
 */

import { repotCheck, treeDailyTick, waterTree } from './growth';
import { markRepotted } from './pots';
import { inventoryAdd } from './inventory';
import { plantOverRock } from './rock';
import { DAYS_PER_SEASON, YEAR_LENGTH } from './seasons';
import { DAY_PHASE_STARTS } from './timeOfDay';
import { createNewGameState } from './state';
import { addBranch, branchBearsPad, createTree, markDirty, needsWater } from './tree';
import { TUTORIAL_DONE } from './tutorial';
import { getSpecies } from './species';
import type { GameState, Rng, Rock, SpeciesKey } from './types';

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

/** The mature tree of the ramified starts: 4 years old, 30 cm tall, 26 mm through. */
export const SCENARIO_RAMIFIED_AGE_YEARS = 4;
export const SCENARIO_RAMIFIED_HEIGHT_CM = 30;
export const SCENARIO_RAMIFIED_GIRTH_MM = 26;
/** The foliage its pads take in turn: some full, some thin, so the pads are deliberately uneven. */
export const SCENARIO_RAMIFIED_PAD_FOLIAGE: readonly number[] = [
  0.95, 0.3, 0.75, 0.15, 0.6, 0.85, 0.4,
];
/** [yCm, angleDeg, lengthCm] of its trunk branches. */
const RAMIFIED_BRANCHES: readonly (readonly [number, number, number])[] = [
  [11, 20, 14],
  [15, 110, 12],
  [19, 200, 12],
  [23, 290, 10],
  [27, 60, 7],
];
/**
 * [parent, cm along the parent, angleDeg, lengthCm] of the twigs grown from
 * them. The parent counts from the first scenario branch (the starter keeps its
 * own two low branches): the trunk branches first, then these in order, so the
 * twigs run down to order 3.
 */
const RAMIFIED_TWIGS: readonly (readonly [number, number, number, number])[] = [
  [0, 7, 50, 7], // order 1
  [5, 4, 30, 5], // order 2
  [6, 3, 70, 4], // order 3
  [0, 11, 280, 5], // order 1
  [1, 6, 120, 6], // order 1
  [9, 3, 40, 4], // order 2
  [2, 6, 200, 6], // order 1
  [11, 3, 160, 4], // order 2
  [12, 2, 90, 3], // order 3
  [3, 5, 330, 5], // order 1
];

/**
 * A new game whose starter tree, made a `species` grown the way that species
 * can be (a maple from seed), is mature: grown thick, branched out to twigs
 * on twigs, its pads uneven.
 */
function ramifiedState(species: SpeciesKey): GameState {
  const state = createNewGameState();
  state.tutorialStep = TUTORIAL_DONE;
  state.day = SCENARIO_RAMIFIED_AGE_YEARS * YEAR_LENGTH + 1;
  const tree = state.trees[0];
  if (tree === undefined) throw new Error('a new game has no starter tree');
  tree.speciesKey = species;
  if (!getSpecies(species).propagation.includes(tree.origin)) tree.origin = 'seed';
  tree.ageDays = SCENARIO_RAMIFIED_AGE_YEARS * YEAR_LENGTH;
  tree.trunk.heightCm = SCENARIO_RAMIFIED_HEIGHT_CM;
  tree.trunk.girthMm = SCENARIO_RAMIFIED_GIRTH_MM;
  tree.trunk.foliage = 0.6;
  const first = tree.branches.length;
  for (const [y, angle, length] of RAMIFIED_BRANCHES) addBranch(tree, -1, y, angle, length);
  for (const [parent, along, angle, length] of RAMIFIED_TWIGS) {
    addBranch(tree, first + parent, along, angle, length);
  }
  tree.branches
    .filter((b) => branchBearsPad(tree, b))
    .forEach((pad, i) => {
      pad.foliage = SCENARIO_RAMIFIED_PAD_FOLIAGE[i % SCENARIO_RAMIFIED_PAD_FOLIAGE.length] ?? 0.5;
    });
  markDirty(tree);
  return state;
}

/**
 * [ageDays, heightCm, girthMm, branches] of the young and middle-sized maples:
 * a seedling's first summer, and about half the ramified maple's height. A
 * branch is [yCm, angleDeg, lengthCm, parent (-1 for the trunk)]. The young
 * maple's low branches are long, longer than its trunk: fixed data
 * for the viewer, longer than the sim's slowing branches grow on a tree this
 * size (the `left-alone-*` starts show what it grows).
 */
export const SCENARIO_YOUNG_MAPLE = {
  ageDays: 280,
  heightCm: 7.1,
  girthMm: 4,
  branches: [
    [0.8, 200, 9, -1],
    [1.6, 20, 8, -1],
    [2.6, 110, 5, -1],
    [3.6, 290, 4, -1],
    [4.6, 60, 3, -1],
    [1.5, 120, 2, 2],
  ],
} as const;
export const SCENARIO_MID_MAPLE = {
  ageDays: 2 * YEAR_LENGTH,
  heightCm: 15,
  girthMm: 12,
  branches: [
    [5, 20, 8, -1],
    [7, 110, 7, -1],
    [9, 200, 7, -1],
    [11, 290, 6, -1],
    [13, 60, 4, -1],
    [3, 40, 3.5, 0],
    [3, 150, 3, 1],
    [2.5, 220, 3, 2],
  ],
} as const;

/** A new game whose starter tree is a `species` of `shape` in mid-summer, its branches as given. */
function summerState(
  species: SpeciesKey,
  shape: {
    readonly ageDays: number;
    readonly heightCm: number;
    readonly girthMm: number;
    readonly branches: readonly (readonly [number, number, number, number])[];
  },
): GameState {
  const state = createNewGameState();
  state.tutorialStep = TUTORIAL_DONE;
  state.day = Math.floor(shape.ageDays / YEAR_LENGTH) * YEAR_LENGTH + 1.5 * DAYS_PER_SEASON; // mid-summer
  const tree = state.trees[0];
  if (tree === undefined) throw new Error('a new game has no starter tree');
  tree.speciesKey = species;
  tree.origin = 'seed';
  tree.ageDays = shape.ageDays;
  tree.trunk.heightCm = shape.heightCm;
  tree.trunk.girthMm = shape.girthMm;
  tree.trunk.foliage = 0.5;
  tree.branches = [];
  for (const [y, angle, length, parent] of shape.branches)
    addBranch(tree, parent, y, angle, length);
  markDirty(tree);
  return state;
}

/** The days a left-alone start has grown, and the species it grows. */
export const LEFT_ALONE_DAYS = [100, 280, 450] as const;
export const LEFT_ALONE_SPECIES = ['juniper', 'maple', 'pine'] as const;
type LeftAloneKey =
  `left-alone-${(typeof LEFT_ALONE_SPECIES)[number]}-${(typeof LEFT_ALONE_DAYS)[number]}`;

/** A fixed stream (mulberry32) so a left-alone start grows the same tree every time. */
function fixedRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A new game whose starter tree is a bare `species` seed that has grown `days`
 * days untouched: the day advances as the game's own does, a tick a day, and
 * the tree is watered whenever it needs it, never clipped, wired or fed.
 */
function leftAloneState(species: SpeciesKey, days: number): GameState {
  const state = createNewGameState();
  state.tutorialStep = TUTORIAL_DONE;
  const starter = state.trees[0];
  if (starter === undefined) throw new Error('a new game has no starter tree');
  const tree = createTree(species, 'seed', starter.id);
  tree.potId = starter.potId;
  tree.potPosCm = starter.potPosCm;
  state.trees[0] = tree;
  const rng = fixedRng(days);
  for (let d = 0; d < days; d++) {
    state.day++;
    treeDailyTick(tree, state, false, rng);
    if (needsWater(tree)) waterTree(tree, state);
  }
  return state;
}

function leftAloneScenarios(): Record<LeftAloneKey, Scenario> {
  const entries = LEFT_ALONE_SPECIES.flatMap((species) =>
    LEFT_ALONE_DAYS.map((days) => [
      `left-alone-${species}-${String(days)}`,
      {
        summary: `A ${species} grown from seed and left alone for ${String(days)} days, watered but never clipped, to see how far its branches reach.`,
        build: () => leftAloneState(species, days),
      },
    ]),
  );
  return Object.fromEntries(entries) as Record<LeftAloneKey, Scenario>;
}

export const SCENARIOS = {
  ...leftAloneScenarios(),
  'ramified-juniper': {
    summary:
      'A mature juniper with trunk branches, twigs down to order 3 and uneven pad foliage, for comparing the viewer looks.',
    build: () => ramifiedState('juniper'),
  },
  'ramified-maple': {
    summary:
      'The ramified start as a maple grown from seed: the same trunk, branches, twigs and uneven pads, for the viewer finishes.',
    build: () => ramifiedState('maple'),
  },
  'young-maple': {
    summary:
      'A maple grown from seed, 280 days old and 7 cm tall, in summer: a few short branches, its low ones long, for the Real finish leaves on a seedling.',
    build: () => summerState('maple', SCENARIO_YOUNG_MAPLE),
  },
  'mid-maple': {
    summary:
      "A summer maple about half the ramified maple's height, with a few branches and twigs, for the Real finish leaves.",
    build: () => summerState('maple', SCENARIO_MID_MAPLE),
  },
  'ramified-pine': {
    summary:
      'The ramified start as a pine grown from seed: the same trunk, branches, twigs and uneven pads, for the viewer finishes.',
    build: () => ramifiedState('pine'),
  },
  'young-pine': {
    summary:
      "A pine grown from seed, 280 days old and 7 cm tall, in summer, in the young maple's shape, for the Real finish needles on a seedling.",
    build: () => summerState('pine', SCENARIO_YOUNG_MAPLE),
  },
  'mid-pine': {
    summary:
      "A summer pine about half the ramified pine's height, in the mid maple's shape, for the Real finish needles.",
    build: () => summerState('pine', SCENARIO_MID_MAPLE),
  },
  'young-juniper': {
    summary:
      "A juniper grown from seed, 280 days old and 7 cm tall, in summer, in the young maple's shape, for the Real finish foliage on a seedling.",
    build: () => summerState('juniper', SCENARIO_YOUNG_MAPLE),
  },
  'mid-juniper': {
    summary:
      "A summer juniper about half the ramified juniper's height, in the mid maple's shape, for the Real finish foliage.",
    build: () => summerState('juniper', SCENARIO_MID_MAPLE),
  },
  'ramified-maple-winter': {
    summary:
      'The ramified maple on the first day of winter, bare, for the Real finish fine twigs and bark.',
    build: () => {
      const state = ramifiedState('maple');
      state.day += 3 * DAYS_PER_SEASON; // the first day of winter
      return state;
    },
  },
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
  'garden-dusk': {
    summary:
      'A new game in autumn at mid-dusk, for the outdoor light: walk through the shed door to the back garden.',
    build: () => {
      const state = createNewGameState();
      state.tutorialStep = TUTORIAL_DONE;
      state.day = 2 * DAYS_PER_SEASON + 1; // the first day of autumn
      state.timeOfDayS = (DAY_PHASE_STARTS.dusk + DAY_PHASE_STARTS.night) / 2;
      return state;
    },
  },
  'bedroom-night': {
    summary:
      'A new game in autumn at night, waking in the bedroom by its lit floor lamp; the lounge and its lamp are through the hallway.',
    build: () => {
      const state = createNewGameState();
      state.tutorialStep = TUTORIAL_DONE;
      state.day = 2 * DAYS_PER_SEASON + 1; // the first day of autumn
      state.timeOfDayS = DAY_PHASE_STARTS.night + 60;
      state.room = 'bedroom'; // the one room a save resumes in
      return state;
    },
  },
} as const satisfies Record<string, Scenario>;

export type ScenarioKey = keyof typeof SCENARIOS;

export function isScenarioKey(value: string | null): value is ScenarioKey {
  return value !== null && Object.hasOwn(SCENARIOS, value);
}
