/**
 * Orbit camera for the 3D tree viewer, as plain data. Pure: no three.js import,
 * every function returns a fresh camera.
 *
 * Ported from archive/gamemaker/objects/obj_viewer_3d (Create_0 for defaults,
 * Step_0 for drag/zoom/reset, Draw_72 for the eye position and projection).
 * Angles are in degrees; the world is z-up.
 */

import type { BonsaiTree, Frame, Vec3 } from '../sim/types';
import { trunkFramesOf } from '../sim/geometry';
import type { PotView } from '../sim/pots';
import { clamp, dcos, dsin } from '../sim/vec3';
import { potDisplayDims } from './potGeometry';

export interface OrbitCamera {
  yaw: number;
  pitch: number;
  distance: number;
  target: Vec3;
}

export const DEFAULT_YAW = 45;
export const DEFAULT_PITCH = 10;
export const DEFAULT_DISTANCE = 2.5;
export const ZOOM_MIN = 0.8;
export const ZOOM_MAX = 6.0;
export const DRAG_DEGREES_PER_PIXEL = 0.4;
export const WHEEL_ZOOM_STEP = 0.08;
export const PITCH_LIMIT = 80;
export const SPIN_DEGREES = 20;
/**
 * Change in finger distance, in CSS px, worth one wheel notch. At 20 px a
 * comfortable thumb-and-finger spread on a phone (about 200 px) moves as far
 * as ten notches, so the zoom tracks the fingers without twitching, and the
 * whole range (65 notches) still takes only a few pinches.
 */
export const PINCH_PX_PER_NOTCH = 20;

/** Camera pose restored by the reset button and the `R` key. */
export const RESET_YAW = 45;
export const RESET_PITCH = 20;
export const RESET_DISTANCE = 0.8;

export const FOV_DEGREES = 60;
export const NEAR = 0.01;
export const FAR = 20;

export function createOrbitCamera(): OrbitCamera {
  return {
    yaw: DEFAULT_YAW,
    pitch: DEFAULT_PITCH,
    distance: DEFAULT_DISTANCE,
    target: { x: 0, y: 0, z: 0.5 },
  };
}

/** Drag rotation: pixels moved since the last pointer event. */
export function rotateCamera(cam: OrbitCamera, dxPixels: number, dyPixels: number): OrbitCamera {
  return {
    ...cam,
    yaw: cam.yaw - dxPixels * DRAG_DEGREES_PER_PIXEL,
    pitch: clamp(cam.pitch - dyPixels * DRAG_DEGREES_PER_PIXEL, -PITCH_LIMIT, PITCH_LIMIT),
  };
}

/** Wheel zoom: positive notches (wheel down) move the camera away. */
export function zoomCamera(cam: OrbitCamera, wheelNotches: number): OrbitCamera {
  return {
    ...cam,
    distance: clamp(cam.distance + wheelNotches * WHEEL_ZOOM_STEP, ZOOM_MIN, ZOOM_MAX),
  };
}

/**
 * Pinch zoom: the camera as it was when the pinch began, moved by the change in
 * finger distance since. Fingers apart (`nowDistancePx` above
 * `startDistancePx`) bring it closer. Continuous, so the zoom follows the
 * fingers; a non-positive start distance leaves the camera unchanged.
 */
export function pinchZoom(
  camAtPinchStart: OrbitCamera,
  startDistancePx: number,
  nowDistancePx: number,
): OrbitCamera {
  if (startDistancePx <= 0) return camAtPinchStart;
  const notches = (startDistancePx - nowDistancePx) / PINCH_PX_PER_NOTCH;
  return zoomCamera(camAtPinchStart, notches);
}

/** A spin button: one `SPIN_DEGREES` step of yaw, left (-1) or right (+1). */
export function spinCamera(cam: OrbitCamera, dir: -1 | 1): OrbitCamera {
  return { ...cam, yaw: cam.yaw + dir * SPIN_DEGREES };
}

/** The pose of the reset button and the `R` key: the default angles and distance, looking at `home`. */
export function resetCamera(cam: OrbitCamera, home: Vec3): OrbitCamera {
  return {
    ...cam,
    yaw: RESET_YAW,
    pitch: RESET_PITCH,
    distance: RESET_DISTANCE,
    target: { ...home },
  };
}

/** The frames of the main trunk, then of each secondary trunk. */
function allTrunkFrames(tree: BonsaiTree): Frame[] {
  const frames: Frame[] = [];
  for (let trunkId = -1; trunkId < tree.secondaryTrunks.length; trunkId++) {
    frames.push(...trunkFramesOf(tree, trunkId));
  }
  return frames;
}

/** An axis-aligned box, in display units. */
export interface Bounds {
  min: Vec3;
  max: Vec3;
}

/**
 * Where the orbit centre may be panned to: the box around the trunks' frames
 * and the pot (rim radius wide, down to the feet), so the tree cannot be panned
 * out of view. In a forest the pot stands at `potAt` and every other tree in it
 * at its `at`, in display units from the shown tree; they are boxed too.
 */
export function panBoundsForTree(
  tree: BonsaiTree,
  pot: Pick<PotView, 'shape'>,
  potAt: { x: number; y: number } = { x: 0, y: 0 },
  others: readonly { tree: BonsaiTree; at: { x: number; y: number } }[] = [],
): Bounds {
  const { rTop, depth, footH } = potDisplayDims(pot.shape);
  const min = { x: potAt.x - rTop, y: potAt.y - rTop, z: -depth - footH };
  const max = { x: potAt.x + rTop, y: potAt.y + rTop, z: 0 };
  for (const { tree: t, at } of [{ tree, at: { x: 0, y: 0 } }, ...others]) {
    for (const { pos } of allTrunkFrames(t)) {
      min.x = Math.min(min.x, pos.x + at.x);
      min.y = Math.min(min.y, pos.y + at.y);
      min.z = Math.min(min.z, pos.z);
      max.x = Math.max(max.x, pos.x + at.x);
      max.y = Math.max(max.y, pos.y + at.y);
      max.z = Math.max(max.z, pos.z);
    }
  }
  return { min, max };
}

/** `cam` with its target moved into `bounds`. */
export function clampTarget(cam: OrbitCamera, bounds: Bounds): OrbitCamera {
  const { min, max } = bounds;
  const { x, y, z } = cam.target;
  return {
    ...cam,
    target: {
      x: clamp(x, min.x, max.x),
      y: clamp(y, min.y, max.y),
      z: clamp(z, min.z, max.z),
    },
  };
}

/**
 * Pan: moves the target in the camera's screen plane so the scene follows the
 * pointer. A point at the target's depth moves by exactly `dxPx`, `dyPx` CSS
 * px on screen (y down) in a viewport `viewportHeightPx` tall; a non-positive
 * height leaves the camera unchanged. Yaw, pitch and distance are untouched,
 * and the result is not clamped (see `clampTarget`).
 */
export function panCamera(
  cam: OrbitCamera,
  dxPx: number,
  dyPx: number,
  viewportHeightPx: number,
): OrbitCamera {
  if (viewportHeightPx <= 0) return cam;
  const unitsPerPx =
    (2 * cam.distance * Math.tan((FOV_DEGREES * Math.PI) / 360)) / viewportHeightPx;
  const { yaw, pitch } = cam;
  // Screen right and up in viewer space (y mirrored), where three.js renders.
  const right = { x: -dsin(yaw), y: dcos(yaw), z: 0 };
  const up = { x: -dcos(yaw) * dsin(pitch), y: -dsin(yaw) * dsin(pitch), z: dcos(pitch) };
  const t = toViewerSpace(cam.target);
  const moved = {
    x: t.x + (up.x * dyPx - right.x * dxPx) * unitsPerPx,
    y: t.y + (up.y * dyPx - right.y * dxPx) * unitsPerPx,
    z: t.z + (up.z * dyPx - right.z * dxPx) * unitsPerPx,
  };
  return { ...cam, target: toViewerSpace(moved) };
}

/**
 * Orbit target height, in display units: halfway between the trunks' lowest
 * and highest points, soil level counted. That is halfway up a straight trunk,
 * and centres a cascade that hangs below its pot on the whole tree.
 */
export function targetZForTree(tree: BonsaiTree): number {
  let low = 0;
  let high = 0;
  for (const { pos } of allTrunkFrames(tree)) {
    low = Math.min(low, pos.z);
    high = Math.max(high, pos.z);
  }
  return (low + high) / 2;
}

/**
 * Maps a world point into the viewer's render space by mirroring y.
 *
 * The prototype's look-at was left-handed (z-up, up vector (0,0,-1), negated
 * aspect; see obj_viewer_3d/Draw_64.gml), so at yaw 45 screen-right is world
 * (-1,-1,0), which its `_trunk_bend_world_angle` relies on. Three.js is
 * right-handed and would show a mirror image; flipping y restores the
 * prototype's picture, and lets R3d's direction formulas port unchanged.
 */
export function toViewerSpace(p: Vec3): Vec3 {
  return { x: p.x, y: -p.y, z: p.z };
}

export function cameraEye(cam: OrbitCamera): Vec3 {
  const { yaw, pitch, distance, target } = cam;
  return {
    x: target.x + dcos(yaw) * dcos(pitch) * distance,
    y: target.y - dsin(yaw) * dcos(pitch) * distance,
    z: target.z + dsin(pitch) * distance,
  };
}
