import { readFileSync } from 'node:fs';
import path from 'node:path';
import { TUTORIAL_WATER, tutorialStepLabel } from '../src/sim/tutorial';
import {
  bootWorld,
  collectErrors,
  continueGame,
  expect,
  hook,
  openNotebook,
  skipTutorial,
  tapControl,
  test,
  toTitle,
  turnNotebookPage,
} from './drive';

const ids = (h: BonsaiTestHook): string[] => h.controls.map((c) => c.id);

/** A real GameMaker save with the tutorial done (`tutorial_step` -1). */
const PROTOTYPE_SAVE = readFileSync(
  path.join(import.meta.dirname, '../src/sim/__fixtures__/prototype-save-v1-day14.json'),
  'utf8',
);

test.describe('tutorial', () => {
  test('Skip then Cancel keeps the step; Skip then Skip ends the tutorial', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await skipTutorial(page, false);
    let h = await hook(page);
    expect([h.tutorialStep, h.tutorialLabel]).toEqual([0, tutorialStepLabel(TUTORIAL_WATER)]);

    await skipTutorial(page, true);
    h = await hook(page);
    expect([h.tutorialStep, h.tutorialLabel]).toEqual([-1, '']);
    expect(ids(h)).toEqual(['view', 'notebook', 'menu']);
    await openNotebook(page);
    expect((await hook(page)).notebook).toEqual({
      indicator: 'Page 6 / 49',
      title: 'All caught up',
      badge: '',
      section: 'tutorial',
    });
    expect(errors).toEqual([]);
  });

  test('a contents row in the notebook jumps to its section', async ({ page }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openNotebook(page);
    expect((await hook(page)).notebook?.section).toBe('tutorial');
    await tapControl(page, 'panel-contents');
    await page.waitForFunction(() => window.__bonsai?.notebook?.section === 'contents');
    await tapControl(page, 'notebook-section-numbers');
    await page.waitForFunction(() => window.__bonsai?.notebook?.section === 'numbers');
    expect((await hook(page)).notebook?.title).toBe("A tree's numbers: Vitality");
    expect(errors).toEqual([]);
  });

  test('a prototype save with the tutorial done shows no corner panel and opens on the finale', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.evaluate((save) => {
      localStorage.setItem('bonsai.save.1', save);
    }, PROTOTYPE_SAVE);
    await toTitle(page);
    await continueGame(page);
    await page.waitForFunction(() => window.__bonsai?.scene === 'world');
    let h = await hook(page);
    expect([h.tutorialStep, h.tutorialLabel]).toEqual([-1, '']);
    expect(ids(h)).not.toContain('tutorial-skip');

    await openNotebook(page);
    h = await hook(page);
    expect(h.notebook?.indicator).toBe('Page 6 / 49');
    expect(h.notebook?.title).toBe('All caught up');
    expect(ids(h)).toEqual(['panel-prev', 'panel-next', 'panel-contents', 'panel-close']);
    await turnNotebookPage(page, 'panel-prev');
    expect((await hook(page)).notebook?.badge).toBe('done');
    await turnNotebookPage(page, 'panel-next');
    await turnNotebookPage(page, 'panel-next');
    expect((await hook(page)).notebook).toEqual({
      indicator: 'Page 7 / 49',
      title: 'Seasons',
      badge: '',
      section: 'seasons',
    });
    expect(errors).toEqual([]);
  });

  test("a style's example page draws its tree in 3D, which spins and zooms and leaves the page alone", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openNotebook(page);
    await tapControl(page, 'panel-contents');
    await page.waitForFunction(() => window.__bonsai?.notebook?.section === 'contents');
    await tapControl(page, 'notebook-section-styles');
    await page.waitForFunction(() => window.__bonsai?.notebook?.section === 'styles');
    await turnNotebookPage(page, 'panel-next');
    await page.waitForFunction(() => (window.__bonsai?.notebook?.preview?.renders ?? 0) > 0);
    const preview = async () => (await hook(page)).notebook?.preview;
    const first = await preview();
    expect(first?.yaw).toBe(45);

    const rect = await page.locator('#viewer').boundingBox();
    if (!rect) throw new Error('the preview canvas is not shown');
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 60, cy, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction(
      (yaw) => window.__bonsai?.notebook?.preview?.yaw !== yaw,
      first?.yaw,
    );

    const before = await preview();
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', xs: number[]) => {
      await cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: xs.map((x, id) => ({ id, x: cx + x, y: cy })),
      });
    };
    await touch('touchStart', [-20]);
    await touch('touchStart', [-20, 20]);
    for (const spread of [40, 80, 120]) await touch('touchMove', [-spread, spread]);
    await touch('touchEnd', []);
    await page.waitForFunction(
      (d) => window.__bonsai?.notebook?.preview?.distance !== d,
      before?.distance,
    );
    expect((await preview())?.distance).toBeLessThan(before?.distance ?? 0);

    const turned = (await preview())?.yaw;
    await page.locator('#notebook-preview-camera [data-camera="right"]').click();
    await page.waitForFunction((yaw) => window.__bonsai?.notebook?.preview?.yaw !== yaw, turned);
    const h = await hook(page);
    expect([h.panel, h.notebook?.example]).toEqual(['notebook', 0]);

    await tapControl(page, 'notebook-example-1');
    await page.waitForFunction(() => window.__bonsai?.notebook?.example === 1);
    expect((await preview())?.yaw).toBe(45);
    await tapControl(page, 'panel-contents');
    await page.waitForFunction(() => window.__bonsai?.notebook?.preview === undefined);
    await expect(page.locator('#viewer')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('a wiring example page draws its tree, and its chips stay within the same part', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await openNotebook(page);
    await tapControl(page, 'panel-contents');
    await page.waitForFunction(() => window.__bonsai?.notebook?.section === 'contents');
    await tapControl(page, 'notebook-section-wiring');
    await page.waitForFunction(() => window.__bonsai?.notebook?.section === 'wiring');
    expect((await hook(page)).notebook?.wiring).toBe('trunk');
    await turnNotebookPage(page, 'panel-next');
    await page.waitForFunction(() => (window.__bonsai?.notebook?.preview?.renders ?? 0) > 0);
    let n = (await hook(page)).notebook;
    expect([n?.section, n?.wiring, n?.example]).toEqual(['wiring', 'trunk', 0]);

    await tapControl(page, 'notebook-example-1');
    await page.waitForFunction(() => window.__bonsai?.notebook?.example === 1);
    n = (await hook(page)).notebook;
    expect([n?.wiring, n?.example]).toEqual(['trunk', 1]);
    expect((await hook(page)).panel).toBe('notebook');
    await page.waitForFunction(() => (window.__bonsai?.notebook?.preview?.renders ?? 0) > 0);
    expect(errors).toEqual([]);
  });
});
