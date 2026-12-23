/**
 * The Real finish's shadow of the tree on the slab, as plain data. Pure: no
 * three.js import, so it is unit-tested in Node; `TreeViewer.ts` hands the fit
 * to the sun's shadow camera.
 */

import type { Vec3 } from '../sim/types';
import { LIGHT_DIRECTION } from './toon';

/** How dark the tree's shadow lies on the slab. */
export const SHADOW_OPACITY = 0.35;
/** The shadow map's side in texels: small, for a phone. */
export const SHADOW_MAP_SIZE = 1024;
/** How far above the slab the shadow receiver lies, in display units: under the pot's base, above the slab. */
export const SHADOW_LIFT = 0.0005;

/** A shadow camera for parallel light: where it stands, how wide it sees and how deep, in the tree's own space. */
export interface ShadowFit {
  target: Vec3;
  position: Vec3;
  /** Half the side of the square the orthographic camera sees. */
  half: number;
  near: number;
  far: number;
}

/**
 * The orthographic shadow camera that holds the box `min`..`max` (the tree
 * and the slab it casts onto) for light from `light`: centred on the box, as
 * wide as its bounding sphere, standing two radii back along the light.
 */
export function shadowFit(min: Vec3, max: Vec3, light: Vec3 = LIGHT_DIRECTION): ShadowFit {
  const target = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
  const radius = Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2;
  const back = (2 * radius) / Math.hypot(light.x, light.y, light.z);
  return {
    target,
    position: {
      x: target.x + light.x * back,
      y: target.y + light.y * back,
      z: target.z + light.z * back,
    },
    half: radius,
    near: radius,
    far: 3 * radius,
  };
}
