import { defineConfig, devices } from '@playwright/test';
import type { RouteOptions } from './e2e/drive';

// Samsung Galaxy S22 Ultra (SM-S908B) in Chrome at its default FHD+ display
// mode: 1080 x 2316 device px at a scale factor of 2.8125, about 384 x 824 CSS
// px. WQHD+ (about 480 x 1029 at 3.0) is not modelled. Built on Pixel 7 so the
// other mobile emulation flags (isMobile, hasTouch) stay consistent; the user
// agent is Pixel 7's Chrome Mobile string with the S22 Ultra's model number.
function s22Ultra(width: number, height: number) {
  const pixel7 = devices['Pixel 7'];
  return {
    ...pixel7,
    viewport: { width, height },
    deviceScaleFactor: 2.8125,
    userAgent: pixel7.userAgent.replace('Pixel 7', 'SM-S908B'),
  };
}

// E2E_PORT moves the preview server off 4173 when that port is held.
const port = Number(process.env.E2E_PORT ?? 4173);
if (!Number.isInteger(port) || port <= 0) {
  throw new Error(`E2E_PORT must be a positive integer, got "${process.env.E2E_PORT ?? ''}"`);
}

// E2E_BASE_URL points a run at a site that is already being served: the release workflow
// sets it to the staging deployment, so its quick checks go through the real host. With it
// set, no preview server is started here, E2E_PORT is not used, and every test is recorded
// on video, so a release can be watched afterwards.
const external = process.env.E2E_BASE_URL;
const served = external !== undefined && external !== '';
const baseURL = served ? external : `http://localhost:${String(port)}`;

// E2E_GPU=1 launches the full Chromium build with its GPU switched on, for a machine that
// has a graphics chip (the nightly run-through's macOS runner). Without it the headless
// browser draws the 3D world in software, many times slower and at an uneven frame rate.
const gpu = process.env.E2E_GPU === '1';

// The long run-through of the whole game, in its own project (see `projects`).
const PARITY = /parity\.spec\.ts$/;
// The rotate prompt's tests, the only ones a phone held in portrait can run.
const ORIENTATION = /orientation\.spec\.ts$/;

// Runs against the production build so what is tested is what gets deployed: locally the
// build in `dist/` behind a preview server (`npm run build && npm run test:e2e`), in the
// release workflow the same build as staging serves it.
export default defineConfig<RouteOptions>({
  testDir: './e2e',
  fullyParallel: true,
  // Time limits here are hang guards, not performance budgets: the tests assert
  // state and pixels, and a tighter limit only makes them flakier. Each is set
  // several times above the slowest honest CI run (walks are frame-paced, so a
  // starved runner stretches a long test), and no test sets its own; the
  // run-through's project has a longer one, since it is one game played as a
  // single test that takes minutes on an honest run. Two waits
  // inside tests do: the sleep test's 100 s poll for the night's toast to clear
  // (e2e/world3d.spec.ts), and throughDoor's 500 ms look for a walk that already
  // took the door (WALK_THROUGH_MS, e2e/rooms.ts). A walk that cannot arrive
  // does not wait for this limit: walkTo (e2e/drive.ts) fails fast, by its own
  // stall detection, with where the player stopped.
  timeout: 600_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  expect: {
    // A hang guard for expect and expect.poll (see `timeout`).
    timeout: 60_000,
  },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: served ? 'on' : 'off',
    ...(gpu
      ? {
          channel: 'chromium',
          launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] },
        }
      : {}),
  },
  ...(served
    ? {}
    : {
        webServer: {
          // Vite takes the last --port, so this overrides the script's 4173 and keeps --strictPort.
          command: `npm run preview -- --port ${String(port)}`,
          url: `http://localhost:${String(port)}`,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
        },
      }),
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: PARITY },
    // Pixel 7 and the S22 in portrait are phones held upright: the rotate prompt covers the game, so only its tests run.
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: ORIENTATION },
    // tapRoute: every action by touch through its control (e2e/drive.ts).
    {
      name: 's22-portrait',
      use: { ...s22Ultra(384, 824), tapRoute: true },
      testMatch: ORIENTATION,
    },
    { name: 's22-landscape', use: { ...s22Ultra(824, 384), tapRoute: true }, testIgnore: PARITY },
    // The run-through, one game in one long test, in two formats: by touch on
    // the phone in landscape, and by keyboard and mouse in desktop Chrome at
    // 1280 x 720. Each runs after the four projects above have finished: run
    // beside them its 3D render on software GL starves the other worker's walks
    // past their timeouts. The nightly run plays every `-parity` project.
    {
      name: 's22-landscape-parity',
      use: { ...s22Ultra(824, 384), tapRoute: true },
      testMatch: PARITY,
      timeout: 1_200_000,
      dependencies: ['chromium', 'mobile', 's22-portrait', 's22-landscape'],
    },
    {
      name: 'desktop-parity',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } },
      testMatch: PARITY,
      timeout: 1_200_000,
      dependencies: ['chromium', 'mobile', 's22-portrait', 's22-landscape'],
    },
  ],
});
