import { describe, expect, it } from 'vitest';
import { GREENHOUSE, HOUSE, ROOMS, SHED } from './gardenRoom';
import { SITE_PLAN, type PlanRect } from './sitePlan';
import { WALL_BAND, type Rect, type RoomKey } from './shedRoom';

/** Logical px per metre of the site plan: two 16 px tiles. */
const METRE = 32;

interface Size {
  readonly w: number;
  readonly h: number;
}

/** A room's walkable floor, metres: its bounds less the wall band each side. */
const floorOf = (key: RoomKey): Size => {
  const { w, h } = ROOMS[key].bounds;
  return { w: (w - 2 * WALL_BAND) / METRE, h: (h - 2 * WALL_BAND) / METRE };
};

const sizeOf = (r: PlanRect | Rect, unit = 1): Size => ({ w: r.w / unit, h: r.h / unit });

/** Each room with a floor, and the plan rect that floor is. The lounge's is the lounge-kitchen's footprint. */
const FLOORS: readonly (readonly [RoomKey, PlanRect])[] = [
  ['lounge', SITE_PLAN.loungeKitchen.footprint],
  ['hallway', SITE_PLAN.hallway],
  ['study', SITE_PLAN.study],
  ['bedroom', SITE_PLAN.bedroom],
  ['shed', SITE_PLAN.shed],
  ['greenhouse', SITE_PLAN.greenhouse],
];

/** Today's floors that differ from the plan: the room's size in metres, and why. An entry fails the test once the room matches the plan. */
const FLOOR_DIFFERENCES: Partial<Record<RoomKey, { room: Size; reason: string }>> = {
  lounge: {
    room: { w: 10.5, h: 4.5 },
    reason: 'drawn 2 m wider than the plan footprint; #776 decides the house grows to match',
  },
  shed: {
    room: { w: 9, h: 4.5 },
    reason: 'the prototype shed room, 9 x 4.5 m, against the plan building; #783',
  },
};

describe('the site plan against the rooms', () => {
  it('has every room floor equal its plan rect, bar the listed differences', () => {
    for (const [key, plan] of FLOORS) {
      const known = FLOOR_DIFFERENCES[key];
      if (known === undefined) expect(floorOf(key), key).toEqual(sizeOf(plan));
      else {
        expect(floorOf(key), `${key}: ${known.reason}`).toEqual(known.room);
        expect(floorOf(key), `${key} now matches the plan: drop its entry`).not.toEqual(
          sizeOf(plan),
        );
      }
    }
  });

  it('has the kitchen and hallway fill the lounge-kitchen footprint beside the lounge', () => {
    const { footprint, solid } = SITE_PLAN.loungeKitchen;
    expect(solid).toEqual(SITE_PLAN.hallway);
    expect(SITE_PLAN.kitchen.x).toBe(solid.x);
    expect(SITE_PLAN.kitchen.y).toBe(solid.y + solid.h);
    expect(SITE_PLAN.kitchen.y + SITE_PLAN.kitchen.h).toBe(footprint.y + footprint.h);
  });

  it('draws the front garden and the back garden at their plan size', () => {
    expect(sizeOf(ROOMS.frontGarden.bounds, METRE)).toEqual(sizeOf(SITE_PLAN.frontGarden));
    const back = SITE_PLAN.backGarden;
    expect(sizeOf(ROOMS.garden.bounds, METRE)).toEqual(sizeOf(back.bounds));
    expect(Math.max(...[back.passage, back.notch, back.lawn].map((r) => r.x + r.w))).toBe(
      back.bounds.w,
    );
    expect(back.lawn.y + back.lawn.h).toBe(back.bounds.h);
  });

  it("draws the back garden's house, shed and greenhouse where the plan puts them", () => {
    const inMetres = (r: Rect): PlanRect => ({
      x: r.x / METRE,
      y: r.y / METRE,
      w: r.w / METRE,
      h: r.h / METRE,
    });
    const { study } = SITE_PLAN;
    expect(inMetres(HOUSE)).toEqual({ x: 0, y: 0, w: study.x + study.w, h: study.h });
    expect(inMetres(SHED)).toEqual(SITE_PLAN.shed);
    expect(inMetres(GREENHOUSE)).toEqual(SITE_PLAN.greenhouse);
  });
});
