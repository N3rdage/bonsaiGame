/**
 * The BonsaiTree constructor and its small helpers, as plain functions over
 * the `BonsaiTree` data in types.ts. `revision` replaces the prototype's
 * `mesh_dirty` flag: every morphology mutation increments it.
 *
 * Ported from archive/gamemaker/scripts/scr_bonsai_struct/scr_bonsai_struct.gml.
 * Skipped: `get_mesh` / `mesh_cache` (rendering) and the unused `in_pot` field
 * (always `undefined` in the prototype, never read). `get_species` lives in
 * species.ts as `getSpecies(tree.speciesKey)`.
 */

import type {
  BonsaiTree,
  Branch,
  GameState,
  Origin,
  SpeciesKey,
  StyleKey,
  TrunkMovement,
} from './types';
import { ownPot, potOf } from './pots';
import { clamp } from './vec3';

export const DISPLAYED_PREFIX = 'displayed:';

/** obj_ui_tree_rename's `name_max_length`. */
export const MAX_TREE_NAME_LENGTH = 20;

/** A cutting's trunk starts this tall (cm); a cutting planted as a second trunk starts the same. */
export const CUTTING_TRUNK_HEIGHT_CM = 8;
/** A cutting's trunk starts this thick (mm); a cutting planted as a second trunk starts the same. */
export const CUTTING_TRUNK_GIRTH_MM = 4;

/** Build a tree with the prototype's defaults and origin-specific morphology. */
export function createTree(speciesKey: SpeciesKey, origin: Origin, id: number): BonsaiTree {
  // Cuttings come with a small existing structure; seeds start bare.
  const cutting = origin === 'cutting';
  const tree: BonsaiTree = {
    id,
    speciesKey,
    origin,
    name: '',

    ageDays: 0,
    vitality: 100,
    vigor: 50,
    waterLevel: 50,
    lastWateredDay: 0,
    lastFedDay: 0,
    fertilizedUntilDay: 0,
    potId: -1,
    potPosCm: { x: 0, y: 0 },
    timeAccel: 1.0,

    trunk: {
      heightCm: cutting ? CUTTING_TRUNK_HEIGHT_CM : 2,
      girthMm: cutting ? CUTTING_TRUNK_GIRTH_MM : 1.5,
      taper: 0.7,
      movement: [],
      baseLeanDeg: 0,
      baseAngleDeg: 0,
      foliage: cutting ? 0.25 : 0.1,
    },
    secondaryTrunks: [],
    branches: [],
    rock: null,
    roots: [],

    wiresApplied: [],
    clipsHistory: [],
    prunesHistory: [],
    pinchesHistory: [],
    stripsHistory: [],
    repotsHistory: [],

    styleTags: [],
    targetStyle: '',

    revision: 0,
  };

  if (cutting) {
    addBranch(tree, -1, 3, 45, 3);
    addBranch(tree, -1, 5, 225, 2.5);
  }

  return tree;
}

/**
 * Create a tree with the next id from `state` (post-increment, like
 * `global.next_tree_id++`). Does NOT add it to the state: callers do that,
 * with pots.ts `addTree`.
 */
export function spawnTree(state: GameState, speciesKey: SpeciesKey, origin: Origin): BonsaiTree {
  const id = state.nextTreeId++;
  return createTree(speciesKey, origin, id);
}

/**
 * Append a branch and return its id (its index in `tree.branches`). A trunk
 * branch grows from trunk `trunkId` (the main trunk by default); a twig from
 * its parent's trunk. A twig's foliage starts as its parent's, whose pad it
 * takes over; a trunk branch's starts at the tree's density.
 */
export function addBranch(
  tree: BonsaiTree,
  parentId: number,
  yCm: number,
  angleDeg: number,
  lengthCm: number,
  trunkId = -1,
): number {
  const id = tree.branches.length;
  const parent = tree.branches[parentId];
  const foliage = parent !== undefined ? parent.foliage : foliageDensity(tree);
  tree.branches.push({
    id,
    parentId,
    trunkId: parentId >= 0 ? (tree.branches[parentId]?.trunkId ?? -1) : trunkId,
    originY: yCm,
    angle: angleDeg,
    length: lengthCm,
    girth: Math.max(2, lengthCm * 0.3),
    wired: false,
    bend: 0, // horizontal sweep (degrees, around world +z)
    bendV: 0, // vertical sweep (degrees, around horizontal axis perpendicular to initial direction)
    dead: false,
    foliage,
  });
  tree.revision++;
  return id;
}

/** The shape every trunk shares, the main trunk's and each secondary's. */
export interface TrunkShape {
  readonly heightCm: number;
  readonly girthMm: number;
  readonly taper: number;
  readonly movement: readonly TrunkMovement[];
}

/** The tree's trunks: the main trunk first, then the secondaries in `secondaryTrunks` order. */
export function allTrunks(tree: BonsaiTree): readonly TrunkShape[] {
  return [tree.trunk, ...tree.secondaryTrunks];
}

/** The trunk `trunkId` names: the main trunk for -1 or an index no secondary has. */
export function trunkShapeOf(tree: BonsaiTree, trunkId: number): TrunkShape {
  return tree.secondaryTrunks[trunkId] ?? tree.trunk;
}

/** A twig hangs off another branch (`parentId` is that branch's id); a trunk branch has `parentId` -1. */
export function isTwig(branch: Branch): boolean {
  return branch.parentId >= 0;
}

/**
 * The live branches that grow from the trunk itself, in `tree.branches` order.
 * Jin (dead) branches are left out, so they never count toward the branch
 * count, the style scores, the natural branch cap or the twig rolls.
 */
export function trunkBranches(tree: BonsaiTree): Branch[] {
  return tree.branches.filter((b) => !isTwig(b) && !b.dead);
}

/** How many trunk branches are jin (dead wood). */
export function deadBranchCount(tree: BonsaiTree): number {
  return tree.branches.filter((b) => !isTwig(b) && b.dead).length;
}

/** The twigs growing from branch `branchId`, in `tree.branches` order. */
export function twigsOf(tree: BonsaiTree, branchId: number): Branch[] {
  return tree.branches.filter((b) => b.parentId === branchId);
}

/** The branch a twig grows from; undefined for a trunk branch or a dangling parent id. */
export function parentBranch(tree: BonsaiTree, branch: Branch): Branch | undefined {
  return isTwig(branch) ? tree.branches[branch.parentId] : undefined;
}

/**
 * `branch` and the branches it grows from, out to its trunk branch. A dangling
 * or cyclic parent chain stops at the last branch reached.
 */
export function branchLineage(tree: BonsaiTree, branch: Branch): Branch[] {
  const lineage = [branch];
  let parent = parentBranch(tree, branch);
  while (parent !== undefined && lineage.length <= tree.branches.length) {
    lineage.push(parent);
    parent = parentBranch(tree, parent);
  }
  return lineage;
}

/**
 * How many branches `branch` is from the trunk: 0 for a trunk branch, 1 for a
 * twig on it, 2 for a twig on that twig, and so on.
 */
export function branchOrder(tree: BonsaiTree, branch: Branch): number {
  return branchLineage(tree, branch).length - 1;
}

/** Whether `branch` is branch `branchId` or grows from it at any depth. */
export function inSubtreeOf(tree: BonsaiTree, branch: Branch, branchId: number): boolean {
  return branchLineage(tree, branch).some((b) => b.id === branchId);
}

/**
 * Where `branch` meets its trunk, as a fraction of its own trunk's height (the
 * main trunk's, or the secondary trunk it grows on): its own origin, or its
 * trunk branch's for a twig at any depth.
 */
export function trunkAttachFraction(tree: BonsaiTree, branch: Branch): number {
  const lineage = branchLineage(tree, branch);
  const onTrunk = lineage[lineage.length - 1] ?? branch;
  return clamp(onTrunk.originY / trunkShapeOf(tree, onTrunk.trunkId).heightCm, 0, 1);
}

/**
 * Whether `branch` carries foliage: every live branch does, at any height on
 * its trunk, and so do its twigs. Dead wood (jin) carries none.
 */
export function branchCarriesFoliage(_tree: BonsaiTree, branch: Branch): boolean {
  return !branch.dead;
}

/**
 * Whether `branch` bears a foliage pad: it carries foliage and is a tip, with
 * no live twigs to pass it to, at any order. The viewer draws a pad on exactly
 * these, and the broom score reads where they sit.
 */
export function branchBearsPad(tree: BonsaiTree, branch: Branch): boolean {
  return branchCarriesFoliage(tree, branch) && twigsOf(tree, branch.id).every((t) => t.dead);
}

/** Something that holds foliage: a branch's pad, or the trunk tip. */
export interface FoliageHolder {
  foliage: number;
}

/**
 * The tree's foliage pads: the branches that bear one. A tree with none (a
 * bare seedling, or one whose branches are all jin) holds
 * foliage as the prototype's tree-wide density did, so its trunk tip counts
 * as its one pad.
 */
export function foliagePads(tree: BonsaiTree): FoliageHolder[] {
  const pads = tree.branches.filter((b) => branchBearsPad(tree, b));
  return pads.length > 0 ? pads : [tree.trunk];
}

/**
 * The tree's foliage density, 0..1: the mean of its pads' foliage, derived
 * and never stored. Equal pads read exactly as their shared value.
 */
export function foliageDensity(tree: BonsaiTree): number {
  const pads = foliagePads(tree);
  const first = pads[0]?.foliage ?? 0;
  if (pads.every((p) => p.foliage === first)) return first;
  return pads.reduce((sum, p) => sum + p.foliage, 0) / pads.length;
}

/**
 * The trunk tip and every live branch: the pads, and every place a pad can
 * move to as twigs sprout and are pruned. Tree-wide changes act on all of
 * them, so equal pads stay equal and a pad that moves on carries the tree's
 * foliage. Dead wood (jin) never leafs out again, so it is left as it is.
 */
function foliageHolders(tree: BonsaiTree): FoliageHolder[] {
  return [tree.trunk, ...tree.branches.filter((b) => !b.dead)];
}

/** Set every pad of the tree to `value`. */
export function setFoliage(tree: BonsaiTree, value: number): void {
  for (const h of foliageHolders(tree)) h.foliage = value;
}

/** Add `amount` to every pad of the tree, clamped to 0..1: a day's growth. */
export function growFoliage(tree: BonsaiTree, amount: number): void {
  for (const h of foliageHolders(tree)) h.foliage = clamp(h.foliage + amount, 0, 1);
}

/**
 * Thin pads by `amount`, never below 0. With `branchId`, only the pads
 * that branch carries: it and its twigs at every order, or the trunk tip when
 * no branch of the tree bears a pad. Without it, every pad.
 */
export function thinFoliage(tree: BonsaiTree, amount: number, branchId?: number): void {
  for (const h of padsOf(tree, branchId)) h.foliage = Math.max(0, h.foliage - amount);
}

/** Thicken pads by `amount`, never above 1; `branchId` picks the pads as `thinFoliage` does. */
export function thickenFoliage(tree: BonsaiTree, amount: number, branchId?: number): void {
  for (const h of padsOf(tree, branchId)) h.foliage = Math.min(1, h.foliage + amount);
}

/**
 * The live branches of branch `branchId`'s subtree: it and its twigs at every
 * order. A pad passes to twigs, or back to the parent, as twigs sprout and
 * are pruned, so all of them count, not only the ones bearing a pad now.
 */
export function strippableBranches(tree: BonsaiTree, branchId: number): Branch[] {
  return tree.branches.filter((b) => !b.dead && inSubtreeOf(tree, b, branchId));
}

/** Take every leaf off branch `branchId` and its twigs, at every order: their foliage goes to 0. */
export function stripFoliage(tree: BonsaiTree, branchId: number): void {
  for (const b of strippableBranches(tree, branchId)) b.foliage = 0;
}

function padsOf(tree: BonsaiTree, branchId?: number): FoliageHolder[] {
  if (branchId === undefined) return foliageHolders(tree);
  return foliagePads(tree)[0] === tree.trunk
    ? [tree.trunk]
    : tree.branches.filter((b) => inSubtreeOf(tree, b, branchId));
}

/**
 * obj_ui_tree_rename's Save: the name, clamped to MAX_TREE_NAME_LENGTH
 * characters as its Step clamped `keyboard_string`. Returns the name stored.
 */
export function renameTree(tree: BonsaiTree, name: string): string {
  tree.name = name.slice(0, MAX_TREE_NAME_LENGTH);
  return tree.name;
}

/** The style the score's style criterion measures against; '' clears it. Not morphology, so `revision` stays. */
export function setTargetStyle(tree: BonsaiTree, key: StyleKey | ''): void {
  tree.targetStyle = key;
}

export function markDirty(tree: BonsaiTree): void {
  tree.revision++;
}

/**
 * Records kept in each of the clip, prune and repot logs. Well below
 * `MAX_SAVE_HISTORY` in save.ts, so a log never reaches the load cap.
 */
export const TRAINING_LOG_KEEP = 500;

/** Append `record` to a log in place, dropping the oldest records past `TRAINING_LOG_KEEP`. */
export function appendToLog<T>(log: T[], record: T): void {
  log.push(record);
  if (log.length > TRAINING_LOG_KEEP) log.splice(0, log.length - TRAINING_LOG_KEEP);
}

/** A tree needs water below this level. */
export const WATER_NEEDS_BELOW = 30;

export function needsWater(tree: BonsaiTree): boolean {
  return tree.waterLevel < WATER_NEEDS_BELOW;
}

export function isDisplayed(state: GameState, tree: BonsaiTree): boolean {
  return displayedPedestalKey(state, tree) !== undefined;
}

/** The pedestal key for a displayed tree, or `undefined` if not displayed. */
export function displayedPedestalKey(state: GameState, tree: BonsaiTree): string | undefined {
  const { location } = potOf(state, tree);
  return location.startsWith(DISPLAYED_PREFIX)
    ? location.slice(DISPLAYED_PREFIX.length)
    : undefined;
}

export function isSold(state: GameState, tree: BonsaiTree): boolean {
  return isAt(state, tree, 'sold');
}

/** Where a carried tree is: the player holds one tree at a time. */
export const CARRIED = 'inventory';

/** Whether `tree`'s pot is at `location`. */
function isAt(state: GameState, tree: BonsaiTree, location: string): boolean {
  return potOf(state, tree).location === location;
}

/** The tree the player is carrying, if any. */
export function carriedTree(state: GameState): BonsaiTree | undefined {
  return state.trees.find((t) => isAt(state, t, CARRIED));
}

/** Trees standing on the floor of room `roomKey` (exact match, as the prototype's Room Start), in `state.trees` order. */
export function treesInRoom(state: GameState, roomKey: string): BonsaiTree[] {
  return state.trees.filter((t) => isAt(state, t, roomKey));
}

/** The tree displayed on pedestal `pedestalKey`, if any. */
export function treeOnPedestal(state: GameState, pedestalKey: string): BonsaiTree | undefined {
  return state.trees.find((t) => isAt(state, t, DISPLAYED_PREFIX + pedestalKey));
}

/**
 * Moves `tree`'s pot, and so every tree in it, to `location`: a room key, a
 * pedestal location, the carried place or `sold`.
 */
export function setLocation(state: GameState, tree: BonsaiTree, location: string): void {
  ownPot(state, tree).location = location;
}

/**
 * Picks `tree`'s pot, and every tree in it, up from the floor or a pedestal.
 * Refuses (false, nothing changed) while another pot is carried. Location is
 * not morphology, so `revision` stays.
 */
export function pickUpTree(state: GameState, tree: BonsaiTree): boolean {
  const carried = carriedTree(state);
  if (carried && carried !== tree && carried.potId !== tree.potId) return false;
  setLocation(state, tree, CARRIED);
  return true;
}

/** Displays the carried `tree` on an empty pedestal; false (nothing changed) otherwise. */
export function placeTree(state: GameState, tree: BonsaiTree, pedestalKey: string): boolean {
  if (!isAt(state, tree, CARRIED) || treeOnPedestal(state, pedestalKey)) return false;
  setLocation(state, tree, DISPLAYED_PREFIX + pedestalKey);
  return true;
}

/** Puts the carried `tree` down on the floor of room `roomKey`; false (nothing changed) if it is not carried. */
export function putDownTree(state: GameState, tree: BonsaiTree, roomKey: string): boolean {
  if (!isAt(state, tree, CARRIED)) return false;
  setLocation(state, tree, roomKey);
  return true;
}
