import { describe, expect, it } from 'vitest';
import { FACE_WINDOWS } from '../world/frontGardenRoom';
import {
  KITCHEN_WINDOW_CX,
  ROOMS,
  SHED,
  SHED_EAST_WINDOW,
  SHED_EAST_WINDOW_CY,
  SHED_WINDOW,
  SHED_WINDOW_CX,
} from '../world/gardenRoom';
import { LOUNGE_BOUNDS } from '../world/loungeRoom';
import { WALL_BAND, type Furniture } from '../world/shedRoom';
import {
  WINDOW_HEAD,
  WINDOW_SHEET,
  WINDOW_SILL,
  isPapered,
  roomPlan3d,
  standHeight,
  windowSill,
} from './plan';
import { WINDOW_LINKS, alongOf, linkedFaceCentres, type WindowLink } from './windowLinkTable';

const METRE = 32;
/** The sill of a pane drawn on a face, above the face's foot, in logical px. */
const FACE_SILL = 20;

/**
 * Doors are paired by doors.test.ts (every door's target has a door leading
 * back). This pins the windows: each window inside a room and each window or
 * door in a building's face is paired through WINDOW_LINKS, bar the orphans
 * listed here.
 */

const ROLLER_SHEET = 'spr_roller_door';

/**
 * A window inside a room is `<room>:window.<n>`; a face's window or door is
 * `<room>:<sheet key>@<centre x px>`, and a window in a building's east or
 * west side `<room>:<sheet key>@<side><centre y px>`.
 */
const interior = Object.values(ROOMS).flatMap((room) =>
  room.windows.map((_, n) => `${room.key}:window.${String(n)}`),
);
const faces = Object.values(ROOMS).flatMap((room) =>
  room.furniture
    .filter((f) => f.sheet.key === WINDOW_SHEET || f.sheet.key === ROLLER_SHEET)
    .map(
      (f) =>
        `${room.key}:${f.sheet.key}@${f.side === undefined ? String(f.x + f.w / 2) : f.side + String(f.y + f.h / 2)}`,
    ),
);

/** The id of the neighbour's side of `l`: its face's window, or its own window through a shared wall. */
const otherSide = (l: WindowLink): string => {
  if (!('neighbourCentre' in l)) return `${l.neighbour}:${l.neighbourOpening}`;
  const side = alongOf(l.wall) === 'y' ? l.wall : '';
  return `${l.neighbour}:${WINDOW_SHEET}@${side}${String(l.neighbourCentre)}`;
};

const paired = new Set(WINDOW_LINKS.flatMap((l) => [`${l.room}:${l.opening}`, otherSide(l)]));

/** Today's openings with no other side, and why. An entry fails the test once its opening is paired or gone. */
const ORPHANS: Record<string, string> = {
  'frontGarden:spr_roller_door@56':
    'the garage roller door opens onto nothing walkable (site plan README)',
  'bedroom:window.0': 'the west window looks onto a stand-in side yard; #743',
};

describe('every window has its other side', () => {
  it('finds each linked window on both sides', () => {
    for (const l of WINDOW_LINKS.filter((w) => w.opening.startsWith('window.'))) {
      expect(interior, `${l.room}:${l.opening}`).toContain(`${l.room}:${l.opening}`);
      const other = otherSide(l);
      expect([...faces, ...interior], other).toContain(other);
    }
  });

  it('leaves exactly the listed openings unpaired', () => {
    const unpaired = [...interior, ...faces].filter((id) => !paired.has(id)).sort();
    expect(unpaired).toEqual(Object.keys(ORPHANS).sort());
  });
});

describe('the kitchen window', () => {
  it('is the lounge south window east of the shed, on the same plan x as the garden window', () => {
    const window = ROOMS.lounge.windows[2];
    expect(window?.wall).toBe('S');
    const planX = ((window?.x ?? 0) + (window?.w ?? 0) / 2 - (LOUNGE_BOUNDS.x + WALL_BAND)) / METRE;
    expect(planX).toBe(9.75);
    expect(planX - 0.6).toBeGreaterThanOrEqual(SHED.w / METRE);
    expect(KITCHEN_WINDOW_CX / METRE).toBe(planX);
    expect(WINDOW_LINKS).toContainEqual({
      room: 'lounge',
      opening: 'window.2',
      wall: 'S',
      neighbour: 'garden',
      neighbourCentre: KITCHEN_WINDOW_CX,
    });
  });

  it("cuts the garden's house face at the window", () => {
    const pieces = roomPlan3d(ROOMS.garden).furniture.filter(
      (b) => b.group === 'furniture.1.spr_house_face',
    );
    const lintel = `.lintel.window.${String(KITCHEN_WINDOW_CX)}`;
    expect(pieces.some((b) => b.name.endsWith(lintel))).toBe(true);
  });
});

describe("the shed's south window", () => {
  it('is on the lawn at plan x 2.5, clear of the door, on the same x as the garden pane', () => {
    const window = ROOMS.shed.windows[1];
    expect(window?.wall).toBe('S');
    const planX =
      ((window?.x ?? 0) + (window?.w ?? 0) / 2 - (ROOMS.shed.bounds.x + WALL_BAND)) / METRE;
    expect(planX).toBe(2.5);
    expect(SHED_WINDOW_CX / METRE).toBe(planX);
    expect(SHED_WINDOW.x + SHED_WINDOW.w / 2).toBe(SHED_WINDOW_CX);
    expect(SHED_WINDOW.y + SHED_WINDOW.h).toBe(SHED.y + SHED.h - FACE_SILL);
    const door = ROOMS.shed.props.find((p) => p.key === 'door');
    expect((window?.x ?? 0) + (window?.w ?? 0)).toBeLessThan((door?.x ?? 0) - (door?.w ?? 0) / 2);
  });

  it("keeps the garden's dressing out of the window's way", () => {
    for (const piece of ROOMS.garden.furniture.filter((f) => f.sorted === true)) {
      const clearOfPane =
        piece.x >= SHED_WINDOW.x + SHED_WINDOW.w || piece.x + piece.w <= SHED_WINDOW.x;
      const clearOfFace = piece.y >= SHED.y + SHED.h || piece.y + piece.h <= SHED.y;
      expect(clearOfPane || clearOfFace).toBe(true);
    }
  });

  it('is linked to the garden, and the garden face is cut at it', () => {
    expect(WINDOW_LINKS).toContainEqual({
      room: 'shed',
      opening: 'window.1',
      wall: 'S',
      neighbour: 'garden',
      neighbourCentre: SHED_WINDOW_CX,
    });
    const pieces = roomPlan3d(ROOMS.garden).furniture.filter(
      (b) => b.group === 'furniture.5.spr_shed_face',
    );
    const lintel = `.lintel.window.${String(SHED_WINDOW_CX)}`;
    expect(pieces.some((b) => b.name.endsWith(lintel))).toBe(true);
  });

  it("is not one of the house face's windows in the front garden", () => {
    expect(FACE_WINDOWS.map((w) => w.room)).toEqual(['lounge', 'lounge', 'study']);
  });
});

describe('the window between the shed and the lounge', () => {
  const shed = ROOMS.shed.windows[0];
  const lounge = ROOMS.lounge.windows[3];
  const planX = (room: 'shed' | 'lounge', w: { x: number; w: number } | undefined) =>
    ((w?.x ?? 0) - (ROOMS[room].bounds.x + WALL_BAND)) / METRE;

  it("is at plan x 5.25..6.25 in the shed's north wall and the lounge's south wall", () => {
    expect(shed?.wall).toBeUndefined();
    expect(lounge?.wall).toBe('S');
    expect(planX('shed', shed)).toBe(5.25);
    expect(planX('lounge', lounge)).toBe(5.25);
    expect((shed?.w ?? 0) / METRE).toBe(1);
    expect((lounge?.w ?? 0) / METRE).toBe(1);
  });

  it("is clear of the lounge's shed door and of every piece against the lounge's south wall", () => {
    const x0 = lounge?.x ?? 0;
    const x1 = x0 + (lounge?.w ?? 0);
    const door = ROOMS.lounge.props.find((p) => p.key === 'door');
    expect(x0).toBeGreaterThan((door?.x ?? 0) + (door?.w ?? 0) / 2);
    const { bounds } = ROOMS.lounge;
    const southFloor = bounds.y + bounds.h - WALL_BAND;
    for (const piece of ROOMS.lounge.furniture.filter((f) => f.stands !== undefined)) {
      const clearOfPane = piece.x >= x1 || piece.x + piece.w <= x0;
      const clearOfWall = piece.y + piece.h < southFloor;
      expect(clearOfPane || clearOfWall, piece.sheet.key).toBe(true);
    }
  });

  it('is linked from the shed to the lounge, and opens no building face', () => {
    expect(WINDOW_LINKS).toContainEqual({
      room: 'shed',
      opening: 'window.0',
      wall: 'N',
      neighbour: 'lounge',
      neighbourOpening: 'window.3',
    });
    expect(linkedFaceCentres('lounge')).toEqual([]);
    expect(linkedFaceCentres('shed')).toEqual([]);
  });
});

describe("the shed's east window", () => {
  const window = ROOMS.shed.windows[2];
  const { bounds } = ROOMS.shed;
  /** The plan y of the shed's north wall, its inner edge in the room. */
  const NORTH = 4.5;
  const [y0, y1] = [window?.x ?? 0, (window?.x ?? 0) + (window?.w ?? 0)];

  it("is in the east wall at plan y 6.25..7.25, centred on the garden's pane in the shed's east side", () => {
    expect(window?.wall).toBe('E');
    expect((y1 - y0) / METRE).toBe(1);
    expect((y0 - (bounds.y + WALL_BAND)) / METRE + NORTH).toBe(6.25);
    expect(SHED_EAST_WINDOW_CY / METRE).toBe(6.75);
    expect(SHED_EAST_WINDOW.y + SHED_EAST_WINDOW.h / 2).toBe(SHED_EAST_WINDOW_CY);
    expect(SHED_EAST_WINDOW.x + SHED_EAST_WINDOW.w).toBe(SHED.x + SHED.w);
  });

  it('stands over nothing by the east wall taller than its sill, and clear of the doors and benches', () => {
    const eastFloor = bounds.x + bounds.w - WALL_BAND;
    for (const piece of ROOMS.shed.furniture) {
      const clearOfPane = piece.y >= y1 || piece.y + piece.h <= y0;
      const clearOfWall = piece.x + piece.w < eastFloor - METRE;
      if (clearOfPane || clearOfWall) continue;
      expect(standHeight(piece), piece.sheet.key).toBeLessThan(WINDOW_SILL);
    }
    for (const prop of ROOMS.shed.props) {
      const clearOfPane = prop.y - prop.h / 2 >= y1 || prop.y + prop.h / 2 <= y0;
      const clearOfWall = prop.x + prop.w / 2 < eastFloor - METRE;
      expect(clearOfPane || clearOfWall, prop.key).toBe(true);
    }
  });

  it("keeps the garden's dressing out of the notch in front of the pane", () => {
    const front = { x: SHED.x + SHED.w, y: SHED_EAST_WINDOW.y, w: METRE, h: SHED_EAST_WINDOW.h };
    for (const piece of ROOMS.garden.furniture.filter((f) => f.sorted === true)) {
      const clear =
        piece.x >= front.x + front.w ||
        piece.x + piece.w <= front.x ||
        piece.y >= front.y + front.h ||
        piece.y + piece.h <= front.y;
      expect(clear, piece.sheet.key).toBe(true);
    }
  });

  it('is linked to the garden, whose shed is cut open along y at the pane in its east side', () => {
    expect(WINDOW_LINKS).toContainEqual({
      room: 'shed',
      opening: 'window.2',
      wall: 'E',
      neighbour: 'garden',
      neighbourCentre: SHED_EAST_WINDOW_CY,
    });
    expect(linkedFaceCentres('garden', 'y')).toEqual([SHED_EAST_WINDOW_CY]);
    expect(linkedFaceCentres('garden')).not.toContain(SHED_EAST_WINDOW_CY);
    const roof = ROOMS.garden.furniture.findIndex((f) => f.sheet.key === 'spr_shed_roof');
    const pieces = roomPlan3d(ROOMS.garden).furniture.filter(
      (b) => b.group === `furniture.${String(roof)}.spr_shed_roof`,
    );
    const key = `window.E.${String(SHED_EAST_WINDOW_CY)}`;
    const lintels = pieces.filter((b) => b.name.endsWith(`.lintel.${key}`));
    expect(lintels.length).toBeGreaterThan(0);
    for (const lintel of lintels) {
      expect([lintel.y0, lintel.y1]).toEqual([6.125, 7.375]);
      expect(lintel.z0).toBe(WINDOW_HEAD);
    }
    // Nothing of the shed stands in the opening between the sill and the head.
    const open = pieces.filter(
      (b) => b.y0 < 7.375 && b.y1 > 6.125 && b.z0 < WINDOW_HEAD && b.z1 > WINDOW_SILL,
    );
    expect(open).toEqual([]);
  });
});

describe('every window stands above what is under it', () => {
  /** Furniture that stands taller than the sill of the window it is against, as `<window id>:<sheet key>`, and why. An entry fails the test once the piece is lower or moved away. */
  const TALL_BY_DESIGN: Record<string, string> = {
    'lounge:window.1:spr_potted_plant':
      'the 1.125 m plant on the top wall in front of the east window',
    'study:window.0:spr_desk_chair':
      "the desk chair's 0.89 m back, pulled out beside the desk under the window",
    'frontGarden:S@512,192:spr_front_planter':
      "the 0.75 m flowering shrub in the planter under the study's window",
  };
  /** `piece`'s TALL_BY_DESIGN key against window `id`, if it stands at or above `sill`. */
  const tallKey = (id: string, piece: Furniture, sill: number): string[] =>
    standHeight(piece) < sill ? [] : [`${id}:${piece.sheet.key}`];
  const unlisted = (keys: string[]): string[] => keys.filter((k) => !(k in TALL_BY_DESIGN));
  /** How far from a window's wall furniture still counts as under it, logical px (0.5 m). */
  const NEAR = METRE / 2;
  const overlap = (a0: number, a1: number, b0: number, b1: number): boolean => a0 < b1 && b0 < a1;
  const rooms = Object.values(ROOMS);

  const inWall = rooms.flatMap((room) => room.windows.map((window, n) => ({ room, window, n })));
  const onFace = rooms.flatMap((room) =>
    room.furniture.filter((f) => f.sheet.key === WINDOW_SHEET).map((face) => ({ room, face })),
  );

  it('checks the windows there are', () => {
    expect(inWall.length).toBeGreaterThan(0);
    expect(onFace.length).toBeGreaterThan(0);
  });

  /** The tall pieces against a window in a room's wall, as TALL_BY_DESIGN keys. */
  const tallInWall = ({ room, window, n }: (typeof inWall)[number]): string[] => {
    const tall: string[] = [];
    const { bounds } = room;
    const wall = window.wall ?? 'N';
    const alongX = wall === 'N' || wall === 'S';
    const [a0, a1] = [window.x, window.x + window.w];
    const inner = {
      N: bounds.y + WALL_BAND,
      S: bounds.y + bounds.h - WALL_BAND,
      W: bounds.x + WALL_BAND,
      E: bounds.x + bounds.w - WALL_BAND,
    }[wall];
    const [lo, hi] =
      wall === 'N' || wall === 'W'
        ? [inner - WALL_BAND, inner + NEAR]
        : [inner - NEAR, inner + WALL_BAND];
    const sill = windowSill(room.key, { index: n });
    for (const piece of room.furniture) {
      if (piece.sheet.key === WINDOW_SHEET || isPapered(piece)) continue;
      const [p0, p1] = alongX ? [piece.x, piece.x + piece.w] : [piece.y, piece.y + piece.h];
      const [q0, q1] = alongX ? [piece.y, piece.y + piece.h] : [piece.x, piece.x + piece.w];
      if (!overlap(p0, p1, a0, a1) || !overlap(q0, q1, lo, hi)) continue;
      tall.push(...tallKey(`${room.key}:window.${String(n)}`, piece, sill));
    }
    return tall;
  };

  it.each(inWall.map((w) => [`${w.room.key}:window.${String(w.n)}`, w] as const))(
    '%s stands above the furniture against it',
    (_, w) => {
      expect(unlisted(tallInWall(w))).toEqual([]);
    },
  );

  const faceId = ({ room, face }: (typeof onFace)[number]): string =>
    `${room.key}:${face.side ?? 'S'}@${String(face.x + face.w / 2)},${String(face.y + face.h / 2)}`;

  /** The tall pieces against a window in a building's face, as TALL_BY_DESIGN keys. */
  const tallOnFace = (w: (typeof onFace)[number]): string[] => {
    const { room, face } = w;
    const id = faceId(w);
    const tall: string[] = [];
    const sill = windowSill(room.key, face);
    const [fx0, fx1, fy0, fy1] = [face.x, face.x + face.w, face.y, face.y + face.h];
    for (const piece of room.furniture) {
      // A piece that does not stand is a building's face, a roof or flat ground.
      if (piece === face || piece.stands === undefined) continue;
      // The building the window is set in (its roof or block) holds it whole.
      if (piece.x <= fx0 && piece.x + piece.w >= fx1 && piece.y <= fy0 && piece.y + piece.h >= fy1)
        continue;
      const [px0, px1, py0, py1] = [piece.x, piece.x + piece.w, piece.y, piece.y + piece.h];
      const against =
        face.side === undefined
          ? overlap(px0, px1, fx0, fx1) && overlap(py0, py1, fy1 - NEAR, fy1 + NEAR)
          : overlap(py0, py1, fy0, fy1) &&
            (face.side === 'E'
              ? overlap(px0, px1, fx1 - NEAR, fx1 + NEAR)
              : overlap(px0, px1, fx0 - NEAR, fx0 + NEAR));
      if (!against) continue;
      tall.push(...tallKey(id, piece, sill));
    }
    return tall;
  };

  it.each(onFace.map((w) => [faceId(w), w] as const))(
    '%s stands above the furniture against it',
    (_, w) => {
      expect(unlisted(tallOnFace(w))).toEqual([]);
    },
  );

  it('lists only the tall pieces that are there', () => {
    const tall = [...inWall.flatMap(tallInWall), ...onFace.flatMap(tallOnFace)];
    expect(tall.sort()).toEqual(Object.keys(TALL_BY_DESIGN).sort());
  });
});
