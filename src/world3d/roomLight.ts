/**
 * The light a room is lit by: its sun's direction and colour, the hemisphere
 * fill, the shadows' darkness and the exposure. The gardens and the
 * greenhouse take theirs from the day clock, the season and the weather: the
 * rigs of `look.ts` (`LIGHT_RIGS`) blend over the day as `outdoorTint.ts`'s
 * keyframes do, so there is no jump at dawn, dusk or where the day wraps, and
 * the sun swings from the east in the morning to the west in the evening.
 * A room under a roof keeps the look's one fixed fill (`lookLight()` and
 * `light.ts`) and is keyed through its windows to the outside and its glazed
 * doors, derived from `Room.windows` and `WINDOW_LINKS` (a window in a wall
 * shared with another room has no sky behind it and does not count): the key leans in from the walls the glass
 * is in, weighted by span, and slants down onto the floor; its strength
 * follows the glazed span and the outdoor sun's colour and power (so the clock,
 * the season and overcast, and a faint cool moon at night). A room with no
 * glass gets the fill alone.
 * The lamps of a room (`LAMPS`, found in its furniture by sheet) are lit at
 * night: they fade in through dusk and out through dawn on one smooth ramp
 * over the phase (`lampStrength`), each a soft point glow without shadows
 * (the look plugin adds them), and the key light's direction turns from the
 * windows' to the brightest lamp's heading from the room's middle, at low power.
 * Pure: no Babylon import.
 */

import type { Season } from '../sim/seasons';
import { DAY_PHASE_STARTS, SECONDS_PER_DAY } from '../sim/timeOfDay';
import { SHEETS } from '../world/assets';
import { ROOMS } from '../world/gardenRoom';
import type { Room, RoomKey, Wall } from '../world/shedRoom';
import { lightDirection, shadowDarkness } from './light';
import { LIGHT_RIGS, LOOK, lookLight, rigLight, type LightRig, type Rgb } from './look';
import { toBabylon, type Vec3 } from './meshes';
import { isOvercast } from './outdoorTint';
import { furnitureBox, metres } from './plan';
import { WINDOW_LINKS } from './windowLinkTable';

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
  /** The lit lamps of the room shown, brightest first, at most `MAX_LAMPS`; none by day, outdoors or in a room without. */
  readonly lamps: readonly LampGlow[];
}

/** A lamp's soft glow: where it shines from in Babylon's frame (metres), its colour with power and strength folded in, and how far it reaches (metres). */
export interface LampGlow {
  readonly position: Vec3;
  readonly colour: Rgb;
  readonly reach: number;
}

/** One kind of lamp: the glow's height above the floor and its reach in metres, its colour and its power. */
export interface LampSpec {
  readonly height: number;
  readonly colour: Rgb;
  readonly power: number;
  readonly reach: number;
}

/** The lamps that light a room, by the furniture sheet that draws them. */
export const LAMPS: ReadonlyMap<string, LampSpec> = new Map([
  [SHEETS.floorLamp.key, { height: 1.35, colour: [1, 0.82, 0.55], power: 0.9, reach: 3.2 }],
  [SHEETS.readingLamp.key, { height: 1.25, colour: [1, 0.86, 0.6], power: 0.75, reach: 2.4 }],
]);

/** The most glows a room shows: the look plugin has a slot for each. */
export const MAX_LAMPS = 2;
/** The share of the brightest lamp's colour the night key light takes, so shadows fall away from it softly. */
export const LAMP_KEY_POWER = 0.3;
/** The share of its darkness the shadows keep under the lamp key. */
export const LAMP_SHADOW_SHARE = 0.6;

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

/** The glazed span, in room px, that lights a room fully: a room with less has its key and shadows scaled down in proportion. */
export const FULL_GLAZED_SPAN = 48;
/** How far the key leans toward the glazed walls: the span-weighted mean of their outward normals (at most 1) times this, against the slant it keeps. */
export const WINDOW_LEAN = 0.8;
/** Quantisation of a direction's components, as steps per unit: about 2 degrees. */
export const DIRECTION_STEPS = 30;

/** The way each wall faces outward in the plan's frame (x east, y south). */
const WALL_OUT: Record<Wall, { x: number; y: number }> = {
  N: { x: 0, y: -1 },
  S: { x: 0, y: 1 },
  E: { x: 1, y: 0 },
  W: { x: -1, y: 0 },
};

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
  return {
    toLight,
    ...lookLight(),
    shadowDarkness: shadowDarkness(),
    exposure: LOOK.exposure,
    lamps: [],
  };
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
    lamps: [],
  };
}

/** A room's glass: its total span in room px, and the span-weighted mean of the outward normals (plan frame) of the walls it is in. */
interface Glazing {
  readonly span: number;
  readonly lean: { readonly x: number; readonly y: number };
}

/** The windows of `room` (`window.<n>`) in a wall it shares with another room, so with no sky behind them: either end of a room-to-room link. */
function innerWindows(room: RoomKey): Set<string> {
  const inner = new Set<string>();
  for (const link of WINDOW_LINKS) {
    if (!('neighbourOpening' in link)) continue;
    if (link.room === room) inner.add(link.opening);
    if (link.neighbour === room) inner.add(link.neighbourOpening);
  }
  return inner;
}

/** The span of each of `room`'s windows to the outside and its glazed doors (`WINDOW_LINKS`), with the wall each is in. */
function panes(room: Room): { wall: Wall; span: number }[] {
  const inner = innerWindows(room.key);
  const windows = room.windows
    .filter((_, index) => !inner.has(`window.${String(index)}`))
    .map((w) => ({ wall: w.wall ?? 'N', span: w.w }));
  const doors = WINDOW_LINKS.filter(
    (l) => l.room === room.key && !l.opening.startsWith('window.'),
  ).flatMap((l) => {
    const prop = room.props.find((p) => p.key === l.opening);
    return prop ? [{ wall: l.wall, span: l.wall === 'N' || l.wall === 'S' ? prop.w : prop.h }] : [];
  });
  return [...windows, ...doors];
}

/** The glazing of `room`, from its windows and glazed doors alone. */
export function glazing(room: Room): Glazing {
  const glass = panes(room);
  const span = glass.reduce((sum, p) => sum + p.span, 0);
  if (span === 0) return { span, lean: { x: 0, y: 0 } };
  const mean = (axis: 'x' | 'y'): number =>
    glass.reduce((sum, p) => sum + WALL_OUT[p.wall][axis] * p.span, 0) / span;
  return { span, lean: { x: mean('x'), y: mean('y') } };
}

/**
 * The light of a room under a roof: the fixed fill and exposure, and a key
 * through its glass. The key keeps the look's slant (its height above the
 * floor, which the shadows need) and leans its heading toward the glazed
 * walls; its colour and power are the outdoor sun's, scaled by the glazed span
 * against `FULL_GLAZED_SPAN`, and the shadows fade out with it.
 */
function windowLight(room: RoomKey, seconds: number, season: Season): RoomLight {
  const fixed = indoorLight();
  const { span, lean } = glazing(ROOMS[room]);
  const share = Math.min(1, span / FULL_GLAZED_SPAN);
  const outdoor = outdoorLight(seconds, season);
  const reach = Math.hypot(fixed.toLight.x, fixed.toLight.z) * WINDOW_LEAN;
  const toward = toBabylon({ x: lean.x * reach, y: lean.y * reach, z: 0 });
  const x = fixed.toLight.x + toward.x;
  const z = fixed.toLight.z + toward.z;
  const length = Math.hypot(x, fixed.toLight.y, z);
  const windowed: RoomLight = {
    ...fixed,
    toLight: { x: x / length, y: fixed.toLight.y / length, z: z / length },
    sun: [outdoor.sun[0] * share, outdoor.sun[1] * share, outdoor.sun[2] * share],
    shadowDarkness: 1 - (1 - outdoor.shadowDarkness) * share,
  };
  return lampLit(windowed, ROOMS[room], lampStrength(seconds));
}

/**
 * How lit the lamps are `seconds` into the day, 0 to 1: 0 by day, a smooth ramp up over dusk (0 at
 * its start, 1 at night's), 1 through the night, and the same ramp down over dawn (1 at its start,
 * 0 at the day's).
 */
export function lampStrength(seconds: number): number {
  const s = ((seconds % SECONDS_PER_DAY) + SECONDS_PER_DAY) % SECONDS_PER_DAY;
  const { dawn, day, dusk, night } = DAY_PHASE_STARTS;
  if (s < day) return 1 - smooth((s - dawn) / (day - dawn));
  if (s < dusk) return 0;
  return smooth(Math.min(1, (s - dusk) / (night - dusk)));
}

/** A lamp standing in a room: its kind and the middle of its footprint in plan metres. */
interface PlacedLamp {
  readonly spec: LampSpec;
  readonly x: number;
  readonly y: number;
}

/** The lamps in `room`'s furniture, brightest first (the furniture's order among equals), at most `MAX_LAMPS`. */
function placedLamps(room: Room): PlacedLamp[] {
  return room.furniture
    .flatMap((f, index) => {
      const spec = LAMPS.get(f.sheet.key);
      if (!spec) return [];
      const { x0, x1, y0, y1 } = furnitureBox(f, index, room.key);
      return [{ spec, x: (x0 + x1) / 2, y: (y0 + y1) / 2 }];
    })
    .sort((a, b) => b.spec.power - a.spec.power)
    .slice(0, MAX_LAMPS);
}

/** The glows of `room`'s lamps at `strength`: where each shines from, in what colour and how far. */
export function roomLamps(room: Room, strength = 1): LampGlow[] {
  return placedLamps(room).map(({ spec, x, y }) => ({
    position: toBabylon({ x, y, z: spec.height }),
    colour: [
      spec.colour[0] * spec.power * strength,
      spec.colour[1] * spec.power * strength,
      spec.colour[2] * spec.power * strength,
    ],
    reach: spec.reach,
  }));
}

/**
 * `light` with `room`'s lamps lit at `strength`. As the strength rises the key light's heading
 * turns from the windows' to the brightest lamp's from the room's middle (at the look's slant, so
 * shadows still land on the floor), its colour to that lamp's at `LAMP_KEY_POWER`, and the shadows
 * soften to `LAMP_SHADOW_SHARE` of their darkness. At night the strength is 1, so the direction is
 * the lamp's and constant: the shadow frustum is fitted once.
 */
function lampLit(light: RoomLight, room: Room, strength: number): RoomLight {
  const lead = placedLamps(room)[0];
  if (!lead || strength === 0) return light;
  const heading = toBabylon({
    x: lead.x - metres(room.width) / 2,
    y: lead.y - metres(room.height) / 2,
    z: 0,
  });
  const run = Math.hypot(light.toLight.x, light.toLight.z);
  const along = Math.hypot(heading.x, heading.z) || 1;
  const x = mix(light.toLight.x, (heading.x / along) * run, strength);
  const z = mix(light.toLight.z, (heading.z / along) * run, strength);
  const length = Math.hypot(x, light.toLight.y, z);
  const keyColour: Rgb = [
    lead.spec.colour[0] * LAMP_KEY_POWER,
    lead.spec.colour[1] * LAMP_KEY_POWER,
    lead.spec.colour[2] * LAMP_KEY_POWER,
  ];
  const softened = 1 - (1 - light.shadowDarkness) * LAMP_SHADOW_SHARE;
  return {
    ...light,
    toLight: { x: x / length, y: light.toLight.y / length, z: z / length },
    sun: mixRgb(light.sun, keyColour, strength),
    shadowDarkness: mix(light.shadowDarkness, softened, strength),
    lamps: roomLamps(room, strength),
  };
}

/** The light in `room` `seconds` into the day in `season`; seconds outside the day wrap into it. */
export function roomLight(room: RoomKey, seconds: number, season: Season): RoomLight {
  return OUTDOOR_ROOMS.includes(room)
    ? outdoorLight(seconds, season)
    : windowLight(room, seconds, season);
}

/** True when two sun directions fall in the same quantised step, so a shadow frustum fitted to one fits the other. */
export function sameDirection(a: Vec3, b: Vec3): boolean {
  const q = (v: number): number => Math.round(v * DIRECTION_STEPS);
  return q(a.x) === q(b.x) && q(a.y) === q(b.y) && q(a.z) === q(b.z);
}

/** A key that changes only when `light` has moved a visible step: the direction to about 2 degrees, the rest to 1/64. */
export function lightKey(light: RoomLight): string {
  const q = (v: number, steps: number): number => Math.round(v * steps);
  const { toLight, sun, sky, ground } = light;
  return [
    ...[toLight.x, toLight.y, toLight.z].map((v) => q(v, DIRECTION_STEPS)),
    ...[...sun, ...sky, ...ground].map((v) => q(v, 64)),
    q(light.shadowDarkness, 64),
    q(light.exposure, 64),
    ...light.lamps.flatMap((lamp) => [
      ...[lamp.position.x, lamp.position.y, lamp.position.z, lamp.reach].map((v) => q(v, 100)),
      ...lamp.colour.map((v) => q(v, 64)),
    ]),
  ].join(':');
}
