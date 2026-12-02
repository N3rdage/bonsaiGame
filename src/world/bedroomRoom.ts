/**
 * The bedroom, as pure data and 3D only: new content, plan B3's garage converted in its front
 * half, 3.5 x 4.5 m (docs/site-plan/README.md), a private room west of the lounge. The study's
 * conventions: an inset ring of solid walls on the shed's canvas round a 7 x 9 tile floor, one
 * window in its west wall, and a side door in its east wall back to the
 * lounge. A double bed with its head on the top wall and its long east side open, a bedside
 * table, a floor lamp and a chest of drawers stand against the walls, the foot of the bed open.
 */

import { SHEETS } from './assets';
import type { Facing } from './player';
import {
  SHED_ROOM,
  fromPrototype,
  furnitureWalls,
  ringWalls,
  type Furniture,
  type Prop,
  type RoomKey,
  type Rect,
  type Room,
} from './shedRoom';

/** The 112x144 floor (3.5 x 4.5 m), x 160..272 and y 64..208, grown by the 16 px wall band. */
export const BEDROOM_BOUNDS: Rect = { x: 144, y: 48, w: 144, h: 176 };

/**
 * The double bed, 1.5 x 2.0 m and 0.5 m high, its head on the top wall in the north-west corner,
 * x 160..208 and y 64..128. Its east side (x 208..272) and its foot (y 128..208) are open floor,
 * where the sleeper wakes.
 */
export const BED: Furniture = {
  sheet: SHEETS.bedDouble,
  x: 160,
  y: 64,
  w: 48,
  h: 64,
  solid: true,
  sorted: true,
  stands: { height: 11 },
};

/** The bedside table, 0.5 m square and 0.47 m high, against the top wall beside the bed's head, x 208..224 and y 64..80. */
export const BEDSIDE_TABLE: Furniture = {
  sheet: SHEETS.bedsideTable,
  x: 208,
  y: 64,
  w: 16,
  h: 16,
  solid: true,
  sorted: true,
  stands: { height: 10 },
};

/** A floor lamp, 0.4375 m square and 1.5 m tall, in the top wall's east corner, x 258..272 and y 64..78. */
export const BEDROOM_LAMP: Furniture = {
  sheet: SHEETS.floorLamp,
  x: 258,
  y: 64,
  w: 14,
  h: 14,
  solid: true,
  sorted: true,
  stands: { height: 32 },
};

/** The chest of drawers, 1.0 x 0.5 m and 0.8 m high, along the bottom wall's west end facing north, x 176..208 and y 192..208. */
export const CHEST_OF_DRAWERS: Furniture = {
  sheet: SHEETS.chestOfDrawers,
  x: 176,
  y: 192,
  w: 32,
  h: 16,
  solid: true,
  sorted: true,
  stands: { height: 17 },
};

/**
 * Where the sleeper wakes: beside the bed on its open east side, 20 px from the bed's edge,
 * half way along its length, clear of the bedside table above and the lamp, facing east, out
 * into the room. Every sleep ends here.
 */
export const WAKE_SPOT: { readonly x: number; readonly y: number; readonly facing: Facing } = {
  x: 228,
  y: 104,
  facing: 'right',
};

/** The prompt the Interact button shows at the bed. */
export const BED_PROMPT = 'Sleep';

/**
 * The bed as an interactable at its centre, reached from its edge (the way a seat is,
 * world3d/seats.ts): Interact sleeps as Menu's Sleep does. A target beside the room's props, as the
 * seats are, so no door or placement rule sees it.
 */
export const BED_PROP: Prop = {
  key: 'bed_sleep',
  label: 'Bed',
  prompt: BED_PROMPT,
  x: BED.x + BED.w / 2,
  y: BED.y + BED.h / 2,
  w: BED.w,
  h: BED.h,
  edge: BED,
};

/** The bed's target in the bedroom; none in any other room. */
export function bedTargets(room: RoomKey): readonly Prop[] {
  return room === 'bedroom' ? [BED_PROP] : [];
}

const FURNITURE = [BED, BEDSIDE_TABLE, BEDROOM_LAMP, CHEST_OF_DRAWERS];

export const BEDROOM_ROOM: Room = {
  key: 'bedroom',
  width: fromPrototype(960),
  height: fromPrototype(540),
  bounds: BEDROOM_BOUNDS,
  // In the west wall, 1 m wide at y 144..176, clear of the bed and the chest of drawers; the top
  // wall is, outside, the garage face with its closed roller door.
  windows: [{ wall: 'W', x: 144, w: 32 }],
  edgeMargin: SHED_ROOM.edgeMargin,
  // Where the lounge's bedroom door lands, 26 px left of this room's door.
  playerStart: { x: 254, y: 192 },
  walls: [...ringWalls(BEDROOM_BOUNDS), ...furnitureWalls(FURNITURE)],
  furniture: FURNITURE,
  props: [
    // Plan B3's lounge W / bedroom E pair: the east wall's band 4 m from its north end, seen from
    // the side, back to beside the lounge's bedroom door.
    {
      key: 'door_lounge',
      label: 'Door',
      prompt: 'To Lounge',
      x: 280,
      y: 192,
      w: 16,
      h: 16,
      wall: 'E',
      target: { room: 'lounge', door: 'door_bedroom' },
      sheet: SHEETS.doorSideE,
    },
  ],
  // A dim blue-grey behind the ring, to suit the lounge's carpet.
  floor: 0x1e1c24,
};
