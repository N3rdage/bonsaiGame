import { bootWorld, collectErrors, expect, hook, openPlanting, tapControl, test } from './drive';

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
    expect(h.treeLocations).toEqual([
      { id: 0, name: "Granny's", location: 'shed' },
      { id: 1, name: 'New Japanese Maple', location: 'shed' },
    ]);
    expect(h.inventory).toEqual({ ...before, pot: (before.pot ?? NaN) - 1, seed_maple: 0 });
    expect(errors).toEqual([]);
  });
});
