import type { Page } from '@playwright/test';
import { WAKE_SPOT } from '../src/world/bedroomRoom';
import { menuPanel } from '../src/world/menu';
import { cssPerLogical, uiMetrics } from '../src/world/uiScale';
import {
  bootWorld,
  closeViewer,
  collectErrors,
  dragLogical,
  expect,
  hook,
  loadGame,
  openMenu,
  openViewer,
  saveGame,
  skipTutorial,
  sleepOneNight,
  tapControl,
  test,
} from './drive';

// The menu by tap is what these tests test, so it is tapped on every project.

const ids = (h: BonsaiTestHook): string[] => h.controls.map((c) => c.id);
/** Waits two animation frames, so a key just pressed has reached the scene. */
async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

test.describe('world menu', () => {
  test('Load on an empty slot opens the slot picker and stays in the world', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openMenu(page);
    await tapControl(page, 'menu-load');
    await page.waitForFunction(() => window.__bonsai?.panel === 'slots');
    const h = await hook(page);
    expect(h.scene).toBe('world');
    expect(ids(h)).toEqual(['panel-close']);
    expect(errors).toEqual([]);
  });

  test('Escape and a press outside close the panel without leaving or walking', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openMenu(page);
    // A key test: keydown-ESC closes the panel.
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__bonsai?.panel === '');
    expect((await hook(page)).scene).toBe('world');

    // A press outside the panel closes it and starts no joystick, so the drag
    // that follows (well past the 4 px dead zone) walks nobody.
    await openMenu(page);
    const before = (await hook(page)).world3d?.player;
    expect(before).toBeTruthy();
    await dragLogical(page, 240, 135, 60);
    await page.waitForFunction(() => window.__bonsai?.panel === '');
    const h = await hook(page);
    expect(h.scene).toBe('world');
    expect(h.world3d?.player).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('one Escape closes the panel even when Phaser replays its queue', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openMenu(page);
    // Phaser keeps key events queued until the next frame and replays the queue
    // on every new one. With an older event still queued, Escape's keyup within
    // the same frame replays its keydown, which must not reach the title.
    await page.evaluate(() => {
      const send = (type: string, key: string, code: string, keyCode: number): void => {
        const event = new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true });
        Object.defineProperty(event, 'keyCode', { get: () => keyCode });
        window.dispatchEvent(event);
      };
      send('keyup', 'e', 'KeyE', 69);
      send('keydown', 'Escape', 'Escape', 27);
      send('keyup', 'Escape', 'Escape', 27);
    });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        }),
    );
    const h = await hook(page);
    expect(h.scene).toBe('world');
    expect(h.panel).toBe('');
    expect(errors).toEqual([]);
  });

  test('a press on the panel neither closes it nor walks', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openMenu(page);
    const before = (await hook(page)).world3d?.player;
    expect(before).toBeTruthy();
    // Inside the panel's background, above its first row (menuPanel() and
    // menuItems() in src/world/menu.ts at this screen's UI metrics: on the
    // desktop the panel starts at y 16, Inventory at 35; on the phone at 34, its
    // first row's tap target 6 px under the Menu button's).
    const box = await page.locator('#game canvas').boundingBox();
    if (!box) throw new Error('no canvas');
    const ui = uiMetrics(
      cssPerLogical(box.width, box.height),
      test.info().project.use.hasTouch === true,
    );
    const panel = menuPanel(
      { carrying: false, placeable: false, placing: false, escapeReaches: true },
      ui,
    );
    const x = panel.x + panel.w - 6;
    const y = panel.y + 2;
    await dragLogical(page, x, y, 60);
    const h = await hook(page);
    expect(h.panel).toBe('menu');
    expect(h.world3d?.player).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('Sleep is not offered and Z does nothing under a modal or the viewer', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    const day = (await hook(page)).day;
    await openMenu(page);
    await tapControl(page, 'menu-inventory');
    await page.waitForFunction(() => window.__bonsai?.panel === 'inventory');
    await page.keyboard.press('z');
    await nextFrames(page);
    let h = await hook(page);
    expect(ids(h)).not.toContain('menu-sleep');
    expect(ids(h)).not.toContain('menu-sleep-week');
    expect(h.day).toBe(day);
    await tapControl(page, 'panel-close');
    await page.waitForFunction(() => window.__bonsai?.panel === '');

    await openViewer(page);
    await page.waitForFunction(() => window.__bonsai?.viewer?.open === true);
    await page.keyboard.press('z');
    await nextFrames(page);
    h = await hook(page);
    expect(ids(h)).not.toContain('menu-sleep');
    expect(h.day).toBe(day);
    expect(errors).toEqual([]);
  });

  test('Sleep fades out, wakes the player in the bedroom beside the bed and fades in', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await skipTutorial(page, true);
    const day = (await hook(page)).day;
    await sleepOneNight(page);
    await page.waitForFunction(() => window.__bonsai?.fade != null);
    await page.waitForFunction(
      () => window.__bonsai?.fade === null && window.__bonsai.room === 'bedroom',
      undefined,
      { timeout: 30_000 },
    );
    const h = await hook(page);
    expect(h.day).toBe(day + 1);
    expect(h.playerRoomPx).toEqual({ x: WAKE_SPOT.x, y: WAKE_SPOT.y });
    expect(h.timeOfDay).toBeLessThan(0.01);
    expect(errors).toEqual([]);
  });

  test('a save made in the bedroom loads there, at the wake spot', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await skipTutorial(page, true);
    await sleepOneNight(page);
    await page.waitForFunction(
      () => window.__bonsai?.fade === null && window.__bonsai.room === 'bedroom',
      undefined,
      { timeout: 30_000 },
    );
    await saveGame(page);
    await page.waitForFunction(() => window.__bonsai?.toast.startsWith('Saved to slot') === true);
    // Off the wake spot, so the load is seen to put the player back on it.
    await page.keyboard.down('ArrowDown');
    await page.waitForFunction(({ x, y }) => {
      const p = window.__bonsai?.playerRoomPx;
      return p !== undefined && (p.x !== x || p.y !== y);
    }, WAKE_SPOT);
    await page.keyboard.up('ArrowDown');
    await loadGame(page);
    await page.waitForFunction(({ x, y }) => {
      const h = window.__bonsai;
      return (
        h?.ready === true &&
        h.room === 'bedroom' &&
        h.playerRoomPx?.x === x &&
        h.playerRoomPx.y === y
      );
    }, WAKE_SPOT);
    expect(errors).toEqual([]);
  });

  test('opening the viewer closes the panel and hides the controls', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openMenu(page);
    await openViewer(page);
    await page.waitForFunction(() => window.__bonsai?.viewer?.open === true);
    let h = await hook(page);
    expect(h.panel).toBe('');
    expect(h.controls).toEqual([]);

    await closeViewer(page);
    await page.waitForFunction(() => window.__bonsai?.viewer?.open === false);
    await page.waitForFunction(() =>
      (window.__bonsai?.controls ?? []).some((c) => c.id === 'menu'),
    );
    h = await hook(page);
    expect(h.scene).toBe('world');
    expect(h.panel).toBe('');
    expect(errors).toEqual([]);
  });
});
