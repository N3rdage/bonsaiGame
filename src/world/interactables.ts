/**
 * Which prop or tree the player can use, ported from archive/gamemaker/objects/obj_player_2d
 * (Step_0: `instance_nearest` over obj_interactable, dropped when further than
 * `interact_range`; E calls its `on_interact`). Pure; WorldScene draws the prompt.
 */

import { fromPrototype, type Wall } from './shedRoom';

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
  /** Set on a door: it is reached by `INTERACT_RANGE` from its centre, whatever the body (the 3D world's doorway strip takes it). */
  readonly wall?: Wall;
}

/**
 * The nearest target in its own range of the player, or undefined: a target farther than its range is skipped, not the answer. `slack`, the 3D world's body
 * half-extent (move.ts `BODY_HALF`), is added to every target's range but a door's: the range is
 * from the body's edge there, since a wall or a piece of furniture stops its box that far short of
 * where the 2D player's point would stand (the mantel's spot is 22.6 px from the nearest stance).
 * Distance is the prototype's own measure, `point_distance` between the two
 * instance origins: here the player's position (its feet) to the target's
 * origin (a prop's centre, a floor tree's pot base).
 */
export function nearestInteractable<T extends Interactable>(
  player: { readonly x: number; readonly y: number },
  targets: readonly T[],
  slack = 0,
): T | undefined {
  let best: T | undefined;
  let bestDist = Infinity;
  for (const target of targets) {
    const dist = Math.hypot(target.x - player.x, target.y - player.y);
    const range = INTERACT_RANGE + (target.wall === undefined ? slack : 0);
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
