import { expect, test } from './drive';
import { shedToGarden } from './rooms';

test('?scenario=garden-dusk lights the back garden by the dusk and the shed through its windows by the same dusk', async ({
  page,
}) => {
  await page.goto('/?scenario=garden-dusk');
  await page.waitForFunction(() => window.__bonsai?.scene === 'world');
  await page.waitForFunction(() => window.__bonsai?.world3d?.roomLight != null);
  const shed = await page.evaluate(() => window.__bonsai);
  expect(shed?.scenario).toBe('garden-dusk');
  expect(shed?.season).toBe('autumn');
  expect(shed?.room).toBe('shed');
  expect(shed?.world3d?.roomLight?.sun[0]).toBeLessThan(0.3);

  await shedToGarden(page);
  await page.waitForFunction(() => (window.__bonsai?.world3d?.roomLight?.sun[0] ?? 1) < 0.5);
  const garden = await page.evaluate(() => window.__bonsai);
  expect(garden?.room).toBe('garden');
  expect(garden?.world3d?.roomLight?.sun[0]).toBeLessThan(0.3);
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
