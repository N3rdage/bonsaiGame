import type { Page } from '@playwright/test';
import { serializeState } from '../src/sim/save';
import { createNewGameState } from '../src/sim/state';
import { CARRIED, setLocation } from '../src/sim/tree';
import { collectErrors, continueGame, expect, hook, startPlacing, test, toTitle } from './drive';
import { gardenToGreenhouse, shedToGarden } from './rooms';

// Placing furniture under its ghost, and displaying a tree on it, is a step of
// the playthrough; this is the keyboard's way out of placement mode.

/** Continues a version-6 save with a pedestal and a floor shelf in the inventory, nothing placed, Granny's juniper carried. */
async function seedAndContinue(page: Page): Promise<void> {
  const state = createNewGameState();
  state.inventory.pedestal = 1;
  state.inventory.floor_shelf = 1;
  state.placed = [];
  state.nextPlacedId = 0;
  const [starter] = state.trees;
  if (!starter) throw new Error('no starter');
  setLocation(state, starter, CARRIED);
  await page.goto('/');
  await page.evaluate(
    (text) => {
      localStorage.setItem('bonsai.save.1', text);
    },
    serializeState(state, new Date(2026, 10, 12, 0, 0)),
  );
  await toTitle(page);
  await continueGame(page);
  await page.waitForFunction(
    () => window.__bonsai?.ready === true && window.__bonsai.scene === 'world',
  );
}

test.describe('placement mode', () => {
  test('Q leaves placement mode', async ({ page }) => {
    const errors = collectErrors(page);
    await seedAndContinue(page);
    await shedToGarden(page);
    await gardenToGreenhouse(page);
    await startPlacing(page);
    await page.keyboard.press('q');
    await page.waitForFunction(() => window.__bonsai?.placing === undefined);
    expect((await hook(page)).scene).toBe('world');
    expect(errors).toEqual([]);
  });
});
