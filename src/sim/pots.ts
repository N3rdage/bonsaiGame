/**
 * Pot shapes and their dimensions, in real cm. The single source of the pot's
 * size: the Three.js viewer and the 3D world both draw from these, scaling to
 * display units only in rendering. `round` is the prototype's pot
 * (`_draw_pot` in archive/gamemaker/objects/obj_viewer_3d/Draw_0.gml).
 */

import { DISPLAY_SCALE, trunkFramesOf } from './geometry';
import type { BonsaiTree, GameState, Pot, PotShape, PotTier, SoilTier } from './types';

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

/** What a tree stands in: its pot, its soil, when it was last repotted and where it is. */
export interface PotView {
  readonly tier: PotTier;
  readonly shape: PotShape;
  readonly soil: SoilTier;
  readonly lastRepotDay: number;
  readonly location: string;
}

/** A new tree's pot, before it is given its own: a plain round pot of basic soil, carried. */
const NEW_POT: PotView = {
  tier: 0,
  shape: 'round',
  soil: 0,
  lastRepotDay: 0,
  location: 'inventory',
};

/**
 * The pot `tree` stands in. A tree not yet added to the state (`createTree`'s,
 * standing alone) reads as in a new tree's pot, carried.
 */
export function potOf(state: GameState, tree: BonsaiTree): PotView {
  return state.pots.find((p) => p.id === tree.potId) ?? NEW_POT;
}

/** A new pot of NEW_POT's kind at `location`, with the next pot id, added to the state. */
function newPot(state: GameState, location: string): Pot {
  const pot: Pot = { ...NEW_POT, id: state.nextPotId++, location };
  state.pots.push(pot);
  return pot;
}

/**
 * Adds `tree` to the state, standing alone in a new pot (NEW_POT's kind) at
 * `location`. Every tree enters the game this way.
 */
export function addTree(state: GameState, tree: BonsaiTree, location: string): void {
  tree.potId = newPot(state, location).id;
  tree.potPosCm = { x: 0, y: 0 };
  state.trees.push(tree);
}

/** The pot `tree` stands in, to write to; a tree not yet in one gets a new one, carried. */
export function ownPot(state: GameState, tree: BonsaiTree): Pot {
  const pot = state.pots.find((p) => p.id === tree.potId);
  if (pot) return pot;
  const fresh = newPot(state, NEW_POT.location);
  tree.potId = fresh.id;
  return fresh;
}

/** Puts `tree`'s pot to `tier` and `shape` with `soil`. The repot day is untouched. */
export function setPot(
  state: GameState,
  tree: BonsaiTree,
  pot: { tier: PotTier; shape: PotShape; soil: SoilTier },
): void {
  const own = ownPot(state, tree);
  own.tier = pot.tier;
  own.shape = pot.shape;
  own.soil = pot.soil;
}

/** Records that `tree`'s pot was repotted on `day`, today unless given. */
export function markRepotted(state: GameState, tree: BonsaiTree, day = state.day): void {
  ownPot(state, tree).lastRepotDay = day;
}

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

/**
 * The steepest a tree can be planted at, degrees from vertical: the slanting
 * style's band tops out here, and anything steeper is what trunk bends and
 * the cascade are for.
 */
export const MAX_BASE_LEAN_DEG = 45;
/** The repot panel's lean choices step by this, from 0 to MAX_BASE_LEAN_DEG. */
export const BASE_LEAN_STEP_DEG = 15;
/** The repot panel's heading choices step by this: eight directions. */
export const BASE_HEADING_STEP_DEG = 45;

function finite(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** A lean as read from untrusted input: 0 when not a finite number, else clamped to [0, MAX_BASE_LEAN_DEG]. */
export function baseLean(v: unknown): number {
  return Math.min(Math.max(finite(v), 0), MAX_BASE_LEAN_DEG);
}

/** A heading as read from untrusted input: 0 when not a finite number, else normalised to [0, 360). */
export function baseHeading(v: unknown): number {
  const deg = finite(v) % 360;
  return deg < 0 ? deg + 360 : deg;
}

/** The next lean step above `deg`, wrapping from MAX_BASE_LEAN_DEG to 0. */
export function nextBaseLean(deg: number): number {
  const next = (Math.floor(deg / BASE_LEAN_STEP_DEG) + 1) * BASE_LEAN_STEP_DEG;
  return next > MAX_BASE_LEAN_DEG ? 0 : next;
}

/** The next heading step after `deg`, wrapping round from 315 to 0. */
export function nextBaseHeading(deg: number): number {
  return baseHeading((Math.floor(deg / BASE_HEADING_STEP_DEG) + 1) * BASE_HEADING_STEP_DEG);
}

/**
 * How many of the trunks' samples below the soil surface (the trunk base, z =
 * 0) lie inside the pot's rim, over every trunk, the main one and each
 * secondary: horizontally within the rim's outer edge (`rTopCm + lipCm`, an
 * ellipse for the oval and slab pots, whose y radius is `aspect` times the x
 * radius). Those points are trunk passing through the pot's wall or floor.
 * Points above the soil are a trunk rising from it and never foul. `below`
 * counts every sample under the soil, so `fouled / below` is the share of the
 * descent that is inside the pot.
 */
export function potFouling(tree: BonsaiTree, state: GameState): { fouled: number; below: number } {
  const dims = POT_DIMENSIONS[potOf(state, tree).shape];
  const rx = ((dims.rTopCm + dims.lipCm) / 100) * DISPLAY_SCALE;
  const ry = rx * dims.aspect;
  let fouled = 0;
  let below = 0;
  for (let trunkId = -1; trunkId < tree.secondaryTrunks.length; trunkId++) {
    for (const { pos } of trunkFramesOf(tree, trunkId)) {
      if (pos.z >= 0) continue;
      below += 1;
      if ((pos.x / rx) ** 2 + (pos.y / ry) ** 2 < 1) fouled += 1;
    }
  }
  return { fouled, below };
}

/**
 * Why a wire is refused: a trunk bend would push more of the trunk into the
 * pot, or the branch is dead wood (jin), which takes no wire.
 */
export type WireRefusal = 'into-pot' | 'dead-wood';

/**
 * Whether a bend at `heightCm` toward `angleDeg` on trunk `trunkId` (-1, the
 * default, for the main trunk, else a secondary's index) is refused: it is
 * when it leaves more of the tree's trunks inside the pot than there is now. A
 * tree that already fouls its pot may still bend, as long as the bend does not
 * add to it. The bend is tried on a copy; `tree` is untouched.
 */
export function trunkBendRefusal(
  tree: BonsaiTree,
  state: GameState,
  heightCm: number,
  angleDeg: number,
  trunkId = -1,
): WireRefusal | null {
  const event = { y: heightCm, angleDeg };
  const secondary = tree.secondaryTrunks[trunkId];
  const bent: BonsaiTree =
    secondary === undefined
      ? { ...tree, trunk: { ...tree.trunk, movement: [...tree.trunk.movement, event] } }
      : {
          ...tree,
          secondaryTrunks: tree.secondaryTrunks.map((s) =>
            s === secondary ? { ...s, movement: [...s.movement, event] } : s,
          ),
        };
  return potFouling(bent, state).fouled > potFouling(tree, state).fouled ? 'into-pot' : null;
}
