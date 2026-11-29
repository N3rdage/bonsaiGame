/**
 * What stops the 3D world's player beyond the room's walls: the props that stand as a model (the
 * shed's workbench and planting table, the front garden's bicycle). In the 2D game they are
 * walk-through, as the prototype's were, since a flat sprite's footprint is only its interact box;
 * in 3D the body would walk into the drawn model, so the model's footprint (`propBox`) is a wall of
 * the room the body collides with.
 */

import type { Room } from '../world/shedRoom';
import { pixels, propBox } from './plan';

const cache = new WeakMap<Room, Room>();

/** `room` with each model prop's footprint added to its walls; the room itself when it has none. */
export function bodyRoom(room: Room): Room {
  const cached = cache.get(room);
  if (cached) return cached;
  const solids = room.props.flatMap((prop) => {
    const box = propBox(prop);
    if (box === undefined) return [];
    const [x, y] = [pixels(box.x0), pixels(box.y0)];
    return [{ x, y, w: pixels(box.x1) - x, h: pixels(box.y1) - y }];
  });
  const result = solids.length === 0 ? room : { ...room, walls: [...room.walls, ...solids] };
  cache.set(room, result);
  return result;
}
