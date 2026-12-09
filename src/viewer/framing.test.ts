import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { FAR, FOV_DEGREES, NEAR, createOrbitCamera, resetCamera, targetZForTree } from './camera';
import {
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

/** Where every hotspot of `key` in `mode` lands at the viewer's opening camera (or the reset pose), in CSS px. */
function hotspotScreenPoints(
  key: ViewerFixtureKey,
  mode: ViewerMode,
  width: number,
  height: number,
  reset = false,
) {
  const tree = VIEWER_FIXTURES[key]();
  const camera = new PerspectiveCamera(FOV_DEGREES, width / height, NEAR, FAR);
  camera.up.set(0, 0, 1);
  frameViewport(camera, width, height, frameTopInset(mode));
  const home = { x: 0, y: 0, z: targetZForTree(tree) };
  placeCamera(
    camera,
    reset ? resetCamera(createOrbitCamera(), home) : { ...createOrbitCamera(), target: home },
  );
  const ui = { ...createViewerUiState(), mode };
  return hotspotWorldPoints(tree, ui).map((h) => projectToScreen(camera, h.world, width, height));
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
    for (const mode of ['prune', 'wire'] as const) {
      it(`the small cutting after reset at ${String(width)}x${String(height)} in ${mode} mode: no hotspot under the strip`, () => {
        for (const p of hotspotScreenPoints('cutting', mode, width, height, true)) {
          expect(p?.y).toBeGreaterThan(uiStripHeight(mode));
        }
      });
    }
  }

  for (const key of Object.keys(VIEWER_FIXTURES) as ViewerFixtureKey[]) {
    for (const { width, height } of SIZES) {
      for (const mode of TOOL_MODES) {
        it(`${key} at ${String(width)}x${String(height)} in ${mode} mode: no hotspot starts under the strip`, () => {
          const points = hotspotScreenPoints(key, mode, width, height);
          expect(points.length).toBeGreaterThan(0);
          for (const p of points) {
            expect(p).toBeDefined();
            expect(p?.y).toBeGreaterThan(uiStripHeight(mode));
            expect(p?.y).toBeLessThan(height);
          }
        });
      }
    }
  }
});
