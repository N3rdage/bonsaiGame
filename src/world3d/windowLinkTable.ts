/**
 * Which windows and glazed doors are linked: a room's window or door paired
 * with the matching one on a neighbour's building face, or with the window in
 * the other side of a wall two rooms share. Data only, so the plan (which opens
 * the face at those openings) and the views (windowLinks.ts) read one table.
 */

import { FACE_WINDOWS } from '../world/frontGardenRoom';
import { KITCHEN_WINDOW_CX, SHED_EAST_WINDOW_CY, SHED_WINDOW_CX } from '../world/gardenRoom';
import type { RoomKey, Wall } from '../world/shedRoom';

/**
 * A room's opening that looks onto `neighbour`: a window (`window.<n>`, its
 * index in `room.windows`) or a glazed door (its prop's key), in the room's
 * `wall`, any of the four.
 */
interface LinkEnds {
  readonly room: RoomKey;
  readonly opening: string;
  readonly wall: Wall;
  readonly neighbour: RoomKey;
}

/**
 * A link onto a building face: the neighbour's face carries the same window,
 * or a door prop, centred on `neighbourCentre` along it: a room x through a
 * north or south wall, a room y through an east or west one.
 */
export interface FaceLink extends LinkEnds {
  readonly neighbourCentre: number;
}

/** A link through a wall two rooms share: the neighbour's own window `neighbourOpening` (`window.<n>`) is in its opposite wall. */
export interface RoomLink extends LinkEnds {
  readonly neighbourOpening: string;
}

export type WindowLink = FaceLink | RoomLink;

/** The linked openings: the lounge's two north windows and the study's window, each with the house face's window behind it in the front garden, the lounge's kitchen window in its south wall, with the kitchen window in the house's back face behind it in the back garden, the shed's south window, with the shed's window in the back garden's face of the shed behind it, the shed's east window, with the window in the shed's east side along the back garden's notch behind it, the shed's north window, with the lounge's window in the other side of their shared wall behind it, and the study's glazed double doors, with the garden's study door in the house's back face behind them. */
export const WINDOW_LINKS: readonly WindowLink[] = [
  ...FACE_WINDOWS.map((w): FaceLink => ({
    room: w.room,
    opening: `window.${String(w.index)}`,
    wall: 'N',
    neighbour: 'frontGarden',
    neighbourCentre: w.cx,
  })),
  {
    room: 'lounge',
    opening: 'window.2',
    wall: 'S',
    neighbour: 'garden',
    neighbourCentre: KITCHEN_WINDOW_CX,
  },
  {
    room: 'shed',
    opening: 'window.1',
    wall: 'S',
    neighbour: 'garden',
    neighbourCentre: SHED_WINDOW_CX,
  },
  {
    room: 'shed',
    opening: 'window.2',
    wall: 'E',
    neighbour: 'garden',
    neighbourCentre: SHED_EAST_WINDOW_CY,
  },
  {
    room: 'shed',
    opening: 'window.0',
    wall: 'N',
    neighbour: 'lounge',
    neighbourOpening: 'window.3',
  },
  { room: 'study', opening: 'door_garden', wall: 'S', neighbour: 'garden', neighbourCentre: 408 },
];

/** The axis a wall runs along: x for a north or south wall, y for an east or west one. */
export const alongOf = (wall: Wall): 'x' | 'y' => (wall === 'N' || wall === 'S' ? 'x' : 'y');

/**
 * The centres of `room`'s face windows and doors that other rooms look
 * through, where its face is open: room x along its north and south faces
 * (`along` 'x'), or room y along its east and west sides ('y').
 */
export function linkedFaceCentres(room: RoomKey, along: 'x' | 'y' = 'x'): number[] {
  return WINDOW_LINKS.flatMap((l) =>
    l.neighbour === room && 'neighbourCentre' in l && alongOf(l.wall) === along
      ? [l.neighbourCentre]
      : [],
  );
}
