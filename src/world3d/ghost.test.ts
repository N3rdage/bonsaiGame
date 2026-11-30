import { describe, expect, it } from 'vitest';
import { GHOST_LIFT, GHOST_OK, GHOST_REFUSED, colourRgb, ghostQuad } from './ghost';

describe('ghostQuad', () => {
  it('centres a footprint in plan metres, 32 px to the metre', () => {
    const quad = ghostQuad({ x: 64, y: 96, w: 32, h: 16, ok: true });
    expect(quad).toMatchObject({ x: 2.5, y: 3.25, w: 1, d: 0.5, z: GHOST_LIFT });
  });

  it('is green where the item can go and red where it is refused', () => {
    const rect = { x: 0, y: 0, w: 16, h: 16 };
    expect(ghostQuad({ ...rect, ok: true }).colour).toBe(GHOST_OK);
    expect(ghostQuad({ ...rect, ok: false }).colour).toBe(GHOST_REFUSED);
  });

  it('lies above a rug and is translucent', () => {
    const quad = ghostQuad({ x: 0, y: 0, w: 16, h: 16, ok: true });
    expect(quad.z).toBeGreaterThan(0.01);
    expect(quad.alpha).toBeGreaterThan(0);
    expect(quad.alpha).toBeLessThan(1);
  });
});

describe('colourRgb', () => {
  it('splits 0xRRGGBB into unit channels', () => {
    expect(colourRgb(0xff0080)).toEqual([1, 0, 128 / 255]);
  });
});
