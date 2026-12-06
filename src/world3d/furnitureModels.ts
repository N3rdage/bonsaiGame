/**
 * The shapes the 3D world gives furniture, as pure data: each kind of piece is
 * a handful of rounded boxes, cylinders, cones and balls in metres with an object-palette colour,
 * built in code; the pack kinds (packModels.ts) are a plain box here, drawn until
 * their file's model arrives. A model is
 * drawn once per kind and stood wherever that kind repeats (renderer.ts, thin
 * instances), scaled from its nominal `size` to the footprint and height the
 * room data gives the piece. Frame as plan.ts's: x east, y south, z up, the
 * middle of the footprint at x 0, y 0 and the floor at z 0.
 */

import type { ObjectKey } from './look';
import { PACK_MODELS, isPackKind, packVertices, type PackKind } from './packModels';
import type { WashKey } from './plan';
import {
  ballVertexCount,
  coneVertexCount,
  cylinderVertexCount,
  roundedBoxVertexCount,
  torusVertexCount,
} from './shapes';

/** The kinds of furniture that have a model: the player's placeables, the shed's clutter, the lounge's dressing and the pack's pieces. */
export type FurnitureKind =
  | 'pedestal'
  | 'floor_shelf'
  | 'shelf'
  | 'tools'
  | 'watering_can'
  | 'storage'
  | 'lawnmower'
  | 'wheelbarrow'
  | 'hose_reel'
  | 'bucket'
  | 'workbench'
  | 'planting_table'
  | 'bicycle'
  | 'bookcase'
  | 'potted_plant'
  | 'fireplace'
  | 'hall_table'
  | 'coat_rack'
  | 'boot_tray'
  | 'umbrella_stand'
  | 'study_rug'
  | 'desk_chair'
  | 'reading_lamp'
  | 'waste_basket'
  | 'catalogue_box'
  | 'compost_bag'
  | 'clay_pot_stack'
  | 'can_and_hose'
  | 'hanging_basket'
  | 'thermometer'
  | 'water_butt'
  | 'garden_bench'
  | 'bird_bath'
  | 'terracotta_pots'
  | 'front_planter'
  | 'wheelie_bin'
  | 'letterbox'
  | PackKind;

/** A box of a model: its corners relative to the middle of the footprint at the floor, and its wash. */
export interface ModelPart {
  readonly wash: WashKey;
  /** A pane of glass: drawn translucent and without ink, its `wash` only a fallback. */
  readonly glass?: boolean;
  /**
   * What the part's box holds: a rounded or sharp box when absent, else a
   * cylinder, a cone or a ball filling the box, a cylinder or cone standing
   * on `z0` with its axis along z; a `tube`, a round bar whose axis runs between two
   * opposite corners of the box's x-z face (the box's y is its diameter); or a `ring`, a
   * torus in the x-z plane as wide as the box, its tube the box's y thick.
   */
  readonly shape?: 'cylinder' | 'cone' | 'ball' | 'tube' | 'ring';
  /** A tube's axis rises from (`x0`, `z0`) to (`x1`, `z1`) when true, falls from (`x0`, `z1`) to (`x1`, `z0`) when false. */
  readonly rise?: boolean;
  /** A cone's top as wide as this fraction of its base, 0 (a point) when absent. */
  readonly taper?: number;
  /** Rounds a box's edges to this radius, metres, at most half its smallest extent; without it the box is sharp. */
  readonly radius?: number;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly z0: number;
  readonly z1: number;
}

/** A box of a furniture model: a `ModelPart` coloured from the object palette (look.ts) rather than a wash. */
export type FurniturePart = Omit<ModelPart, 'wash'> & { readonly object: ObjectKey };

/** A kind's model: the footprint and height its parts are drawn for. The tallest part ends at `size.h`. */
export interface FurnitureModel {
  readonly size: { readonly w: number; readonly d: number; readonly h: number };
  readonly parts: readonly FurniturePart[];
}

/**
 * The sheets of room furniture that are drawn as a model, by the kind they
 * stand for. The workbench, planting table and bicycle are props, not furniture
 * (plan.ts's `propBox`), so they are not here.
 */
export const MODELLED_SHEETS: Readonly<Record<string, FurnitureKind>> = {
  spr_pedestal: 'pedestal',
  spr_floor_shelf: 'floor_shelf',
  spr_shelf: 'shelf',
  spr_tools: 'tools',
  spr_watering_can: 'watering_can',
  spr_storage: 'storage',
  spr_lawnmower: 'lawnmower',
  spr_wheelbarrow: 'wheelbarrow',
  spr_hose_reel: 'hose_reel',
  spr_bucket: 'bucket',
  spr_sofa: 'sofa',
  spr_armchair: 'armchair',
  spr_coffee_table: 'coffee_table',
  spr_bookcase: 'bookcase',
  spr_floor_lamp: 'floor_lamp',
  spr_bed_double: 'bed',
  spr_bedside_table: 'bedside_table',
  spr_chest_of_drawers: 'chest',
  spr_potted_plant: 'potted_plant',
  spr_fireplace: 'fireplace',
  spr_side_table: 'side_table',
  spr_desk: 'desk',
  spr_bookshelf: 'low_bookcase',
  spr_counter: 'counter',
  spr_counter_v: 'counter_v',
  spr_runner: 'runner_rug',
  spr_hall_table: 'hall_table',
  spr_coat_rack: 'coat_rack',
  spr_boot_tray: 'boot_tray',
  spr_umbrella_stand: 'umbrella_stand',
  spr_study_rug: 'study_rug',
  spr_desk_chair: 'desk_chair',
  spr_reading_lamp: 'reading_lamp',
  spr_waste_basket: 'waste_basket',
  spr_catalogue_box: 'catalogue_box',
  spr_compost_bag: 'compost_bag',
  spr_clay_pot_stack: 'clay_pot_stack',
  spr_can_and_hose: 'can_and_hose',
  spr_hanging_basket: 'hanging_basket',
  spr_thermometer: 'thermometer',
  spr_water_butt: 'water_butt',
  spr_garden_bench: 'garden_bench',
  spr_bird_bath: 'bird_bath',
  spr_terracotta_pots: 'terracotta_pots',
  spr_front_planter: 'front_planter',
  spr_wheelie_bin: 'wheelie_bin',
  spr_letterbox: 'letterbox',
};

/** The most a furniture box's edges are rounded: a few cm on a big slab; a thin plank or pole rounds to a third of its thickness. */
const ROUNDING = 0.03;

/** A box `w` wide, `d` deep and `h` tall, its middle over (`x`, `y`) and its bottom at `z`, its edges rounded to suit its size. */
function block(
  object: ObjectKey,
  [w, d, h]: readonly [number, number, number],
  [x, y, z]: readonly [number, number, number] = [0, 0, 0],
): FurniturePart {
  return {
    object,
    x0: x - w / 2,
    x1: x + w / 2,
    y0: y - d / 2,
    y1: y + d / 2,
    z0: z,
    z1: z + h,
    radius: Math.min(ROUNDING, Math.min(w, d, h) / 3),
  };
}

/**
 * A thin plank, pole or bar of a garden piece: a sharp box (24 vertices, where a rounded one is
 * up to 216), for parts too slim to show a rounded edge.
 */
function slat(
  object: ObjectKey,
  [w, d, h]: readonly [number, number, number],
  [x, y, z]: readonly [number, number, number] = [0, 0, 0],
): FurniturePart {
  return { object, x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2, z0: z, z1: z + h };
}

/** A cylinder, or a cone narrowing to `taper` of its base at the top, `diameter` wide and `h` tall, its axis over (`x`, `y`) and its bottom at `z`. */
function column(
  object: ObjectKey,
  [diameter, h]: readonly [number, number],
  [x, y, z]: readonly [number, number, number],
  taper?: number,
): FurniturePart {
  return {
    object,
    shape: taper === undefined ? 'cylinder' : 'cone',
    ...(taper === undefined ? {} : { taper }),
    x0: x - diameter / 2,
    x1: x + diameter / 2,
    y0: y - diameter / 2,
    y1: y + diameter / 2,
    z0: z,
    z1: z + h,
  };
}

/** A ball `diameter` across, its middle over (`x`, `y`) and its bottom at `z`. */
function ball(
  object: ObjectKey,
  diameter: number,
  [x, y, z]: readonly [number, number, number],
): FurniturePart {
  const r = diameter / 2;
  return {
    object,
    shape: 'ball',
    x0: x - r,
    x1: x + r,
    y0: y - r,
    y1: y + r,
    z0: z,
    z1: z + diameter,
  };
}

/** The thickness of a plank or a pole, metres. */
const PLANK = 0.04;

/** The pedestal: 0.5 m square and 0.5625 m tall (12 px at the scale rule), a plinth, a column and a top slab. */
const PEDESTAL_SIZE = { w: 0.5, d: 0.5, h: 0.5625 } as const;
const PEDESTAL_PLINTH = 0.06;
const PEDESTAL_SLAB = 0.06;
const PEDESTAL_COLUMN = 0.3;

/** The floor shelf: 1 m by 0.5 m and 0.375 m tall (8 px), a top, a lower shelf and an end panel at each end. */
const FLOOR_SHELF_SIZE = { w: 1, d: 0.5, h: 0.375 } as const;
const FLOOR_SHELF_LOWER = 0.1;

/** The shed's wall shelf: 0.75 m wide, 0.25 m deep and 0.5625 m tall (12 px), three planks between two uprights. */
const SHELF_SIZE = { w: 0.75, d: 0.25, h: 0.5625 } as const;

/**
 * The tool rack: 1 m wide and 0.125 m deep, 1.5 m tall (32 px), a board on the wall with pegs, a
 * spade and a rake standing on their heads against it, and a hand fork, a trowel and a pair of
 * shears hung on the pegs.
 */
const TOOLS_SIZE = { w: 1, d: 0.125, h: 1.5 } as const;
const RACK_BOARD = { z: 0.7, h: 0.6, d: 0.03 } as const;
/** The depth a hung tool's middle is at: in front of the board and the pegs. */
const RACK_TOOL_Y = 0.03;

/** The watering can: 0.5 m wide and 0.1875 m deep, 0.28125 m tall (6 px), a body, a spout and a handle. */
const CAN_SIZE = { w: 0.5, d: 0.1875, h: 0.28125 } as const;

/**
 * The storage unit: 0.375 m deep and 1.5 m long, 1.40625 m tall (30 px), open shelves on a back
 * panel with bags on the lowest, stacks of pots on the next and small pots and a bag on the third.
 * It stands on the west wall, so its back is the west (-x) edge and its front faces east.
 */
const STORAGE_SIZE = { w: 0.375, d: 1.5, h: 1.40625 } as const;
const STORAGE_BACK = 0.03;
/** The bottom of each of the unit's three shelves above its floor; its top plank closes the frame. */
const STORAGE_SHELVES = { low: 0.1, mid: 0.5, high: 0.9 } as const;

/** The lawnmower: 0.875 m long, 0.5 m across and 0.9375 m tall (28 x 16 px, 20 tall), its handle at the west end. */
const MOWER_SIZE = { w: 0.875, d: 0.5, h: 0.9375 } as const;

/** The wheelbarrow: 1.25 m long, 0.5 m across and 0.5625 m tall (40 x 16 px, 12 tall), its wheel at the east end and its handles at the west. */
const BARROW_SIZE = { w: 1.25, d: 0.5, h: 0.5625 } as const;

/** The hose reel: 0.625 m wide, 0.375 m deep and 0.75 m tall (20 x 12 px, 16 tall), a coiled hose on a frame, facing south. */
const REEL_SIZE = { w: 0.625, d: 0.375, h: 0.75 } as const;

/** The bucket: 0.375 m across and tall (12 px, 8 tall). */
const BUCKET_SIZE = { w: 0.375, d: 0.375, h: 0.375 } as const;

/**
 * How tall the shed's two tables stand, metres. A feel number (backlog #506, #516), not the scale
 * rule's 0.94 m: the player is drawn at 70% (character.ts's AVATAR_SCALE), 1.21 m, so a top at the
 * player's waist, where hands work, is 0.65 m.
 */
export const TABLE_HEIGHT = 0.65;

/**
 * The workbench: 1.75 m by 0.625 m, its top `TABLE_HEIGHT` up on four legs with a lower shelf,
 * a vice at the left end, a mallet and a stack of three pots on it; the stack is the tallest.
 */
const BENCH_ITEMS = 0.21;
export const WORKBENCH_HEIGHT = TABLE_HEIGHT + BENCH_ITEMS;
const BENCH_SIZE = { w: 1.75, d: 0.625, h: WORKBENCH_HEIGHT } as const;
const TABLE_TOP = 0.06;
const LEG = 0.06;

/**
 * The planting table: 1.5 m by 0.625 m, its top and a soil tray in a wooden frame reaching
 * `TABLE_HEIGHT` on four legs, and on it three small pots and a trowel; the pots are the tallest.
 */
const TRAY_RAISE = 0.05;
const POT_HEIGHT = 0.12;
export const PLANTING_TABLE_HEIGHT = TABLE_HEIGHT - TRAY_RAISE + POT_HEIGHT;
const TABLE_SIZE = { w: 1.5, d: 0.625, h: PLANTING_TABLE_HEIGHT } as const;
const TABLE_POTS: readonly (readonly [number, number])[] = [
  [0.2, -0.12],
  [0.38, 0.1],
  [0.56, -0.1],
];

/**
 * How much of its footprint and frame the bicycle is drawn at, length, width and height together.
 * A feel number (#506, #516): at the scale rule's size the saddle stood as high as the player
 * (1.21 m), so the whole bike is drawn at 70% and its saddle sits near the player's waist.
 */
export const BICYCLE_SCALE = 0.7;

/**
 * The shop's bicycle as modelled at the scale rule's size (its instance is drawn at
 * `BICYCLE_SCALE` of it): 1.7 m long, 0.25 m across and 1 m tall, two wheels a metre apart and a
 * frame between them, its long side along x. Each wheel is a torus tyre with two crossed spokes
 * and a hub, each frame tube a round bar between two joints, a saddle and handlebars on top.
 */
const BICYCLE_SIZE = { w: 1.7, d: 0.25, h: 1 } as const;
const WHEEL_RADIUS = 0.35;
const TYRE = 0.05;
const TUBE = 0.045;
const SPOKE = 0.012;
const BIKE_HUBS = [-0.5, 0.5] as const;
const BIKE_CRANK: readonly [number, number] = [-0.08, 0.3];
const BIKE_SEAT: readonly [number, number] = [-0.3, 0.85];
const BIKE_HEAD: readonly [number, number] = [0.38, 0.88];

/** A round bar `diameter` across between two joints, each given as [x, z] in the plane y 0. */
function bar(
  object: ObjectKey,
  diameter: number,
  from: readonly [number, number],
  to: readonly [number, number],
): FurniturePart {
  return {
    object,
    shape: 'tube',
    rise: (to[0] - from[0]) * (to[1] - from[1]) >= 0,
    x0: Math.min(from[0], to[0]),
    x1: Math.max(from[0], to[0]),
    y0: -diameter / 2,
    y1: diameter / 2,
    z0: Math.min(from[1], to[1]),
    z1: Math.max(from[1], to[1]),
  };
}

/** A wheel centred on x `hx`: a torus tyre, two crossed spokes and a brass hub. */
function wheel(hx: number): FurniturePart[] {
  // A spoke runs corner to corner of its box, so each end sits `reach` times root 2 from the hub: on the tyre's centre line.
  const reach = (WHEEL_RADIUS - TYRE / 2) / Math.SQRT2;
  return [
    {
      object: 'ink',
      shape: 'ring',
      x0: hx - WHEEL_RADIUS,
      x1: hx + WHEEL_RADIUS,
      y0: -TYRE / 2,
      y1: TYRE / 2,
      z0: 0,
      z1: 2 * WHEEL_RADIUS,
    },
    bar('woodDark', SPOKE, [hx - reach, WHEEL_RADIUS - reach], [hx + reach, WHEEL_RADIUS + reach]),
    bar('woodDark', SPOKE, [hx - reach, WHEEL_RADIUS + reach], [hx + reach, WHEEL_RADIUS - reach]),
    ball('brass', 0.06, [hx, 0, WHEEL_RADIUS - 0.03]),
  ];
}

/**
 * The tall bookcase: 0.875 m wide, 0.375 m deep and 1.78125 m tall (28 x 12 px, 38 tall), its back
 * along the north edge (-y) and its front open to the south: a plinth, two sides, a back, a top and
 * four shelves, with books standing on three of them.
 */
const BOOKCASE_SIZE = { w: 0.875, d: 0.375, h: 1.78125 } as const;
const BOOKCASE_PLINTH = 0.1;
const BOOKCASE_SIDE = 0.04;
const BOOKCASE_SHELVES = [0.1, 0.5, 0.9, 1.3] as const;
/** The books of the three upper shelves: each one's colour, width and height, in a row from the west side. */
const BOOKCASE_BOOKS: readonly (readonly (readonly [ObjectKey, number, number])[])[] = [
  [
    ['book1', 0.06, 0.3],
    ['book2', 0.07, 0.34],
    ['book3', 0.05, 0.28],
    ['book4', 0.08, 0.32],
  ],
  [
    ['book5', 0.07, 0.32],
    ['book1', 0.05, 0.26],
    ['book4', 0.08, 0.34],
  ],
  [
    ['book2', 0.06, 0.3],
    ['book3', 0.08, 0.34],
    ['book5', 0.05, 0.27],
  ],
];
/** The potted plant: 0.625 m wide, 0.5 m deep and 1.125 m tall (20 x 16 px, 24 tall), a round terracotta pot, a stem and balls of foliage. */
const PLANT_SIZE = { w: 0.625, d: 0.5, h: 1.125 } as const;

/**
 * The fireplace: 1 m wide, 0.75 m deep and `MANTEL_HEIGHT` tall (32 x 24 px; plan.ts draws it at
 * the player's chest, not the sprite's 0.94 m), its back along the north edge (-y) and its firebox
 * open to the south: a stone hearth slab stepping out in front, two jambs and a lintel round a
 * dark firebox with three logs in it, and a wooden mantel shelf over the top, overhanging the
 * surround at the front. The shelf's top is where the displayed tree stands.
 */
const FIREPLACE_SIZE = { w: 1, d: 0.75, h: 0.8 } as const;
const HEARTH = 0.06;
const SURROUND_DEPTH = 0.5;
const SURROUND_WIDTH = 0.9;
const JAMB = 0.2;
const FIREBOX_HEIGHT = 0.57;
const SHELF_DEPTH = 0.6;
const SHELF_THICKNESS = 0.05;

/** The books of the upper shelf `n`, standing on its plank from the west side with a hair between them, their spines 2 cm short of the open front. */
function books(n: number): FurniturePart[] {
  const shelf = BOOKCASE_SHELVES[n + 1] ?? 0;
  const { w, d } = BOOKCASE_SIZE;
  let x = -w / 2 + BOOKCASE_SIDE + 0.02;
  return (BOOKCASE_BOOKS[n] ?? []).map(([object, width, height]) => {
    const part = block(object, [width, d - 0.1, height], [x + width / 2, 0.03, shelf + PLANK]);
    x += width + 0.01;
    return part;
  });
}

/** A bar `width` wide on the tool rack's board at `x`, its top at `z`, standing out in front of the board for tools to hang on. */
function rackPeg(x: number, width: number, z: number): FurniturePart {
  const face = -TOOLS_SIZE.d / 2 + RACK_BOARD.d;
  return block('woodDark', [width, 0.05, 0.03], [x, face + 0.025, z - 0.03]);
}

/** The four legs of a table `w` by `d` tall `h`, one at each corner. */
function legs(w: number, d: number, h: number): FurniturePart[] {
  const [x, y] = [(w - LEG) / 2, (d - LEG) / 2];
  return [
    block('wood', [LEG, LEG, h], [-x, -y, 0]),
    block('wood', [LEG, LEG, h], [x, -y, 0]),
    block('wood', [LEG, LEG, h], [-x, y, 0]),
    block('wood', [LEG, LEG, h], [x, y, 0]),
  ];
}

/** The storage unit's frame and what it holds: the back panel, two ends, the shelves and the top, then bags, stacks of pots and small pots. */
function storageParts(): FurniturePart[] {
  const { w, d, h } = STORAGE_SIZE;
  const low = STORAGE_SHELVES.low + PLANK;
  const mid = STORAGE_SHELVES.mid + PLANK;
  const high = STORAGE_SHELVES.high + PLANK;
  const row = [-0.45, 0, 0.45] as const;
  return [
    slat('woodDark', [STORAGE_BACK, d, h], [-(w - STORAGE_BACK) / 2, 0, 0]),
    ...[-1, 1].map((side) => slat('wood', [w, PLANK, h], [0, (side * (d - PLANK)) / 2, 0])),
    ...[...Object.values(STORAGE_SHELVES), h - PLANK].map((z) =>
      slat('wood', [w, d - 2 * PLANK, PLANK], [0, 0, z]),
    ),
    block('wicker', [0.22, 0.38, 0.3], [-0.04, -0.5, low]),
    block('cream', [0.22, 0.36, 0.26], [-0.04, 0, low]),
    block('wicker', [0.22, 0.38, 0.3], [-0.04, 0.5, low]),
    ...row.flatMap((y) => [
      column('terracotta', [0.22, 0.15], [0.02, y, mid]),
      column('terracotta', [0.18, 0.15], [0.02, y, mid + 0.15]),
    ]),
    ...[-0.6, -0.4, -0.2, 0].map((y) => column('terracotta', [0.14, 0.1], [0.02, y, high])),
    block('wicker', [0.22, 0.38, 0.3], [-0.04, 0.5, high]),
  ];
}

/**
 * The hallway's console table: 0.5 m wide and 0.375 m deep (16 x 12 px), its top 0.75 m high
 * (the sprite's 16 px height): a wooden top on four thin legs, with a dark drawer front under
 * the top and a brass knob on it, both on the south face, the way the room faces. A small
 * bonsai in a glazed pot stands on the top, so the piece is drawn 1.09 m tall.
 */
const HALL_TABLE_TOP = 0.75;
export const HALL_TABLE_DRAWN_HEIGHT = 1.09;
const HALL_TABLE_SIZE = { w: 0.5, d: 0.375, h: HALL_TABLE_DRAWN_HEIGHT } as const;
const HALL_TOP = 0.04;
const HALL_LEG = 0.04;
const HALL_DRAWER = 0.1;

/** The console's four legs, its drawer front, its top, the drawer's knob, and the bonsai on the top. */
function hallTableParts(): FurniturePart[] {
  const { w, d } = HALL_TABLE_SIZE;
  const [x, y] = [(w - HALL_LEG) / 2 - 0.01, (d - HALL_LEG) / 2 - 0.01];
  const under = HALL_TABLE_TOP - HALL_TOP;
  const drawer = under - HALL_DRAWER;
  return [
    block('wood', [HALL_LEG, HALL_LEG, under], [-x, -y, 0]),
    block('wood', [HALL_LEG, HALL_LEG, under], [x, -y, 0]),
    block('wood', [HALL_LEG, HALL_LEG, under], [-x, y, 0]),
    block('wood', [HALL_LEG, HALL_LEG, under], [x, y, 0]),
    block('woodDark', [w - 2 * HALL_LEG, d - 0.04, HALL_DRAWER], [0, 0, drawer]),
    block('wood', [w, d, HALL_TOP], [0, 0, under]),
    block('brass', [0.04, 0.02, 0.03], [0, d / 2 - 0.03, drawer + 0.035]),
    column('glaze', [0.16, 0.09], [0, 0, HALL_TABLE_TOP]),
    column('soil', [0.14, 0.02], [0, 0, HALL_TABLE_TOP + 0.08]),
    column('bark', [0.025, 0.1], [0, 0, HALL_TABLE_TOP + 0.1]),
    ball('leafDark', 0.14, [0, 0, HALL_TABLE_TOP + 0.16]),
    ball('leaf', 0.12, [0.03, 0.01, HALL_TABLE_DRAWN_HEIGHT - 0.12]),
  ];
}

/** The coat rack: 0.375 m across, 0.3125 m deep and 1.6875 m tall (12 x 10 px, 36 tall), a pole on a round foot with crossed pegs near the top, a coat on one and a hat on another. */
const COAT_RACK_SIZE = { w: 0.375, d: 0.3125, h: 1.6875 } as const;

/** The boot tray: 0.5 m by 0.25 m and 0.28125 m tall (16 x 8 px, 6 tall), a low mat holding a pair of boots. */
const BOOT_TRAY_SIZE = { w: 0.5, d: 0.25, h: 0.28125 } as const;

/** The umbrella stand: 0.3125 m across and 0.5625 m tall (10 px, 12 tall), a glazed pot with two furled umbrellas. */
const UMBRELLA_STAND_SIZE = { w: 0.3125, d: 0.3125, h: 0.5625 } as const;

/** The study's rug: 1.625 x 1.125 m and as thick as a flat piece (0.01 m), a wine field in a cream border round a wine centre. */
const STUDY_RUG_SIZE = { w: 1.625, d: 1.125, h: 0.01 } as const;

/** The desk chair: 0.375 m square and 0.890625 m tall (12 px, 19 tall), a seat on four legs with a back at the east, so it faces the desk to its west. */
const CHAIR_SEAT = 0.45;
const CHAIR_TOP = 0.890625;
const DESK_CHAIR_SIZE = { w: 0.375, d: 0.375, h: CHAIR_TOP } as const;

/** The reading lamp: 0.25 m across and 1.40625 m tall (8 px, 30 tall), a round foot, a brass pole and a shade. */
const READING_LAMP_SIZE = { w: 0.25, d: 0.25, h: 1.40625 } as const;

/**
 * The waste-paper basket: 0.25 m across and 0.328125 m tall (8 px, 7 tall), a wicker pot with its
 * rim at `WASTE_BASKET_RIM`, a dark mouth standing just proud of the rim's cap (a mouth level with
 * it fights it in a pinwheel) and a crumpled sheet in it, whose top is the piece's top.
 */
const WASTE_BASKET_SIZE = { w: 0.25, d: 0.25, h: 0.328125 } as const;
const WASTE_BASKET_RIM = 0.29;
const WASTE_BASKET_PAPER = 0.07;

/** The catalogue box: 0.4375 x 0.3125 m and 0.234375 m tall (14 x 10 px, 5 tall), a cardboard box with a stack of three catalogues on it. */
const CATALOGUE_BOX_SIZE = { w: 0.4375, d: 0.3125, h: 0.234375 } as const;

/**
 * The greenhouse's dressing stands in or hangs on its glass band, the 0.5 m ring outside the
 * paved floor, never on the floor. In 3D the glass is a thin pane at the band's outer edge
 * (plan.ts `GLASS_DEPTH`) and the band inside it is floor, so a standing piece stands on that
 * floor against the glass and a hung piece hangs 1.35 m or more above it from the frame or the
 * pane, each within its footprint, the 0.4375 m of band inside the glass, never in the glass.
 */

/** The compost bag: 0.5 x 0.375 m and 0.5625 m tall (16 x 12 px, 12 tall), a sack with a folded top and a cream label. */
const COMPOST_BAG_SIZE = { w: 0.5, d: 0.375, h: 0.5625 } as const;

/** The stack of clay pots: 0.3125 m across and 0.65625 m tall (10 px, 14 tall), four terracotta pots nested. */
const POT_STACK_SIZE = { w: 0.3125, d: 0.3125, h: 0.65625 } as const;

/** The can and hose of the south band: 0.625 x 0.4375 m (the band inside the glass) and 0.375 m tall (20 x 14 px, 8 tall), a galvanised can with its handle and a coiled green hose, both on the floor. */
const CAN_AND_HOSE_SIZE = { w: 0.625, d: 0.4375, h: 0.375 } as const;

/** The hanging basket of the north band: 0.25 m wide, 0.4375 m deep (the band inside the glass), its bracket's top at 2.015625 m. */
const HANGING_BASKET_SIZE = { w: 0.25, d: 0.4375, h: 2.015625 } as const;

/** The thermometer on the east glass: 0.4375 m wide (the band inside the glass), 0.125 m deep, its plate's top at 1.78125 m. */
const THERMOMETER_SIZE = { w: 0.4375, d: 0.125, h: 1.78125 } as const;

/** The rain butt: 0.4375 x 0.375 m and 0.9375 m tall (14 x 12 px, 20 tall), a green barrel on a stone stand with a lid, a tap and a downpipe. */
const WATER_BUTT_SIZE = { w: 0.4375, d: 0.375, h: 0.9375 } as const;

/** The garden bench: 1.25 x 0.375 m and 0.84375 m tall (40 x 12 px, 18 tall), a slatted seat and back on two end frames. */
const GARDEN_BENCH_SIZE = { w: 1.25, d: 0.375, h: 0.84375 } as const;

/** The birdbath: 0.4375 m across and 0.84375 m tall (14 px, 18 tall), a stone bowl of water on a stem and foot. */
const BIRD_BATH_SIZE = { w: 0.4375, d: 0.4375, h: 0.84375 } as const;

/** The pots: 0.875 x 0.4375 m and 0.5625 m tall (28 x 14 px, 12 tall), three terracotta pots, the large one with a leafy plant and the small one in flower. */
const TERRACOTTA_POTS_SIZE = { w: 0.875, d: 0.4375, h: 0.5625 } as const;

/** The front garden's planter: 0.5 x 0.4375 m and 0.75 m tall (16 x 14 px, 16 tall), a terracotta trough with a round shrub in flower. */
const FRONT_PLANTER_SIZE = { w: 0.5, d: 0.4375, h: 0.75 } as const;

/** The wheelie bin: 0.4375 x 0.5 m and 0.9375 m tall (14 x 16 px, 20 tall), a green bin on two wheels with a lid and a handle. */
const WHEELIE_BIN_SIZE = { w: 0.4375, d: 0.5, h: 0.9375 } as const;

/** The letterbox: 0.3125 x 0.25 m and 1.125 m tall (10 x 8 px, 24 tall), a red box with a zinc lid on a wooden post. */
const LETTERBOX_SIZE = { w: 0.3125, d: 0.25, h: 1.125 } as const;

/** One boot of the tray's pair: a leg standing on the mat and a toe pointing south, the way the room faces. */
function boot(x: number): FurniturePart[] {
  return [
    column('bark', [0.1, BOOT_TRAY_SIZE.h - 0.03], [x, -0.03, 0.03]),
    slat('bark', [0.1, 0.09, 0.05], [x, 0.03, 0.03]),
  ];
}

const { w: PW, d: PD, h: PH } = PEDESTAL_SIZE;
const { w: FW, d: FD, h: FH } = FLOOR_SHELF_SIZE;
const { w: SW, d: SD, h: SH } = SHELF_SIZE;
const { w: HW, d: HD, h: HH } = FIREPLACE_SIZE;
/** The fireplace's surround: the middle of its depth, against the north edge, and where its firebox ends and its lintel begins. */
const SURROUND_Y = -HD / 2 + SURROUND_DEPTH / 2;
const SURROUND_TOP = HEARTH + FIREBOX_HEIGHT;
const FIREBOX_WIDTH = SURROUND_WIDTH - 2 * JAMB;

/**
 * What a pack kind draws while its file loads or if it does not: a plain wood box over
 * the piece's own size, which the model is scaled to once it has loaded.
 */
function packFallback(kind: PackKind): FurnitureModel {
  const { w, d, h } = PACK_MODELS[kind].size;
  return {
    size: { w, d, h },
    parts: [{ object: 'wood', x0: -w / 2, x1: w / 2, y0: -d / 2, y1: d / 2, z0: 0, z1: h }],
  };
}

export const FURNITURE_MODELS: Readonly<Record<FurnitureKind, FurnitureModel>> = {
  side_table: packFallback('side_table'),
  desk: packFallback('desk'),
  low_bookcase: packFallback('low_bookcase'),
  sofa: packFallback('sofa'),
  armchair: packFallback('armchair'),
  coffee_table: packFallback('coffee_table'),
  floor_lamp: packFallback('floor_lamp'),
  bed: packFallback('bed'),
  bedside_table: packFallback('bedside_table'),
  chest: packFallback('chest'),
  counter: packFallback('counter'),
  counter_v: packFallback('counter_v'),
  runner_rug: packFallback('runner_rug'),
  hall_table: { size: HALL_TABLE_SIZE, parts: hallTableParts() },
  coat_rack: {
    size: COAT_RACK_SIZE,
    parts: [
      column('woodDark', [0.3, 0.04], [0, 0, 0]),
      column('wood', [0.04, 1.6], [0, 0, 0.04]),
      ball('brass', 0.05, [0, 0, COAT_RACK_SIZE.h - 0.05]),
      slat('woodDark', [0.34, 0.03, 0.03], [0, 0, 1.5]),
      slat('woodDark', [0.03, 0.28, 0.03], [0, 0, 1.56]),
      // The coat hangs from the west peg, the hat sits on the east one.
      slat('coatCloth', [0.14, 0.05, 0.72], [-0.1, 0, 0.8]),
      slat('coatClothLight', [0.14, 0.05, 0.04], [-0.1, 0, 1.46]),
      column('ink', [0.2, 0.02], [0.085, 0, 1.53]),
      column('ink', [0.11, 0.09], [0.085, 0, 1.55]),
    ],
  },
  boot_tray: {
    size: BOOT_TRAY_SIZE,
    parts: [slat('soot', [0.5, 0.25, 0.03]), ...boot(-0.13), ...boot(0.13)],
  },
  umbrella_stand: {
    size: UMBRELLA_STAND_SIZE,
    parts: [
      column('glaze', [0.3, 0.4], [0, 0, 0]),
      column('ink', [0.26, 0.008], [0, 0, 0.398]),
      slat('woodDark', [0.03, 0.03, 0.52], [-0.06, -0.03, 0.0425]),
      column('umbrellaBlue', [0.1, 0.3], [-0.06, -0.03, 0.24], 0.1),
      slat('woodDark', [0.03, 0.03, 0.42], [0.06, 0.04, 0.04]),
      column('umbrellaRed', [0.1, 0.24], [0.06, 0.04, 0.2], 0.1),
    ],
  },
  study_rug: {
    size: STUDY_RUG_SIZE,
    parts: [
      slat('rugWine', [1.625, 1.125, 0.004]),
      slat('rugCream', [1.5, 1, 0.003], [0, 0, 0.004]),
      slat('rugWine', [1.3, 0.8, 0.003], [0, 0, 0.007]),
    ],
  },
  desk_chair: {
    size: DESK_CHAIR_SIZE,
    parts: [
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sy) =>
          slat('woodDark', [0.04, 0.04, CHAIR_SEAT], [sx * 0.155, sy * 0.155, 0]),
        ),
      ),
      block('leather', [0.36, 0.36, 0.07], [0, 0, CHAIR_SEAT]),
      block(
        'leatherLight',
        [0.05, 0.34, CHAIR_TOP - CHAIR_SEAT - 0.07],
        [0.155, 0, CHAIR_SEAT + 0.07],
      ),
      slat(
        'woodDark',
        [0.04, 0.04, CHAIR_TOP - CHAIR_SEAT - 0.07],
        [0.155, -0.155, CHAIR_SEAT + 0.07],
      ),
      slat(
        'woodDark',
        [0.04, 0.04, CHAIR_TOP - CHAIR_SEAT - 0.07],
        [0.155, 0.155, CHAIR_SEAT + 0.07],
      ),
    ],
  },
  reading_lamp: {
    size: READING_LAMP_SIZE,
    parts: [
      column('woodDark', [0.22, 0.03], [0, 0, 0]),
      column('brass', [0.03, 1.17], [0, 0, 0.03]),
      column('lampShade', [0.25, 0.20625], [0, 0, 1.2], 0.6),
    ],
  },
  waste_basket: {
    size: WASTE_BASKET_SIZE,
    parts: [
      column('wicker', [0.24, WASTE_BASKET_RIM], [0, 0, 0]),
      column('ink', [0.2, 0.008], [0, 0, WASTE_BASKET_RIM - 0.002]),
      ball('cream', WASTE_BASKET_PAPER, [0.02, 0, WASTE_BASKET_SIZE.h - WASTE_BASKET_PAPER]),
    ],
  },
  catalogue_box: {
    size: CATALOGUE_BOX_SIZE,
    parts: [
      block('cardboard', [0.4375, 0.3125, 0.12]),
      slat('cream', [0.2, 0.01, 0.06], [0, 0.15, 0.03]),
      slat('book1', [0.3, 0.22, 0.04], [0, 0, 0.12]),
      slat('book2', [0.28, 0.2, 0.04], [0.01, 0, 0.16]),
      slat('book3', [0.3, 0.2, 0.034375], [-0.01, 0, 0.2]),
    ],
  },
  compost_bag: {
    size: COMPOST_BAG_SIZE,
    parts: [
      block('compostBag', [0.5, 0.375, 0.46]),
      block('compostBag', [0.4, 0.28, 0.1025], [0, 0, 0.46]),
      slat('cream', [0.26, 0.01, 0.2], [0, 0.18, 0.12]),
    ],
  },
  clay_pot_stack: {
    size: POT_STACK_SIZE,
    parts: [0, 1, 2, 3].flatMap((i) => [
      column('terracotta', [0.25, i === 3 ? 0.20625 : 0.19], [0, 0, i * 0.15]),
      column('terracotta', [0.3125, 0.04], [0, 0, i * 0.15 + 0.16]),
    ]),
  },
  can_and_hose: {
    size: CAN_AND_HOSE_SIZE,
    parts: [
      // The galvanised can on the west half, its spout towards the east and its handle arching over its west side.
      block('zinc', [0.2, 0.2, 0.3], [-0.15, 0, 0]),
      slat('zinc', [0.12, 0.03, 0.03], [-0.01, 0, 0.2]),
      slat('zinc', [0.03, 0.03, 0.375], [-0.27, 0, 0]),
      slat('zinc', [0.14, 0.03, 0.03], [-0.18, 0, 0.345]),
      // The hose coiled on the east half, three turns.
      column('hoseGreen', [0.15, 0.05], [0.18, 0, 0]),
      column('hoseGreen', [0.15, 0.05], [0.18, 0, 0.05]),
      column('hoseGreen', [0.15, 0.0575], [0.18, 0, 0.1]),
    ],
  },
  hanging_basket: {
    size: HANGING_BASKET_SIZE,
    parts: [
      // A bracket out of the north glass's inner face, the north side, with the basket on a chain from its end.
      slat('zinc', [0.03, 0.04, 0.2], [0, -0.19875, 1.78]),
      slat('zinc', [0.03, 0.16, 0.03], [0, -0.13875, 1.985625]),
      slat('ink', [0.01, 0.01, 0.2], [0, -0.06875, 1.785]),
      column('wicker', [0.22, 0.12], [0, -0.06875, 1.665]),
      {
        object: 'leaf',
        shape: 'ball',
        x0: -0.12,
        x1: 0.12,
        y0: -0.18875,
        y1: 0.05125,
        z0: 1.7,
        z1: 1.94,
      },
    ],
  },
  thermometer: {
    size: THERMOMETER_SIZE,
    parts: [
      // A plate on the east glass's inner face, the east side, a glass tube and a red bulb on it.
      slat('cream', [0.03, 0.125, 0.4], [0.20375, 0, 1.38125]),
      slat('ink', [0.012, 0.02, 0.3], [0.18275, 0, 1.46]),
      ball('terracotta', 0.07, [0.18275, 0, 1.4]),
    ],
  },
  water_butt: {
    size: WATER_BUTT_SIZE,
    parts: [
      block('stone', [0.4, 0.34, 0.12]),
      column('waterButt', [0.37, 0.72], [0, 0, 0.12]),
      column('zinc', [0.3, 0.0975], [0, 0, 0.84]),
      slat('zinc', [0.04, 0.06, 0.04], [0, 0.15, 0.25]),
      slat('zinc', [0.05, 0.04, 0.7375], [0.14, -0.15, 0.2]),
    ],
  },
  garden_bench: {
    size: GARDEN_BENCH_SIZE,
    parts: [
      slat('woodDark', [0.045, 0.33, 0.42], [-0.55, 0, 0]),
      slat('woodDark', [0.045, 0.33, 0.42], [0.55, 0, 0]),
      slat('woodDark', [0.045, 0.04, 0.42375], [-0.55, -0.16, 0.42]),
      slat('woodDark', [0.045, 0.04, 0.42375], [0.55, -0.16, 0.42]),
      slat('wood', [1.25, 0.36, 0.04], [0, 0, 0.42]),
      slat('wood', [1.2, 0.03, 0.1], [0, -0.16, 0.56]),
      slat('wood', [1.2, 0.03, 0.12375], [0, -0.16, 0.72]),
    ],
  },
  bird_bath: {
    size: BIRD_BATH_SIZE,
    parts: [
      column('stone', [0.3, 0.08], [0, 0, 0]),
      column('stone', [0.12, 0.62], [0, 0, 0.08]),
      column('stone', [0.43, 0.14375], [0, 0, 0.7]),
      column('sky', [0.36, 0.01], [0, 0, 0.8337]),
    ],
  },
  terracotta_pots: {
    size: TERRACOTTA_POTS_SIZE,
    parts: [
      column('terracotta', [0.34, 0.28], [-0.26, 0, 0]),
      column('terracotta', [0.35, 0.04], [-0.26, 0, 0.26]),
      ball('leaf', 0.2625, [-0.26, 0, 0.3]),
      column('terracotta', [0.28, 0.24], [0.05, 0, 0]),
      column('terracotta', [0.24, 0.2], [0.31, 0, 0]),
      ball('flower', 0.14, [0.31, 0, 0.2]),
    ],
  },
  front_planter: {
    size: FRONT_PLANTER_SIZE,
    parts: [
      block('terracotta', [0.5, 0.4, 0.3]),
      ball('leaf', 0.42, [0, 0, 0.33]),
      ball('flower', 0.12, [0.12, -0.1, 0.6]),
    ],
  },
  wheelie_bin: {
    size: WHEELIE_BIN_SIZE,
    parts: [
      block('hoseGreen', [0.42, 0.48, 0.805], [0, 0, 0.07]),
      block('waterButt', [0.4375, 0.5, 0.0625], [0, 0, 0.875]),
      slat('woodDark', [0.3, 0.04, 0.04], [0, -0.22, 0.83]),
      slat('woodDark', [0.05, 0.08, 0.07], [-0.17, 0.2, 0]),
      slat('woodDark', [0.05, 0.08, 0.07], [0.17, 0.2, 0]),
    ],
  },
  letterbox: {
    size: LETTERBOX_SIZE,
    parts: [
      column('woodDark', [0.08, 0.92], [0, 0, 0]),
      block('coat', [0.3, 0.22, 0.19], [0, 0, 0.905]),
      slat('zinc', [0.3125, 0.25, 0.03], [0, 0, 1.095]),
    ],
  },
  pedestal: {
    size: PEDESTAL_SIZE,
    parts: [
      block('stone', [PW, PD, PEDESTAL_PLINTH]),
      block(
        'stone',
        [PEDESTAL_COLUMN, PEDESTAL_COLUMN, PH - PEDESTAL_PLINTH - PEDESTAL_SLAB],
        [0, 0, PEDESTAL_PLINTH],
      ),
      block('wood', [PW, PD, PEDESTAL_SLAB], [0, 0, PH - PEDESTAL_SLAB]),
    ],
  },
  floor_shelf: {
    size: FLOOR_SHELF_SIZE,
    parts: [
      block('wood', [FW, FD, PLANK], [0, 0, FH - PLANK]),
      block('wood', [FW - 2 * PLANK, FD, PLANK], [0, 0, FLOOR_SHELF_LOWER]),
      block('woodDark', [PLANK, FD, FH], [-(FW - PLANK) / 2, 0, 0]),
      block('woodDark', [PLANK, FD, FH], [(FW - PLANK) / 2, 0, 0]),
    ],
  },
  shelf: {
    size: SHELF_SIZE,
    parts: [
      block('woodDark', [SW, PLANK, SH], [0, (SD - PLANK) / 2, 0]),
      block('wood', [PLANK, SD, SH], [-(SW - PLANK) / 2, 0, 0]),
      block('wood', [PLANK, SD, SH], [(SW - PLANK) / 2, 0, 0]),
      block('wood', [SW, SD, PLANK], [0, 0, 0]),
      block('wood', [SW, SD, PLANK], [0, 0, (SH - PLANK) / 2]),
      block('wood', [SW, SD, PLANK], [0, 0, SH - PLANK]),
    ],
  },
  tools: {
    size: TOOLS_SIZE,
    parts: [
      block(
        'woodDark',
        [TOOLS_SIZE.w, RACK_BOARD.d, RACK_BOARD.h],
        [0, -(TOOLS_SIZE.d - RACK_BOARD.d) / 2, RACK_BOARD.z],
      ),
      rackPeg(-0.265, 0.3, 1),
      rackPeg(0.265, 0.4, 1.1),
      // The spade: a pole with a grip across its top and a blade at the foot, on the floor.
      block('wood', [0.035, 0.03, 1.3], [-0.36, RACK_TOOL_Y, 0.2]),
      block('wood', [0.14, 0.03, 0.035], [-0.36, RACK_TOOL_Y, 1.465]),
      block('soot', [0.15, 0.02, 0.24], [-0.36, RACK_TOOL_Y, 0]),
      // The rake: a pole and a toothed bar across its foot, on the floor.
      block('wood', [0.03, 0.03, 1.2], [-0.17, RACK_TOOL_Y, 0.1]),
      block('soot', [0.26, 0.03, 0.1], [-0.17, RACK_TOOL_Y, 0]),
      // The hand fork: a handle, a neck and a head with its tines.
      block('wood', [0.03, 0.03, 0.18], [0.1, RACK_TOOL_Y, 0.98]),
      block('soot', [0.015, 0.02, 0.1], [0.1, RACK_TOOL_Y, 0.88]),
      block('soot', [0.09, 0.02, 0.1], [0.1, RACK_TOOL_Y, 0.78]),
      // The trowel: a handle over a pointed blade.
      block('wood', [0.03, 0.03, 0.14], [0.27, RACK_TOOL_Y, 1]),
      block('soot', [0.07, 0.015, 0.15], [0.27, RACK_TOOL_Y, 0.85]),
      // The shears: two blades with red handles.
      ...[0.405, 0.445].flatMap((x) => [
        block('soot', [0.02, 0.015, 0.16], [x, RACK_TOOL_Y, 0.82]),
        block('terracotta', [0.025, 0.025, 0.12], [x, RACK_TOOL_Y, 0.98]),
      ]),
    ],
  },
  watering_can: {
    size: CAN_SIZE,
    parts: [
      block('glaze', [0.28, CAN_SIZE.d, 0.2], [-0.05, 0, 0]),
      block('glaze', [0.2, 0.05, 0.05], [0.15, 0, 0.1]),
      block('glaze', [0.04, 0.05, CAN_SIZE.h - 0.2], [-0.05, 0, 0.2]),
    ],
  },
  storage: { size: STORAGE_SIZE, parts: storageParts() },
  lawnmower: {
    size: MOWER_SIZE,
    parts: [
      block('terracotta', [0.46, 0.42, 0.1], [0.19, 0, 0.08]),
      block('soot', [0.28, 0.3, 0.12], [0.19, 0, 0.18]),
      block('leaf', [0.2, 0.3, 0.2], [-0.17, 0, 0.12]),
      ...[-0.04, 0.32].flatMap((x) =>
        [-0.23, 0.23].map((y) => slat('ink', [0.12, 0.04, 0.12], [x, y, 0])),
      ),
      ...[-0.17, 0.17].map((y) => slat('ink', [0.03, 0.03, 0.8375], [-0.4, y, 0.1])),
      slat('ink', [0.04, 0.4, 0.03], [-0.4, 0, MOWER_SIZE.h - 0.03]),
    ],
  },
  wheelbarrow: {
    size: BARROW_SIZE,
    parts: [
      block('leafDark', [0.62, 0.44, 0.2], [0, 0, 0.27]),
      slat('soil', [0.54, 0.36, 0.03], [0, 0, 0.46]),
      ...[-0.23, 0.23].flatMap((y) => [
        slat('wood', [0.69, 0.04, 0.04], [-0.28, y, BARROW_SIZE.h - 0.04]),
        slat('woodDark', [0.04, 0.04, 0.35], [-0.34, y, 0.17]),
        slat('ink', [0.04, 0.04, 0.17], [-0.5, y, 0]),
      ]),
      { object: 'ink', shape: 'ball', x0: 0.27, x1: 0.61, y0: -0.04, y1: 0.04, z0: 0, z1: 0.34 },
      slat('ink', [0.14, 0.12, 0.03], [0.44, 0, 0.34]),
    ],
  },
  hose_reel: {
    size: REEL_SIZE,
    parts: [
      slat('ink', [0.6, 0.3, 0.04]),
      ...[-0.2875, 0.2875].map((x) => slat('ink', [0.025, 0.04, 0.5], [x, 0, 0.04])),
      { object: 'leaf', shape: 'ball', x0: -0.3, x1: 0.3, y0: -0.07, y1: 0.07, z0: 0.15, z1: 0.75 },
      ball('brass', 0.1, [0, 0.07, 0.4]),
    ],
  },
  bucket: {
    size: BUCKET_SIZE,
    parts: [
      column('stone', [0.33, 0.29], [0, 0, 0]),
      column('stone', [0.36, 0.03], [0, 0, 0.27]),
      slat('ink', [0.37, 0.02, 0.02], [0, 0, BUCKET_SIZE.h - 0.02]),
    ],
  },
  workbench: {
    size: BENCH_SIZE,
    parts: [
      ...legs(BENCH_SIZE.w, BENCH_SIZE.d, TABLE_HEIGHT - TABLE_TOP),
      block('wood', [BENCH_SIZE.w, BENCH_SIZE.d, TABLE_TOP], [0, 0, TABLE_HEIGHT - TABLE_TOP]),
      block('wood', [BENCH_SIZE.w - 2 * LEG, BENCH_SIZE.d - 2 * LEG, PLANK], [0, 0, 0.2]),
      // The vice at the left end: a base, its body, a front jaw and the handle through it.
      block('soot', [0.16, 0.2, 0.05], [-0.7, 0.02, TABLE_HEIGHT]),
      block('soot', [0.12, 0.14, 0.1], [-0.7, 0.02, TABLE_HEIGHT + 0.05]),
      block('soot', [0.12, 0.04, 0.1], [-0.7, 0.11, TABLE_HEIGHT + 0.05]),
      block('woodDark', [0.02, 0.16, 0.02], [-0.7, 0.17, TABLE_HEIGHT + 0.08]),
      // The mallet lying on its side, and the stack of three pots.
      block('woodDark', [0.07, 0.07, 0.07], [-0.35, 0.12, TABLE_HEIGHT]),
      block('wood', [0.22, 0.03, 0.03], [-0.2, 0.12, TABLE_HEIGHT + 0.02]),
      column('terracotta', [0.22, 0.07], [0.55, -0.08, TABLE_HEIGHT]),
      column('terracotta', [0.18, 0.07], [0.55, -0.08, TABLE_HEIGHT + 0.07]),
      column('terracotta', [0.14, BENCH_ITEMS - 0.14], [0.55, -0.08, TABLE_HEIGHT + 0.14]),
    ],
  },
  planting_table: {
    size: TABLE_SIZE,
    parts: [
      ...legs(TABLE_SIZE.w, TABLE_SIZE.d, TABLE_HEIGHT - TRAY_RAISE - TABLE_TOP),
      block(
        'wood',
        [TABLE_SIZE.w, TABLE_SIZE.d, TABLE_TOP],
        [0, 0, TABLE_HEIGHT - TRAY_RAISE - TABLE_TOP],
      ),
      // The soil tray in its low frame, then three small pots and a trowel lying on the top.
      block('woodDark', [0.68, 0.46, 0.03], [-0.38, 0, TABLE_HEIGHT - TRAY_RAISE]),
      block('soil', [0.6, 0.38, TRAY_RAISE], [-0.38, 0, TABLE_HEIGHT - TRAY_RAISE]),
      ...TABLE_POTS.map(([x, y]) =>
        column('terracotta', [0.14, POT_HEIGHT], [x, y, TABLE_HEIGHT - TRAY_RAISE]),
      ),
      block('wood', [0.1, 0.03, 0.025], [0.62, 0.22, TABLE_HEIGHT - TRAY_RAISE]),
      block('soot', [0.1, 0.06, 0.012], [0.52, 0.22, TABLE_HEIGHT - TRAY_RAISE]),
    ],
  },
  bookcase: {
    size: BOOKCASE_SIZE,
    parts: [
      block('woodDark', [BOOKCASE_SIZE.w, BOOKCASE_SIZE.d, BOOKCASE_PLINTH]),
      ...[-1, 1].map((side) =>
        block(
          'wood',
          [BOOKCASE_SIDE, BOOKCASE_SIZE.d, BOOKCASE_SIZE.h - BOOKCASE_PLINTH],
          [(side * (BOOKCASE_SIZE.w - BOOKCASE_SIDE)) / 2, 0, BOOKCASE_PLINTH],
        ),
      ),
      block(
        'woodDark',
        [BOOKCASE_SIZE.w - 2 * BOOKCASE_SIDE, 0.02, BOOKCASE_SIZE.h - BOOKCASE_PLINTH],
        [0, -(BOOKCASE_SIZE.d - 0.02) / 2, BOOKCASE_PLINTH],
      ),
      ...BOOKCASE_SHELVES.map((z) =>
        block(
          'wood',
          [BOOKCASE_SIZE.w - 2 * BOOKCASE_SIDE, BOOKCASE_SIZE.d - 0.02, PLANK],
          [0, 0.01, z],
        ),
      ),
      block('wood', [BOOKCASE_SIZE.w, BOOKCASE_SIZE.d, 0.05], [0, 0, BOOKCASE_SIZE.h - 0.05]),
      ...[0, 1, 2].flatMap(books),
    ],
  },
  potted_plant: {
    size: PLANT_SIZE,
    parts: [
      column('terracotta', [0.36, 0.36], [0, 0, 0]),
      column('terracotta', [0.44, 0.06], [0, 0, 0.34]),
      column('soil', [0.38, 0.03], [0, 0, 0.4]),
      column('bark', [0.04, 0.3], [0, 0, 0.42]),
      ball('leafDark', 0.46, [0, 0, 0.5]),
      ball('leaf', 0.38, [-0.1, 0.04, 0.6]),
      ball('leafLight', 0.32, [0.1, -0.04, 0.72]),
      ball('leaf', 0.28, [0.02, 0.06, PLANT_SIZE.h - 0.28]),
    ],
  },
  bicycle: {
    size: BICYCLE_SIZE,
    parts: [
      ...BIKE_HUBS.flatMap(wheel),
      bar('terracotta', TUBE, [BIKE_HUBS[0], WHEEL_RADIUS], BIKE_SEAT),
      bar('terracotta', TUBE, [BIKE_HUBS[0], WHEEL_RADIUS], BIKE_CRANK),
      bar('terracotta', TUBE, BIKE_SEAT, BIKE_CRANK),
      bar('terracotta', TUBE, BIKE_SEAT, BIKE_HEAD),
      bar('terracotta', TUBE, BIKE_CRANK, BIKE_HEAD),
      bar('terracotta', TUBE, BIKE_HEAD, [BIKE_HUBS[1], WHEEL_RADIUS]),
      block('woodDark', [0.2, 0.1, 0.05], [BIKE_SEAT[0] - 0.03, 0, BIKE_SEAT[1]]),
      block('ink', [PLANK, PLANK, 0.12], [BIKE_HEAD[0], 0, BIKE_HEAD[1]]),
      block('ink', [PLANK, 0.24, PLANK], [BIKE_HEAD[0], 0, BICYCLE_SIZE.h - PLANK]),
    ],
  },
  fireplace: {
    size: FIREPLACE_SIZE,
    parts: [
      block('stone', [HW, HD, HEARTH]),
      ...[-1, 1].map((side) =>
        block(
          'stone',
          [JAMB, SURROUND_DEPTH, FIREBOX_HEIGHT],
          [(side * (SURROUND_WIDTH - JAMB)) / 2, SURROUND_Y, HEARTH],
        ),
      ),
      block(
        'stone',
        [SURROUND_WIDTH, SURROUND_DEPTH, HH - SHELF_THICKNESS - SURROUND_TOP],
        [0, SURROUND_Y, SURROUND_TOP],
      ),
      block('soot', [FIREBOX_WIDTH, 0.06, FIREBOX_HEIGHT], [0, -HD / 2 + 0.03, HEARTH]),
      block('soot', [FIREBOX_WIDTH, SURROUND_DEPTH - 0.06, 0.02], [0, SURROUND_Y + 0.03, HEARTH]),
      block('bark', [0.34, 0.07, 0.07], [0, -0.24, HEARTH + 0.02]),
      block('woodDark', [0.32, 0.07, 0.07], [0.01, -0.15, HEARTH + 0.02]),
      block('bark', [0.3, 0.07, 0.07], [0, -0.2, HEARTH + 0.09]),
      block(
        'wood',
        [HW, SHELF_DEPTH, SHELF_THICKNESS],
        [0, -HD / 2 + SHELF_DEPTH / 2, HH - SHELF_THICKNESS],
      ),
    ],
  },
};

/** The vertices of a sharp box, as `CreateBox` makes it: four to each face. */
const SHARP_BOX_VERTICES = 24;

/** The vertices one instance of `kind`'s model draws: a pack kind's file's once it has loaded. */
export function modelVertices(kind: FurnitureKind): number {
  if (isPackKind(kind)) return packVertices(PACK_MODELS[kind]);
  return FURNITURE_MODELS[kind].parts.reduce((sum, part) => sum + partVertices(part), 0);
}

/** The vertices one part draws, as the renderer builds it. */
function partVertices({ shape, taper, radius, x0, x1, y0, y1, z0, z1 }: FurniturePart): number {
  if (shape === 'cylinder') return cylinderVertexCount();
  if (shape === 'cone') return coneVertexCount(undefined, taper);
  if (shape === 'ball') return ballVertexCount();
  if (shape === 'tube') return cylinderVertexCount();
  if (shape === 'ring') return torusVertexCount();
  return radius === undefined
    ? SHARP_BOX_VERTICES
    : roundedBoxVertexCount(x1 - x0, z1 - z0, y1 - y0, radius);
}
