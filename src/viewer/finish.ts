/**
 * The viewer's second choice besides its look: the finish the same tree model
 * is shaded in. Inked is the toon ramp with ink hulls; Real is physically
 * based shading, offered for junipers only. Pure: no three.js import.
 */

import type { SpeciesKey } from '../sim/types';
import type { ViewerMode } from './hotspots';

export type ViewerFinish = 'inked' | 'real';

/** The finishes in the toggle's order, each with its button label. */
export const FINISH_BUTTONS: readonly (readonly [ViewerFinish, string])[] = [
  ['inked', 'Inked'],
  ['real', 'Real'],
];

/** Whether `species` has a Real finish to offer. */
export function offersRealFinish(species: SpeciesKey): boolean {
  return species === 'juniper';
}

/**
 * Whether a pot whose trees are of `species` (the shown tree and its mates)
 * can be drawn Real: the pot's trees are drawn as one mesh, so every one of
 * them must have the finish, and any other species keeps the pot Inked.
 */
export function potOffersReal(species: readonly SpeciesKey[]): boolean {
  return species.length > 0 && species.every(offersRealFinish);
}

/** The finish drawn for a pot of `species` when the setting asks for `setting`: Real only where it is offered. */
export function finishDrawn(setting: ViewerFinish, species: readonly SpeciesKey[]): ViewerFinish {
  return setting === 'real' && potOffersReal(species) ? 'real' : 'inked';
}

/** Whether the finish toggle shows: in view mode, for a pot that can be drawn Real. */
export function offersFinishToggle(mode: ViewerMode, species: readonly SpeciesKey[]): boolean {
  return mode === 'view' && potOffersReal(species);
}

/** A stored value as a finish, or undefined when it is not one. */
export function parseViewerFinish(value: unknown): ViewerFinish | undefined {
  return value === 'inked' || value === 'real' ? value : undefined;
}
