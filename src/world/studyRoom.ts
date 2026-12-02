/**
 * The study, as pure data: new content (the prototype had no interiors), plan
 * B3's 4.5 x 4.5 m study (docs/site-plan/README.md), an indoor display room
 * east of the hallway. An inset ring of solid walls on the shed's canvas round
 * a 9 x 9 tile floor, one window in its top wall, a door to the hallway in the
 * left wall 1 m from its north end, glazed double doors out to the garden in
 * the bottom wall, and a desk and a low bookcase against the top wall, each
 * carrying a display spot, dressed with a rug, a desk chair, a reading lamp, a
 * waste-paper basket and a box of seed catalogues, none of which stops the player.
 */

import { SHEETS, type Sheet } from './assets';
import {
  SHED_ROOM,
  displaySpot,
  fromPrototype,
  furnitureWalls,
  ringWalls,
  type Furniture,
  type Rect,
  type Room,
} from './shedRoom';

/** The 144x144 floor (4.5 x 4.5 m), x 160..304 and y 64..208, grown by the 16 px wall band. */
export const STUDY_BOUNDS: Rect = { x: 144, y: 48, w: 176, h: 176 };

/**
 * The desk, 1.0 x 0.5 m and 0.75 m high, in the top-left corner against both
 * walls: its top face is its sprite's y 48..64.
 */
export const DESK: Furniture = {
  sheet: SHEETS.desk,
  x: 160,
  y: 64,
  w: 32,
  h: 16,
  solid: true,
  sorted: true,
  stands: { height: 16 },
};

/**
 * The low bookcase, three bays 1.5 x 0.5 m and 0.6 m high, in the top-right
 * corner against both walls: its top face is its sprite's y 52..68.
 */
export const BOOKSHELF: Furniture = {
  sheet: SHEETS.bookshelf,
  x: 256,
  y: 64,
  w: 48,
  h: 16,
  solid: true,
  sorted: true,
  stands: { height: 12 },
};

/**
 * A piece of the study's dressing standing on the floor: its rect is its footprint, its
 * sheet's frame `height` px taller. Not solid, so a saved player or tree is never stranded in it.
 */
function dressing(
  sheet: Sheet,
  x: number,
  y: number,
  w: number,
  h: number,
  height: number,
): Furniture {
  return { sheet, x, y, w, h, solid: false, sorted: true, stands: { height } };
}

/**
 * The rug, 1.6 x 1.1 m, flat on the parquet in the room's east half, between the
 * bookcase and the walk from the hallway door to the garden doors: its sheet is its rect.
 */
export const STUDY_RUG: Furniture = {
  sheet: SHEETS.studyRug,
  x: 240,
  y: 104,
  w: 52,
  h: 36,
  solid: false,
  flat: true,
};

/** The desk chair, 0.375 m square and 0.89 m tall, pulled out beside the desk's east end, clear of the desk's display spot's reach. */
export const DESK_CHAIR: Furniture = dressing(SHEETS.deskChair, 208, 66, 12, 12, 19);

/** The waste-paper basket, 0.25 m across and 0.33 m tall, against the top wall under the window. */
export const WASTE_BASKET: Furniture = dressing(SHEETS.wasteBasket, 226, 64, 8, 8, 7);

/** The reading lamp, 0.25 m across and 1.41 m tall, against the top wall between the window and the bookcase. */
export const READING_LAMP: Furniture = dressing(SHEETS.readingLamp, 244, 64, 8, 8, 30);

/** A box of seed catalogues with a stack of them on top, 0.44 x 0.31 m and 0.23 m tall, against the left wall in the south-west corner. */
export const CATALOGUE_BOX: Furniture = dressing(SHEETS.catalogueBox, 160, 190, 14, 10, 5);

const FURNITURE = [DESK, BOOKSHELF];
export const DRESSING: readonly Furniture[] = [
  STUDY_RUG,
  DESK_CHAIR,
  WASTE_BASKET,
  READING_LAMP,
  CATALOGUE_BOX,
];

export const STUDY_ROOM: Room = {
  key: 'study',
  width: fromPrototype(960),
  height: fromPrototype(540),
  bounds: STUDY_BOUNDS,
  // Between the desk and the bookcase.
  windows: [{ x: 208, w: 32 }],
  edgeMargin: SHED_ROOM.edgeMargin,
  // Where the hallway's study door lands, 26 px right of this room's door.
  playerStart: { x: 178, y: 96 },
  walls: [...ringWalls(STUDY_BOUNDS), ...furnitureWalls(FURNITURE)],
  furniture: [...FURNITURE, ...DRESSING],
  props: [
    // On the desk top, y 48..64, near its front edge: a walk straight up from
    // the hallway door's landing stops against the desk at (178, 81) on the
    // 1.25 px step grid, 11.2 px from the spot's centre (176, 70).
    displaySpot('pedestal_1', 'study_desk', DESK, 60),
    // On the bookcase's top, y 52..68, over its right-hand bay: a walk into
    // the right wall and up stops against it at (303, 81), 11 px from the
    // spot's centre (296, 72.5).
    displaySpot('pedestal_2', 'study_bookshelf', BOOKSHELF, 65, 288, 16),
    // Plan B3 row 8: the left wall's band 1 m from its north end, seen from the side, back to
    // beside the hallway's study door.
    {
      key: 'door_hallway',
      label: 'Door',
      prompt: 'To Hallway',
      x: 152,
      y: 96,
      w: 16,
      h: 16,
      wall: 'W',
      target: { room: 'hallway', door: 'door_study' },
      sheet: SHEETS.doorSideW,
    },
    // Plan B3 row 9: glazed double doors to the garden in the bottom wall's band, centred 2.25 m
    // along (x 232), 1.5 m (48 px, the tile grid's nearest to the plan's 1.6 m) wide. The garden's
    // study door lands straight above them.
    {
      key: 'door_garden',
      label: 'Door',
      prompt: 'To Garden',
      x: 232,
      y: 216,
      w: 48,
      h: 16,
      wall: 'S',
      target: { room: 'garden', door: 'door_study' },
      sheet: SHEETS.doorGlass,
    },
  ],
  // A deep wine-brown behind the ring, to suit the red parquet.
  floor: 0x2a1618,
};
