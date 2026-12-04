/**
 * Which windows and glazed doors are linked: a room's window or door paired
 * with the matching one on a neighbour's building face. Data only, so the plan
 * (which opens the face at those openings) and the views (windowLinks.ts) read
 * one table.
 */

import type { RoomKey } from '../world/shedRoom';

/**
 * A room's opening that looks onto `neighbour`: a window (`window.<n>`, its
 * index in `room.windows`) or a glazed door (its prop's key), in the room's
 * `wall`, north or south. The neighbour's face carries the same window, or a
 * door prop, centred on room x `neighbourCx`.
 */
export interface WindowLink {
  readonly room: RoomKey;
  readonly opening: string;
  readonly wall: 'N' | 'S';
  readonly neighbour: RoomKey;
  readonly neighbourCx: number;
}

/** The linked openings: the lounge's two windows and the study's window, each with the house face's window behind it in the front garden, and the study's glazed double doors, with the garden's study door in the house's back face behind them. */
export const WINDOW_LINKS: readonly WindowLink[] = [
  { room: 'lounge', opening: 'window.0', wall: 'N', neighbour: 'frontGarden', neighbourCx: 168 },
  { room: 'lounge', opening: 'window.1', wall: 'N', neighbour: 'frontGarden', neighbourCx: 232 },
  { room: 'study', opening: 'window.0', wall: 'N', neighbour: 'frontGarden', neighbourCx: 424 },
  { room: 'study', opening: 'door_garden', wall: 'S', neighbour: 'garden', neighbourCx: 408 },
];

/** The room x of the centres of `room`'s face windows and doors that other rooms look through: its face is open there. */
export function linkedFaceCentres(room: RoomKey): number[] {
  return WINDOW_LINKS.filter((l) => l.neighbour === room).map((l) => l.neighbourCx);
}
