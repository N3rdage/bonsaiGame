/**
 * What stops the 3D world's player beyond the room's walls: the props that stand as a model (the
 * shed's workbench and planting table, the front garden's bicycle). In the 2D game they are
 * walk-through, as the prototype's were, since a flat sprite's footprint is only its interact box;
 * in 3D the body would walk into the drawn model, so the model's footprint (`propBox`) is a wall of
 * the room the body collides with, and the prop is reached from that footprint (`bodyTargets`).
 */

import type { Interactable } from '../world/interactables';
import type { Prop, Rect, Room } from '../world/shedRoom';
import { pixels, propBox } from './plan';

const cache = new WeakMap<Room, Room>();

/** The room px footprint of a prop that stands as a model, or undefined for any other prop. */
function solidRect(prop: Prop): Rect | undefined {
  const box = propBox(prop);
  if (box === undefined) return undefined;
  const [x, y] = [pixels(box.x0), pixels(box.y0)];
  return { x, y, w: pixels(box.x1) - x, h: pixels(box.y1) - y };
}

/** `room` with each model prop's footprint added to its walls; the room itself when it has none. */
export function bodyRoom(room: Room): Room {
  const cached = cache.get(room);
  if (cached) return cached;
  const solids = room.props.map(solidRect).filter((rect) => rect !== undefined);
  const result = solids.length === 0 ? room : { ...room, walls: [...room.walls, ...solids] };
  cache.set(room, result);
  return result;
}

/**
 * `targets` as the 3D body reaches them: a model prop gets its footprint as its `edge`, so its
 * range is from the nearest point of the footprint, as a seat's is. The footprint stops the body
 * short of the prop's middle from every side, and a long, thin one (the bicycle, 38 by 6 px) stops
 * it at an end further than a range from the middle could allow. Every other target is unchanged.
 */
export function bodyTargets<T extends Interactable>(room: Room, targets: readonly T[]): T[] {
  const solids = new Map(
    room.props.flatMap((prop) => {
      const rect = solidRect(prop);
      return rect === undefined ? [] : [[prop.key, rect] as const];
    }),
  );
  return targets.map((target) => {
    const edge = solids.get(target.key);
    return edge === undefined ? target : { ...target, edge };
  });
}
