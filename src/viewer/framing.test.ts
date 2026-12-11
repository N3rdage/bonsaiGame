import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { treeDailyTick } from '../sim/growth';
import { createNewGameState } from '../sim/state';
import { createTree } from '../sim/tree';
import type { BonsaiTree } from '../sim/types';
import { FAR, FOV_DEGREES, NEAR, createOrbitCamera, resetCamera, targetZForTree } from './camera';
import {
  HOTSPOT_RADIUS,
  createViewerUiState,
  frameTopInset,
  hotspotWorldPoints,
  uiStripHeight,
  type ViewerMode,
} from './hotspots';
import { projectToScreen } from './projection';
import { frameViewport, placeCamera } from './threeCamera';
import { VIEWER_FIXTURES, type ViewerFixtureKey } from './viewerFixtures';

const SIZES = [
  { width: 824, height: 384 },
  { width: 384, height: 824 },
];
const TOOL_MODES: ViewerMode[] = ['clip', 'pinch', 'prune', 'wire'];

/** A juniper cutting grown through spring to winter (85 days) by the sim, with a fixed random source. */
function grownJuniper(): BonsaiTree {
  const state = createNewGameState();
  const tree = createTree('juniper', 'cutting', 1);
  let seed = 1;
  const rng = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let day = 1; day <= 85; day++) {
    state.day = day;
    tree.waterLevel = 60;
    treeDailyTick(tree, state, false, rng);
  }
  return tree;
}

function framedCamera(
  tree: BonsaiTree,
  mode: ViewerMode,
  width: number,
  height: number,
  reset: boolean,
) {
  const camera = new PerspectiveCamera(FOV_DEGREES, width / height, NEAR, FAR);
  camera.up.set(0, 0, 1);
  frameViewport(camera, width, height, frameTopInset(mode));
  const home = { x: 0, y: 0, z: targetZForTree(tree) };
  const orbit = reset
    ? resetCamera(createOrbitCamera(), home)
    : { ...createOrbitCamera(), target: home };
  placeCamera(camera, orbit);
  return { camera, orbit };
}

/** Where every hotspot of `tree` in `mode` lands, in CSS px, at the opening camera or the reset pose. */
function hotspotScreenPoints(
  tree: BonsaiTree,
  mode: ViewerMode,
  width: number,
  height: number,
  reset = false,
) {
  const { camera } = framedCamera(tree, mode, width, height, reset);
  const ui = { ...createViewerUiState(), mode };
  return hotspotWorldPoints(tree, ui).map((h) => projectToScreen(camera, h.world, width, height));
}

/** The lowest bound a hotspot's circle must clear: the strip plus the circle's radius. */
function clearOfStrip(mode: ViewerMode): number {
  return uiStripHeight(mode) + HOTSPOT_RADIUS;
}

describe('framing below the toolbar strip', () => {
  it('leaves view mode the plain full-canvas frame', () => {
    expect(frameTopInset('view')).toBe(0);
    const camera = new PerspectiveCamera(FOV_DEGREES, 2, NEAR, FAR);
    frameViewport(camera, 800, 400, 0);
    expect(camera.view).toBeNull();
    expect(camera.aspect).toBe(2);
  });

  for (const { width, height } of SIZES) {
    for (const mode of TOOL_MODES) {
      it(`centres the orbit target in the area below the strip at ${String(width)}x${String(height)} in ${mode} mode`, () => {
        const { camera, orbit } = framedCamera(grownJuniper(), mode, width, height, false);
        const inset = uiStripHeight(mode);
        const centre = projectToScreen(camera, orbit.target, width, height);
        expect(centre?.y).toBeCloseTo(inset + (height - inset) / 2, 0);
        expect(centre?.x).toBeCloseTo(width / 2, 0);
      });
    }
  }

  for (const { width, height } of SIZES) {
    for (const mode of ['prune', 'wire'] as const) {
      it(`a juniper grown to winter, after reset at ${String(width)}x${String(height)} in ${mode} mode: every hotspot clears the strip`, () => {
        const points = hotspotScreenPoints(grownJuniper(), mode, width, height, true);
        expect(points.length).toBeGreaterThan(0);
        for (const p of points) expect(p?.y).toBeGreaterThan(clearOfStrip(mode));
      });
    }
  }

  for (const key of ['cutting', 'maple', 'twigs', 'pine', 'twin'] as ViewerFixtureKey[]) {
    for (const mode of ['prune', 'wire'] as const) {
      it(`${key} after reset at 824x384 in ${mode} mode: every hotspot clears the strip`, () => {
        const points = hotspotScreenPoints(VIEWER_FIXTURES[key]().tree, mode, 824, 384, true);
        for (const p of points) expect(p?.y).toBeGreaterThan(clearOfStrip(mode));
      });
    }
  }

  for (const key of Object.keys(VIEWER_FIXTURES) as ViewerFixtureKey[]) {
    for (const { width, height } of SIZES) {
      for (const mode of TOOL_MODES) {
        it(`${key} at ${String(width)}x${String(height)} in ${mode} mode: no hotspot starts under the strip`, () => {
          const points = hotspotScreenPoints(VIEWER_FIXTURES[key]().tree, mode, width, height);
          expect(points.length).toBeGreaterThan(0);
          for (const p of points) {
            expect(p?.y).toBeGreaterThan(clearOfStrip(mode));
            expect(p?.y).toBeLessThan(height);
          }
        });
      }
    }
  }
});
