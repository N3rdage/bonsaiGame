import { describe, expect, it } from 'vitest';
import { PLAYER_HALF, landing, wallDoor } from '../world/doors';
import { INTERACT_RANGE } from '../world/interactables';
import { insideWalls, type Rect } from '../world/shedRoom';
import {
  BOOKSHELF,
  CATALOGUE_BOX,
  DESK,
  DESK_CHAIR,
  DRESSING,
  READING_LAMP,
  STUDY_ROOM,
  STUDY_RUG,
  WASTE_BASKET,
} from '../world/studyRoom';
import { BODY_HALF } from './move';

const doors = ['door_hallway', 'door_garden'] as const;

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

describe("the study's dressing", () => {
  const floor = insideWalls(STUDY_ROOM);

  it('adds a rug, a desk chair, a basket, a reading lamp and a catalogue box to the desk and the bookcase', () => {
    expect(STUDY_ROOM.furniture).toEqual([DESK, BOOKSHELF, ...DRESSING]);
    expect(DRESSING).toEqual([STUDY_RUG, DESK_CHAIR, WASTE_BASKET, READING_LAMP, CATALOGUE_BOX]);
  });

  it('is not solid: the rect is the footprint, but the pieces add no wall', () => {
    for (const piece of DRESSING) expect(piece.solid, piece.sheet.key).toBe(false);
    expect(STUDY_ROOM.walls).toHaveLength(6);
  });

  it('stands every piece on the floor, the rug flat', () => {
    for (const piece of DRESSING) {
      expect(piece.x, piece.sheet.key).toBeGreaterThanOrEqual(floor.x);
      expect(piece.y, piece.sheet.key).toBeGreaterThanOrEqual(floor.y);
      expect(piece.x + piece.w, piece.sheet.key).toBeLessThanOrEqual(floor.x + floor.w);
      expect(piece.y + piece.h, piece.sheet.key).toBeLessThanOrEqual(floor.y + floor.h);
    }
    expect(STUDY_RUG.flat).toBe(true);
  });

  it('keeps every piece off each door, its landing, and the walk between the two landings', () => {
    const [from, to] = doors.map((key) => landing(STUDY_ROOM, wallDoor(STUDY_ROOM, key)));
    if (from === undefined || to === undefined) throw new Error('no landing');
    for (const key of doors) {
      const door = wallDoor(STUDY_ROOM, key);
      const doorRect = { x: door.x - door.w / 2, y: door.y - door.h / 2, w: door.w, h: door.h };
      const spot = landing(STUDY_ROOM, door);
      for (const piece of DRESSING) {
        const id = `${piece.sheet.key} at the ${key}`;
        expect(overlaps(piece, doorRect), id).toBe(false);
        expect(distance(spot, piece), id).toBeGreaterThan(PLAYER_HALF);
      }
    }
    for (const piece of DRESSING) {
      expect(stripTouches(piece, from, to, BODY_HALF), piece.sheet.key).toBe(false);
    }
  });

  it("keeps every piece out of the reach of the two display spots, the player's body counted", () => {
    const spots = STUDY_ROOM.props.filter((p) => p.pedestalKey !== undefined);
    expect(spots.map((p) => p.pedestalKey)).toEqual(['study_desk', 'study_bookshelf']);
    for (const spot of spots) {
      for (const piece of DRESSING) {
        const id = `${piece.sheet.key} at ${spot.pedestalKey ?? ''}`;
        expect(distance(spot, piece), id).toBeGreaterThan(INTERACT_RANGE + BODY_HALF);
      }
    }
  });

  it('keeps the pieces off the desk, the bookcase and one another', () => {
    for (const [i, a] of DRESSING.entries()) {
      for (const other of [DESK, BOOKSHELF]) {
        expect(overlaps(a, other), `${a.sheet.key} on ${other.sheet.key}`).toBe(false);
      }
      for (const b of DRESSING.slice(i + 1)) {
        expect(overlaps(a, b), `${a.sheet.key} on ${b.sheet.key}`).toBe(false);
      }
    }
  });
});
