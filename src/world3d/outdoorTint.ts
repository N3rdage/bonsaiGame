/**
 * The light outdoors, as the stand-in views seen through glass (standIn.ts, sideYard.ts) show it:
 * the sky's colour and a light level that scales the ground and the pieces standing on it. Pure
 * and continuous: it follows the day clock (`SECONDS_PER_DAY`, the phases' starts in
 * `DAY_PHASE_STARTS`) by blending between keyframes, so there is no jump at dawn or dusk, and the
 * season's weather (winter's snow is overcast: a greyer sky and a lower light).
 */

import type { Season } from '../sim/seasons';
import { DAY_PHASE_STARTS, SECONDS_PER_DAY } from '../sim/timeOfDay';
import { weatherProfile } from '../world/weather';

/** The sky's colour, 0xRRGGBB, and the light level, 1 at a clear noon. */
export interface OutdoorTint {
  readonly sky: number;
  readonly light: number;
}

const NIGHT: OutdoorTint = { sky: 0x1f2c52, light: 0.35 };
const DAWN: OutdoorTint = { sky: 0xf0cfb4, light: 0.75 };
const DAY: OutdoorTint = { sky: 0xbfd8e2, light: 1 };
const DUSK: OutdoorTint = { sky: 0xe8a07c, light: 0.7 };

/** Keyframes over the day, in seconds: night easing into a warm dawn, day, a warm dusk and night again, so the day's start and end meet. */
const KEYS: readonly (readonly [number, OutdoorTint])[] = [
  [DAY_PHASE_STARTS.dawn, NIGHT],
  [(DAY_PHASE_STARTS.dawn + DAY_PHASE_STARTS.day) / 2, DAWN],
  [DAY_PHASE_STARTS.day, DAY],
  [DAY_PHASE_STARTS.dusk, DAY],
  [(DAY_PHASE_STARTS.dusk + DAY_PHASE_STARTS.night) / 2, DUSK],
  [DAY_PHASE_STARTS.night, NIGHT],
  [SECONDS_PER_DAY, NIGHT],
];

/** How far snow pulls the sky to a flat grey, and the factor it takes off the light. */
const OVERCAST_GREY = 0.6;
const OVERCAST_LIGHT = 0.8;

const channels = (hex: number): [number, number, number] => [
  (hex >> 16) & 0xff,
  (hex >> 8) & 0xff,
  hex & 0xff,
];

const mixHex = (a: number, b: number, t: number): number => {
  const [ar, ag, ab] = channels(a);
  const [br, bg, bb] = channels(b);
  const at = (x: number, y: number): number => Math.round(x + (y - x) * t);
  return (at(ar, br) << 16) | (at(ag, bg) << 8) | at(ab, bb);
};

/** True when the season's outdoor weather is snow, which the game's overcast stands for. */
export function isOvercast(season: Season): boolean {
  return weatherProfile(season, false).kind === 'snow';
}

/** The outdoor tint `seconds` into the day in `season`; seconds outside the day wrap into it. */
export function outdoorTint(seconds: number, season: Season): OutdoorTint {
  const s = ((seconds % SECONDS_PER_DAY) + SECONDS_PER_DAY) % SECONDS_PER_DAY;
  let at = 0;
  for (let i = 0; i + 1 < KEYS.length; i++) if (s >= (KEYS[i]?.[0] ?? 0)) at = i;
  const from = KEYS[at];
  const to = KEYS[at + 1];
  if (!from || !to) return DAY;
  const t = to[0] === from[0] ? 0 : (s - from[0]) / (to[0] - from[0]);
  const sky = mixHex(from[1].sky, to[1].sky, t);
  const light = from[1].light + (to[1].light - from[1].light) * t;
  if (!isOvercast(season)) return { sky, light };
  const [r, g, b] = channels(sky);
  const grey = Math.round(r * 0.3 + g * 0.59 + b * 0.11);
  return {
    sky: mixHex(sky, (grey << 16) | (grey << 8) | grey, OVERCAST_GREY),
    light: light * OVERCAST_LIGHT,
  };
}
