import type { Page } from '@playwright/test';
import {
  backToTitle,
  closePanel,
  closeViewer,
  collectErrors,
  continueGame,
  expect,
  holdUntilAtMost,
  holdUntilNear,
  hook,
  inspectorAction,
  interact,
  nextPlacingKind,
  openInventory,
  openInspector,
  openMenu,
  openLoadPicker,
  openNotebook,
  pickSlot,
  pickUpTree,
  playerPx,
  placeTree,
  pressHotspot,
  saveGame,
  setMode,
  sleepOneNight,
  startNewGame,
  startPlacing,
  stopPlacing,
  tapControl,
  test,
  toTitle,
  turnNotebookPage,
  walkTo,
  walkToColumn,
  walkToRow,
} from './drive';
import { WATER_POUR } from '../src/sim/growth';
import { HOTSPOT_RADIUS, uiStripHeight } from '../src/viewer/hotspots';
import { DISPLAY_REVENUE_RATE, roundHalfToEven } from '../src/sim/world';
import { explore, exploreSeed } from './explore';
import {
  bedroomToLounge,
  bicycleToLounge,
  bicycleToShed,
  gardenToGreenhouse,
  gardenToJuniper,
  gardenToShed,
  hallwayToLounge,
  hallwayToStudy,
  loungeToHallway,
  loungeToShed,
  openShop,
  shedToGarden,
  studyToHallway,
  toLoungePedestal,
} from './rooms';

// The playthrough: one browser and one game, as a demonstration someone could
// watch, in two formats (playwright.config.ts): by touch on the phone in
// landscape (`s22-landscape-parity`), and by keyboard and mouse in desktop
// Chrome at 1280 x 720 (`desktop-parity`). The steps are shared; the drivers
// in drive.ts pick each action's route, a tap on the phone and its key (or a
// click, where it has none) on desktop. Once a night
// .github/workflows/run-through.yml plays both against the live site; it gates
// nothing. Each stretch is a named step, so the report and the video read as a
// list of what was shown and the first failure names itself; each step asserts
// through `window.__bonsai`, right after doing it, that the thing took effect.
// It compares no screenshots: it looks for function, not pixels.
//
// Splicing in a new feature: put its step where it fits the flow of play, or
// at the end, starting from the state the run has reached. Every step's
// comment ends with the state it leaves behind (`Leaves:`), so a new step can
// start from there without replaying anything. No step may start a fresh game
// or a fresh browser; a check that needs one belongs in its area's spec.
//
// Places (rooms.ts has the full plan): shed floor spot 0 (170, 160), workbench
// (125, 90), planting table (165, 90), garden door (240, 216) in the bottom
// wall, landing in the garden at (144, 306); the garden's juniper (80, 504),
// along the landing's row to its column and down; the lounge's mantel (240, 77) on the fireplace
// (x 224..256, y 64..88), reached from the hallway door's landing along the row
// y 100, where the 3D body passes between the fireplace and the armchair below
// it (y 112), and up into the fireplace.

/**
 * Waits for `predicate` in the page, failing with what was expected and where
 * the game is. The limit is the config's hang guard for `expect` (60 s), so a
 * wait that cannot succeed reports itself instead of running out the test's.
 */
async function until(
  page: Page,
  expected: string,
  predicate: (arg: number) => boolean,
  arg = 0,
): Promise<void> {
  try {
    await page.waitForFunction(predicate, arg, { timeout: 60_000 });
  } catch {
    throw await stuck(page, expected);
  }
}

/** The error a wait that ran out throws: what was expected and where the game is. */
async function stuck(page: Page, expected: string): Promise<Error> {
  const h = await hook(page);
  return new Error(
    `Expected ${expected}; the game shows room '${h.room}', panel '${h.panel}', toast '${h.toast}'.`,
  );
}

/**
 * After a sleep: waits until the player is awake in the bedroom, the wake's
 * fade over (the hook's `fade` back to null), no panel open and the 3D world
 * drawing the bedroom, so the HUD's buttons are shown, a tap on Menu lands and
 * the player's feet read are the bedroom's. With the 3D body loaded, it also waits
 * until the wake is over (`shot` back to null). While the body lies in the bed
 * and stands up, the hook reads its feet on the mattress, and a walk started
 * then sees them stand still and stops as pinned.
 */
async function untilAwake(page: Page): Promise<void> {
  await until(
    page,
    'awake in the bedroom with the menu closed',
    () =>
      window.__bonsai?.panel === '' &&
      window.__bonsai.room === 'bedroom' &&
      (window.__bonsai.world3d?.on !== true || window.__bonsai.world3d.room === 'bedroom') &&
      (window.__bonsai.world3d?.bodyLoaded !== true || window.__bonsai.world3d.shot === null) &&
      (window.__bonsai.fade ?? null) === null,
  );
}

/**
 * Saves with the HUD's Save and waits for the save in slot `slot`: the hook's
 * `slots` entry for it changed since before the press and holds the day and
 * money the game has now, or, for a save identical to the one already there
 * (`savedAt` is to the minute), the toast naming the slot. The toast alone
 * lasts a fixed time and may be gone when the wait looks; the changed entry
 * does not go away.
 */
async function saveTo(page: Page, slot: number): Promise<void> {
  const before = JSON.stringify((await hook(page)).slots.find((s) => s.slot === slot) ?? null);
  await saveGame(page);
  try {
    await page.waitForFunction(
      ([n, was]) => {
        const h = window.__bonsai;
        if (!h) return false;
        if (h.toast === `Saved to slot ${String(n)}`) return true;
        const saved = h.slots.find((s) => s.slot === n);
        return (
          saved !== undefined &&
          JSON.stringify(saved) !== was &&
          saved.day === h.day &&
          saved.money === h.money
        );
      },
      [slot, before] as const,
      { timeout: 60_000 },
    );
  } catch {
    throw await stuck(page, `slot ${String(slot)} saved with the game's day and money`);
  }
}

/**
 * From anywhere on the shed floor below the tables, to the front of the one at
 * column `x` (workbench 125, planting table 165): to the row y 122, clear of
 * both, along to its column and up until it is in reach. The 3D body cannot
 * slide along their faces as the 2D point can, since both tables are solid.
 */
async function toShedTable(page: Page, x: number, key: string): Promise<void> {
  await walkToRow(page, 122);
  await walkToColumn(page, x);
  await holdUntilNear(page, 'ArrowUp', key);
}

test.describe('the playthrough', () => {
  test("plays a new game in the 3D world through save, reload, Continue, a night's sleep and a new season", async ({
    page,
  }) => {
    const errors = collectErrors(page);

    // Leaves: a new game in slot 1, standing in the shed in the 3D world,
    // Granny's juniper on the floor, $100, the tutorial at its first step.
    await test.step('start a new game', async () => {
      await toTitle(page);
      await startNewGame(page);
      await until(
        page,
        'a new game drawing the shed in 3D',
        () =>
          window.__bonsai?.ready === true &&
          window.__bonsai.scene === 'world' &&
          window.__bonsai.world3d?.on === true &&
          window.__bonsai.world3d.room === 'shed',
      );
      const h = await hook(page);
      expect(h.money, 'a new game starts with $100').toBe(100);
      expect(h.activeSlot, 'a new game plays in slot 1').toBe(1);
      expect(h.tutorialStep, 'the tutorial corner panel starts at its first step').toBe(0);
      expect(h.tutorialLabel, "the first step's label").toBe("Water Granny's juniper");
    });

    // Leaves: Granny's inspector open, the tree watered and a week older,
    // 46 fertiliser, the tutorial at step 2.
    await test.step("water Granny's juniper and skip a week in its inspector", async () => {
      await walkTo(page, 160, 'left', 'tree:0');
      await openInspector(page);
      const poured = Math.min(((await hook(page)).inspected?.waterLevel ?? NaN) + WATER_POUR, 100);
      await inspectorAction(page, 'water');
      await until(
        page,
        `the tree watered by one pour, to ${String(poured)}`,
        (level) => window.__bonsai?.inspected?.waterLevel === level,
        poured,
      );
      const young = (await hook(page)).inspected;
      await inspectorAction(page, 'skip');
      await until(
        page,
        'a week of fertiliser used (46 left)',
        () => window.__bonsai?.inventory.fertilizer === 46,
      );
      const h = await hook(page);
      expect(h.inspected?.ageDays, 'skipping a week ages the tree seven days').toBe(
        (young?.ageDays ?? NaN) + 7,
      );
      expect(h.tutorialStep, 'the tutorial moves on to wiring').toBe(2);
    });

    // Leaves: the viewer closed, branch 1 wired, 9 wire, the tutorial at step 3.
    await test.step('view the tree in 3D and wire a branch', async () => {
      await inspectorAction(page, 'view');
      await until(
        page,
        'the tree viewer open and drawn',
        () => window.__bonsai?.viewer?.open === true && window.__bonsai.viewer.renders >= 1,
      );
      await setMode(page, 'wire');
      await until(
        page,
        'the viewer in wire mode with branches to tap',
        () =>
          window.__bonsai?.viewer?.mode === 'wire' && window.__bonsai.viewer.hotspots.length > 0,
      );
      await pressHotspot(page, 'branch', 1);
      await until(page, 'branch 1 wired', () => window.__bonsai?.viewer?.bends[1]?.wired === true);
      expect((await hook(page)).viewer?.wireStock, 'wiring uses one coil').toBe(9);
      await closeViewer(page);
      await until(page, 'the viewer closed', () => window.__bonsai?.viewer?.open === false);
      const h = await hook(page);
      expect([h.inventory.wire, h.tutorialStep], 'wire left and the tutorial step').toEqual([9, 3]);
    });

    // Leaves: the player in the shed carrying Granny's.
    await test.step("pick up Granny's juniper to carry it", async () => {
      await pickUpTree(page);
      expect((await hook(page)).carrying, "the player carries Granny's").toBe("Granny's");
    });

    // Leaves: back in the shed at the garden door's landing, one juniper cutting.
    await test.step("take a cutting from the garden's juniper", async () => {
      await shedToGarden(page);
      await gardenToJuniper(page);
      await interact(page);
      await until(
        page,
        'one juniper cutting in the inventory',
        () => window.__bonsai?.inventory.cutting_juniper === 1,
      );
      await gardenToShed(page);
    });

    // Leaves: in the shed at the planting table, a New Juniper on the shed's
    // floor, 4 clay, 2 pots, no cutting, the tutorial finished.
    await test.step('make a pot at the workbench and plant the cutting', async () => {
      await toShedTable(page, 125, 'workbench');
      await interact(page);
      await until(
        page,
        'a third pot made at the workbench',
        () => window.__bonsai?.inventory.pot === 3,
      );
      await toShedTable(page, 165, 'planting_table');
      await interact(page);
      await until(
        page,
        "the planting table's Plant panel open",
        () => window.__bonsai?.panel === 'plant',
      );
      await tapControl(page, 'panel-select-juniper');
      await until(
        page,
        'the Plant button offered',
        () => window.__bonsai?.controls.some((c) => c.id === 'panel-plant') === true,
      );
      await tapControl(page, 'panel-plant');
      await until(page, 'the Plant panel closed', () => window.__bonsai?.panel === '');
      const h = await hook(page);
      expect(h.treeLocations, "Granny's carried, the new juniper in the shed").toMatchObject([
        { id: 0, name: "Granny's", location: 'inventory' },
        { id: 1, name: 'New Juniper', location: 'shed' },
      ]);
      expect(
        [h.inventory.clay, h.inventory.pot, h.inventory.cutting_juniper],
        'clay, pots and cuttings after the pot and the planting',
      ).toEqual([4, 2, 0]);
      expect(h.tutorialStep, 'the tutorial is finished').toBe(-1);
    });

    // Leaves: in the lounge at the hallway door's landing (318, 96), $90, 47 fertiliser.
    await test.step('buy fertiliser at the shop on the bicycle, and come in by the front door', async () => {
      await openShop(page);
      expect((await hook(page)).money, 'money before buying').toBe(100);
      await tapControl(page, 'panel-buy-fertilizer');
      await until(page, 'fertiliser bought for $10', () => window.__bonsai?.money === 90);
      await closePanel(page);
      await until(page, 'the shop closed', () => window.__bonsai?.panel === '');
      await bicycleToLounge(page);
    });

    // Leaves: in the lounge at the mantel, Granny's displayed there.
    await test.step("display Granny's juniper on the lounge's mantel", async () => {
      // East of the armchair (x 276..300) and the lamp, down below both, west to
      // the mantel column x 240 and up it: the band of rows between the chair and
      // the fireplace is narrower than one frame's step, so no walk runs along it.
      // The landing varies by a few px; the walk east stops at most 6.25 px past
      // x 316, so the body (BODY_HALF 10.86) stays clear of the hallway door at x 336.
      if ((await playerPx(page)).x < 316) await walkToColumn(page, 316);
      await walkToRow(page, 172);
      await walkToColumn(page, 240);
      await toLoungePedestal(page, 1);
      await placeTree(page);
      const h = await hook(page);
      expect(h.treeLocations, "Granny's on the mantel, the new juniper in the shed").toMatchObject([
        { id: 0, name: "Granny's", location: 'displayed:lounge_mantel' },
        { id: 1, name: 'New Juniper', location: 'shed' },
      ]);
      expect(h.inventory.fertilizer, 'fertiliser after the purchase').toBe(47);
    });

    // Leaves: the same game continued in slot 1 after a reload, in the shed (a
    // save keeps no room) in the 3D world, with everything above.
    await test.step('save, reload the page and Continue: the same game comes back', async () => {
      await saveTo(page, 1);
      const saved = await hook(page);
      await page.reload();
      await until(page, 'the title after the reload', () => window.__bonsai?.scene === 'title');
      await continueGame(page);
      await until(
        page,
        'the saved game continued in the 3D world',
        () =>
          window.__bonsai?.ready === true &&
          window.__bonsai.scene === 'world' &&
          window.__bonsai.world3d?.on === true,
      );
      const loaded = await hook(page);
      expect(loaded.treeLocations, 'trees after Continue').toEqual(saved.treeLocations);
      expect(loaded.inventory, 'inventory after Continue').toEqual(saved.inventory);
      expect(loaded.money, 'money after Continue').toBe(saved.money);
      expect(loaded.day, 'day after Continue').toBe(saved.day);
      expect(loaded.activeSlot, 'slot after Continue').toBe(1);
    });

    // A sleep advances the day at once, then fades to black and back in on the
    // player waking in the bedroom; the HUD's buttons are hidden and the room's
    // keys dead until the fade is over (the hook's `fade` back to null).
    // Leaves: the next morning, awake in the bedroom at the wake spot, the menu
    // closed, the mantel's pay in the purse.
    await test.step("sleep a night: the mantel's display pays", async () => {
      const before = await hook(page);
      await sleepOneNight(page);
      await until(page, 'the next day', (d) => window.__bonsai?.day === d + 1, before.day);
      await untilAwake(page);
      const h = await hook(page);
      // The night grows the tree, then pays on the grown tree's score; the
      // branches it grows are random, so the pay is not the same every game.
      // Granny's is the only tree displayed, in a plain pot (no fancy-pot bonus).
      const score = h.treeScores[0] ?? NaN;
      const pay = roundHalfToEven(score * DISPLAY_REVENUE_RATE);
      expect(
        h.money - before.money,
        `the mantel pays a tenth of Granny's score after the night, ${String(score)}`,
      ).toBe(pay);
    });

    // Leaves: a day of the next season, awake in the bedroom, the menu closed.
    await test.step('sleep weeks until the season turns', async () => {
      const start = await hook(page);
      let h = start;
      for (let weeks = 0; h.season === start.season && weeks < 6; weeks++) {
        const day = h.day;
        await openMenu(page);
        await tapControl(page, 'menu-sleep-week');
        await until(page, 'a week slept', (d) => window.__bonsai?.day !== d, day);
        await untilAwake(page);
        h = await hook(page);
      }
      expect(h.season, 'a different season').not.toBe(start.season);
      expect(h.season, 'the first season turned is summer').toBe('summer');
    });

    // Leaves: the notebook closed again (it opens on its last page, so the turn goes back).
    await test.step("open Granny's notebook, turn a page, close it", async () => {
      await openNotebook(page);
      const first = (await hook(page)).notebook?.indicator;
      await turnNotebookPage(page, 'panel-prev');
      const second = (await hook(page)).notebook?.indicator;
      expect(second, 'the previous page').not.toBe(first);
      await closePanel(page);
      await until(page, 'the notebook closed', () => window.__bonsai?.panel === '');
      expect((await hook(page)).notebook, 'no notebook page while closed').toBeUndefined();
    });

    // Leaves: in the lounge at the hallway door's landing (318, 96).
    await test.step("walk the house's rooms through their doors: bedroom, lounge, hallway, study, and back", async () => {
      const legs: [() => Promise<unknown>, string][] = [
        [() => bedroomToLounge(page), 'lounge'],
        [() => loungeToHallway(page), 'hallway'],
        [() => hallwayToStudy(page), 'study'],
        [() => studyToHallway(page), 'hallway'],
        [() => hallwayToLounge(page), 'lounge'],
      ];
      for (const [walk, room] of legs) {
        await walk();
        await expect
          .poll(async () => (await hook(page)).world3d?.room, `the 3D world drawing the ${room}`)
          .toBe(room);
      }
    });

    // Prune is winter's alone (PRUNE_SEASONS, src/sim/training.ts), so the run
    // sleeps on into winter before it. The New Juniper is the shed's only floor
    // tree, on spot 0 (170, 160); it came from a cutting with two branches and
    // has grown more by winter.
    // Leaves: a winter day in the shed beside the New Juniper, the viewer and
    // the inspector closed, the juniper a branch fewer.
    await test.step('sleep into winter, then prune a branch of the new juniper in the viewer', async () => {
      let h = await hook(page);
      for (let weeks = 0; h.season !== 'winter' && weeks < 10; weeks++) {
        const day = h.day;
        await openMenu(page);
        await tapControl(page, 'menu-sleep-week');
        await until(page, 'a week slept', (d) => window.__bonsai?.day !== d, day);
        await untilAwake(page);
        h = await hook(page);
      }
      expect(h.season, 'slept on into winter').toBe('winter');
      await bedroomToLounge(page);
      await loungeToShed(page);
      await walkTo(page, 160, 'left', 'tree:1');
      await openInspector(page);
      await inspectorAction(page, 'view');
      await until(
        page,
        "the New Juniper's viewer open and drawn",
        () => window.__bonsai?.viewer?.open === true && window.__bonsai.viewer.renders >= 1,
      );
      await setMode(page, 'prune');
      // Prune mode's Cut row makes the toolbar strip taller, and on a small tree
      // a branch's hotspot can sit under it, out of a player's reach until the
      // camera moves. The run taps the first branch it can reach below the strip.
      const below = uiStripHeight('prune') + HOTSPOT_RADIUS;
      await until(
        page,
        'the viewer in prune mode with a branch to tap below the toolbar',
        (top) =>
          window.__bonsai?.viewer?.mode === 'prune' &&
          window.__bonsai.viewer.hotspots.some((s) => s.kind === 'branch' && s.y > top),
        below,
      );
      const viewer = (await hook(page)).viewer;
      const branches = viewer?.branchCount ?? NaN;
      expect(branches, 'the juniper has a branch to spare').toBeGreaterThanOrEqual(2);
      const target = viewer?.hotspots.find((s) => s.kind === 'branch' && s.y > below);
      if (!target) throw await stuck(page, 'a branch hotspot below the toolbar');
      await pressHotspot(page, 'branch', target.id);
      // A pruned branch takes its twigs with it, so the count can drop by more than one.
      await until(
        page,
        `branch ${String(target.id)} pruned away`,
        (n) => (window.__bonsai?.viewer?.branchCount ?? n) < n,
        branches,
      );
      await closeViewer(page);
      await until(
        page,
        'the viewer closed, and the inspector with it',
        () => window.__bonsai?.viewer?.open === false && window.__bonsai.panel === '',
      );
    });

    // The HUD's Save writes the slot the game plays in, so a second slot is
    // reached the way a player starts one: New Game on the title, slot 2.
    // Leaves: the first game loaded from slot 1 in the shed, slot 2 holding a
    // new game.
    await test.step('save, start a second game in slot 2, and Load the first from the title', async () => {
      await saveTo(page, 1);
      const first = await hook(page);
      await backToTitle(page);
      await until(page, 'the title', () => window.__bonsai?.scene === 'title');
      await startNewGame(page);
      await until(page, "New Game's slot picker", () => window.__bonsai?.picker === 'new');
      await pickSlot(page, 2);
      await until(
        page,
        'a new game in slot 2',
        () =>
          window.__bonsai?.ready === true &&
          window.__bonsai.scene === 'world' &&
          window.__bonsai.activeSlot === 2,
      );
      expect((await hook(page)).money, 'the second game starts with $100').toBe(100);
      await saveTo(page, 2);
      await backToTitle(page);
      await until(page, 'the title', () => window.__bonsai?.scene === 'title');
      expect(
        (await hook(page)).slots.map((s) => s.slot),
        'both slots listed on the title',
      ).toEqual([1, 2]);
      await openLoadPicker(page);
      await until(page, "Load's slot picker", () => window.__bonsai?.picker === 'load');
      await pickSlot(page, 1);
      await until(
        page,
        'the first game loaded from slot 1',
        () =>
          window.__bonsai?.ready === true &&
          window.__bonsai.scene === 'world' &&
          window.__bonsai.activeSlot === 1,
      );
      const loaded = await hook(page);
      expect(loaded.treeLocations, 'trees after Load').toEqual(first.treeLocations);
      expect(loaded.money, 'money after Load').toBe(first.money);
      expect(loaded.day, 'day after Load').toBe(first.day);
    });

    // Placing furniture in the greenhouse: the 3D world draws the placement
    // ghost on the floor (the hook's `world3d.ghost`), green where the item can
    // go and red where it is refused. The free pedestal is in the inventory
    // already; the floor shelf is bought at the shop.
    // Leaves: in the greenhouse, a floor shelf placed with the New Juniper on
    // its first spot, one pedestal still in the inventory, the menu closed.
    await test.step('buy a floor shelf, place it in the greenhouse under its ghost, display a tree on it', async () => {
      await openShop(page);
      const before = await hook(page);
      expect(before.money, 'the run can afford a $50 floor shelf').toBeGreaterThanOrEqual(50);
      await tapControl(page, 'panel-buy-floor_shelf');
      await until(
        page,
        'a floor shelf bought for $50',
        (m) => window.__bonsai?.money === m - 50 && window.__bonsai.inventory.floor_shelf === 1,
        before.money,
      );
      await closePanel(page);
      await until(page, 'the shop closed', () => window.__bonsai?.panel === '');
      await bicycleToShed(page);
      await walkTo(page, 160, 'left', 'tree:1');
      await pickUpTree(page);
      expect((await hook(page)).carrying, 'the New Juniper is carried').toBe('New Juniper');
      await shedToGarden(page);
      await gardenToGreenhouse(page);

      expect((await hook(page)).world3d?.ghost, 'no ghost before placing').toBeUndefined();
      await startPlacing(page);
      await nextPlacingKind(page);
      expect((await hook(page)).placing?.kind, 'the floor shelf is being placed').toBe(
        'floor_shelf',
      );
      // Up from the landing onto open floor, clear of the door.
      await holdUntilAtMost(page, 'ArrowUp', 'y', 138);
      await until(
        page,
        'a green ghost on the floor under the floor shelf',
        () => window.__bonsai?.world3d?.ghost?.ok === true,
      );
      const h = await hook(page);
      const ghost = h.world3d?.ghost;
      expect(ghost, 'the ghost is the placement footprint, green').toEqual({
        x: h.placing?.x,
        y: h.placing?.y,
        w: 32,
        h: 16,
        ok: true,
      });
      expect(h.prompt, 'the prompt agrees with the ghost').toBe('E: Place Floor shelf');
      const shelves = (h.placed ?? []).filter((f) => f.kind === 'floor_shelf').length;
      await interact(page);
      await until(
        page,
        'the floor shelf among the furniture placed',
        (n) => (window.__bonsai?.placed?.filter((f) => f.kind === 'floor_shelf').length ?? 0) > n,
        shelves,
      );
      // The pedestal is still in stock, so the mode carries on, refused over the shelf: a red ghost.
      await until(
        page,
        'a red ghost over the shelf just placed',
        () => window.__bonsai?.world3d?.ghost?.ok === false,
      );
      await stopPlacing(page);
      await until(
        page,
        'the ghost gone with placement',
        () => window.__bonsai?.world3d?.ghost === undefined,
      );
      const placed = await hook(page);
      expect(placed.placed, 'the floor shelf stands where the ghost was').toEqual([
        {
          id: 0,
          kind: 'floor_shelf',
          x: ghost?.x,
          y: ghost?.y,
          w: 32,
          h: 16,
          spots: ['placed_0', 'placed_0_2'],
        },
      ]);
      expect([placed.inventory.floor_shelf, placed.inventory.pedestal]).toEqual([0, 1]);

      await walkTo(page, (ghost?.y ?? NaN) + 8, 'right', 'placed_0');
      await placeTree(page);
      expect(
        (await hook(page)).treeLocations.find((t) => t.name === 'New Juniper')?.location,
        'the New Juniper displayed on the shelf',
      ).toBe('displayed:placed_0');

      await openInventory(page);
      const furniture = (await hook(page)).inventorySections?.find((x) => x.title === 'Furniture');
      expect(furniture?.entries, 'the inventory lists the pedestal left, not the shelf').toEqual([
        { label: 'Pedestals', count: 1 },
      ]);
      await closePanel(page);
      await until(page, 'the inventory closed', () => window.__bonsai?.panel === '');
    });

    // The exploratory tail: four seeded random actions from wherever the
    // run has reached (walks, panels opened and closed, whatever is in reach
    // tried), asserting only that nothing broke. The seed is in the step's name
    // and the report; `PLAYTHROUGH_SEED=<seed>` replays it. Keep it the last
    // step: a feature's step splices in above it.
    // Leaves: the first game continued in slot 1 after a reload, in the shed.
    const seed = exploreSeed();
    await test.step(`explore at random (seed ${String(seed)}), then save, reload and Continue`, async () => {
      test.info().annotations.push({ type: 'seed', description: String(seed) });
      if (process.env.CI) process.stdout.write(`[explore] seed=${String(seed)}\n`);
      await explore(page, seed, 4);
      expect(errors, `no page or console errors exploring with seed ${String(seed)}`).toEqual([]);
      await saveTo(page, 1);
      const saved = await hook(page);
      await page.reload();
      await until(page, 'the title after the reload', () => window.__bonsai?.scene === 'title');
      await continueGame(page);
      await until(
        page,
        'the explored game continued',
        () =>
          window.__bonsai?.ready === true &&
          window.__bonsai.scene === 'world' &&
          window.__bonsai.activeSlot === 1,
      );
      const loaded = await hook(page);
      expect(loaded.treeLocations, `trees after exploring (seed ${String(seed)})`).toEqual(
        saved.treeLocations,
      );
      expect(loaded.inventory, `inventory after exploring (seed ${String(seed)})`).toEqual(
        saved.inventory,
      );
      expect(
        [loaded.money, loaded.day],
        `money and day after exploring (seed ${String(seed)})`,
      ).toEqual([saved.money, saved.day]);
    });

    expect(errors, 'no page or console errors during the playthrough').toEqual([]);
  });
});
