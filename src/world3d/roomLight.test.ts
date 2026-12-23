import { describe, expect, it } from 'vitest';
import { SEASONS, type Season } from '../sim/seasons';
import { DAY_PHASE_STARTS, SECONDS_PER_DAY } from '../sim/timeOfDay';
import { ROOMS } from '../world/gardenRoom';
import type { RoomKey } from '../world/shedRoom';
import { lightDirectionBabylon, shadowDarkness } from './light';
import { LOOK, lookLight } from './look';
import {
  OVERCAST_FILL,
  OVERCAST_SUN,
  SUN_DIP_DEG,
  DIRECTION_STEPS,
  FULL_GLAZED_SPAN,
  WINDOW_LEAN,
  LAMP_KEY_POWER,
  MAX_LAMPS,
  glazing,
  lampStrength,
  lightKey,
  roomLamps,
  roomLight,
  sameDirection,
  type RoomLight,
} from './roomLight';

const INDOOR: RoomKey[] = ['shed', 'lounge', 'hallway', 'study', 'bedroom'];
const OUTDOOR: RoomKey[] = ['garden', 'frontGarden', 'greenhouse'];
const NOON = (DAY_PHASE_STARTS.day + DAY_PHASE_STARTS.dusk) / 2;
const DUSK = (DAY_PHASE_STARTS.dusk + DAY_PHASE_STARTS.night) / 2;
const NIGHT = DAY_PHASE_STARTS.night;
const TIMES = [0, 30, 60, 200, NOON, 599, 645, 700, 850];

/** How far a room with a window can move from today's look at a clear noon, in `distance`. */
const NOON_REACH = 0.3;

/** Each indoor room's key at any time: the direction toward it (Babylon's frame) and its share of the outdoor sun. */
const KEYS = [
  { room: 'shed', toLight: { x: -0.19518, y: 0.9759, z: 0.09759 }, share: 1 },
  { room: 'lounge', toLight: { x: -0.34455, y: 0.86137, z: 0.37326 }, share: 1 },
  { room: 'hallway', toLight: { x: -0.35777, y: 0.89443, z: 0.26833 }, share: 0 },
  { room: 'study', toLight: { x: -0.36388, y: 0.90969, z: 0.20013 }, share: 1 },
  { room: 'bedroom', toLight: { x: -0.60823, y: 0.76029, z: 0.22809 }, share: 2 / 3 },
] as const;

const brightness = (c: readonly [number, number, number]): number => c[0] + c[1] + c[2];

function expectLight(a: RoomLight, b: RoomLight): void {
  expect(a.toLight.x).toBeCloseTo(b.toLight.x, 10);
  expect(a.toLight.y).toBeCloseTo(b.toLight.y, 10);
  expect(a.toLight.z).toBeCloseTo(b.toLight.z, 10);
  expect(a.sun).toEqual(b.sun);
  expect(a.sky).toEqual(b.sky);
  expect(a.ground).toEqual(b.ground);
  expect(a.shadowDarkness).toBe(b.shadowDarkness);
  expect(a.exposure).toBe(b.exposure);
}

function today(): RoomLight {
  const d = lightDirectionBabylon();
  return {
    toLight: { x: -d.x, y: -d.y, z: -d.z },
    ...lookLight(),
    shadowDarkness: shadowDarkness(),
    exposure: LOOK.exposure,
    lamps: [],
  };
}

function distance(a: RoomLight, b: RoomLight): number {
  return Math.max(
    Math.abs(a.toLight.x - b.toLight.x),
    Math.abs(a.toLight.y - b.toLight.y),
    Math.abs(a.toLight.z - b.toLight.z),
    ...a.sun.map((v, i) => Math.abs(v - (b.sun[i] ?? 0))),
    ...a.sky.map((v, i) => Math.abs(v - (b.sky[i] ?? 0))),
    Math.abs(a.exposure - b.exposure),
    Math.abs(a.shadowDarkness - b.shadowDarkness),
  );
}

describe('roomLight', () => {
  it.each(INDOOR)('%s keeps today fill and exposure at every time and season', (room) => {
    for (const season of SEASONS) {
      for (const s of TIMES) {
        const light = roomLight(room, s, season);
        expect(light.sky).toEqual(today().sky);
        expect(light.ground).toEqual(today().ground);
        expect(light.exposure).toBe(LOOK.exposure);
      }
    }
  });

  it.each(INDOOR)('%s is lit from above, so shadows land on the floor', (room) => {
    for (const season of SEASONS) {
      for (const s of TIMES) {
        const { toLight } = roomLight(room, s, season);
        expect(toLight.y).toBeGreaterThan(0.5);
        expect(Math.hypot(toLight.x, toLight.y, toLight.z)).toBeCloseTo(1, 10);
      }
    }
  });

  it.each(INDOOR.filter((r) => r !== 'hallway'))(
    '%s at a clear noon stays close to today',
    (room) => {
      expect(distance(roomLight(room, NOON, 'summer'), today())).toBeLessThan(NOON_REACH);
    },
  );

  it('pins the window light constants', () => {
    expect(FULL_GLAZED_SPAN).toBe(48);
    expect(WINDOW_LEAN).toBe(0.8);
    expect(DIRECTION_STEPS).toBe(30);
  });

  it.each(KEYS)('$room window key by day and at the start of dusk', ({ room, toLight, share }) => {
    for (const s of [DAY_PHASE_STARTS.day, NOON, DAY_PHASE_STARTS.dusk]) {
      const sun = roomLight('garden', s, 'summer').sun;
      const light = roomLight(room, s, 'summer');
      expect(light.toLight.x).toBeCloseTo(toLight.x, 4);
      expect(light.toLight.y).toBeCloseTo(toLight.y, 4);
      expect(light.toLight.z).toBeCloseTo(toLight.z, 4);
      light.sun.forEach((v, i) => {
        expect(v).toBeCloseTo((sun[i] ?? 0) * share, 10);
      });
    }
  });

  it('gives the hallway, which has no glass, the fill alone', () => {
    expect(glazing(ROOMS.hallway).span).toBe(0);
    for (const s of TIMES) {
      const light = roomLight('hallway', s, 'summer');
      expect(light.sun).toEqual([0, 0, 0]);
      expect(light.shadowDarkness).toBe(1);
    }
  });

  it('measures each room glass from its outside windows and glazed doors, leaving out the window the shed and the lounge share', () => {
    expect(glazing(ROOMS.shed).span).toBe(64);
    expect(glazing(ROOMS.shed).lean).toEqual({ x: 0.5, y: 0.5 });
    expect(glazing(ROOMS.lounge).span).toBe(96);
    expect(glazing(ROOMS.study).span).toBe(80);
    expect(glazing(ROOMS.bedroom).span).toBe(32);
    expect(glazing(ROOMS.bedroom).lean).toEqual({ x: -1, y: 0 });
    expect(glazing(ROOMS.lounge).lean.x).toBe(0);
    expect(glazing(ROOMS.lounge).lean.y).toBeCloseTo(-1 / 3, 10);
    expect(glazing(ROOMS.study).lean.y).toBeCloseTo(0.2, 10);
  });

  it('grows the key with the glazed span up to the full span', () => {
    const sun = (room: RoomKey): number => brightness(roomLight(room, NOON, 'summer').sun);
    expect(sun('hallway')).toBe(0);
    expect(sun('bedroom')).toBeGreaterThan(0);
    expect(sun('bedroom')).toBeLessThan(sun('shed'));
    expect(sun('shed')).toBeCloseTo(sun('lounge'), 10);
  });

  it('follows the outdoor sun through the season and the night', () => {
    const clear = roomLight('lounge', NOON, 'summer');
    const snow = roomLight('lounge', NOON, 'winter');
    expect(snow.sun[0]).toBeCloseTo(clear.sun[0] * OVERCAST_SUN, 10);
    expect(snow.shadowDarkness).toBeGreaterThan(clear.shadowDarkness);
    const night = roomLight('shed', NIGHT, 'summer');
    expect(brightness(night.sun)).toBeLessThan(brightness(clear.sun) / 2);
    expect(night.sun[2]).toBeGreaterThan(night.sun[0]);
  });

  it('keeps the shed and the hallway, which have no lamps, on their window key at night', () => {
    for (const room of ['shed', 'hallway'] as const) {
      expect(roomLamps(ROOMS[room])).toEqual([]);
      expect(roomLight(room, NIGHT, 'summer').lamps).toEqual([]);
      expect(
        sameDirection(
          roomLight(room, NIGHT, 'summer').toLight,
          roomLight(room, NOON, 'summer').toLight,
        ),
      ).toBe(true);
    }
    expect(roomLight('hallway', 800, 'summer').sun).toEqual([0, 0, 0]);
  });

  it('finds the lamps of each room in its furniture', () => {
    const reaches = (room: RoomKey): number[] => roomLamps(ROOMS[room]).map((lamp) => lamp.reach);
    expect(reaches('lounge')).toEqual([3.2]);
    expect(reaches('bedroom')).toEqual([3.2]);
    expect(reaches('study')).toEqual([2.4]);
    for (const room of ['hallway', 'shed', 'garden', 'frontGarden', 'greenhouse'] as const) {
      expect(roomLamps(ROOMS[room])).toEqual([]);
    }
    for (const room of INDOOR) expect(roomLamps(ROOMS[room]).length).toBeLessThanOrEqual(MAX_LAMPS);
  });

  it('puts the lounge lamp at its drawn floor lamp, 1.35 m up', () => {
    const [lamp] = roomLamps(ROOMS.lounge);
    // The floor lamp stands x 114..128 and y 162..176 px: 32 px to the metre, y south, so -z.
    expect(lamp?.position.x).toBeCloseTo(121 / 32, 10);
    expect(lamp?.position.y).toBe(1.35);
    expect(lamp?.position.z).toBeCloseTo(-169 / 32, 10);
  });

  it('lights the lamps by the clock: out by day, rising through dusk, full at night, falling through dawn', () => {
    expect(lampStrength(NOON)).toBe(0);
    expect(lampStrength(DAY_PHASE_STARTS.day)).toBe(0);
    expect(lampStrength(DAY_PHASE_STARTS.dusk)).toBe(0);
    expect(lampStrength(DUSK)).toBeCloseTo(0.5, 10);
    expect(lampStrength(NIGHT)).toBe(1);
    expect(lampStrength(850)).toBe(1);
    expect(lampStrength(SECONDS_PER_DAY)).toBe(1);
    expect(lampStrength(DAY_PHASE_STARTS.day / 2)).toBeCloseTo(0.5, 10);
    for (const room of ['lounge', 'study', 'bedroom'] as const) {
      const glow = (s: number): number =>
        Math.max(...(roomLight(room, s, 'summer').lamps[0]?.colour ?? [0]));
      expect(roomLight(room, NOON, 'summer').lamps).toEqual([]);
      expect(glow(DUSK)).toBeGreaterThan(0);
      expect(glow(DUSK)).toBeLessThan(glow(NIGHT));
      expect(glow(NIGHT)).toBeCloseTo(Math.max(...(roomLamps(ROOMS[room])[0]?.colour ?? [0])), 10);
    }
  });

  it('turns the night key toward the lamp side so shadows fall away from it, and holds it all night', () => {
    for (const room of ['lounge', 'study', 'bedroom'] as const) {
      const [lamp] = roomLamps(ROOMS[room]);
      const centre = { x: ROOMS[room].width / 64, z: -ROOMS[room].height / 64 };
      const key = roomLight(room, NIGHT, 'summer');
      const side = (lamp?.position.x ?? 0) - centre.x;
      const depth = (lamp?.position.z ?? 0) - centre.z;
      expect(key.toLight.x * side + key.toLight.z * depth).toBeGreaterThan(0);
      expect(key.toLight.y).toBeGreaterThan(0.5);
      expect(key.sun[0]).toBeCloseTo(LAMP_KEY_POWER, 10);
      for (const s of [NIGHT, 750, 850, SECONDS_PER_DAY]) {
        expect(sameDirection(roomLight(room, s, 'summer').toLight, key.toLight)).toBe(true);
      }
    }
  });

  it('keeps the lamps in the light key so a change of strength re-uploads', () => {
    const at = (s: number): string => lightKey(roomLight('lounge', s, 'summer'));
    expect(at(DUSK)).not.toBe(at(NIGHT));
    expect(at(NIGHT)).toBe(at(850));
  });

  it.each(OUTDOOR)('%s at a clear noon is today light', (room) => {
    for (const season of SEASONS.filter((x) => x !== 'winter')) {
      expectLight(roomLight(room, NOON, season), today());
    }
  });

  it('puts the morning sun east of noon and the evening sun west of it', () => {
    const noon = roomLight('garden', NOON, 'summer').toLight;
    const morning = roomLight('garden', DAY_PHASE_STARTS.day, 'summer').toLight;
    const evening = roomLight('garden', DAY_PHASE_STARTS.dusk, 'summer').toLight;
    // Babylon's x is the plan's east.
    expect(morning.x).toBeGreaterThan(noon.x);
    expect(evening.x).toBeLessThan(noon.x);
  });

  it('swings the heading by about 60 degrees and lowers the sun at the day ends', () => {
    const heading = (s: number): number => {
      const l = roomLight('garden', s, 'summer').toLight;
      return Math.atan2(-l.z, l.x);
    };
    const swing = ((heading(DAY_PHASE_STARTS.day) - heading(NOON)) * 180) / Math.PI;
    expect(Math.abs(swing)).toBeCloseTo(60, 5);
    const noon = roomLight('garden', NOON, 'summer').toLight.y;
    const end = roomLight('garden', DAY_PHASE_STARTS.day, 'summer').toLight.y;
    const drop = (Math.asin(noon) - Math.asin(end)) * (180 / Math.PI);
    expect(drop).toBeCloseTo(SUN_DIP_DEG, 5);
  });

  it('keeps the moon fixed through the dead of night', () => {
    const a = roomLight('garden', SECONDS_PER_DAY - 1, 'summer').toLight;
    const b = roomLight('garden', SECONDS_PER_DAY, 'summer').toLight;
    expect(a.y).toBeGreaterThan(0.5);
    expect(distance({ ...today(), toLight: a }, { ...today(), toLight: b })).toBeLessThan(0.01);
  });

  it('is continuous, across the wrap of the day too', () => {
    for (const room of OUTDOOR) {
      for (const season of ['summer', 'winter'] as const satisfies readonly Season[]) {
        let last = roomLight(room, -5, season);
        for (let s = -4.5; s <= SECONDS_PER_DAY + 5; s += 0.5) {
          const now = roomLight(room, s, season);
          expect(distance(last, now)).toBeLessThan(0.02);
          last = now;
        }
      }
    }
    expectLight(roomLight('garden', 0, 'spring'), roomLight('garden', SECONDS_PER_DAY, 'spring'));
  });

  it('is darker and warmer at dusk than at noon', () => {
    const dusk = roomLight('garden', 645, 'summer');
    const noon = roomLight('garden', NOON, 'summer');
    expect(brightness(dusk.sun)).toBeLessThan(brightness(noon.sun));
    expect(brightness(dusk.sky)).toBeLessThan(brightness(noon.sky));
    // Warmer: more red than blue in the sun.
    expect(dusk.sun[0] / dusk.sun[2]).toBeGreaterThan(noon.sun[0] / noon.sun[2]);
    expect(dusk.exposure).toBeLessThan(noon.exposure);
  });

  it('is dimmest and coolest at night', () => {
    const night = roomLight('garden', 800, 'summer');
    expect(brightness(night.sun)).toBeLessThan(brightness(roomLight('garden', 645, 'summer').sun));
    expect(night.sun[2]).toBeGreaterThan(night.sun[0]);
  });

  it('lowers the sun, raises the fill and lightens the shadows when overcast', () => {
    for (const s of [100, NOON, 645]) {
      const clear = roomLight('garden', s, 'summer');
      const snow = roomLight('garden', s, 'winter');
      expect(snow.shadowDarkness).toBeGreaterThan(clear.shadowDarkness);
      expect(snow.shadowDarkness).toBeLessThan(1);
      expect(snow.sun[0]).toBeCloseTo(clear.sun[0] * OVERCAST_SUN, 10);
      expect(snow.sky[2]).toBeCloseTo(clear.sky[2] * OVERCAST_FILL, 10);
    }
  });
});

describe('sameDirection', () => {
  it('is true within a quantised step and false across one', () => {
    const a = { x: 0.3, y: 0.9, z: -0.3 };
    expect(sameDirection(a, { x: 0.301, y: 0.899, z: -0.3 })).toBe(true);
    expect(sameDirection(a, { x: 0.35, y: 0.9, z: -0.3 })).toBe(false);
  });

  it('does not see a colour-only step', () => {
    const a = roomLight('lounge', NOON, 'summer');
    const b = roomLight('lounge', NOON, 'winter');
    expect(lightKey(a)).not.toBe(lightKey(b));
    expect(sameDirection(a.toLight, b.toLight)).toBe(true);
  });
});

describe('lightKey', () => {
  it('is steady for a tiny change and moves for a visible one', () => {
    const a = roomLight('garden', 300, 'summer');
    expect(lightKey(a)).toBe(lightKey(roomLight('garden', 300.01, 'summer')));
    expect(lightKey(a)).not.toBe(lightKey(roomLight('garden', 100, 'summer')));
  });
});
