/**
 * Shared data model for the simulation. Plain data only: everything here is
 * JSON-serialisable and has no methods, so it can be saved, loaded, diffed and
 * unit-tested without any rendering code. Behaviour lives in the sibling
 * modules (growth, training, scoring, ...), which take these values as inputs.
 *
 * Units are real: trunk height in cm, girth in mm, branch length in cm.
 * Scaling to display units happens in geometry.ts / the viewer only.
 *
 * Ported from archive/gamemaker/scripts/scr_bonsai_struct and the globals it
 * relied on (global.game_day, global.money, global.inventory, global.all_trees).
 */

import type { Season } from './seasons';

export type SpeciesKey = 'juniper' | 'maple' | 'pine';

export type StyleKey =
  | 'formal_upright'
  | 'informal_upright'
  | 'slanting'
  | 'cascade'
  | 'broom'
  | 'windswept'
  | 'twin_trunk'
  | 'clump'
  | 'root_over_rock'
  | 'literati';

export type Origin = 'cutting' | 'seed';

/** 0 = standard terracotta, 1 = fancy glazed (1.25x display revenue). */
export type PotTier = 0 | 1;

/** The pot's form, separate from its tier; dimensions in src/sim/pots.ts. */
export type PotShape = 'round' | 'oval' | 'cascade' | 'slab';

/** 0 = basic, 1 = premium akadama (slower vigor drift, softer water stress). */
export type SoilTier = 0 | 1;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** A sampled point on a curve with its parallel-transported basis. */
export interface Frame {
  pos: Vec3;
  tangent: Vec3;
  normal: Vec3;
  binormal: Vec3;
}

/** One trunk-wire bend event: at height `y` cm, deflect toward `angleDeg`. */
export interface TrunkMovement {
  y: number;
  angleDeg: number;
}

export interface Trunk {
  heightCm: number;
  girthMm: number;
  /** 0..1, fraction of base girth lost by the apex. */
  taper: number;
  movement: TrunkMovement[];
  /** Tilt of the trunk's base from vertical, degrees in [0, MAX_BASE_LEAN_DEG]; chosen at repotting. */
  baseLeanDeg: number;
  /** Heading of that tilt around world +z, degrees in [0, 360), as `TrunkMovement.angleDeg`. */
  baseAngleDeg: number;
  /** 0..1, the trunk tip's foliage: the tree's one pad while no branch bears a pad (tree.ts `foliagePads`). */
  foliage: number;
}

/**
 * A further trunk growing from the main one (`BonsaiTree.trunk`). Its height,
 * girth, taper and movement read as the main trunk's do; the root base's lean
 * stays on the main trunk alone, since it tilts the whole base.
 */
export interface SecondaryTrunk {
  heightCm: number;
  girthMm: number;
  /** 0..1, fraction of base girth lost by the apex. */
  taper: number;
  movement: TrunkMovement[];
  /** Where it leaves the main trunk, cm up from the soil, in [0, main trunk height]. */
  originCm: number;
  /** Its heading around world +z, degrees in [0, 360), as `TrunkMovement.angleDeg`. */
  angleDeg: number;
}

/**
 * The rock a root-over-rock tree is planted over (rock.ts): the trunk base
 * stands on its top and the tree's roots run down its face to the soil.
 */
export interface Rock {
  /** cm from the soil to the rock's top. */
  heightCm: number;
  /** cm across. */
  widthCm: number;
  /** Seeds the rock's drawn shape, so one rock looks the same each time. */
  seed: number;
}

/**
 * An exposed root of a tree on a rock, running from the trunk base down the
 * rock's face. Its length grows toward the soil and past it (growth.ts).
 */
export interface Root {
  /** Its heading around world +z from the trunk base, degrees in [0, 360), as `TrunkMovement.angleDeg`. */
  angleDeg: number;
  /** cm along the rock from the trunk base. */
  lengthCm: number;
  /** mm, never above the main trunk's girth. */
  girthMm: number;
  /** cm of it showing above the soil, in [0, lengthCm]. */
  exposedCm: number;
}

export interface Branch {
  /** Index in `tree.branches`; renumbered on prune. */
  id: number;
  /** -1 for a trunk branch; for a twig, the id of the branch it grows from. */
  parentId: number;
  /** The trunk it grows from: -1 for the main trunk, else an index in `tree.secondaryTrunks`. A twig carries its parent's. */
  trunkId: number;
  /** Attachment height up the trunk, cm; for a twig, cm along its parent branch. */
  originY: number;
  /** Attachment angle around the trunk (a twig's heading), degrees. */
  angle: number;
  /** cm */
  length: number;
  /** mm-ish, used for wire safety and rendering. */
  girth: number;
  wired: boolean;
  /** Horizontal sweep, degrees, around world +z. */
  bend: number;
  /** Vertical sweep, degrees, around the horizontal axis perpendicular to the initial direction. */
  bendV: number;
  /** Jin: dead wood left on the tree, bare and bleached. It never grows, twigs or leafs out. */
  dead: boolean;
  /**
   * 0..1, the foliage of its pad. Only a pad-bearing tip's counts (tree.ts
   * `branchBearsPad`); every branch keeps one, so a pad passed on to a new
   * twig, or back to its branch when the twig is pruned, carries on from it.
   */
  foliage: number;
}

export interface WireRecord {
  branchId: number;
  appliedDay: number;
  /** -1 while still on the branch. */
  removedDay: number;
  bendTarget: number;
  bendTargetV: number;
}

export interface ClipRecord {
  branchId: number;
  day: number;
  amount: number;
}

export interface PruneRecord {
  branchId: number;
  day: number;
}

/** A pinch of a branch's soft tip; read for the per-branch cooldown. */
export interface PinchRecord {
  branchId: number;
  day: number;
}

/** A strip of a branch's leaves; read for the finer-twig boost on it and its twigs (`stripBoostFor`). */
export interface StripRecord {
  branchId: number;
  day: number;
}

export interface RepotRecord {
  day: number;
  toTier: PotTier;
  toShape: PotShape;
  soilTier: SoilTier;
}

/**
 * A pot, with its soil, standing somewhere. Its trees name it by `potId`; the
 * pot, not the tree, holds where they are. `location` is a tagged string, not
 * an enum: a room name ("shed", "garden"), "inventory" (carried), "sold"
 * (soft-deleted with its trees, kept for history), or
 * "displayed:<pedestalKey>". pots.ts and tree.ts hold the helpers that read
 * and write it.
 */
export interface Pot {
  id: number;
  tier: PotTier;
  shape: PotShape;
  soil: SoilTier;
  lastRepotDay: number;
  location: string;
}

/**
 * The tree. It stands in the pot `potId` names, at `potPosCm` from the pot's
 * centre (0, 0 for a tree alone in its pot).
 *
 * `revision` replaces the prototype's mesh_dirty flag: every morphology
 * mutation increments it, and renderers rebuild when it changes.
 */
export interface BonsaiTree {
  id: number;
  speciesKey: SpeciesKey;
  origin: Origin;
  name: string;

  ageDays: number;
  /** 0..100 */
  vitality: number;
  /** 0..100, growth speed; drifts down, reset to 50 by repotting. */
  vigor: number;
  /** 0..100 */
  waterLevel: number;
  lastWateredDay: number;
  lastFedDay: number;
  /** gameDay < this => 1.5x growth. */
  fertilizedUntilDay: number;
  /** The id of the pot it stands in; -1 until it is added to the state (pots.ts `addTree`). */
  potId: number;
  /** Where its trunk base stands, in cm from the pot's centre. */
  potPosCm: { x: number; y: number };
  timeAccel: number;

  /** The main trunk. */
  trunk: Trunk;
  /** The trunks beside the main one, at most MAX_SECONDARY_TRUNKS (training.ts); `allTrunks` (tree.ts) lists every trunk. */
  secondaryTrunks: SecondaryTrunk[];
  branches: Branch[];
  /** The rock it is planted over (rock.ts `plantOverRock`); null when it stands in the soil. */
  rock: Rock | null;
  /** Its exposed roots over `rock`; empty when it has none. */
  roots: Root[];

  wiresApplied: WireRecord[];
  clipsHistory: ClipRecord[];
  prunesHistory: PruneRecord[];
  pinchesHistory: PinchRecord[];
  stripsHistory: StripRecord[];
  repotsHistory: RepotRecord[];

  styleTags: string[];
  /** '' = no target. Feeds the style-conformance score criterion. */
  targetStyle: StyleKey | '';

  revision: number;
}

export interface Species {
  key: SpeciesKey;
  displayName: string;
  growthRate: number;
  waterNeed: number;
  /** CSS hex, e.g. '#4a6741'. Fallback when a season has no entry. */
  leafColor: string;
  /** How the species is drawn: bark colours and leaf shape. */
  look: SpeciesLook;
  maxTrunkCm: number;
  suitableStyles: StyleKey[];
  propagation: Origin[];
  seasonsActive: Season[];
  /** CSS hex per season; `undefined` means drop foliage entirely (deciduous winter-bare). */
  seasonal: Record<Season, string | undefined>;
  /** Foliage density a spring Clip adds to the pads it carries (candling); absent, a Clip thins them as usual. */
  springClipDensity?: number;
  /** Multiplies the dry vitality loss in summer (leaf scorch); absent, 1. */
  summerDroughtMultiplier?: number;
}

/** The leaf drawings a species chooses from: scale foliage, a palmate leaf, a needle fascicle. */
export type LeafCard = 'scale' | 'palmate' | 'needle';

/**
 * A species' look as data, read by the 3D viewer and the room's tree sprite.
 * Colours are CSS hex like `leafColor`; the leaf numbers scale the
 * prototype's leaf quads, so 1 everywhere is the prototype's juniper.
 */
export interface SpeciesLook {
  /** 3D trunk bark. */
  trunkBark: string;
  /** 3D branch bark. */
  branchBark: string;
  /** The room sprite's trunk. */
  spriteTrunk: string;
  /** Which leaf card the foliage is drawn from (the viewer's `leafCards.png`). */
  leafCard: LeafCard;
  /** Each leaf quad's width over its height: above 1 broad leaves, below 1 needle tufts. */
  leafAspect: number;
  /** Multiplies the leaf half-size. */
  leafSizeScale: number;
  /** Multiplies the leaves per cluster before flooring. */
  leafCountScale: number;
}

export interface Style {
  key: StyleKey;
  displayName: string;
  description: string;
  /** 0..1 conformance of the tree to this style. */
  score: (tree: BonsaiTree, state: GameState) => number;
}

export type InventoryKey =
  | 'clay'
  | 'pot'
  | 'fancy_pot'
  | 'soil_premium'
  | 'rock'
  | 'wire'
  | 'fertilizer'
  | 'seed_juniper'
  | 'seed_maple'
  | 'seed_pine'
  | 'cutting_juniper'
  | 'cutting_maple'
  | PlaceableKind;

export type Inventory = Record<InventoryKey, number>;

/** The furniture the player lays out (src/world/placement.ts); its inventory key counts the unplaced ones. */
export type PlaceableKind = 'pedestal' | 'floor_shelf';

/** A piece of furniture the player has put down. Saved from version 5. */
export interface PlacedItem {
  id: number;
  kind: PlaceableKind;
  /** The room's key, as a tree's floor location uses. */
  room: string;
  /** The footprint's top-left in logical px, on the 16 px grid. */
  x: number;
  y: number;
}

/**
 * Everything the prototype kept in globals. Simulation functions take this
 * explicitly instead of reaching for a global, which is what makes them
 * testable. Functions mutate it in place, mirroring the prototype.
 */
export interface GameState {
  /** Game day. A new game starts at 0, as in the prototype; `seasonForDay` treats 0 as day 1. */
  day: number;
  /**
   * Game seconds into the current day, in [0, SECONDS_PER_DAY) (timeOfDay.ts):
   * 0 is morning, where a new game starts and every sleep ends. Saved from version 7.
   */
  timeOfDayS: number;
  /**
   * The key of the room the player is in (the world's `RoomKey`, kept a plain
   * string so the sim needs nothing from the world). A new game starts in
   * START_ROOM (state.ts). Saved from version 8.
   */
  room: string;
  money: number;
  inventory: Inventory;
  trees: BonsaiTree[];
  nextTreeId: number;
  /** Every pot a tree stands or stood in. Saved from version 13. */
  pots: Pot[];
  /** The id the next pot gets. */
  nextPotId: number;
  /** See tutorial.ts; TUTORIAL_DONE (-1) when finished or skipped. */
  tutorialStep: number;
  /** Whether the first-dormancy tip (seasonTip.ts) has fired; it fires once a game. Saved from version 3. */
  seasonTipShown: boolean;
  /** Whether the rock lying in the back garden has been taken (gardenRock.ts); it is found once a game. Saved from version 15. */
  gardenRockFound: boolean;
  /** The furniture the player has put down, in placing order. Saved from version 5. */
  placed: PlacedItem[];
  /** The id the next placed item gets. */
  nextPlacedId: number;
  /**
   * The prototype's `global.game_paused`: true while the 3D viewer is open, and
   * `advanceDayAllTrees` does nothing while it is. Transient, never persisted.
   */
  paused: boolean;
}

/** Random source in [0, 1). Defaults to Math.random; tests pass a seeded one. */
export type Rng = () => number;

export interface ScoreCriterion {
  label: string;
  /** 0..1 */
  value: number;
  weight: number;
  /** Contribution to the 0..100 total. */
  points: number;
  isMultiplier: boolean;
}

export interface TreeScore {
  /** 0..100, floored. */
  total: number;
  breakdown: ScoreCriterion[];
}
