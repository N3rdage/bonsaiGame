/**
 * Pot shapes and their dimensions, in real cm. The single source of the pot's
 * size: the Three.js viewer and the 3D world both draw from these, scaling to
 * display units only in rendering. `round` is the prototype's pot
 * (`_draw_pot` in archive/gamemaker/objects/obj_viewer_3d/Draw_0.gml).
 */

import type { PotShape } from './types';

export interface PotDimensions {
  /** Inner radius at the rim, along x. */
  rTopCm: number;
  /** Radius at the base, along x. */
  rBotCm: number;
  /** Rim to base. */
  depthCm: number;
  /** How far the rim's lip reaches out past the wall. */
  lipCm: number;
  /** The lip band's height, down from the rim. */
  lipHCm: number;
  /** How far the soil lies below the rim. */
  soilDropCm: number;
  /** How far the soil's edge stops inside the rim. */
  soilInsetCm: number;
  /** Half the side of each of a fancy pot's square feet. */
  footHalfCm: number;
  /** A fancy pot's feet's height. */
  footHCm: number;
  /** Plan depth over plan width (y radius over x radius); 1 is round in plan. */
  aspect: number;
}

/** In the order the repot panel cycles through them. */
export const POT_SHAPES: readonly PotShape[] = ['round', 'oval', 'cascade', 'slab'];

export const POT_DIMENSIONS: Readonly<Record<PotShape, Readonly<PotDimensions>>> = {
  round: {
    rTopCm: 10,
    rBotCm: 7.2,
    depthCm: 6,
    lipCm: 1.4,
    lipHCm: 1.6,
    soilDropCm: 1.2,
    soilInsetCm: 1,
    footHalfCm: 2.2,
    footHCm: 2.6,
    aspect: 1,
  },
  oval: {
    rTopCm: 12,
    rBotCm: 10,
    depthCm: 4,
    lipCm: 1.2,
    lipHCm: 1.2,
    soilDropCm: 0.8,
    soilInsetCm: 1,
    footHalfCm: 2,
    footHCm: 1.8,
    aspect: 0.65,
  },
  cascade: {
    rTopCm: 7,
    rBotCm: 6,
    depthCm: 16,
    lipCm: 1.2,
    lipHCm: 1.6,
    soilDropCm: 1.2,
    soilInsetCm: 0.8,
    footHalfCm: 1.8,
    footHCm: 2.4,
    aspect: 1,
  },
  slab: {
    rTopCm: 14,
    rBotCm: 13,
    depthCm: 2,
    lipCm: 0.6,
    lipHCm: 0.8,
    soilDropCm: 0.4,
    soilInsetCm: 0.8,
    footHalfCm: 1.8,
    footHCm: 1.2,
    aspect: 0.75,
  },
};

/** A shape as read from untrusted input: anything that is not a shape is `round`. */
export function potShape(v: unknown): PotShape {
  return POT_SHAPES.find((s) => s === v) ?? 'round';
}

/** The shape after `shape` in POT_SHAPES, wrapping round. */
export function nextPotShape(shape: PotShape): PotShape {
  return POT_SHAPES[(POT_SHAPES.indexOf(shape) + 1) % POT_SHAPES.length] ?? 'round';
}

/** The shape's name for the UI, capitalised: `Round`. */
export function potShapeLabel(shape: PotShape): string {
  return shape.charAt(0).toUpperCase() + shape.slice(1);
}
