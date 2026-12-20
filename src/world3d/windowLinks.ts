/**
 * Windows and glazed doors that look into another room's real 3D set. Each
 * room is built in its own frame: a link pairs one opening of a room with the
 * matching window or door on a neighbour's building face (the face's window
 * frames are the site plan's, at the room's own offsets), or with the
 * neighbour room's own window in the other side of a wall they share, and the
 * neighbour is moved so that opening sits exactly behind the room's. Pure; the renderer
 * places and clips the neighbour's set.
 */

import {
  DOOR_HEIGHT,
  WINDOW_HEAD,
  WINDOW_SHEET,
  windowSill,
  doorWidth,
  furnitureBox,
  metres,
  roomPlan3d,
} from './plan';
import { fromBabylon, toBabylon, type Vec3 } from './meshes';
import { WINDOW_LINKS, alongOf, type WindowLink } from './windowLinkTable';
import type { Rect, Room, RoomKey, Wall } from '../world/shedRoom';

/** True when the plan opening `name` of `room` is a linked window, on either side of a link between rooms, whose pane is glass so the neighbour shows through it. */
export function isLinkedWindow(room: RoomKey, name: string): boolean {
  return WINDOW_LINKS.some(
    (l) =>
      (l.room === room && name === l.opening) ||
      ('neighbourOpening' in l && l.neighbour === room && name === l.neighbourOpening),
  );
}

/**
 * A window's or door's opening, metres, as a flat rectangle in the plane of
 * its wall's side away from the viewer: through a north or south wall it spans
 * x0..x1 at y0 = y1, through an east or west wall y0..y1 at x0 = x1; z0..z1 is
 * its sill (or floor) to its head. `facing` is the way the viewer looks
 * through it: a room's own window faces its wall, a face's window faces away
 * from the face's side it is on.
 */
export interface Portal {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly z0: number;
  readonly z1: number;
  readonly facing: Wall;
}

const OPPOSITE: Record<Wall, Wall> = { N: 'S', S: 'N', E: 'W', W: 'E' };

/** The portal's plane: the plan y of a north- or south-facing one, the plan x of an east- or west-facing one. */
const planeOf = (p: Portal): number => (alongOf(p.facing) === 'x' ? p.y0 : p.x0);

/** What one room shows through a linked window or door: the neighbour, the offset that places it (added to its plan points, metres) and the opening it is seen through. */
export interface WindowView {
  readonly room: RoomKey;
  readonly neighbour: RoomKey;
  /** The linked opening's plan name in the room that owns it (`window.<n>`, or a door prop's key), the same for the view from either side. */
  readonly opening: string;
  readonly offset: { readonly x: number; readonly y: number; readonly z: number };
  readonly portal: Portal;
  /** The name of the building face the window is in, or the suffix of the names of the wall pieces round it (`wall.N.sill.<key>`), so a cut of that face or wall can take the view away. */
  readonly pieceKey: string;
}

/** The room's opening `name`, a window or a door, in its `wall`, as the plan cuts it, on the wall's outer side. */
function roomPortal(room: Room, name: string, wall: Wall): Portal | undefined {
  const o = roomPlan3d(room).openings.find((opening) => opening.name === name);
  if (o === undefined) return undefined;
  const { z0, z1 } = o;
  switch (wall) {
    case 'N':
      return { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y0, z0, z1, facing: wall };
    case 'S':
      return { x0: o.x0, x1: o.x1, y0: o.y1, y1: o.y1, z0, z1, facing: wall };
    case 'W':
      return { x0: o.x0, x1: o.x0, y0: o.y0, y1: o.y1, z0, z1, facing: wall };
    case 'E':
      return { x0: o.x1, x1: o.x1, y0: o.y0, y1: o.y1, z0, z1, facing: wall };
  }
}

/** A window piece or a door prop on a face: its rect in room px, and its span along the face (`a0`..`a1`) and up, metres. */
interface Fixture {
  readonly rect: Rect;
  readonly door: boolean;
  readonly a0: number;
  readonly a1: number;
  readonly z0: number;
  readonly z1: number;
}

/**
 * The window piece, or else the door prop on a wall, centred on `at` along
 * `along`: room x for one in a north or south face, room y for one in an east
 * or west side (a window piece with a `side`).
 */
function fixtureAt(room: Room, at: number, along: 'x' | 'y'): Fixture | undefined {
  const window = room.furniture.find(
    (f) =>
      f.sheet.key === WINDOW_SHEET &&
      (along === 'x'
        ? f.side === undefined && f.x + f.w / 2 === at
        : f.side !== undefined && f.y + f.h / 2 === at),
  );
  if (window !== undefined) {
    const [a0, a1] =
      along === 'x'
        ? [metres(window.x), metres(window.x + window.w)]
        : [metres(window.y), metres(window.y + window.h)];
    return { rect: window, door: false, a0, a1, z0: windowSill(room.key, window), z1: WINDOW_HEAD };
  }
  const door = room.props.find(
    (p) => p.wall !== undefined && alongOf(p.wall) === along && (along === 'x' ? p.x : p.y) === at,
  );
  if (door === undefined) return undefined;
  const half = doorWidth(door, along === 'x') / 2;
  const rect = { x: door.x - door.w / 2, y: door.y - door.h / 2, w: door.w, h: door.h };
  return { rect, door: true, a0: metres(at) - half, a1: metres(at) + half, z0: 0, z1: DOOR_HEIGHT };
}

/** Whether `outer` holds `inner` whole. */
const holds = (outer: Rect, inner: Rect): boolean =>
  outer.x <= inner.x &&
  outer.x + outer.w >= inner.x + inner.w &&
  outer.y <= inner.y &&
  outer.y + outer.h >= inner.y + inner.h;

/**
 * The face fixture centred on `at` in `room`, along the side `wall` of its
 * building toward the room's open ground, and the name of the piece it is in:
 * a south or north face's `spr_*_face`, or for an east or west side the
 * building's `spr_*_roof` box, which stands for its footprint.
 */
function facePortal(
  room: Room,
  at: number,
  wall: Wall,
): { portal: Portal; face: string } | undefined {
  const along = alongOf(wall);
  const fixture = fixtureAt(room, at, along);
  if (fixture === undefined) return undefined;
  const { rect, door, a0, a1, z0, z1 } = fixture;
  const host = along === 'x' ? '_face' : '_roof';
  const index = room.furniture.findIndex((f) => f.sheet.key.endsWith(host) && holds(f, rect));
  const face = room.furniture[index];
  if (face === undefined) return undefined;
  const box = furnitureBox(face, index, room.key);
  const facing = OPPOSITE[wall];
  const plane = { N: box.y0, S: box.y1, W: box.x0, E: box.x1 }[wall];
  return {
    face: door ? `door.${String(at)}` : box.name,
    portal:
      along === 'x'
        ? { x0: a0, x1: a1, y0: plane, y1: plane, z0, z1, facing }
        : { x0: plane, x1: plane, y0: a0, y1: a1, z0, z1, facing },
  };
}

/**
 * The neighbour's side of `link`: the face fixture on `link.neighbourCentre`, on
 * the face's side `link.wall`, named by its face; or, through a wall two rooms
 * share, the neighbour's own window in its opposite wall, on that wall's outer
 * side, named by itself.
 */
function neighbourPortal(
  link: WindowLink,
  roomOf: (key: RoomKey) => Room,
): { portal: Portal; face: string } | undefined {
  const neighbour = roomOf(link.neighbour);
  if ('neighbourCentre' in link) return facePortal(neighbour, link.neighbourCentre, link.wall);
  const portal = roomPortal(neighbour, link.neighbourOpening, OPPOSITE[link.wall]);
  return portal === undefined ? undefined : { portal, face: link.neighbourOpening };
}

/**
 * The view through `link`'s opening from `link.room`: the offset that puts the
 * neighbour's opening behind the room's, centre on centre and sill on sill,
 * with the neighbour's outer side (its face's, or its wall's) on the room
 * wall's outer side.
 */
export function windowView(
  link: WindowLink,
  roomOf: (key: RoomKey) => Room,
): WindowView | undefined {
  const portal = roomPortal(roomOf(link.room), link.opening, link.wall);
  const behind = neighbourPortal(link, roomOf)?.portal;
  if (portal === undefined || behind === undefined) return undefined;
  return {
    room: link.room,
    neighbour: link.neighbour,
    opening: link.opening,
    offset: {
      x: (portal.x0 + portal.x1) / 2 - (behind.x0 + behind.x1) / 2,
      y: (portal.y0 + portal.y1) / 2 - (behind.y0 + behind.y1) / 2,
      z: portal.z0 - behind.z0,
    },
    portal,
    pieceKey: link.opening,
  };
}

/**
 * The views through every linked window of `room`, in `WINDOW_LINKS` order:
 * out through the room's own linked windows onto their neighbours and, for a
 * room whose face carries a neighbour's windows (the front garden's house
 * face), in through those onto the neighbours. None when it has no linked
 * window.
 */
export function viewsFrom(room: RoomKey, roomOf: (key: RoomKey) => Room): WindowView[] {
  return WINDOW_LINKS.flatMap((l) => {
    if (l.room !== room && l.neighbour !== room) return [];
    const view = l.room === room ? windowView(l, roomOf) : inverseView(l, roomOf);
    return view === undefined ? [] : [view];
  });
}

/**
 * The view from the neighbour's side of `link`: through the face window
 * centred on `link.neighbourCentre`, or the neighbour's own window, into
 * `link.room`. The room is placed by the inverse of the offset `windowView`
 * gives, so its window opens behind the neighbour's, and the portal is the
 * neighbour's opening on the side away from the neighbour (the face's garden
 * side, or its wall's outer side). Its piece key is the face's name, or the
 * neighbour's window's, so the neighbour's wall cut takes the view with it.
 */
export function inverseView(
  link: WindowLink,
  roomOf: (key: RoomKey) => Room,
): WindowView | undefined {
  const forward = windowView(link, roomOf);
  const behind = neighbourPortal(link, roomOf);
  if (forward === undefined || behind === undefined) return undefined;
  const { x, y, z } = forward.offset;
  return {
    room: link.neighbour,
    neighbour: link.room,
    opening: link.opening,
    offset: { x: -x, y: -y, z: -z },
    portal: behind.portal,
    pieceKey: behind.face,
  };
}

/** A clip plane in Babylon's frame, (a, b, c, d): Babylon drops a fragment at p where a p.x + b p.y + c p.z + d > 0. */
export type ClipPlane = readonly [number, number, number, number];

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

/** The plane through `a`, `b` and `c`, turned so `kept` is on its kept side. */
function planeThrough(a: Vec3, b: Vec3, c: Vec3, kept: Vec3): ClipPlane {
  const n = cross(sub(b, a), sub(c, a));
  const d = -dot(n, a);
  const s = dot(n, kept) + d > 0 ? -1 : 1;
  return [s * n.x, s * n.y, s * n.z, s * d];
}

/**
 * The planes that keep only what the camera at `eye` (Babylon's frame) sees
 * through `portal`: one through the eye and each edge of the window, and the
 * wall's outer plane, which drops everything on the camera's side of it, so a
 * neighbour drawn with them shows in the window and nowhere else. Undefined
 * when the eye is not on the side of the wall the portal is looked through
 * from (behind its `facing`).
 */
export function portalPlanes(portal: Portal, eye: Vec3): ClipPlane[] | undefined {
  const plan = fromBabylon(eye);
  const plane = planeOf(portal);
  // How far the plane lies ahead of the eye, looking the way the portal faces: only an eye behind it sees through.
  const ahead = { N: plan.y - plane, S: plane - plan.y, W: plan.x - plane, E: plane - plan.x };
  if (ahead[portal.facing] <= 0) return undefined;
  const corner = (x: number, y: number, z: number): Vec3 => toBabylon({ x, y, z });
  const a = corner(portal.x0, portal.y0, portal.z0);
  const b = corner(portal.x1, portal.y1, portal.z0);
  const c = corner(portal.x1, portal.y1, portal.z1);
  const d = corner(portal.x0, portal.y0, portal.z1);
  const middle = toBabylon({
    x: (portal.x0 + portal.x1) / 2,
    y: (portal.y0 + portal.y1) / 2,
    z: (portal.z0 + portal.z1) / 2,
  });
  const beyond = { x: 2 * middle.x - eye.x, y: 2 * middle.y - eye.y, z: 2 * middle.z - eye.z };
  return [
    planeThrough(eye, a, b, beyond),
    planeThrough(eye, b, c, beyond),
    planeThrough(eye, c, d, beyond),
    planeThrough(eye, d, a, beyond),
    planeThrough(a, b, c, beyond),
  ];
}

/** True when the box from `lo` to `hi` (Babylon's frame) lies wholly on the dropped side of one of `planes`, so none of it can show. */
export function outsidePlanes(planes: readonly ClipPlane[], lo: Vec3, hi: Vec3): boolean {
  // The box's corner furthest toward a plane's kept side is the one that decides.
  return planes.some(
    ([a, b, c, d]) =>
      a * (a < 0 ? hi.x : lo.x) + b * (b < 0 ? hi.y : lo.y) + c * (c < 0 ? hi.z : lo.z) + d > 0,
  );
}

/** A plane of the camera's frustum in Babylon's frame, (a, b, c, d), as Babylon's `Frustum.GetPlanes` gives it: a point p is inside where a p.x + b p.y + c p.z + d >= 0. */
export type FrustumPlane = readonly [number, number, number, number];

/**
 * Whether any of `portal`'s rectangle can be on screen: false only when its
 * four corners lie wholly outside one plane of the camera's `frustum`. A
 * conservative test, so a rectangle across a frustum's corner may count as on
 * screen, never one in view as off it.
 */
export function portalOnScreen(portal: Portal, frustum: readonly FrustumPlane[]): boolean {
  const corners = [
    toBabylon({ x: portal.x0, y: portal.y0, z: portal.z0 }),
    toBabylon({ x: portal.x1, y: portal.y1, z: portal.z0 }),
    toBabylon({ x: portal.x1, y: portal.y1, z: portal.z1 }),
    toBabylon({ x: portal.x0, y: portal.y0, z: portal.z1 }),
  ];
  return !frustum.some(([a, b, c, d]) => corners.every((p) => a * p.x + b * p.y + c * p.z + d < 0));
}

/** Whether any of `box` (the plan's frame, metres) can be on screen: false only when its eight corners lie wholly outside one plane of the camera's `frustum`, conservative as `portalOnScreen` is. */
export function boxOnScreen(
  box: {
    readonly x0: number;
    readonly x1: number;
    readonly y0: number;
    readonly y1: number;
    readonly z0: number;
    readonly z1: number;
  },
  frustum: readonly FrustumPlane[],
): boolean {
  const corners = [box.x0, box.x1].flatMap((x) =>
    [box.y0, box.y1].flatMap((y) => [box.z0, box.z1].map((z) => toBabylon({ x, y, z }))),
  );
  return !frustum.some(([a, b, c, d]) => corners.every((p) => a * p.x + b * p.y + c * p.z + d < 0));
}

/** The size of the polygon offset a view's meshes draw with (`viewDepthOffset`): twice the Inked art's. */
export const VIEW_DEPTH_OFFSET = 4;

/**
 * The polygon offset, factor and units, added to the material of a view's mesh named `name` while it draws
 * clipped to its window (or the greenhouse's box); positive pushes it away from the camera. A view stands
 * its neighbour sill on sill with the room (`windowView`), so some of it lies at the very depth of the room's
 * own surfaces. Its floor and the art laid on it lie in the room's ground, which is never inked, and win
 * (negative): the room's grass shows nowhere in the neighbour. Everything else loses (positive): the
 * neighbour's sill, jambs and head lie in the cut of the room's face or wall, which is inked, and an inked
 * piece draws its outline shell first and then must paint over it, so where it lost such a tie its ink showed
 * through as black bands.
 */
export function viewDepthOffset(name: string): number {
  return /(^|\.)floor(\.[a-z]+)?$/.test(name) ? -VIEW_DEPTH_OFFSET : VIEW_DEPTH_OFFSET;
}

/** Whether the camera's cut takes the face named `pieceKey`, or a wall piece ending in it, which the window in it goes with. */
export function wallCut(cut: readonly string[], pieceKey: string): boolean {
  return cut.some((name) => name === pieceKey || name.endsWith(`.${pieceKey}`));
}
