import {
  bootWorld,
  closePanel,
  collectErrors,
  dragLogical,
  expect,
  hook,
  loadGame,
  openPlanting,
  playerPx,
  test,
} from './drive';

const ids = (h: BonsaiTestHook): string[] => h.controls.map((c) => c.id);

test.describe('interactables and panels', () => {
  test('Load with nothing saved opens an empty picker; Close keeps the game', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    const before = await playerPx(page);
    await loadGame(page);
    await page.waitForFunction(() => window.__bonsai?.panel === 'slots');
    expect(ids(await hook(page))).toEqual(['panel-close']);

    await closePanel(page);
    await page.waitForFunction(() => window.__bonsai?.panel === '');
    const h = await hook(page);
    expect(h.scene).toBe('world');
    expect(h.activeSlot).toBe(1);
    expect(h.day).toBe(0);
    expect(await playerPx(page)).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('the HUD menu is out of reach and a press outside does nothing while a panel is open', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openPlanting(page);
    const feet = await playerPx(page);
    const before = await hook(page);
    expect(ids(before)).not.toContain('menu');
    // A press-and-drag on the dimmed room beside the panel: no close, no joystick.
    await dragLogical(page, 10, 250, 20);
    const h = await hook(page);
    expect(h.panel).toBe('plant');
    expect(await playerPx(page)).toEqual(feet);
    expect(ids(h)).toEqual(['panel-select-seed-juniper', 'panel-select-seed-maple', 'panel-close']);
    expect(errors).toEqual([]);
  });
});
