import { describe, expect, it } from 'vitest';
import { GREENHOUSE_FLOOR } from '../sim/greenhouseFloor';
import { GREENHOUSE, ROOMS } from '../world/gardenRoom';
import { GREENHOUSE_BOUNDS } from '../world/greenhouseRoom';
import { toBabylon } from './meshes';
import { metres, roomPlan3d } from './plan';
import { STAND_IN_OFFSET, nearSidePlane, openingHost, standIn } from './standIn';

/** The room's glass ring, metres: the floor's rect grown by the glass band. */
const glass = {
  x0: metres(GREENHOUSE_BOUNDS.x),
  x1: metres(GREENHOUSE_BOUNDS.x + GREENHOUSE_BOUNDS.w),
  y0: metres(GREENHOUSE_BOUNDS.y),
  y1: metres(GREENHOUSE_BOUNDS.y + GREENHOUSE_BOUNDS.h),
};

describe('the glass view masks on openings', () => {
  it('hang from the lintel, else the sill, of the opening', () => {
    const walls = [{ name: 'wall.1.0' }, { name: 'wall.1.sill.door_garden' }];
    expect(openingHost(walls, 'door_garden')).toBe('wall.1.sill.door_garden');
    expect(openingHost([...walls, { name: 'wall.1.lintel.door_garden' }], 'door_garden')).toBe(
      'wall.1.lintel.door_garden',
    );
    expect(openingHost(walls, 'window.0')).toBeUndefined();
  });

  it('find the greenhouse door under its lintel', () => {
    const plan = roomPlan3d(ROOMS.greenhouse);
    expect(plan.openings.map((o) => o.name)).toEqual(['door_garden']);
    expect(openingHost(plan.walls, 'door_garden')).toBe('wall.1.lintel.door_garden');
  });
});

describe('the greenhouse glass stand-in', () => {
  it('lays the garden greenhouse rect on the room floor', () => {
    expect(STAND_IN_OFFSET).toEqual({ x: -3, y: -7 });
    expect(GREENHOUSE.x + STAND_IN_OFFSET.x * 32).toBe(GREENHOUSE_FLOOR.x);
    expect(GREENHOUSE.y + STAND_IN_OFFSET.y * 32).toBe(GREENHOUSE_FLOOR.y);
    expect(GREENHOUSE.x + GREENHOUSE.w + STAND_IN_OFFSET.x * 32).toBe(
      GREENHOUSE_FLOOR.x + GREENHOUSE_FLOOR.w,
    );
    expect(GREENHOUSE.y + GREENHOUSE.h + STAND_IN_OFFSET.y * 32).toBe(
      GREENHOUSE_FLOOR.y + GREENHOUSE_FLOOR.h,
    );
  });

  it('has the buildings and the four fences, and no greenhouse', () => {
    const { slabs } = standIn();
    const names = slabs.map((s) => s.name);
    expect(names).toContain('house');
    expect(names).toContain('shed');
    expect(names.filter((n) => n.startsWith('fence.'))).toHaveLength(4);
    expect(slabs).toHaveLength(6);
  });

  it('has the three source plants as crowns on trunks', () => {
    const { plants } = standIn();
    expect(plants.map((p) => [p.name, p.crown])).toEqual([
      ['plant.source_juniper', 'cone'],
      ['plant.source_maple', 'sphere'],
      ['plant.source_pine', 'cone'],
    ]);
  });

  it('keeps every piece outside the glass ring', () => {
    const { slabs, plants } = standIn();
    for (const s of slabs) {
      const apart = s.x1 <= glass.x0 || s.x0 >= glass.x1 || s.y1 <= glass.y0 || s.y0 >= glass.y1;
      expect(apart, s.name).toBe(true);
    }
    for (const p of plants) {
      const apart =
        p.x + p.radius <= glass.x0 ||
        p.x - p.radius >= glass.x1 ||
        p.y + p.radius <= glass.y0 ||
        p.y - p.radius >= glass.y1;
      expect(apart, p.name).toBe(true);
    }
  });

  it('lays the lawn under the room floor, which the greenhouse stood on', () => {
    const { ground } = standIn();
    expect(ground.z1).toBeLessThan(0);
    expect(ground.x0).toBeLessThan(glass.x0);
    expect(ground.x1).toBeGreaterThan(glass.x1);
    expect(ground.y0).toBeLessThan(glass.y0);
    expect(ground.y1).toBeGreaterThan(glass.y1);
  });

  it('drops what stands on the camera side of the room, and keeps what is beyond it', () => {
    const kept = (plane: readonly number[], p: { x: number; y: number }): boolean => {
      const at = toBabylon({ x: p.x, y: p.y, z: 1 });
      const [a = 0, b = 0, c = 0, d = 0] = plane;
      return a * at.x + b * at.y + c * at.z + d <= 0;
    };
    const { slabs, sky } = standIn();
    const named = (name: string) => [...slabs, ...sky].find((s) => s.name === name);
    const middle = (s: { x0: number; x1: number; y0: number; y1: number } | undefined) => ({
      x: s ? (s.x0 + s.x1) / 2 : NaN,
      y: s ? (s.y0 + s.y1) / 2 : NaN,
    });
    const room = { x: (glass.x0 + glass.x1) / 2, y: (glass.y0 + glass.y1) / 2 };
    // Seen from the south, the sky's south slab is dropped and the house to the north is kept.
    const south = nearSidePlane(toBabylon({ x: room.x, y: room.y + 20, z: 10 }));
    expect(kept(south, middle(named('sky.S')))).toBe(false);
    expect(kept(south, middle(named('house')))).toBe(true);
    // Seen from the north, the house is dropped and the south sky kept.
    const north = nearSidePlane(toBabylon({ x: room.x, y: room.y - 20, z: 10 }));
    expect(kept(north, middle(named('house')))).toBe(false);
    expect(kept(north, middle(named('sky.S')))).toBe(true);
    // The glass ring itself is kept from either side.
    for (const plane of [south, north]) {
      expect(kept(plane, { x: glass.x0, y: glass.y0 })).toBe(true);
      expect(kept(plane, { x: glass.x1, y: glass.y1 })).toBe(true);
    }
  });

  it('stands a sky of four slabs outside the garden, taller than the house', () => {
    const { sky, ground, slabs } = standIn();
    expect(sky.map((s) => s.name)).toEqual(['sky.N', 'sky.E', 'sky.S', 'sky.W']);
    const house = slabs.find((s) => s.name === 'house');
    for (const s of sky) {
      expect(s.z1, s.name).toBeGreaterThan((house?.z1 ?? Infinity) * 2);
      const outside =
        s.x1 <= ground.x0 || s.x0 >= ground.x1 || s.y1 <= ground.y0 || s.y0 >= ground.y1;
      expect(outside, s.name).toBe(true);
    }
  });
});
