import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import {
  bootWorld,
  closeViewer,
  collectErrors,
  continueGame,
  expect,
  hook,
  inspectorAction,
  openInspector,
  openViewer,
  test,
  toTitle,
  walkTo,
} from './drive';
import { shedToLounge, toLoungePedestal } from './rooms';

interface FixtureTree {
  name: string;
  vitality: number;
  location: string;
  branches: unknown[];
}

function fixture(name: string): { text: string; trees: FixtureTree[] } {
  const text = readFileSync(
    path.join(import.meta.dirname, '../src/sim/__fixtures__', name),
    'utf8',
  );
  return { text, trees: (JSON.parse(text.replace(/\0+$/, '')) as { trees: FixtureTree[] }).trees };
}

const ids = (h: BonsaiTestHook): string[] => h.controls.map((c) => c.id);
const BUTTONS = ['panel-water', 'panel-fertilise', 'panel-skip', 'panel-pickup', 'panel-view'];
/** The second row on a tree whose repot is refused (a new game's starter is on cooldown). */
const SUB = ['panel-rename', 'panel-style', 'panel-sell'];

/** Writes a prototype save to slot 1 and continues it. */
async function continueSave(page: Page, text: string): Promise<void> {
  await page.goto('/');
  await page.evaluate((save) => {
    localStorage.setItem('bonsai.save.1', save);
  }, text);
  await toTitle(page);
  await continueGame(page);
  await page.waitForFunction(() => window.__bonsai?.scene === 'world');
}

test.describe('tree inspector', () => {
  test('greys Skip below its cost and Fertilise once the fertiliser is gone', async ({ page }) => {
    const errors = collectErrors(page);
    // Day 730, autumn (the juniper still grows), 3 fertiliser: less than Skip's 4.
    const save = fixture('prototype-save-v1-day730.json');
    await continueSave(page, save.text);
    // The prototype's shed_main tree now stands on the lounge's mantel.
    const main = save.trees.findIndex((t) => t.location === 'displayed:shed_main');
    await shedToLounge(page);
    await toLoungePedestal(page, 1);
    await openInspector(page);
    let h = await hook(page);
    expect(h.panel).toBe(`tree:${String(h.treeLocations[main]?.id)}`);
    expect(h.inventory.fertilizer).toBe(3);
    expect(ids(h)).toContain('panel-fertilise');
    expect(ids(h)).not.toContain('panel-skip');

    for (const left of [2, 1, 0]) {
      await inspectorAction(page, 'fertilise');
      await page.waitForFunction((n) => window.__bonsai?.inventory.fertilizer === n, left);
    }
    h = await hook(page);
    expect(h.inspected?.fertilizedUntilDay).toBe(h.day + 7);
    expect(ids(h)).toEqual(['panel-water', 'panel-pickup', 'panel-view', ...SUB, 'panel-close']);
    expect(errors).toEqual([]);
  });
});
