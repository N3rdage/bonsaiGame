/**
 * The 3D world's plan, derived from the 2D room data (src/world/*Room.ts)
 * and never authored beside it: `roomPlan3d` turns a `Room` into axis-aligned
 * boxes and anchor points in metres. Pure data; no rendering, so it is fully
 * unit-testable. Movement and collision stay on the 2D plan: the plan's solid
 * footprints are the room's collision rects (walls and solid furniture), cut
 * only where a door or window opens a wall above the floor. The 3D world's player collides
 * as a box of the drawn body's width (move.ts `BODY_HALF`) against those rects, not as a point.
 *
 * The frame is the room's, in metres: x east, y south (room px / 32 each), z
 * up from the floor, the floor's top at z 0.
 */

import { linkedFaceCentres } from './windowLinkTable';
import { SHEETS, sheetPxPerLogical, type Sheet } from '../world/assets';
import { KITCHEN_WINDOW_CX } from '../world/gardenRoom';
import { GLASS_PANE } from '../world/greenhouseRoom';
import type { PALETTE } from '../world/palette';
import { BACK_WALL_FACE, FENCE_HEIGHT, LOW_FENCE_HEIGHT, ROOM_STYLES } from '../world/roomArt';
import {
  WALL_BAND,
  furnitureWalls,
  ringWalls,
  type Furniture,
  type Prop,
  type Rect,
  type Room,
  type RoomKey,
  type Wall,
} from '../world/shedRoom';
import {
  BICYCLE_SCALE,
  HALL_TABLE_DRAWN_HEIGHT,
  MODELLED_SHEETS,
  PLANTING_TABLE_HEIGHT,
  WORKBENCH_HEIGHT,
  type FurnitureKind,
} from './furnitureModels';
import { COUNTER_TOP } from './packModels';

/** An Inked wash: a key of `PALETTE`, each mirroring art/inked/style.mjs's WASHES. */
export type WashKey = keyof typeof PALETTE;

/**
 * Metres of a length in room px: every room draws 32 px to the metre (the
 * front garden's METRE; a 16 px tile is 0.5 m). The only place the scale
 * appears.
 */
export function metres(px: number): number {
  return px / 32;
}

/** Room px of a length in metres: the inverse of `metres`. */
export function pixels(m: number): number {
  return m * 32;
}

/**
 * Metres of a height in px: heights are the scale rule's 21.33 px to the
 * metre (`Furniture.stands`, roomArt's FENCE_HEIGHT), not the plan's 32.
 */
export function heightMetres(px: number): number {
  return (px * 3) / 64;
}

/** The back wall's height, the scale rule's 2.4 m (roomArt's BACK_WALL_FACE, 48 px). */
export const WALL_HEIGHT = 2.4;
/** The back garden's fence, 0.75 m (roomArt's FENCE_HEIGHT, 16 px). */
export const FENCE_HEIGHT_M = 0.75;
/** The front garden's low fence, 0.5 m (roomArt's LOW_FENCE_HEIGHT, 11 px). */
export const LOW_FENCE_HEIGHT_M = 0.5;
/** The floor slab's depth below z 0. */
export const FLOOR_THICKNESS = 0.1;
/** The thickness of a `flat` piece lying on the floor (a runner, the drive, the beds). */
export const FLAT_THICKNESS = 0.01;
/**
 * A walkable door is 1 m wide at least (`doorWidth` gives a wider one its art's or its prop's
 * width) and 1.6 m high. The height is a feel number (#506, #516): the player is drawn at 70%,
 * 1.21 m, so a door of the scale rule's 2 m would be 1.65 times their height; 1.6 m is 1.3 times.
 * The wall above it is filled to the wall's height (`cutBox`'s lintel).
 */
export const DOOR_WIDTH = 1;
export const DOOR_HEIGHT = 1.6;
/** A window's sill and head above the floor, metres: low and tall enough that the camera's downward view sees furniture through it. The wall is 2.4 m, so the head leaves a lintel. */
export const WINDOW_SILL = 0.6;
export const WINDOW_HEAD = 2.2;
/** The kitchen window's sill: the lounge's counter, 0.9 m high, stands under it, and the house's back face carries the matching window in the back garden. */
export const KITCHEN_WINDOW_SILL = 0.9;

/** The kitchen window's index in the lounge's `windows`. */
const LOUNGE_KITCHEN_WINDOW = 2;

/** The sill of a window: `KITCHEN_WINDOW_SILL` for the kitchen window (the lounge's `window.2`, or the house's back-face window piece in the garden), else `WINDOW_SILL`. */
export function windowSill(room: RoomKey, window: { readonly index: number } | Furniture): number {
  const kitchen =
    'index' in window
      ? room === 'lounge' && window.index === LOUNGE_KITCHEN_WINDOW
      : room === 'garden' &&
        window.side === undefined &&
        window.x + window.w / 2 === KITCHEN_WINDOW_CX;
  return kitchen ? KITCHEN_WINDOW_SILL : WINDOW_SILL;
}
/** How far a window's frame or the roller door stands proud of the building's face, on each side of it, metres. */
export const FACE_RELIEF = 0.04;
/**
 * Where a prop's anchor point sits above the floor, about where the player's hand reaches. A feel
 * number (#506, #516): a metre at full size, 70% of that for the player drawn at 70%, level with
 * the shed's table tops.
 */
export const ANCHOR_HEIGHT = 0.7;

/** Wall heights by the px `ROOM_STYLES` give them, in metres; a height that is none of these converts by `heightMetres`. */
const STYLE_HEIGHTS = new Map<number, number>([
  [BACK_WALL_FACE, WALL_HEIGHT],
  [FENCE_HEIGHT, FENCE_HEIGHT_M],
  [LOW_FENCE_HEIGHT, LOW_FENCE_HEIGHT_M],
]);

/** What each room's floor and ring of walls are washed with; the buildings in a garden are rendered. */
const SURFACES: Record<RoomKey, { readonly floor: WashKey; readonly wall: WashKey }> = {
  shed: { floor: 'floor', wall: 'wall' },
  garden: { floor: 'outside', wall: 'wood' },
  frontGarden: { floor: 'outside', wall: 'wood' },
  lounge: { floor: 'carpet', wall: 'wallpaper' },
  hallway: { floor: 'floor', wall: 'wall' },
  study: { floor: 'parquet', wall: 'studyPaper' },
  bedroom: { floor: 'carpet', wall: 'wallpaper' },
  greenhouse: { floor: 'stone', wall: 'paint' },
};

/**
 * How deep a room's ring walls are drawn, metres, where that is less than the 0.5 m band they
 * collide as. The greenhouse's walls are glass panes at the band's outer edge, `GLASS_PANE` (2 px, 0.0625 m)
 * deep, with the paved floor running to them (roomArt's `floorToBounds`); the rest of the band is
 * floor the player cannot walk on (2D collision and `room.walls` keep the whole band solid) and
 * the room's dressing stands and hangs on. The garden's greenhouse face stands as deep (`faceDepth`).
 * A room with no entry draws its ring walls at the band's full depth.
 */
export const GLASS_DEPTH = metres(GLASS_PANE);
const WALL_DEPTHS: Partial<Record<RoomKey, number>> = { greenhouse: GLASS_DEPTH };

/** A gable roof's pitch, 30 degrees, and the most it may rise above its eaves, metres: a deep footprint's ridge stops here. */
export const ROOF_PITCH = Math.PI / 6;
export const ROOF_RISE_MAX = 1.2;
/** How far a gable roof overhangs its walls, metres. */
export const ROOF_OVERHANG = 0.15;
/** The low edge of the front garden's roof strip, metres: the back of the house's roof, seen from above, falls from its eaves to here. */
export const ROOF_STRIP_LOW = 0.4;

/** The sheets of a building's roof, which `roomPlan3d` draws as a `Roof`. */
const ROOF_SHEETS: ReadonlySet<string> = new Set([
  'spr_house_roof',
  'spr_shed_roof',
  'spr_greenhouse_roof',
]);

/** The wash of a piece of furniture by its sheet's key; any other is wood. */
const FURNITURE_WASHES: Readonly<Record<string, WashKey>> = {
  spr_road: 'asphalt',
  spr_drive: 'stone',
  spr_path: 'stone',
  spr_bed: 'soil',
  spr_runner: 'runner',
  spr_floor_kitchen: 'stone',
  spr_house_face: 'render',
  spr_house_cap_v: 'render',
  spr_house_roof: 'tile',
  spr_shed_roof: 'tile',
  spr_shed_face: 'render',
  spr_greenhouse_face: 'paint',
  spr_greenhouse_roof: 'paint',
  spr_greenhouse_cap: 'paint',
  spr_greenhouse_cap_v: 'paint',
};

/**
 * How tall the 3D world draws the three kinds of piece a tree stands on (the fireplace, the desk and the kitchen counter, all models), metres: the lounge's
 * fireplace (2D frame 0.94 m) and the study's desk (0.75 m). Feel numbers (#506, #516): the pot
 * of a displayed tree stands on the top, and the player is drawn at 70%, 1.21 m, so the mantel is
 * at the player's chest (0.8 m) and the desk, a work surface, at the same waist height as the
 * shed's tables (0.65 m). The counter's top is `COUNTER_TOP` (packModels.ts), at the player's waist
 * to lower chest. The 2D plan and its shadows keep the sprite's height.
 */
export const MANTEL_HEIGHT = 0.8;
export const DESK_HEIGHT = 0.65;

/** The height the 3D world draws a sheet's furniture at when it is not the 2D frame's. */
const DRAWN_HEIGHTS: Readonly<Record<string, number>> = {
  spr_fireplace: MANTEL_HEIGHT,
  spr_desk: DESK_HEIGHT,
  spr_hall_table: HALL_TABLE_DRAWN_HEIGHT,
  spr_counter: COUNTER_TOP,
  spr_counter_v: COUNTER_TOP,
};

/** How tall `f` stands in 3D, metres; 0 for a piece that does not `stand`. */
export function standHeight(f: Furniture): number {
  return DRAWN_HEIGHTS[f.sheet.key] ?? heightMetres(f.stands?.height ?? 0);
}

/** The sheet of the lounge's hallway mass: a papered wall, so it wears its room's wall wash and dressing, not furniture's. */
const PAPER_SHEET = 'spr_paper';

/** Whether `f` is a mass drawn as the paper, a wall of the room that is solid furniture in its plan. */
export const isPapered = (f: Furniture): boolean => f.sheet.key === PAPER_SHEET;

/** The sheet of the windows set in a building's face. */
export const WINDOW_SHEET = 'spr_house_window';
/** The garage's door, which stands against its face. */
export const ROLLER_DOOR_SHEET = 'spr_roller_door';

/** A window or the roller door: drawn as a detail hung from the face it is on (details.ts), not as a box. */
export const isFaceFixture = (f: Furniture): boolean =>
  f.sheet.key === WINDOW_SHEET || f.sheet.key === ROLLER_DOOR_SHEET;

/**
 * A wall's cap (`spr_*_cap`, `spr_*_cap_v`) is the 0.25 m top of a wall seen
 * edge-on in 2D: the wall it caps is already a box of the plan, so a cap is
 * drawn as no box of its own.
 */
const isCap = (f: Furniture): boolean => /_cap(_v)?$/.test(f.sheet.key);

/** Whether the plan draws `f` as a box or model of its own: not a cap, and not a fixture of a face. */
export const isBoxed = (f: Furniture): boolean => !isCap(f) && !isFaceFixture(f);

/**
 * The working furniture and the shop's bicycle, props that stand as a model over their footprint.
 * A model is as tall as its 2D frame unless it gives its `height` (metres), and is drawn at its
 * `scale` of the footprint and the height together (1 when absent), about the footprint's middle.
 */
const PROP_MODELS: Readonly<
  Record<
    string,
    {
      readonly sheet: Sheet;
      readonly model: FurnitureKind;
      readonly height?: number;
      readonly scale?: number;
    }
  >
> = {
  workbench: { sheet: SHEETS.workbench, model: 'workbench', height: WORKBENCH_HEIGHT },
  planting_table: {
    sheet: SHEETS.plantingTable,
    model: 'planting_table',
    height: PLANTING_TABLE_HEIGHT,
  },
  shop_bicycle: { sheet: SHEETS.bicycle, model: 'bicycle', scale: BICYCLE_SCALE },
};

/** The side of the room a wall bounds, or `interior` for a wall against none of its edges. */
export type WallSide = Wall | 'interior';

/** A box in metres. */
export interface Box {
  readonly name: string;
  readonly wash: WashKey;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly z0: number;
  readonly z1: number;
  /** Stops the player in the 2D plan; the plan's solid boxes cover exactly that collision. */
  readonly solid: boolean;
  /** A piece of furniture drawn as this model (furnitureModels.ts) in place of the box. */
  readonly model?: FurnitureKind;
  /** The name of the box this piece was cut from: the pieces of one building face, which the camera's cut takes together. */
  readonly group?: string;
}

/** A piece of wall, which side of the room it bounds so a camera can cut away those that face it. */
export interface WallBox extends Box {
  readonly side: WallSide;
}

/** A hole in a wall: the span a door or window clears, over its full depth. */
export interface Opening {
  readonly name: string;
  readonly kind: 'door' | 'window';
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly z0: number;
  readonly z1: number;
  /** A door whose sheet is glazed (`isGlazedDoor`): drawn as glass in a frame. */
  readonly glazed?: boolean;
}

/**
 * A roof over a building, drawn as a prism in place of a slab. `x0`..`y1` is
 * its outer footprint, eaves overhang included. A gable roof rises from `low`
 * (the eaves, on both long sides) to `high` (the ridge, which runs along
 * `axis`); a slope falls from `high` at the `high` edge to `low` at the
 * opposite one.
 */
export interface Roof {
  readonly name: string;
  readonly wash: WashKey;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly low: number;
  readonly high: number;
  readonly form:
    | { readonly kind: 'gable'; readonly axis: 'x' | 'y' }
    | { readonly kind: 'slope'; readonly high: Wall };
}

/** A prop's place: no geometry, a point to hang a label or an interaction on. */
export interface Anchor {
  readonly key: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The prop's footprint, east-west and north-south, metres: what a tap on it can hit. */
  readonly width: number;
  readonly depth: number;
  /** Doors only: the wall the door sits in. */
  readonly wall?: Wall;
}

export interface RoomPlan3d {
  readonly key: RoomKey;
  /** The slab under `bounds`, and any flat ground drawn beyond it (the front garden's road). */
  readonly floor: readonly Box[];
  readonly walls: readonly WallBox[];
  readonly furniture: readonly Box[];
  /** The roofs over the room's buildings: on top of the furniture boxes at their eaves, or in place of a box that would hide the room. */
  readonly roofs: readonly Roof[];
  readonly openings: readonly Opening[];
  readonly anchors: readonly Anchor[];
  readonly playerStart: { readonly x: number; readonly y: number };
}

/** A rect in metres. */
interface Footprint {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

/** A span along a wall, cleared from `z0` to `z1`. */
interface Cut {
  readonly a0: number;
  readonly a1: number;
  readonly z0: number;
  readonly z1: number;
  readonly key: string;
  /** The axis `a0`..`a1` runs along, when it is not the box's longer one: a window in a building's east or west side, across a box longer in x. */
  readonly along?: 'x' | 'y';
}

const EPSILON = 1e-6;
const near = (a: number, b: number): boolean => Math.abs(a - b) < EPSILON;

function footprint(r: Rect): Footprint {
  return {
    x0: metres(r.x),
    x1: metres(r.x + r.w),
    y0: metres(r.y),
    y1: metres(r.y + r.h),
  };
}

const sameRect = (a: Rect, b: Rect): boolean =>
  near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);

const contains = (r: Rect, x: number, y: number): boolean =>
  x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/** Whether rects `a` and `b` share any area. */
const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Whether `outer` holds `inner` whole. */
const holdsRect = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y >= outer.y &&
  inner.y + inner.h <= outer.y + outer.h;

/** A band, a wall of the ring's depth or less, is cut by a door; a building a door stands against is not. */
const isBand = (r: Rect): boolean => Math.min(r.w, r.h) <= WALL_BAND;

/** The edge of `bounds` a wall lies against, the one along its length first; none is `interior`. */
function sideOf(r: Rect, bounds: Rect): WallSide {
  const edges: Record<Wall, boolean> = {
    N: near(r.y, bounds.y),
    S: near(r.y + r.h, bounds.y + bounds.h),
    W: near(r.x, bounds.x),
    E: near(r.x + r.w, bounds.x + bounds.w),
  };
  const order: readonly Wall[] = r.w >= r.h ? ['N', 'S', 'W', 'E'] : ['W', 'E', 'N', 'S'];
  return order.find((side) => edges[side]) ?? 'interior';
}

/**
 * The rect a ring wall is drawn over: `rect` itself, or for a room with a `WALL_DEPTHS` entry its
 * outer depth against the edge of `room.bounds` it lies on. A wall that is not a ring band is as is.
 */
export function drawnRect(room: Room, rect: Rect): Rect {
  const depth = WALL_DEPTHS[room.key];
  if (depth === undefined || !ringWalls(room.bounds).some((r) => sameRect(r, rect))) return rect;
  const d = pixels(depth);
  switch (sideOf(rect, room.bounds)) {
    case 'N':
      return { ...rect, h: d };
    case 'S':
      return { ...rect, y: rect.y + rect.h - d, h: d };
    case 'W':
      return { ...rect, w: d };
    case 'E':
      return { ...rect, x: rect.x + rect.w - d, w: d };
    default:
      return rect;
  }
}

function box(
  name: string,
  wash: WashKey,
  f: Footprint,
  z0: number,
  z1: number,
  solid: boolean,
): Box {
  return { name, wash, ...f, z0, z1, solid };
}

/**
 * A box's pieces, `height` tall, around its cuts. Along its length (`cutAlong`):
 * full pieces between them, a sill piece under a cut that starts above the
 * floor and a lintel over one that ends below the top. A cut `along` the other
 * axis then goes through every piece it crosses (`cutAcross`).
 */
function cutBox(
  name: string,
  wash: WashKey,
  f: Footprint,
  height: number,
  cuts: readonly Cut[],
): Box[] {
  const length = f.x1 - f.x0 >= f.y1 - f.y0 ? 'x' : 'y';
  const across = cuts.filter((cut) => cut.along !== undefined && cut.along !== length);
  const pieces = cutAlong(
    name,
    wash,
    f,
    height,
    cuts.filter((cut) => !across.includes(cut)),
  );
  return across.reduce<Box[]>((boxes, cut) => boxes.flatMap((b) => cutAcross(b, cut)), pieces);
}

/**
 * The box `b` with `cut` (along x or y, from its `z0` to `z1`) taken out of
 * it: a piece either side of the cut, `<name>.<key>.0` and `.1`, and the
 * box's parts under and over it in the cut's span, `<name>.sill.<key>` and
 * `<name>.lintel.<key>`. A box the cut misses is kept whole.
 */
function cutAcross(b: Box, cut: Cut): Box[] {
  const alongX = cut.along === 'x';
  const [lo, hi] = alongX ? [b.x0, b.x1] : [b.y0, b.y1];
  const [a0, a1] = [Math.max(cut.a0, lo), Math.min(cut.a1, hi)];
  if (a0 >= a1 || cut.z0 >= b.z1 || cut.z1 <= b.z0) return [b];
  const part = (suffix: string, s0: number, s1: number, z0: number, z1: number): Box => ({
    ...b,
    ...(alongX ? { x0: s0, x1: s1 } : { y0: s0, y1: s1 }),
    z0,
    z1,
    name: `${b.name}.${suffix}`,
  });
  const parts: Box[] = [];
  if (lo < a0) parts.push(part(`${cut.key}.0`, lo, a0, b.z0, b.z1));
  if (b.z0 < cut.z0) parts.push(part(`sill.${cut.key}`, a0, a1, b.z0, cut.z0));
  if (cut.z1 < b.z1) parts.push(part(`lintel.${cut.key}`, a0, a1, cut.z1, b.z1));
  if (a1 < hi) parts.push(part(`${cut.key}.1`, a1, hi, b.z0, b.z1));
  return parts;
}

/** A box's pieces, `height` tall, around the cuts along its length (`cutBox`). */
function cutAlong(
  name: string,
  wash: WashKey,
  f: Footprint,
  height: number,
  cuts: readonly Cut[],
): Box[] {
  const alongX = f.x1 - f.x0 >= f.y1 - f.y0;
  const start = alongX ? f.x0 : f.y0;
  const end = alongX ? f.x1 : f.y1;
  const piece = (pieceName: string, a0: number, a1: number, z0: number, z1: number): Box =>
    box(
      pieceName,
      wash,
      alongX ? { ...f, x0: a0, x1: a1 } : { ...f, y0: a0, y1: a1 },
      z0,
      z1,
      true,
    );
  if (cuts.length === 0) return [piece(name, start, end, 0, height)];
  const pieces: Box[] = [];
  let cursor = start;
  for (const cut of [...cuts].sort((a, b) => a.a0 - b.a0)) {
    if (cut.a0 > cursor)
      pieces.push(piece(`${name}.${String(pieces.length)}`, cursor, cut.a0, 0, height));
    if (cut.z0 > 0) pieces.push(piece(`${name}.sill.${cut.key}`, cut.a0, cut.a1, 0, cut.z0));
    if (cut.z1 < height) {
      pieces.push(piece(`${name}.lintel.${cut.key}`, cut.a0, cut.a1, cut.z1, height));
    }
    cursor = cut.a1;
  }
  if (cursor < end) pieces.push(piece(`${name}.${String(pieces.length)}`, cursor, end, 0, height));
  return pieces;
}

/** How tall a wall stands: the room style's height for a ring band, a building's 2.4 m otherwise. */
function wallHeightOf(room: Room, rect: Rect): number {
  const ring = ringWalls(room.bounds).findIndex((r) => sameRect(r, rect));
  if (ring < 0) return WALL_HEIGHT;
  const { row, column } = ROOM_STYLES[room.key].wallHeight;
  const px = ring < 2 ? row : column;
  return STYLE_HEIGHTS.get(px) ?? heightMetres(px);
}

/** The sheets of the glazed doors: the single leaf (the greenhouse's, and the garden's to it and to the study) and the study's double door. */
const GLAZED_DOOR_SHEETS: ReadonlySet<string> = new Set([
  SHEETS.doorGlazed.key,
  SHEETS.doorGlass.key,
]);

/** Whether `prop` is a door drawn with a glazed sheet. */
export function isGlazedDoor(prop: Prop): boolean {
  return prop.sheet !== undefined && GLAZED_DOOR_SHEETS.has(prop.sheet.key);
}

/**
 * How wide a door's frame is along its wall (metres): the widest of its
 * sprite's own width (a front-on door only: a side-on door in a vertical wall
 * is a thin leaf seen edge on, so only the prop counts), the prop's extent
 * along the wall, and `DOOR_WIDTH`, the least a door is to walk through. The
 * cut in a wall and the frame on a building's face both use it.
 */
export function doorWidth(prop: Prop, alongX: boolean): number {
  const own = metres(alongX ? prop.w : prop.h);
  const art =
    prop.sheet !== undefined && alongX
      ? metres(prop.sheet.frameWidth / sheetPxPerLogical(prop.sheet))
      : 0;
  return Math.max(DOOR_WIDTH, own, art);
}

/** The opening a cut makes, over a wall's full depth. */
function openingOf(name: string, kind: Opening['kind'], f: Footprint, along: Cut): Opening {
  const alongX = f.x1 - f.x0 >= f.y1 - f.y0;
  return {
    name,
    kind,
    x0: alongX ? along.a0 : f.x0,
    x1: alongX ? along.a1 : f.x1,
    y0: alongX ? f.y0 : along.a0,
    y1: alongX ? f.y1 : along.a1,
    z0: along.z0,
    z1: along.z1,
  };
}

/** Whether the plan piece `name` (a furniture box or a roof, named for its sheet) is part of the garden's greenhouse, the pieces drawn as glass. */
export function isGreenhousePiece(name: string): boolean {
  const [kind, index, sheet] = name.split('.');
  return (
    (kind === 'furniture' || kind === 'roof') &&
    index !== undefined &&
    /^\d+$/.test(index) &&
    sheet?.startsWith('spr_greenhouse_') === true
  );
}

/** The sheets that draw a building's face: 48 px tall, standing on the bottom band of their rect (`faceDepth`). */
const FACE_SHEETS: ReadonlySet<string> = new Set([
  'spr_house_face',
  'spr_shed_face',
  'spr_greenhouse_face',
]);

/** How deep a building's face stands on its rect's bottom edge, px: the greenhouse's glass is `GLASS_PANE` deep, any other face a `WALL_BAND`. */
export function faceDepth(face: Furniture): number {
  return face.sheet.key === 'spr_greenhouse_face' ? GLASS_PANE : WALL_BAND;
}

/**
 * A piece of furniture's box: over its `foot` if it has one, tall as it
 * `stands`, a slab if `flat`; a building's face is `WALL_HEIGHT` tall over its
 * rect's bottom band.
 */
export function furnitureBox(f: Furniture, index: number, room: RoomKey): Box {
  const isFace = f.stands === undefined && FACE_SHEETS.has(f.sheet.key);
  const foot = isFace ? faceDepth(f) : f.stands?.foot;
  const rect = foot === undefined ? f : { ...f, y: f.y + f.h - foot, h: foot };
  const name = `furniture.${String(index)}.${f.sheet.key}`;
  const wash = isPapered(f) ? SURFACES[room].wall : (FURNITURE_WASHES[f.sheet.key] ?? 'wood');
  const model = MODELLED_SHEETS[f.sheet.key];
  if (f.flat === true) {
    return {
      ...box(name, wash, footprint(rect), 0, FLAT_THICKNESS, f.solid),
      ...(model === undefined ? {} : { model }),
    };
  }
  if (isFace) return box(name, wash, footprint(rect), 0, WALL_HEIGHT, f.solid);
  if (f.stands === undefined) return box(name, wash, footprint(rect), 0, FLAT_THICKNESS, f.solid);
  const height = standHeight(f);
  return {
    ...box(name, wash, footprint(rect), 0, height, f.solid),
    ...(model === undefined ? {} : { model }),
  };
}

/**
 * Each window piece of `room` in a building's face or side that another room
 * looks through (`WINDOW_LINKS`), and the cut that opens it from the sill to the
 * head: along x over the piece's span in a north or south face, keyed
 * `window.<room x of its centre>`, or along y in an east or west `side`, keyed
 * `window.<side>.<room y of its centre>`.
 */
function linkedWindowCuts(room: Room): { window: Furniture; cut: Cut }[] {
  const centres = linkedFaceCentres(room.key);
  const sideCentres = linkedFaceCentres(room.key, 'y');
  return room.furniture.flatMap((f) => {
    if (f.sheet.key !== WINDOW_SHEET) return [];
    const span = { z0: windowSill(room.key, f), z1: WINDOW_HEAD };
    if (f.side !== undefined) {
      const centre = f.y + f.h / 2;
      if (!sideCentres.includes(centre)) return [];
      const key = `window.${f.side}.${String(centre)}`;
      const cut: Cut = { a0: metres(f.y), a1: metres(f.y + f.h), ...span, key, along: 'y' };
      return [{ window: f, cut }];
    }
    const centre = f.x + f.w / 2;
    if (!centres.includes(centre)) return [];
    const cut: Cut = {
      a0: metres(f.x),
      a1: metres(f.x + f.w),
      ...span,
      key: `window.${String(centre)}`,
    };
    return [{ window: f, cut }];
  });
}

/**
 * The cuts that open a building face (and the roof's box over the building) where another room looks through its
 * window or glazed door (`WINDOW_LINKS`): the span of each such window set in
 * `face`, from the sill to the head, keyed `window.<room x of its centre>`,
 * and of each such door prop standing on it, from the floor to `DOOR_HEIGHT`,
 * keyed `door.<room x of its centre>`. A window in the building's east or
 * west `side` opens the roof's box, which stands for the building's
 * footprint, along y across it, keyed `window.<side>.<room y of its centre>`.
 */
function faceOpenings(room: Room, face: Furniture): Cut[] {
  if (!FACE_SHEETS.has(face.sheet.key) && !ROOF_SHEETS.has(face.sheet.key)) return [];
  const windows = linkedWindowCuts(room).flatMap(({ window: f, cut }): Cut[] => {
    if (f.side !== undefined) {
      if (!contains(face, f.x, f.y)) return [];
      if (f.x + f.w > face.x + face.w || f.y + f.h > face.y + face.h) return [];
      // Through the block's full depth: the room seen through the pane is drawn depth-tested inside the block, so any of it left standing would hide that view.
      return [cut];
    }
    if (f.x < face.x || f.x + f.w > face.x + face.w) return [];
    // A window opens only the building it is set in: another building may stand across its x.
    if (f.y < face.y || f.y + f.h > face.y + face.h) return [];
    return [cut];
  });
  const centres = linkedFaceCentres(room.key);
  const doors = room.props.flatMap((prop): Cut[] => {
    if (prop.wall === undefined || !centres.includes(prop.x)) return [];
    const half = doorWidth(prop, true) / 2;
    const [x0, x1] = [prop.x - prop.w / 2, prop.x + prop.w / 2];
    if (x0 < face.x || x1 > face.x + face.w) return [];
    if (prop.y - prop.h / 2 < face.y || prop.y + prop.h / 2 > face.y + face.h) return [];
    const [a0, a1] = [metres(prop.x) - half, metres(prop.x) + half];
    return [{ a0, a1, z0: 0, z1: DOOR_HEIGHT, key: `door.${String(prop.x)}` }];
  });
  return [...windows, ...doors];
}

/** Where a building block is hollow (`hollowOf`): the plan y its face's band begins at, and the cut behind it. */
interface Hollow {
  readonly back: number;
  readonly cut: Cut;
}

/**
 * The hollow of a building block (the footprint's wall, or its roof's box) whose face, on the block's south
 * edge, carries a window or glazed door another room looks through (`faceOpenings`). The room seen through the
 * opening is drawn depth-tested inside the block, so the block must not stand anywhere the camera sees through
 * the opening: it is a shell. Behind the face's band, from the floor to `WINDOW_HEAD`, the block is open from
 * end to end and through to its back, the face's depth (`faceDepth`) left standing at each end. Its face's band keeps only the
 * openings' own cuts, so the building looks as it did from outside (the camera, south of it, sees its face, its
 * ends and its roof); the block over the head stays as the building's top under its roof; and the linked room's
 * own walls bound the view inside.
 */
function hollowOf(room: Room, block: Rect): Hollow | undefined {
  const face = room.furniture.find(
    (f) =>
      FACE_SHEETS.has(f.sheet.key) &&
      holdsRect(block, f) &&
      near(f.y + f.h, block.y + block.h) &&
      faceOpenings(room, f).length > 0,
  );
  if (face === undefined) return undefined;
  const { x0, x1 } = footprint(block);
  const end = metres(faceDepth(face));
  const cut: Cut = {
    a0: x0 + end,
    a1: x1 - end,
    z0: 0,
    z1: WINDOW_HEAD,
    key: 'hollow',
  };
  return { back: metres(face.y + face.h - faceDepth(face)), cut };
}

/**
 * A building block's pieces round its `cuts` (`cutBox`), and when it is `hollow`, in two parts: the face's band,
 * cut at its openings as the face is, and the rest of the block behind it, `<name>.back`, cut by the hollow and
 * by any window across it in the building's side.
 */
function blockPieces(
  name: string,
  wash: WashKey,
  f: Footprint,
  height: number,
  cuts: readonly Cut[],
  hollow: Hollow | undefined,
): Box[] {
  if (hollow === undefined) return cutBox(name, wash, f, height, cuts);
  const across = cuts.filter((cut) => cut.along === 'y');
  return [
    ...cutBox(name, wash, { ...f, y0: hollow.back }, height, cuts),
    ...cutBox(`${name}.back`, wash, { ...f, y1: hollow.back }, height, [hollow.cut, ...across]),
  ];
}

/**
 * The roof over a building's `eaves` box. A gable roof (the back garden's):
 * the ridge runs along the longer axis, rises at `ROOF_PITCH` from the eaves
 * to `ROOF_RISE_MAX` at most, and the roof overhangs the walls by
 * `ROOF_OVERHANG`. A `strip` (the front garden's, which lies between the
 * camera and the room) is one slope, from the eaves at its north edge to
 * `ROOF_STRIP_LOW` at its south.
 */
export function roofOf(name: string, eaves: Box, strip: boolean): Roof {
  const { wash, x0, x1, y0, y1, z1 } = eaves;
  if (strip) {
    const form = { kind: 'slope', high: 'N' } as const;
    return { name, wash, x0, x1, y0, y1, low: ROOF_STRIP_LOW, high: z1, form };
  }
  const axis = x1 - x0 >= y1 - y0 ? 'x' : 'y';
  const outer = {
    x0: x0 - ROOF_OVERHANG,
    x1: x1 + ROOF_OVERHANG,
    y0: y0 - ROOF_OVERHANG,
    y1: y1 + ROOF_OVERHANG,
  };
  const across = axis === 'x' ? outer.y1 - outer.y0 : outer.x1 - outer.x0;
  const rise = Math.min(ROOF_RISE_MAX, (across / 2) * Math.tan(ROOF_PITCH));
  return { name, wash, ...outer, low: z1, high: z1 + rise, form: { kind: 'gable', axis } };
}

/**
 * The box of a prop that stands as a model (the shed's workbench, planting
 * table and the front garden's bicycle): over the prop's footprint, as tall as its 2D frame rises
 * above it (the frame's logical px less the footprint's depth, the top face), or as its
 * `PROP_MODELS` entry says. Not a wall of the room: the 2D game walks through a prop, and the 3D
 * world's body is stopped by this footprint through solids.ts `bodyRoom`.
 */
export function propBox(prop: Prop): Box | undefined {
  const stands = PROP_MODELS[prop.key];
  if (stands === undefined) return undefined;
  const { sheet, model, scale = 1 } = stands;
  const frame = heightMetres(sheet.frameHeight / sheetPxPerLogical(sheet) - prop.h);
  const height = (stands.height ?? frame) * scale;
  const rect = { x: prop.x - prop.w / 2, y: prop.y - prop.h / 2, w: prop.w, h: prop.h };
  const { x0, x1, y0, y1 } = footprint(rect);
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [hw, hd] = [((x1 - x0) / 2) * scale, ((y1 - y0) / 2) * scale];
  const fit = { x0: cx - hw, x1: cx + hw, y0: cy - hd, y1: cy + hd };
  return { ...box(`prop.${prop.key}`, 'wood', fit, 0, height, false), model };
}

/** True if no part of `r` is inside `bounds`: ground beyond the walkable floor, as the front garden's road. */
const beyond = (r: Rect, bounds: Rect): boolean =>
  r.x + r.w <= bounds.x ||
  r.x >= bounds.x + bounds.w ||
  r.y + r.h <= bounds.y ||
  r.y >= bounds.y + bounds.h;

/**
 * The 3D plan of a room. Walls are the room's `walls` extruded; a wall that
 * is a solid piece of furniture's own rect (a hallway block, a counter, a
 * greenhouse) is that piece's box and not a wall. A door prop that sits in a
 * band of wall opens it over the door's span, `DOOR_HEIGHT` high, and a window
 * opens the top wall from `WINDOW_SILL` to `WINDOW_HEAD`. A door against a
 * building (the garden's doors into the house, shed and greenhouse) cuts
 * nothing. Doors are interacted with, not walked through: the 2D collision is
 * solid across them, so a door's opening is the part of the wall's footprint
 * the pieces leave clear.
 */
export function roomPlan3d(room: Room): RoomPlan3d {
  const { bounds, key } = room;
  const surfaces = SURFACES[key];
  const solidPieces = furnitureWalls(room.furniture);
  const walls = room.walls
    .map((rect, index) => ({ rect, index }))
    .filter(({ rect }) => !solidPieces.some((piece) => sameRect(piece, rect)));

  const cuts = new Map<number, Cut[]>();
  const throughWalls = new Set<number>();
  const openings: Opening[] = [];
  const open = (
    index: number,
    rect: Rect,
    kind: Opening['kind'],
    name: string,
    cut: Cut,
    glazed = false,
  ): void => {
    cuts.set(index, [...(cuts.get(index) ?? []), cut]);
    openings.push({
      ...openingOf(name, kind, footprint(drawnRect(room, rect)), cut),
      ...(glazed ? { glazed } : {}),
    });
  };

  for (const prop of room.props) {
    if (prop.wall === undefined) continue;
    const host = walls.find(({ rect }) => isBand(rect) && contains(rect, prop.x, prop.y));
    if (host === undefined) {
      // A building whose door another room looks through is cut at the door through its face's band, behind which
      // it is hollow (`hollowOf`), and every other wall behind it (north of it) is cut through, so that room shows
      // behind the door. The pieces of each wall so cut are drawn as one inked mesh (their `group`), so no outline
      // runs along the cut's edges.
      if (!linkedFaceCentres(key).includes(prop.x)) continue;
      const half = doorWidth(prop, true) / 2;
      for (const { rect, index } of walls) {
        if (rect.x > prop.x || rect.x + rect.w <= prop.x || rect.y > prop.y) continue;
        const cut: Cut = {
          a0: metres(prop.x) - half,
          a1: metres(prop.x) + half,
          z0: 0,
          z1: DOOR_HEIGHT,
          key: `door.${String(prop.x)}`,
        };
        cuts.set(index, [...(cuts.get(index) ?? []), cut]);
        throughWalls.add(index);
      }
      continue;
    }
    const alongX = host.rect.w >= host.rect.h;
    const centre = metres(alongX ? prop.x : prop.y);
    const half = doorWidth(prop, alongX) / 2;
    const f = footprint(host.rect);
    const cut: Cut = {
      a0: Math.max(centre - half, alongX ? f.x0 : f.y0),
      a1: Math.min(centre + half, alongX ? f.x1 : f.y1),
      z0: 0,
      z1: DOOR_HEIGHT,
      key: prop.key,
    };
    open(host.index, host.rect, 'door', prop.key, cut, isGlazedDoor(prop));
  }

  // A building whose face window another room looks through is cut at that window, sill to head, as its face is
  // (`faceOpenings`), and is hollow behind its face (`hollowOf`); a window in its side is cut clean across it.
  for (const { window, cut } of linkedWindowCuts(room)) {
    const hosts = walls.filter(({ rect }) => holdsRect(rect, window));
    for (const { rect, index } of walls) {
      // A window in a building's side is cut clean across the block, so a band of the ring that runs along the block's far side (the low fence on its west edge) is cut at the same span.
      const flush =
        window.side !== undefined &&
        hosts.some((h) => overlaps(h.rect, rect)) &&
        rect.y <= window.y &&
        rect.y + rect.h >= window.y + window.h;
      if (!hosts.some((h) => h.index === index) && !flush) continue;
      cuts.set(index, [...(cuts.get(index) ?? []), cut]);
      throughWalls.add(index);
    }
  }

  room.windows.forEach((window, n) => {
    const side = window.wall ?? 'N';
    const host = walls.find(({ rect }) => {
      if (!isBand(rect)) return false;
      if (side === 'N') return rect.w >= rect.h && near(rect.y, bounds.y);
      if (side === 'S') return rect.w >= rect.h && near(rect.y + rect.h, bounds.y + bounds.h);
      if (side === 'W') return rect.h > rect.w && near(rect.x, bounds.x);
      return rect.h > rect.w && near(rect.x + rect.w, bounds.x + bounds.w);
    });
    if (host === undefined) return;
    const alongX = side === 'N' || side === 'S';
    const f = footprint(host.rect);
    const name = `window.${String(n)}`;
    const cut: Cut = {
      a0: Math.max(metres(window.x), alongX ? f.x0 : f.y0),
      a1: Math.min(metres(window.x + window.w), alongX ? f.x1 : f.y1),
      z0: windowSill(room.key, { index: n }),
      z1: WINDOW_HEAD,
      key: name,
    };
    open(host.index, host.rect, 'window', name, cut);
  });

  const wallBoxes = walls.flatMap(({ rect, index }) => {
    const height = wallHeightOf(room, rect);
    const ring = ringWalls(bounds).some((r) => sameRect(r, rect));
    const wash = ring ? surfaces.wall : 'render';
    const wallCuts = (cuts.get(index) ?? []).map((cut) =>
      cut.z0 === 0 ? { ...cut, z1: Math.min(cut.z1, height) } : cut,
    );
    const name = `wall.${String(index)}`;
    const hollow = ring ? undefined : hollowOf(room, rect);
    const side = sideOf(rect, bounds);
    const pieces = blockPieces(
      name,
      wash,
      footprint(drawnRect(room, rect)),
      height,
      wallCuts,
      hollow,
    ).map((piece): WallBox => ({ ...piece, side }));
    return throughWalls.has(index) || hollow !== undefined
      ? pieces.map((piece) => ({ ...piece, group: name }))
      : pieces;
  });

  const floor = [box('floor', surfaces.floor, footprint(bounds), -FLOOR_THICKNESS, 0, false)];
  const furniture: Box[] = [];
  const roofs: Roof[] = [];
  room.furniture.forEach((piece, index) => {
    if (!isBoxed(piece)) return;
    const built = furnitureBox(piece, index, key);
    if (ROOF_SHEETS.has(piece.sheet.key)) {
      const strip = key === 'frontGarden';
      roofs.push(roofOf(`roof.${String(index)}.${piece.sheet.key}`, built, strip));
      if (strip) return;
    }
    const faceCuts = faceOpenings(room, piece);
    const hollow = ROOF_SHEETS.has(piece.sheet.key) ? hollowOf(room, piece) : undefined;
    if (faceCuts.length > 0 || hollow !== undefined) {
      const parts = blockPieces(
        built.name,
        built.wash,
        { x0: built.x0, x1: built.x1, y0: built.y0, y1: built.y1 },
        built.z1,
        faceCuts,
        hollow,
      ).map((part) => ({
        ...part,
        solid: built.solid,
        group: built.name,
      }));
      furniture.push(...parts);
      return;
    }
    if (piece.flat === true && beyond(piece, bounds)) {
      floor.push({ ...built, z0: -FLOOR_THICKNESS, z1: 0 });
    } else {
      furniture.push(built);
    }
  });
  furniture.push(...room.props.flatMap((prop) => propBox(prop) ?? []));

  return {
    key,
    floor,
    walls: wallBoxes,
    furniture,
    roofs,
    openings,
    anchors: room.props.map((prop) => ({
      key: prop.key,
      label: prop.label,
      x: metres(prop.x),
      y: metres(prop.y),
      z: ANCHOR_HEIGHT,
      width: metres(prop.w),
      depth: metres(prop.h),
      ...(prop.wall === undefined ? {} : { wall: prop.wall }),
    })),
    playerStart: { x: metres(room.playerStart.x), y: metres(room.playerStart.y) },
  };
}
