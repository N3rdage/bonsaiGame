import { describe, expect, it } from 'vitest';
import { PLAYER_HALF, landing, wallDoor } from '../world/doors';
import { BED, BEDROOM_ROOM, WAKE_SPOT, bedTargets } from '../world/bedroomRoom';
import { nearestInteractable } from '../world/interactables';
import { LOUNGE_ROOM } from '../world/loungeRoom';
import { hitsWall, insideWalls, type Furniture, type Rect, type Room } from '../world/shedRoom';
import { BODY_HALF } from './move';
import { bodyRoom, bodyTargets } from './solids';
import { crowded } from './tap';
import { PACK_MODELS } from './packModels';
import { furniturePieces } from './furniture';

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The solid pieces and walls of a room, as the body meets them. */
const solidsOf = (room: Room): Rect[] => [...room.walls, ...room.furniture.filter((f) => f.solid)];

/** The row a player walks along from a side door's landing into the room, `BODY_HALF` either side, to `x`. */
function rowFrom(room: Room, key: string, x: number): Rect {
  const door = wallDoor(room, key);
  const spot = landing(room, door);
  const [x0, x1] = [Math.min(spot.x, x), Math.max(spot.x, x)];
  return { x: x0 - BODY_HALF, y: spot.y - BODY_HALF, w: x1 - x0 + 2 * BODY_HALF, h: 2 * BODY_HALF };
}

describe("the bedroom's layout", () => {
  const floor = insideWalls(BEDROOM_ROOM);

  it('is 3.5 x 4.5 m of floor with one window in the west wall and one door, in the east wall', () => {
    expect([floor.w / 32, floor.h / 32]).toEqual([3.5, 4.5]);
    expect(BEDROOM_ROOM.windows).toEqual([{ wall: 'W', x: 144, w: 32 }]);
    const doors = BEDROOM_ROOM.props.filter((p) => p.wall !== undefined);
    expect(doors.map((d) => [d.key, d.wall])).toEqual([['door_lounge', 'E']]);
  });

  it.each([
    [BEDROOM_ROOM, 'door_lounge'],
    [LOUNGE_ROOM, 'door_bedroom'],
  ] as const)("keeps %s's %s landing on open floor", (room, key) => {
    const spot = landing(room, wallDoor(room, key));
    const body = { x: spot.x - PLAYER_HALF, y: spot.y - PLAYER_HALF, w: 2 * PLAYER_HALF, h: 24 };
    expect(solidsOf(room).some((rect) => overlaps(rect, body))).toBe(false);
    expect(crowded(bodyRoom(room), spot.x, spot.y, BODY_HALF)).toBe(false);
    expect(hitsWall(bodyRoom(room), spot.x, spot.y)).toBe(false);
  });

  it("keeps the walk in from the lounge door's landing clear across the lounge's west end and the bedroom's east half", () => {
    const west = rowFrom(LOUNGE_ROOM, 'door_bedroom', 240);
    expect(solidsOf(LOUNGE_ROOM).some((rect) => overlaps(rect, west))).toBe(false);
    const east = rowFrom(BEDROOM_ROOM, 'door_lounge', BED.x + BED.w + BODY_HALF);
    expect(solidsOf(BEDROOM_ROOM).some((rect) => overlaps(rect, east))).toBe(false);
  });

  it('starts the player on open floor', () => {
    const { x, y } = BEDROOM_ROOM.playerStart;
    expect(crowded(bodyRoom(BEDROOM_ROOM), x, y, BODY_HALF)).toBe(false);
  });

  it('stands every solid against a wall band, on the floor, where it is drawn', () => {
    expect(BEDROOM_ROOM.furniture.length).toBeGreaterThanOrEqual(4);
    for (const piece of BEDROOM_ROOM.furniture) {
      const key = piece.sheet.key;
      expect(piece.solid, key).toBe(true);
      expect(piece.x >= floor.x && piece.x + piece.w <= floor.x + floor.w, key).toBe(true);
      expect(piece.y >= floor.y && piece.y + piece.h <= floor.y + floor.h, key).toBe(true);
      const touching = BEDROOM_ROOM.walls.some(
        (wall) =>
          wall !== piece &&
          overlaps({ x: piece.x - 1, y: piece.y - 1, w: piece.w + 2, h: piece.h + 2 }, wall),
      );
      expect(touching, key).toBe(true);
      // The collision rect is the drawn footprint.
      expect(BEDROOM_ROOM.walls, key).toContainEqual({
        x: piece.x,
        y: piece.y,
        w: piece.w,
        h: piece.h,
      });
    }
  });

  it('draws every piece at its footprint in metres, the bed 1.5 x 2.0 m and 0.5 m high with its head on the top wall', () => {
    const bed = furniturePieces(BEDROOM_ROOM).find((p) => p.kind === 'bed');
    expect(bed).toBeDefined();
    expect([bed?.w, bed?.d]).toEqual([1.5, 2]);
    expect(PACK_MODELS.bed.size.h).toBeGreaterThan(0.45);
    expect(PACK_MODELS.bed.size.h).toBeLessThan(0.55);
    expect(BED.y).toBe(floor.y);
  });

  it('leaves the bed open floor along its east side and at its foot', () => {
    // Beside the bed, below the bedside table (y 64..80).
    const beside: Rect = { x: BED.x + BED.w, y: BED.y + 16, w: 2 * BODY_HALF, h: BED.h - 16 };
    const foot: Rect = { x: BED.x, y: BED.y + BED.h, w: BED.w, h: 2 * BODY_HALF };
    const others = BEDROOM_ROOM.furniture.filter((f: Furniture) => f !== BED);
    for (const open of [beside, foot]) {
      expect(solidsOf(BEDROOM_ROOM).some((rect) => overlaps(rect, open))).toBe(false);
      expect(others.some((f) => overlaps(f, open))).toBe(false);
    }
    expect(beside.x + beside.w).toBeLessThanOrEqual(floor.x + floor.w);
  });
});

describe("the bedroom's wake spot and bed", () => {
  it('is on open floor for the body, beside the bed on its east side, facing east', () => {
    const { x, y, facing } = WAKE_SPOT;
    expect(crowded(bodyRoom(BEDROOM_ROOM), x, y, BODY_HALF)).toBe(false);
    const body: Rect = { x: x - BODY_HALF, y: y - BODY_HALF, w: 2 * BODY_HALF, h: 2 * BODY_HALF };
    expect(solidsOf(BEDROOM_ROOM).some((rect) => overlaps(rect, body))).toBe(false);
    expect(x - BODY_HALF).toBeGreaterThanOrEqual(BED.x + BED.w);
    // Beside the bed's pillow half, never level with its foot.
    expect(y).toBeGreaterThan(BED.y);
    expect(y).toBeLessThan(BED.y + BED.h / 2);
    expect(facing).toBe('right');
  });

  it('offers the bed as a Sleep target reached from its edge', () => {
    expect(bedTargets('lounge')).toEqual([]);
    const targets = bedTargets('bedroom');
    expect(targets.map((t) => [t.key, t.prompt, t.edge])).toEqual([['bed_sleep', 'Sleep', BED]]);
    const near = nearestInteractable(
      { x: WAKE_SPOT.x, y: WAKE_SPOT.y },
      bodyTargets(BEDROOM_ROOM, [...BEDROOM_ROOM.props, ...targets]),
      BODY_HALF,
    );
    expect(near?.key).toBe('bed_sleep');
  });
});
