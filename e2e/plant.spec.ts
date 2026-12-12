import { serializeState } from '../src/sim/save';
import { createNewGameState } from '../src/sim/state';
import {
  bootWorld,
  collectErrors,
  continueGame,
  expect,
  hook,
  openPlanting,
  tapControl,
  test,
  toTitle,
} from './drive';

// Shed: workbench (125, 90), planting table (165, 90), door (240, 216) to the
// garden at (80, 274); garden: juniper (80, 472) straight down from there, door
// (80, 248) in the shed's south face back to (240, 190) (rooms.ts).

const ids = (h: BonsaiTestHook): string[] => h.controls.map((c) => c.id);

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
    expect(h.treeLocations.map(({ id, name, location }) => ({ id, name, location }))).toEqual([
      { id: 0, name: "Granny's", location: 'shed' },
      { id: 1, name: 'New Japanese Maple', location: 'shed' },
    ]);
    expect(h.inventory).toEqual({ ...before, pot: (before.pot ?? NaN) - 1, seed_maple: 0 });
    expect(errors).toEqual([]);
  });

  test('sows a forest of three seeds in one shared pot', async ({ page }) => {
    const errors = collectErrors(page);
    const state = createNewGameState();
    state.tutorialStep = -1;
    state.inventory.seed_maple = 3;
    state.inventory.pot = 2;
    await page.goto('/');
    await page.evaluate(
      (save) => {
        localStorage.setItem('bonsai.save.1', save);
      },
      serializeState(state, new Date(2026, 10, 11, 0, 0)),
    );
    await toTitle(page);
    await continueGame(page);
    await page.waitForFunction(() => window.__bonsai?.scene === 'world');
    await openPlanting(page);
    const before = await hook(page);

    await tapControl(page, 'panel-select-seed-maple');
    await page.waitForFunction(
      () => window.__bonsai?.controls.some((c) => c.id === 'panel-forest-count') === true,
    );
    await tapControl(page, 'panel-forest-count');
    await page.waitForFunction(
      () => window.__bonsai?.controls.some((c) => c.id === 'panel-forest-shape') === true,
    );
    await tapControl(page, 'panel-plant');
    await page.waitForFunction(() => window.__bonsai?.panel === '');
    const h = await hook(page);
    expect(h.toast).toBe('Sowed a forest of 3 Japanese Maple seeds.');
    const known = new Set(before.treeLocations.map((t) => t.id));
    const added = h.treeLocations.filter((t) => !known.has(t.id));
    expect(added).toHaveLength(3);
    expect(new Set(added.map((t) => t.potId)).size).toBe(1);
    expect(h.inventory.seed_maple).toBe(0);
    expect(errors).toEqual([]);
  });
});
