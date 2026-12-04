/**
 * What the bedroom's west window shows beyond itself: a flat-coloured stand-in of the side yard,
 * pure data in metres in the bedroom's plan frame (`standIn.ts`'s `StandIn`, with no plants). From
 * the wall's outer face outward: a strip of lawn, a timber fence, the neighbour's hedge, which is
 * taller than the fence, and a tall sky slab. Every slab spans well past the window along y, so the
 * view holds from any camera angle; the renderer draws it only through the window's opening.
 */

import { FENCE_HEIGHT_M, FLOOR_THICKNESS, WALL_HEIGHT, type Opening } from './plan';
import type { StandIn, StandInSlab } from './standIn';
import type { RoomKey } from '../world/shedRoom';

/** The room and plan opening whose view is the side yard: the bedroom's one window, in its west wall. */
export const SIDE_YARD_WINDOW = { room: 'bedroom', opening: 'window.0' } as const;

/** True when `name`, an opening of `room`, looks onto the side yard. */
export function isSideYardWindow(room: RoomKey, name: string): boolean {
  return room === SIDE_YARD_WINDOW.room && name === SIDE_YARD_WINDOW.opening;
}

const LAWN = 0x7aa35a;
const FENCE = 0x8a6a4a;
const HEDGE = 0x2f6b34;
const SKY = 0xbfd8e2;
/** How far the slabs reach either side of the window's centre along y, metres. */
const REACH = 12;
/** The fence stands this far out from the wall's outer face, its thickness, and its height (a low boundary fence, so the view over it reaches the hedge). */
const FENCE_GAP = 1.6;
const FENCE_THICKNESS = 0.08;
const FENCE_HEIGHT = FENCE_HEIGHT_M * 0.8;
/** The hedge begins this far beyond the fence, its depth, and its height, over the fence and the wall's head. */
const HEDGE_GAP = 0.5;
const HEDGE_DEPTH = 1.2;
const HEDGE_HEIGHT = WALL_HEIGHT + 0.4;
/** The sky slab stands this far beyond the hedge, its thickness and its height. */
const SKY_GAP = 6;
const SKY_THICKNESS = 0.1;
const SKY_HEIGHT = 30;
/** How far the lawn's top lies below the room's floor top: the floor box's thickness and a little over. */
const GROUND_DROP = FLOOR_THICKNESS + 0.02;

/** The side yard seen through the west-wall window `opening` of the bedroom's plan. */
export function sideYardStandIn(opening: Opening): StandIn {
  const wall = opening.x0;
  const mid = (opening.y0 + opening.y1) / 2;
  const [y0, y1] = [mid - REACH, mid + REACH];
  const slab = (
    name: string,
    out0: number,
    out1: number,
    z0: number,
    z1: number,
    colour: number,
  ): StandInSlab => ({ name, x0: wall - out1, x1: wall - out0, y0, y1, z0, z1, colour });
  const fence = FENCE_GAP + FENCE_THICKNESS;
  const hedge = fence + HEDGE_GAP;
  const sky = hedge + HEDGE_DEPTH + SKY_GAP;
  return {
    ground: slab(
      'ground',
      0,
      sky + SKY_THICKNESS,
      -GROUND_DROP - FLOOR_THICKNESS,
      -GROUND_DROP,
      LAWN,
    ),
    slabs: [
      slab('fence', FENCE_GAP, fence, 0, FENCE_HEIGHT, FENCE),
      slab('hedge', hedge, hedge + HEDGE_DEPTH, 0, HEDGE_HEIGHT, HEDGE),
    ],
    sky: [slab('sky.W', sky, sky + SKY_THICKNESS, 0, SKY_HEIGHT, SKY)],
    plants: [],
  };
}
