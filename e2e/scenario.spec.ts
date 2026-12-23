import { expect, test } from './drive';

test('?scenario=garden-dusk starts in the back garden, lit by the dusk', async ({ page }) => {
  await page.goto('/?scenario=garden-dusk');
  await page.waitForFunction(() => window.__bonsai?.scene === 'world');
  await page.waitForFunction(() => window.__bonsai?.world3d?.roomLight != null);
  const hook = await page.evaluate(() => window.__bonsai);
  expect(hook?.scenario).toBe('garden-dusk');
  expect(hook?.season).toBe('autumn');
  const sun = hook?.world3d?.roomLight?.sun ?? [1, 1, 1];
  expect(sun[0]).toBeLessThan(0.2);
});

test('?scenario= boots a seeded world without touching saved games', async ({ page }) => {
  await page.goto('/?scenario=juniper-repot-cutting');
  await page.waitForFunction(() => window.__bonsai?.scene === 'world');
  const hook = await page.evaluate(() => window.__bonsai);
  expect(hook?.scenario).toBe('juniper-repot-cutting');
  expect(hook?.season).toBe('spring');
  expect(hook?.inventory.cutting_juniper).toBeGreaterThanOrEqual(1);
  const saveKeys = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith('bonsai.save.')),
  );
  expect(saveKeys).toEqual([]);
});
