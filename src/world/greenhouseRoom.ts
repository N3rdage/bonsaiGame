/**
 * The greenhouse, as pure data: new content (the prototype had none), a glass
 * house off the garden, 6 x 4.5 m, the size of the garden's glass box (its
 * paved floor is 5 x 3.5 m, the glass band the rest). An inset ring on the shed's canvas round
 * its 10x7-tile paved floor (`GREENHOUSE_FLOOR`, shared with the save's
 * version 6 migration), drawn in Inked as the house rooms are (roomArt's
 * ROOM_STYLES): its back wall's glass face and its frame rails as caps. No
 * windows (the walls are the glass), and one door in the bottom wall's centre
 * back out to the garden, the garden's glazed leaf. The paved floor is the
 * player's alone (pedestals and floor shelves, placement.ts), so the house's
 * dressing as a working glass house, none of it solid, keeps to the 16 px glass
 * band round it. In 3D the glass is a thin pane at the band's outer edge
 * (`GLASS_PANE`), the paved floor runs to it, and the rest of the band is floor the player cannot walk on, so
 * each footprint is a band rect inside the pane: a bag of compost and a stack of
 * clay pots stand on it against the south glass either side of the door, with a
 * galvanised can beside a coiled hose west of it, two hanging baskets hang from
 * the north frame and a thermometer from the east glass's inner face, at 1.35 m
 * or more above the floor and within their footprints.
 */

import { GREENHOUSE_FLOOR } from '../sim/greenhouseFloor';
import { SHEETS, type Sheet } from './assets';
import {
  SHED_ROOM,
  WALL_BAND,
  fromPrototype,
  prop,
  ringWalls,
  type Furniture,
  type Rect,
  type Room,
} from './shedRoom';

/** The floor grown by the glass band each side: 192x144, x 144..336 and y 64..208, centred on the canvas's x 240. */
export const GREENHOUSE_BOUNDS: Rect = {
  x: GREENHOUSE_FLOOR.x - WALL_BAND,
  y: GREENHOUSE_FLOOR.y - WALL_BAND,
  w: GREENHOUSE_FLOOR.w + 2 * WALL_BAND,
  h: GREENHOUSE_FLOOR.h + 2 * WALL_BAND,
};

/**
 * A piece of the greenhouse's dressing in the glass band: its rect is its footprint in the band,
 * its sheet's frame `height` px taller. Not solid, so a saved player is never stranded in it.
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

/** The glass pane's depth in px, at the band's outer edge: the 3D plan draws the ring's walls this deep (plan.ts `GLASS_DEPTH`), and the dressing keeps inside it. */
export const GLASS_PANE = 2;

/** A 0.5 x 0.375 m bag of compost against the south glass, west of the door. */
export const COMPOST_BAG: Furniture = dressing(SHEETS.compostBag, 164, 194, 16, 12, 12);

/** A stack of four clay pots, 0.3125 m across, against the south glass, east of the door. */
export const CLAY_POT_STACK: Furniture = dressing(SHEETS.clayPotStack, 270, 196, 10, 10, 14);

/** A galvanised can beside a coiled hose, 0.625 m wide, against the south glass just west of the door's clearance ring. */
export const CAN_AND_HOSE: Furniture = dressing(
  SHEETS.canAndHose,
  196,
  192,
  20,
  WALL_BAND - GLASS_PANE,
  8,
);

/** Two hanging baskets on brackets from the north frame, inside the glass. */
export const BASKET_WEST: Furniture = dressing(
  SHEETS.hangingBasket,
  196,
  GREENHOUSE_BOUNDS.y + GLASS_PANE,
  8,
  WALL_BAND - GLASS_PANE,
  43,
);
export const BASKET_EAST: Furniture = dressing(
  SHEETS.hangingBasket,
  276,
  GREENHOUSE_BOUNDS.y + GLASS_PANE,
  8,
  WALL_BAND - GLASS_PANE,
  43,
);

/** A thermometer on the east glass's inner face, half way down. */
export const THERMOMETER: Furniture = dressing(
  SHEETS.thermometer,
  GREENHOUSE_FLOOR.x + GREENHOUSE_FLOOR.w,
  124,
  WALL_BAND - GLASS_PANE,
  4,
  38,
);

export const DRESSING: readonly Furniture[] = [
  COMPOST_BAG,
  CLAY_POT_STACK,
  CAN_AND_HOSE,
  BASKET_WEST,
  BASKET_EAST,
  THERMOMETER,
];

export const GREENHOUSE_ROOM: Room = {
  key: 'greenhouse',
  width: fromPrototype(960),
  height: fromPrototype(540),
  bounds: GREENHOUSE_BOUNDS,
  windows: [],
  edgeMargin: SHED_ROOM.edgeMargin,
  // Where the garden's greenhouse door lands, 26 px above this room's door.
  playerStart: { x: 240, y: 174 },
  walls: ringWalls(GREENHOUSE_BOUNDS),
  furniture: DRESSING,
  props: [
    // The bottom wall's band at its centre, 2.5 m along, prototype top-left (464, 384), back to
    // below the garden's greenhouse door. A walk straight down from the landing stops against the
    // wall at y 191.5 on the 1.25 px step grid, 8.5 px from the door's centre.
    {
      ...prop('door_garden', 'Door', 'To Garden', 464 + 16, 384 + 16, 16, 16),
      wall: 'S',
      target: { room: 'garden', door: 'door_greenhouse' },
      sheet: SHEETS.doorGlazed,
    },
  ],
  // A deep moss-grey behind the glass, to suit the grey paving.
  floor: 0x1c2420,
};
