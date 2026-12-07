import { describe, expect, it } from 'vitest';
import { ROOMS } from '../world/gardenRoom';
import {
  BAR_SPACING,
  BAR_THICKNESS,
  CREST_HEIGHT,
  FINIAL_CROSS,
  FINIAL_HEIGHT,
  RAIL_HEIGHT,
  barMesh,
  greenhouseGlazing,
  type Bar,
} from './glazingBars';
import { DOOR_HEIGHT as doorHeight, doorWidth, metres, roomPlan3d } from './plan';

const plan = roomPlan3d(ROOMS.garden);
const glazing = greenhouseGlazing(plan);
if (!glazing) throw new Error('the garden has no greenhouse');
const { bars } = glazing;
const body = plan.furniture.find((b) => b.name === glazing.bodyName);
const roof = plan.roofs.find((r) => r.name === glazing.roofName);
if (!body || !roof) throw new Error('the greenhouse pieces are missing');
const door = ROOMS.garden.props.find((p) => p.key === 'door_greenhouse');
if (!door) throw new Error('the greenhouse has no door');
const doorSpan = [
  metres(door.x) - doorWidth(door, true) / 2,
  metres(door.x) + doorWidth(door, true) / 2,
] as const;

const vertical = (b: Bar): boolean => b.from.x === b.to.x && b.from.y === b.to.y;
const sorted = (values: number[]): number[] => [...values].sort((a, b) => a - b);
const gaps = (values: number[]): number[] =>
  sorted(values)
    .slice(1)
    .map((v, i) => v - (sorted(values)[i] ?? 0));
const EPS = 1e-6;

describe('the greenhouse glazing bars', () => {
  it('stand on all four walls and on the roof', () => {
    const t = BAR_THICKNESS;
    const mullions = [...bars.body, ...bars.face].filter(vertical);
    expect(
      mullions.filter((b) => Math.abs(b.from.y - (body.y0 + t / 2)) < EPS).length,
    ).toBeGreaterThan(5);
    expect(
      mullions.filter((b) => Math.abs(b.from.y - (body.y1 - t / 2)) < EPS).length,
    ).toBeGreaterThan(5);
    expect(
      mullions.filter((b) => Math.abs(b.from.x - (body.x0 + t / 2)) < EPS).length,
    ).toBeGreaterThan(3);
    expect(
      mullions.filter((b) => Math.abs(b.from.x - (body.x1 - t / 2)) < EPS).length,
    ).toBeGreaterThan(3);
    expect(bars.roof.length).toBeGreaterThan(16);
    expect(bars.face.length).toBeGreaterThan(0);
  });

  it('has a sill rail, a rail at 0.9 m and an eaves rail round the walls', () => {
    const rails = [...bars.body, ...bars.face].filter((b) => b.from.z === b.to.z);
    expect(rails.some((b) => b.from.z < 0.1)).toBe(true);
    expect(rails.some((b) => b.from.z > body.z1 - 0.1)).toBe(true);
    const north = rails.filter((b) => b.from.y === b.to.y && b.from.y < body.y0 + 0.1);
    expect(north.map((b) => b.from.z).sort()).toEqual([
      BAR_THICKNESS / 2,
      RAIL_HEIGHT,
      body.z1 - BAR_THICKNESS / 2,
    ]);
    expect(RAIL_HEIGHT).toBeGreaterThan(0.8);
    expect(RAIL_HEIGHT).toBeLessThan(0.95);
    const walls = [
      rails.filter((b) => b.from.y === b.to.y && b.from.y < body.y0 + 0.1),
      rails.filter((b) => b.from.y === b.to.y && b.from.y > body.y1 - 0.1),
      rails.filter((b) => b.from.x === b.to.x && b.from.x < body.x0 + 0.1),
      rails.filter((b) => b.from.x === b.to.x && b.from.x > body.x1 - 0.1),
    ];
    for (const wall of walls) expect(wall.some((b) => b.from.z === RAIL_HEIGHT)).toBe(true);
  });

  it('spaces the mullions and rafters evenly, 0.3 to 0.4 m apart', () => {
    const north = bars.body.filter((b) => vertical(b) && b.from.y < body.y0 + 0.1);
    const west = bars.body.filter((b) => vertical(b) && b.from.x < body.x0 + 0.1);
    const rafters = bars.roof.filter((b) => b.from.y < roof.y0 + 0.01 && b.to.y !== b.from.y);
    const eastRafters = bars.roof.filter((b) => b.from.y > roof.y1 - 0.01);
    for (const run of [north, west, rafters, eastRafters]) {
      const along = run.map((b) => (run === west ? b.from.y : b.from.x));
      const apart = gaps(along);
      expect(apart.length).toBeGreaterThan(8);
      for (const gap of apart) {
        expect(gap).toBeGreaterThanOrEqual(0.3 - EPS);
        expect(gap).toBeLessThanOrEqual(BAR_SPACING + EPS);
      }
    }
  });

  it('keeps every wall bar inside the footprint and every bar under the ridge', () => {
    const t = BAR_THICKNESS / 2;
    for (const { from, to } of [...bars.body, ...bars.face]) {
      for (const p of [from, to]) {
        expect(p.x).toBeGreaterThanOrEqual(body.x0 + t - EPS);
        expect(p.x).toBeLessThanOrEqual(body.x1 - t + EPS);
        expect(p.y).toBeGreaterThanOrEqual(body.y0 + t - EPS);
        expect(p.y).toBeLessThanOrEqual(body.y1 - t + EPS);
        expect(p.z).toBeGreaterThanOrEqual(0);
        expect(p.z).toBeLessThanOrEqual(body.z1 + EPS);
      }
    }
    for (const { from, to } of bars.roof) {
      for (const p of [from, to]) {
        expect(p.x).toBeGreaterThanOrEqual(roof.x0);
        expect(p.x).toBeLessThanOrEqual(roof.x1);
        expect(p.y).toBeGreaterThanOrEqual(roof.y0);
        expect(p.y).toBeLessThanOrEqual(roof.y1);
        expect(p.z).toBeGreaterThanOrEqual(roof.low - EPS);
        expect(p.z).toBeLessThanOrEqual(roof.high + FINIAL_HEIGHT + EPS);
      }
    }
  });

  it('lays the rafters on the roof planes, rising from the eaves to the ridge', () => {
    const middle = (roof.y0 + roof.y1) / 2;
    const rise = (roof.high - roof.low) / (middle - roof.y0);
    const rafters = bars.roof.filter((b) => b.from.x === b.to.x && b.from.z === roof.low);
    expect(rafters.length).toBeGreaterThan(30);
    for (const { from, to } of rafters) {
      expect(from.z).toBeCloseTo(roof.low);
      expect(to.z).toBeCloseTo(roof.high);
      expect((to.z - from.z) / Math.abs(to.y - from.y)).toBeCloseTo(rise);
    }
    expect(
      bars.roof.some((b) => b.from.z === roof.high && b.to.z === roof.high && b.from.x !== b.to.x),
    ).toBe(true);
  });

  it('carries a purlin along each roof plane, half way up the slope', () => {
    const middle = (roof.y0 + roof.y1) / 2;
    const purlins = bars.roof.filter(
      (b) =>
        b.from.y === b.to.y && b.from.z === b.to.z && b.from.z > roof.low && b.from.z < roof.high,
    );
    expect(purlins.length).toBe(2);
    expect(purlins.some((b) => b.from.y < middle)).toBe(true);
    expect(purlins.some((b) => b.from.y > middle)).toBe(true);
    for (const { from, to } of purlins) {
      expect(from.z).toBeCloseTo((roof.low + roof.high) / 2);
      expect(to.x - from.x).toBeGreaterThan(roof.x1 - roof.x0 - 0.2);
    }
  });

  it('crests the ridge with uprights under a rail, and a finial at each gable end', () => {
    const middle = (roof.y0 + roof.y1) / 2;
    const above = bars.roof.filter((b) => Math.max(b.from.z, b.to.z) > roof.high + EPS);
    const rail = above.filter((b) => b.from.x !== b.to.x);
    expect(rail.length).toBe(1);
    expect(rail[0]?.from.z).toBeCloseTo(roof.high + CREST_HEIGHT);
    expect(rail[0]?.from.y).toBeCloseTo(middle);
    expect(rail[0]?.to.x ?? 0).toBeGreaterThan(roof.x1 - 0.1);
    expect(rail[0]?.from.x ?? 99).toBeLessThan(roof.x0 + 0.1);
    const uprights = above.filter((b) => vertical(b) && b.to.z === roof.high + CREST_HEIGHT);
    expect(uprights.length).toBeGreaterThan(5);
    for (const { from } of uprights) expect(from.z).toBe(roof.high);
    const finials = above.filter((b) => vertical(b) && b.to.z === roof.high + FINIAL_HEIGHT);
    expect(finials.length).toBe(2);
    expect(Math.min(...finials.map((b) => b.from.x))).toBeLessThan(roof.x0 + 0.1);
    expect(Math.max(...finials.map((b) => b.from.x))).toBeGreaterThan(roof.x1 - 0.1);
    const crosses = above.filter((b) => b.from.y !== b.to.y);
    expect(crosses.length).toBe(2);
    for (const b of crosses) expect(b.to.y - b.from.y).toBeCloseTo(FINIAL_CROSS);
  });

  it('leaves the door opening clear of the wall bars', () => {
    const t = BAR_THICKNESS / 2;
    const mullions = bars.face.filter(vertical);
    expect(mullions.length).toBeGreaterThan(10);
    for (const { from, to } of mullions) {
      const clear = from.x + t <= doorSpan[0] + EPS || from.x - t >= doorSpan[1] - EPS;
      // Only the transom mullions above the door's head stand over it.
      expect(clear || Math.min(from.z, to.z) >= doorHeight).toBe(true);
    }
    const rails = bars.face.filter((b) => b.from.z === b.to.z && b.from.z < doorHeight);
    expect(rails.length).toBe(4);
    for (const { from, to } of rails) {
      expect(to.x <= doorSpan[0] + EPS || from.x >= doorSpan[1] - EPS).toBe(true);
    }
    expect(bars.face.some((b) => b.from.z > doorHeight && b.from.z === b.to.z)).toBe(true);
  });

  it('frames the door in its own bars: two jambs, a head and a mid rail', () => {
    const t = BAR_THICKNESS / 2;
    const jambs = bars.door.filter(vertical);
    expect(jambs.length).toBe(2);
    expect(Math.min(...jambs.map((b) => b.from.x))).toBeCloseTo(doorSpan[0] - t);
    expect(Math.max(...jambs.map((b) => b.from.x))).toBeCloseTo(doorSpan[1] + t);
    for (const { from, to } of jambs) {
      expect(from.z).toBe(0);
      expect(to.z).toBeGreaterThan(doorHeight);
    }
    const rails = bars.door.filter((b) => b.from.z === b.to.z);
    expect(rails.map((b) => b.from.z).sort()).toEqual([RAIL_HEIGHT, doorHeight + t]);
    for (const { from, to } of rails) {
      expect(from.x).toBeCloseTo(doorSpan[0] - t);
      expect(to.x).toBeCloseTo(doorSpan[1] + t);
    }
  });

  it('meshes every bar as one prism of 16 vertices', () => {
    const all = [...bars.body, ...bars.face, ...bars.door, ...bars.roof];
    const mesh = barMesh(all, { x: 0, y: 0, z: 0 });
    expect(mesh.positions.length / 3).toBe(all.length * 16);
    expect(mesh.normals.length).toBe(mesh.positions.length);
    expect(mesh.indices.length).toBe(all.length * 24);
  });
});
