/**
 * How a room's static art is laid out, as pure data in logical px: the floor
 * tiles (obj_game_controller Draw_0), the wall and fence runs (Other_4's ring,
 * obj_wall Draw_0), or a back wall's face and the other walls' caps, and the
 * rooms' windows and furniture (the shed's decor, the garden's buildings),
 * with each room's sheets and extras in one table, ROOM_STYLES. The 3D world
 * builds its walls, floors and furniture from these. The prototype's numbers
 * are in prototype px and halved here.
 */

import { SHEETS, floorFrame, sheetPxPerLogical } from './assets';
import type { Sheet } from './assets';
import { GLASS_PANE } from './greenhouseRoom';
import { fromPrototype, insideWalls, type Rect, type Room, type RoomKey } from './shedRoom';

/** One prototype tile, 32 px, in logical px. */
export const TILE = fromPrototype(32);

/** The floor sheet, the area it covers and its frame per tile, rows top to bottom, tiles from the area's top-left. */
export interface FloorTiles {
  readonly sheet: Sheet;
  readonly area: Rect;
  readonly frames: readonly (readonly number[])[];
}

/** The scale rule's back wall, 2.4 m high: a 48 px face (art/inked/README.md). */
export const BACK_WALL_FACE = 48;
/** The scale rule's 0.25 m wall cap: an 8 px band. */
export const WALL_CAP = 8;
/** The gardens' 0.75 m fence stands 16 px, the front garden's low 0.5 m fence 11 (10.67, the scale rule's 21.33 px/m). */
export const FENCE_HEIGHT = 16;
export const LOW_FENCE_HEIGHT = 11;

/** How tall a room's walls stand, logical px: its top and bottom rows, and its left and right columns. */
export interface WallHeight {
  readonly row: number;
  readonly column: number;
}

/** A room's walls the back wall's 2.4 m all round. */
const FULL_HEIGHT: WallHeight = { row: BACK_WALL_FACE, column: BACK_WALL_FACE };

/**
 * A room whose back wall is drawn as its face: `sheet`, TILE wide and
 * `height` tall, repeated along the top of the ring with its bottom edge on
 * the floor line (the top band's bottom edge), so it rises `height - TILE`
 * above the ring; its frames scatter as the floor's. The side and south walls
 * are drawn as caps `cap` deep (the style's wallColumn and wallRow) on their
 * collision bands' inner edges, against the floor.
 */
export interface WallFace {
  readonly sheet: Sheet;
  readonly height: number;
  readonly cap: number;
}

/** The sheet a room's windows are drawn with, and its top's height above the floor line in logical px. */
export interface WindowStyle {
  readonly sheet: Sheet;
  readonly top: number;
}

/** How a room's static art is drawn: its sheets, and what lies on and around its floor. */
export interface RoomStyle {
  readonly floor: Sheet;
  /** The ring's top and bottom rows, and its left and right columns; with a `face`, the south and side caps. */
  readonly wallRow: Sheet;
  readonly wallColumn: Sheet;
  /** The back wall drawn as a face standing on the floor line, the other walls as caps; none for a ring of whole bands. */
  readonly face?: WallFace;
  /**
   * How tall the ring's walls stand: the face's 2.4 m all round where the
   * room has a face, the 0.75 m fence round the back garden, and the front
   * garden's low 0.5 m fence along its rows with the 0.75 m fence down its
   * columns.
   */
  readonly wallHeight: WallHeight;
  /** The sheet the room's windows are drawn with; none for a room with no windows. */
  readonly window?: WindowStyle;
  /** An inset room's floor fills only the inside of its ring; an outdoor one fills the canvas. */
  readonly inset: boolean;
  /** Px from the room's bounds to an inset room's floor edge, where it is less than the ring's `WALL_BAND`: the greenhouse's paving runs to its glass. */
  readonly floorEdge?: number;
  /** The ring's four corner tiles drawn as this sheet's frames NW, NE, SW, SE (a fence's corner posts); none for corners of the row's sheet. */
  readonly corner?: Sheet;
}

/**
 * The house rooms (new content: lounge, hallway, study) are inset as the
 * shed is, and drawn in Inked as the shed is: each its own floor, its back
 * wall's face, its own caps and, but the hallway, its own window on the face,
 * its sill 20 px above the floor line as the shed's.
 * The lounge's hallway block is solid furniture drawn as the paper (the house
 * beyond the room, as the surround is) with the lounge's caps on its two open
 * edges, each a non-solid run of a cap sheet (loungeRoom.ts's HALLWAY_BLOCK
 * and HALLWAY_BLOCK_CAPS); collision is still the whole block.
 */
export const ROOM_STYLES: Record<RoomKey, RoomStyle> = {
  // The shed in Inked: its back wall's face, its caps, its window on the face (its sill 20 px,
  // 0.94 m, above the floor).
  shed: {
    floor: SHEETS.floorShed,
    wallRow: SHEETS.shedCap,
    wallColumn: SHEETS.shedCapV,
    face: { sheet: SHEETS.shedWall, height: BACK_WALL_FACE, cap: WALL_CAP },
    wallHeight: FULL_HEIGHT,
    window: { sheet: SHEETS.shedWindow, top: 44 },
    inset: true,
  },
  // The back garden in Inked: its lawn, its fence ring with corner posts, its buildings in
  // EXTERIORS.
  garden: {
    floor: SHEETS.floorGarden,
    wallRow: SHEETS.fence,
    wallColumn: SHEETS.fenceV,
    wallHeight: { row: FENCE_HEIGHT, column: FENCE_HEIGHT },
    inset: false,
    corner: SHEETS.fenceCorner,
  },
  // The front garden in Inked: its lawn, its north row the low front fence (cut out over the lawn;
  // the drive and the path drawn over it are its gaps), its south row under the faces' furniture,
  // its columns the back garden's side fence. Its corners are plain tiles of the row, the low
  // fence running out to the canvas's edges: spr_fence_corner's post and palings are the 0.75 m
  // fence's and would stand up out of the low one at the kerb.
  frontGarden: {
    floor: SHEETS.floorGarden,
    wallRow: SHEETS.fenceLow,
    wallColumn: SHEETS.fenceV,
    wallHeight: { row: LOW_FENCE_HEIGHT, column: FENCE_HEIGHT },
    inset: false,
  },
  lounge: {
    floor: SHEETS.floorLounge,
    wallRow: SHEETS.loungeCap,
    wallColumn: SHEETS.loungeCapV,
    face: { sheet: SHEETS.wallLounge, height: BACK_WALL_FACE, cap: WALL_CAP },
    wallHeight: FULL_HEIGHT,
    window: { sheet: SHEETS.loungeWindow, top: 44 },
    inset: true,
  },
  hallway: {
    floor: SHEETS.floorHallway,
    wallRow: SHEETS.hallwayCap,
    wallColumn: SHEETS.hallwayCapV,
    face: { sheet: SHEETS.wallHallway, height: BACK_WALL_FACE, cap: WALL_CAP },
    wallHeight: FULL_HEIGHT,
    inset: true,
  },
  study: {
    floor: SHEETS.floorStudy,
    wallRow: SHEETS.studyCap,
    wallColumn: SHEETS.studyCapV,
    face: { sheet: SHEETS.wallStudy, height: BACK_WALL_FACE, cap: WALL_CAP },
    wallHeight: FULL_HEIGHT,
    window: { sheet: SHEETS.studyWindow, top: 44 },
    inset: true,
  },
  // The bedroom (3D only) is dressed as the lounge is: its carpet, face, caps and window.
  bedroom: {
    floor: SHEETS.floorLounge,
    wallRow: SHEETS.loungeCap,
    wallColumn: SHEETS.loungeCapV,
    face: { sheet: SHEETS.wallLounge, height: BACK_WALL_FACE, cap: WALL_CAP },
    wallHeight: FULL_HEIGHT,
    window: { sheet: SHEETS.loungeWindow, top: 44 },
    inset: true,
  },
  // The greenhouse in Inked, drawn as the house rooms are: its paved floor, its back wall's face
  // the glass house seen from inside, and its side and south walls the garden's white frame rails
  // as caps. No window: the face is glass.
  greenhouse: {
    floor: SHEETS.floorGreenhouse,
    wallRow: SHEETS.greenhouseCap,
    wallColumn: SHEETS.greenhouseCapV,
    face: { sheet: SHEETS.greenhouseWall, height: BACK_WALL_FACE, cap: WALL_CAP },
    wallHeight: FULL_HEIGHT,
    inset: true,
    floorEdge: GLASS_PANE,
  },
};

/** An inset room's floor area: inside its ring's bands, or `floorEdge` px in from its bounds where the style has one. */
function floorArea(room: Room, { floorEdge }: RoomStyle): Rect {
  if (floorEdge === undefined) return insideWalls(room);
  const { x, y, w, h } = room.bounds;
  return { x: x + floorEdge, y: y + floorEdge, w: w - 2 * floorEdge, h: h - 2 * floorEdge };
}

/**
 * Draw_0: an inset room's floor (the shed's, the house rooms', the greenhouse's) fills only the
 * inside of its ring (the greenhouse's, to its glass),(SHED_X0 + 32, SHED_Y0 + 32) to (SHED_X1, SHED_Y1), the
 * dark background showing round it; the garden's fills the room. Each tile's
 * frame hashes its column and row in the room, so a tile keeps its frame
 * wherever the area starts.
 */
export function floorTiles(room: Room): FloorTiles {
  const style = ROOM_STYLES[room.key];
  const sheet = style.floor;
  const area = style.inset ? floorArea(room, style) : { x: 0, y: 0, w: room.width, h: room.height };
  const column0 = Math.floor(area.x / TILE);
  const row0 = Math.floor(area.y / TILE);
  const frames = Array.from({ length: Math.ceil(area.h / TILE) }, (_, row) =>
    Array.from({ length: Math.ceil(area.w / TILE) }, (_, column) =>
      floorFrame(column0 + column, row0 + row, sheet.frames),
    ),
  );
  return { sheet, area, frames };
}

/** A run of one wall sprite's frame (0 unless given) repeated from its top-left over the rect. */
export interface WallRun extends Rect {
  readonly sheet: Sheet;
  readonly frame?: number;
}

/**
 * Other_4's ring round the room's bounds, then the room's windows
 * (windowRuns), so they draw over the wall; the furniture (furnitureRuns)
 * draws after them, over the floor and walls: the
 * garden's buildings cover the ring where the plan has no fence. A room with
 * a `face` (the shed, the house rooms, the greenhouse) draws its ring as the
 * face and caps (faceRuns); the gardens draw theirs as bands of whole tiles
 * (bandRuns).
 */
export function wallRuns(room: Room): WallRun[] {
  const style = ROOM_STYLES[room.key];
  return [
    ...(style.face ? faceRuns(room, style.face, style) : bandRuns(room, style)),
    ...windowRuns(room),
  ];
}

/**
 * The ring as 32 px tiles: the top and bottom rows across the bounds, then the
 * left and right columns between them (runsOver: a sheet with variants
 * scatters them tile by tile). The garden's rows are `spr_fence`, its columns `spr_fence_v`, and,
 * with a `corner` sheet, its four corner tiles are left out of the rows
 * (obj_wall Draw_0) and drawn last as that sheet's frames, NW, NE, SW, SE.
 */
function bandRuns(room: Room, { wallRow: row, wallColumn: column, corner }: RoomStyle): WallRun[] {
  const { x, y, w, h } = room.bounds;
  const bottom = y + h - TILE;
  const right = x + w - TILE;
  const rowFrom = corner ? x + TILE : x;
  const rowW = w - (corner ? 2 * TILE : 0);
  const top = y + TILE;
  // Other_4: for (_wy = _y0 + 32; _wy < _y1; _wy += 32), so the last tile starts before the bottom row.
  const columnEnd = top + TILE * Math.ceil((bottom - top) / TILE);
  const corners = corner
    ? (
        [
          [x, y],
          [right, y],
          [x, bottom],
          [right, bottom],
        ] as const
      ).map(([cx, cy], frame) => ({ sheet: corner, frame, x: cx, y: cy, w: TILE, h: TILE }))
    : [];
  return [
    ...runsOver(row, { x: rowFrom, y, w: rowW, h: TILE }),
    ...runsOver(row, { x: rowFrom, y: bottom, w: rowW, h: TILE }),
    ...runsOver(column, { x, y: top, w: TILE, h: columnEnd - top }),
    ...runsOver(column, { x: right, y: top, w: TILE, h: columnEnd - top }),
    ...corners,
  ];
}

/** A one-frame sheet as one run repeated over the rect; a sheet of variants cut into its tiles, each frame hashed from where it lands (tileRuns). */
function runsOver(sheet: Sheet, area: Rect): WallRun[] {
  return sheet.frames > 1 ? tileRuns(sheet, area) : [{ sheet, ...area }];
}

/**
 * The ring as a back wall's face and caps: the face's tiles across the top
 * band between the side walls, standing on the floor line; the side walls'
 * caps on their bands' inner edges from the face's top down to the south
 * band; the south wall's cap on its band's inner edge across both side caps.
 * Each tile is its own run, its frame
 * hashed from its column and row as the floor's (floorFrame), so neighbours
 * differ. Collision is still the whole ring (ringWalls).
 */
function faceRuns(room: Room, face: WallFace, { wallRow, wallColumn }: RoomStyle): WallRun[] {
  const { x, y, w, h } = room.bounds;
  const faceTop = y + TILE - face.height;
  const left = x + TILE - face.cap;
  const right = x + w - TILE;
  const south = y + h - TILE;
  return [
    ...tileRuns(face.sheet, { x: x + TILE, y: faceTop, w: right - x - TILE, h: face.height }),
    ...tileRuns(wallColumn, { x: left, y: faceTop, w: face.cap, h: south - faceTop }),
    ...tileRuns(wallColumn, { x: right, y: faceTop, w: face.cap, h: south - faceTop }),
    ...tileRuns(wallRow, { x: left, y: south, w: right + face.cap - left, h: face.cap }),
  ];
}

/** The rect cut into the sheet's frames at their logical size, rows top to bottom, each frame hashed from where it lands. */
export function tileRuns(sheet: Sheet, area: Rect): WallRun[] {
  const tw = sheet.frameWidth / sheetPxPerLogical(sheet);
  const th = sheet.frameHeight / sheetPxPerLogical(sheet);
  return Array.from({ length: Math.ceil(area.h / th) }, (_, row) =>
    Array.from({ length: Math.ceil(area.w / tw) }, (_, column) => {
      const x = area.x + column * tw;
      const y = area.y + row * th;
      const frame = floorFrame(Math.floor(x / TILE), Math.floor(y / TILE), sheet.frames);
      return { sheet, frame, x, y, w: tw, h: th };
    }),
  ).flat();
}

/**
 * Each unsorted piece of the room's furniture as runs of its sheet over its
 * rect, in the room's order (runsOver: one run for a one-frame sheet, a run
 * per tile for a sheet of variants, so the garden's faces and roofs scatter
 * theirs).
 */
export function furnitureRuns(room: Room): WallRun[] {
  // A window in a building's east or west side is edge-on in the three-quarter view: only the 3D world shows it.
  return room.furniture
    .filter((f) => f.sorted !== true && f.side === undefined)
    .flatMap(({ sheet, x, y, w, h }) => runsOver(sheet, { x, y, w, h }));
}

/**
 * Each of the room's windows as a run of its style's window sheet on the back
 * wall's face, its top `top` above the floor line and its sheet's height
 * tall: the shed's `spr_shed_window`, the lounge's `spr_lounge_window`, the
 * study's `spr_study_window`; none where the style has no window.
 */
export function windowRuns(room: Room): WallRun[] {
  const style = ROOM_STYLES[room.key].window;
  if (!style) return [];
  const { sheet, top } = style;
  const y = room.bounds.y + TILE - top;
  const h = sheet.frameHeight / sheetPxPerLogical(sheet);
  // The face layer is the back (top) wall's face only: a window in another wall has no face here.
  return room.windows
    .filter(({ wall }) => (wall ?? 'N') === 'N')
    .map(({ x, w }) => ({ sheet, x, y, w, h }));
}
