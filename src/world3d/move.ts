/**
 * Walking in the 3D world, as pure functions: the player's input is read
 * against the camera, so "up" is away from it whatever the heading. Collision
 * stays the 2D plan's rects, which the player's drawn body (`BODY_HALF`) is kept out of; only the
 * vector handed to the 2D player is turned.
 */

import type { MoveInput } from '../world/player';
import { BODY_HALF_WIDTH } from './character';
import { pixels } from './plan';

/**
 * The half-extent, room px, of the box the 3D world's player collides with (`stepPlayer`'s `half`):
 * the drawn body's half-width (`BODY_HALF_WIDTH`, 0.339 m) in px, 10.86. The one place it is
 * converted. Under the 12 px the door landings clear (doors.ts `PLAYER_HALF`).
 */
export const BODY_HALF = pixels(BODY_HALF_WIDTH);

/**
 * The plan-space move (x east, y south) for `input` (x right, y down on the
 * screen) with the camera at heading `alpha` (Babylon's ArcRotateCamera
 * alpha, as in camera.ts). The camera stands at (cos, -sin) of the player in
 * the plan, so away from it is (-cos, sin) and the screen's right is
 * (-sin, -cos). A rotation, so the length, and with it the speed, is
 * unchanged; at the default heading (-90 degrees) it is the identity.
 */
export function cameraRelative(input: MoveInput, alpha: number): MoveInput {
  const sin = Math.sin(alpha);
  const cos = Math.cos(alpha);
  return {
    x: -input.x * sin + input.y * cos,
    y: -input.x * cos - input.y * sin,
  };
}

/** The heading of a step of (`dx`, `dy`) plan metres in radians (0 east, pi/2 south), or `previous` when it is too short to say. */
export function facingOf(dx: number, dy: number, previous: number): number {
  return Math.hypot(dx, dy) < 1e-6 ? previous : Math.atan2(dy, dx);
}
