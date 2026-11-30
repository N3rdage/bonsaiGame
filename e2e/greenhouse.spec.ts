import type { Page } from '@playwright/test';
import { serializeState } from '../src/sim/save';
import { createNewGameState } from '../src/sim/state';
import { DISPLAYED_PREFIX } from '../src/sim/tree';
import {
  bootWorld,
  collectErrors,
  continueGame,
  expect,
  hook,
  openSettingsFromMenu,
  skipTutorial,
  tapControl,
  test,
  toTitle,
} from './drive';
import { gardenToGreenhouse, greenhouseToGarden, shedToGarden } from './rooms';

// The doors and landings are in rooms.ts. The greenhouse is a glass house
// standing in the back garden's lawn, 5 x 3.5 m: x 144..336 and y 64..208 with
// its walls, a 10x7-tile floor x 160..320, y 80..192, its door at (240, 200)
// in the bottom wall.

async function expectAt(page: Page, room: string, x: number, y: number): Promise<void> {
  const h = await hook(page);
  expect([h.room, h.player.x, h.player.y]).toEqual([room, x, y]);
  // Landed 26 px from the door just used, out of its reach.
  expect(h.near).toBe('');
}

test.describe('the greenhouse', () => {
  test("the garden's top fence leads into the greenhouse and its bottom door back out", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await bootWorld(page);
    await shedToGarden(page);
    await expectAt(page, 'garden', 80, 274);

    await gardenToGreenhouse(page);
    await expectAt(page, 'greenhouse', 240, 174);
    await greenhouseToGarden(page);
    await expectAt(page, 'garden', 336, 434);
    expect(errors).toEqual([]);
  });
});
