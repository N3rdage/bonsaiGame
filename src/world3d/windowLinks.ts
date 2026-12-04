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
  WINDOW_SILL,
  doorWidth,
  furnitureBox,
  metres,
  roomPlan3d,
} from './plan';
import { fromBabylon, toBabylon, type Vec3 } from './meshes';
import { WINDOW_LINKS, type WindowLink } from './windowLinkTable';
import type { Rect, Room, RoomKey } from '../world/shedRoom';

/** True when the plan opening `name` of `room` is a linked window, on either side of a link between rooms, whose pane is glass so the neighbour shows through it. */
export function isLinkedWindow(room: RoomKey, name: string): boolean {
  return WINDOW_LINKS.some(
    (l) =>
      (l.room === room && name === l.opening) ||
      ('neighbourOpening' in l && l.neighbour === room && name === l.neighbourOpening),
  );
}

/** A window's or door's opening in its room's plan, metres: its span along x, its sill (or floor) and head, and the plane (plan y) of its wall's side facing away from the room. */
export interface Portal {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  readonly y: number;
}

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

/** The room's opening `name`, a window or a door, in its north or south `wall`, as the plan cuts it, with the wall's outer side. */
function roomPortal(room: Room, name: string, wall: 'N' | 'S'): Portal | undefined {
  const opening = roomPlan3d(room).openings.find((o) => o.name === name);
  if (opening === undefined) return undefined;
  const y = wall === 'N' ? opening.y0 : opening.y1;
  return { x0: opening.x0, x1: opening.x1, z0: opening.z0, z1: opening.z1, y };
}

/** A window piece or a door prop on a face: its rect in room px, and its span along x and up, metres. */
interface Fixture {
  readonly rect: Rect;
  readonly door: boolean;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

/** The window piece, or else the door prop on a wall, centred on room x `cx`. */
function fixtureAt(room: Room, cx: number): Fixture | undefined {
  const window = room.furniture.find((f) => f.sheet.key === WINDOW_SHEET && f.x + f.w / 2 === cx);
  if (window !== undefined) {
    const [x0, x1] = [metres(window.x), metres(window.x + window.w)];
    return { rect: window, door: false, x0, x1, z0: WINDOW_SILL, z1: WINDOW_HEAD };
  }
  const door = room.props.find((p) => p.wall !== undefined && p.x === cx);
  if (door === undefined) return undefined;
  const half = doorWidth(door, true) / 2;
  const rect = { x: door.x - door.w / 2, y: door.y - door.h / 2, w: door.w, h: door.h };
  return { rect, door: true, x0: metres(cx) - half, x1: metres(cx) + half, z0: 0, z1: DOOR_HEIGHT };
}

/** The face fixture centred on `cx` in `room`, on the side `wall` of its face, toward the room's open ground, and the name of the face it is in. */
function facePortal(
  room: Room,
  cx: number,
  wall: 'N' | 'S',
): { portal: Portal; face: string } | undefined {
  const fixture = fixtureAt(room, cx);
  if (fixture === undefined) return undefined;
  const { rect, door, x0, x1, z0, z1 } = fixture;
  const index = room.furniture.findIndex(
    (f) =>
      f.sheet.key.endsWith('_face') &&
      f.x <= rect.x &&
      f.x + f.w >= rect.x + rect.w &&
      f.y <= rect.y &&
      f.y + f.h >= rect.y + rect.h,
  );
  const face = room.furniture[index];
  if (face === undefined) return undefined;
  const box = furnitureBox(face, index, room.key);
  return {
    face: door ? `door.${String(cx)}` : box.name,
    portal: { x0, x1, z0, z1, y: wall === 'N' ? box.y0 : box.y1 },
  };
}

/**
 * The neighbour's side of `link`: the face fixture on `link.neighbourCx`, on
 * the face's side `link.wall`, named by its face; or, through a wall two rooms
 * share, the neighbour's own window in its opposite wall, on that wall's outer
 * side, named by itself.
 */
function neighbourPortal(
  link: WindowLink,
  roomOf: (key: RoomKey) => Room,
): { portal: Portal; face: string } | undefined {
  const neighbour = roomOf(link.neighbour);
  if ('neighbourCx' in link) return facePortal(neighbour, link.neighbourCx, link.wall);
  const portal = roomPortal(neighbour, link.neighbourOpening, link.wall === 'N' ? 'S' : 'N');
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
      y: portal.y - behind.y,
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
 * centred on `link.neighbourCx`, or the neighbour's own window, into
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
 * when the eye is not on `inside`'s side of the wall (`inside` is a plan y in
 * the room).
 */
export function portalPlanes(portal: Portal, eye: Vec3, inside: number): ClipPlane[] | undefined {
  if (Math.sign(fromBabylon(eye).y - portal.y) !== Math.sign(inside - portal.y)) return undefined;
  const corner = (x: number, z: number): Vec3 => toBabylon({ x, y: portal.y, z });
  const a = corner(portal.x0, portal.z0);
  const b = corner(portal.x1, portal.z0);
  const c = corner(portal.x1, portal.z1);
  const d = corner(portal.x0, portal.z1);
  const middle = toBabylon({
    x: (portal.x0 + portal.x1) / 2,
    y: portal.y,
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

/** Whether the camera's cut takes the face named `pieceKey`, or a wall piece ending in it, which the window in it goes with. */
export function wallCut(cut: readonly string[], pieceKey: string): boolean {
  return cut.some((name) => name === pieceKey || name.endsWith(`.${pieceKey}`));
}
