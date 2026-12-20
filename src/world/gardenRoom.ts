/**
 * The back garden, as pure data, in plan B3's shape (docs/site-plan/README.md):
 * 1 m is 32 logical px and the house's north-west corner is (0, 0). Its
 * bounding box, x 0..16.5 m and y 0..17 m, is the room; the walkable ground
 * is the passage beside the study (x 15..16.5 m, y 0..4.5 m), the notch
 * beside the shed (x 9..16.5 m, y 4.5..9 m) and the lawn (y 9..17 m). The
 * house's and the shed's footprints fill the rest of the box and are solid;
 * the freestanding greenhouse stands in the lawn. Everything a door leads to
 * in the house and the outbuildings is a room of its own.
 *
 * The lawn's dressing, none of it solid (`DRESSING`): a rain butt on the
 * shed's south face by its west corner, a bench under the kitchen window on
 * the house's face, a birdbath by the east fence and a trio of terracotta
 * pots by the west fence. Each stands on the ground against a face the camera
 * sees whole or in the open lawn, clear of the doors and their landings, the
 * walks between them and the source plants' reach.
 *
 * Kept from archive/gamemaker/rooms/rm_garden_back: the fence ring the
 * controller built on entry (obj_game_controller/Other_4.gml), its tiles 16
 * logical px deep, the three source plants and the green background.
 */

import { getSpecies } from '../sim/species';
import { SHEETS } from './assets';
import type { SpeciesKey } from '../sim/types';
import { FRONT_GARDEN_ROOM } from './frontGardenRoom';
import { GREENHOUSE_ROOM } from './greenhouseRoom';
import { HALLWAY_ROOM } from './hallwayRoom';
import { LOUNGE_ROOM } from './loungeRoom';
import { BACK_WALL_FACE, WALL_CAP } from './roomArt';
import {
  SHED_EAST_WINDOW_CY,
  SHED_ROOM,
  SHED_WINDOW_CX,
  WALL_BAND,
  dressing,
  fromPrototype,
  furnitureWalls,
  ringWalls,
  type Furniture,
  type Prop,
  type Rect,
  type Room,
  type RoomKey,
} from './shedRoom';
import { BEDROOM_ROOM } from './bedroomRoom';
import { STUDY_ROOM } from './studyRoom';

/** Logical px per metre of the site plan: two 16 px tiles. */
const METRE = 32;

/** Plan B3's back garden bounding box, 16.5 x 17 m. */
const BOUNDS: Rect = { x: 0, y: 0, w: 16.5 * METRE, h: 17 * METRE };

/** The house (lounge, hallway and study), x 0..15 m, y 0..4.5 m: solid. */
export const HOUSE: Rect = { x: 0, y: 0, w: 15 * METRE, h: 4.5 * METRE };

/** The shed, x 0..9 m, y 4.5..9 m: solid. */
export const SHED: Rect = { x: 0, y: 4.5 * METRE, w: 9 * METRE, h: 4.5 * METRE };

/** The greenhouse standing in the lawn, x 9..15 m, y 10..14.5 m: a glass box, solid all round. */
export const GREENHOUSE: Rect = { x: 9 * METRE, y: 10 * METRE, w: 6 * METRE, h: 4.5 * METRE };

/**
 * A run of `sheet` tiled over `r` (roomArt's `furnitureRuns`), drawn over the
 * fence ring's bands where it covers them; `solid` joins it to the walls.
 */
const run = (sheet: Furniture['sheet'], r: Rect, solid = false): Furniture => ({
  sheet,
  ...r,
  solid,
});

/** A building's roof over its whole footprint, which stands as its 2.4 m walls do and casts their shadow. */
const roof = (sheet: Furniture['sheet'], r: Rect, solid = false): Furniture => ({
  ...run(sheet, r, solid),
  stands: { height: BACK_WALL_FACE },
});

/** A face the garden sees, BACK_WALL_FACE (2.4 m) tall, standing on the footprint's south edge from x `x0` to `x1`. */
const face = (sheet: Furniture['sheet'], r: Rect, x0: number, x1: number): Furniture =>
  run(sheet, { x: x0, y: r.y + r.h - BACK_WALL_FACE, w: x1 - x0, h: BACK_WALL_FACE });

/**
 * The room x of the kitchen window's centre in the house's back face: plan x
 * 9.75 m, the kitchen window of the lounge's south wall (its `window.2`)
 * seen from outside, east of the shed's corner.
 */
export const KITCHEN_WINDOW_CX = 9.75 * METRE;

/**
 * The kitchen window in the house's back face (B3 row W), drawn 40 x 24
 * centred on `KITCHEN_WINDOW_CX`, its sill 20 px (0.94 m) above the face's
 * foot, as the front face's windows.
 */
export const KITCHEN_WINDOW: Rect = {
  x: KITCHEN_WINDOW_CX - 20,
  y: HOUSE.h - 20 - 24,
  w: 40,
  h: 24,
};

export { SHED_WINDOW_CX };

/**
 * The shed's window in its south face along the lawn, drawn 40 x 24 centred on
 * `SHED_WINDOW_CX`, its sill 20 px (0.94 m) above the face's foot, as the
 * kitchen window.
 */
export const SHED_WINDOW: Rect = {
  x: SHED_WINDOW_CX - 20,
  y: SHED.y + SHED.h - 20 - 24,
  w: 40,
  h: 24,
};

export { SHED_EAST_WINDOW_CY };

/**
 * The shed's window in its east side along the notch: a band `WALL_BAND` deep
 * on the footprint's east edge, 40 px along y centred on `SHED_EAST_WINDOW_CY`,
 * as long as the south window is wide. The side is edge-on in the
 * three-quarter view, so only the 3D world shows the pane.
 */
export const SHED_EAST_WINDOW: Rect = {
  x: SHED.x + SHED.w - WALL_BAND,
  y: SHED_EAST_WINDOW_CY - 20,
  w: WALL_BAND,
  h: 40,
};

/**
 * The buildings seen from the garden, in Inked at the scale rule's heights
 * (art/inked/garden.mjs): each roof over its whole footprint, drawn first;
 * each face the garden sees 2.4 m (48 px) tall, standing on its footprint's
 * south edge over the roof's lower 32 px: the house's along the notch
 * (x 288..472) with the kitchen window in it, the shed's along the lawn (its
 * east window, in the side along the notch, is the 3D world's only), the
 * greenhouse's in the lawn. The house's east wall, along the passage, is
 * edge-on in the three-quarter view, so it shows only its 8 px cap on the
 * footprint's east edge, drawn after the face so it covers the face's last
 * 16 px tile's overhang (x 472..480); the greenhouse's north, east and west walls show
 * their frame rails on its edges. The house's and the shed's walls are their
 * footprints (GARDEN_ROOM.walls); the glass box is solid through its roof
 * run. Each roof stands for its building's footprint and casts the
 * building's shadow (`roof`). The garage, west of the shed, is out of sight.
 */
export const EXTERIORS: readonly Furniture[] = [
  roof(SHEETS.houseRoof, HOUSE),
  face(SHEETS.houseFace, HOUSE, SHED.w, HOUSE.w - WALL_CAP),
  run(SHEETS.houseCapV, { x: HOUSE.w - WALL_CAP, y: 0, w: WALL_CAP, h: HOUSE.h }),
  run(SHEETS.houseWindow, KITCHEN_WINDOW),
  roof(SHEETS.shedRoof, SHED),
  face(SHEETS.shedFace, SHED, 0, SHED.w),
  run(SHEETS.houseWindow, SHED_WINDOW),
  { ...run(SHEETS.houseWindow, SHED_EAST_WINDOW), side: 'E' },
  roof(SHEETS.greenhouseRoof, GREENHOUSE, true),
  run(SHEETS.greenhouseCap, { x: GREENHOUSE.x, y: GREENHOUSE.y, w: GREENHOUSE.w, h: WALL_CAP }),
  ...[GREENHOUSE.x, GREENHOUSE.x + GREENHOUSE.w - WALL_CAP].map((x) =>
    run(SHEETS.greenhouseCapV, {
      x,
      y: GREENHOUSE.y,
      w: WALL_CAP,
      h: GREENHOUSE.h - BACK_WALL_FACE,
    }),
  ),
  face(SHEETS.greenhouseFace, GREENHOUSE, GREENHOUSE.x, GREENHOUSE.x + GREENHOUSE.w),
];

/** A 0.4375 x 0.375 m rain butt on a stand against the shed's south face, by its west end. */
export const WATER_BUTT: Furniture = dressing(SHEETS.waterButt, 24, 288, 14, 12, 20);

/** A 1.25 m bench against the house's face, under the kitchen window. */
export const GARDEN_BENCH: Furniture = dressing(
  SHEETS.gardenBench,
  KITCHEN_WINDOW_CX - 20,
  146,
  40,
  12,
  18,
);

/** A stone birdbath on the lawn's east edge, by the fence, below the greenhouse's east end. */
export const BIRD_BATH: Furniture = dressing(SHEETS.birdBath, 488, 472, 14, 14, 18);

/** Three terracotta pots, the large one with a leafy plant and the small one in flower, on the lawn's west edge by the fence. */
export const TERRACOTTA_POTS: Furniture = dressing(SHEETS.terracottaPots, 20, 392, 28, 14, 12);

/** The lawn's dressing, drawn with the buildings' faces and the player. */
export const DRESSING: readonly Furniture[] = [
  WATER_BUTT,
  GARDEN_BENCH,
  BIRD_BATH,
  TERRACOTTA_POTS,
];

/**
 * obj_source_plant: its 48 px sprite's square, halved, centred at (x, y)
 * logical px, where the Inked plant (24 x 32) stands on its bottom edge;
 * prompt `Take Cutting`, labelled with the species. WorldScene shows
 * `sourcePlantPrompt` instead (Take Seeds in autumn).
 */
function sourcePlant(speciesKey: SpeciesKey, x: number, y: number): Prop {
  return {
    key: `source_${speciesKey}`,
    label: getSpecies(speciesKey).displayName,
    prompt: 'Take Cutting',
    x,
    y,
    w: fromPrototype(48),
    h: fromPrototype(48),
    speciesKey,
  };
}

/** A door's 16 px square centred at (x, y) logical px, in the face to its `wall` side. */
function door(
  key: string,
  prompt: string,
  x: number,
  y: number,
  rest: Pick<Prop, 'wall' | 'target' | 'sheet'>,
): Prop {
  return { key, label: 'Door', prompt, x, y, w: WALL_BAND, h: WALL_BAND, ...rest };
}

/** The row the source plants stand on, just clear of the south fence's band. */
const BED_Y = BOUNDS.h - WALL_BAND - 1.5 * WALL_BAND;

/**
 * The rock lying in the lawn (src/sim/gardenRock.ts), x 7 m and y 15 m: open
 * lawn between the source plants' bed and the greenhouse, 2.5 m east of the
 * pine and 2 m west of the greenhouse, south of the walk from the shed's door
 * to the greenhouse's, so it is in reach only from its own patch of grass. Its
 * footprint is a `WALL_BAND` (0.5 m) square, for placement to keep clear. It
 * is not in GARDEN_ROOM's props: WorldScene adds it to the garden's live room
 * until it has been found.
 */
export const GARDEN_ROCK: Prop = {
  key: 'garden_rock',
  label: 'Rock',
  prompt: 'Take Rock',
  x: 7 * METRE,
  y: 15 * METRE,
  w: WALL_BAND,
  h: WALL_BAND,
};

export const GARDEN_ROOM: Room = {
  key: 'garden',
  width: BOUNDS.w,
  height: BOUNDS.h,
  bounds: BOUNDS,
  windows: [],
  edgeMargin: SHED_ROOM.edgeMargin,
  // The garden is only entered through a door, which sets the spot; this is the shed door's landing.
  playerStart: { x: 144, y: 306 },
  walls: [...ringWalls(BOUNDS), HOUSE, SHED, ...furnitureWalls(EXTERIORS)],
  furniture: [...EXTERIORS, ...DRESSING],
  props: [
    // B3's bed along the south fence below the shed, one plant a metre from x 2.5 m.
    sourcePlant('juniper', 2.5 * METRE, BED_Y),
    sourcePlant('maple', 3.5 * METRE, BED_Y),
    sourcePlant('pine', 4.5 * METRE, BED_Y),
    // B3 row 13: in the shed's south face at x 4.5 m, back to just above the shed's door; the
    // shed's plank door front-on, seen from outside.
    door('door', 'Back to Shed', 4.5 * METRE, SHED.y + SHED.h - WALL_BAND / 2, {
      wall: 'N',
      target: { room: 'shed', door: 'door' },
      sheet: SHEETS.shedDoor,
    }),
    // B3 row 14: the study's glazed door in the house's back face on the notch's north edge, x 12.75 m.
    door('door_study', 'To Study', 12.75 * METRE, HOUSE.h - WALL_BAND / 2, {
      wall: 'N',
      target: { room: 'study', door: 'door_garden' },
      sheet: SHEETS.doorGlazed,
    }),
    // B3 row 15: in the greenhouse's south face, standing in the lawn at x 12 m.
    door(
      'door_greenhouse',
      'To Greenhouse',
      12 * METRE,
      GREENHOUSE.y + GREENHOUSE.h - WALL_BAND / 2,
      {
        wall: 'N',
        target: { room: 'greenhouse', door: 'door_garden' },
        sheet: SHEETS.doorGlazed,
      },
    ),
    // B3 row 12: the side gate in the passage's north fence, to the front garden's gate. The east
    // fence's band takes the passage's last 0.5 m, so it stands at 15.5 m, the middle of the
    // walkable metre, where the player lands clear of both the fence and the house.
    {
      ...door('gate', 'To Front Garden', 15.5 * METRE, WALL_BAND / 2, {
        wall: 'N',
        target: { room: 'frontGarden', door: 'gate' },
        sheet: SHEETS.gate,
      }),
      label: 'Gate',
    },
  ],
  // rm_garden_back's background colour 4281094192 is ABGR 0xff2c5030.
  floor: 0x30502c,
};

export const ROOMS: Record<RoomKey, Room> = {
  shed: SHED_ROOM,
  garden: GARDEN_ROOM,
  frontGarden: FRONT_GARDEN_ROOM,
  lounge: LOUNGE_ROOM,
  hallway: HALLWAY_ROOM,
  study: STUDY_ROOM,
  bedroom: BEDROOM_ROOM,
  greenhouse: GREENHOUSE_ROOM,
};
