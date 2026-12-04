import { describe, expect, it } from 'vitest';
import { ROOMS } from '../world/gardenRoom';
import { HOUSE_FACE } from '../world/frontGardenRoom';
import { WALL_BAND, type RoomKey } from '../world/shedRoom';
import { roomDetails } from './details';
import { WINDOW_HEAD, WINDOW_SILL, metres, roomPlan3d } from './plan';
import { toBabylon } from './meshes';
import {
  inverseView,
  isLinkedWindow,
  outsidePlanes,
  portalPlanes,
  viewsFrom,
  wallCut,
  windowView,
} from './windowLinks';
import { WINDOW_LINKS, linkedFaceCentres, type FaceLink } from './windowLinkTable';

const roomOf = (key: RoomKey) => ROOMS[key];
const FACE_LINKS = WINDOW_LINKS.filter((l): l is FaceLink => 'neighbourCx' in l);

describe('windowView', () => {
  it('puts the front garden house window at x 144 behind the lounge west window', () => {
    const view = viewsFrom('lounge', roomOf)[0];
    if (view === undefined) throw new Error('the lounge has no linked window');
    expect(view.neighbour).toBe('frontGarden');
    // The lounge window spans room x 112..144 in its north wall, from sill to head.
    expect(view.portal).toMatchObject({ x0: 3.5, x1: 4.5, z0: WINDOW_SILL, z1: WINDOW_HEAD });
    expect(view.portal.y).toBe(metres(ROOMS.lounge.bounds.y));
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
    expect(view.portal.y).toBe(metres(ROOMS.lounge.bounds.y));
    // Centre on centre: the garden window's centre, 320 px, lands on the window's, 304 px.
    expect(metres(320) + view.offset.x).toBeCloseTo(metres(304));
    expect(view.offset.z).toBe(0);
    expect(view.pieceKey).toBe('window.1');
    expect(view.opening).toBe('window.1');
    const face = ROOMS.frontGarden.furniture.find(
      (f) => f.sheet.key === 'spr_house_face' && f.x <= 320 && f.x + f.w >= 320,
    );
    if (face === undefined) throw new Error('no house face holding the window');
    expect(metres(face.y + face.h - WALL_BAND) + view.offset.y).toBeCloseTo(view.portal.y);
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
    expect(viewsFrom('shed', roomOf).map((v) => v.opening)).toEqual(['window.1', 'window.0']);
  });

  it("lays the house face's garden side on the lounge wall's outer side", () => {
    const view = viewsFrom('lounge', roomOf)[0];
    if (view === undefined) throw new Error('the lounge has no linked window');
    const face = ROOMS.frontGarden.furniture.find((f) => f.sheet.key === 'spr_house_face');
    if (face === undefined) throw new Error('no house face');
    // The face's box is its rect's bottom wall band (plan.ts furnitureBox).
    const faceOuter = metres(face.y + face.h - WALL_BAND);
    expect(faceOuter + view.offset.y).toBeCloseTo(view.portal.y);
  });

  it('clips the neighbour to what the eye sees through the window', () => {
    const portal = { x0: 0, x1: 1, z0: 1, z1: 2, y: 0 };
    // The eye in the room, south of the wall (plan y 3), 1.5 m up; in Babylon z is minus plan y.
    const eye = toBabylon({ x: 0.5, y: 3, z: 1.5 });
    const planes = portalPlanes(portal, eye, 3);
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
    expect(portalPlanes(portal, toBabylon({ x: 0.5, y: -1, z: 1.5 }), 3)).toBeUndefined();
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
    expect(view.portal.y).toBe(metres(ROOMS.study.bounds.y));
    // Centre on centre: the garden window's centre, 512 px, lands on the study window's, 224 px.
    expect(metres(512) + view.offset.x).toBeCloseTo(metres(224));
    expect(view.offset.z).toBe(0);
    expect(view.pieceKey).toBe('window.0');
    const face = ROOMS.frontGarden.furniture.find(
      (f) => f.sheet.key === 'spr_house_face' && f.x <= 512 && f.x + f.w >= 512,
    );
    if (face === undefined) throw new Error('no house face holding the window');
    expect(metres(face.y + face.h - WALL_BAND) + view.offset.y).toBeCloseTo(view.portal.y);
    expect(isLinkedWindow('study', 'window.0')).toBe(true);
    expect(isLinkedWindow('study', 'window.1')).toBe(false);
  });

  it('gives nothing for a window or a neighbour window that is not there', () => {
    const [link] = WINDOW_LINKS;
    if (link === undefined) throw new Error('no links');
    expect(windowView({ ...link, opening: 'window.9' }, roomOf)).toBeUndefined();
    expect(windowView({ ...link, neighbourCx: 100 }, roomOf)).toBeUndefined();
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
      y: shed.y0,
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
      y: lounge.y1,
    });
    expect(shed.x0 + inverse.offset.x).toBeCloseTo(lounge.x0);
    expect(shed.x1 + inverse.offset.x).toBeCloseTo(lounge.x1);
    expect(shed.z0 + inverse.offset.z).toBeCloseTo(lounge.z0);
    expect(shed.y0 + inverse.offset.y).toBeCloseTo(lounge.y1);
  });

  it('is seen from inside each room, and dropped with the wall the window is in', () => {
    const shedStart = roomPlan3d(ROOMS.shed).playerStart;
    const loungeStart = roomPlan3d(ROOMS.lounge).playerStart;
    expect(shedStart.y).toBeGreaterThan(forward.portal.y);
    expect(loungeStart.y).toBeLessThan(inverse.portal.y);
    const eye = (y: number) => toBabylon({ x: lounge.x0, y, z: 1.5 });
    expect(portalPlanes(forward.portal, eye(shedStart.y), shedStart.y)).toBeDefined();
    expect(portalPlanes(inverse.portal, eye(loungeStart.y), loungeStart.y)).toBeDefined();
    const loungeCut = roomPlan3d(ROOMS.lounge).walls.map((w) => w.name);
    expect(loungeCut.some((name) => wallCut([name], inverse.pieceKey))).toBe(true);
    expect(linkedFaceCentres('lounge')).toEqual([]);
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
      expect(centre).toBeCloseTo(metres(link.neighbourCx));
      // The room's window centre, moved by the inverse offset, is the face window's.
      expect((forward.portal.x0 + forward.portal.x1) / 2 + view.offset.x).toBeCloseTo(centre);
      expect(forward.portal.z0 + view.offset.z).toBeCloseTo(view.portal.z0);
      // The room's outer wall plane lands on the face's garden side.
      expect(forward.portal.y + view.offset.y).toBeCloseTo(view.portal.y);
    }
  });

  it("is seen from the lawn: the front door's landing is on the garden side of the face", () => {
    const start = roomPlan3d(ROOMS.frontGarden).playerStart;
    const view = garden[0];
    if (view === undefined) throw new Error('no view');
    expect(start.y).toBeLessThan(view.portal.y);
    const eye = toBabylon({ x: view.portal.x0, y: view.portal.y - 4, z: 1.5 });
    expect(portalPlanes(view.portal, eye, start.y)).toBeDefined();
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
      .map((l) => l.neighbourCx)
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
