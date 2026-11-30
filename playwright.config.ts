import path from 'node:path';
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
// sets it to the staging deployment, so its playthrough goes through the real host. With it
// set, no preview server is started here, E2E_PORT is not used, and every test is recorded
// on video, so a release can be watched afterwards.
const external = process.env.E2E_BASE_URL;
const served = external !== undefined && external !== '';
const baseURL = served ? external : `http://localhost:${String(port)}`;

// The playthrough, in its own project (see `projects`).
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
  // playthrough's project has a longer one, since it is one game played as a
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
  // Baselines are generated on Linux (as CI runs); no OS suffix keeps the path stable.
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFileName}/{arg}-{projectName}{ext}',
  expect: {
    // A hang guard for expect, expect.poll and toHaveScreenshot (see `timeout`).
    timeout: 60_000,
    toHaveScreenshot: {
      // A pixel count, not a ratio: a ratio scales with the viewport, and 0.005
      // of 1280x720 (4,608 px) let a young tree's whole foliage vanish unseen.
      // Measured (agentic-gaming#23): a still viewer frame matches its baseline
      // with 0 pixels changed run to run; the smallest real loss, the wire coil
      // on s22-landscape, changes 48. A capture that would animate on purpose
      // (the weather particles) turns the animation off first rather than
      // loosening the cap per call: e2e/camera.spec.ts switches the weather
      // setting off before its shed-start screenshot.
      maxDiffPixels: 24,
      animations: 'disabled',
      stylePath: path.join(import.meta.dirname, 'e2e/screenshot.css'),
    },
  },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: served ? 'on' : 'off',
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
    // The playthrough, one game in one long test, by touch in landscape, after
    // the four projects above have finished: run beside them its 3D render on
    // software GL starves the other worker's walks past their timeouts.
    {
      name: 's22-landscape-parity',
      use: { ...s22Ultra(824, 384), tapRoute: true },
      testMatch: PARITY,
      timeout: 1_200_000,
      dependencies: ['chromium', 'mobile', 's22-portrait', 's22-landscape'],
    },
  ],
});
