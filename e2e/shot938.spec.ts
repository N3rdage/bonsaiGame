import { bootWorld, openViewer, test } from './drive';

test('shot938', async ({ page }) => {
  await bootWorld(page, '/?tree=twigsWired');
  await openViewer(page);
  await page.waitForFunction(
    () =>
      window.__bonsai?.viewer?.open === true &&
      window.__bonsai.viewer.renders >= 1 &&
      window.__bonsai.viewer.foliageReady,
  );
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'pr-shots/viewer-938-before.png' });
});
