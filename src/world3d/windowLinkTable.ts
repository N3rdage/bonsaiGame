/**
 * Which windows and glazed doors are linked: a room's window or door paired
 * with the matching one on a neighbour's building face, or with the window in
 * the other side of a wall two rooms share. Data only, so the plan (which opens
 * the face at those openings) and the views (windowLinks.ts) read one table.
 */

import { FACE_WINDOWS } from '../world/frontGardenRoom';
import { KITCHEN_WINDOW_CX, SHED_WINDOW_CX } from '../world/gardenRoom';
import type { RoomKey } from '../world/shedRoom';

/**
 * A room's opening that looks onto `neighbour`: a window (`window.<n>`, its
 * index in `room.windows`) or a glazed door (its prop's key), in the room's
 * `wall`, north or south.
 */
interface LinkEnds {
  readonly room: RoomKey;
  readonly opening: string;
  readonly wall: 'N' | 'S';
  readonly neighbour: RoomKey;
}

/** A link onto a building face: the neighbour's face carries the same window, or a door prop, centred on room x `neighbourCx`. */
export interface FaceLink extends LinkEnds {
  readonly neighbourCx: number;
}

/** A link through a wall two rooms share: the neighbour's own window `neighbourOpening` (`window.<n>`) is in its opposite wall. */
export interface RoomLink extends LinkEnds {
  readonly neighbourOpening: string;
}

export type WindowLink = FaceLink | RoomLink;

/** The linked openings: the lounge's two north windows and the study's window, each with the house face's window behind it in the front garden, the lounge's kitchen window in its south wall, with the kitchen window in the house's back face behind it in the back garden, the shed's south window, with the shed's window in the back garden's face of the shed behind it, the shed's north window, with the lounge's window in the other side of their shared wall behind it, and the study's glazed double doors, with the garden's study door in the house's back face behind them. */
export const WINDOW_LINKS: readonly WindowLink[] = [
  ...FACE_WINDOWS.map((w): FaceLink => ({
    room: w.room,
    opening: `window.${String(w.index)}`,
    wall: 'N',
    neighbour: 'frontGarden',
    neighbourCx: w.cx,
  })),
  {
    room: 'lounge',
    opening: 'window.2',
    wall: 'S',
    neighbour: 'garden',
    neighbourCx: KITCHEN_WINDOW_CX,
  },
  {
    room: 'shed',
    opening: 'window.1',
    wall: 'S',
    neighbour: 'garden',
    neighbourCx: SHED_WINDOW_CX,
  },
  {
    room: 'shed',
    opening: 'window.0',
    wall: 'N',
    neighbour: 'lounge',
    neighbourOpening: 'window.3',
  },
  { room: 'study', opening: 'door_garden', wall: 'S', neighbour: 'garden', neighbourCx: 408 },
];

/** The room x of the centres of `room`'s face windows and doors that other rooms look through: its face is open there. */
export function linkedFaceCentres(room: RoomKey): number[] {
  return WINDOW_LINKS.flatMap((l) =>
    l.neighbour === room && 'neighbourCx' in l ? [l.neighbourCx] : [],
  );
}
