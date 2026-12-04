import { describe, expect, it } from 'vitest';
import { ROOMS } from '../world/gardenRoom';
import { WINDOW_SHEET } from './plan';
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
  'garden:spr_house_window@288':
    "the kitchen window in the house's back face has no window inside the lounge; #774",
  'shed:window.0': "the shed's north window has nothing on the lounge's side; #773",
  'frontGarden:spr_house_window@488':
    "the front face's fourth window has no study window behind it; #782",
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
