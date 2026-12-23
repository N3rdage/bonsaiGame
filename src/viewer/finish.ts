/**
 * The viewer's second choice besides its look: the finish the same tree model
 * is shaded in. Inked is the toon ramp with ink hulls; Real is physically
 * based shading, offered for junipers only. Pure: no three.js import.
 */

import type { SpeciesKey } from '../sim/types';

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

/** The finish drawn for a tree of `species` when the setting asks for `setting`: Real only where it is offered. */
export function finishDrawn(setting: ViewerFinish, species: SpeciesKey): ViewerFinish {
  return setting === 'real' && offersRealFinish(species) ? 'real' : 'inked';
}

/** Whether the finish toggle shows: in view mode, for a tree with a Real finish. */
export function offersFinishToggle(mode: string, species: SpeciesKey): boolean {
  return mode === 'view' && offersRealFinish(species);
}

/** A stored value as a finish, or undefined when it is not one. */
export function parseViewerFinish(value: unknown): ViewerFinish | undefined {
  return value === 'inked' || value === 'real' ? value : undefined;
}
