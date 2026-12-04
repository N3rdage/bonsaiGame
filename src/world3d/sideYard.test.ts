import { describe, expect, it } from 'vitest';
import { BEDROOM_ROOM } from '../world/bedroomRoom';
import { LOUNGE_ROOM } from '../world/loungeRoom';
import { CAMERA_BETA } from './camera';
import { roomPlan3d } from './plan';
import { SIDE_YARD_WINDOW, isSideYardWindow, sideYardStandIn } from './sideYard';

const opening = (() => {
  const found = roomPlan3d(BEDROOM_ROOM).openings.find((o) => o.name === SIDE_YARD_WINDOW.opening);
  if (!found) throw new Error('the bedroom has no west window');
  return found;
})();
const yard = sideYardStandIn(opening);
const all = [yard.ground, ...yard.slabs, ...yard.sky];
const named = (name: string) => {
  const found = all.find((s) => s.name === name);
  if (!found) throw new Error(name);
  return found;
};

describe('the side yard seen from the bedroom window', () => {
  it('is the bedroom plan opening window.0, a window in the west wall', () => {
    expect(isSideYardWindow('bedroom', 'window.0')).toBe(true);
    expect(isSideYardWindow('lounge', 'window.0')).toBe(false);
    expect(opening.kind).toBe('window');
    expect(roomPlan3d(LOUNGE_ROOM).openings.some((o) => isSideYardWindow('lounge', o.name))).toBe(
      false,
    );
  });

  it('lies wholly west of the wall outer face', () => {
    for (const s of all) expect(s.x1, s.name).toBeLessThanOrEqual(opening.x0);
  });

  it('has ground, fence, hedge and sky each covering the window along y', () => {
    for (const s of all) {
      expect(s.y0, s.name).toBeLessThan(opening.y0 - 5);
      expect(s.y1, s.name).toBeGreaterThan(opening.y1 + 5);
    }
  });

  it('stands the ground under the floor, then the fence, then the taller hedge, then the sky', () => {
    expect(yard.ground.z1).toBeLessThan(0);
    const [fence, hedge, sky] = [named('fence'), named('hedge'), named('sky.W')];
    expect(fence.x0).toBeGreaterThan(hedge.x1);
    expect(hedge.x0).toBeGreaterThan(sky.x1);
    expect(hedge.z1).toBeGreaterThan(fence.z1);
    expect(yard.ground.x0).toBeLessThanOrEqual(sky.x0);
  });

  it('reaches sky above the window head, over the hedge', () => {
    const sky = named('sky.W');
    expect(sky.z1).toBeGreaterThan(opening.z1);
    expect(sky.z1).toBeGreaterThan(named('hedge').z1 * 2);
    expect(sky.z0).toBeLessThanOrEqual(0);
  });

  it('shows lawn, then fence, then hedge through the window to the default camera', () => {
    // A sight line through the window at height z, falling at the default camera's elevation, meets the lawn, the fence face or the hedge face first.
    const drop = Math.tan(Math.PI / 2 - CAMERA_BETA);
    const [fence, hedge] = [named('fence'), named('hedge')];
    const at = (z: number, x: number) => z - drop * (opening.x0 - x);
    const first = (z: number): string => {
      if (at(z, fence.x1) <= 0) return 'lawn';
      if (at(z, fence.x1) <= fence.z1) return 'fence';
      return at(z, hedge.x1) <= hedge.z1 ? 'hedge' : 'beyond';
    };
    expect(first(opening.z0 + 0.02)).toBe('lawn');
    expect(first((opening.z0 + opening.z1) / 2)).toBe('fence');
    expect(first(opening.z1 - 0.02)).toBe('hedge');
  });
});
