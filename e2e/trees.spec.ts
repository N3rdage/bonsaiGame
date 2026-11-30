import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import {
  bodyHalf,
  bootWorld,
  holdUntilAtMost,
  holdUntilNear,
  closePanel,
  collectErrors,
  continueGame,
  expect,
  hook,
  interact,
  openMenu,
  pickUpTree,
  putDownTree,
  tapControl,
  test,
  toTitle,
  walkTo,
} from './drive';
import { shedToLounge, toLoungePedestal } from './rooms';

/** A real prototype save: 'Starter' in the shed, 'Fancy #1' on displayed:shed_window, now the lounge's side table. */
const PROTOTYPE_SAVE = readFileSync(
  path.join(import.meta.dirname, '../src/sim/__fixtures__/prototype-save-v1-day14.json'),
  'utf8',
);

// Floor spot 0 (170, 160); the pedestals are the lounge's (rooms.ts).
const toFloorTree = (page: Page, id: number): Promise<void> =>
  walkTo(page, 160, 'left', `tree:${String(id)}`);
/** From the shed floor to the lounge's mantel, pedestal_1. */
async function toMantel(page: Page): Promise<void> {
  await shedToLounge(page);
  await toLoungePedestal(page, 1);
}

const locations = async (page: Page): Promise<string[]> =>
  (await hook(page)).treeLocations.map((t) => t.location);
const ids = (h: BonsaiTestHook): string[] => h.controls.map((c) => c.id);

test.describe('trees in the room', () => {
  test('an empty pedestal explains itself when nothing is carried', async ({ page }) => {
    await bootWorld(page);
    await toMantel(page);
    await interact(page);
    await page.waitForFunction(() => window.__bonsai?.panel === 'pedestal:lounge_mantel');
    expect(ids(await hook(page))).toEqual(['panel-close']);
  });

  test('a second pickup refuses with a toast and moves nothing', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.evaluate((text) => {
      localStorage.setItem('bonsai.save.1', text);
    }, PROTOTYPE_SAVE);
    await toTitle(page);
    await continueGame(page);
    await page.waitForFunction(() => window.__bonsai?.scene === 'world');
    const before = (await hook(page)).treeLocations;
    expect(before.map((t) => [t.name, t.location])).toEqual([
      ['Starter', 'shed'],
      ['Fancy #1', 'displayed:lounge_side_table'],
    ]);
    const [floor, shown] = before;
    if (!floor || !shown) throw new Error('fixture trees');

    await toFloorTree(page, floor.id);
    await pickUpTree(page);
    expect(await locations(page)).toEqual(['inventory', 'displayed:lounge_side_table']);

    // The imported tree stands on the lounge's side table: its pedestal offers it.
    await shedToLounge(page);
    // rooms.ts's toLoungePedestal(2) waits for x <= 106, which the 3D body (stopped by the wall
    // at x 96 + its half-extent) never reaches; the wait here adds the half-extent.
    await holdUntilAtMost(page, 'ArrowLeft', 'x', 106 + (await bodyHalf(page)));
    await holdUntilNear(page, 'ArrowUp', 'pedestal_2');
    await interact(page);
    await page.waitForFunction((id) => window.__bonsai?.panel === `tree:${String(id)}`, shown.id);
    expect(ids(await hook(page))).toContain('panel-pickup');
    await closePanel(page);
    await page.waitForFunction(() => window.__bonsai?.panel === '');

    await pickUpTree(page);
    const h = await hook(page);
    expect(h.toast).toBe('Already carrying Starter');
    expect(h.carrying).toBe('Starter');
    expect(await locations(page)).toEqual(['inventory', 'displayed:lounge_side_table']);
    expect(errors).toEqual([]);
  });

  test('Put down in the menu returns the carried tree to the floor', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openMenu(page);
    expect(ids(await hook(page))).not.toContain('menu-putdown');
    await tapControl(page, 'menu');
    await page.waitForFunction(() => window.__bonsai?.panel === '');

    await toFloorTree(page, 0);
    await pickUpTree(page);
    expect((await hook(page)).carrying).toBe("Granny's");
    await putDownTree(page);
    const h = await hook(page);
    expect(await locations(page)).toEqual(['shed']);
    expect(h.carrying).toBe('');
    // Back on floor spot 0, in reach again.
    await page.waitForFunction(() => window.__bonsai?.near === 'tree:0');
    expect(errors).toEqual([]);
  });
});
