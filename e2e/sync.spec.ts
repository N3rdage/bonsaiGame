import { serializeState } from '../src/sim/save';
import { createNewGameState } from '../src/sim/state';
import { collectErrors, expect, hook, openLoadPicker, tapControl, test, toTitle } from './drive';

/** Slot 1 as both sides left it: each moved since the recorded sync, so they conflict. */
function save(day: number, at: string, revision: number): string {
  return serializeState({ ...createNewGameState(), day }, new Date(at), revision);
}
const LOCAL = save(4, '2026-12-20T09:00:00Z', 3);
const CLOUD = save(9, '2026-12-21T08:00:00Z', 7);
const CLOUD_REVISION = 5;
const RECORD = JSON.stringify({ localRevision: 1, cloudRevision: 2 });

/** Where a run's screenshots go, kept out of git by never being added. */
const SCREENS = 'e2e-screens';

// Playwright's routes do not see requests a service worker has taken over.
test.use({ serviceWorkers: 'block' });

test('a syncer settles a conflict on Load Game by keeping the cloud copy', async ({ page }) => {
  const errors = collectErrors(page);
  const puts: string[] = [];
  await page.route('**/.auth/me', (route) =>
    route.fulfill({
      json: {
        clientPrincipal: {
          userRoles: ['anonymous', 'authenticated', 'syncer'],
          userDetails: 'tester',
        },
      },
    }),
  );
  await page.route('**/api/saves/*', (route) => {
    const request = route.request();
    if (request.method() !== 'GET') {
      puts.push(request.url());
      return route.fulfill({ status: 500 });
    }
    if (request.url().endsWith('/api/saves/1')) {
      return route.fulfill({ json: { text: CLOUD, revision: CLOUD_REVISION } });
    }
    return route.fulfill({ status: 404 });
  });

  await toTitle(page);
  await page.evaluate(
    ({ text, record }) => {
      localStorage.clear();
      localStorage.setItem('bonsai.save.1', text);
      localStorage.setItem('bonsai.sync.1', record);
    },
    { text: LOCAL, record: RECORD },
  );
  await toTitle(page);
  await page.waitForFunction(() => window.__bonsai?.sync?.syncer === true);
  await openLoadPicker(page);
  await page.waitForFunction(() => window.__bonsai?.sync?.slots[0] === 'conflict');
  await page.waitForFunction(() => window.__bonsai?.sync?.slots.every((s) => s !== 'waiting'));
  expect((await hook(page)).controls.map((c) => c.id)).toContain('sync');
  await page.screenshot({ path: `${SCREENS}/sync-load-picker.png` });

  await tapControl(page, 'slot-1');
  await page.waitForFunction(() => window.__bonsai?.sync?.conflict === true);
  expect((await hook(page)).scene).toBe('title');
  await page.screenshot({ path: `${SCREENS}/sync-conflict.png` });

  await tapControl(page, 'keep-cloud');
  await page.waitForFunction(() => window.__bonsai?.sync?.slots[0] === 'synced');
  const h = await hook(page);
  expect(h.sync?.conflict).toBe(false);
  expect(h.slots.find((s) => s.slot === 1)?.day).toBe(9);
  expect(await page.evaluate(() => localStorage.getItem('bonsai.save.1'))).toBe(CLOUD);
  expect(puts).toEqual([]);
  // The empty slots' 404s are the API's answer for "no cloud copy", which the browser logs.
  expect(errors.filter((e) => !e.includes('404'))).toEqual([]);
});
