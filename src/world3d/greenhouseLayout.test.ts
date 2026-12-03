import { describe, expect, it } from 'vitest';
import { GREENHOUSE_FLOOR } from '../sim/greenhouseFloor';
import { createNewGameState } from '../sim/state';
import { PLAYER_HALF, landing, wallDoor } from '../world/doors';
import {
  BASKET_EAST,
  BASKET_WEST,
  CLAY_POT_STACK,
  COMPOST_BAG,
  DRESSING,
  GLASS_PANE,
  GREENHOUSE_BOUNDS,
  GREENHOUSE_ROOM,
  THERMOMETER,
  CAN_AND_HOSE,
} from '../world/greenhouseRoom';
import { PLACEABLES, placementCheck } from '../world/placement';
import type { Furniture, Rect, Room } from '../world/shedRoom';
import { FURNITURE_MODELS, MODELLED_SHEETS, type FurnitureModel } from './furnitureModels';
import { BODY_HALF } from './move';

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The distance from a point to a rect, 0 inside it. */
function distance(p: { x: number; y: number }, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/** The distance from a point to the segment a..b. */
function toSegment(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const [vx, vy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

/** Whether the strip `half` either side of the segment a..b touches a rect, sampled across it. */
function stripTouches(
  r: Rect,
  a: { x: number; y: number },
  b: { x: number; y: number },
  half: number,
): boolean {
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

const BARE: Room = { ...GREENHOUSE_ROOM, furniture: [] };
const HUNG = [BASKET_WEST, BASKET_EAST, THERMOMETER];
const STANDING = [COMPOST_BAG, CLAY_POT_STACK, CAN_AND_HOSE];
/** The most a hung piece reaches out of its footprint, the band inside the glass, metres: none. */
const REACH = 0;

describe("the greenhouse's dressing", () => {
  const door = wallDoor(GREENHOUSE_ROOM, 'door_garden');
  const doorRect = { x: door.x - door.w / 2, y: door.y - door.h / 2, w: door.w, h: door.h };
  const ring = { x: doorRect.x - 16, y: doorRect.y - 16, w: doorRect.w + 32, h: doorRect.h + 32 };

  it('is a bag, a stack of pots, a can and hose, two baskets and a thermometer, and adds no wall', () => {
    expect(GREENHOUSE_ROOM.furniture).toEqual(DRESSING);
    expect(DRESSING).toEqual([
      COMPOST_BAG,
      CLAY_POT_STACK,
      CAN_AND_HOSE,
      BASKET_WEST,
      BASKET_EAST,
      THERMOMETER,
    ]);
    expect(GREENHOUSE_ROOM.walls).toHaveLength(4);
  });

  it('is not solid', () => {
    for (const piece of DRESSING) expect(piece.solid, piece.sheet.key).toBe(false);
  });

  it('keeps every piece off the floor, inside the glass band', () => {
    const outer = GREENHOUSE_BOUNDS;
    for (const piece of DRESSING) {
      const id = piece.sheet.key;
      expect(overlaps(piece, GREENHOUSE_FLOOR), id).toBe(false);
      expect(piece.x, id).toBeGreaterThanOrEqual(outer.x);
      expect(piece.y, id).toBeGreaterThanOrEqual(outer.y);
      expect(piece.x + piece.w, id).toBeLessThanOrEqual(outer.x + outer.w);
      expect(piece.y + piece.h, id).toBeLessThanOrEqual(outer.y + outer.h);
    }
  });

  it('keeps every piece inside the glass pane at the 3D band outer edge', () => {
    const o = GREENHOUSE_BOUNDS;
    for (const piece of DRESSING) {
      const id = piece.sheet.key;
      expect(piece.x, id).toBeGreaterThanOrEqual(o.x + GLASS_PANE);
      expect(piece.y, id).toBeGreaterThanOrEqual(o.y + GLASS_PANE);
      expect(piece.x + piece.w, id).toBeLessThanOrEqual(o.x + o.w - GLASS_PANE);
      expect(piece.y + piece.h, id).toBeLessThanOrEqual(o.y + o.h - GLASS_PANE);
    }
  });

  it('leaves every placeable spot as an empty house has it, the band and the floor alike', () => {
    const state = createNewGameState();
    const player = { x: 240, y: 174 };
    const outer = GREENHOUSE_BOUNDS;
    let ok = 0;
    for (const kind of Object.keys(PLACEABLES) as (keyof typeof PLACEABLES)[]) {
      for (let x = outer.x; x < outer.x + outer.w; x += 16) {
        for (let y = outer.y; y < outer.y + outer.h; y += 16) {
          const dressed = placementCheck(GREENHOUSE_ROOM, state, kind, x, y, player);
          expect(dressed, `${kind} at ${String(x)},${String(y)}`).toBe(
            placementCheck(BARE, state, kind, x, y, player),
          );
          if (dressed === 'ok') ok += 1;
        }
      }
    }
    expect(ok).toBeGreaterThan(0);
  });

  it('keeps every piece off the door, its clearance ring, its landing and the walk in from it', () => {
    const spot = landing(GREENHOUSE_ROOM, door);
    const start = GREENHOUSE_ROOM.playerStart;
    for (const piece of DRESSING) {
      const id = piece.sheet.key;
      expect(overlaps(piece, doorRect), id).toBe(false);
      expect(overlaps(piece, ring), id).toBe(false);
      expect(distance(spot, piece), id).toBeGreaterThan(PLAYER_HALF);
      expect(stripTouches(piece, spot, start, BODY_HALF), id).toBe(false);
    }
  });

  it('keeps the pieces off one another', () => {
    for (const [i, a] of DRESSING.entries()) {
      for (const b of DRESSING.slice(i + 1)) {
        expect(overlaps(a, b), `${a.sheet.key} on ${b.sheet.key}`).toBe(false);
      }
    }
  });

  it('stands the bag, the pots and the can and hose on the floor within their footprints', () => {
    for (const piece of STANDING) {
      const { size, parts } = modelOf(piece);
      expect(Math.min(...parts.map((p) => p.z0)), piece.sheet.key).toBe(0);
      for (const p of parts) {
        expect(Math.min(-p.x0, p.x1), piece.sheet.key).toBeLessThanOrEqual(size.w / 2 + 1e-9);
        expect(Math.max(-p.x0, p.x1), piece.sheet.key).toBeLessThanOrEqual(size.w / 2 + 1e-9);
        expect(Math.max(-p.y0, p.y1), piece.sheet.key).toBeLessThanOrEqual(size.d / 2 + 1e-9);
      }
    }
  });

  it('hangs the baskets and the thermometer 1.35 m or more up, within the band inside the glass', () => {
    for (const piece of HUNG) {
      const { size, parts } = modelOf(piece);
      let reach = 0;
      for (const p of parts) {
        expect(p.z0, piece.sheet.key).toBeGreaterThanOrEqual(1.35);
        reach = Math.max(
          reach,
          -p.x0 - size.w / 2,
          p.x1 - size.w / 2,
          -p.y0 - size.d / 2,
          p.y1 - size.d / 2,
        );
      }
      expect(reach, piece.sheet.key).toBeLessThanOrEqual(REACH + 1e-9);
    }
  });
});
