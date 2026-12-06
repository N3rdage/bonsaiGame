import { describe, expect, it } from 'vitest';
import { DAY_PHASE_STARTS, SECONDS_PER_DAY } from '../sim/timeOfDay';
import { outdoorTint } from './outdoorTint';

const channels = (hex: number): number[] => [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
const luma = (hex: number): number => {
  const [r = 0, g = 0, b = 0] = channels(hex);
  return r * 0.3 + g * 0.59 + b * 0.11;
};
const spread = (hex: number): number => Math.max(...channels(hex)) - Math.min(...channels(hex));
const distance = (a: number, b: number): number => {
  const [ar = 0, ag = 0, ab = 0] = channels(a);
  const [br = 0, bg = 0, bb = 0] = channels(b);
  return Math.max(Math.abs(ar - br), Math.abs(ag - bg), Math.abs(ab - bb));
};

describe('outdoorTint', () => {
  it('is the clear pale sky at full light at noon', () => {
    expect(outdoorTint(300, 'summer')).toEqual({ sky: 0xbfd8e2, light: 1 });
  });

  it('is warm and pale at dawn, warm orange-pink at dusk', () => {
    const dawn = outdoorTint(30, 'spring');
    const [dr = 0, , db = 0] = channels(dawn.sky);
    expect(dr).toBeGreaterThan(db);
    expect(dawn.light).toBeGreaterThan(0.5);
    expect(dawn.light).toBeLessThan(1);
    const dusk = outdoorTint(645, 'autumn');
    const [ur = 0, ug = 0, ub = 0] = channels(dusk.sky);
    expect(ur).toBeGreaterThan(ug);
    expect(ug).toBeGreaterThan(ub);
    expect(dusk.light).toBeLessThan(1);
  });

  it('is deep blue, not black, at night, and darker than noon', () => {
    const night = outdoorTint(800, 'summer');
    const noon = outdoorTint(300, 'summer');
    const [r = 0, , b = 0] = channels(night.sky);
    expect(b).toBeGreaterThan(r);
    expect(luma(night.sky)).toBeGreaterThan(20);
    expect(luma(night.sky)).toBeLessThan(luma(noon.sky));
    expect(night.light).toBeLessThan(noon.light);
    expect(night.light).toBeGreaterThan(0);
  });

  it('is a greyer, dimmer sky at a winter noon', () => {
    const winter = outdoorTint(300, 'winter');
    const clear = outdoorTint(300, 'summer');
    expect(spread(winter.sky)).toBeLessThan(spread(clear.sky));
    expect(winter.light).toBeLessThan(clear.light);
    expect(winter.light).toBeGreaterThan(0.5);
  });

  it('is the same in every season without snow', () => {
    for (const season of ['spring', 'summer', 'autumn'] as const) {
      expect(outdoorTint(100, season)).toEqual(outdoorTint(100, 'spring'));
    }
  });

  it('is continuous across every phase boundary and the day wrap', () => {
    const edges = [...Object.values(DAY_PHASE_STARTS), SECONDS_PER_DAY];
    for (const season of ['summer', 'winter'] as const) {
      for (const edge of edges) {
        const before = outdoorTint(edge - 0.01, season);
        const after = outdoorTint(edge + 0.01, season);
        expect(distance(before.sky, after.sky)).toBeLessThanOrEqual(1);
        expect(Math.abs(before.light - after.light)).toBeLessThan(0.01);
      }
    }
  });

  it('wraps seconds outside the day', () => {
    expect(outdoorTint(300 + SECONDS_PER_DAY, 'summer')).toEqual(outdoorTint(300, 'summer'));
    expect(outdoorTint(-600, 'summer')).toEqual(outdoorTint(300, 'summer'));
  });
});
