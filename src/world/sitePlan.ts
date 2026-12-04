/**
 * The site plan's numbers (docs/site-plan/README.md): every building and
 * garden as a rect in metres in the plan's frame, the house's north-west
 * corner at 0, 0, x east and y south. Pure data; the rooms and the gardens
 * keep their own pixel numbers, and sitePlan.test.ts pins how they agree.
 */

/** A rect in plan metres. */
export interface PlanRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const rect = (x0: number, y0: number, x1: number, y1: number): PlanRect => ({
  x: x0,
  y: y0,
  w: x1 - x0,
  h: y1 - y0,
});

export const SITE_PLAN = {
  /** The lounge and kitchen, one walkable room: an L whose footprint is `footprint`, with `solid` (the hallway's rect) cut out. */
  loungeKitchen: { footprint: rect(0, 0, 10.5, 4.5), solid: rect(7.5, 0, 10.5, 2) },
  hallway: rect(7.5, 0, 10.5, 2),
  kitchen: rect(7.5, 2, 10.5, 4.5),
  study: rect(10.5, 0, 15, 4.5),
  bedroom: rect(-3.5, 0, 0, 4.5),
  /** Closed: a building with no room. */
  garage: rect(-3.5, 4.5, 0, 9),
  shed: rect(0, 4.5, 9, 9),
  /** Freestanding in the back garden's lawn. */
  greenhouse: rect(10, 10.5, 15, 14),
  frontGarden: rect(-3.5, -4, 16.5, 0),
  backGarden: {
    bounds: rect(0, 0, 16.5, 17),
    passage: rect(15, 0, 16.5, 4.5),
    notch: rect(9, 4.5, 16.5, 9),
    lawn: rect(0, 9, 16.5, 17),
  },
} as const;
