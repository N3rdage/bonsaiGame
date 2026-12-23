import { describe, expect, it } from 'vitest';
import { SHADOW_LIFT, shadowFit } from './shadow';
import { GROUND_GAP } from './ground';
import { LIGHT_DIRECTION } from './toon';

describe('the sun shadow camera', () => {
  const min = { x: -1, y: -2, z: -0.5 };
  const max = { x: 3, y: 2, z: 5 };
  const fit = shadowFit(min, max);
  const toTarget = {
    x: fit.target.x - fit.position.x,
    y: fit.target.y - fit.position.y,
    z: fit.target.z - fit.position.z,
  };
  const length = Math.hypot(toTarget.x, toTarget.y, toTarget.z);

  it('looks at the box centre', () => {
    expect(fit.target).toEqual({ x: 1, y: 0, z: 2.25 });
  });

  it('stands along the light from the centre', () => {
    const unit = Math.hypot(LIGHT_DIRECTION.x, LIGHT_DIRECTION.y, LIGHT_DIRECTION.z);
    expect(-toTarget.x / length).toBeCloseTo(LIGHT_DIRECTION.x / unit, 9);
    expect(-toTarget.y / length).toBeCloseTo(LIGHT_DIRECTION.y / unit, 9);
    expect(-toTarget.z / length).toBeCloseTo(LIGHT_DIRECTION.z / unit, 9);
  });

  it('holds every corner of the box in width and in depth', () => {
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          const d = { x: x - fit.position.x, y: y - fit.position.y, z: z - fit.position.z };
          const depth = (d.x * toTarget.x + d.y * toTarget.y + d.z * toTarget.z) / length;
          const across = Math.sqrt(Math.max(0, d.x ** 2 + d.y ** 2 + d.z ** 2 - depth ** 2));
          expect(depth).toBeGreaterThan(fit.near);
          expect(depth).toBeLessThan(fit.far);
          expect(across).toBeLessThanOrEqual(fit.half + 1e-9);
        }
      }
    }
  });

  it('lifts the receiver less than the gap under the pot', () => {
    expect(SHADOW_LIFT).toBeGreaterThan(0);
    expect(SHADOW_LIFT).toBeLessThan(GROUND_GAP);
  });
});
