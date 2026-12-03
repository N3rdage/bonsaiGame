import { describe, expect, it } from 'vitest';
import { GREENHOUSE_FLOOR } from '../sim/greenhouseFloor';
import { createNewGameState } from '../sim/state';
import { ROOMS } from '../world/gardenRoom';
import { GREENHOUSE_ROOM } from '../world/greenhouseRoom';
import { placedFurniture } from '../world/placement';
import type { Room } from '../world/shedRoom';
import { FURNITURE_MODELS } from './furnitureModels';
import { FLAT_THICKNESS, roomPlan3d, type Box, type RoomPlan3d } from './plan';

const EPSILON = 1e-6;

/** The extent of a drawn piece in the plan's frame, metres. */
type Extent = Pick<Box, 'x0' | 'x1' | 'y0' | 'y1' | 'z0' | 'z1'>;

/**
 * Where a box's model really draws: its parts' union, each part scaled and moved from the
 * model's own frame (middle of its size, on the floor) to the box, as the renderer's instance
 * matrix does. A box with no model is drawn as itself.
 */
function drawnExtent(box: Box): Extent {
  if (box.model === undefined) return box;
  const { size, parts } = FURNITURE_MODELS[box.model];
  const [cx, cy] = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
  const [sx, sy, sz] = [(box.x1 - box.x0) / size.w, (box.y1 - box.y0) / size.d, box.z1 / size.h];
  return {
    x0: cx + Math.min(...parts.map((p) => p.x0)) * sx,
    x1: cx + Math.max(...parts.map((p) => p.x1)) * sx,
    y0: cy + Math.min(...parts.map((p) => p.y0)) * sy,
    y1: cy + Math.max(...parts.map((p) => p.y1)) * sy,
    z0: Math.min(...parts.map((p) => p.z0)) * sz,
    z1: Math.max(...parts.map((p) => p.z1)) * sz,
  };
}

const inside = (a: Extent, b: Extent): boolean =>
  a.x0 < b.x1 - EPSILON &&
  a.x1 > b.x0 + EPSILON &&
  a.y0 < b.y1 - EPSILON &&
  a.y1 > b.y0 + EPSILON &&
  a.z0 < b.z1 - EPSILON &&
  a.z1 > b.z0 + EPSILON;

/**
 * A building's roof and face and the front garden's fence are not furniture in a wall: they are walls themselves, which the
 * garden's fence runs behind and under by design (the house, the shed).
 */
const BUILDING = /^furniture\.\d+\.spr_(\w+_(roof|face)|fence)(\.[\w.]+)?$/;

/** Every piece of furniture of the plan that stands (a model or a box above the floor, not a slab laid on it) that is drawn into one of its walls, as "piece in wall". */
function inWalls(plan: RoomPlan3d): string[] {
  const found: string[] = [];
  for (const piece of plan.furniture) {
    if (BUILDING.test(piece.name) || piece.z1 - piece.z0 <= FLAT_THICKNESS + EPSILON) continue;
    const drawn = drawnExtent(piece);
    for (const wall of plan.walls) {
      if (inside(drawn, wall)) found.push(`${piece.name} in ${wall.name}`);
    }
  }
  return found;
}

describe('furniture and walls in the 3D plan', () => {
  it('draws no piece of any room, as its model draws it, inside one of that room`s walls', () => {
    for (const [key, room] of Object.entries(ROOMS)) {
      expect(inWalls(roomPlan3d(room)), key).toEqual([]);
    }
  });

  it('draws the greenhouse`s dressing and its glass as separate things', () => {
    const plan = roomPlan3d(GREENHOUSE_ROOM);
    expect(plan.walls.length).toBeGreaterThan(0);
    expect(plan.furniture).toHaveLength(6);
    expect(inWalls(plan)).toEqual([]);
  });

  it('draws pedestals and floor shelves on every spot of the greenhouse floor clear of its glass', () => {
    const f = GREENHOUSE_FLOOR;
    let count = 0;
    for (const kind of ['pedestal', 'floor_shelf'] as const) {
      const wide = kind === 'pedestal' ? 16 : 32;
      for (let x = f.x; x + wide <= f.x + f.w; x += 16) {
        for (let y = f.y; y + 16 <= f.y + f.h; y += 16) {
          const state = createNewGameState();
          state.placed.push({ id: 1, kind, room: 'greenhouse', x, y });
          const room: Room = {
            ...GREENHOUSE_ROOM,
            furniture: [...GREENHOUSE_ROOM.furniture, ...placedFurniture(state, GREENHOUSE_ROOM)],
          };
          const plan = roomPlan3d(room);
          expect(plan.furniture, `${kind} at ${String(x)},${String(y)}`).toHaveLength(7);
          expect(inWalls(plan), `${kind} at ${String(x)},${String(y)}`).toEqual([]);
          count += 1;
        }
      }
    }
    expect(count).toBeGreaterThan(0);
  });
});
