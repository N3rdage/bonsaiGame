/**
 * The 3D rooms' modelled details, as pure data derived from the 2D room data
 * and never authored beside it: a door where the plan cuts a door opening, a
 * window where it cuts a window opening (and the windows, roller door and door
 * props hung from a building's face, whether or not the plan also cuts an opening
 * for them, and a door in a papered mass's face), a box hedge on each flat bed
 * (`spr_bed`) and a shrub of its species on each source plant. Each is a handful of
 * boxes in plan metres with a palette wash. A door or window goes with the
 * wall piece it hangs from, so the camera's cut-away takes it along.
 */

import { CHARACTER_HEIGHT } from './character';
import { GREENHOUSE_DOOR_KEY } from './glazingBars';
import type { ModelPart } from './furnitureModels';
import type { Opening, RoomPlan3d, WallBox } from './plan';
import type { SpeciesKey } from '../sim/types';
import type { Furniture, Prop, Rect, Room } from '../world/shedRoom';
import {
  DOOR_HEIGHT,
  doorWidth,
  FACE_RELIEF,
  ROLLER_DOOR_SHEET,
  WINDOW_HEAD,
  windowSill,
  furnitureBox,
  heightMetres,
  isGlazedDoor,
  isFaceFixture,
  isPapered,
  metres,
} from './plan';
import { MASS_LIFT } from './wallTiles';
import { isSideYardWindow } from './sideYard';
import { isLinkedWindow } from './windowLinks';
import { linkedFaceCentres } from './windowLinkTable';

export type DetailKind = 'door' | 'window' | 'hedge' | 'planting';

/** One detail: its boxes in plan metres, and the wall piece it hangs from (none for a hedge or a planting, which stand on the floor). */
export interface Detail {
  readonly name: string;
  readonly kind: DetailKind;
  readonly host?: string;
  readonly parts: readonly ModelPart[];
}

/** The depth of a frame's bars along the opening, metres. */
const BAR = 0.08;
/** The thickness of a door leaf and of a window's glass across the wall, metres. */
const LEAF = 0.05;
const GLASS = 0.03;
/** A glazed door cut in a wall has a pane this fraction of its leaf's thickness; one on a building's face has a pane through the whole depth, so it shows in front of the face's art. */
const PANE = 0.4;
/** Windows wider than this get a mullion down the middle, metres. */
const MULLION_OVER = 1;
/**
 * A hedge is a low planted border, this tall (metres), so the player, who walks
 * over the bed in the 2D plan, steps over it. It is inset from the bed's edge by `HEDGE_INSET`.
 */
const HEDGE_HEIGHT = 0.25;
const HEDGE_INSET = 0.04;
/** A source plant's stem is this wide (metres); its crown is a stack of tiers over the prop's footprint. */
const STEM_WIDTH = 0.08;
/**
 * The opaque height of the player's standing frame and of each species' source
 * plant frame in the 2D sheets (`spr_player`, `spr_source_plant`), in sheet px
 * (the Inked sheets draw 4 px to a logical px). Only their ratio is used: a
 * plant stands that fraction of the full-size figure's height
 * (`CHARACTER_HEIGHT`), whatever the avatar scale (`AVATAR_SCALE`) the player is
 * drawn at. `heightMetres` gives the same ratio but scales it to the 2D
 * player's 1.44 m, not to the 3D player's `CHARACTER_HEIGHT`.
 */
export const PLAYER_ART_PX = 123;
export const SOURCE_PLANT_ART_PX: Record<SpeciesKey, number> = {
  juniper: 126,
  maple: 119,
  pine: 117,
};

/** A species' plant height in metres: its 2D height relative to the 2D player's, times the 3D player's. */
export function plantHeight(species: SpeciesKey): number {
  return (SOURCE_PLANT_ART_PX[species] / PLAYER_ART_PX) * CHARACTER_HEIGHT;
}

/**
 * Each species' crown: a wash and its tiers from the ground up, each a width
 * as a fraction of the prop's footprint (the widest is 1) and a span in z as
 * fractions of the plant's height (the top is 1). The juniper is a dense cone,
 * the maple a broad round crown, the pine layers with air between.
 */
const CROWNS: Record<
  SpeciesKey,
  { wash: ModelPart['wash']; tiers: readonly (readonly [number, number, number])[] }
> = {
  juniper: {
    wash: 'foliage',
    tiers: [
      [1, 0.15, 0.45],
      [0.7, 0.45, 0.7],
      [0.4, 0.7, 1],
    ],
  },
  maple: {
    wash: 'mapleSummer',
    tiers: [
      [0.7, 0.3, 0.55],
      [1, 0.55, 0.8],
      [0.6, 0.8, 1],
    ],
  },
  pine: {
    wash: 'pineSummer',
    tiers: [
      [1, 0.3, 0.4],
      [0.75, 0.5, 0.6],
      [0.5, 0.7, 0.8],
      [0.25, 0.9, 1],
    ],
  },
};

/** The sheet whose flat runs are the garden's beds. */
const BED_SHEET = 'spr_bed';

const EPSILON = 1e-6;

/** A box over `[a0, a1]` along the opening and `[z0, z1]` up, filling `across` of the wall's depth around its middle. */
function bar(
  o: Opening,
  wash: ModelPart['wash'],
  a0: number,
  a1: number,
  z0: number,
  z1: number,
  across = 1,
): ModelPart {
  const alongX = o.x1 - o.x0 >= o.y1 - o.y0;
  const [t0, t1] = alongX ? [o.y0, o.y1] : [o.x0, o.x1];
  const mid = (t0 + t1) / 2;
  const half = ((t1 - t0) * across) / 2;
  const [u0, u1] = [mid - half, mid + half];
  return alongX
    ? { wash, x0: a0, x1: a1, y0: u0, y1: u1, z0, z1 }
    : { wash, x0: u0, x1: u1, y0: a0, y1: a1, z0, z1 };
}

/**
 * A door in `o`: a frame of jambs and a head round a leaf that is `leaf` of
 * the opening's depth thick. A glazed door's leaf is a pane of glass in wood
 * rails (`thickness` of the opening's depth thick), with a meeting stile when it is a double door; any other's is a plank
 * slab. A door in a fence lower than the opening is a gate, as tall as its
 * fence (`top`).
 */
function doorParts(o: Opening, top: number, leaf: number, thickness: number): ModelPart[] {
  const alongX = o.x1 - o.x0 >= o.y1 - o.y0;
  const [a0, a1] = alongX ? [o.x0, o.x1] : [o.y0, o.y1];
  const frame = [
    bar(o, 'wood', a0, a0 + BAR, o.z0, top),
    bar(o, 'wood', a1 - BAR, a1, o.z0, top),
    bar(o, 'wood', a0 + BAR, a1 - BAR, top - BAR, top),
  ];
  if (o.glazed !== true) {
    return [...frame, bar(o, 'floor', a0 + BAR, a1 - BAR, o.z0, top - BAR, leaf)];
  }
  const mid = (o.z0 + top) / 2;
  const glass: ModelPart = {
    ...bar(o, 'studyPaper', a0 + BAR, a1 - BAR, o.z0 + BAR, top - BAR, thickness),
    glass: true,
  };
  const parts = [
    ...frame,
    glass,
    bar(o, 'wood', a0 + BAR, a1 - BAR, o.z0, o.z0 + BAR, leaf),
    bar(o, 'wood', a0 + BAR, a1 - BAR, mid - BAR / 2, mid + BAR / 2, leaf),
  ];
  if (a1 - a0 > MULLION_OVER) {
    const centre = (a0 + a1) / 2;
    parts.push(bar(o, 'wood', centre - BAR / 2, centre + BAR / 2, o.z0 + BAR, top - BAR, leaf));
  }
  return parts;
}

/** How much of an opening's depth a door's leaf fills: `LEAF` metres of it. */
function leafOf(o: Opening): number {
  const depth = o.x1 - o.x0 >= o.y1 - o.y0 ? o.y1 - o.y0 : o.x1 - o.x0;
  return Math.min(1, LEAF / depth);
}

/** A window in `o`: a frame of sill, head and jambs round a pane, with a mullion when it is wide; the pane is see-through glass when `seen` (a linked window, windowLinks.ts), else opaque. */
function windowParts(o: Opening, seen = false): ModelPart[] {
  const alongX = o.x1 - o.x0 >= o.y1 - o.y0;
  const [a0, a1] = alongX ? [o.x0, o.x1] : [o.y0, o.y1];
  const depth = alongX ? o.y1 - o.y0 : o.x1 - o.x0;
  const glass = Math.min(1, GLASS / depth);
  const parts = [
    bar(o, 'paint', a0, a0 + BAR, o.z0, o.z1),
    bar(o, 'paint', a1 - BAR, a1, o.z0, o.z1),
    bar(o, 'paint', a0 + BAR, a1 - BAR, o.z0, o.z0 + BAR),
    bar(o, 'paint', a0 + BAR, a1 - BAR, o.z1 - BAR, o.z1),
    {
      ...bar(o, 'studyPaper', a0 + BAR, a1 - BAR, o.z0 + BAR, o.z1 - BAR, glass),
      ...(seen ? { glass: true } : {}),
    },
  ];
  if (a1 - a0 > MULLION_OVER) {
    const mid = (a0 + a1) / 2;
    parts.push(bar(o, 'paint', mid - BAR / 4, mid + BAR / 4, o.z0 + BAR, o.z1 - BAR, glass * 1.5));
  }
  return parts;
}

/** Whether two boxes touch or overlap in plan. */
function touches(a: WallBox, o: Opening): boolean {
  return (
    a.x0 <= o.x1 + EPSILON &&
    a.x1 >= o.x0 - EPSILON &&
    a.y0 <= o.y1 + EPSILON &&
    a.y1 >= o.y0 - EPSILON
  );
}

/**
 * The wall piece an opening's detail hangs from: the lintel over it, which the
 * camera's cut takes away whole, else its sill, else any piece it touches.
 */
function hostOf(o: Opening, walls: readonly WallBox[]): WallBox | undefined {
  const named = (kind: string): WallBox | undefined =>
    walls.find((wall) => wall.name.endsWith(`.${kind}.${o.name}`));
  return named('lintel') ?? named('sill') ?? walls.find((wall) => touches(wall, o));
}

/** Whether `r` lies inside furniture piece `f`. */
function contains(f: Furniture, r: Rect): boolean {
  return f.x <= r.x && f.x + f.w >= r.x + r.w && f.y <= r.y && f.y + f.h >= r.y + r.h;
}

/** The rect a prop covers, centred on its position. */
function propRect(prop: Prop): Rect {
  return { x: prop.x - prop.w / 2, y: prop.y - prop.h / 2, w: prop.w, h: prop.h };
}

/** The building face (a `spr_*_face` furniture piece) whose rect holds `r`, with its index in the room's furniture. */
function faceOf(room: Room, r: Rect): { f: Furniture; index: number } | undefined {
  return room.furniture
    .map((f, index) => ({ f, index }))
    .find(({ f }) => f.sheet.key.endsWith('_face') && contains(f, r));
}

/** The building whose roof's box, standing for its footprint, holds `r`: the host of a window in its east or west side. */
function footprintOf(room: Room, r: Rect): { f: Furniture; index: number } | undefined {
  return room.furniture
    .map((f, index) => ({ f, index }))
    .find(({ f }) => f.sheet.key.endsWith('_roof') && contains(f, r));
}

/**
 * The fixtures set in a building's face: each `spr_house_window` over its span
 * along the face, from the sill to `WINDOW_HEAD`, and the garage's roller
 * door, a slab `heightMetres` of its frame tall. Each stands `FACE_RELIEF`
 * proud of the face on either side and hangs from the face's box (the
 * `spr_*_face` piece whose rect holds the fixture's), so the camera's cut
 * takes it away with the face. A window in a building's east or west `side`
 * runs along y, proud of the side, and hangs from the building's roof box,
 * which stands for its footprint. A door prop on a face is drawn here even where
 * the plan cuts an opening for it; one on a papered mass only where it does not.
 */
function faceFixtures(room: Room, plan: RoomPlan3d): Detail[] {
  const masses = room.furniture
    .map((f, index) => ({ f, index }))
    .filter(({ f }) => isPapered(f) && f.solid);
  const doors = room.props
    .filter((prop) => prop.wall !== undefined)
    .flatMap((prop): Detail[] => {
      const rect = propRect(prop);
      const face = faceOf(room, rect);
      if (face !== undefined) {
        const box = furnitureBox(face.f, face.index, room.key);
        return [faceDoor(prop, box.name, [box.y0 - FACE_RELIEF, box.y1 + FACE_RELIEF])];
      }
      if (plan.openings.some((o) => o.name === prop.key)) return [];
      const mass = masses.find(({ f }) => contains(f, rect));
      if (mass === undefined) return [];
      const box = furnitureBox(mass.f, mass.index, room.key);
      const plane = { E: box.x0, W: box.x1, N: box.y1, S: box.y0 }[prop.wall ?? 'N'];
      // The mass's paper lies MASS_LIFT off its face, so the door stands proud of the paper.
      const relief = MASS_LIFT + FACE_RELIEF;
      return [faceDoor(prop, box.name, [plane - relief, plane + relief])];
    });
  const fixtures = room.furniture.flatMap((f, index): Detail[] => {
    if (!isFaceFixture(f)) return [];
    const host = f.side === undefined ? faceOf(room, f) : footprintOf(room, f);
    if (host === undefined) return [];
    const face = furnitureBox(host.f, host.index, room.key);
    const name = `furniture.${String(index)}.${f.sheet.key}`;
    // A window in a building's east or west side lies along y, across the band of the side its rect covers.
    const span =
      f.side === undefined
        ? {
            x0: metres(f.x),
            x1: metres(f.x + f.w),
            y0: face.y0 - FACE_RELIEF,
            y1: face.y1 + FACE_RELIEF,
          }
        : {
            x0: metres(f.x) - FACE_RELIEF,
            x1: metres(f.x + f.w) + FACE_RELIEF,
            y0: metres(f.y),
            y1: metres(f.y + f.h),
          };
    if (f.sheet.key === ROLLER_DOOR_SHEET) {
      const door: ModelPart = { wash: 'paint', ...span, z0: 0, z1: heightMetres(f.h) };
      return [{ name, kind: 'door', host: face.name, parts: [door] }];
    }
    const opening: Opening = {
      name,
      kind: 'window',
      ...span,
      z0: windowSill(room.key, f),
      z1: WINDOW_HEAD,
    };
    const linked =
      f.side === undefined
        ? linkedFaceCentres(room.key).includes(f.x + f.w / 2)
        : linkedFaceCentres(room.key, 'y').includes(f.y + f.h / 2);
    return [{ name, kind: 'window', host: face.name, parts: windowParts(opening, linked) }];
  });
  return [...doors, ...fixtures];
}

/**
 * A door prop against a face, a building's or a papered mass's: a wood frame
 * standing `FACE_RELIEF` proud of the face on either side, its leaf set back
 * to half that. `across` is the frame's extent through the face: a building
 * face's depth with the relief either side, a mass's one plane with its
 * paper's lift (`MASS_LIFT`) and the relief either side, so the leaf stands in
 * front of the paper. The door runs along x on a north or south wall and along y on
 * any other, as wide as the plan's cut for the same prop (`doorWidth`) and
 * `DOOR_HEIGHT` tall, centred on the prop. A glazed door is glass in a frame
 * (`isGlazedDoor`), any other's leaf planks; the greenhouse's door (`GREENHOUSE_DOOR_KEY`)
 * is the glass alone, its frame the greenhouse's dark glazing bars. It hangs from the face piece `host`.
 */
function faceDoor(prop: Prop, host: string, across: readonly [number, number]): Detail {
  const alongX = prop.wall === 'N' || prop.wall === 'S';
  const half = doorWidth(prop, alongX) / 2;
  const centre = metres(alongX ? prop.x : prop.y);
  const [t0, t1] = across;
  const span: Opening = {
    name: prop.key,
    kind: 'door',
    ...(alongX
      ? { x0: centre - half, x1: centre + half, y0: t0, y1: t1 }
      : { x0: t0, x1: t1, y0: centre - half, y1: centre + half }),
    z0: 0,
    z1: DOOR_HEIGHT,
    ...(isGlazedDoor(prop) ? { glazed: true } : {}),
  };
  const depth = t1 - t0;
  const parts = doorParts(span, span.z1, (depth - FACE_RELIEF) / depth, 1);
  return {
    name: prop.key,
    kind: 'door',
    host,
    parts: prop.key === GREENHOUSE_DOOR_KEY ? parts.filter((p) => p.glass === true) : parts,
  };
}

/** A box hedge on a bed's footprint. */
function hedgeParts(bed: { x0: number; x1: number; y0: number; y1: number }): ModelPart[] {
  return [
    {
      wash: 'runner',
      x0: bed.x0 + HEDGE_INSET,
      x1: bed.x1 - HEDGE_INSET,
      y0: bed.y0 + HEDGE_INSET,
      y1: bed.y1 - HEDGE_INSET,
      z0: 0,
      z1: HEDGE_HEIGHT,
    },
  ];
}

/** A species' shrub standing at (`x`, `y`): a stem under tiers of foliage whose widest spans `width`. */
function plantingParts(species: SpeciesKey, x: number, y: number, width: number): ModelPart[] {
  const { wash, tiers } = CROWNS[species];
  const stem = STEM_WIDTH / 2;
  const height = plantHeight(species);
  return [
    { wash: 'wood', x0: x - stem, x1: x + stem, y0: y - stem, y1: y + stem, z0: 0, z1: height },
    ...tiers.map(([fraction, z0, z1]): ModelPart => {
      const half = (width * fraction) / 2;
      return {
        wash,
        x0: x - half,
        x1: x + half,
        y0: y - half,
        y1: y + half,
        z0: z0 * height,
        z1: z1 * height,
      };
    }),
  ];
}

/**
 * The details of `room`: a door and a window at each opening of `plan` (but
 * no door for a door prop on a building's face, which `faceFixtures` draws), a
 * hedge on each flat bed furniture piece and a planting on each source plant
 * (a prop with a species), the plan's anchors and furniture being the room
 * data's own.
 */
export function roomDetails(room: Room, plan: RoomPlan3d): Detail[] {
  const faceDoors = new Set(
    room.props
      .filter((prop) => prop.wall !== undefined && faceOf(room, propRect(prop)) !== undefined)
      .map((prop) => prop.key),
  );
  const openings = plan.openings
    .filter((o) => o.kind !== 'door' || !faceDoors.has(o.name))
    .map((o): Detail => {
      const host = hostOf(o, plan.walls);
      return {
        name: o.name,
        kind: o.kind,
        ...(host === undefined ? {} : { host: host.name }),
        parts:
          o.kind === 'door'
            ? doorParts(o, Math.min(o.z1, host?.z1 ?? o.z1), leafOf(o), leafOf(o) * PANE)
            : windowParts(
                o,
                isLinkedWindow(room.key, o.name) || isSideYardWindow(room.key, o.name),
              ),
      };
    });
  const hedges = plan.floor
    .concat(plan.furniture)
    .filter((box) => box.name.endsWith(`.${BED_SHEET}`))
    .map((bed): Detail => ({ name: bed.name, kind: 'hedge', parts: hedgeParts(bed) }));
  const plantings = room.props.flatMap((prop): Detail[] =>
    prop.speciesKey === undefined
      ? []
      : [
          {
            name: prop.key,
            kind: 'planting',
            parts: plantingParts(
              prop.speciesKey,
              metres(prop.x),
              metres(prop.y + prop.h / 2),
              metres(prop.w),
            ),
          },
        ],
  );
  return [...openings, ...faceFixtures(room, plan), ...hedges, ...plantings];
}

/** How many details there are of each kind present. */
export function countDetails(details: readonly Detail[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { kind } of details) counts[kind] = (counts[kind] ?? 0) + 1;
  return counts;
}
