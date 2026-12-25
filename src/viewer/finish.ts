/**
 * The viewer's second choice besides its look: the finish the same tree model
 * is shaded in. Inked is the toon ramp with ink hulls; Real is physically
 * based shading, offered for junipers, maples and pines. Pure: no three.js import.
 */

import type { ViewerFinish } from '../platform/settings';
import type { SpeciesKey } from '../sim/types';
import type { ViewerMode } from './hotspots';

/** The finishes in the toggle's order, each with its button label. */
export const FINISH_BUTTONS: readonly (readonly [ViewerFinish, string])[] = [
  ['inked', 'Inked'],
  ['real', 'Real'],
];

/** The species the Real finish is drawn for. */
const REAL_FINISH_SPECIES: readonly SpeciesKey[] = ['juniper', 'maple', 'pine'];

/** Whether `species` has a Real finish to offer. */
export function offersRealFinish(species: SpeciesKey): boolean {
  return REAL_FINISH_SPECIES.includes(species);
}

/**
 * Whether a pot whose trees are of `species` (the shown tree and its mates)
 * can be drawn Real: the pot's trees are drawn as one mesh in one species'
 * textures, so they must all be one species, and one that has the finish; a
 * mixed pot keeps Inked.
 */
export function potOffersReal(species: readonly SpeciesKey[]): boolean {
  const [first] = species;
  return first !== undefined && offersRealFinish(first) && species.every((s) => s === first);
}

/** The finish drawn for a pot of `species` when the setting asks for `setting`: Real only where it is offered. */
export function finishDrawn(setting: ViewerFinish, species: readonly SpeciesKey[]): ViewerFinish {
  return setting === 'real' && potOffersReal(species) ? 'real' : 'inked';
}

/** Whether the finish toggle shows: in view mode, for a pot that can be drawn Real. */
export function offersFinishToggle(mode: ViewerMode, species: readonly SpeciesKey[]): boolean {
  return mode === 'view' && potOffersReal(species);
}
