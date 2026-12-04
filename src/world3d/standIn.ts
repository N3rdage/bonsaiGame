/**
 * What the greenhouse's glass shows beyond itself: a flat-coloured stand-in of the back garden,
 * pure data in metres in the greenhouse room's plan frame. The garden's greenhouse rect is laid
 * on the room's floor (`STAND_IN_OFFSET`), so the lawn, the house, the shed, the fence ring and the
 * source plants stand round the glass where they stand round the greenhouse in the garden. The
 * greenhouse itself is left out: the room is its inside. No wall art and no textures, so the
 * renderer draws the whole of it as one mesh.
 */

import { GREENHOUSE_FLOOR } from '../sim/greenhouseFloor';
import { GARDEN_ROOM, GREENHOUSE, HOUSE, SHED } from '../world/gardenRoom';
import { GREENHOUSE_BOUNDS } from '../world/greenhouseRoom';
import type { Rect } from '../world/shedRoom';
import { toBabylon, type Vec3 } from './meshes';
import { FENCE_HEIGHT_M, FLOOR_THICKNESS, WALL_HEIGHT, metres } from './plan';
import type { ClipPlane } from './windowLinks';

/**
 * The clip plane that keeps the stand-in behind the glass the camera at `eye` (Babylon's frame)
 * looks through: an upright plane facing the camera's heading, through the corner of the glass ring
 * nearest the camera, which drops every piece on the camera's side of the room. Without it a piece
 * standing between the camera and the far glass (the house, seen from the north; the sky's near
 * slab) would draw over that glass.
 */
export function nearSidePlane(eye: Vec3): ClipPlane {
  const { x, y, w, h } = GREENHOUSE_BOUNDS;
  const corners = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ].map(([cx = 0, cy = 0]) => toBabylon({ x: metres(cx), y: metres(cy), z: 0 }));
  const mid = toBabylon({ x: metres(x + w / 2), y: metres(y + h / 2), z: 0 });
  const dx = eye.x - mid.x;
  const dz = eye.z - mid.z;
  const length = Math.hypot(dx, dz) || 1;
  const [nx, nz] = [dx / length, dz / length];
  const near = Math.max(...corners.map((c) => nx * c.x + nz * c.z));
  return [nx, 0, nz, -near];
}

/**
 * The wall piece an opening's view mask hangs from, so the camera's cut of that piece takes the
 * mask along: the opening's lintel, else its sill, else none.
 */
export function openingHost(
  walls: readonly { readonly name: string }[],
  opening: string,
): string | undefined {
  const named = (kind: string): string | undefined =>
    walls.find((w) => w.name.endsWith(`.${kind}.${opening}`))?.name;
  return named('lintel') ?? named('sill');
}

/** Where the garden's frame lands in the greenhouse room's, metres: the garden's greenhouse rect onto the room's floor. */
export const STAND_IN_OFFSET = {
  x: metres(GREENHOUSE_FLOOR.x - GREENHOUSE.x),
  y: metres(GREENHOUSE_FLOOR.y - GREENHOUSE.y),
} as const;

/** A box of the stand-in: its extents in the room's plan frame (x east, y south, z up) and its flat colour, 0xRRGGBB. */
export interface StandInSlab {
  readonly name: string;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly z0: number;
  readonly z1: number;
  readonly colour: number;
}

/** A plant of the stand-in: a trunk with a crown on it, a cone or a sphere, standing on the ground at (x, y). */
export interface StandInPlant {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly crown: 'cone' | 'sphere';
  /** The trunk's height; the crown stands on it. */
  readonly trunk: number;
  /** The crown's radius, and its height. */
  readonly radius: number;
  readonly height: number;
  readonly trunkColour: number;
  readonly crownColour: number;
}

export interface StandIn {
  /** The lawn, a little under the room's floor, and under where the greenhouse stands too. */
  readonly ground: StandInSlab;
  /** The buildings and the fence ring. */
  readonly slabs: readonly StandInSlab[];
  /** Four tall thin slabs `sky.N`, `sky.E`, `sky.S`, `sky.W` standing outside the garden's bounds, so the glass above the low pieces shows sky and not the page. */
  readonly sky: readonly StandInSlab[];
  readonly plants: readonly StandInPlant[];
}

const BUILDING = 0xb9a58a;
const SHED_WALL = 0x8a6a4a;
const FENCE = 0x7a5a3a;
const TRUNK = 0x5a3d26;
const CROWN = 0x2f6b34;
const SKY = 0xbfd8e2;
/** The sky slabs' thickness, how far outside the garden's bounds they stand, and how high they reach, metres. */
const SKY_THICKNESS = 0.1;
const SKY_GAP = 2;
const SKY_HEIGHT = 12;
/** How far the lawn's top lies below the room's floor top: the floor box's thickness and a little over. */
const GROUND_DROP = FLOOR_THICKNESS + 0.02;
const CROWNS: Readonly<Partial<Record<string, StandInPlant['crown']>>> = { maple: 'sphere' };

const sameRect = (a: Rect, b: Rect): boolean =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

function slab(name: string, r: Rect, z0: number, z1: number, colour: number): StandInSlab {
  return {
    name,
    x0: metres(r.x) + STAND_IN_OFFSET.x,
    x1: metres(r.x + r.w) + STAND_IN_OFFSET.x,
    y0: metres(r.y) + STAND_IN_OFFSET.y,
    y1: metres(r.y + r.h) + STAND_IN_OFFSET.y,
    z0,
    z1,
    colour,
  };
}

/** The back garden seen from the greenhouse: its lawn, buildings, fences and source plants, the greenhouse's own rect left out. */
export function standIn(): StandIn {
  const { bounds, walls, props, floor } = GARDEN_ROOM;
  const slabs = walls
    .filter((rect) => !sameRect(rect, GREENHOUSE))
    .map((rect, n): StandInSlab => {
      if (sameRect(rect, HOUSE)) return slab('house', rect, 0, WALL_HEIGHT, BUILDING);
      if (sameRect(rect, SHED)) return slab('shed', rect, 0, WALL_HEIGHT, SHED_WALL);
      return slab(`fence.${String(n)}`, rect, 0, FENCE_HEIGHT_M, FENCE);
    });
  const plants = props.flatMap((prop): StandInPlant[] => {
    if (prop.speciesKey === undefined) return [];
    const crown = CROWNS[prop.speciesKey] ?? 'cone';
    return [
      {
        name: `plant.${prop.key}`,
        x: metres(prop.x) + STAND_IN_OFFSET.x,
        y: metres(prop.y) + STAND_IN_OFFSET.y,
        crown,
        trunk: 0.4,
        radius: 0.4,
        height: crown === 'cone' ? 1.2 : 0.8,
        trunkColour: TRUNK,
        crownColour: CROWN,
      },
    ];
  });
  const g = slab('ground', bounds, -GROUND_DROP - FLOOR_THICKNESS, -GROUND_DROP, floor);
  const edge = (name: string, x0: number, x1: number, y0: number, y1: number): StandInSlab => ({
    name,
    x0,
    x1,
    y0,
    y1,
    z0: 0,
    z1: SKY_HEIGHT,
    colour: SKY,
  });
  const near = SKY_GAP + SKY_THICKNESS;
  const sky = [
    edge('sky.N', g.x0 - near, g.x1 + near, g.y0 - near, g.y0 - SKY_GAP),
    edge('sky.E', g.x1 + SKY_GAP, g.x1 + near, g.y0 - near, g.y1 + near),
    edge('sky.S', g.x0 - near, g.x1 + near, g.y1 + SKY_GAP, g.y1 + near),
    edge('sky.W', g.x0 - near, g.x0 - SKY_GAP, g.y0 - near, g.y1 + near),
  ];
  return {
    ground: g,
    slabs,
    sky,
    plants,
  };
}
