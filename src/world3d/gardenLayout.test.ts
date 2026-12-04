import { describe, expect, it } from 'vitest';
import { PLAYER_HALF, landing, wallDoor } from '../world/doors';
import {
  BIRD_BATH,
  DRESSING,
  EXTERIORS,
  GARDEN_BENCH,
  GARDEN_ROOM,
  TERRACOTTA_POTS,
  WATER_BUTT,
} from '../world/gardenRoom';
import { INTERACT_RANGE } from '../world/interactables';
import { furnitureWalls, type Furniture, type Rect } from '../world/shedRoom';
import { FURNITURE_MODELS, MODELLED_SHEETS, type FurnitureModel } from './furnitureModels';
import { BODY_HALF } from './move';

interface Spot {
  readonly x: number;
  readonly y: number;
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The distance from a point to a rect, 0 inside it. */
function distance(p: Spot, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/** The distance from a point to the segment a..b. */
function toSegment(p: Spot, a: Spot, b: Spot): number {
  const [vx, vy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

/** Whether the strip `half` either side of the segment a..b touches a rect, sampled across it. */
function stripTouches(r: Rect, a: Spot, b: Spot, half: number): boolean {
  const steps = 40;
  for (let i = 0; i <= steps; i += 1) {
    for (let j = 0; j <= steps; j += 1) {
      const p = { x: r.x + (r.w * i) / steps, y: r.y + (r.h * j) / steps };
      if (toSegment(p, a, b) < half) return true;
    }
  }
  return false;
}

function modelOf(piece: Furniture): FurnitureModel {
  const kind = MODELLED_SHEETS[piece.sheet.key];
  if (kind === undefined) throw new Error(`no model for ${piece.sheet.key}`);
  return FURNITURE_MODELS[kind];
}

const rectOf = (p: { x: number; y: number; w: number; h: number }): Rect => ({
  x: p.x - p.w / 2,
  y: p.y - p.h / 2,
  w: p.w,
  h: p.h,
});

describe("the back garden's dressing", () => {
  const doors = ['door', 'door_study', 'door_greenhouse', 'gate'].map((key) => {
    const door = wallDoor(GARDEN_ROOM, key);
    return { key, door, rect: rectOf(door), spot: landing(GARDEN_ROOM, door) };
  });
  const spotOf = (key: string): Spot => {
    const found = doors.find((d) => d.key === key);
    if (found === undefined) throw new Error(key);
    return found.spot;
  };
  /**
   * The walks between the doors, as the player takes them: round the shed's corner and the
   * greenhouse's west side on the open lawn, and down the passage from the gate to the study.
   */
  const WALKS: readonly (readonly Spot[])[] = [
    [spotOf('door'), { x: 296, y: 308 }, spotOf('door_study')],
    [spotOf('door'), { x: 296, y: 308 }, { x: 296, y: 472 }, spotOf('door_greenhouse')],
    [spotOf('door_study'), { x: 296, y: 308 }, { x: 296, y: 472 }, spotOf('door_greenhouse')],
    [spotOf('gate'), { x: 432, y: 176 }, spotOf('door_study')],
  ];
  const plants = GARDEN_ROOM.props.filter((p) => p.speciesKey !== undefined);

  it('is a rain butt, a bench, a birdbath and a trio of pots, none solid, adding no wall', () => {
    expect(GARDEN_ROOM.furniture).toEqual([...EXTERIORS, ...DRESSING]);
    expect(DRESSING).toEqual([WATER_BUTT, GARDEN_BENCH, BIRD_BATH, TERRACOTTA_POTS]);
    for (const piece of DRESSING) expect(piece.solid, piece.sheet.key).toBe(false);
    expect(furnitureWalls(DRESSING)).toEqual([]);
  });

  it('stands every piece on the open ground, against a building or fence or in the lawn, never in a wall', () => {
    for (const piece of DRESSING) {
      const id = piece.sheet.key;
      for (const wall of GARDEN_ROOM.walls) expect(overlaps(piece, wall), id).toBe(false);
    }
  });

  it('puts the butt on the shed face and the bench on the house face, the walls the camera sees whole', () => {
    const shedFace = { x: 0, y: 240, w: 288, h: 48 };
    const houseFace = { x: 288, y: 96, w: 120, h: 48 };
    expect(WATER_BUTT.y).toBe(shedFace.y + shedFace.h);
    expect(WATER_BUTT.x).toBeGreaterThanOrEqual(shedFace.x);
    expect(WATER_BUTT.x + WATER_BUTT.w).toBeLessThanOrEqual(shedFace.x + shedFace.w);
    expect(GARDEN_BENCH.y).toBeGreaterThanOrEqual(houseFace.y + houseFace.h);
    expect(GARDEN_BENCH.y - (houseFace.y + houseFace.h)).toBeLessThanOrEqual(4);
    expect(GARDEN_BENCH.x).toBeGreaterThanOrEqual(houseFace.x);
    expect(GARDEN_BENCH.x + GARDEN_BENCH.w).toBeLessThanOrEqual(houseFace.x + houseFace.w);
  });

  it('keeps every piece off every door, its clearance ring and its landing', () => {
    for (const { key, rect, spot } of doors) {
      const ring = { x: rect.x - 16, y: rect.y - 16, w: rect.w + 32, h: rect.h + 32 };
      for (const piece of DRESSING) {
        const id = `${piece.sheet.key} at ${key}`;
        expect(overlaps(piece, rect), id).toBe(false);
        expect(overlaps(piece, ring), id).toBe(false);
        expect(distance(spot, piece), id).toBeGreaterThan(PLAYER_HALF + BODY_HALF);
      }
    }
  });

  it('keeps every piece off the walks between the doors', () => {
    for (const walk of WALKS) {
      for (const [i, from] of walk.slice(0, -1).entries()) {
        const to = walk[i + 1];
        if (to === undefined) continue;
        for (const piece of DRESSING) {
          expect(stripTouches(piece, from, to, BODY_HALF), piece.sheet.key).toBe(false);
        }
      }
    }
  });

  it('keeps every piece out of the source plants and their reach', () => {
    expect(plants).toHaveLength(3);
    for (const plant of plants) {
      for (const piece of DRESSING) {
        const id = `${piece.sheet.key} by ${plant.key}`;
        expect(overlaps(piece, rectOf(plant)), id).toBe(false);
        expect(distance(plant, piece), id).toBeGreaterThan(INTERACT_RANGE + PLAYER_HALF);
      }
    }
  });

  it('keeps the pieces off one another', () => {
    for (const [i, a] of DRESSING.entries()) {
      for (const b of DRESSING.slice(i + 1)) {
        expect(overlaps(a, b), `${a.sheet.key} on ${b.sheet.key}`).toBe(false);
      }
    }
  });

  it('stands every piece on the ground within its footprint', () => {
    for (const piece of DRESSING) {
      const { size, parts } = modelOf(piece);
      expect(Math.min(...parts.map((p) => p.z0)), piece.sheet.key).toBe(0);
      for (const p of parts) {
        expect(Math.max(-p.x0, p.x1), piece.sheet.key).toBeLessThanOrEqual(size.w / 2 + 1e-9);
        expect(Math.max(-p.y0, p.y1), piece.sheet.key).toBeLessThanOrEqual(size.d / 2 + 1e-9);
      }
    }
  });
});
