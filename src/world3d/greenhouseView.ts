/**
 * The inside of the back garden's greenhouse, seen through its glass. The
 * greenhouse room is built in its own frame; the garden draws that set moved
 * so its bounds, glass band included, lie on the footprint of the garden's
 * greenhouse (the two doors then meet, both being centred on the south face),
 * and clipped to the box the glass encloses, so the floor, the dressing, what
 * stands on it and the trees show; the renderer leaves out the room's own glass
 * walls, the garden's glass being the one drawn. Pure; the renderer places and
 * clips the set.
 */

import { GREENHOUSE_BOUNDS } from '../world/greenhouseRoom';
import { toBabylon } from './meshes';
import { metres, type RoomPlan3d } from './plan';
import type { ClipPlane } from './windowLinks';

/** How far the floor is lifted above the garden's ground, metres, so the two never share a depth. */
export const FLOOR_LIFT = 0.01;

/** The box the inside is clipped to, metres in the plan's frame. */
export interface InsideBox {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly z0: number;
  readonly z1: number;
}

/** Where the greenhouse room stands in the garden and what it is clipped to. */
export interface GreenhouseInside {
  /** Added to the greenhouse room's plan points, metres. */
  readonly offset: { readonly x: number; readonly y: number; readonly z: number };
  readonly box: InsideBox;
  /** Keep only what lies inside `box`, but for the ground below it: its four sides and its top. */
  readonly planes: readonly ClipPlane[];
}

/**
 * The greenhouse's inside from the garden's `plan`: the room's bounds on the
 * footprint of the garden's greenhouse body, the box up to its roof's ridge;
 * undefined for a plan with no greenhouse.
 */
export function greenhouseInside(plan: RoomPlan3d): GreenhouseInside | undefined {
  const body = plan.furniture.find((b) => b.name.endsWith('spr_greenhouse_roof'));
  const roof = plan.roofs.find((r) => r.name.endsWith('spr_greenhouse_roof'));
  if (!body || !roof) return undefined;
  const offset = {
    x: body.x0 - metres(GREENHOUSE_BOUNDS.x),
    y: body.y0 - metres(GREENHOUSE_BOUNDS.y),
    z: FLOOR_LIFT,
  };
  const box = { x0: body.x0, x1: body.x1, y0: body.y0, y1: body.y1, z0: FLOOR_LIFT, z1: roof.high };
  // Babylon's frame turns the plan's y about: the box's north edge is its greatest z.
  const lo = toBabylon({ x: box.x0, y: box.y1, z: box.z0 });
  const hi = toBabylon({ x: box.x1, y: box.y0, z: box.z1 });
  const planes: ClipPlane[] = [
    [-1, 0, 0, lo.x],
    [1, 0, 0, -hi.x],
    [0, 0, -1, lo.z],
    [0, 0, 1, -hi.z],
    [0, 1, 0, -hi.y],
  ];
  return { offset, box, planes };
}
