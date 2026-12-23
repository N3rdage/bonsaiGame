/**
 * The light a room is lit by: its sun's direction and colour, the hemisphere
 * fill, the shadows' darkness and the exposure. Indoor rooms keep the look's
 * one fixed light (`lookLight()` and `light.ts`). The gardens and the
 * greenhouse take theirs from the day clock, the season and the weather: the
 * rigs of `look.ts` (`LIGHT_RIGS`) blend over the day as `outdoorTint.ts`'s
 * keyframes do, so there is no jump at dawn, dusk or where the day wraps, and
 * the sun swings from the east in the morning to the west in the evening.
 * Pure: no Babylon import.
 */

import type { Season } from '../sim/seasons';
import { DAY_PHASE_STARTS, SECONDS_PER_DAY } from '../sim/timeOfDay';
import type { RoomKey } from '../world/shedRoom';
import { lightDirection, shadowDarkness } from './light';
import { LIGHT_RIGS, LOOK, lookLight, rigLight, type LightRig, type Rgb } from './look';
import { toBabylon, type Vec3 } from './meshes';
import { isOvercast } from './outdoorTint';

/** The light of a room at one moment. */
export interface RoomLight {
  /** The unit vector toward the sun (or the moon) in Babylon's frame, as the look plugin's `toLight`. */
  readonly toLight: Vec3;
  /** The colours as the shader takes them: 0..1 triples, power folded in. */
  readonly sun: Rgb;
  readonly sky: Rgb;
  readonly ground: Rgb;
  /** Babylon's `ShadowGenerator.darkness`: 0 is black, 1 no shadow. */
  readonly shadowDarkness: number;
  readonly exposure: number;
}

/** The rooms under the open sky: the gardens, and the greenhouse its glass shows them through. */
const OUTDOOR_ROOMS: readonly RoomKey[] = ['garden', 'frontGarden', 'greenhouse'];

/** How far the sun's heading swings about the vertical axis each side of noon's, in degrees. */
export const SUN_SWING_DEG = 60;
/** How much lower the sun stands, in degrees, at the day phase's ends than at noon. */
export const SUN_DIP_DEG = 20;
/** The moon's fixed elevation above the horizon, in degrees, and its heading's turn from noon's sun, in degrees. */
export const MOON_ELEVATION_DEG = 50;
export const MOON_TURN_DEG = 150;

/** What overcast does: the sun's power and the fill's are scaled, and the shadows lose this share of their darkness. */
export const OVERCAST_SUN = 0.55;
export const OVERCAST_FILL = 1.2;
export const OVERCAST_SHADOW_SOFTEN = 0.5;

/** Rigs at seconds into the day, as outdoorTint's keys: night easing into a dawn, day, a dusk and night again. */
const KEYS: readonly (readonly [number, LightRig])[] = [
  [DAY_PHASE_STARTS.dawn, LIGHT_RIGS.night],
  [(DAY_PHASE_STARTS.dawn + DAY_PHASE_STARTS.day) / 2, LIGHT_RIGS.dawn],
  [DAY_PHASE_STARTS.day, LIGHT_RIGS.day],
  [DAY_PHASE_STARTS.dusk, LIGHT_RIGS.day],
  [(DAY_PHASE_STARTS.dusk + DAY_PHASE_STARTS.night) / 2, LIGHT_RIGS.dusk],
  [DAY_PHASE_STARTS.night, LIGHT_RIGS.night],
  [SECONDS_PER_DAY, LIGHT_RIGS.night],
];

const DAY_NOON = (DAY_PHASE_STARTS.day + DAY_PHASE_STARTS.dusk) / 2;
const DAY_HALF = (DAY_PHASE_STARTS.dusk - DAY_PHASE_STARTS.day) / 2;
const RAD = Math.PI / 180;

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Today's light, for a room under a roof. */
function indoorLight(): RoomLight {
  const d = lightDirection();
  const toLight = toBabylon({ x: -d.x, y: -d.y, z: -d.z });
  return { toLight, ...lookLight(), shadowDarkness: shadowDarkness(), exposure: LOOK.exposure };
}

/**
 * The unit vector toward the sun in Babylon's frame `s` seconds into the day:
 * noon's direction at the day phase's middle, its heading turned by up to
 * `SUN_SWING_DEG` (east before noon, west after) and its elevation dipping by
 * up to `SUN_DIP_DEG` towards the phase's ends, eased into the fixed moon's
 * through dusk and night and out of it through dawn.
 */
function sunToLight(s: number): Vec3 {
  const noon = lightDirection();
  const heading = Math.atan2(-noon.y, -noon.x);
  const elevation = Math.asin(-noon.z);
  const u = Math.max(-1, Math.min(1, (s - DAY_NOON) / DAY_HALF));
  const along = (h: number, e: number): Vec3 => ({
    x: Math.cos(e) * Math.cos(h),
    y: Math.cos(e) * Math.sin(h),
    z: Math.sin(e),
  });
  const sun = along(heading - u * SUN_SWING_DEG * RAD, elevation - u * u * SUN_DIP_DEG * RAD);
  const moon = along(heading + MOON_TURN_DEG * RAD, MOON_ELEVATION_DEG * RAD);
  const dark =
    s <= DAY_PHASE_STARTS.day
      ? 1 - smooth(s / DAY_PHASE_STARTS.day)
      : s >= DAY_PHASE_STARTS.dusk
        ? smooth((s - DAY_PHASE_STARTS.dusk) / (SECONDS_PER_DAY - DAY_PHASE_STARTS.dusk))
        : 0;
  const x = mix(sun.x, moon.x, dark);
  const y = mix(sun.y, moon.y, dark);
  const z = mix(sun.z, moon.z, dark);
  const length = Math.hypot(x, y, z);
  return toBabylon({ x: x / length, y: y / length, z: z / length });
}

function outdoorLight(seconds: number, season: Season): RoomLight {
  const s = ((seconds % SECONDS_PER_DAY) + SECONDS_PER_DAY) % SECONDS_PER_DAY;
  let at = 0;
  for (let i = 0; i + 1 < KEYS.length; i++) if (s >= (KEYS[i]?.[0] ?? 0)) at = i;
  const from = KEYS[at];
  const to = KEYS[at + 1];
  if (!from || !to) return indoorLight();
  const t = to[0] === from[0] ? 0 : (s - from[0]) / (to[0] - from[0]);
  const a = rigLight(from[1]);
  const b = rigLight(to[1]);
  const power = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
  let sun = mixRgb(a.sun, b.sun, t);
  let sky = mixRgb(a.sky, b.sky, t);
  let ground = mixRgb(a.ground, b.ground, t);
  let darkness = shadowDarkness();
  if (isOvercast(season)) {
    sun = power(sun, OVERCAST_SUN);
    sky = power(sky, OVERCAST_FILL);
    ground = power(ground, OVERCAST_FILL);
    darkness = 1 - (1 - darkness) * OVERCAST_SHADOW_SOFTEN;
  }
  return {
    toLight: sunToLight(s),
    sun,
    sky,
    ground,
    shadowDarkness: darkness,
    exposure: mix(from[1].exposure, to[1].exposure, t),
  };
}

/** The light in `room` `seconds` into the day in `season`; seconds outside the day wrap into it. */
export function roomLight(room: RoomKey, seconds: number, season: Season): RoomLight {
  return OUTDOOR_ROOMS.includes(room) ? outdoorLight(seconds, season) : indoorLight();
}

/** A key that changes only when `light` has moved a visible step: the direction to about 2 degrees, the rest to 1/64. */
export function lightKey(light: RoomLight): string {
  const q = (v: number, steps: number): number => Math.round(v * steps);
  const { toLight, sun, sky, ground } = light;
  return [
    ...[toLight.x, toLight.y, toLight.z].map((v) => q(v, 30)),
    ...[...sun, ...sky, ...ground].map((v) => q(v, 64)),
    q(light.shadowDarkness, 64),
    q(light.exposure, 64),
  ].join(':');
}
