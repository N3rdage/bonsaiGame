import { describe, expect, it } from 'vitest';
import { PLAYER_HALF, landing, wallDoor } from '../world/doors';
import { INTERACT_RANGE, nearestInteractable } from '../world/interactables';
import { SHED_ROOM, hitsWall, insideWalls, type Furniture, type Rect } from '../world/shedRoom';
import { BODY_HALF } from './move';
import { bodyRoom, bodyTargets } from './solids';
import { crowded, standingSpot } from './tap';

/** The solids the 3D body meets on the shed's floor: its walls past the ring, the benches' footprints. */
const solids = bodyRoom(SHED_ROOM).walls.slice(SHED_ROOM.walls.length);

/** The floor a piece of decor stands on: the bottom `foot` px of its frame. */
function footprint(piece: Furniture): Rect {
  const foot = piece.stands?.foot ?? piece.h;
  return { x: piece.x, y: piece.y + piece.h - foot, w: piece.w, h: foot };
}

/** The distance from a point to a rect, 0 inside it. */
function distance(p: { x: number; y: number }, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

describe("the shed's layout", () => {
  const doors = ['door', 'door_lounge'] as const;

  it.each(doors)('keeps every solid out of reach of the landing at the %s', (key) => {
    const spot = landing(SHED_ROOM, wallDoor(SHED_ROOM, key));
    const everything = [...solids, ...SHED_ROOM.furniture.filter((f) => f.solid)];
    expect(everything.length).toBeGreaterThan(0);
    for (const rect of everything) {
      expect(distance(spot, rect)).toBeGreaterThan(INTERACT_RANGE);
    }
    const body = { x: spot.x - PLAYER_HALF, y: spot.y - PLAYER_HALF, w: 2 * PLAYER_HALF, h: 24 };
    expect(solids.some((rect) => overlaps(rect, body))).toBe(false);
  });

  it('keeps the floor in front of each door clear down the line of the door', () => {
    for (const key of doors) {
      const door = wallDoor(SHED_ROOM, key);
      const column = { x: door.x - BODY_HALF, y: 64, w: 2 * BODY_HALF, h: 144 };
      expect(solids.some((rect) => overlaps(rect, column))).toBe(false);
      expect(SHED_ROOM.furniture.some((f) => f.solid && overlaps(f, column))).toBe(false);
    }
  });

  it('starts the player on open floor', () => {
    const { x, y } = SHED_ROOM.playerStart;
    expect(crowded(bodyRoom(SHED_ROOM), x, y, BODY_HALF)).toBe(false);
    expect(hitsWall(bodyRoom(SHED_ROOM), x, y)).toBe(false);
  });

  it('puts every piece of decor against a wall or in a corner, the middle of the floor open', () => {
    const middle = { x: 120, y: 96, w: 240, h: 96 };
    expect(SHED_ROOM.furniture).toHaveLength(8);
    for (const piece of SHED_ROOM.furniture) {
      const foot = footprint(piece);
      const touching = SHED_ROOM.walls.some((wall) =>
        overlaps({ x: foot.x - 1, y: foot.y - 1, w: foot.w + 2, h: foot.h + 2 }, wall),
      );
      expect(touching, piece.sheet.key).toBe(true);
      expect(overlaps(foot, middle), piece.sheet.key).toBe(false);
    }
  });

  it('hangs the tool rack on the back wall, clear of both doors and the window', () => {
    const rack = SHED_ROOM.furniture.find((f) => f.sheet.key === 'spr_tools');
    expect(rack).toBeDefined();
    if (rack === undefined) return;
    const foot = footprint(rack);
    const back = SHED_ROOM.walls[0];
    expect(back && foot.y - (back.y + back.h)).toBeLessThanOrEqual(1);
    expect(foot.w).toBeGreaterThanOrEqual(32);
    const [window] = SHED_ROOM.windows;
    expect(window && foot.x > window.x + window.w).toBe(true);
    const door = wallDoor(SHED_ROOM, 'door_lounge');
    expect(foot.x).toBeGreaterThan(door.x + door.w / 2 + PLAYER_HALF);
  });

  it('keeps the wall shelf off both doors', () => {
    const shelf = SHED_ROOM.furniture.find((f) => f.sheet.key === 'spr_shelf');
    expect(shelf).toBeDefined();
    if (shelf === undefined) return;
    for (const key of doors) {
      const door = wallDoor(SHED_ROOM, key);
      expect(Math.abs(shelf.x + shelf.w / 2 - door.x)).toBeGreaterThan(
        shelf.w / 2 + door.w / 2 + PLAYER_HALF,
      );
    }
  });

  it('stands every piece of decor on the floor, none of them over a door, its landing or the benches', () => {
    const floor = insideWalls(SHED_ROOM);
    const benches = SHED_ROOM.props.filter(
      (p) => p.key === 'workbench' || p.key === 'planting_table',
    );
    expect(benches).toHaveLength(2);
    for (const piece of SHED_ROOM.furniture) {
      const foot = footprint(piece);
      const key = piece.sheet.key;
      expect(foot.x >= floor.x && foot.x + foot.w <= floor.x + floor.w, key).toBe(true);
      expect(foot.y >= floor.y && foot.y + foot.h <= floor.y + floor.h, key).toBe(true);
      for (const door of doors) {
        const spot = landing(SHED_ROOM, wallDoor(SHED_ROOM, door));
        expect(distance(spot, foot), `${key} at the ${door}`).toBeGreaterThan(PLAYER_HALF);
        const column = { x: spot.x - BODY_HALF, y: 64, w: 2 * BODY_HALF, h: 144 };
        expect(overlaps(foot, column), `${key} in the ${door}'s column`).toBe(false);
      }
      for (const bench of benches) {
        const rect = { x: bench.x - bench.w / 2, y: bench.y - bench.h / 2, w: bench.w, h: bench.h };
        expect(overlaps(foot, rect), `${key} on the ${bench.key}`).toBe(false);
      }
    }
  });

  it('stands the storage unit on the west wall, solid exactly where it is drawn, with the lawnmower, wheelbarrow, hose reel and bucket against the other walls', () => {
    const wall = (key: string): Furniture | undefined =>
      SHED_ROOM.furniture.find((f) => f.sheet.key === key);
    const storage = wall('spr_storage');
    expect(storage?.solid).toBe(true);
    if (storage === undefined) return;
    expect(footprint(storage)).toEqual({ x: storage.x, y: storage.y, w: storage.w, h: storage.h });
    expect(storage.x).toBe(insideWalls(SHED_ROOM).x);
    expect(storage.h).toBeGreaterThanOrEqual(48);
    expect(SHED_ROOM.walls).toContainEqual({
      x: storage.x,
      y: storage.y,
      w: storage.w,
      h: storage.h,
    });
    const floor = insideWalls(SHED_ROOM);
    const south = floor.y + floor.h;
    for (const key of ['spr_lawnmower', 'spr_wheelbarrow']) {
      const piece = wall(key);
      expect(piece?.solid, key).toBe(false);
      expect(piece && piece.y + piece.h, key).toBe(south);
    }
    expect(wall('spr_hose_reel')?.solid).toBe(false);
    expect(wall('spr_bucket')?.solid).toBe(false);
  });

  it.each([
    ['workbench', 40, 'Make Pot'],
    ['planting_table', 32, 'Plant Cutting'],
  ] as const)(
    'makes the %s longer than %i px and still used from the floor in front',
    (key, old, prompt) => {
      const prop = SHED_ROOM.props.find((p) => p.key === key);
      expect(prop).toBeDefined();
      if (prop === undefined) return;
      expect(prop.w).toBeGreaterThan(old);
      expect(prop.h).toBe(20);
      expect(prompt).toBe(prop.prompt);
      const room = bodyRoom(SHED_ROOM);
      const rect = solids.find((r) => r.w === prop.w && Math.abs(r.x + r.w / 2 - prop.x) < 1);
      expect(rect).toBeDefined();
      if (rect === undefined) return;
      // Against the back wall, so the front is the way in.
      expect(rect.y).toBeCloseTo(64, 9);
      for (const fraction of [0.1, 0.5, 0.9]) {
        const spot = standingSpot(
          room,
          { x: rect.x + rect.w * fraction, y: rect.y + rect.h + 2 },
          BODY_HALF,
        );
        expect(crowded(room, spot.x, spot.y, BODY_HALF)).toBe(false);
        const near = nearestInteractable(spot, bodyTargets(SHED_ROOM, SHED_ROOM.props));
        expect(near?.key, `${key} at ${String(fraction)}`).toBe(key);
      }
    },
  );
});
