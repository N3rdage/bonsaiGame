import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROOMS } from './gardenRoom';
import { SITE_PLAN, type PlanRect } from './sitePlan';
import { WALL_BAND, type RoomKey, type Wall } from './shedRoom';

/** Logical px per metre of the site plan: two 16 px tiles. */
const METRE = 32;

type Box = readonly [number, number, number, number];
type Point = readonly [number, number];

interface DrawnWindow {
  readonly at: Point;
  readonly width: number;
  readonly wall: Wall;
}

interface DrawnDoor {
  readonly at: Point;
  readonly wall: Wall;
  readonly rows: readonly [number, number];
}

/** art/sitePlan.json, the data art/sitePlan.mjs draws docs/site-plan/plan-b3-hallway-kitchen.png from. */
const DRAWING = JSON.parse(
  readFileSync(new URL('../../art/sitePlan.json', import.meta.url), 'utf8'),
) as {
  readonly rooms: readonly { readonly rect: Box }[];
  readonly areas: readonly { readonly kind: string; readonly rect: Box }[];
  readonly garden: { readonly rects: readonly Box[] };
  readonly windows: readonly DrawnWindow[];
  readonly doors: readonly DrawnDoor[];
};

const box = (r: PlanRect): Box => [r.x, r.y, r.x + r.w, r.y + r.h];
const sorted = (boxes: readonly Box[]): Box[] =>
  [...boxes].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);

const { loungeKitchen } = SITE_PLAN;
const LOUNGE_BOX: Box = [
  loungeKitchen.footprint.x,
  loungeKitchen.footprint.y,
  loungeKitchen.solid.x,
  loungeKitchen.footprint.y + loungeKitchen.footprint.h,
];

/** Each room with a floor on the plan, and the plan rect that floor is. */
const FLOORS: readonly (readonly [RoomKey, PlanRect])[] = [
  ['lounge', loungeKitchen.footprint],
  ['hallway', SITE_PLAN.hallway],
  ['study', SITE_PLAN.study],
  ['bedroom', SITE_PLAN.bedroom],
  ['shed', SITE_PLAN.shed],
  ['greenhouse', SITE_PLAN.greenhouse],
];

/** Whether a wall runs along x or along y: two rooms share a wall, so a window in it is drawn once. */
const orientation = (wall: Wall): 'x' | 'y' => (wall === 'N' || wall === 'S' ? 'x' : 'y');

/** Plan metres of a room position (px) along x or y, for a room whose floor is `floor`. */
const planOf = (key: RoomKey, floor: PlanRect, px: number, axis: 'x' | 'y'): number => {
  const { bounds } = ROOMS[key];
  const band = key === 'greenhouse' ? 0 : WALL_BAND;
  return axis === 'x'
    ? floor.x + (px - (bounds.x + band)) / METRE
    : floor.y + (px - (bounds.y + band)) / METRE;
};

describe('the site plan drawing agrees with SITE_PLAN', () => {
  it('draws the rooms as the plan rects', () => {
    expect(sorted(DRAWING.rooms.map((r) => r.rect))).toEqual(
      sorted([
        LOUNGE_BOX,
        box(SITE_PLAN.hallway),
        box(SITE_PLAN.kitchen),
        box(SITE_PLAN.study),
        box(SITE_PLAN.bedroom),
        box(SITE_PLAN.garage),
        box(SITE_PLAN.shed),
        box(SITE_PLAN.greenhouse),
      ]),
    );
  });

  it('draws the gardens as the plan rects', () => {
    const { passage, notch, lawn } = SITE_PLAN.backGarden;
    expect(sorted(DRAWING.garden.rects)).toEqual(sorted([box(passage), box(notch), box(lawn)]));
    const front = DRAWING.areas.find((a) => a.kind === 'garden');
    expect(front?.rect).toEqual(box(SITE_PLAN.frontGarden));
  });

  it('draws every window of every room where the room has it', () => {
    const expected = new Set<string>();
    for (const [key, floor] of FLOORS) {
      for (const w of ROOMS[key].windows) {
        const wall = w.wall ?? 'N';
        const along = (axis: 'x' | 'y') => planOf(key, floor, w.x + w.w / 2, axis);
        const at: Point =
          wall === 'N'
            ? [along('x'), floor.y]
            : wall === 'S'
              ? [along('x'), floor.y + floor.h]
              : wall === 'W'
                ? [floor.x, along('y')]
                : [floor.x + floor.w, along('y')];
        expected.add(JSON.stringify([at, w.w / METRE, orientation(wall)]));
      }
    }
    const drawn = new Set(
      DRAWING.windows.map((w) => JSON.stringify([w.at, w.width, orientation(w.wall)])),
    );
    expect(drawn).toEqual(expected);
  });

  it('draws every door of every room on the wall line, where the room has it', () => {
    for (const [key, floor] of FLOORS) {
      for (const prop of ROOMS[key].props) {
        if (prop.wall === undefined) continue;
        const across = prop.wall === 'N' || prop.wall === 'S';
        const along = planOf(key, floor, across ? prop.x : prop.y, across ? 'x' : 'y');
        const edges =
          prop.wall === 'N'
            ? [floor.y]
            : prop.wall === 'S'
              ? [floor.y + floor.h]
              : prop.wall === 'W'
                ? [floor.x, loungeKitchen.solid.x]
                : [floor.x + floor.w, loungeKitchen.solid.x];
        const drawn = DRAWING.doors.some(({ at, wall }) => {
          const [alongDrawn, edgeDrawn] = across ? at : [at[1], at[0]];
          return (wall === 'S') === across && alongDrawn === along && edges.includes(edgeDrawn);
        });
        expect(drawn, `${key}:${prop.key}`).toBe(true);
      }
    }
  });

  it('numbers every door row once, one to eighteen', () => {
    const rows = DRAWING.doors.flatMap((d) => d.rows).sort((a, b) => a - b);
    expect(rows).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
  });
});
