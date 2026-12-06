import { bootWorld, collectErrors, expect, hook, test } from './drive';

// Opening the inventory from the menu by tap is a step of the playthrough; this
// is the keyboard shortcut and its refusal over another modal panel.

test.describe('inventory panel', () => {
  test('I toggles it, and does not open it over another modal panel', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await page.keyboard.press('i');
    await page.waitForFunction(() => window.__bonsai?.panel === 'inventory');
    await page.keyboard.press('i');
    await page.waitForFunction(() => window.__bonsai?.panel === '');

    await page.keyboard.press('j');
    await page.waitForFunction(() => window.__bonsai?.panel === 'notebook');
    await page.keyboard.press('i');
    // A key the scene ignores leaves no event to wait on; a frame's publish settles it.
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );
    expect((await hook(page)).panel).toBe('notebook');

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__bonsai?.panel === '');
    expect(errors).toEqual([]);
  });
});
