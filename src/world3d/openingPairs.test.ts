import { describe, expect, it } from 'vitest';
import { KITCHEN_WINDOW_CX, ROOMS, SHED } from '../world/gardenRoom';
import { WINDOW_SHEET, roomPlan3d } from './plan';
import { WINDOW_LINKS } from './windowLinkTable';

/**
 * Doors are paired by doors.test.ts (every door's target has a door leading
 * back). This pins the windows: each window inside a room and each window or
 * door in a building's face is paired through WINDOW_LINKS, bar the orphans
 * listed here.
 */

const ROLLER_SHEET = 'spr_roller_door';

/** A window inside a room is `<room>:window.<n>`; a face's window or door is `<room>:<sheet key>@<centre x px>`. */
const interior = Object.values(ROOMS).flatMap((room) =>
  room.windows.map((_, n) => `${room.key}:window.${String(n)}`),
);
const faces = Object.values(ROOMS).flatMap((room) =>
  room.furniture
    .filter((f) => f.sheet.key === WINDOW_SHEET || f.sheet.key === ROLLER_SHEET)
    .map((f) => `${room.key}:${f.sheet.key}@${String(f.x + f.w / 2)}`),
);

const paired = new Set(
  WINDOW_LINKS.flatMap((l) => [
    `${l.room}:${l.opening}`,
    `${l.neighbour}:${WINDOW_SHEET}@${String(l.neighbourCx)}`,
  ]),
);

/** Today's openings with no other side, and why. An entry fails the test once its opening is paired or gone. */
const ORPHANS: Record<string, string> = {
  'shed:window.0': "the shed's north window has nothing on the lounge's side; #773",
  'frontGarden:spr_roller_door@56':
    'the garage roller door opens onto nothing walkable (site plan README)',
  'bedroom:window.0': 'the west window looks onto a stand-in side yard; #743',
};

describe('every window has its other side', () => {
  it('finds each linked window on both sides', () => {
    for (const l of WINDOW_LINKS.filter((w) => w.opening.startsWith('window.'))) {
      expect(interior, `${l.room}:${l.opening}`).toContain(`${l.room}:${l.opening}`);
      const face = `${l.neighbour}:${WINDOW_SHEET}@${String(l.neighbourCx)}`;
      expect(faces, face).toContain(face);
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
    const planX = ((window?.x ?? 0) + (window?.w ?? 0) / 2 - 96) / 32;
    expect(planX).toBe(9.75);
    expect(planX - 0.6).toBeGreaterThanOrEqual(SHED.w / 32);
    expect(KITCHEN_WINDOW_CX / 32).toBe(planX);
    expect(WINDOW_LINKS).toContainEqual({
      room: 'lounge',
      opening: 'window.2',
      wall: 'S',
      neighbour: 'garden',
      neighbourCx: KITCHEN_WINDOW_CX,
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
