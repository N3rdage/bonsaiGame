/**
 * Making pots and planting cuttings and seeds, ported from
 * archive/gamemaker/objects/obj_workbench/Create_0.gml (`on_interact`) and
 * archive/gamemaker/objects/obj_ui_plant_cutting/Create_0.gml (`do_plant`).
 */

import { inventoryAdd, inventoryCount, inventoryHas, inventoryRemove } from './inventory';
import { CUTTING_KEYS, SEED_KEYS } from './sourcePlant';
import { getSpecies } from './species';
import {
  MAX_FOREST_TREES,
  addTree,
  addTreeToPot,
  isForestShape,
  placeTreesInPot,
  setPot,
} from './pots';
import { spawnTree } from './tree';
import { TUTORIAL_PLANT, tutorialAdvanceIf } from './tutorial';
import type { BonsaiTree, GameState, PotShape, SpeciesKey } from './types';

/** Where a planted cutting stands: the planting table's room. */
export const PLANTED_LOCATION = 'shed';

/** The workbench: one clay into one pot, and the toast (two spaces, as in the GML). */
export function makePot(state: GameState): string {
  if (!inventoryRemove(state.inventory, 'clay', 1)) return 'Not enough clay to make a pot';
  inventoryAdd(state.inventory, 'pot', 1);
  const pots = String(inventoryCount(state.inventory, 'pot'));
  const clay = String(inventoryCount(state.inventory, 'clay'));
  return `Made a pot  (${pots} pots, ${clay} clay left)`;
}

/**
 * `do_plant`: refuses (undefined, nothing consumed) without the pot kind or
 * the cutting; otherwise uses one pot (fancy when asked), the cutting, and
 * premium soil only when asked and in stock, and adds `New <Display name>`
 * to the shed, advancing the tutorial's Plant step.
 */
export function plantCutting(
  state: GameState,
  speciesKey: SpeciesKey,
  useFancyPot: boolean,
  usePremiumSoil: boolean,
): BonsaiTree | undefined {
  const potKey = useFancyPot ? 'fancy_pot' : 'pot';
  const cuttingKey = CUTTING_KEYS[speciesKey];
  if (!inventoryHas(state.inventory, potKey, 1)) return undefined;
  if (cuttingKey === undefined || !inventoryHas(state.inventory, cuttingKey, 1)) return undefined;
  const useSoil = usePremiumSoil && inventoryHas(state.inventory, 'soil_premium', 1);

  inventoryRemove(state.inventory, potKey, 1);
  inventoryRemove(state.inventory, cuttingKey, 1);
  if (useSoil) inventoryRemove(state.inventory, 'soil_premium', 1);

  const tree = spawnTree(state, speciesKey, 'cutting');
  tree.name = `New ${getSpecies(speciesKey).displayName}`;
  addTree(state, tree, PLANTED_LOCATION);
  setPot(state, tree, { tier: useFancyPot ? 1 : 0, shape: 'round', soil: useSoil ? 1 : 0 });
  tutorialAdvanceIf(state, TUTORIAL_PLANT);
  return tree;
}

/** Each species' seed key, beside the cutting keys in src/sim/sourcePlant.ts where seeds are taken. */
export { SEED_KEYS };

/**
 * `plantCutting` for a seed (the prototype never planted one): refuses
 * (undefined, nothing consumed) without the pot kind or the seed; otherwise
 * uses one pot (fancy when asked), the seed, and premium soil only when asked
 * and in stock, and adds `New <Display name>` to the shed as `createTree`'s
 * seed sprout (2 cm, 1.5 mm girth, no branches), advancing the tutorial's
 * Plant step.
 */
export function plantSeed(
  state: GameState,
  speciesKey: SpeciesKey,
  useFancyPot: boolean,
  usePremiumSoil: boolean,
): BonsaiTree | undefined {
  const potKey = useFancyPot ? 'fancy_pot' : 'pot';
  const seedKey = SEED_KEYS[speciesKey];
  if (!inventoryHas(state.inventory, potKey, 1)) return undefined;
  if (!inventoryHas(state.inventory, seedKey, 1)) return undefined;
  const useSoil = usePremiumSoil && inventoryHas(state.inventory, 'soil_premium', 1);

  inventoryRemove(state.inventory, potKey, 1);
  inventoryRemove(state.inventory, seedKey, 1);
  if (useSoil) inventoryRemove(state.inventory, 'soil_premium', 1);

  const tree = spawnTree(state, speciesKey, 'seed');
  tree.name = `New ${getSpecies(speciesKey).displayName}`;
  addTree(state, tree, PLANTED_LOCATION);
  setPot(state, tree, { tier: useFancyPot ? 1 : 0, shape: 'round', soil: useSoil ? 1 : 0 });
  tutorialAdvanceIf(state, TUTORIAL_PLANT);
  return tree;
}

/** How many seeds a forest is sown with: three, five or the most a pot holds. */
export const FOREST_SEED_COUNTS = [3, 5, MAX_FOREST_TREES] as const;

/**
 * Sows a forest: `count` (one of FOREST_SEED_COUNTS) seeds of one species into
 * one pot of `shape` (a forest shape). Refuses (undefined, nothing consumed)
 * without the pot kind or `count` seeds, or for a count or shape not allowed;
 * otherwise uses one pot (fancy when asked), the seeds, and premium soil only
 * when asked and in stock, and adds `count` seed sprouts to the shed, named
 * `New <Display name> 1` and on, all in the one pot and placed apart
 * (`placeTreesInPot`), advancing the tutorial's Plant step.
 */
export function sowForest(
  state: GameState,
  speciesKey: SpeciesKey,
  count: number,
  shape: PotShape,
  useFancyPot: boolean,
  usePremiumSoil: boolean,
): BonsaiTree[] | undefined {
  const potKey = useFancyPot ? 'fancy_pot' : 'pot';
  const seedKey = SEED_KEYS[speciesKey];
  if (!FOREST_SEED_COUNTS.some((c) => c === count) || !isForestShape(shape)) return undefined;
  if (!inventoryHas(state.inventory, potKey, 1)) return undefined;
  if (!inventoryHas(state.inventory, seedKey, count)) return undefined;
  const useSoil = usePremiumSoil && inventoryHas(state.inventory, 'soil_premium', 1);

  inventoryRemove(state.inventory, potKey, 1);
  inventoryRemove(state.inventory, seedKey, count);
  if (useSoil) inventoryRemove(state.inventory, 'soil_premium', 1);

  const name = getSpecies(speciesKey).displayName;
  const trees = Array.from({ length: count }, (_, i) => {
    const tree = spawnTree(state, speciesKey, 'seed');
    tree.name = `New ${name} ${String(i + 1)}`;
    return tree;
  });
  const [first, ...rest] = trees;
  if (first === undefined) return undefined;
  addTree(state, first, PLANTED_LOCATION);
  for (const tree of rest) addTreeToPot(state, tree, first);
  setPot(state, first, { tier: useFancyPot ? 1 : 0, shape, soil: useSoil ? 1 : 0 });
  placeTreesInPot(state, first);
  tutorialAdvanceIf(state, TUTORIAL_PLANT);
  return trees;
}
