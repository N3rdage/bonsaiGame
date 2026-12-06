import type { Page } from '@playwright/test';
import {
  type Arrow,
  closeViewer,
  hook,
  interact,
  openMenu,
  tapControl,
  test,
  waitFor,
} from './drive';

// The playthrough's exploratory tail: a short run of random actions from the
// state the playthrough reached, drawn from a seeded generator so a failure
// replays exactly. Every action ends with nothing open, so the next one starts
// from the world; what it asserts is left to its caller (no page error, no
// console error, and the game still saves and comes back).

/** The seed for this run: `PLAYTHROUGH_SEED` when set (to replay a failure), else a fresh one. */
export function exploreSeed(): number {
  const fixed = Number(process.env.PLAYTHROUGH_SEED);
  return Number.isInteger(fixed) && fixed > 0 ? fixed : Math.floor(Math.random() * 2 ** 31) + 1;
}

/** mulberry32: a small, well-mixed 32-bit generator, returning floats in [0, 1). */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The arrows' legacy keyCodes, which Phaser keys on. */
const KEY_CODES: Record<Arrow, number> = {
  ArrowUp: 38,
  ArrowDown: 40,
  ArrowLeft: 37,
  ArrowRight: 39,
};
const ARROWS = Object.keys(KEY_CODES) as Arrow[];

/**
 * Holds `arrow` for `steps` world steps, or until the room changes, all in the
 * page as drive.ts's walks do, so a slow runner walks as far as a fast one.
 * A wall in the way just holds the player there.
 */
async function holdFor(page: Page, arrow: Arrow, steps: number): Promise<void> {
  await page.evaluate(
    ({ arrow: key, keyCode, steps: n }) =>
      new Promise<void>((resolve) => {
        const send = (type: 'keydown' | 'keyup'): void => {
          // KeyboardEventInit's keyCode is deprecated; Phaser keys on it, so it goes on the event.
          const event = new KeyboardEvent(type, { key, code: key, bubbles: true });
          Object.defineProperty(event, 'keyCode', { value: keyCode });
          window.dispatchEvent(event);
        };
        const start = window.__bonsai?.frames ?? 0;
        const room = window.__bonsai?.room;
        send('keydown');
        const tick = (): void => {
          const h = window.__bonsai;
          if (h && (h.frames - start >= n || h.room !== room)) {
            send('keyup');
            resolve();
          } else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    { arrow, keyCode: KEY_CODES[arrow], steps },
  );
}

/** Waits for `n` world steps, so whatever a tap set going has been drawn and published. */
async function settle(page: Page, n = 5): Promise<void> {
  const start = (await hook(page)).frames;
  await waitFor(
    page,
    `${String(n)} world steps`,
    (s) => (window.__bonsai?.frames ?? 0) >= s,
    start + n,
  );
}

/**
 * Closes whatever is open, the way a player would: the viewer by its exit, the
 * HUD menu by its button, any modal panel by its Close. Fails, naming the
 * panel, if something is open with no way out.
 */
async function closeAll(page: Page): Promise<void> {
  let h = await hook(page);
  if (h.viewer?.open === true) {
    await closeViewer(page);
    await waitFor(page, 'the viewer to close', () => window.__bonsai?.viewer?.open === false);
    h = await hook(page);
  }
  for (let tries = 0; h.panel !== '' && tries < 3; tries++) {
    const ids = h.controls.map((c) => c.id);
    if (h.panel === 'menu') await tapControl(page, 'menu');
    else if (ids.includes('panel-close')) await tapControl(page, 'panel-close');
    else throw new Error(`the panel '${h.panel}' is open with no Close: [${ids.join(', ')}]`);
    await waitFor(
      page,
      `the '${h.panel}' panel to close`,
      (p) => window.__bonsai?.panel !== p,
      h.panel,
    );
    h = await hook(page);
  }
  if (h.panel !== '') throw new Error(`the panel '${h.panel}' would not close`);
}

interface Action {
  readonly label: string;
  readonly run: () => Promise<void>;
}

/** One random action from where the player is: a walk, a panel opened and closed, or an interaction with what is in reach. */
async function pickAction(page: Page, random: () => number): Promise<Action> {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)] as T;
  const menuRow = (row: string, label: string): Action => ({
    label: `open ${label} from the menu and close it`,
    run: async () => {
      await openMenu(page);
      await tapControl(page, row);
      await waitFor(page, 'the menu to close', () => window.__bonsai?.panel !== 'menu');
      await closeAll(page);
    },
  });
  const arrow = pick(ARROWS);
  const steps = 10 + Math.floor(random() * 70);
  const walk: Action = {
    label: `walk ${arrow.slice(5).toLowerCase()} for ${String(steps)} steps`,
    run: () => holdFor(page, arrow, steps),
  };
  // Walks are drawn three times as often as each panel: they take a few seconds
  // where a tap takes about five on software GL, and they bring things into reach.
  const choices: Action[] = [
    walk,
    walk,
    walk,
    menuRow('menu-inventory', 'the inventory'),
    menuRow('menu-settings', 'Settings'),
    {
      label: "open Granny's notebook and close it",
      run: async () => {
        await tapControl(page, 'notebook');
        await waitFor(page, "the 'notebook' panel", () => window.__bonsai?.panel === 'notebook');
        await closeAll(page);
      },
    },
  ];
  const { near } = await hook(page);
  if (near !== '') {
    const interaction: Action = {
      label: `interact with ${near}, and close what it opens`,
      run: async () => {
        await interact(page);
        await settle(page);
        await closeAll(page);
      },
    };
    // In reach of something, a player tries it as often as they walk on.
    choices.push(interaction, interaction, interaction);
  }
  return pick(choices);
}

/** Takes `count` random actions drawn from `seed`, each a named step, and leaves nothing open. */
export async function explore(page: Page, seed: number, count: number): Promise<void> {
  const random = generator(seed);
  for (let i = 1; i <= count; i++) {
    const action = await pickAction(page, random);
    await test.step(`${String(i)}. ${action.label}`, action.run);
  }
  await closeAll(page);
}
