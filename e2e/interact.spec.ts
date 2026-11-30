import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import {
  bootWorld,
  closePanel,
  collectErrors,
  dragLogical,
  expect,
  hook,
  interact,
  loadGame,
  openPlanting,
  pickPanelSlot,
  pickSlot,
  startNewGame,
  test,
  toTitle,
  walkTo,
} from './drive';

/** A real GameMaker save (version 1) from the importer's fixtures, written as-is. */
const PROTOTYPE_SAVE = readFileSync(
  path.join(import.meta.dirname, '../src/sim/__fixtures__/prototype-save-v1-day14.json'),
  'utf8',
);
const PROTOTYPE = JSON.parse(PROTOTYPE_SAVE.replace(/\0+$/, '')) as {
  game_day: number;
  trees: { trunk: { height_cm: number } }[];
};

const ids = (h: BonsaiTestHook): string[] => h.controls.map((c) => c.id);

async function frames(page: Page, n: number): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let i = 0;
        const tick = (): void => {
          i += 1;
          if (i >= count) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    n,
  );
}

test.describe('interactables and panels', () => {
  test('Load with nothing saved opens an empty picker; Close keeps the game', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    const before = await hook(page);
    await loadGame(page);
    await page.waitForFunction(() => window.__bonsai?.panel === 'slots');
    expect(ids(await hook(page))).toEqual(['panel-close']);

    await closePanel(page);
    await page.waitForFunction(() => window.__bonsai?.panel === '');
    const h = await hook(page);
    expect(h.scene).toBe('world');
    expect(h.activeSlot).toBe(1);
    expect(h.day).toBe(0);
    expect(h.player).toEqual(before.player);
    expect(errors).toEqual([]);
  });

  test('the HUD menu is out of reach and a press outside does nothing while a panel is open', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openPlanting(page);
    const before = await hook(page);
    expect(ids(before)).not.toContain('menu');
    // A press-and-drag on the dimmed room beside the panel: no close, no joystick.
    await dragLogical(page, 10, 250, 20);
    const h = await hook(page);
    expect(h.panel).toBe('plant');
    expect(h.player).toEqual(before.player);
    expect(ids(h)).toEqual(['panel-select-seed-juniper', 'panel-select-seed-maple', 'panel-close']);
    expect(errors).toEqual([]);
  });
});
