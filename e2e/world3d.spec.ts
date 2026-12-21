import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { addTree } from '../src/sim/pots';
import { serializeState } from '../src/sim/save';
import { createNewGameState } from '../src/sim/state';
import { createTree } from '../src/sim/tree';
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
  holdUntilNear,
  hook,
  playerPx,
  interact,
  skipTutorial,
  sleepOneNight,
  test,
  toTitle,
  walkToColumn,
  walkToRow,
} from './drive';
import {
  gardenToGreenhouse,
  hallwayToFront,
  hallwayToStudy,
  loungeToHallway,
  shedToGarden,
  shedToLounge,
  studyToGarden,
} from './rooms';

// The 3D world: Babylon draws the room under the Phaser canvas (src/world3d/),
// which keeps the movement, the doors and the HUD. The settings (weather off) are
// stored in localStorage before the page loads.

const SETTINGS = JSON.stringify({ fullscreen: false, weather: false });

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
    state.trees = [];
    addTree(state, createTree('juniper', 'cutting', 0), 'displayed:placed_0');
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

    // The S22's tap target is 34 game px (48 CSS px at 1.42 CSS px each). A tap 26 px (37 CSS px)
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

  test("shows the front garden through the lounge's west window", async ({ page }) => {
    await bootWorld(page);
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);
    // The shed's own windows look onto the garden and the lounge, never the front garden.
    expect((await world3d(page)).throughWindow?.neighbour).not.toBe('frontGarden');
    await shedToLounge(page);
    await waitForRoom(page, 'lounge');
    await waitForAhead(page);
    expect((await world3d(page)).built).toContain('frontGarden');
    await expect
      .poll(async () => (await world3d(page)).throughWindow)
      .toEqual({ room: 'lounge', neighbour: 'frontGarden' });
    await expect
      .poll(async () => (await world3d(page)).throughWindows.map((w) => w.opening))
      .toEqual(['window.0', 'window.1']);
    // The front garden's bicycle and dressing stand in both views, the second a copy of the first.
    await expect.poll(async () => (await world3d(page)).throughFurniture).toBe(10);
  });

  test("shows a tree standing in the lounge through the shed's window", async ({ page }) => {
    const state = createNewGameState();
    state.trees = [];
    addTree(state, createTree('juniper', 'cutting', 0), 'displayed:lounge_side_table');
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
    await waitForAhead(page);
    await expect
      .poll(async () => (await world3d(page)).throughWindows.map((w) => w.neighbour))
      .toContain('lounge');
    await expect.poll(async () => (await world3d(page)).throughTrees).toBeGreaterThan(0);
  });

  test(
    "shows a tree on a greenhouse pedestal inside the back garden's glass",
    { tag: '@walk' },
    async ({ page }) => {
      const state = createNewGameState();
      state.placed = [{ id: 0, kind: 'pedestal', room: 'greenhouse', x: 224, y: 128 }];
      state.nextPlacedId = 1;
      state.trees = [];
      addTree(state, createTree('juniper', 'cutting', 0), 'displayed:placed_0');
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
      await shedToGarden(page);
      await waitForRoom(page, 'garden');
      await expect
        .poll(async () => (await world3d(page)).greenhouseInside)
        .toMatchObject({ drawn: true, trees: 1 });
    },
  );

  test('the greenhouse glass view is always on', { tag: '@walk' }, async ({ page }) => {
    await bootWorld(page);
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);
    await shedToGarden(page);
    await gardenToGreenhouse(page);
    await page.waitForFunction(() => window.__bonsai?.world3d?.room === 'greenhouse');
    await expect.poll(async () => (await world3d(page)).glassView.meshes).toBeGreaterThan(0);
    expect((await world3d(page)).glassView.on).toBe(true);
  });

  test(
    "the bedroom's west window shows the side yard, and no other room does",
    {
      tag: '@walk',
    },
    async ({ page }) => {
      await bootWorld(page, '/?lieSeconds=0.5');
      await waitForRoom(page, 'shed');
      await skipTutorial(page, true);
      expect((await world3d(page)).windowStandIn).toEqual({ meshes: 0 });
      await sleepOneNight(page);
      await page.waitForFunction(() => window.__bonsai?.world3d?.room === 'bedroom');
      await expect.poll(async () => (await world3d(page)).windowStandIn.meshes).toBe(2);
    },
  );

  test("shows the front garden through the study's window", { tag: '@walk' }, async ({ page }) => {
    await bootWorld(page);
    await waitForRoom(page, 'shed');
    await skipTutorial(page, true);
    await shedToLounge(page);
    await loungeToHallway(page);
    await hallwayToStudy(page);
    await waitForRoom(page, 'study');
    await waitForAhead(page);
    expect((await world3d(page)).built).toContain('frontGarden');
    await expect
      .poll(async () => (await world3d(page)).throughWindow)
      .toEqual({ room: 'study', neighbour: 'frontGarden' });
  });

  // The study's glass doors look onto the back garden: its rock is in the view while it is in the lawn.
  for (const found of [false, true]) {
    test(
      `${found ? 'leaves' : 'shows'} the garden's rock ${found ? 'out of' : 'in'} the study's view of the garden`,
      { tag: '@walk' },
      async ({ page }) => {
        const state = createNewGameState();
        state.tutorialStep = -1;
        state.gardenRockFound = found;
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
        await shedToLounge(page);
        await loungeToHallway(page);
        await hallwayToStudy(page);
        await waitForRoom(page, 'study');
        await waitForAhead(page);
        // Q turns the camera until the glass doors' view of the garden is drawn.
        const gardenDrawn = async (): Promise<boolean> =>
          (await world3d(page)).throughWindows.some((w) => w.neighbour === 'garden');
        for (let i = 0; i < 8 && !(await gardenDrawn()); i++) {
          await page.keyboard.press('q');
          await page.waitForTimeout(300);
        }
        await expect.poll(gardenDrawn).toBe(true);
        await expect.poll(async () => (await world3d(page)).throughRocks).toBe(found ? 0 : 1);
      },
    );
  }

  test(
    'shows the lounge and the study through the house face from the front garden',
    {
      tag: '@walk',
    },
    async ({ page }) => {
      await bootWorld(page);
      await waitForRoom(page, 'shed');
      await skipTutorial(page, true);
      await shedToLounge(page);
      await loungeToHallway(page);
      await hallwayToFront(page);
      await waitForRoom(page, 'frontGarden');
      await waitForAhead(page);
      expect((await world3d(page)).built).toEqual(expect.arrayContaining(['lounge', 'study']));
      const through = async () =>
        (await world3d(page)).throughWindows.map((w) => ({
          room: w.room,
          neighbour: w.neighbour,
          opening: w.opening,
        }));
      // The default camera looks north with the house face behind it, cut away. Turn until the
      // face is in view; Q turns even with the door, gate or bicycle in reach (E would interact).
      for (let i = 0; i < 8; i++) {
        if ((await through()).length >= 3) break;
        await page.keyboard.press('q');
        await page.waitForTimeout(500);
      }
      await expect.poll(through).toEqual([
        { room: 'frontGarden', neighbour: 'lounge', opening: 'window.0' },
        { room: 'frontGarden', neighbour: 'lounge', opening: 'window.1' },
        { room: 'frontGarden', neighbour: 'study', opening: 'window.0' },
      ]);
    },
  );

  test(
    'shows the study through the garden study door and the garden through the study glass doors',
    { tag: '@walk' },
    async ({ page }) => {
      const through = async () =>
        (await world3d(page)).throughWindows.map((w) => ({
          room: w.room,
          neighbour: w.neighbour,
          opening: w.opening,
        }));
      await bootWorld(page);
      await waitForRoom(page, 'shed');
      await skipTutorial(page, true);
      await shedToLounge(page);
      await loungeToHallway(page);
      await hallwayToStudy(page);
      await waitForRoom(page, 'study');
      await waitForAhead(page);
      // Q turns the camera even with something in reach (E would interact with the desk).
      for (let i = 0; i < 8; i++) {
        if ((await through()).some((w) => w.room === 'study' && w.neighbour === 'garden')) break;
        await page.keyboard.press('q');
        await page.waitForTimeout(300);
      }
      await expect
        .poll(through)
        .toContainEqual({ room: 'study', neighbour: 'garden', opening: 'door_garden' });

      // Walking is camera-relative: turn back to the default heading (south of the player) first.
      for (let i = 0; i < 8; i++) {
        const { alpha } = (await world3d(page)).camera;
        if (Math.abs(Math.sin(alpha + Math.PI / 2)) < 0.1 && Math.cos(alpha + Math.PI / 2) > 0)
          break;
        await page.keyboard.press('q');
        await page.waitForTimeout(1000);
      }
      await walkToColumn(page, 232);
      await studyToGarden(page);
      await waitForRoom(page, 'garden');
      await waitForAhead(page);
      expect((await world3d(page)).built).toContain('study');
      // Landing below the study door, the default camera looks at the house's back face.
      await expect
        .poll(through)
        .toContainEqual({ room: 'garden', neighbour: 'study', opening: 'door_garden' });
    },
  );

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
    const beside = await playerPx(page);
    expect(await hook(page)).toMatchObject({ near: 'seat_sofa', prompt: 'E: Sit' });
    await interact(page);
    await clip('sitIdle');
    expect((await world3d(page)).seated).toBe('sofa');
    expect((await hook(page)).prompt).toBe('E: Stand');

    // A move key gets the player up and, once up, away; it does not slide off the seat.
    await page.keyboard.down('ArrowDown');
    await clip('sitStandUp');
    await expect.poll(async () => (await hook(page)).prompt).toBe('');
    expect(await playerPx(page)).toEqual(beside);
    await page.waitForFunction(() => window.__bonsai?.world3d?.seated === null);
    await expect.poll(async () => (await playerPx(page)).y).toBeGreaterThan(beside.y + 4);
    await page.keyboard.up('ArrowDown');

    // Along the row under the table, up the column west of the armchair until its seat is in reach.
    await walkToRow(page, 172);
    await walkToColumn(page, 250);
    await holdUntilNear(page, 'ArrowUp', 'seat_armchair');
    expect(await hook(page)).toMatchObject({ near: 'seat_armchair', prompt: 'E: Sit' });
    const armchair = await playerPx(page);
    await interact(page);
    await clip('sitIdle');
    expect((await world3d(page)).seated).toBe('armchair');

    // Interact gets up too.
    await interact(page);
    await clip('sitStandUp');
    await expect.poll(async () => (await hook(page)).prompt).toBe('');
    await expect.poll(shot).toBeNull();
    expect((await world3d(page)).seated).toBeNull();
    expect(await playerPx(page)).toEqual(armchair);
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
        await expect
          .poll(async () => (await playerPx(page))[axis])
          .toBeGreaterThanOrEqual(edge - 1.5);
        const { frames } = await hook(page);
        await page.waitForFunction((n) => (window.__bonsai?.frames ?? 0) >= n + 60, frames);
        await page.keyboard.up(arrow);
      };

      // East along the landing's row into the run's west end: stopped with the body's edge on its face.
      await pressInto('ArrowRight', 'x', west);
      let player = await playerPx(page);
      expect(player.x).toBeLessThanOrEqual(336 - BODY_HALF + 1e-6);
      expect(player.x).toBeGreaterThan(west - 1.5);

      // Up beside it, along above it, then down onto its north face.
      await walkToRow(page, 150);
      await walkToColumn(page, 380);
      await pressInto('ArrowDown', 'y', front);
      player = await playerPx(page);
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

      // The workbench footprint is x 96..152, y 64..84 (shedRoom.ts); walk up to it from its middle.
      const front = 84 + BODY_HALF;
      await walkToColumn(page, 124);
      await page.keyboard.down('ArrowUp');
      await expect.poll(async () => (await playerPx(page)).y).toBeLessThanOrEqual(front + 1.5);
      const { frames } = await hook(page);
      await page.waitForFunction((n) => (window.__bonsai?.frames ?? 0) >= n + 60, frames);
      await page.keyboard.up('ArrowUp');
      const { near } = await hook(page);
      const player = await playerPx(page);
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
