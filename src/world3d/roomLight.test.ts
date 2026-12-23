import { describe, expect, it } from 'vitest';
import { SEASONS, type Season } from '../sim/seasons';
import { DAY_PHASE_STARTS, SECONDS_PER_DAY } from '../sim/timeOfDay';
import type { RoomKey } from '../world/shedRoom';
import { lightDirectionBabylon, shadowDarkness } from './light';
import { LOOK, lookLight } from './look';
import {
  OVERCAST_FILL,
  OVERCAST_SUN,
  SUN_DIP_DEG,
  lightKey,
  roomLight,
  type RoomLight,
} from './roomLight';

const INDOOR: RoomKey[] = ['shed', 'lounge', 'hallway', 'study', 'bedroom'];
const OUTDOOR: RoomKey[] = ['garden', 'frontGarden', 'greenhouse'];
const NOON = (DAY_PHASE_STARTS.day + DAY_PHASE_STARTS.dusk) / 2;
const TIMES = [0, 30, 60, 200, NOON, 599, 645, 700, 850];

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
  it.each(INDOOR)('%s keeps today light at every time and season', (room) => {
    for (const season of SEASONS) {
      for (const s of TIMES) expectLight(roomLight(room, s, season), today());
    }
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

  it('leaves indoor rooms alone in winter', () => {
    expectLight(roomLight('lounge', NOON, 'winter'), today());
  });
});

describe('lightKey', () => {
  it('is steady for a tiny change and moves for a visible one', () => {
    const a = roomLight('garden', 300, 'summer');
    expect(lightKey(a)).toBe(lightKey(roomLight('garden', 300.01, 'summer')));
    expect(lightKey(a)).not.toBe(lightKey(roomLight('garden', 100, 'summer')));
  });
});
