import { describe, expect, it } from 'vitest';
import { GREENHOUSE, HOUSE, ROOMS, SHED } from './gardenRoom';
import { SITE_PLAN, type PlanRect } from './sitePlan';
import { WALL_BAND, insideWalls, type Rect, type Room, type RoomKey } from './shedRoom';

/** Logical px per metre of the site plan: two 16 px tiles. */
const METRE = 32;

interface Size {
  readonly w: number;
  readonly h: number;
}

/** A room's floor on the plan, metres: its bounds less the wall band each side; the greenhouse's glass band is part of its plan rect. */
const floorOf = (key: RoomKey): Size => {
  const band = key === 'greenhouse' ? 0 : WALL_BAND;
  const { w, h } = ROOMS[key].bounds;
  return { w: (w - 2 * band) / METRE, h: (h - 2 * band) / METRE };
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

describe('the site plan against the rooms', () => {
  it('has every room floor equal its plan rect', () => {
    for (const [key, plan] of FLOORS) expect(floorOf(key), key).toEqual(sizeOf(plan));
  });

  it("puts the shed's south door at the same distance along the wall inside and out", () => {
    const find = (room: Room) => {
      const found = room.props.find((p) => p.key === 'door');
      if (found === undefined) throw new Error(room.key);
      return found;
    };
    const inside = insideWalls(ROOMS.shed);
    const along = (find(ROOMS.shed).x - inside.x) / METRE;
    const outside = find(ROOMS.garden);
    expect(along).toBe(4.5);
    expect(outside.x / METRE).toBe(along);
    expect(outside.y + outside.h / 2).toBe(SHED.y + SHED.h);
    expect(SHED.y + SHED.h).toBe(SITE_PLAN.shed.y * METRE + SITE_PLAN.shed.h * METRE);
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
