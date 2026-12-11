import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DISTANCE,
  DEFAULT_PITCH,
  DEFAULT_YAW,
  DRAG_DEGREES_PER_PIXEL,
  FAR,
  FOV_DEGREES,
  NEAR,
  PINCH_PX_PER_NOTCH,
  PITCH_LIMIT,
  RESET_DISTANCE,
  RESET_PITCH,
  RESET_YAW,
  SPIN_DEGREES,
  WHEEL_ZOOM_STEP,
  ZOOM_MAX,
  ZOOM_MIN,
  cameraEye,
  clampTarget,
  createOrbitCamera,
  panBoundsForTree,
  panCamera,
  pinchZoom,
  resetCamera,
  rotateCamera,
  spinCamera,
  targetZForTree,
  zoomCamera,
} from './camera';
import { POT_DEPTH, POT_R_TOP } from './potGeometry';
import { trunkFrames } from '../sim/geometry';
import { createTree } from '../sim/tree';
import type { BonsaiTree } from '../sim/types';

/** A bare juniper trunk `heightCm` tall, with a trunk bend toward +x at each of `bends` (cm). */
function trunk(heightCm: number, bends: number[] = []): BonsaiTree {
  const tree = createTree('juniper', 'seed', 0);
  tree.trunk.heightCm = heightCm;
  for (const y of bends) tree.trunk.movement.push({ y, angleDeg: 0 });
  return tree;
}

describe('orbit camera constants (obj_viewer_3d)', () => {
  it('pins the prototype numbers', () => {
    expect(DEFAULT_YAW).toBe(45);
    expect(DEFAULT_PITCH).toBe(10);
    expect(DEFAULT_DISTANCE).toBe(2.5);
    expect(ZOOM_MIN).toBe(0.8);
    expect(ZOOM_MAX).toBe(6.0);
    expect(DRAG_DEGREES_PER_PIXEL).toBe(0.4);
    expect(WHEEL_ZOOM_STEP).toBe(0.08);
    expect(PITCH_LIMIT).toBe(80);
    expect(RESET_YAW).toBe(45);
    expect(RESET_PITCH).toBe(20);
    expect(RESET_DISTANCE).toBe(0.8);
    expect(FOV_DEGREES).toBe(60);
    expect(NEAR).toBe(0.01);
    expect(FAR).toBe(20);
  });
});

describe('orbit camera', () => {
  it('starts at the prototype defaults', () => {
    expect(createOrbitCamera()).toEqual({
      yaw: 45,
      pitch: 10,
      distance: 2.5,
      target: { x: 0, y: 0, z: 0.5 },
    });
  });

  it('rotates by drag pixels without mutating the input', () => {
    const cam = createOrbitCamera();
    const moved = rotateCamera(cam, 10, 5);
    expect(moved.yaw).toBeCloseTo(41);
    expect(moved.pitch).toBeCloseTo(8);
    expect(cam.yaw).toBe(45);
  });

  it('clamps pitch at +-80', () => {
    const cam = createOrbitCamera();
    expect(rotateCamera(cam, 0, -1000).pitch).toBe(80);
    expect(rotateCamera(cam, 0, 1000).pitch).toBe(-80);
  });

  it('zooms by wheel notches and clamps both ends', () => {
    const cam = createOrbitCamera();
    expect(zoomCamera(cam, 1).distance).toBeCloseTo(2.58);
    expect(zoomCamera(cam, -1).distance).toBeCloseTo(2.42);
    expect(zoomCamera(cam, 1000).distance).toBe(6.0);
    expect(zoomCamera(cam, -1000).distance).toBe(0.8);
  });

  it('pins the pinch scale at 20 px of finger distance per wheel notch', () => {
    expect(PINCH_PX_PER_NOTCH).toBe(20);
  });

  it('pinches closer with fingers apart and away with fingers together', () => {
    const cam = createOrbitCamera();
    expect(pinchZoom(cam, 100, 200).distance).toBeLessThan(2.5);
    expect(pinchZoom(cam, 200, 100).distance).toBeGreaterThan(2.5);
    expect(pinchZoom(cam, 150, 150).distance).toBe(2.5);
  });

  it('moves one wheel step for one notch of finger distance, continuously', () => {
    const cam = createOrbitCamera();
    expect(pinchZoom(cam, 100, 100 + PINCH_PX_PER_NOTCH).distance).toBeCloseTo(2.42);
    expect(pinchZoom(cam, 100 + PINCH_PX_PER_NOTCH, 100).distance).toBeCloseTo(2.58);
    // Half a notch is half a step: not rounded.
    expect(pinchZoom(cam, 100, 110).distance).toBeCloseTo(2.46);
  });

  it('clamps pinch zoom at both ends', () => {
    const cam = createOrbitCamera();
    expect(pinchZoom(cam, 10, 10_000).distance).toBe(ZOOM_MIN);
    expect(pinchZoom(cam, 10_000, 10).distance).toBe(ZOOM_MAX);
  });

  it('never rotates or retargets during a pinch', () => {
    const cam = { ...rotateCamera(createOrbitCamera(), 30, -12), target: { x: 1, y: 2, z: 3 } };
    const pinched = pinchZoom(cam, 120, 300);
    expect(pinched.yaw).toBe(cam.yaw);
    expect(pinched.pitch).toBe(cam.pitch);
    expect(pinched.target).toEqual({ x: 1, y: 2, z: 3 });
    expect(cam.distance).toBe(2.5);
  });

  it('leaves the camera unchanged for a zero or negative start distance', () => {
    const cam = createOrbitCamera();
    expect(pinchZoom(cam, 0, 200)).toEqual(cam);
    expect(pinchZoom(cam, -5, 200)).toEqual(cam);
  });

  it('resets yaw, pitch, distance and target to home', () => {
    const cam = { ...rotateCamera(createOrbitCamera(), 50, 20), target: { x: 1, y: 2, z: 3 } };
    expect(resetCamera(cam, { x: 0, y: 0, z: 0.4 })).toEqual({
      yaw: 45,
      pitch: 20,
      distance: 0.8,
      target: { x: 0, y: 0, z: 0.4 },
    });
  });

  it('spins by one step of yaw each way and changes nothing else', () => {
    const cam = createOrbitCamera();
    expect(spinCamera(cam, 1)).toEqual({ ...cam, yaw: cam.yaw + SPIN_DEGREES });
    expect(spinCamera(cam, -1)).toEqual({ ...cam, yaw: cam.yaw - SPIN_DEGREES });
    expect(spinCamera(spinCamera(cam, 1), -1)).toEqual(cam);
  });

  it('targets halfway up a straight trunk in display units', () => {
    expect(targetZForTree(trunk(20))).toBeCloseTo(0.4);
    expect(targetZForTree(trunk(0))).toBe(0);
  });

  it('targets halfway between the top of the curl and the tip of a trunk that hangs below its pot', () => {
    // Nine 20-degree bends at the foot curl the trunk over and straight down.
    const tree = trunk(
      30,
      Array.from({ length: 9 }, (_, i) => i + 1),
    );
    const heights = trunkFrames(tree).map((f) => f.pos.z);
    const top = Math.max(...heights);
    const tip = heights.at(-1) ?? 0;
    expect(top).toBeGreaterThan(0);
    expect(tip).toBe(Math.min(...heights));
    expect(tip).toBeLessThan(-0.5);
    expect(targetZForTree(tree)).toBeCloseTo((top + tip) / 2);
    expect(targetZForTree(tree)).toBeLessThan(0);
  });

  it('places the eye along +x at yaw 0 pitch 0', () => {
    const eye = cameraEye({ yaw: 0, pitch: 0, distance: 2, target: { x: 1, y: 2, z: 3 } });
    expect(eye.x).toBeCloseTo(3);
    expect(eye.y).toBeCloseTo(2);
    expect(eye.z).toBeCloseTo(3);
  });

  it('places the eye straight above at pitch 90', () => {
    const eye = cameraEye({ yaw: 30, pitch: 90, distance: 2, target: { x: 1, y: 2, z: 3 } });
    expect(eye.x).toBeCloseTo(1);
    expect(eye.y).toBeCloseTo(2);
    expect(eye.z).toBeCloseTo(5);
  });

  it('moves toward -y as yaw increases', () => {
    const eye = cameraEye({ yaw: 90, pitch: 0, distance: 1, target: { x: 0, y: 0, z: 0 } });
    expect(eye.x).toBeCloseTo(0);
    expect(eye.y).toBeCloseTo(-1);
  });
});

describe('pan limits', () => {
  it('bounds a straight trunk and the pot', () => {
    const { min, max } = panBoundsForTree(trunk(20), { shape: 'round' });
    expect(min.x).toBeCloseTo(-POT_R_TOP);
    expect(max.y).toBeCloseTo(POT_R_TOP);
    expect(min.z).toBeLessThan(-POT_DEPTH);
    expect(max.z).toBeCloseTo(0.8);
  });

  it('bounds a cascade that hangs below the pot', () => {
    const tree = trunk(
      30,
      Array.from({ length: 9 }, (_, i) => i + 1),
    );
    const { min, max } = panBoundsForTree(tree, { shape: 'round' });
    for (const { pos } of trunkFrames(tree)) {
      expect(pos.z).toBeGreaterThanOrEqual(min.z);
      expect(pos.z).toBeLessThanOrEqual(max.z);
      expect(pos.x).toBeGreaterThanOrEqual(min.x);
      expect(pos.x).toBeLessThanOrEqual(max.x);
    }
    expect(min.z).toBeLessThan(-0.5);
  });

  it('in a forest, boxes the pot where it stands and every other tree in it', () => {
    const potAt = { x: 0.3, y: -0.1 };
    const other = { tree: trunk(20), at: { x: 0.9, y: 0.4 } };
    const { min, max } = panBoundsForTree(trunk(20), { shape: 'round' }, potAt, [other]);
    expect(min.x).toBeCloseTo(Math.min(0, potAt.x - POT_R_TOP));
    expect(min.y).toBeCloseTo(potAt.y - POT_R_TOP);
    expect(max.x).toBeCloseTo(Math.max(potAt.x + POT_R_TOP, 0.9));
    expect(max.y).toBeCloseTo(Math.max(potAt.y + POT_R_TOP, 0.4));
    for (const { pos } of trunkFrames(other.tree)) {
      expect(pos.x + other.at.x).toBeLessThanOrEqual(max.x);
      expect(pos.y + other.at.y).toBeLessThanOrEqual(max.y);
    }
  });

  it('clamps the target into the box and leaves the rest of the camera alone', () => {
    const bounds = panBoundsForTree(trunk(20), { shape: 'round' });
    const cam = { ...createOrbitCamera(), target: { x: 9, y: -9, z: 9 } };
    const clamped = clampTarget(cam, bounds);
    expect(clamped.target).toEqual({ x: bounds.max.x, y: bounds.min.y, z: bounds.max.z });
    expect({ ...clamped, target: cam.target }).toEqual(cam);
    const inside = { ...cam, target: { x: 0, y: 0, z: 0.2 } };
    expect(clampTarget(inside, bounds)).toEqual(inside);
  });

  it('keeps pan out of yaw, pitch and distance, and ignores a non-positive viewport', () => {
    const cam = createOrbitCamera();
    const panned = panCamera(cam, 30, -20, 600);
    expect(panned.yaw).toBe(cam.yaw);
    expect(panned.pitch).toBe(cam.pitch);
    expect(panned.distance).toBe(cam.distance);
    expect(panCamera(cam, 30, -20, 0)).toBe(cam);
  });
});
