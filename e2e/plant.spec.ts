import type { Page } from '@playwright/test';
import { serializeState } from '../src/sim/save';
import { createNewGameState } from '../src/sim/state';
import { TUTORIAL_DONE, TUTORIAL_TAKE_CUTTING } from '../src/sim/tutorial';
import type { GameState } from '../src/sim/types';
import {
  bootWorld,
  closePanel,
  collectErrors,
  continueGame,
  expect,
  hook,
  interact,
  openPlanting,
  tapControl,
  test,
  toTitle,
  walkTo,
} from './drive';
import { gardenToShed, throughDoor } from './rooms';

// Shed: workbench (125, 90), planting table (165, 90), door (240, 216) to the
// garden at (80, 274); garden: juniper (80, 472) straight down from there, door
// (80, 248) in the shed's south face back to (240, 190) (rooms.ts).

const ids = (h: BonsaiTestHook): string[] => h.controls.map((c) => c.id);

/** A new game, changed by `edit`, saved in slot 1 and continued into the shed. */
async function continueWith(page: Page, edit: (state: GameState) => void): Promise<void> {
  const state = createNewGameState();
  edit(state);
  await page.goto('/');
  await page.evaluate(
    (save) => {
      localStorage.setItem('bonsai.save.1', save);
    },
    serializeState(state, new Date()),
  );
  await toTitle(page);
  await continueGame(page);
  await page.waitForFunction(() => window.__bonsai?.scene === 'world');
}

/** A new game saved in slot 1 one step before the tutorial's Plant step, continued into the shed. */
const continueBeforePlantStep = (page: Page): Promise<void> =>
  continueWith(page, (state) => {
    state.tutorialStep = TUTORIAL_TAKE_CUTTING;
  });

test.describe('workbench and planting table', () => {
  test('a new game plants its starting maple seed in the shed', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openPlanting(page);
    let h = await hook(page);
    const before = h.inventory;
    expect([before.seed_maple, before.cutting_juniper]).toEqual([1, 0]);
    expect(ids(h)).toEqual(['panel-select-seed-juniper', 'panel-select-seed-maple', 'panel-close']);

    await tapControl(page, 'panel-select-seed-maple');
    await page.waitForFunction(
      () => window.__bonsai?.controls.some((c) => c.id === 'panel-plant') === true,
    );
    h = await hook(page);
    expect(ids(h)).toEqual(['panel-select-seed-juniper', 'panel-plant', 'panel-close']);

    await tapControl(page, 'panel-plant');
    await page.waitForFunction(() => window.__bonsai?.panel === '');
    h = await hook(page);
    expect(h.toast).toBe('Planted a Japanese Maple seed.');
    expect(h.treeLocations).toEqual([
      { id: 0, name: "Granny's", location: 'shed' },
      { id: 1, name: 'New Japanese Maple', location: 'shed' },
    ]);
    expect(h.inventory).toEqual({ ...before, pot: (before.pot ?? NaN) - 1, seed_maple: 0 });
    expect(errors).toEqual([]);
  });
});
