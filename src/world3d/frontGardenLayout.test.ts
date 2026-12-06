import { describe, expect, it } from 'vitest';
import { PLAYER_HALF, landing, wallDoor } from '../world/doors';
import {
  DOOR_PLANTER,
  DRESSING,
  FRONT_GARDEN_FURNITURE,
  FRONT_GARDEN_ROOM,
  HOUSE_FACE,
  LETTERBOX,
  PATH,
  DRIVE,
  SHOP_VEHICLE_KEY,
  WHEELIE_BIN,
  WINDOW_PLANTER,
} from '../world/frontGardenRoom';
import { INTERACT_RANGE } from '../world/interactables';
import { furnitureWalls, ringWalls, type Furniture, type Rect } from '../world/shedRoom';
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

describe("the front garden's dressing", () => {
  const room = FRONT_GARDEN_ROOM;
  const doors = ['door_house', 'gate'].map((key) => {
    const door = wallDoor(room, key);
    return { key, rect: rectOf(door), spot: landing(room, door) };
  });
  const spotOf = (key: string): Spot => {
    const found = doors.find((d) => d.key === key);
    if (found === undefined) throw new Error(key);
    return found.spot;
  };
  const bicycle = room.props.find((p) => p.key === SHOP_VEHICLE_KEY);
  /**
   * The walks the player takes: from the kerb down the path to the front door, across the open lawn
   * (the body's width keeps the straight line along the face off the pieces) from the front door to
   * the side gate, and from the drive across the lawn to the path.
   */
  const WALKS: readonly (readonly Spot[])[] = [
    [{ x: 336, y: 112 }, spotOf('door_house')],
    [spotOf('door_house'), { x: 336, y: 170 }, { x: 544, y: 170 }, spotOf('gate')],
    [{ x: 64, y: 150 }, { x: 336, y: 150 }, spotOf('door_house')],
  ];

  it('is two planters, a wheelie bin and a letterbox, none solid, adding no wall', () => {
    expect(room.furniture).toEqual([...FRONT_GARDEN_FURNITURE, ...DRESSING]);
    expect(DRESSING).toEqual([DOOR_PLANTER, WINDOW_PLANTER, WHEELIE_BIN, LETTERBOX]);
    for (const piece of DRESSING) expect(piece.solid, piece.sheet.key).toBe(false);
    expect(furnitureWalls(DRESSING)).toEqual([]);
    expect(room.walls).toEqual(ringWalls(room.bounds));
  });

  it('stands every piece on the open lawn or bed, never in a wall or on the paving', () => {
    for (const piece of DRESSING) {
      const id = piece.sheet.key;
      for (const wall of room.walls) expect(overlaps(piece, wall), id).toBe(false);
      expect(overlaps(piece, PATH), id).toBe(false);
      expect(overlaps(piece, DRIVE), id).toBe(false);
    }
  });

  it("stands the planters and the bin against the house's face, on the south band's edge", () => {
    for (const piece of [DOOR_PLANTER, WINDOW_PLANTER, WHEELIE_BIN]) {
      expect(piece.y + piece.h, piece.sheet.key).toBe(HOUSE_FACE.y);
      expect(piece.x).toBeGreaterThanOrEqual(HOUSE_FACE.x);
      expect(piece.x + piece.w).toBeLessThanOrEqual(HOUSE_FACE.x + HOUSE_FACE.w);
    }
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

  it('keeps every piece off the walks between the doors, the path and the drive', () => {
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

  it('keeps every piece off the bicycle and out of its reach', () => {
    expect(bicycle).toBeDefined();
    if (bicycle === undefined) return;
    for (const piece of DRESSING) {
      const id = piece.sheet.key;
      expect(overlaps(piece, rectOf(bicycle)), id).toBe(false);
      expect(distance(bicycle, piece), id).toBeGreaterThan(INTERACT_RANGE + PLAYER_HALF);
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
