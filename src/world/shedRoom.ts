/**
 * The shed, the room a new game starts in, as pure data, and the shape every
 * room shares (the garden is in gardenRoom.ts, the front garden in
 * frontGardenRoom.ts, the lounge in loungeRoom.ts, the hallway in
 * hallwayRoom.ts, the study in studyRoom.ts, the greenhouse in greenhouseRoom.ts).
 *
 * Every prototype coordinate and distance halves (`fromPrototype`, prototype.ts).
 *
 * Positions are ported from archive/gamemaker/rooms/rm_shed/rm_shed.yy (the
 * instance list). The shed is the prototype's inset room: the controller built
 * its `obj_wall` ring on entry (obj_game_controller Other_4) at SHED_X0..SHED_Y1
 * (scr_settings), well inside the canvas, and the dark background frames it.
 */

import type { SpeciesKey } from '../sim/types';
import { SHEETS, sheetPxPerLogical, type Sheet } from './assets';
import { fromPrototype } from './prototype';

export { PROTOTYPE_SCALE, fromPrototype } from './prototype';

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The rooms the world can show; also the `location` of a tree on that room's floor. */
export type RoomKey =
  'shed' | 'garden' | 'frontGarden' | 'lounge' | 'hallway' | 'study' | 'bedroom' | 'greenhouse';

/**
 * The wall a door sits in, named for the side of the player it is on: N is
 * the top wall, or a building face above the player in the garden.
 */
export type Wall = 'N' | 'S' | 'E' | 'W';

/**
 * Where a door leads: the destination room and the key of the door there that
 * leads back, beside which the player lands (doors.ts `landing`).
 */
export interface DoorTarget {
  readonly room: RoomKey;
  readonly door: string;
}

export interface Prop {
  readonly key: string;
  readonly label: string;
  /** The prototype object's `prompt` (Create_0 of obj_workbench, obj_door, ...): what E does here. */
  readonly prompt: string;
  /** Centre of the prop's footprint, logical px. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /**
   * Display spots only: the prototype's `pedestal_key` (instance creation
   * code), as in `displayed:<pedestalKey>`. A spot is on a piece of furniture
   * (`displaySpot`) and draws nothing of its own.
   */
  readonly pedestalKey?: string;
  /** Doors only: the room and door E takes the player to. */
  readonly target?: DoorTarget;
  /** Doors only: the wall the door sits in. */
  readonly wall?: Wall;
  /** Doors only: the door's sprite when it is not the prototype's `spr_door` (the study's glazed doors and the garden's to them, the greenhouse's glazed leaf and the garden's to it, the side gate's two sides, the house's side-on doors between rooms, the shed's Inked doors). */
  readonly sheet?: Sheet;
  /** Garden source plants only (obj_source_plant's `species_key`): what a cutting is of. */
  readonly speciesKey?: SpeciesKey;
  /** Placed furniture's display spots only (placement.ts `placedProps`): the id of the item the spot is on. */
  readonly placedId?: number;
  /** The 3D world only, on its seats (seats.ts) and its solid model props (solids.ts `bodyTargets`): the footprint the reach is measured from (interactables.ts `Interactable.edge`). */
  readonly edge?: Rect;
}

/**
 * A window in one of the room's walls (the house rooms' are new content; the
 * shed's is the prototype's): from `x` for `w` logical px along the wall,
 * drawn on its face and not collision; the wall under it still stops the
 * player. `wall` names the side, `'N'` (the top wall) when absent; for `'E'`
 * and `'W'`, `x` and `w` run along the wall in room y px. Only the top wall's
 * windows are drawn on the 2D face layer; the 3D walls cut any side's.
 */
export interface RoomWindow {
  readonly x: number;
  readonly w: number;
  readonly wall?: 'N' | 'S' | 'E' | 'W';
}

/**
 * A piece of furniture (the house rooms', new content, or the shed's decor):
 * its sheet drawn from the rect's top-left, one frame the rect's size or a
 * tile repeated over it, drawn with the walls (roomArt's
 * `furnitureRuns`) unless it is `sorted`. A solid piece's rect joins the room's walls.
 */
export interface Furniture extends Rect {
  readonly sheet: Sheet;
  readonly solid: boolean;
  /**
   * What the piece stands on and how tall it is, so it casts a shadow on the
   * floor (world3d/plan.ts): `height` logical px (its front face, real
   * height x 21.33 px/m) on a footprint of the rect's bottom `foot` px (the
   * whole rect unless given; a piece whose rect is its whole drawn frame
   * stands on the frame's bottom). None for a piece that is `flat` or drawn on
   * another that casts (a wall's cap, a window, a building's face on the
   * footprint its roof stands for).
   */
  readonly stands?: { readonly height: number; readonly foot?: number };
  /**
   * Lies flat on the floor (a runner, the kitchen's tiles, the front garden's
   * road, drive, path and beds): drawn with the floor, under every
   * other piece.
   */
  readonly flat?: boolean;
  /**
   * Left out of the wall and floor runs (roomArt's `furnitureRuns`) and drawn
   * as its own piece standing on its footprint's bottom edge, so the player
   * walks behind and in front of it: the shed's floor clutter and the house
   * rooms' furniture, each an Inked sheet.
   */
  readonly sorted?: boolean;
  /**
   * A window set in its building's east or west side rather than its south
   * face: its rect lies along that side, `w` the side's depth and `h` the
   * window's span along y.
   */
  readonly side?: 'E' | 'W';
}

export interface Room {
  readonly key: RoomKey;
  /** The canvas the room is drawn on, logical px. */
  readonly width: number;
  readonly height: number;
  /** The outer edge of the wall ring, on the 16 px tile grid; the walls are `WALL_BAND` deep inside it. */
  readonly bounds: Rect;
  /** The windows in the top wall, left to right. */
  readonly windows: readonly RoomWindow[];
  /** The player is kept at least this far inside `bounds`. */
  readonly edgeMargin: number;
  readonly playerStart: { readonly x: number; readonly y: number };
  readonly walls: readonly Rect[];
  /** Drawn in order, after the walls and windows. */
  readonly furniture: readonly Furniture[];
  readonly props: readonly Prop[];
  /** Floor colour, from the room's background layer. */
  readonly floor: number;
}

/**
 * A piece of an outdoor room's dressing: its rect is its footprint on the
 * ground, its sheet's frame `height` px taller. Not solid, so a saved player
 * is never stranded in it.
 */
export function dressing(
  sheet: Furniture['sheet'],
  x: number,
  y: number,
  w: number,
  h: number,
  height: number,
): Furniture {
  return { sheet, x, y, w, h, solid: false, sorted: true, stands: { height } };
}

/** Other_4's ring is one row of 32 px tiles (`_tw`): each wall is a band that deep, so the player stops at the drawn tile. */
export const WALL_BAND = fromPrototype(32);

/**
 * Other_4's ring as collision bands just inside `bounds`: the top and bottom
 * rows across it and the left and right columns down it.
 */
export function ringWalls(bounds: Rect): Rect[] {
  const { x, y, w, h } = bounds;
  const band = WALL_BAND;
  return [
    { x, y, w, h: band },
    { x, y: y + h - band, w, h: band },
    { x, y, w: band, h },
    { x: x + w - band, y, w: band, h },
  ];
}

/** The solid pieces' rects, which a room adds to its `ringWalls`. */
export function furnitureWalls(furniture: readonly Furniture[]): Rect[] {
  return furniture.filter((f) => f.solid).map(({ x, y, w, h }) => ({ x, y, w, h }));
}

/**
 * A display spot (`Use Pedestal`, as obj_pedestal, unless `name` says what the piece is) on a piece of furniture:
 * its rect runs across `x`..`x + w` (the whole piece by default) from `top`,
 * where the displayed tree's pot stands, down to the piece's front edge. So
 * the tree stands on the rect's top edge as it stood on a pedestal's, the
 * rect's centre is the interact origin, and the label 15 px below it falls
 * just under the piece.
 */
export function displaySpot(
  key: string,
  pedestalKey: string,
  on: Rect,
  top: number,
  x = on.x,
  w = on.w,
  name = 'Pedestal',
): Prop {
  const h = on.y + on.h - top;
  return {
    key,
    label: name,
    prompt: `Use ${name}`,
    x: x + w / 2,
    y: top + h / 2,
    w,
    h,
    pedestalKey,
  };
}

/** The floor inside the ring's bands. */
export function insideWalls(room: Room): Rect {
  const { x, y, w, h } = room.bounds;
  return { x: x + WALL_BAND, y: y + WALL_BAND, w: w - 2 * WALL_BAND, h: h - 2 * WALL_BAND };
}

/** scr_settings: the top-left corners of the shed ring's corner tiles, (160, 96) and (768, 416). */
export const SHED_RING = {
  x0: fromPrototype(160),
  y0: fromPrototype(96),
  x1: fromPrototype(768),
  y1: fromPrototype(416),
} as const;

/** The shed ring's outer edge; each house room has its own. */
export const SHED_BOUNDS: Rect = {
  x: SHED_RING.x0,
  y: SHED_RING.y0,
  w: SHED_RING.x1 + WALL_BAND - SHED_RING.x0,
  h: SHED_RING.y1 + WALL_BAND - SHED_RING.y0,
};

const WIDTH = fromPrototype(960);
const HEIGHT = fromPrototype(540);

/** A prop centred on prototype (px, py), `w` x `h` logical px. */
export function prop(
  key: string,
  label: string,
  prompt: string,
  px: number,
  py: number,
  w: number,
  h: number,
): Prop {
  return { key, label, prompt, x: fromPrototype(px), y: fromPrototype(py), w, h };
}

/**
 * obj_game_controller Draw_0's decor: `sheet`'s one frame, its bottom-centre
 * origin (each sprite's `.yy`) at prototype (px, py), so the rect is the
 * frame at its logical size (sheetPxPerLogical) standing on that foot point.
 * Not solid: the rect is the whole drawn frame, top face and all, so a solid
 * piece would wall off several times the floor it stands on (a solid shelf
 * against the top wall would block the walk along y 66), and a piece in a
 * corner or on a wall is where a saved tree or player could stand. A piece standing on the floor is `sorted` against
 * the player; the shelf stays in the bake. Each stands `height` logical px
 * tall (art/inked/shed.mjs's real heights at 21.33 px/m) on the rest of its
 * frame below that.
 */
function decor(sheet: Sheet, px: number, py: number, sorted: boolean, height: number): Furniture {
  const w = sheet.frameWidth / sheetPxPerLogical(sheet);
  const h = sheet.frameHeight / sheetPxPerLogical(sheet);
  return {
    sheet,
    x: fromPrototype(px) - w / 2,
    y: fromPrototype(py) - h,
    w,
    h,
    solid: false,
    stands: { height, foot: h - height },
    sorted,
  };
}

const SHED_FURNITURE: readonly Furniture[] = [
  // Each against a wall or in a corner, the middle of the floor left open: the 0.6 m shelf on
  // the back wall under the window, the 1.5 m tool rack in its north-east corner, the hose reel
  // beside them, the 0.3 m can and the bucket on the east wall, the storage unit on the west
  // wall, and the lawnmower and the wheelbarrow along the south wall either side of the door.
  decor(SHEETS.shelf, 560, 144, false, 12),
  decor(SHEETS.tools, 732, 136, true, 32),
  decor(SHEETS.hoseReel, 620, 152, true, 16),
  decor(SHEETS.wateringCan, 752, 256, true, 6),
  decor(SHEETS.bucket, 756, 304, true, 8),
  // Pots and bags on open shelves, 0.375 m deep and 1.5 m long along the west wall. The only
  // solid decor: its rect is its footprint, not a frame with a top face above it, so the body
  // stops where the shelves are drawn. The lawnmower and the wheelbarrow are `decor` frames with
  // their top faces, which a solid rect would wall off to three times their floor.
  {
    sheet: SHEETS.storage,
    x: 96,
    y: 144,
    w: 12,
    h: 48,
    solid: true,
    stands: { height: 30 },
    sorted: true,
  },
  decor(SHEETS.lawnmower, 252, 416, true, 20),
  decor(SHEETS.wheelbarrow, 712, 416, true, 12),
];

/**
 * The room x of the shed's south window's centre in the back garden: plan x
 * 2.5 m (32 px a metre), the window of the shed's south wall seen from the
 * lawn. The garden's pane on the shed's south face and the window in this
 * room both read it.
 */
export const SHED_WINDOW_CX = 2.5 * 32;

/**
 * The room y of the shed's east window's centre in the back garden: plan y
 * 6.75 m, the middle of the shed's east wall (y 4.5..9 m), onto the notch. The
 * garden's pane on the shed's east side and the window in this room both read it.
 */
export const SHED_EAST_WINDOW_CY = 6.75 * 32;

/** Where the plan's x 0 is in this room's px: the inner edge of the ring's west wall. */
const SHED_PLAN_X0 = 96;

/** Where the plan's y 0 is in this room's px: the ring's north wall's inner edge is the shed's north wall, plan y 4.5 m. */
const SHED_PLAN_Y0 = SHED_BOUNDS.y + WALL_BAND - 4.5 * 32;

export const SHED_ROOM: Room = {
  key: 'shed',
  width: WIDTH,
  height: HEIGHT,
  bounds: SHED_BOUNDS,
  // Draw_73's spr_window, 56 px wide, centred at prototype x 560 in the top
  // wall: 32 px centred on 280, on the back wall's face (roomArt's windowRuns).
  windows: [
    { x: 264, w: 32 },
    // In the south wall, west of the door and the lawnmower: plan x 2.0..3.0, onto the lawn.
    { wall: 'S', x: SHED_PLAN_X0 + SHED_WINDOW_CX - 16, w: 32 },
    // In the east wall, over the can and the bucket, both lower than its sill: plan y 6.25..7.25, onto the notch.
    { wall: 'E', x: SHED_PLAN_Y0 + SHED_EAST_WINDOW_CY - 16, w: 32 },
  ],
  // Step_0: clamp(x, 8, room_width - 8), against the room's bounds.
  edgeMargin: fromPrototype(8),
  playerStart: { x: fromPrototype(480), y: fromPrototype(270) },
  // Other_4: solid all round; the door is drawn on the bottom wall, not cut into it.
  walls: [...ringWalls(SHED_BOUNDS), ...furnitureWalls(SHED_FURNITURE)],
  // The workshop's working furniture is its props; this is Draw_0's clutter and the storage and tools.
  furniture: SHED_FURNITURE,
  props: [
    // The two benches stand against the back wall from the north-west corner: 1.75 m and 1.5 m
    // long, 0.625 m deep.
    prop('workbench', 'Workbench', 'Make Pot', 248, 148, 56, 20),
    prop('planting_table', 'Planting', 'Plant Cutting', 360, 148, 48, 20),
    // rm_shed's two pedestals (shed_main, shed_window) moved to the lounge;
    // saves before version 4 migrate their trees there (save.ts).
    // inst_52E224DC: a 32x32 door with its origin top-left at (464, 416), on the
    // bottom wall; its creation code: target_room = rm_garden_back (the landing is derived, doors.ts).
    // Drawn as the opening in the south wall's cap.
    {
      ...prop('door', 'Door', 'To Garden', 464 + 16, 416 + 16, 16, 16),
      wall: 'S',
      target: { room: 'garden', door: 'door' },
      sheet: SHEETS.shedDoorS,
    },
    // New content (the prototype had no interiors): the lounge door, the same
    // 32 px square in the top wall, to the lounge's door back to the shed,
    // drawn front-on in the back wall's face.
    {
      ...prop('door_lounge', 'Door', 'To Lounge', 464 + 16, 96 + 16, 16, 16),
      wall: 'N',
      target: { room: 'lounge', door: 'door' },
      sheet: SHEETS.shedDoor,
    },
  ],
  // rm_shed's background colour 4279770660 is ABGR 0xff181e24.
  floor: 0x241e18,
};

/** True if the point lies inside any wall. */
export function hitsWall(room: Room, x: number, y: number): boolean {
  return room.walls.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
}
