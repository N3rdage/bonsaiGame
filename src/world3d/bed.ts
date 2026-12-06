/**
 * The body in the bed: where it is drawn while a wake (character.ts `bedBlend`) has it lying on
 * the mattress and standing up from it to the floor beside. Cosmetic, like the seats: the 2D player
 * is at the wake spot throughout and nothing is saved. Pure arithmetic, no Babylon, no Phaser.
 */

import { BED } from '../world/bedroomRoom';
import { PACK_MODELS } from './packModels';
import { metres } from './plan';
import type { BodyPlace } from './seats';

/** The mattress's top over the floor, metres: the bed model's height. */
export const BED_TOP = PACK_MODELS.bed.size.h;
/**
 * Where along the bed the hips lie, from its head on the top wall, as a share of its length:
 * high enough that the head rests on the pillows and the feet end well short of the foot.
 */
export const HIPS_ALONG = 0.4;
/** The way the sleeper faces lying down, a plan heading (0 east, pi/2 south): feet to the south, head to the pillow on the north wall. */
export const LIE_HEADING = Math.PI / 2;
/**
 * Where the lying body's hips are drawn along its heading from the body's origin, model units;
 * negative is behind the origin, toward the pillow. Fitted on the drawn wake (head on the pillow,
 * feet short of the foot of the bed), not read from the clip: `Lie_Idle` keys `hips` at z +0.119
 * and turns it to lie with the head toward -z, yet the drawn hips sit about two model units
 * behind that.
 */
export const LIE_HIPS_FORWARD = -1.85;

/** `to` seen from `from` as the shorter turn, radians. */
function turn(from: number, to: number): number {
  return ((((to - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
}

/**
 * The body `blend` (0 on the floor, 1 lying in the bed) of the way from where the player
 * stands, facing `standing.heading`, to the bed: its feet slide so the hips lie on the
 * mattress's centre line, lift to the mattress's top, and turn to lie along the bed. `scale` is
 * the metres a model unit is drawn as.
 */
export function bedPlace(
  standing: { readonly x: number; readonly y: number; readonly heading: number },
  blend: number,
  scale: number,
): BodyPlace {
  const forward = LIE_HIPS_FORWARD * scale;
  const lieX = metres(BED.x + BED.w / 2) - Math.cos(LIE_HEADING) * forward;
  const lieY = metres(BED.y + BED.h * HIPS_ALONG) - Math.sin(LIE_HEADING) * forward;
  return {
    x: standing.x + (lieX - standing.x) * blend,
    y: standing.y + (lieY - standing.y) * blend,
    z: BED_TOP * blend,
    heading: standing.heading + turn(standing.heading, LIE_HEADING) * blend,
  };
}
