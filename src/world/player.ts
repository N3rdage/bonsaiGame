/**
 * The 2D player: movement, facing and the walk-animation counter, one fixed
 * step at a time. Ported from archive/gamemaker/objects/obj_player_2d
 * (Create_0 for the numbers, Step_0 for the behaviour), in logical px.
 */

import { fromPrototype, hitsWall, type Rect, type Room } from './shedRoom';

export type Facing = 'right' | 'left' | 'down' | 'up';

export interface PlayerState {
  readonly x: number;
  readonly y: number;
  readonly facing: Facing;
  /** Walk cycle position 0..4 (frame = floor), 0 when standing still. */
  readonly walkAnim: number;
}

/** Movement intent, each axis in -1..1 (+x right, +y down). */
export interface MoveInput {
  readonly x: number;
  readonly y: number;
}

/** The prototype's step rate; `stepPlayer` is one of these steps. */
export const STEPS_PER_SECOND = 60;
/** Create_0: move_speed = 2.5 prototype px per step. */
export const MOVE_SPEED = fromPrototype(2.5);
/** Step_0: walk_anim += 0.14 per moving step, wrapping at 4. */
export const WALK_ANIM_STEP = 0.14;
export const WALK_FRAMES = 4;

/**
 * Whether a step from walk cycle position `prev` to `next` lands a foot: the
 * frames are `[contact, step-A, contact, step-B]`, so a footstep sounds when
 * the cycle enters frame 0 or frame 2 (the wrap from 3 to 0 included). Standing
 * still (`next` 0) never sounds, nor does staying within a frame.
 */
export function footstepDue(prev: number, next: number): boolean {
  if (next === 0) return false;
  const from = Math.floor(prev);
  const to = Math.floor(next);
  return from !== to && to % 2 === 0;
}

export function createPlayer(room: Room): PlayerState {
  return { x: room.playerStart.x, y: room.playerStart.y, facing: 'down', walkAnim: 0 };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** How far into `r` the box of half-extent `half` about (`x`, `y`) reaches: under 1 when they overlap, 1 or more when clear: the larger of the two axes' distances from the rect's middle, each in units of the rect's half-size plus `half`. */
function reach(r: Rect, x: number, y: number, half: number): number {
  return Math.max(
    Math.abs(x - (r.x + r.w / 2)) / (r.w / 2 + half),
    Math.abs(y - (r.y + r.h / 2)) / (r.h / 2 + half),
  );
}

/**
 * Whether a step from (`x`, `y`) to (`nx`, `ny`) is refused. A body of `half` 0 is the
 * prototype's point test. Otherwise the box of half-extent `half` about the player may not overlap a
 * wall, except that a player already overlapping one (a switch to the 3D world beside a solid, a
 * stand from a seat) may take any step that does not go deeper into it, so they can walk out.
 */
function blocked(room: Room, nx: number, ny: number, x: number, y: number, half: number): boolean {
  if (half === 0) return hitsWall(room, nx, ny);
  return room.walls.some(
    (r) => reach(r, nx, ny, half) < 1 && reach(r, nx, ny, half) < reach(r, x, y, half),
  );
}

/**
 * One step of Step_0's movement, facing and walk animation. `half` is the body's half-extent in px:
 * 0, the 2D game's, collides the player's single point as the prototype did; the 3D world gives
 * the drawn body's own (world3d/move.ts `BODY_HALF`), so a wall stops it at its edge, not its middle.
 */
export function stepPlayer(
  player: PlayerState,
  input: MoveInput,
  room: Room,
  half = 0,
): PlayerState {
  let ix = input.x;
  let iy = input.y;
  // The prototype normalises every non-zero input; keyboard input always has
  // length 1 or sqrt(2), so normalising only above 1 is the same for keys and
  // lets the touch joystick walk slower than full speed. Nothing is clamped
  // first, so a turned diagonal (the 3D world's) keeps its direction.
  const len = Math.hypot(ix, iy);
  if (len > 1) {
    ix /= len;
    iy /= len;
  }

  let { x, y } = player;
  const nx = x + ix * MOVE_SPEED;
  if (!blocked(room, nx, y, x, y, half)) x = nx;
  const ny = y + iy * MOVE_SPEED;
  if (!blocked(room, x, ny, x, y, half)) y = ny;
  // Step_0's clamp keeps the player in the room "regardless of wall coverage";
  // the room is its wall ring, so nothing puts the player outside the walls.
  const { bounds: b, edgeMargin: m } = room;
  x = clamp(x, b.x + m, b.x + b.w - m);
  y = clamp(y, b.y + m, b.y + b.h - m);

  let { facing } = player;
  if (ix > 0.5) facing = 'right';
  else if (ix < -0.5) facing = 'left';
  else if (iy > 0.5) facing = 'down';
  else if (iy < -0.5) facing = 'up';

  let walkAnim = 0;
  if (ix !== 0 || iy !== 0) {
    walkAnim = player.walkAnim + WALK_ANIM_STEP;
    if (walkAnim >= WALK_FRAMES) walkAnim -= WALK_FRAMES;
  }

  return { x, y, facing, walkAnim };
}
