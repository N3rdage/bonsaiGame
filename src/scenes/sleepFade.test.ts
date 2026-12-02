import { describe, expect, it } from 'vitest';
import { FADE_IN_MS, FADE_OUT_MS, fadeAlpha, fadeMs } from './sleepFade';

describe('the sleep fade', () => {
  it('goes to black in half a second and comes back in 0.6 s', () => {
    expect(fadeMs('out', false)).toBe(500);
    expect(fadeMs('in', false)).toBe(600);
    expect([FADE_OUT_MS, FADE_IN_MS]).toEqual([500, 600]);
  });

  it('is a cut under reduced motion', () => {
    expect(fadeMs('out', true)).toBe(0);
    expect(fadeMs('in', true)).toBe(0);
    expect(fadeAlpha('out', 0, true)).toBe(1);
    expect(fadeAlpha('in', 0, true)).toBe(0);
  });

  it('rises through the out half and falls through the in half, held at their ends', () => {
    expect(fadeAlpha('out', 0, false)).toBe(0);
    expect(fadeAlpha('out', 250, false)).toBeCloseTo(0.5, 9);
    expect(fadeAlpha('out', 9999, false)).toBe(1);
    expect(fadeAlpha('in', 0, false)).toBe(1);
    expect(fadeAlpha('in', 300, false)).toBeCloseTo(0.5, 9);
    expect(fadeAlpha('in', 9999, false)).toBe(0);
    expect(fadeAlpha('out', -5, false)).toBe(0);
  });
});
