import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { serializeState } from '../src/sim/save';
import { createNewGameState } from '../src/sim/state';
import { CARRIED, createTree } from '../src/sim/tree';
import { ROOMS } from '../src/world/gardenRoom';
import type { RoomKey } from '../src/world/shedRoom';
import { BODY_HALF } from '../src/world3d/move';
import { wallSheets } from '../src/world3d/wallTiles';
import {
  type Arrow,
  bootWorld,
  clickLogical,
  collectErrors,
  continueGame,
  dragLogical,
  expect,
  holdUntilAtLeast,
  holdUntilAtMost,
  holdUntilNear,
  hook,
  interact,
  openSettingsFromMenu,
  skipTutorial,
  sleepOneNight,
  startPlacing,
  tapControl,
  test,
  toTitle,
  walkToColumn,
  walkToRow,
} from './drive';
import {
  gardenToGreenhouse,
  hallwayToFrontByInteract,
  hallwayToStudy,
  loungeToHallway,
  loungeToShed,
  shedToGarden,
  shedToLounge,
} from './rooms';

/** A repeat room change slower than this has become plainly slow; it is not a frame budget. */
const PLAINLY_SLOW_ROOM_CHANGE_MS = 1000;

// The 3D world (preview) setting: Babylon draws the room under the Phaser canvas
// (src/world3d/), which keeps the movement, the doors and the HUD. The setting is
// stored in localStorage before the page loads.

const SETTINGS = JSON.stringify({ fullscreen: false, weather: false, world3d: true });

async function world3d(page: Page): Promise<NonNullable<BonsaiTestHook['world3d']>> {
  const state = (await hook(page)).world3d;
  if (!state) throw new Error('world3d missing from the hook');
  return state;
}

/** Waits until the renderer keeps a built set for each of `rooms`, shown or hidden. */
async function waitForBuilt(page: Page, rooms: readonly RoomKey[]): Promise<void> {
  await page.waitForFunction(
    (keys) => keys.every((key) => window.__bonsai?.world3d?.built.includes(key)),
    rooms,
  );
}

/**
 * Waits until every room behind the shown room's doors is built ahead. Those builds run one a
 * frame once the player stands still, so a walk or a screenshot started before they finish races
 * them: on CI's software GL a capture then never settles and a tap can wait out the test.
 */
async function waitForAhead(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__bonsai?.world3d?.aheadPending === 0);
}

/** Waits for the pack model of furniture `kind` to load and stand in the room shown, in place of the box drawn meanwhile. */
async function waitForPacked(page: Page, kind: string): Promise<void> {
  await page.waitForFunction(
    (k) =>
      window.__bonsai?.world3d?.packed.includes(k) === true &&
      (window.__bonsai.world3d.instances[k] ?? 0) > 0,
    kind,
  );
}

/** Each room's pieces drawn from pack models: a screenshot of the room waits for each to replace its box. */
const ROOM_PACK: Partial<Record<RoomKey, readonly string[]>> = {
  lounge: ['side_table', 'sofa', 'armchair', 'coffee_table', 'floor_lamp', 'counter', 'counter_v'],
  study: ['desk', 'low_bookcase'],
};

/** Waits for the renderer to be up and drawing `room`, its floor tiles and every one of its own wall sheets laid, the player's body loaded and the room's pack furniture in place. */
async function waitForRoom(page: Page, room: RoomKey): Promise<void> {
  // One wait for the lot: each poll costs a frame, and a walk test waits for many rooms.
  await page.waitForFunction(
    ([r, sheets, packs]) => {
      const w = window.__bonsai?.world3d;
      return (
        w?.room === r &&
        w.floorSheet !== null &&
        w.wallSheets.length === sheets &&
        w.bodyLoaded &&
        packs.every((k) => w.packed.includes(k) && (w.instances[k] ?? 0) > 0)
      );
    },
    [room, wallSheets(ROOMS[room]).length, ROOM_PACK[room] ?? []] as const,
  );
}

test.describe('the 3D world', () => {
  // The idle clip sways the player; with reduced motion it holds still, so a screenshot is the same each run.
  test.use({ reducedMotion: 'reduce' });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript((settings) => {
      localStorage.setItem('bonsai.settings', settings);
    }, SETTINGS);
  });

  test('does not take a doorway walked past along its wall', async ({ page }) => {
    await bootWorld(page);
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);
    await page.waitForFunction(() => window.__bonsai?.tutorialStep === -1);

    // Out of the door's lane, up to the top wall, then along it past the door and back.
    await holdUntilAtMost(page, 'ArrowLeft', 'x', 200);
    await holdUntilAtMost(page, 'ArrowUp', 'y', 66 + BODY_HALF);
    await holdUntilAtLeast(page, 'ArrowRight', 'x', 280);
    await holdUntilAtMost(page, 'ArrowLeft', 'x', 200);
    const after = await hook(page);
    expect(after.room).toBe('shed');
    expect(after.player.y).toBeLessThan(80);
  });

  test('turns in steps on Q and E, zooms on the wheel and drags round on the mouse', async ({
    page,
  }) => {
    await bootWorld(page);
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);

    const start = await world3d(page);
    expect(start.camera.alpha).toBeCloseTo(-Math.PI / 2, 1);
    // Due south of the player, the south wall stands between.
    expect(start.cut.length).toBeGreaterThan(0);

    await page.keyboard.press('q');
    await expect
      .poll(async () => (await world3d(page)).camera.alpha)
      .toBeLessThan(-Math.PI / 2 - 0.7);
    const turned = await world3d(page);
    expect(turned.cut).not.toEqual(start.cut);
    expect(turned.cut.length).toBeGreaterThan(start.cut.length);

    await page.keyboard.press('e');
    await page.keyboard.press('e');
    await expect
      .poll(async () => (await world3d(page)).camera.alpha)
      .toBeGreaterThan(-Math.PI / 2 + 0.7);

    const radius = (await world3d(page)).camera.radius;
    await page.mouse.move(400, 100);
    await page.mouse.wheel(0, 300);
    await expect.poll(async () => (await world3d(page)).camera.radius).toBeGreaterThan(radius + 1);

    const before = (await world3d(page)).camera.alpha;
    await dragLogical(page, 100, 60, 60);
    await expect
      .poll(async () => Math.abs((await world3d(page)).camera.alpha - before))
      .toBeGreaterThan(0.2);
  });

  test(
    'up walks away from the camera, whatever its heading',
    { tag: '@walk' },
    async ({ page }) => {
      await bootWorld(page);
      await waitForRoom(page, 'shed');
      await skipTutorial(page, true);

      const walkUp = async (): Promise<{ dx: number; dy: number }> => {
        const before = (await world3d(page)).player;
        await page.keyboard.down('ArrowUp');
        await page.waitForTimeout(300);
        await page.keyboard.up('ArrowUp');
        const after = (await world3d(page)).player;
        return { dx: (after?.x ?? 0) - (before?.x ?? 0), dy: (after?.y ?? 0) - (before?.y ?? 0) };
      };

      // The default heading looks north: up is north, as in the 2D world.
      const north = await walkUp();
      expect(north.dy).toBeLessThan(-0.1);
      expect(Math.abs(north.dy)).toBeGreaterThan(Math.abs(north.dx));
      await expect.poll(async () => (await world3d(page)).facing).toBeCloseTo(-Math.PI / 2, 1);

      // Two Q presses (45 degrees each) turn the camera a quarter to look east.
      await page.keyboard.press('q');
      await page.keyboard.press('q');
      await expect
        .poll(async () => (await world3d(page)).camera.alpha)
        .toBeLessThan(-Math.PI + 0.05);
      const east = await walkUp();
      expect(east.dx).toBeGreaterThan(0.1);
      expect(Math.abs(east.dx)).toBeGreaterThan(Math.abs(east.dy));
      await expect.poll(async () => (await world3d(page)).facing).toBeCloseTo(0, 1);
    },
  );

  test(
    'the player is a character that idles at rest, runs at full speed and idles again',
    { tag: '@walk' },
    async ({ page }) => {
      await bootWorld(page);
      await waitForRoom(page, 'shed');
      await skipTutorial(page, true);

      expect((await world3d(page)).playerModel).toBe('character');
      await expect.poll(async () => (await world3d(page)).clips.idle).toBeGreaterThan(0.99);
      expect((await world3d(page)).carry).toBe(0);

      await page.keyboard.down('ArrowRight');
      await expect.poll(async () => (await world3d(page)).clips.run).toBeGreaterThan(0.99);
      const walking = (await world3d(page)).clips;
      expect(walking.idle + walking.walk + walking.run).toBeCloseTo(1, 5);
      await page.keyboard.up('ArrowRight');
      await expect.poll(async () => (await world3d(page)).clips.idle).toBeGreaterThan(0.99);
    },
  );

  test('the Q that closes the tree viewer does not also turn the camera', async ({ page }) => {
    await bootWorld(page);
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);

    await page.keyboard.press('v');
    await page.waitForFunction(() => window.__bonsai?.viewer?.open === true);
    await page.keyboard.press('q');
    await page.waitForFunction(() => window.__bonsai?.viewer?.open === false);
    // Longer than the camera's ease: a turn would have shown by now.
    await page.waitForTimeout(800);
    expect((await world3d(page)).camera.alpha).toBeCloseTo(-Math.PI / 2, 2);

    // The next Q is a plain press again.
    await page.keyboard.press('q');
    await expect
      .poll(async () => (await world3d(page)).camera.alpha)
      .toBeLessThan(-Math.PI / 2 - 0.7);
  });

  test(
    'a tap on a prop walks to it and uses it, a tap on the floor walks there, a drag does neither',
    { tag: '@walk' },
    async ({ page }) => {
      const errors = collectErrors(page);
      await bootWorld(page);
      await waitForRoom(page, 'shed');
      await skipTutorial(page, true);
      await page.waitForFunction(() => window.__bonsai?.tutorialStep === -1);
      expect((await world3d(page)).picked).toBeNull();

      // A drag turns the camera and is no tap: nothing is picked and the player stays.
      const start = (await world3d(page)).player;
      await dragLogical(page, 100, 60, 40);
      await page.waitForTimeout(400);
      expect((await world3d(page)).picked).toBeNull();
      expect((await world3d(page)).player).toEqual(start);

      // A tap on bare floor, off the props, walks the player there.
      const hotspots = (await world3d(page)).hotspots;
      expect(hotspots.map((h) => h.id)).toContain('door_lounge');
      const clear = [-60, -40, 40, 60]
        .flatMap((dx) => [-30, 30, 50].map((dy) => ({ x: 240 + dx, y: 135 + dy })))
        .find((p) => hotspots.every((h) => Math.hypot(h.x - p.x, h.y - p.y) > 50));
      if (!clear) throw new Error('no bare floor on screen');
      await clickLogical(page, clear.x, clear.y);
      await expect
        .poll(async () => {
          const p = (await world3d(page)).player;
          return Math.hypot((p?.x ?? 0) - (start?.x ?? 0), (p?.y ?? 0) - (start?.y ?? 0));
        })
        .toBeGreaterThan(0.5);
      expect((await world3d(page)).picked).toBeNull();

      // A tap on the lounge door picks its hotspot id, walks there and goes through it.
      // The walk has ended and the camera has settled once the hotspots stop moving on screen.
      let before = '';
      await expect
        .poll(async () => {
          const now = JSON.stringify(
            (await world3d(page)).hotspots.map((h) => [h.id, Math.round(h.x), Math.round(h.y)]),
          );
          const still = now === before;
          before = now;
          await page.waitForTimeout(250);
          return still;
        })
        .toBe(true);
      const door = (await world3d(page)).hotspots.find((h) => h.id === 'door_lounge');
      if (!door) throw new Error('no lounge door hotspot');
      await clickLogical(page, door.x, door.y);
      await expect.poll(async () => (await world3d(page)).picked).toBe('door_lounge');
      await waitForRoom(page, 'lounge');
      expect(errors).toEqual([]);
    },
  );

  test("a touch tap near a tree's pedestal, off its box, opens the tree; one on open floor walks", async ({
    page,
  }) => {
    test.skip(
      test.info().project.name !== 's22-landscape',
      'the touch target is measured on the S22',
    );
    const errors = collectErrors(page);
    // A pedestal set down in the shed with a tree on it: its hotspot id is the display spot's key.
    const state = createNewGameState();
    state.placed = [{ id: 0, kind: 'pedestal', room: 'shed', x: 336, y: 128 }];
    state.nextPlacedId = 1;
    state.trees = [{ ...createTree('juniper', 'cutting', 0), location: 'displayed:placed_0' }];
    await page.goto('/');
    await page.evaluate(
      (text) => {
        localStorage.setItem('bonsai.save.1', text);
      },
      serializeState(state, new Date(2026, 10, 11, 0, 0)),
    );
    await toTitle(page);
    await continueGame(page);
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);
    await page.waitForFunction(() => window.__bonsai?.tutorialStep === -1);
    const canvas = await page.locator('#game canvas').boundingBox();
    if (!canvas) throw new Error('no canvas');
    const tapAt = async (x: number, y: number): Promise<void> => {
      await page.touchscreen.tap(
        canvas.x + (x * canvas.width) / 480,
        canvas.y + (y * canvas.height) / 270,
      );
    };
    const settle = async (): Promise<void> => {
      let before = '';
      await expect
        .poll(async () => {
          const now = JSON.stringify(
            (await world3d(page)).hotspots.map((h) => [h.id, Math.round(h.x), Math.round(h.y)]),
          );
          const still = now === before;
          before = now;
          await page.waitForTimeout(250);
          return still;
        })
        .toBe(true);
    };
    await settle();

    // A touch tap on open floor in the right half (the left half is the stick), more than twice the target from every prop, walks there.
    const start = (await world3d(page)).player;
    const bare = (await world3d(page)).hotspots;
    const clear = [40, 80, 120]
      .flatMap((dx) => [10, 40, 55].map((dy) => ({ x: 240 + dx, y: 135 + dy })))
      .find((p) => bare.every((h) => Math.hypot(h.x - p.x, h.y - p.y) > 62));
    if (!clear) throw new Error('no bare floor on screen');
    await tapAt(clear.x, clear.y);
    await expect
      .poll(async () => {
        const p = (await world3d(page)).player;
        return Math.hypot((p?.x ?? 0) - (start?.x ?? 0), (p?.y ?? 0) - (start?.y ?? 0));
      })
      .toBeGreaterThan(0.5);
    expect((await world3d(page)).picked).toBeNull();

    // Zoomed out, so the pedestal's box is smaller than the tap target.
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    for (let i = 0; i < 6; i += 1) {
      await page.mouse.wheel(0, 900);
      await page.waitForTimeout(100);
    }
    await settle();

    // The S22's tap target is 31 game px (44 CSS px at 1.42 CSS px each). A tap 26 px (37 CSS px)
    // from the middle of the tree's pedestal, outside every prop's box and nearer that middle
    // than any other, is inside its target: not the floor but the tree, whose inspector opens
    // once the player has walked up.
    const spots = (await world3d(page)).hotspots;
    const tree = spots.find((h) => h.id === 'placed_0');
    if (!tree) throw new Error('no hotspot on the tree pedestal');
    const offset = 26;
    const aim = [
      { x: tree.x + offset, y: tree.y },
      { x: tree.x - offset, y: tree.y },
      { x: tree.x, y: tree.y + offset },
      { x: tree.x, y: tree.y - offset },
    ].find(
      (p) =>
        p.x > 20 &&
        p.x < 460 &&
        p.y > 20 &&
        p.y < 250 &&
        spots.every(
          (o) =>
            (Math.abs(p.x - o.x) > o.w / 2 + 1 || Math.abs(p.y - o.y) > o.h / 2 + 1) &&
            (o.id === tree.id || Math.hypot(p.x - o.x, p.y - o.y) > offset + 2),
        ),
    );
    if (!aim) throw new Error('no clear floor beside the tree pedestal');
    await tapAt(aim.x, aim.y);
    await expect.poll(async () => (await hook(page)).panel).toMatch(/^tree:/);
    expect((await world3d(page)).picked).toBe('placed_0');
    expect(errors).toEqual([]);
  });

  test(
    "stands the room's trees on their spots, built from the tree viewer's meshes",
    { tag: '@walk' },
    async ({ page }) => {
      const errors = collectErrors(page);
      // The prototype's two trees, both set down on the shed floor.
      const save = readFileSync(
        path.join(import.meta.dirname, '../src/sim/__fixtures__/prototype-save-v1-day14.json'),
        'utf8',
      ).replace('displayed:shed_window', 'shed');
      await page.goto('/');
      await page.evaluate((text) => {
        localStorage.setItem('bonsai.save.1', text);
      }, save);
      await toTitle(page);
      await continueGame(page);
      await waitForRoom(page, 'shed');
      await expect.poll(async () => (await world3d(page)).trees).toBe(2);
      const shed = await world3d(page);
      expect(shed.meshes).toBeGreaterThan(shed.trees);

      // The lounge has no tree on its floor or spots in this save: its room draws none.
      await waitForAhead(page);
      await shedToLounge(page);
      await waitForRoom(page, 'lounge');
      await expect.poll(async () => (await world3d(page)).trees).toBe(0);
      expect(errors).toEqual([]);
    },
  );

  test('lies down for a sleep, lies still, and stands up', { tag: '@walk' }, async ({ page }) => {
    // Lie_Idle is held for ten minutes of game time, so the pose can be captured at rest.
    await bootWorld(page, '/?lieSeconds=600');
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);
    expect((await world3d(page)).shot).toBeNull();

    await sleepOneNight(page);
    await expect.poll(async () => (await world3d(page)).shot).toBe('lieIdle');
    await expect.poll(async () => (await hook(page)).toast, { timeout: 100_000 }).toBe('');
    expect((await world3d(page)).clips.idle).toBeGreaterThan(0.99);
    expect((await world3d(page)).shot).toBe('lieIdle');
  });

  test('stands up from a short sleep and is free again', { tag: '@walk' }, async ({ page }) => {
    await bootWorld(page, '/?lieSeconds=0.5');
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);
    await sleepOneNight(page);
    await page.waitForFunction(() => window.__bonsai?.world3d?.shot === 'lieStandUp');
    await expect.poll(async () => (await world3d(page)).shot).toBeNull();
  });

  test('sits on the lounge sofa and armchair, and stands up on a move or Interact', async ({
    page,
  }) => {
    const shot = async (): Promise<string | null> => (await world3d(page)).shot;
    const clip = (name: string) =>
      page.waitForFunction((n) => window.__bonsai?.world3d?.shot === n, name);
    await bootWorld(page);
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);
    await shedToLounge(page);
    await waitForRoom(page, 'lounge');
    await waitForAhead(page);
    expect((await hook(page)).prompt).toBe('');

    // Along the row under the sofa's south end until the seat is in reach (from the sofa's
    // edge; the gap to the coffee table is narrower than the body), and nothing nearer.
    await walkToRow(page, 172);
    await holdUntilNear(page, 'ArrowLeft', 'seat_sofa');
    const beside = (await hook(page)).player;
    expect(await hook(page)).toMatchObject({ near: 'seat_sofa', prompt: 'E: Sit' });
    await interact(page);
    await clip('sitIdle');
    expect((await world3d(page)).seated).toBe('sofa');
    expect((await hook(page)).prompt).toBe('E: Stand');

    // A move key gets the player up and, once up, away; it does not slide off the seat.
    await page.keyboard.down('ArrowDown');
    await clip('sitStandUp');
    await expect.poll(async () => (await hook(page)).prompt).toBe('');
    expect((await hook(page)).player).toEqual(beside);
    await page.waitForFunction(() => window.__bonsai?.world3d?.seated === null);
    await page.waitForFunction((y) => (window.__bonsai?.player.y ?? 0) > y + 4, beside.y);
    await page.keyboard.up('ArrowDown');

    // Along the row under the table, up the column west of the armchair until its seat is in reach.
    await walkToRow(page, 172);
    await walkToColumn(page, 250);
    await holdUntilNear(page, 'ArrowUp', 'seat_armchair');
    expect(await hook(page)).toMatchObject({ near: 'seat_armchair', prompt: 'E: Sit' });
    const armchair = (await hook(page)).player;
    await interact(page);
    await clip('sitIdle');
    expect((await world3d(page)).seated).toBe('armchair');

    // Interact gets up too.
    await interact(page);
    await clip('sitStandUp');
    await expect.poll(async () => (await hook(page)).prompt).toBe('');
    await expect.poll(shot).toBeNull();
    expect((await world3d(page)).seated).toBeNull();
    expect((await hook(page)).player).toEqual(armchair);
  });

  // #539: collision was a point, so the drawn body (70% of a person, 10.86 px each side) stood half
  // inside the lounge's kitchen counter. The 3D world's movement collides a box of the body's width.
  test(
    'keeps the body off the kitchen counter, at its west end and at its front',
    { tag: '@walk' },
    async ({ page }) => {
      const errors = collectErrors(page);
      await bootWorld(page);
      await waitForRoom(page, 'shed');
      await skipTutorial(page, true);
      await page.waitForFunction(() => window.__bonsai?.tutorialStep === -1);
      await waitForBuilt(page, ['lounge']);
      await shedToLounge(page);
      await waitForRoom(page, 'lounge');
      await waitForAhead(page);

      // The south run is x 336..432, y 188..208 (loungeRoom.ts KITCHEN_COUNTER); the landing is (240, 190).
      const [west, front] = [336 - BODY_HALF, 188 - BODY_HALF];
      /** Holds `arrow` until the player is within a step of `edge`, then 60 frames more against what stops it. */
      const pressInto = async (arrow: Arrow, axis: 'x' | 'y', edge: number): Promise<void> => {
        await page.keyboard.down(arrow);
        await page.waitForFunction(([a, limit]) => (window.__bonsai?.player[a] ?? 0) >= limit, [
          axis,
          edge - 1.5,
        ] as const);
        const { frames } = await hook(page);
        await page.waitForFunction((n) => (window.__bonsai?.frames ?? 0) >= n + 60, frames);
        await page.keyboard.up(arrow);
      };

      // East along the landing's row into the run's west end: stopped with the body's edge on its face.
      await pressInto('ArrowRight', 'x', west);
      let { player } = await hook(page);
      expect(player.x).toBeLessThanOrEqual(336 - BODY_HALF + 1e-6);
      expect(player.x).toBeGreaterThan(west - 1.5);

      // Up beside it, along above it, then down onto its north face.
      await walkToRow(page, 150);
      await walkToColumn(page, 380);
      await pressInto('ArrowDown', 'y', front);
      ({ player } = await hook(page));
      expect(player.y).toBeLessThanOrEqual(front + 1e-6);
      expect(player.y).toBeGreaterThan(front - 1.5);
      expect(errors).toEqual([]);
    },
  );

  // #617: the shed's workbench is solid to the body in 3D, and its Interact is still in reach from the front.
  test(
    'stops the body at the workbench front and keeps it in reach',
    {
      tag: '@walk',
    },
    async ({ page }) => {
      const errors = collectErrors(page);
      await bootWorld(page);
      await waitForRoom(page, 'shed');
      await skipTutorial(page, true);
      await page.waitForFunction(() => window.__bonsai?.tutorialStep === -1);

      // The workbench footprint is x 105..145, y 80..100 (shedRoom.ts); walk up to it from its middle.
      const front = 100 + BODY_HALF;
      await walkToColumn(page, 125);
      await page.keyboard.down('ArrowUp');
      await page.waitForFunction(
        (limit) => (window.__bonsai?.player.y ?? Infinity) <= limit,
        front + 1.5,
      );
      const { frames } = await hook(page);
      await page.waitForFunction((n) => (window.__bonsai?.frames ?? 0) >= n + 60, frames);
      await page.keyboard.up('ArrowUp');
      const { player, near } = await hook(page);
      expect(player.y).toBeGreaterThanOrEqual(front - 1e-6);
      expect(player.y).toBeLessThan(front + 1.5);
      expect(near).toBe('workbench');
      expect(errors).toEqual([]);
    },
  );

  test('loads offline once the service worker has precached the build', async ({
    page,
    context,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    // Installing the worker precaches the build, so it is complete once the worker controls the page.
    await context.setOffline(true);
    await bootWorld(page);
    await waitForRoom(page, 'shed');
    expect((await world3d(page)).bodyLoaded).toBe(true);
    expect(errors).toEqual([]);
  });
});

/** Continues a save with a tree on each display spot `spots` (a lounge or study spot's key), in the shed with the tutorial skipped. */
async function continueWithDisplayed(page: Page, spots: readonly string[]): Promise<void> {
  const state = createNewGameState();
  state.trees = spots.map((spot, id) => ({
    ...createTree('juniper', 'cutting', id),
    location: `displayed:${spot}`,
  }));
  await page.goto('/');
  await page.evaluate(
    (text) => {
      localStorage.setItem('bonsai.save.1', text);
    },
    serializeState(state, new Date(2026, 10, 11, 0, 0)),
  );
  await toTitle(page);
  await continueGame(page);
  await waitForRoom(page, 'shed');
  await skipTutorial(page, true);
  await page.waitForFunction(() => window.__bonsai?.tutorialStep === -1);
}

/** Scrolls the camera in by `wheel` units and waits for it to reach `radius` metres or nearer. */
async function zoomIn(page: Page, wheel: number, radius: number): Promise<void> {
  await page.mouse.move(240, 135);
  await page.mouse.wheel(0, -wheel);
  await expect.poll(async () => (await world3d(page)).camera.radius).toBeLessThan(radius);
  await page.waitForTimeout(500);
}
