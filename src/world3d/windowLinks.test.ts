import { describe, expect, it } from 'vitest';
import { ROOMS } from '../world/gardenRoom';
import { HOUSE_FACE } from '../world/frontGardenRoom';
import { WALL_BAND, type RoomKey } from '../world/shedRoom';
import { roomDetails } from './details';
import { WINDOW_HEAD, WINDOW_SILL, metres, roomPlan3d } from './plan';
import { meshDraws, toBabylon, type Vec3 } from './meshes';
import {
  inverseView,
  isLinkedWindow,
  outsidePlanes,
  portalOnScreen,
  portalPlanes,
  VIEW_DEPTH_OFFSET,
  viewDepthOffset,
  viewsFrom,
  wallCut,
  windowView,
  type FrustumPlane,
} from './windowLinks';
import { WINDOW_LINKS, linkedFaceCentres, type FaceLink } from './windowLinkTable';

const roomOf = (key: RoomKey) => ROOMS[key];
const FACE_LINKS = WINDOW_LINKS.filter((l): l is FaceLink => 'neighbourCentre' in l);

describe('windowView', () => {
  it('puts the front garden house window at x 144 behind the lounge west window', () => {
    const view = viewsFrom('lounge', roomOf)[0];
    if (view === undefined) throw new Error('the lounge has no linked window');
    expect(view.neighbour).toBe('frontGarden');
    // The lounge window spans room x 112..144 in its north wall, from sill to head.
    expect(view.portal).toMatchObject({ x0: 3.5, x1: 4.5, z0: WINDOW_SILL, z1: WINDOW_HEAD });
    expect(view.portal.y0).toBe(metres(ROOMS.lounge.bounds.y));
    // Centre on centre: the garden window's centre, 144 px, lands on the lounge window's, 128 px.
    expect(metres(144) + view.offset.x).toBeCloseTo(metres(128));
    // Sill on sill: both windows stand from WINDOW_SILL on floors at 0.
    expect(view.offset.z).toBe(0);
    expect(view.pieceKey).toBe('window.0');
  });

  it('puts the front garden house window at x 320 behind the lounge east window', () => {
    const view = viewsFrom('lounge', roomOf)[1];
    if (view === undefined) throw new Error('the lounge has no second linked window');
    expect(view.neighbour).toBe('frontGarden');
    // The lounge's east window spans room x 288..320, from sill to head.
    expect(view.portal).toMatchObject({ x0: 9, x1: 10, z0: WINDOW_SILL, z1: WINDOW_HEAD });
    expect(view.portal.y0).toBe(metres(ROOMS.lounge.bounds.y));
    // Centre on centre: the garden window's centre, 320 px, lands on the window's, 304 px.
    expect(metres(320) + view.offset.x).toBeCloseTo(metres(304));
    expect(view.offset.z).toBe(0);
    expect(view.pieceKey).toBe('window.1');
    expect(view.opening).toBe('window.1');
    const face = ROOMS.frontGarden.furniture.find(
      (f) => f.sheet.key === 'spr_house_face' && f.x <= 320 && f.x + f.w >= 320,
    );
    if (face === undefined) throw new Error('no house face holding the window');
    expect(metres(face.y + face.h - WALL_BAND) + view.offset.y).toBeCloseTo(view.portal.y0);
  });

  it("gives a room a view through each of its links, in the links' order", () => {
    expect(viewsFrom('lounge', roomOf).map((v) => v.opening)).toEqual([
      'window.0',
      'window.1',
      'window.2',
      'window.0',
    ]);
    expect(viewsFrom('lounge', roomOf).at(-1)?.neighbour).toBe('shed');
    expect(viewsFrom('study', roomOf).map((v) => v.opening)).toEqual(['window.0', 'door_garden']);
    expect(viewsFrom('shed', roomOf).map((v) => v.opening)).toEqual([
      'window.1',
      'window.2',
      'window.0',
    ]);
  });

  it("lays the house face's garden side on the lounge wall's outer side", () => {
    const view = viewsFrom('lounge', roomOf)[0];
    if (view === undefined) throw new Error('the lounge has no linked window');
    const face = ROOMS.frontGarden.furniture.find((f) => f.sheet.key === 'spr_house_face');
    if (face === undefined) throw new Error('no house face');
    // The face's box is its rect's bottom wall band (plan.ts furnitureBox).
    const faceOuter = metres(face.y + face.h - WALL_BAND);
    expect(faceOuter + view.offset.y).toBeCloseTo(view.portal.y0);
  });

  it('clips the neighbour to what the eye sees through the window', () => {
    const portal = { x0: 0, x1: 1, y0: 0, y1: 0, z0: 1, z1: 2, facing: 'N' } as const;
    // The eye in the room, south of the wall (plan y 3), 1.5 m up; in Babylon z is minus plan y.
    const eye = toBabylon({ x: 0.5, y: 3, z: 1.5 });
    const planes = portalPlanes(portal, eye);
    if (planes === undefined) throw new Error('no planes');
    const kept = (p: { x: number; y: number; z: number }) =>
      planes.every(([a, b, c, d]) => a * p.x + b * p.y + c * p.z + d <= 1e-9);
    // Straight on through the window's middle, beyond the wall: kept.
    expect(kept(toBabylon({ x: 0.5, y: -3, z: 1.5 }))).toBe(true);
    // Beyond the wall but off to the side, behind the wall's solid part: dropped.
    expect(kept(toBabylon({ x: 4, y: -3, z: 1.5 }))).toBe(false);
    // On the room's side of the wall: dropped.
    expect(kept(toBabylon({ x: 0.5, y: 1, z: 1.5 }))).toBe(false);
    // A box beyond the window is drawn; one off to the side, or one straddling nothing in view, is not.
    const box = (x: number, y: number) => [
      toBabylon({ x: x - 0.2, y: y + 0.2, z: 1.3 }),
      toBabylon({ x: x + 0.2, y: y - 0.2, z: 1.7 }),
    ];
    const [lo, hi] = box(0.5, -3);
    const [farLo, farHi] = box(4, -3);
    if (!lo || !hi || !farLo || !farHi) throw new Error('no box');
    expect(outsidePlanes(planes, lo, hi)).toBe(false);
    expect(outsidePlanes(planes, farLo, farHi)).toBe(true);
    // An eye beyond the wall sees no view.
    expect(portalPlanes(portal, toBabylon({ x: 0.5, y: -1, z: 1.5 }))).toBeUndefined();
  });

  it('puts the front garden house window at x 512 behind the study window', () => {
    const view = viewsFrom('study', roomOf)[0];
    if (view === undefined) throw new Error('the study has no linked window');
    expect(view.neighbour).toBe('frontGarden');
    expect(view.portal).toMatchObject({
      x0: metres(208),
      x1: metres(240),
      z0: WINDOW_SILL,
      z1: WINDOW_HEAD,
    });
    expect(view.portal.y0).toBe(metres(ROOMS.study.bounds.y));
    // Centre on centre: the garden window's centre, 512 px, lands on the study window's, 224 px.
    expect(metres(512) + view.offset.x).toBeCloseTo(metres(224));
    expect(view.offset.z).toBe(0);
    expect(view.pieceKey).toBe('window.0');
    const face = ROOMS.frontGarden.furniture.find(
      (f) => f.sheet.key === 'spr_house_face' && f.x <= 512 && f.x + f.w >= 512,
    );
    if (face === undefined) throw new Error('no house face holding the window');
    expect(metres(face.y + face.h - WALL_BAND) + view.offset.y).toBeCloseTo(view.portal.y0);
    expect(isLinkedWindow('study', 'window.0')).toBe(true);
    expect(isLinkedWindow('study', 'window.1')).toBe(false);
  });

  it('gives nothing for a window or a neighbour window that is not there', () => {
    const [link] = WINDOW_LINKS;
    if (link === undefined) throw new Error('no links');
    expect(windowView({ ...link, opening: 'window.9' }, roomOf)).toBeUndefined();
    expect(windowView({ ...link, neighbourCentre: 100 }, roomOf)).toBeUndefined();
    const through = { room: 'shed', opening: 'window.0', wall: 'N', neighbour: 'lounge' } as const;
    expect(windowView({ ...through, neighbourOpening: 'window.9' }, roomOf)).toBeUndefined();
    expect(inverseView({ ...through, neighbourOpening: 'window.9' }, roomOf)).toBeUndefined();
  });

  it("glazes only the linked window's pane", () => {
    const panes = (n: number) =>
      roomDetails(ROOMS.lounge, roomPlan3d(ROOMS.lounge))
        .find((d) => d.name === `window.${String(n)}`)
        ?.parts.filter((p) => p.glass === true).length;
    expect(isLinkedWindow('lounge', 'window.0')).toBe(true);
    expect(panes(0)).toBe(1);
    expect(isLinkedWindow('lounge', 'window.1')).toBe(true);
    expect(panes(1)).toBe(1);
    expect(isLinkedWindow('lounge', 'window.2')).toBe(true);
    expect(panes(2)).toBe(1);
    expect(isLinkedWindow('lounge', 'window.3')).toBe(true);
    expect(panes(3)).toBe(1);
    expect(isLinkedWindow('lounge', 'window.4')).toBe(false);
    expect(isLinkedWindow('shed', 'window.0')).toBe(true);
  });
});

describe('the window between the shed and the lounge', () => {
  const link = WINDOW_LINKS.find((l) => l.room === 'shed' && l.neighbour === 'lounge');
  if (link === undefined) throw new Error('no shed-lounge link');
  const forward = windowView(link, roomOf);
  const inverse = inverseView(link, roomOf);
  if (forward === undefined || inverse === undefined) throw new Error('no view');
  const lounge = roomPlan3d(ROOMS.lounge).openings.find((o) => o.name === 'window.3');
  const shed = roomPlan3d(ROOMS.shed).openings.find((o) => o.name === 'window.0');
  if (lounge === undefined || shed === undefined) throw new Error('no openings');

  it("puts the lounge's south window exactly behind the shed's north window", () => {
    expect([forward.room, forward.neighbour, forward.pieceKey]).toEqual([
      'shed',
      'lounge',
      'window.0',
    ]);
    expect(forward.portal).toEqual({
      x0: shed.x0,
      x1: shed.x1,
      z0: shed.z0,
      z1: shed.z1,
      y0: shed.y0,
      y1: shed.y0,
      facing: 'N',
    });
    // The lounge window, moved into the shed's frame, spans the shed's, its wall's outer side on the shed wall's.
    expect(lounge.x0 + forward.offset.x).toBeCloseTo(shed.x0);
    expect(lounge.x1 + forward.offset.x).toBeCloseTo(shed.x1);
    expect(lounge.z0 + forward.offset.z).toBeCloseTo(shed.z0);
    expect(lounge.z1 + forward.offset.z).toBeCloseTo(shed.z1);
    expect(lounge.y1 + forward.offset.y).toBeCloseTo(shed.y0);
  });

  it("puts the shed's north window exactly behind the lounge's south window", () => {
    expect([inverse.room, inverse.neighbour, inverse.opening, inverse.pieceKey]).toEqual([
      'lounge',
      'shed',
      'window.0',
      'window.3',
    ]);
    expect(inverse.portal).toEqual({
      x0: lounge.x0,
      x1: lounge.x1,
      z0: lounge.z0,
      z1: lounge.z1,
      y0: lounge.y1,
      y1: lounge.y1,
      facing: 'S',
    });
    expect(shed.x0 + inverse.offset.x).toBeCloseTo(lounge.x0);
    expect(shed.x1 + inverse.offset.x).toBeCloseTo(lounge.x1);
    expect(shed.z0 + inverse.offset.z).toBeCloseTo(lounge.z0);
    expect(shed.y0 + inverse.offset.y).toBeCloseTo(lounge.y1);
  });

  it('is seen from inside each room, and dropped with the wall the window is in', () => {
    const shedStart = roomPlan3d(ROOMS.shed).playerStart;
    const loungeStart = roomPlan3d(ROOMS.lounge).playerStart;
    expect(shedStart.y).toBeGreaterThan(forward.portal.y0);
    expect(loungeStart.y).toBeLessThan(inverse.portal.y0);
    const eye = (y: number) => toBabylon({ x: lounge.x0, y, z: 1.5 });
    expect(portalPlanes(forward.portal, eye(shedStart.y))).toBeDefined();
    expect(portalPlanes(inverse.portal, eye(loungeStart.y))).toBeDefined();
    const loungeCut = roomPlan3d(ROOMS.lounge).walls.map((w) => w.name);
    expect(loungeCut.some((name) => wallCut([name], inverse.pieceKey))).toBe(true);
    expect(linkedFaceCentres('lounge')).toEqual([]);
  });
});

describe("the shed's east window, through an east wall", () => {
  const link = WINDOW_LINKS.find((l) => l.room === 'shed' && l.wall === 'E');
  if (link === undefined) throw new Error('no east link');
  const forward = windowView(link, roomOf);
  const inverse = inverseView(link, roomOf);
  if (forward === undefined || inverse === undefined) throw new Error('no view');
  const shed = roomPlan3d(ROOMS.shed).openings.find((o) => o.name === 'window.2');
  if (shed === undefined) throw new Error('no opening');
  const gardenPlan = roomPlan3d(ROOMS.garden);
  // The shed's block in the garden: its roof's box, 0..9 m x 4.5..9 m, cut open along y at the pane.
  const block = 'furniture.4.spr_shed_roof';

  it("looks out of the shed's east wall, its portal an x plane spanning the window along y", () => {
    expect([forward.room, forward.neighbour, forward.pieceKey]).toEqual([
      'shed',
      'garden',
      'window.2',
    ]);
    expect(forward.portal).toEqual({
      x0: shed.x1,
      x1: shed.x1,
      y0: shed.y0,
      y1: shed.y1,
      z0: WINDOW_SILL,
      z1: WINDOW_HEAD,
      facing: 'E',
    });
    expect(inverse.portal).toEqual({
      x0: 9,
      x1: 9,
      y0: 6.125,
      y1: 7.375,
      z0: WINDOW_SILL,
      z1: WINDOW_HEAD,
      facing: 'W',
    });
    expect([inverse.room, inverse.neighbour, inverse.opening, inverse.pieceKey]).toEqual([
      'garden',
      'shed',
      'window.2',
      block,
    ]);
  });

  it('puts each opening exactly behind the other, by the forward offset and its inverse', () => {
    // The garden pane, moved into the shed's frame: on the shed wall's outer side, centred on the window, sill on sill.
    expect(inverse.portal.x0 + forward.offset.x).toBeCloseTo(shed.x1);
    expect((inverse.portal.y0 + inverse.portal.y1) / 2 + forward.offset.y).toBeCloseTo(
      (shed.y0 + shed.y1) / 2,
    );
    expect(inverse.portal.z0 + forward.offset.z).toBeCloseTo(shed.z0);
    // The shed window, moved into the garden's frame: on the shed block's east side at x 9 m, centred on plan y 6.75.
    expect(shed.x1 + inverse.offset.x).toBeCloseTo(9);
    expect((shed.y0 + shed.y1) / 2 + inverse.offset.y).toBeCloseTo(6.75);
    expect(shed.z0 + inverse.offset.z).toBeCloseTo(WINDOW_SILL);
  });

  it('gives both rooms the view, seen only from their own side of the wall', () => {
    expect(viewsFrom('shed', roomOf).map((v) => v.opening)).toContain('window.2');
    expect(viewsFrom('garden', roomOf).map((v) => v.opening)).toContain('window.2');
    const at = (x: number, y: number) => toBabylon({ x, y, z: 1.5 });
    const shedStart = roomPlan3d(ROOMS.shed).playerStart;
    // In the shed, west of its east wall; out in the notch, east of the shed's side.
    expect(portalPlanes(forward.portal, at(shedStart.x, shedStart.y))).toBeDefined();
    expect(portalPlanes(forward.portal, at(shed.x1 + 2, 4))).toBeUndefined();
    expect(portalPlanes(inverse.portal, at(12, 6.75))).toBeDefined();
    expect(portalPlanes(inverse.portal, at(5, 6.75))).toBeUndefined();
  });

  it('clips the view to what the eye sees through the window along y', () => {
    const eye = at3(12, 6.75);
    const planes = portalPlanes(inverse.portal, eye);
    if (planes === undefined) throw new Error('no planes');
    const kept = (x: number, y: number) =>
      planes.every(([a, b, c, d]) => {
        const p = at3(x, y);
        return a * p.x + b * p.y + c * p.z + d <= 1e-9;
      });
    // Straight on through the pane, inside the shed: kept; off to the side behind the wall, or on the notch side: dropped.
    expect(kept(7, 6.75)).toBe(true);
    expect(kept(7, 5)).toBe(false);
    expect(kept(10, 6.75)).toBe(false);
  });

  it('opens the shed block in the garden, and goes with the shed wall or the block when the camera cuts it', () => {
    expect(isLinkedWindow('shed', 'window.2')).toBe(true);
    expect(gardenPlan.furniture.filter((b) => b.group === block).length).toBeGreaterThan(1);
    const shedCut = roomPlan3d(ROOMS.shed).walls.map((w) => w.name);
    expect(shedCut.filter((name) => wallCut([name], forward.pieceKey)).length).toBeGreaterThan(0);
    expect(wallCut(['wall.1'], forward.pieceKey)).toBe(false);
    expect(wallCut([block], inverse.pieceKey)).toBe(true);
    expect(wallCut(['furniture.5.spr_shed_face'], inverse.pieceKey)).toBe(false);
  });
});

const at3 = (x: number, y: number) => toBabylon({ x, y, z: 1.5 });

/** A square frustum with a 90-degree field of view, 0.1 m to 50 m, from the plan point `eye` looking along the plan direction `look` (unit, level), Babylon's way round: inside where a plane's value is not negative. */
function frustum(eye: Vec3, look: Vec3): FrustumPlane[] {
  const e = toBabylon(eye);
  const d = toBabylon(look);
  const u = { x: 0, y: 1, z: 0 };
  const r = { x: u.y * d.z - u.z * d.y, y: u.z * d.x - u.x * d.z, z: u.x * d.y - u.y * d.x };
  const plane = (n: Vec3, ahead = 0): FrustumPlane => [
    n.x,
    n.y,
    n.z,
    -(n.x * e.x + n.y * e.y + n.z * e.z) - ahead,
  ];
  const add = (a: Vec3, b: Vec3, s: number): Vec3 => ({
    x: a.x + s * b.x,
    y: a.y + s * b.y,
    z: a.z + s * b.z,
  });
  return [
    plane(add(d, r, 1)),
    plane(add(d, r, -1)),
    plane(add(d, u, 1)),
    plane(add(d, u, -1)),
    plane(d, 0.1),
    plane(add({ x: 0, y: 0, z: 0 }, d, -1), -50),
  ];
}

describe('portalOnScreen', () => {
  const link = WINDOW_LINKS.find((l) => l.room === 'shed' && l.wall === 'E');
  const view = link && windowView(link, roomOf);
  if (view === undefined) throw new Error('no east view');
  // The shed's east window: an x plane at 12.5 m, y 3.75..4.75 m, from the sill to the head.
  const { portal } = view;
  const eye = { x: 8, y: 4.25, z: 1.5 };
  const east = { x: 1, y: 0, z: 0 };

  it('is on screen for a camera in the shed looking at the window', () => {
    expect(portalOnScreen(portal, frustum(eye, east))).toBe(true);
  });

  it('is off screen for a camera looking away from it, or past it along the wall', () => {
    expect(portalOnScreen(portal, frustum(eye, { x: -1, y: 0, z: 0 }))).toBe(false);
    expect(portalOnScreen(portal, frustum(eye, { x: 0, y: -1, z: 0 }))).toBe(false);
    expect(portalOnScreen(portal, frustum({ x: 12, y: 1.5, z: 1.5 }, { x: 0, y: -1, z: 0 }))).toBe(
      false,
    );
  });

  it('is on screen while any of it is, at the frustum edge', () => {
    // Looking north from 1 m west of the wall: the window's north end, 1.75 m ahead, is in the 90-degree view, its south end, 0.75 m ahead, is not.
    const north = { x: 0, y: -1, z: 0 };
    expect(portalOnScreen(portal, frustum({ x: 11.5, y: 5.5, z: 1.5 }, north))).toBe(true);
    // From 1.5 m west of the wall it is all outside the view's east side.
    expect(portalOnScreen(portal, frustum({ x: 11, y: 5, z: 1.5 }, north))).toBe(false);
    // Looking south from 0.5 m south of the window, it is all behind the camera.
    expect(portalOnScreen(portal, frustum({ x: 12, y: 5.25, z: 1.5 }, { x: 0, y: 1, z: 0 }))).toBe(
      false,
    );
  });

  it('is off screen with no part of it inside a plane, and on screen with no planes to test', () => {
    expect(portalOnScreen(portal, [])).toBe(true);
    expect(portalOnScreen(portal, [[1, 0, 0, -20]])).toBe(false);
  });
});

describe('every view through glass', () => {
  it("stands the neighbour's floor in the room's ground and its sill on the room's sill, both ways", () => {
    // Equal depths inside the window, which the renderer settles with viewDepthOffset.
    for (const link of WINDOW_LINKS) {
      for (const view of [windowView(link, roomOf), inverseView(link, roomOf)]) {
        if (view === undefined) throw new Error(`no view through ${link.room} ${link.opening}`);
        expect(view.offset.z).toBeCloseTo(0);
      }
    }
  });
});

describe('viewDepthOffset', () => {
  it("has a view's floor and the art on it win their ties, in the set or a copy of it", () => {
    for (const name of ['floor', 'floor.wood', 'floor.tiles', 'room.shed.copy.floor.tiles']) {
      expect(viewDepthOffset(name)).toBe(-VIEW_DEPTH_OFFSET);
    }
  });

  it('has every other piece of every room lose its ties, the walls round its openings with them', () => {
    for (const key of Object.keys(ROOMS) as RoomKey[]) {
      for (const { name } of meshDraws(roomPlan3d(ROOMS[key]))) {
        if (name === 'floor') continue;
        expect(viewDepthOffset(name), name).toBe(VIEW_DEPTH_OFFSET);
      }
    }
    expect(viewDepthOffset('room.shed.copy.wall.2')).toBe(VIEW_DEPTH_OFFSET);
  });
});

describe('wallCut', () => {
  it('is true only when a cut name ends with the window wall piece', () => {
    expect(wallCut(['lounge.west', 'lounge.north'], 'west')).toBe(true);
    expect(wallCut(['lounge.north'], 'west')).toBe(false);
    expect(wallCut(['lounge.westish'], 'west')).toBe(false);
    expect(wallCut([], 'west')).toBe(false);
    expect(wallCut(['furniture.3.spr_house_face'], 'furniture.3.spr_house_face')).toBe(true);
  });
});

describe('the views from the front garden', () => {
  const garden = viewsFrom('frontGarden', roomOf);

  it('has one view per linked face window, onto the room behind it', () => {
    const face = roomPlan3d(ROOMS.frontGarden).furniture.find((b) => b.group !== undefined)?.group;
    expect(garden.map((v) => [v.neighbour, v.pieceKey])).toEqual([
      ['lounge', face],
      ['lounge', face],
      ['study', face],
    ]);
    expect(garden.every((v) => v.room === 'frontGarden')).toBe(true);
  });

  it("places each room's window centre on the face window's, sill on sill", () => {
    for (const link of FACE_LINKS.filter((l) => l.neighbour === 'frontGarden')) {
      const view = garden.find((v) => v.opening === link.opening && v.neighbour === link.room);
      const forward = windowView(link, roomOf);
      if (view === undefined || forward === undefined) throw new Error('no view');
      const centre = (view.portal.x0 + view.portal.x1) / 2;
      expect(centre).toBeCloseTo(metres(link.neighbourCentre));
      // The room's window centre, moved by the inverse offset, is the face window's.
      expect((forward.portal.x0 + forward.portal.x1) / 2 + view.offset.x).toBeCloseTo(centre);
      expect(forward.portal.z0 + view.offset.z).toBeCloseTo(view.portal.z0);
      // The room's outer wall plane lands on the face's garden side.
      expect(forward.portal.y0 + view.offset.y).toBeCloseTo(view.portal.y0);
    }
  });

  it("is seen from the lawn: the front door's landing is on the garden side of the face", () => {
    const start = roomPlan3d(ROOMS.frontGarden).playerStart;
    const view = garden[0];
    if (view === undefined) throw new Error('no view');
    expect(start.y).toBeLessThan(view.portal.y0);
    const eye = toBabylon({ x: view.portal.x0, y: view.portal.y0 - 4, z: 1.5 });
    expect(portalPlanes(view.portal, eye)).toBeDefined();
  });
});

describe('the house face', () => {
  const plan = roomPlan3d(ROOMS.frontGarden);
  const faceName = plan.furniture.find((b) => b.group !== undefined)?.group;
  const pieces = plan.furniture.filter((b) => b.group === faceName);
  const open = (cx: number) =>
    pieces.some((b) => b.name.endsWith(`.sill.window.${String(cx)}`)) &&
    pieces.some((b) => b.name.endsWith(`.lintel.window.${String(cx)}`));

  const faceWindows = ROOMS.frontGarden.furniture.filter(
    (f) =>
      f.sheet.key === 'spr_house_window' &&
      f.x >= HOUSE_FACE.x &&
      f.x + f.w <= HOUSE_FACE.x + HOUSE_FACE.w,
  );

  it('has a link for every window on the face and a window on the face for every link', () => {
    const centres = faceWindows.map((f) => f.x + f.w / 2).sort((a, b) => a - b);
    const linked = FACE_LINKS.filter((l) => l.neighbour === 'frontGarden')
      .map((l) => l.neighbourCentre)
      .sort((a, b) => a - b);
    expect(centres).toEqual([144, 320, 512]);
    expect(linked).toEqual(centres);
    expect(linkedFaceCentres('frontGarden')).toEqual(expect.arrayContaining(centres));
  });

  it('is open at every window on the face', () => {
    for (const f of faceWindows) {
      const cx = f.x + f.w / 2;
      expect(open(cx), `window at ${String(cx)}`).toBe(true);
      const gap = pieces.filter((b) => b.z0 < WINDOW_HEAD && b.z1 > WINDOW_SILL);
      expect(gap.some((b) => b.x0 < metres(cx) && b.x1 > metres(cx))).toBe(false);
    }
  });

  it('keeps the face as tall and as long as it was, with its wash', () => {
    expect(Math.max(...pieces.map((b) => b.z1))).toBe(2.4);
    expect(pieces.every((b) => b.solid === pieces[0]?.solid && b.wash === 'render')).toBe(true);
    expect(Math.min(...pieces.map((b) => b.x0))).toBeCloseTo(metres(HOUSE_FACE.x));
    expect(Math.max(...pieces.map((b) => b.x1))).toBeCloseTo(metres(HOUSE_FACE.x + HOUSE_FACE.w));
  });

  it('glazes the linked windows set in it and hangs each from the face', () => {
    const windows = roomDetails(ROOMS.frontGarden, plan).filter((d) => d.kind === 'window');
    const glazed = windows.map((d) => d.parts.some((p) => p.glass === true));
    expect(glazed).toEqual([true, true, true]);
    for (const d of windows) expect(d.host).toBe(faceName);
  });
});
