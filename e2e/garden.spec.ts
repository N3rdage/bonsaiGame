import type { Page } from '@playwright/test';
import { serializeState } from '../src/sim/save';
import { createNewGameState } from '../src/sim/state';
import {
  bootWorld,
  collectErrors,
  continueGame,
  expect,
  hook,
  playerPx,
  interact,
  openMenu,
  tapControl,
  test,
  toTitle,
  walkTo,
  walkToColumn,
} from './drive';
import { landing, wallDoor } from '../src/world/doors';
import { GARDEN_ROCK, GARDEN_ROOM } from '../src/world/gardenRoom';
import { gardenToShed, throughDoor } from './rooms';

// Shed door (240, 216), in the bottom wall, to the garden at the landing below
// the garden's door, which stands in the shed's south face at x 4.5 m; that
// door back to the shed at (240, 190). Source plants along the south fence on the row y 472: juniper
// x 80, maple 112, pine 144; a walk along the row y 469 has each in reach
// from either side. The side gate (496, 8) tops the passage, to the front
// garden (rooms.ts).

/** The row the walks to the source plants take, 3 px above the plants' centres. */
const BED_ROW = 469;

/** How far west of the garden's rock the walk to it comes down the lawn, out of its reach and the pine's. */
const ROCK_APPROACH = 40;

/** Where the shed door sets the player down in the garden, below the garden's door back. */
const SHED_LANDING = landing(GARDEN_ROOM, wallDoor(GARDEN_ROOM, 'door'));

async function toGarden(page: Page): Promise<void> {
  await walkTo(page, 200, 'left', 'door');
  await throughDoor(page, 'garden');
}

test.describe('the garden', () => {
  test('the shed door leads to the garden and its door back', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    expect((await hook(page)).room).toBe('shed');

    await toGarden(page);
    let h = await hook(page);
    const feet = await playerPx(page);
    expect([h.room, feet.x, feet.y]).toEqual(['garden', SHED_LANDING.x, SHED_LANDING.y]);
    expect(h.near).toBe('');

    await gardenToShed(page);
    h = await hook(page);
    // The 3D walk into the doorway lands at (240, 190) and carries on up while the key is held.
    const inShed = await playerPx(page);
    expect([h.room, inShed.x]).toEqual(['shed', 240]);
    expect(inShed.y).toBeLessThanOrEqual(190);
    // On the floor above the shed door, out of its reach; a step down reaches it.
    expect(h.near).toBe('');
    await walkTo(page, 200, 'left', 'door');
    expect(h.treeLocations).toMatchObject([{ id: 0, name: "Granny's", location: 'shed' }]);
    expect(errors).toEqual([]);
  });

  test('in autumn the maple reads Take Seeds and gives one seed to the Inventory', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    const state = createNewGameState();
    state.day = 60;
    state.tutorialStep = -1;
    await page.goto('/');
    await page.evaluate(
      (text) => {
        localStorage.setItem('bonsai.save.1', text);
      },
      serializeState(state, new Date(2026, 10, 11, 0, 0)),
    );
    await toTitle(page);
    await continueGame(page);
    await page.waitForFunction(
      () => window.__bonsai?.ready === true && window.__bonsai.scene === 'world',
    );
    expect((await hook(page)).season).toBe('autumn');
    await toGarden(page);
    await walkTo(page, BED_ROW, 'right', 'source_maple');
    expect((await hook(page)).prompt).toBe('E: Take Seeds');
    expect(await mapleSeeds(page)).toBe(1);

    await interact(page);
    await page.waitForFunction(() => window.__bonsai?.inventory.seed_maple === 2);
    expect((await hook(page)).toast).toBe('Took a Japanese Maple seed  (2 in inventory)');
    expect(await mapleSeeds(page)).toBe(2);
    expect(errors).toEqual([]);
  });

  test('the rock in the lawn reads Take Rock, gives one rock and is gone', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await toGarden(page);
    expect((await hook(page)).world3d?.gardenRock).toBe(true);
    // Down a column west of the rock, clear of the pine's reach, then along its row.
    await walkToColumn(page, GARDEN_ROCK.x - ROCK_APPROACH);
    await walkTo(page, GARDEN_ROCK.y, 'right', GARDEN_ROCK.key);
    expect((await hook(page)).prompt).toBe('E: Take Rock');
    expect((await hook(page)).inventory.rock).toBe(0);

    await interact(page);
    await page.waitForFunction(() => window.__bonsai?.inventory.rock === 1);
    const h = await hook(page);
    expect([h.toast, h.near, h.world3d?.gardenRock]).toEqual(['Found a rock', '', false]);
    expect(h.world3d?.hotspots.map((s) => s.id)).not.toContain(GARDEN_ROCK.key);
    expect(errors).toEqual([]);
  });
});

/** The Inventory panel's Japanese Maple seed count, opened from the menu and closed again. */
async function mapleSeeds(page: Page): Promise<number | undefined> {
  await openMenu(page);
  await tapControl(page, 'menu-inventory');
  await page.waitForFunction(() => window.__bonsai?.panel === 'inventory');
  const seeds = (await hook(page)).inventorySections?.find((s) => s.title === 'Seeds');
  await tapControl(page, 'panel-close');
  await page.waitForFunction(() => window.__bonsai?.panel === '');
  return seeds?.entries.find((e) => e.label === 'Japanese Maple')?.count;
}
