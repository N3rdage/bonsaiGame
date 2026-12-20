/**
 * The rock lying in the back garden: taking it puts one rock, for root over
 * rock (rock.ts), into the inventory. It is found once a game
 * (`GameState.gardenRockFound`), and once found it is gone from the garden.
 */

import { inventoryAdd } from './inventory';
import type { GameState } from './types';

/** The toast when the garden's rock is taken. */
export const GARDEN_ROCK_FOUND_MESSAGE = 'Found a rock';
/** The toast when it was already taken. */
export const GARDEN_ROCK_GONE_MESSAGE = 'The rock is gone';

/**
 * Take the garden's rock: the first time in a game it adds one `rock` to the
 * inventory and sets `gardenRockFound`; after that it changes nothing.
 * Returns the toast to show.
 */
export function takeGardenRock(state: GameState): string {
  if (state.gardenRockFound) return GARDEN_ROCK_GONE_MESSAGE;
  inventoryAdd(state.inventory, 'rock');
  state.gardenRockFound = true;
  return GARDEN_ROCK_FOUND_MESSAGE;
}
