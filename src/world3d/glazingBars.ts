/**
 * The glazing bars of the back garden's greenhouse, as pure data in the plan's frame (metres): the
 * mullions up its four walls, the sill and eaves rails round them, and the rafters on the two roof
 * planes with the ridge. The renderer draws them as the dark frame of the glass; the door's
 * opening in the south face is left clear.
 */

import { toBabylon } from './meshes';
import { DOOR_HEIGHT, DOOR_WIDTH, type Roof, type RoomPlan3d } from './plan';

/** A bar's cross-section, a square this wide, metres. */
export const BAR_THICKNESS = 0.045;

/** The most the bars of a run stand apart, centre to centre, metres: each run is divided into equal bays of at most this. */
export const BAR_SPACING = 0.7;

export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A bar: the centre line from `from` to `to`, square in section. */
export interface Bar {
  readonly from: Point3;
  readonly to: Point3;
}

/** The glass house the bars frame. */
export interface GlazingSpec {
  /** The walls' footprint and their height to the eaves. */
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly height: number;
  /** The door's opening in the south face: the span along x, and how high it is. */
  readonly door: { readonly x0: number; readonly x1: number; readonly height: number };
  /** The gable roof over the walls. */
  readonly roof: Roof;
}

/** The bars by the piece they hang from, so the camera's cut of that piece takes them along. */
export interface GlazingBars {
  /** The north, east and west walls'. */
  readonly body: readonly Bar[];
  /** The south wall's, the face with the door. */
  readonly face: readonly Bar[];
  /** The roof's rafters and ridge. */
  readonly roof: readonly Bar[];
}

const bar = (from: Point3, to: Point3): Bar => ({ from, to });

/** The positions from `a` to `b`, ends included, that divide it into equal bays none wider than `BAR_SPACING`. */
function stations(a: number, b: number): number[] {
  const bays = Math.ceil((b - a) / BAR_SPACING - 1e-9);
  return Array.from({ length: bays + 1 }, (_, i) => a + ((b - a) * i) / bays);
}

/** The bars of the greenhouse `spec` describes. */
export function glazingBars(spec: GlazingSpec): GlazingBars {
  const { door, roof } = spec;
  if (roof.form.kind !== 'gable') throw new Error('the greenhouse roof is a gable');
  const h = BAR_THICKNESS / 2;
  const [x0, x1, y0, y1] = [spec.x0 + h, spec.x1 - h, spec.y0 + h, spec.y1 - h];
  const [sill, head] = [h, spec.height - h];
  const inDoor = (x: number): boolean => x + h > door.x0 && x - h < door.x1;

  const north = [
    ...stations(x0, x1).map((x) => bar({ x, y: y0, z: 0 }, { x, y: y0, z: spec.height })),
    bar({ x: x0, y: y0, z: sill }, { x: x1, y: y0, z: sill }),
    bar({ x: x0, y: y0, z: head }, { x: x1, y: y0, z: head }),
  ];
  const sides = [x0, x1].flatMap((x) => [
    ...stations(y0, y1)
      .slice(1, -1)
      .map((y) => bar({ x, y, z: 0 }, { x, y, z: spec.height })),
    bar({ x, y: y0, z: sill }, { x, y: y1, z: sill }),
    bar({ x, y: y0, z: head }, { x, y: y1, z: head }),
  ]);
  const face = [
    ...stations(x0, x1)
      .filter((x) => !inDoor(x))
      .map((x) => bar({ x, y: y1, z: 0 }, { x, y: y1, z: spec.height })),
    bar({ x: x0, y: y1, z: sill }, { x: door.x0, y: y1, z: sill }),
    bar({ x: door.x1, y: y1, z: sill }, { x: x1, y: y1, z: sill }),
    bar({ x: x0, y: y1, z: head }, { x: x1, y: y1, z: head }),
  ];

  const { axis } = roof.form;
  const at = (along: number, across: number, z: number): Point3 =>
    axis === 'x' ? { x: along, y: across, z } : { x: across, y: along, z };
  const [a0, a1] = axis === 'x' ? [roof.x0, roof.x1] : [roof.y0, roof.y1];
  const [c0, c1] = axis === 'x' ? [roof.y0, roof.y1] : [roof.x0, roof.x1];
  const middle = (c0 + c1) / 2;
  const rafters = stations(a0 + h, a1 - h).flatMap((along) => [
    bar(at(along, c0, roof.low), at(along, middle, roof.high)),
    bar(at(along, c1, roof.low), at(along, middle, roof.high)),
  ]);
  const ridge = bar(at(a0, middle, roof.high), at(a1, middle, roof.high));

  return { body: [...north, ...sides], face, roof: [...rafters, ridge] };
}

/** The pieces of the garden's greenhouse the bars hang from, by plan name, and the bars. */
export interface GreenhouseGlazing {
  readonly bodyName: string;
  readonly faceName: string;
  readonly roofName: string;
  readonly bars: GlazingBars;
}

/** The greenhouse's bars from the garden's plan, or undefined for a plan with no greenhouse. */
export function greenhouseGlazing(plan: RoomPlan3d): GreenhouseGlazing | undefined {
  const body = plan.furniture.find((b) => b.name.endsWith('spr_greenhouse_roof'));
  const face = plan.furniture.find((b) => b.name.endsWith('spr_greenhouse_face'));
  const roof = plan.roofs.find((r) => r.name.endsWith('spr_greenhouse_roof'));
  const door = plan.anchors.find((a) => a.key === 'door_greenhouse');
  if (!body || !face || !roof || !door) return undefined;
  const half = Math.max(DOOR_WIDTH, door.width) / 2;
  const bars = glazingBars({
    ...body,
    height: body.z1,
    door: { x0: door.x - half, x1: door.x + half, height: DOOR_HEIGHT },
    roof,
  });
  return { bodyName: body.name, faceName: face.name, roofName: roof.name, bars };
}

/** Triangles for a set of bars, flat shaded, 16 vertices to a bar. */
export interface BarMesh {
  readonly positions: number[];
  readonly normals: number[];
  readonly indices: number[];
}

type Vec = readonly [number, number, number];

const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** The square prisms of `bars`, `BAR_THICKNESS` across, as one mesh's vertex data in Babylon's frame about `origin` (also Babylon's); the ends are left open and no face is culled. */
export function barMesh(bars: readonly Bar[], origin: Point3): BarMesh {
  const mesh: BarMesh = { positions: [], normals: [], indices: [] };
  const h = BAR_THICKNESS / 2;
  for (const { from, to } of bars) {
    const along = unit([to.x - from.x, to.y - from.y, to.z - from.z]);
    const u = unit(cross(along, Math.abs(along[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const v = cross(along, u);
    const back = (a: Vec): Vec => [-a[0], -a[1], -a[2]];
    // Each of the four sides: the way it faces, and the way it runs across.
    const sides: readonly (readonly [Vec, Vec])[] = [
      [u, v],
      [back(u), v],
      [v, u],
      [back(v), u],
    ];
    for (const [normal, across] of sides) {
      const base = mesh.positions.length / 3;
      for (const end of [from, to]) {
        for (const s of [-1, 1]) {
          const p = toBabylon({
            x: end.x + (normal[0] + s * across[0]) * h,
            y: end.y + (normal[1] + s * across[1]) * h,
            z: end.z + (normal[2] + s * across[2]) * h,
          });
          const n = toBabylon({ x: normal[0], y: normal[1], z: normal[2] });
          mesh.positions.push(p.x - origin.x, p.y - origin.y, p.z - origin.z);
          mesh.normals.push(n.x, n.y, n.z);
        }
      }
      mesh.indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  return mesh;
}
