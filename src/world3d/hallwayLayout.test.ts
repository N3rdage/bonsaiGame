import { describe, expect, it } from 'vitest';
import { PLAYER_HALF, landing, wallDoor } from '../world/doors';
import {
  BOOT_TRAY,
  COAT_RACK,
  HALLWAY_ROOM,
  HALL_TABLE,
  RUNNER,
  UMBRELLA_STAND,
} from '../world/hallwayRoom';
import { insideWalls, type Furniture, type Rect } from '../world/shedRoom';
import { BODY_HALF } from './move';

const DRESSING: readonly Furniture[] = [COAT_RACK, BOOT_TRAY, UMBRELLA_STAND];

const doors = ['door_lounge', 'door_front', 'door_study'] as const;

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The distance from a point to a rect, 0 inside it. */
function distance(p: { x: number; y: number }, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

describe("the hallway's dressing", () => {
  const floor = insideWalls(HALLWAY_ROOM);

  it('adds a coat rack, a boot tray and an umbrella stand to the runner and the console table', () => {
    expect(HALLWAY_ROOM.furniture).toEqual([RUNNER, HALL_TABLE, ...DRESSING]);
  });

  it('is not solid: the rect is the footprint, but the pieces add no wall', () => {
    for (const piece of DRESSING) expect(piece.solid, piece.sheet.key).toBe(false);
    expect(HALLWAY_ROOM.walls).toHaveLength(4);
  });

  it('stands every piece on the floor against the top wall, the coat rack in its west corner', () => {
    for (const piece of DRESSING) {
      expect(piece.y, piece.sheet.key).toBe(floor.y);
      expect(piece.x, piece.sheet.key).toBeGreaterThanOrEqual(floor.x);
      expect(piece.x + piece.w, piece.sheet.key).toBeLessThanOrEqual(floor.x + floor.w);
      expect(HALLWAY_ROOM.walls.some((wall) => wall.y + wall.h === piece.y)).toBe(true);
    }
    expect(COAT_RACK.x - floor.x).toBeLessThanOrEqual(2);
  });

  it('keeps every piece off each door, its landing and the line down from it', () => {
    for (const key of doors) {
      const door = wallDoor(HALLWAY_ROOM, key);
      const doorRect = { x: door.x - door.w / 2, y: door.y - door.h / 2, w: door.w, h: door.h };
      const spot = landing(HALLWAY_ROOM, door);
      const lane = { x: spot.x - BODY_HALF, y: floor.y, w: 2 * BODY_HALF, h: floor.h };
      for (const piece of DRESSING) {
        const id = `${piece.sheet.key} at the ${key}`;
        expect(overlaps(piece, doorRect), id).toBe(false);
        expect(distance(spot, piece), id).toBeGreaterThan(PLAYER_HALF);
        if (key === 'door_front') expect(overlaps(piece, lane), id).toBe(false);
      }
    }
  });

  it('keeps every piece off the walk along the row between the lounge and study doors', () => {
    const lounge = wallDoor(HALLWAY_ROOM, 'door_lounge');
    const study = wallDoor(HALLWAY_ROOM, 'door_study');
    expect(lounge.y).toBe(study.y);
    const walk = {
      x: floor.x,
      y: lounge.y - BODY_HALF,
      w: floor.w,
      h: 2 * BODY_HALF,
    };
    for (const piece of DRESSING) {
      expect(overlaps(piece, walk), piece.sheet.key).toBe(false);
    }
  });

  it('keeps the pieces off the runner and the console table', () => {
    for (const piece of DRESSING) {
      for (const other of [RUNNER, HALL_TABLE]) {
        expect(overlaps(piece, other), `${piece.sheet.key} on ${other.sheet.key}`).toBe(false);
      }
    }
  });

  it('keeps the pieces off one another, the front door between the boot tray and the umbrella stand', () => {
    const front = wallDoor(HALLWAY_ROOM, 'door_front');
    expect(BOOT_TRAY.x + BOOT_TRAY.w).toBeLessThan(front.x - front.w / 2);
    expect(UMBRELLA_STAND.x).toBeGreaterThan(front.x + front.w / 2);
    for (const [i, a] of DRESSING.entries()) {
      for (const b of DRESSING.slice(i + 1)) {
        expect(overlaps(a, b), `${a.sheet.key} on ${b.sheet.key}`).toBe(false);
      }
    }
  });
});
