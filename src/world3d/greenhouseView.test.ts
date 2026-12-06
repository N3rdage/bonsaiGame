import { describe, expect, it } from 'vitest';
import { ROOMS } from '../world/gardenRoom';
import { DRESSING, GREENHOUSE_BOUNDS, GREENHOUSE_ROOM } from '../world/greenhouseRoom';
import { FLOOR_LIFT, greenhouseInside } from './greenhouseView';
import { toBabylon } from './meshes';
import { metres, roomPlan3d } from './plan';
import { boxOnScreen, outsidePlanes } from './windowLinks';

const inside = greenhouseInside(roomPlan3d(ROOMS.garden));
if (!inside) throw new Error('the garden has no greenhouse');
const { offset, box, planes } = inside;

/** Whether every plane keeps the plan point. */
const kept = (x: number, y: number, z: number): boolean => {
  const p = toBabylon({ x, y, z });
  return !planes.some(([a, b, c, d]) => a * p.x + b * p.y + c * p.z + d > 0);
};

describe('the greenhouse seen from the garden', () => {
  it("puts the room's bounds on the greenhouse footprint", () => {
    const f = GREENHOUSE_BOUNDS;
    expect(metres(f.x) + offset.x).toBeCloseTo(box.x0, 9);
    expect(metres(f.x + f.w) + offset.x).toBeCloseTo(box.x1, 9);
    expect(metres(f.y) + offset.y).toBeCloseTo(box.y0, 9);
    expect(metres(f.y + f.h) + offset.y).toBeCloseTo(box.y1, 9);
    expect(offset.z).toBe(FLOOR_LIFT);
  });

  it("keeps the room's whole bounds, hence every piece of dressing, inside the glass box", () => {
    const b = GREENHOUSE_BOUNDS;
    expect(kept(metres(b.x) + offset.x + 0.01, metres(b.y) + offset.y + 0.01, 0.5)).toBe(true);
    expect(
      kept(metres(b.x + b.w) + offset.x - 0.01, metres(b.y + b.h) + offset.y - 0.01, 0.5),
    ).toBe(true);
    for (const piece of DRESSING) {
      const id = piece.sheet.key;
      expect(metres(piece.x) + offset.x, id).toBeGreaterThanOrEqual(box.x0 - 1e-9);
      expect(metres(piece.x + piece.w) + offset.x, id).toBeLessThanOrEqual(box.x1 + 1e-9);
      expect(metres(piece.y) + offset.y, id).toBeGreaterThanOrEqual(box.y0 - 1e-9);
      expect(metres(piece.y + piece.h) + offset.y, id).toBeLessThanOrEqual(box.y1 + 1e-9);
    }
  });

  it('meets the two doors', () => {
    const outer = ROOMS.garden.props.find((p) => p.key === 'door_greenhouse');
    const inner = GREENHOUSE_ROOM.props.find((p) => p.key === 'door_garden');
    if (!outer || !inner) throw new Error('a greenhouse door is missing');
    expect(metres(inner.x) + offset.x).toBeCloseTo(metres(outer.x), 9);
  });

  it('keeps what stands inside the box and drops what lies outside', () => {
    const mid = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
    expect(kept(mid.x, mid.y, 0.5)).toBe(true);
    expect(kept(box.x0 - 0.1, mid.y, 0.5)).toBe(false);
    expect(kept(box.x1 + 0.1, mid.y, 0.5)).toBe(false);
    expect(kept(mid.x, box.y0 - 0.1, 0.5)).toBe(false);
    expect(kept(mid.x, box.y1 + 0.1, 0.5)).toBe(false);
    expect(kept(mid.x, mid.y, box.z1 + 0.1)).toBe(false);
  });

  it('drops a mesh wholly outside the box and keeps one that crosses its side', () => {
    const out = toBabylon({ x: box.x1 + 2, y: box.y0 + 1, z: 0 });
    const edge = toBabylon({ x: box.x1, y: box.y0 + 1, z: 0 });
    const around = (p: {
      x: number;
      z: number;
    }): [{ x: number; y: number; z: number }, { x: number; y: number; z: number }] => [
      { x: p.x - 1, y: 0, z: p.z - 1 },
      { x: p.x + 1, y: 1, z: p.z + 1 },
    ];
    expect(outsidePlanes(planes, ...around(out))).toBe(true);
    expect(outsidePlanes(planes, ...around(edge))).toBe(false);
  });

  it('is on screen unless it lies wholly outside a frustum plane', () => {
    expect(boxOnScreen(box, [[1, 0, 0, -1000]])).toBe(false);
    expect(boxOnScreen(box, [[1, 0, 0, 0]])).toBe(true);
    expect(boxOnScreen(box, [[1, 0, 0, -(box.x0 + box.x1) / 2]])).toBe(true);
  });
});
