import type { Page } from '@playwright/test';
import {
  bodyHalf,
  holdUntilAtLeast,
  holdUntilAtMost,
  holdUntilNear,
  hook,
  playerPx,
  waitFor,
  interact,
  walkTo,
  walkToColumn,
  walkToRow,
} from './drive';
import { landing, wallDoor } from '../src/world/doors';
import { FRONT_GARDEN_ROOM, SHOP_VEHICLE_KEY } from '../src/world/frontGardenRoom';
import { GARDEN_ROOM, GREENHOUSE } from '../src/world/gardenRoom';

// Walks between the shed and the house rooms (src/world/*Room.ts, pinned in
// world.test.ts), plan B3's shapes. Shed lounge door (240, 56), in the top
// wall, to the lounge at (240, 190); lounge door (240, 216) back to the shed
// at (240, 82). The lounge-kitchen's floor is x 96..432, y 64..208, with the
// hallway's block solid in its north-east corner (x 336..432, y 64..128) and
// the kitchen open below it; its display spots are on its furniture against
// the top wall, pedestal_1 lounge_mantel (240, 77) on the fireplace
// (x 224..256, y 64..88) straight above the shed door's landing, and
// pedestal_2 lounge_side_table (104, 74) on the side table (x 96..112,
// y 64..80) in the top-left corner; both pieces stop the player. The
// lounge's door_hallway (344, 96), in the block's west face, leads to the
// hallway at (210, 176). The hallway's floor is x 192..288, y 144..208: its
// door_lounge (184, 176) leads back to the lounge at (318, 96), west of the
// block; its door_study (296, 176) to the study at (178, 96); its front door
// (240, 136), in its top wall, to the front garden at (400, 190). The study's
// floor is x 160..304, y 64..208: its door_hallway (152, 96) leads back to
// the hallway at (270, 176); its glass doors, door_garden (232, 216), 48x16 in
// its bottom wall, to the garden at (408, 162); its spots are study_desk
// (176, 70) on the desk (x 160..192, y 64..80) straight above the hallway
// door's landing, and study_bookshelf (296, 72.5) on the bookcase's right-hand
// bay (x 288..304, y 64..80). The greenhouse's door_garden (240, 200), in the
// centre of its bottom wall, leads to the garden at (400, 466); the garden's
// door_greenhouse lands in the greenhouse at (240, 174).
//
// The bedroom (bedroomRoom.ts, 3D only) is where every sleep wakes, at
// (228, 92) east of the bed; its floor is x 160..272, y 64..208, and its
// door_lounge (280, 192), in its east wall, leads to the lounge at (114, 192),
// below the lounge's floor lamp (x 114..128, y 162..176).
//
// The garden is plan B3's back garden (gardenRoom.ts), 528x544: the house
// (x 0..480, y 0..144) and the shed (x 0..288, y 144..288) are solid, the
// greenhouse stands in the lawn (x 320..480, y 336..448), and every garden
// door is in a building's face above the player (wall N), its landing 26 px
// below it. The shed door (144, 280) lands at (144, 306); the study door
// (408, 136) at (408, 162), the greenhouse door (400, 440) at (400, 466). The
// source plants stand along the south fence at y 504, x 80, 112 and 144. The
// side gate (496, 8), in the passage's north fence, leads to the front garden;
// the front garden's gate lands at (496, 34). The passage, x 480..528 between
// the house's east face and the east fence, runs down from the gate to the
// notch, x 288..528 and y 144..288, below the house's back face. The routes
// through the garden read these numbers from gardenRoom.ts and doors.ts.
//
// The front garden's door to the hallway (400, 216) lands in the hallway at
// (240, 162), below its front door. The front garden is plan
// B3's (frontGardenRoom.ts), a 640x272 canvas: the road above y 96, bounds
// (0, 96) 640x128, its floor x 16..624, y 112..208, and every door in its south
// band facing up, its landing 26 px above it: door_house (400, 216) at
// (400, 190), the gate (608, 216) at (608, 190). The bicycle prop, centred
// (348, 196) and 54x8, west of the front door, is solid only in the 3D world
// (world3d/solids.ts), which stops the body east of it on the landing row, so
// walks from it go east. The routes read these numbers from frontGardenRoom.ts
// and doors.ts.
//
// Every walk ends against a wall or a solid piece of furniture, which stops
// the player in reach however late the key is released (backlog #81), or is
// a walkTo leg, which releases in the frame it arrives: from each garden
// landing, straight up into the face, 8.5 px below its door; from the
// greenhouse's landing straight down into its bottom wall (y 191.5), 8.5 px
// from its door; in the hallway, along to the front door's column as a walk
// leg and up into its top wall (y 144.75), below the front door (or, from the
// lounge door's landing, up to the row y 146 and along the wall as a walk leg
// to the door, west of its walk-through strip), and from any
// of its landings along into a side wall (x 192.5 or 287.5), the side door in
// reach; from each side door's landing straight into the wall or the block
// its door is in, 8.5 px short of the door; from the shed door's landing in
// the lounge straight up into the fireplace, or left into the left wall and
// up into the side table; from the hallway door's landing in the study
// straight up into the desk, or right into the right wall and up into the
// bookcase; from the garden's landing in the study straight down into the
// bottom wall (y 207.5), 8.5 px above the glass doors; along the front
// garden's landing row and down into its south band (y 207.5), 8.5 px above
// its door or gate; from the passage's landing up into its north fence
// (y 16.5), 8.5 px below the gate. As walkTo legs: in the lounge up to the
// hallway door's row y 96 and east to the block's face; in the study to the
// hallway door's row y 96 (3D: y 99, skipped near it) and west to the left
// wall, and down to the row y 200 and along to
// the glass doors; from the lounge's hallway landing down to the row y 200
// and along the bottom wall to the shed door; from the passage's landing down
// the passage and along the notch under the house's face to the study door.

/** The hook read just before a door was used and just after the room it leads to showed. */
export interface Crossing {
  readonly from: BonsaiTestHook;
  readonly to: BonsaiTestHook;
}

/**
 * How long a walk's last step in the 3D world is given to carry the player
 * through the door it stopped at the doorway of, before Interact is pressed.
 */
const WALK_THROUGH_MS = 500;

/** Uses the door in reach (the 3D world's, unless the walk took it) and waits for `room`; returns the hook on either side of the door. */
export async function throughDoor(page: Page, room: string): Promise<Crossing> {
  const from = await hook(page);
  const walked =
    from.room === room ||
    (from.world3d?.on === true &&
      (await page
        .waitForFunction((r) => window.__bonsai?.room === r, room, { timeout: WALK_THROUGH_MS })
        .then(
          () => true,
          () => false,
        )));
  if (!walked) await interact(page);
  await waitFor(page, `the ${room} room`, (r) => window.__bonsai?.room === r, room);
  await untilDrawn(page, room);
  return { from, to: await hook(page) };
}

/**
 * In the 3D world, waits for the frame that draws `room`. The hook's `room`
 * changes as the door is used, but the player's feet (`world3d.player`) move
 * to the landing only in the next frame the renderer draws, which sets them
 * with `world3d.room`; read before it, they are still beside the door just
 * used. Off the 3D world it does nothing.
 */
async function untilDrawn(page: Page, room: string): Promise<void> {
  if ((await bodyHalf(page)) === 0) return;
  await waitFor(
    page,
    `the 3D world to draw the ${room} room`,
    (r) => window.__bonsai?.world3d?.room === r && window.__bonsai.world3d.player != null,
    room,
  );
}

/** In the 3D world: holds `arrow` into the doorway ahead, which takes the body through, until the world shows `room`. */
async function intoDoorway(
  page: Page,
  arrow: 'ArrowUp' | 'ArrowDown',
  room: string,
): Promise<Crossing> {
  const from = await hook(page);
  await page.keyboard.down(arrow);
  try {
    await waitFor(
      page,
      `the ${room} room through the doorway holding ${arrow}`,
      (r) => window.__bonsai?.room === r,
      room,
    );
  } finally {
    await page.keyboard.up(arrow);
  }
  await untilDrawn(page, room);
  return { from, to: await hook(page) };
}

/**
 * From the shed floor: up into the top wall, then along it to the lounge door
 * and back (the return pass covers a release that carried past the door; it
 * does nothing while the door is in reach), and through it. In the 3D world,
 * whose body the wall stops 20.86 px below the door (240, 56), just out of its
 * 20 px reach: to the door's column and up into its doorway, which takes it.
 */
export async function shedToLounge(page: Page): Promise<Crossing> {
  if ((await bodyHalf(page)) > 0) {
    if (Math.abs((await playerPx(page)).x - 240) > 2) await walkToColumn(page, 240);
    return intoDoorway(page, 'ArrowUp', 'lounge');
  }
  await holdUntilAtMost(page, 'ArrowUp', 'y', 66);
  const fromLeft = (await playerPx(page)).x < 240;
  await holdUntilNear(page, fromLeft ? 'ArrowRight' : 'ArrowLeft', 'door_lounge');
  await holdUntilNear(page, fromLeft ? 'ArrowLeft' : 'ArrowRight', 'door_lounge');
  return throughDoor(page, 'lounge');
}

/** The lounge's shed door column, open floor from the bottom wall up to the fireplace. */
const LOUNGE_SHED_DOOR_X = 240;
/** Below this row the lounge's west end has the floor lamp (to y 176) and the sofa above its bedroom door's landing. */
const LOUNGE_LAMP_BOTTOM = 176;

/**
 * From the lounge's bedroom door landing (114, 192), under the floor lamp: in the
 * 3D world, east along the open row to the shed door's column, clear of the lamp,
 * the sofa, the coffee table and the armchair above. Elsewhere in the lounge it
 * does nothing.
 */
async function clearOfLoungeLamp(page: Page): Promise<void> {
  if ((await bodyHalf(page)) === 0) return;
  const { x, y } = await playerPx(page);
  if (y > LOUNGE_LAMP_BOTTOM && x < LOUNGE_SHED_DOOR_X) {
    await walkToColumn(page, LOUNGE_SHED_DOOR_X);
  }
}

/**
 * From a lounge landing, the shed door's (240, 190), the hallway door's
 * (318, 96) or the bedroom door's (114, 192, first east along its row to the
 * shed door's column): a walkTo leg up to the hallway door's row y 96 (the
 * fireplace stops it at y 88.75 at the latest), then east until the door
 * (344, 96) is in reach, the block's west face stopping the leg at x 335
 * however late, and through it.
 */
export async function loungeToHallway(page: Page): Promise<Crossing> {
  await clearOfLoungeLamp(page);
  // The 3D world's body stops under the fireplace at y 100, never reaching row 96.
  await walkTo(page, (await bodyHalf(page)) > 0 ? 101.25 : 96, 'right', 'door_hallway');
  return throughDoor(page, 'hallway');
}

/**
 * From a hallway landing, the lounge door's (210, 176) or the front door's
 * (240, 162): east into its right wall at x 287.5, its study door (296, 176) in
 * reach, and into the study.
 */
export async function hallwayToStudy(page: Page): Promise<Crossing> {
  await holdUntilNear(page, 'ArrowRight', 'door_study');
  return throughDoor(page, 'study');
}

/** The row of the study's hallway door (152, 96) and of its landing. */
const STUDY_DOOR_ROW = 96;

/**
 * The row the 3D body aims at before walking west to the study's hallway door:
 * the middle of the band the door is in reach from. The left wall stops the
 * body at x 171.75, 19.75 px east of the door (152, 96), and the door is in
 * reach within 23 px (INTERACT_RANGE 20 plus DOOR_SLACK 3), so only rows
 * within 11.8 px of the door's row qualify: y 84.2 to 107.8. The desk (y 64 to
 * 80) keeps the body at y 90.86 or more. A row leg stops up to 6.25 px past
 * its row (see `leg`), so row 99 keeps a stop from above at y 105.25 or less
 * and a stop from below at y 92.75 or more, both inside the band and clear of
 * the desk.
 */
const STUDY_DOOR_BAND_ROW = 99;
/** A 3D body this close to STUDY_DOOR_BAND_ROW is well inside the band and walks west as it is. */
const STUDY_DOOR_BAND_SLACK = 5;

/**
 * From a study landing, the hallway door's (178, 96) or the glass doors'
 * (232, 190): a walkTo leg to the door's row (STUDY_DOOR_ROW, or in the 3D
 * world STUDY_DOOR_BAND_ROW, skipped when the body already stands within
 * STUDY_DOOR_BAND_SLACK of it), then west until the door is in reach, the left
 * wall stopping the leg at x 160.75 (3D: 171.75) however late, and into the
 * hallway.
 */
export async function studyToHallway(page: Page): Promise<Crossing> {
  if ((await bodyHalf(page)) > 0) {
    const { y } = await playerPx(page);
    const inBand = Math.abs(y - STUDY_DOOR_BAND_ROW) <= STUDY_DOOR_BAND_SLACK;
    await walkTo(page, inBand ? y : STUDY_DOOR_BAND_ROW, 'left', 'door_hallway');
  } else {
    await walkTo(page, STUDY_DOOR_ROW, 'left', 'door_hallway');
  }
  return throughDoor(page, 'hallway');
}

/**
 * From a hallway landing, the study door's (270, 176) or the front door's
 * (240, 162): west into its left wall at x 192.5 (the front door never in
 * reach on the way), its lounge door (184, 176) in reach, and into the lounge.
 * In the 3D world, whose body the wall stops 11 px further east, out of the
 * door's reach from the front door's row: to the door's row y 176 first.
 */
export async function hallwayToLounge(page: Page): Promise<Crossing> {
  if ((await bodyHalf(page)) > 0) await walkToRow(page, 176);
  await holdUntilNear(page, 'ArrowLeft', 'door_lounge');
  return throughDoor(page, 'lounge');
}

/** The row of the bedroom's lounge door (280, 192), in its east wall, and of its landing. */
const BEDROOM_DOOR_ROW = 192;

/**
 * From the bedroom's wake spot (228, 92), where every sleep ends, or its
 * lounge door's landing (254, 192): down the open floor east of the bed and the
 * chest of drawers to the door's row, then east into the east wall, the door
 * (280, 192) in reach, and into the lounge at its bedroom door's landing
 * (114, 192). The bedroom is 3D only. Moving gets the body up out of the bed.
 */
export async function bedroomToLounge(page: Page): Promise<Crossing> {
  await walkToRow(page, BEDROOM_DOOR_ROW);
  await holdUntilNear(page, 'ArrowRight', 'door_lounge');
  return throughDoor(page, 'lounge');
}

/**
 * From the lounge's hallway landing (318, 96) or its bedroom door's (114, 192):
 * a walkTo leg down to the row y 200 (stopped by the bottom wall at y 207.5 at
 * the latest), then west along it until the shed door (240, 216) is in reach,
 * and into the shed. In the 3D world: down (or from the bedroom door, first
 * east) to the row y 180, along it to the door's column and down into the
 * doorway.
 */
export async function loungeToShed(page: Page): Promise<Crossing> {
  await clearOfLoungeLamp(page);
  if ((await bodyHalf(page)) > 0) {
    // The 3D world's body stops over the bottom wall at y 197.14, never reaching row 200, and
    // barely inside the door's reach: down the door's column into its doorway, which takes it.
    // From the hallway's landing the body stands over the armchair (x 276..300, y 112..136),
    // so it first steps east to the landing's column x 318, clear of the chair and the block.
    const { x, y } = await playerPx(page);
    if (y < 112 && x > 264) await walkToColumn(page, 318);
    await walkToRow(page, 180);
    await walkToColumn(page, 240);
    await page.keyboard.down('ArrowDown');
    try {
      return await throughDoor(page, 'shed');
    } finally {
      await page.keyboard.up('ArrowDown');
    }
  }
  await walkTo(page, 200, 'left', 'door');
  return throughDoor(page, 'shed');
}

/** The glass doors' centre column in the study. */
const GLASS_DOORS_X = 232;

/**
 * From a study landing, the hallway door's (178, 96) or the glass doors'
 * (232, 190): a walkTo leg down to the row y 200 (the bottom wall stops it at
 * y 207.5 at the latest), in reach of the doors (232, 216) if above them, else
 * along it until they are, and out into the garden.
 */
export async function studyToGarden(page: Page): Promise<Crossing> {
  const { x } = await playerPx(page);
  await walkTo(page, 200, x < GLASS_DOORS_X ? 'right' : 'left', 'door_garden');
  return throughDoor(page, 'garden');
}

/** From the garden's study-door landing (408, 162): straight up into the house's back face, and into the study. */
export async function gardenToStudy(page: Page): Promise<Crossing> {
  await holdUntilNear(page, 'ArrowUp', 'door_study');
  return throughDoor(page, 'study');
}

/**
 * The row a walk along the notch to the study door takes: 2 px below the
 * house's back face (y 144), so the row leg, stopping at most 6.25 px past
 * it, leaves the door (408, 136) at most 16.25 px above the player, and the
 * door comes in reach at least 11 px either side of it.
 */
const NOTCH_ROW = 146;

/**
 * From the back garden's gate landing (496, 34): a walkTo leg straight down
 * the passage into the notch to NOTCH_ROW, then left along the house's back
 * face until the study door is in reach, and into the study.
 */
export async function passageToStudy(page: Page): Promise<Crossing> {
  if ((await bodyHalf(page)) > 0) {
    // The 3D body clears the house's east face only below y 154.86: down to the row y 160, along
    // it to the door's column and up into the back face, which stops it in reach of the door.
    await walkToRow(page, 160);
    await walkToColumn(page, 408);
    await holdUntilNear(page, 'ArrowUp', 'door_study');
    return throughDoor(page, 'study');
  }
  await walkTo(page, NOTCH_ROW, 'left', 'door_study');
  return throughDoor(page, 'study');
}

/** The garden's door to the shed, in the shed's south face. */
const SHED_DOOR = wallDoor(GARDEN_ROOM, 'door');

/** Where the shed door sets the player down, 26 px below it. */
const SHED_LANDING = landing(GARDEN_ROOM, SHED_DOOR);

/**
 * The row a point's walk along to the shed door takes: 15 px below the door,
 * so the shed's face (its south edge) is never in the way and the door, 8 px
 * above the face's edge, comes in reach 13 px either side of it wherever the
 * row leg stopped.
 */
const SHED_DOOR_ROW = SHED_DOOR.y + 15;

/** How far west of the greenhouse's west face a walk from below it turns north: clear of the glass for the body, even after a late release. */
const GREENHOUSE_CLEARANCE = 24;

/**
 * From the study door's landing, or anywhere in the lawn: below the
 * greenhouse (from its door's landing), first left along the lawn until clear
 * of its west face (a late release ends at the west fence, still clear); to
 * the shed door landing's row if the player is not on it; then along it to
 * the door's column and, in the 3D world, up into the doorway, which takes the
 * body (it is stopped a half-extent short of the face, a spot too fine to
 * walk to). For a point: up to SHED_DOOR_ROW (a leg up stops on or above the
 * row, never past the face), along to the shed door, and through it.
 */
export async function gardenToShed(page: Page): Promise<Crossing> {
  const start = await playerPx(page);
  if (start.y > SHED_LANDING.y && start.x >= GREENHOUSE.x) {
    await holdUntilAtMost(page, 'ArrowLeft', 'x', GREENHOUSE.x - GREENHOUSE_CLEARANCE);
  }
  const { x, y } = await playerPx(page);
  if ((await bodyHalf(page)) > 0) {
    if (Math.abs(y - SHED_LANDING.y) > 2) await walkToRow(page, SHED_LANDING.y);
    await walkToColumn(page, SHED_DOOR.x);
    return intoDoorway(page, 'ArrowUp', 'shed');
  }
  if (y < SHED_DOOR_ROW) await walkToRow(page, SHED_LANDING.y);
  await walkTo(page, SHED_DOOR_ROW, x < SHED_DOOR.x ? 'right' : 'left', 'door');
  return throughDoor(page, 'shed');
}

/** How far above the juniper's row a walk down its column stops: well inside its reach (20 px, plus the body's), the maple a column away. */
const JUNIPER_STANCE = 16;

/**
 * From the shed door's landing, or anywhere in the lawn clear of the shed:
 * along to the juniper's column, since the maple and the pine stand on its row
 * to its east and a walk along that row would come in reach of them first,
 * then down it until the juniper is in reach.
 */
export async function gardenToJuniper(page: Page): Promise<void> {
  const juniper = GARDEN_ROOM.props.find((p) => p.key === 'source_juniper');
  if (!juniper) throw new Error('the garden has no source_juniper');
  await walkToColumn(page, juniper.x);
  await walkTo(page, juniper.y - JUNIPER_STANCE, 'right', juniper.key);
}

/**
 * From the shed's start: down to the row y 200, in reach of the garden door in
 * the bottom wall, and through it. In the 3D world, whose body the wall stops
 * short of that row away from the doorway: from anywhere on the shed floor, to
 * the door's column x 240 and down into its doorway, which takes it.
 */
export async function shedToGarden(page: Page): Promise<Crossing> {
  if ((await bodyHalf(page)) > 0) {
    if (Math.abs((await playerPx(page)).x - 240) > 2) await walkToColumn(page, 240);
    return intoDoorway(page, 'ArrowDown', 'garden');
  }
  await walkTo(page, 200, 'left', 'door');
  return throughDoor(page, 'garden');
}

/** The garden's door to the greenhouse, in the glass box's south face. */
const GREENHOUSE_DOOR = wallDoor(GARDEN_ROOM, 'door_greenhouse');

/** Where the greenhouse door sets the player down, 26 px below it. */
const GREENHOUSE_LANDING = landing(GARDEN_ROOM, GREENHOUSE_DOOR);

/** As SHED_DOOR_ROW for the greenhouse door: 16 px below it, under the glass box's south face. */
const GREENHOUSE_DOOR_ROW = GREENHOUSE_DOOR.y + 16;

/** The glass box's south face in the garden. */
const GREENHOUSE_SOUTH = GREENHOUSE.y + GREENHOUSE.h;

/** Where the 3D body starts its walk along the greenhouse's south face: 30 px west of the door, under the face. */
const GREENHOUSE_APPROACH_X = GREENHOUSE_DOOR.x - 30;

/**
 * From the shed door's landing, or anywhere in the lawn beside the
 * greenhouse rather than above it: to the greenhouse door landing's row if
 * above it, then up to GREENHOUSE_DOOR_ROW, along under the glass box to its
 * door, and in. In the 3D world, whose body the glass box's south face stops
 * short of GREENHOUSE_DOOR_ROW (the body's half-extent reaches over the south
 * face): along the landing's row to GREENHOUSE_APPROACH_X, west of the door
 * and under the face, up into the face, then east along it until the door is
 * in reach. Moving along the face never takes the door, so Interact lands the
 * player on the greenhouse's landing (240, 174); walking up into the doorway
 * would carry the body on past the landing.
 */
export async function gardenToGreenhouse(page: Page): Promise<Crossing> {
  const half = await bodyHalf(page);
  if (half > 0) {
    if (Math.abs((await playerPx(page)).y - GREENHOUSE_LANDING.y) > 2) {
      await walkToRow(page, GREENHOUSE_LANDING.y);
    }
    await walkToColumn(page, GREENHOUSE_APPROACH_X);
    await walkTo(page, GREENHOUSE_SOUTH + half + 2, 'right', 'door_greenhouse');
    return throughDoor(page, 'greenhouse');
  }
  if ((await playerPx(page)).y < GREENHOUSE_DOOR_ROW) await walkToRow(page, GREENHOUSE_LANDING.y);
  const { x } = await playerPx(page);
  await walkTo(
    page,
    GREENHOUSE_DOOR_ROW,
    x < GREENHOUSE_DOOR.x ? 'right' : 'left',
    'door_greenhouse',
  );
  return throughDoor(page, 'greenhouse');
}

/** From the greenhouse's landing (240, 174): down into the bottom wall, its door in reach, and out to the garden. */
export async function greenhouseToGarden(page: Page): Promise<Crossing> {
  await holdUntilNear(page, 'ArrowDown', 'door_garden');
  return throughDoor(page, 'garden');
}

/**
 * From a hallway side door's landing, (210, 176) or (270, 176): a walk leg
 * along the row to the front door's x 240 (stopped at most 6.25 px past it;
 * the door, 40 px above the row, never comes in reach on it), then straight
 * up into the top wall at y 144.75, the front door (240, 136) in reach, and
 * out into the front garden.
 */
export async function hallwayToFront(page: Page): Promise<Crossing> {
  await walkToColumn(page, 240);
  await holdUntilNear(page, 'ArrowUp', 'door_front');
  return throughDoor(page, 'frontGarden');
}

/** The hallway row along its top wall (y 144.75) from which the front door (240, 136) is in reach. */
const HALLWAY_TOP_ROW = 146;

/**
 * From the hallway's lounge-door landing (210, 176): a walkTo leg up to
 * HALLWAY_TOP_ROW, plus the body's half-extent in the 3D world (the top wall
 * stops the point at y 144.75 at the latest, the body at y 156), then east
 * until the front door is in reach, which is x 222..228 for the point and from
 * x 229 for the body (its reach grows by DOOR_SLACK), west of the door's
 * walk-through strip; moving along the wall never takes the door, so the
 * player is still, no key held, and Interact carries it to the front garden's
 * landing (400, 190).
 */
export async function hallwayToFrontByInteract(page: Page): Promise<Crossing> {
  await walkTo(page, HALLWAY_TOP_ROW + (await bodyHalf(page)), 'right', 'door_front');
  return throughDoor(page, 'frontGarden');
}

/** The front garden's door to the hallway, in the house's front face. */
const FRONT_DOOR = wallDoor(FRONT_GARDEN_ROOM, 'door_house');

/** The front garden's side gate, in the passage's fence. */
const FRONT_GATE = wallDoor(FRONT_GARDEN_ROOM, 'gate');

/**
 * From the front garden's door landing (400, 190): right along the lawn to
 * the gate's x 608 (at most 6.25 px past it), then straight down into the
 * south band, the gate in reach, and through it to the back garden's passage.
 */
export async function frontToGate(page: Page): Promise<Crossing> {
  await holdUntilAtLeast(page, 'ArrowRight', 'x', FRONT_GATE.x);
  await holdUntilNear(page, 'ArrowDown', 'gate');
  return throughDoor(page, 'garden');
}

/** From the back garden's gate landing (496, 34): straight up into the passage's north fence, and through the gate. */
export async function gardenGateToFront(page: Page): Promise<Crossing> {
  await holdUntilNear(page, 'ArrowUp', 'gate');
  return throughDoor(page, 'frontGarden');
}

/**
 * From the front garden's gate landing (608, 190): left along the lawn to the
 * front door's x 400 (at most 6.25 px past it), then straight down into the
 * house's front face, the door in reach, and into the hallway.
 */
export async function frontToHallway(page: Page): Promise<Crossing> {
  await holdUntilAtMost(page, 'ArrowLeft', 'x', FRONT_DOOR.x);
  await holdUntilNear(page, 'ArrowDown', 'door_house');
  return throughDoor(page, 'hallway');
}

/** The side table's east edge in the lounge: a walk up into it must start west of it. */
const SIDE_TABLE_EAST = 112;

/**
 * From the lounge's shed-door landing (240, 190): to the mantel straight up
 * into the fireplace; to the side table west until under it (a late release
 * ends at the left wall, x 96, still under it), then up into the table.
 */
export async function toLoungePedestal(page: Page, pedestal: 1 | 2): Promise<void> {
  if (pedestal === 2 && (await bodyHalf(page)) > 0) {
    // The 3D body (10.86 px each side) fits neither west of the sofa (16 px to the wall) nor
    // between the sofa and the side table (18 px): left past the coffee table's column, up to the
    // top wall, then west along it into the table's east face, its pedestal 19.3 px away.
    await holdUntilAtMost(page, 'ArrowLeft', 'x', 200);
    await holdUntilAtMost(page, 'ArrowUp', 'y', 85);
    await holdUntilNear(page, 'ArrowLeft', 'pedestal_2');
    return;
  }
  if (pedestal === 2) await holdUntilAtMost(page, 'ArrowLeft', 'x', SIDE_TABLE_EAST - 6);
  await holdUntilNear(page, 'ArrowUp', `pedestal_${String(pedestal)}`);
}

/**
 * From the shed's start, out of the house to the front garden: up through the
 * lounge door, across the lounge to the hallway and out of the front door,
 * landing at (400, 190).
 */
export async function shedToFront(page: Page): Promise<Crossing> {
  await shedToLounge(page);
  await loungeToHallway(page);
  return hallwayToFront(page);
}

/**
 * From the shed's start: out to the front garden, left along its landing row
 * to the bicycle (348, 196), whose centre comes in reach 20 px along, and
 * Interact (on the tap route, the Interact button) opens the shop.
 */
export async function openShop(page: Page): Promise<void> {
  await shedToFront(page);
  await walkTo(page, landing(FRONT_GARDEN_ROOM, FRONT_DOOR).y, 'left', SHOP_VEHICLE_KEY);
  await interact(page);
  await waitFor(page, "the 'shop' panel", () => window.__bonsai?.panel === 'shop');
}

/**
 * From the bicycle's side in the front garden into the lounge: right along the
 * lawn to the front door's x 400 (at most 6.25 px past it), down into the
 * house's front face and in, and across the hallway to the lounge door,
 * landing at the lounge's hallway landing (318, 96).
 */
export async function bicycleToLounge(page: Page): Promise<Crossing> {
  if ((await bodyHalf(page)) > 0) {
    // In the 3D world the bicycle's prompt can win over the door's beside its
    // doorway, so the door may never be the one in reach: to its column and
    // down into the doorway, which takes it.
    await walkToColumn(page, FRONT_DOOR.x);
    await intoDoorway(page, 'ArrowDown', 'hallway');
  } else {
    await holdUntilAtLeast(page, 'ArrowRight', 'x', FRONT_DOOR.x);
    await holdUntilNear(page, 'ArrowDown', 'door_house');
    await throughDoor(page, 'hallway');
  }
  return hallwayToLounge(page);
}

/** From the bicycle's side in the front garden back to the shed's start, through the lounge (bicycleToLounge), landing at (240, 82). */
export async function bicycleToShed(page: Page): Promise<Crossing> {
  await bicycleToLounge(page);
  return loungeToShed(page);
}
