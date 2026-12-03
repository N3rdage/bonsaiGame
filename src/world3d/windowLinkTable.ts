/**
 * Which windows are linked: a room's window paired with the matching window
 * on a neighbour's building face. Data only, so the plan (which opens the face
 * at those windows) and the views (windowLinks.ts) read one table.
 */

import type { RoomKey } from '../world/shedRoom';

/** A room's window (`window`, its index in `room.windows`) that looks onto `neighbour`, whose face carries the same window centred on room x `neighbourCx`. */
export interface WindowLink {
  readonly room: RoomKey;
  readonly window: number;
  readonly neighbour: RoomKey;
  readonly neighbourCx: number;
}

/** The linked windows: the lounge's two windows and the study's window, each with the house face's window behind it in the front garden. */
export const WINDOW_LINKS: readonly WindowLink[] = [
  { room: 'lounge', window: 0, neighbour: 'frontGarden', neighbourCx: 168 },
  { room: 'lounge', window: 1, neighbour: 'frontGarden', neighbourCx: 232 },
  { room: 'study', window: 0, neighbour: 'frontGarden', neighbourCx: 424 },
];

/** The room x of the centres of `room`'s face windows that other rooms look through: its face is open there. */
export function linkedFaceCentres(room: RoomKey): number[] {
  return WINDOW_LINKS.filter((l) => l.neighbour === room).map((l) => l.neighbourCx);
}
