import { describe, expect, it } from 'vitest';
import { PLAYER_HALF, landing, wallDoor } from '../world/doors';
import {
  BIRD_BATH,
  DRESSING,
  EXTERIORS,
  GARDEN_BENCH,
  GARDEN_ROCK,
  GARDEN_ROOM,
  TERRACOTTA_POTS,
  WATER_BUTT,
} from '../world/gardenRoom';
import { INTERACT_RANGE, nearestInteractable } from '../world/interactables';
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
    [spotOf('door'), { x: 272, y: 308 }, spotOf('door_study')],
    [spotOf('door'), { x: 272, y: 308 }, { x: 272, y: 482 }, spotOf('door_greenhouse')],
    [spotOf('door_study'), { x: 272, y: 308 }, { x: 272, y: 482 }, spotOf('door_greenhouse')],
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

  it('lies the rock on open lawn, off the walls, the dressing, the doors and the walks, out of every other reach', () => {
    expect([GARDEN_ROCK.key, GARDEN_ROCK.label, GARDEN_ROCK.prompt]).toEqual([
      'garden_rock',
      'Rock',
      'Take Rock',
    ]);
    expect([GARDEN_ROCK.x, GARDEN_ROCK.y, GARDEN_ROCK.w, GARDEN_ROCK.h]).toEqual([
      224, 480, 16, 16,
    ]);
    // Live only: WorldScene adds it until it is found.
    expect(GARDEN_ROOM.props).not.toContain(GARDEN_ROCK);
    const rock = rectOf(GARDEN_ROCK);
    for (const wall of GARDEN_ROOM.walls) expect(overlaps(rock, wall)).toBe(false);
    for (const piece of GARDEN_ROOM.furniture)
      expect(overlaps(rock, piece), piece.sheet.key).toBe(false);
    // Its reach, as the 3D body has it, from any stance.
    const reach = INTERACT_RANGE + BODY_HALF;
    for (const { key, rect, spot } of doors) {
      expect(overlaps(rock, rect), key).toBe(false);
      expect(Math.hypot(spot.x - GARDEN_ROCK.x, spot.y - GARDEN_ROCK.y), key).toBeGreaterThan(
        reach,
      );
    }
    for (const walk of WALKS) {
      for (const [i, from] of walk.slice(0, -1).entries()) {
        const to = walk[i + 1];
        if (to === undefined) continue;
        expect(toSegment(GARDEN_ROCK, from, to)).toBeGreaterThan(reach);
      }
    }
    // No stance is in reach of both the rock and a source plant, so it never steals a plant's prompt.
    for (const plant of plants) {
      expect(
        Math.hypot(plant.x - GARDEN_ROCK.x, plant.y - GARDEN_ROCK.y),
        plant.key,
      ).toBeGreaterThan(2 * reach);
    }
    const live = [...GARDEN_ROOM.props, GARDEN_ROCK];
    expect(nearestInteractable({ x: 224, y: 470 }, live, BODY_HALF)?.key).toBe('garden_rock');
    for (const plant of plants) {
      const above = { x: plant.x, y: plant.y - 9 };
      expect(nearestInteractable(above, live, BODY_HALF)?.key).toBe(plant.key);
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
