import { serializeState } from '../src/sim/save';
import { createNewGameState } from '../src/sim/state';
import {
  bootWorld,
  collectErrors,
  continueGame,
  expect,
  holdUntilNear,
  hook,
  interact,
  pickUpTree,
  placeTree,
  saveGame,
  test,
  toTitle,
  walkTo,
} from './drive';
import { shedToLounge, throughDoor, toLoungePedestal } from './rooms';

/** A version-3 save, before the shed's pedestals moved, with Granny's juniper on the shed's shed_main. */
function v3SaveOnShedMain(): string {
  const state = createNewGameState();
  const [starter] = state.trees;
  if (!starter) throw new Error('no starter');
  starter.location = 'displayed:shed_main';
  const v4 = JSON.parse(serializeState(state, new Date(2026, 10, 11, 0, 0))) as object;
  return JSON.stringify({ ...v4, version: 3 });
}

test.describe('the lounge', () => {
  test("a version-3 save's tree on the shed pedestal loads on the lounge's mantel", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.evaluate((text) => {
      localStorage.setItem('bonsai.save.1', text);
    }, v3SaveOnShedMain());
    await toTitle(page);
    await continueGame(page);
    await page.waitForFunction(
      () => window.__bonsai?.ready === true && window.__bonsai.scene === 'world',
    );
    const h = await hook(page);
    expect(h.room).toBe('shed');
    expect(h.treeLocations).toEqual([
      { id: 0, name: "Granny's", location: 'displayed:lounge_mantel' },
    ]);
    // Drawn on the lounge's pedestal: it offers the tree itself.
    await shedToLounge(page);
    await toLoungePedestal(page, 1);
    await interact(page);
    await page.waitForFunction(() => window.__bonsai?.panel === 'tree:0');
    expect(errors).toEqual([]);
  });
});
