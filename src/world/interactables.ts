/**
 * Which prop or tree the player can use, ported from archive/gamemaker/objects/obj_player_2d
 * (Step_0: `instance_nearest` over obj_interactable, dropped when further than
 * `interact_range`; E calls its `on_interact`). Pure; WorldScene draws the prompt.
 */

import { fromPrototype, type Rect, type Wall } from './shedRoom';

/** obj_player_2d/Create_0.gml line 5: interact_range = 40 prototype px. */
export const INTERACT_RANGE = fromPrototype(40);

/** Anything E can use: a prop, or a tree on the floor. */
export interface Interactable {
  readonly key: string;
  /** The prototype object's `prompt`: what E does here. */
  readonly prompt: string;
  /** The instance origin, logical px. */
  readonly x: number;
  readonly y: number;
  /** Set on a door: it is reached from its centre, by `INTERACT_RANGE` and at most `DOOR_SLACK` more for a body (the 3D world's doorway strip takes it too). */
  readonly wall?: Wall;
  /** Set on a seat: the range is from the nearest point of this footprint (0 inside it), not from the origin. */
  readonly edge?: Rect;
}

/** How far `player` is from `target`: from its origin, or from the nearest point of its `edge`. */
function distanceTo(
  player: { readonly x: number; readonly y: number },
  target: Interactable,
): number {
  const { edge } = target;
  if (edge === undefined) return Math.hypot(target.x - player.x, target.y - player.y);
  const dx = Math.max(edge.x - player.x, 0, player.x - (edge.x + edge.w));
  const dy = Math.max(edge.y - player.y, 0, player.y - (edge.y + edge.h));
  return Math.hypot(dx, dy);
}

/**
 * The most a door's range grows for the 3D body, logical px. The wall stops the body a
 * half-extent short of a door (20 to 21 px from its centre), so with no slack a door is in reach
 * from one spot at most; with this much it is in reach across a span of the wall. It stays under
 * doors.ts `LANDING_MARGIN` (6), so a landing is still out of its door's reach and arriving never
 * prompts to go straight back.
 */
export const DOOR_SLACK = 3;

/**
 * The nearest target in range of the player, or undefined: a target farther than the range is
 * skipped, not the answer. `slack`, the 3D world's body half-extent (move.ts `BODY_HALF`), is added
 * to a prop's range: the range is from the body's edge there, since a wall or a piece of furniture
 * stops its box that far short of where the 2D player's point would stand (the mantel's spot is
 * 22.6 px from the nearest stance). A door's range grows by `slack` up to `DOOR_SLACK`.
 * Distance is the prototype's own measure, `point_distance` between the two
 * instance origins: here the player's position (its feet) to the target's
 * origin (a prop's centre, a floor tree's pot base), or to a seat's `edge`.
 */
export function nearestInteractable<T extends Interactable>(
  player: { readonly x: number; readonly y: number },
  targets: readonly T[],
  slack = 0,
): T | undefined {
  let best: T | undefined;
  let bestDist = Infinity;
  for (const target of targets) {
    const dist = distanceTo(player, target);
    const range =
      INTERACT_RANGE + (target.wall === undefined ? slack : Math.min(slack, DOOR_SLACK));
    if (dist < bestDist && dist <= range) {
      best = target;
      bestDist = dist;
    }
  }
  return best;
}

/** The text shown over the player: the key and the target's prototype `prompt`, e.g. `E: Make Pot`. */
export function promptFor(target: Interactable): string {
  return `E: ${target.prompt}`;
}
