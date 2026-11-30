import type { Page } from '@playwright/test';
import { serializeState } from '../src/sim/save';
import { DAYS_PER_SEASON, SEASONS, seasonForDay, seasonWaterMultiplier } from '../src/sim/seasons';
import { getSpecies } from '../src/sim/species';
import { createNewGameState } from '../src/sim/state';
import { TUTORIAL_DONE } from '../src/sim/tutorial';
import {
  bootWorld,
  closePanel,
  collectErrors,
  continueGame,
  expect,
  hook,
  interact,
  openInspector,
  openMenu,
  openSettingsFromMenu,
  skipTutorial,
  tapControl,
  test,
  toTitle,
  walkTo,
} from './drive';
import { gardenToShed, throughDoor } from './rooms';

// Shed door (240, 216), in the bottom wall, to the garden at (80, 274); the
// garden's door (80, 248), in the shed's south face, back to the shed at
// (240, 190). Source plants along the south fence on the row y 472: juniper
// x 80, maple 112, pine 144; a walk along the row y 469 has each in reach
// from either side. The side gate (432, 8) tops the passage, to the front
// garden (rooms.ts, front.spec.ts).

/** The row the walks to the source plants take, 3 px above the plants' centres. */
const BED_ROW = 469;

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
    expect([h.room, h.player.x, h.player.y, h.player.facing]).toEqual(['garden', 80, 274, 'down']);
    expect(h.near).toBe('');

    await gardenToShed(page);
    h = await hook(page);
    expect([h.room, h.player.x, h.player.y]).toEqual(['shed', 240, 190]);
    // Landed on the floor above the shed door, just out of its reach; a step down reaches it.
    expect(h.near).toBe('');
    await walkTo(page, 200, 'left', 'door');
    expect(h.treeLocations).toEqual([{ id: 0, name: "Granny's", location: 'shed' }]);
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
