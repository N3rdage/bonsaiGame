import { expect, test } from './drive';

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
