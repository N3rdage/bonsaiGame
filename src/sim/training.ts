/**
 * Training actions: branch wiring, wire removal, clipping, pruning, jin and
 * trunk wiring. Every mutation bumps `tree.revision` via `markDirty`.
 *
 * Ported from archive/gamemaker/scripts/scr_training/scr_training.gml.
 */

import { STRIP_BOOST_DAYS, spawnTwig, sproutRule } from './growth';
import { inventoryHas, inventoryRemove } from './inventory';
import { trunkBendRefusal } from './pots';
import { seasonForDay, seasonGrowthMultiplier, type Season } from './seasons';
import { getSpecies } from './species';
import {
  CUTTING_TRUNK_GIRTH_MM,
  CUTTING_TRUNK_HEIGHT_CM,
  appendToLog,
  branchBearsPad,
  deadBranchCount,
  inSubtreeOf,
  markDirty,
  stripFoliage,
  strippableBranches,
  thickenFoliage,
  thinFoliage,
} from './tree';
import { TUTORIAL_TRAIN, tutorialAdvanceIf } from './tutorial';
import type { BonsaiTree, Branch, GameState, Rng, WireRecord } from './types';

/** A wire removed sooner than this many days springs the bend back. */
export const WIRE_SET_DAYS = 56;
/** Fraction of the bend kept when a wire comes off before it set. */
const WIRE_SPRING_BACK = 0.3;
/** Degrees of bend a branch of zero girth takes safely. */
const SAFE_BEND_BASE_DEG = 60;
/** Degrees of safe bend lost per centimetre of branch girth. */
const SAFE_BEND_PER_CM_DEG = 20;
/** Vitality lost the moment a wire takes a branch past its safe bend. */
const UNSAFE_BEND_VITALITY_COST = 10;

/**
 * The largest combined bend (degrees) a branch of `girthMm` takes without
 * costing vitality. The prototype wrote `60 - girth * 20` with girth in
 * millimetres, which left the starter's 2.7 to 3.6 mm branches 6 degrees or
 * less (negative above 3 mm): the two thinner ones paid vitality on their
 * first 15-degree click, and the two thicker ones sat past a negative limit at
 * zero bend, so `applyWire` never saw them cross it and they never paid. By
 * decision (backlog #27, option B) the formula reads girth in centimetres, so
 * a 2 mm branch takes 56 degrees and a 3 cm branch none.
 */
export function maxSafeBendDeg(girthMm: number): number {
  return SAFE_BEND_BASE_DEG - (girthMm / 10) * SAFE_BEND_PER_CM_DEG;
}

/**
 * Wire a branch to a target bend (horizontal and vertical, degrees). Consumes
 * 1 wire; dead wood (jin) is refused without using one. Costs 10 vitality
 * only when the combined bend magnitude crosses into the unsafe zone (above
 * `maxSafeBendDeg`), not for staying there.
 */
export function applyWire(
  tree: BonsaiTree,
  state: GameState,
  branchId: number,
  targetBendDeg: number,
  targetBendVDeg = 0,
): boolean {
  const branch = tree.branches[branchId];
  if (branchId < 0 || branch === undefined || branch.dead) return false;
  if (!inventoryRemove(state.inventory, 'wire', 1)) return false;

  const oldBend = branch.bend;
  const oldBendV = branch.bendV;
  branch.wired = true;
  branch.bend = targetBendDeg;
  branch.bendV = targetBendVDeg;

  // One record per branch: a re-bend updates the active wire and keeps its
  // age, and a new wire first drops the removed records, which nothing reads.
  const active = activeWireForBranch(tree, branchId);
  if (active !== undefined) {
    active.bendTarget = targetBendDeg;
    active.bendTargetV = targetBendVDeg;
  } else {
    tree.wiresApplied = tree.wiresApplied.filter((w) => w.removedDay === -1);
    tree.wiresApplied.push({
      branchId,
      appliedDay: state.day,
      removedDay: -1,
      bendTarget: targetBendDeg,
      bendTargetV: targetBendVDeg,
    });
  }

  const maxSafe = maxSafeBendDeg(branch.girth);
  const oldMag = Math.sqrt(oldBend * oldBend + oldBendV * oldBendV);
  const newMag = Math.sqrt(targetBendDeg * targetBendDeg + targetBendVDeg * targetBendVDeg);
  if (oldMag <= maxSafe && newMag > maxSafe) {
    tree.vitality -= UNSAFE_BEND_VITALITY_COST;
  }

  markDirty(tree);
  tutorialAdvanceIf(state, TUTORIAL_TRAIN);
  return true;
}

/** Take the wire off a branch. Removed before it set, both bends spring back to 30%. */
export function removeWire(tree: BonsaiTree, state: GameState, branchId: number): void {
  const branch = tree.branches[branchId];
  if (branch === undefined) return;
  branch.wired = false;
  const wire = activeWireForBranch(tree, branchId);
  if (wire !== undefined) {
    wire.removedDay = state.day;
    const duration = wire.removedDay - wire.appliedDay;
    if (duration < WIRE_SET_DAYS) {
      branch.bend *= WIRE_SPRING_BACK;
      branch.bendV *= WIRE_SPRING_BACK;
    }
    // A save written when each bend click added a record can hold several
    // active ones for a branch; they all come off with the wire.
    for (const w of tree.wiresApplied) {
      if (w.branchId === branchId && w.removedDay === -1) w.removedDay = state.day;
    }
  }
  markDirty(tree);
}

/** The branch's wire record that has not been removed yet, if any. */
export function activeWireForBranch(tree: BonsaiTree, branchId: number): WireRecord | undefined {
  return tree.wiresApplied.find((w) => w.branchId === branchId && w.removedDay === -1);
}

/**
 * Shorten a branch by `amountCm` (minimum length 1 cm); thins the pads it carries
 * (`thinFoliage`) by 0.05 unless it is dead wood; a spring Clip on a species with
 * `springClipDensity` (pine candling) thickens them instead.
 */
export function clipBranch(
  tree: BonsaiTree,
  state: GameState,
  branchId: number,
  amountCm: number,
): boolean {
  const branch = tree.branches[branchId];
  if (branchId < 0 || branch === undefined) return false;

  branch.length = Math.max(1, branch.length - amountCm);
  if (!branch.dead) {
    const candling = getSpecies(tree.speciesKey).springClipDensity;
    if (candling !== undefined && seasonForDay(state.day) === 'spring') {
      thickenFoliage(tree, candling, branchId);
    } else {
      thinFoliage(tree, 0.05, branchId);
    }
  }

  appendToLog(tree.clipsHistory, { branchId, day: state.day, amount: amountCm });

  markDirty(tree);
  tutorialAdvanceIf(state, TUTORIAL_TRAIN);
  return true;
}

/** Centimetres a pinch takes off a branch's or twig's soft tip (minimum length 1 cm, like a clip). */
export const PINCH_REMOVES_CM = 0.3;
/** Chance a pinch on an eligible branch or twig starts a twig on it, times the season's growth multiplier. */
export const PINCH_TWIG_CHANCE = 0.3;
/** Days before the same branch can be pinched again. */
export const PINCH_COOLDOWN_DAYS = 7;

export type PinchStatus = 'ok' | 'twig' | 'cooling' | 'no_branch';

/** Whether branch `branchId` can be pinched today: a live branch (dead wood has no soft tip), then its cooldown. */
export function pinchCheck(tree: BonsaiTree, branchId: number, state: GameState): PinchStatus {
  if (tree.branches[branchId]?.dead !== false) return 'no_branch';
  const cooling = tree.pinchesHistory.some(
    (p) => p.branchId === branchId && state.day - p.day < PINCH_COOLDOWN_DAYS,
  );
  return cooling ? 'cooling' : 'ok';
}

/**
 * Pinch a branch's or twig's soft tip: shortens it by PINCH_REMOVES_CM and,
 * on a branch or twig that can still sprout (`sproutRule`: below
 * MAX_TWIG_ORDER, long enough for its order and short of
 * its order's `maxTwigs`), may start a twig on it, one order deeper
 * (PINCH_TWIG_CHANCE times the season's growth multiplier, so never while the
 * species is dormant). Needs no consumable and leaves foliage density alone.
 * Returns 'twig' when a twig started, 'ok' when only the tip came off, and
 * changes nothing when `pinchCheck` refuses.
 */
export function pinchBranch(
  tree: BonsaiTree,
  state: GameState,
  branchId: number,
  rng: Rng = Math.random,
): PinchStatus {
  const status = pinchCheck(tree, branchId, state);
  const branch = tree.branches[branchId];
  if (status !== 'ok' || branch === undefined) return status;

  branch.length = Math.max(1, branch.length - PINCH_REMOVES_CM);
  // Records only time the cooldown, so the ones it no longer needs go: the
  // history stays as long as the branches pinched in the last week.
  tree.pinchesHistory = tree.pinchesHistory.filter((p) => state.day - p.day < PINCH_COOLDOWN_DAYS);
  tree.pinchesHistory.push({ branchId, day: state.day });

  let result: PinchStatus = 'ok';
  if (sproutRule(tree, branch) !== undefined) {
    const species = getSpecies(tree.speciesKey);
    const seasonMult = seasonGrowthMultiplier(species.seasonsActive, seasonForDay(state.day));
    if (rng() < PINCH_TWIG_CHANCE * seasonMult) {
      spawnTwig(tree, branchId, rng);
      result = 'twig';
    }
  }

  markDirty(tree);
  tutorialAdvanceIf(state, TUTORIAL_TRAIN);
  return result;
}

/** Seasons a branch can be stripped of its leaves in: the tree is growing and the leaves come back. */
export const STRIP_SEASONS: readonly Season[] = ['spring', 'summer'];

/** Vitality a strip costs the tree; about a week of good care (`VITALITY_RECOVERY_PER_DAY`, 0.3 a day) earns it back. */
export const STRIP_VITALITY_COST = 2;

export type StripStatus = 'ok' | 'out_of_season' | 'no_branch' | 'bare';

/**
 * Whether branch `branchId` can be stripped now: the season first, then that
 * the branch is live, then that a pad it or a twig of it bears (`branchBearsPad`)
 * still has leaves: the foliage a branch with live twigs holds for them is not drawn, so it does not count.
 */
export function stripCheck(tree: BonsaiTree, branchId: number, state: GameState): StripStatus {
  if (!STRIP_SEASONS.includes(seasonForDay(state.day))) return 'out_of_season';
  if (tree.branches[branchId]?.dead !== false) return 'no_branch';
  const pads = strippableBranches(tree, branchId).filter((b) => branchBearsPad(tree, b));
  return pads.every((b) => b.foliage === 0) ? 'bare' : 'ok';
}

/**
 * Strip a branch's or twig's leaves: its foliage and its twigs', at every
 * order, goes to 0 and the tree loses STRIP_VITALITY_COST vitality. The
 * wood stays alive (it is not jin), so the leaves grow back with the daily
 * foliage growth, and for STRIP_BOOST_DAYS it and its twigs sprout twigs
 * STRIP_TWIG_BOOST times as often (`stripBoostFor`). Needs no consumable. Refuses, changing nothing and costing
 * nothing, unless `stripCheck` is `ok`.
 */
export function stripBranch(tree: BonsaiTree, state: GameState, branchId: number): StripStatus {
  const status = stripCheck(tree, branchId, state);
  if (status !== 'ok') return status;

  stripFoliage(tree, branchId);
  tree.vitality = Math.max(0, tree.vitality - STRIP_VITALITY_COST);
  // Records only time the twig boost, so the ones past it go: the history
  // stays as long as the branches stripped in the last STRIP_BOOST_DAYS.
  tree.stripsHistory = tree.stripsHistory.filter((s) => state.day - s.day < STRIP_BOOST_DAYS);
  tree.stripsHistory.push({ branchId, day: state.day });

  markDirty(tree);
  tutorialAdvanceIf(state, TUTORIAL_TRAIN);
  return 'ok';
}

/** Seasons a branch can be pruned (removed) in; clipping is year-round (backlog #76, option A). */
export const PRUNE_SEASONS: readonly Season[] = ['winter'];

/** Whether `day` falls in one of `PRUNE_SEASONS`. */
export function isPruneSeason(day: number): boolean {
  return PRUNE_SEASONS.includes(seasonForDay(day));
}

export type PruneStatus = 'ok' | 'out_of_season' | 'no_branch';

/** Whether branch `branchId` can be pruned now: the season first, then the branch. */
export function pruneCheck(tree: BonsaiTree, branchId: number, state: GameState): PruneStatus {
  if (!isPruneSeason(state.day)) return 'out_of_season';
  if (branchId < 0 || branchId >= tree.branches.length) return 'no_branch';
  return 'ok';
}

/**
 * Remove a branch and its twigs, at every order, and renumber the survivors;
 * thins foliage by 0.1. Dead wood (jin) is removed like any branch.
 * Refuses, changing nothing, unless `pruneCheck` is `ok`.
 */
export function pruneBranch(tree: BonsaiTree, state: GameState, branchId: number): boolean {
  if (pruneCheck(tree, branchId, state) !== 'ok') return false;
  removeBranches(tree, state, (b) => inSubtreeOf(tree, b, branchId));
  thinFoliage(tree, 0.1);

  appendToLog(tree.prunesHistory, { branchId, day: state.day });

  markDirty(tree);
  tutorialAdvanceIf(state, TUTORIAL_TRAIN);
  return true;
}

/**
 * The most jin (dead trunk branches) a tree carries. Real bonsai have a few
 * jins, not dozens, and the cap keeps a tree's branch count far below
 * `MAX_SAVE_BRANCHES`: live trunk branches top out at `MAX_NATURAL_BRANCHES`
 * plus the twigs each of `MAX_SECONDARY_TRUNKS` raises turns into trunk
 * branches, each branch and twig below `MAX_TWIG_ORDER` with up to its
 * order's `maxTwigs` twigs, plus this many dead. Dead wood is left out of `trunkBranches`, so without a cap
 * every jin would free a slot for a new live branch.
 */
export const MAX_DEAD_BRANCHES = 5;

/** The most trunks a tree carries beside the main one (`secondaryTrunks`). */
export const MAX_SECONDARY_TRUNKS = 4;

/**
 * Make a branch jin: it stays on the tree as dead wood, bare and bleached
 * (`dead`), and never grows, twigs or leafs out again. Its twigs, at every
 * order, are cut away as a prune cuts them, its wire comes off holding the bend (dead wood keeps
 * its shape), and foliage thins by 0.1 as for a prune. Pruning's season gate
 * applies. Refuses, changing nothing, unless `pruneCheck` is `ok`, the tree
 * carries fewer than `MAX_DEAD_BRANCHES` jins (pruning one away frees a
 * place) and the branch is a live trunk branch: a twig is too slight to leave
 * as dead wood, and the pad and twig rules read every twig as live.
 */
export function jinBranch(tree: BonsaiTree, state: GameState, branchId: number): boolean {
  if (pruneCheck(tree, branchId, state) !== 'ok') return false;
  const branch = tree.branches[branchId];
  if (branch === undefined || branch.dead || branch.parentId !== -1) return false;
  if (deadBranchCount(tree) >= MAX_DEAD_BRANCHES) return false;

  for (const w of tree.wiresApplied) {
    if (w.branchId === branchId && w.removedDay === -1) w.removedDay = state.day;
  }
  branch.wired = false;
  branch.dead = true;
  removeBranches(tree, state, (b) => b.id !== branchId && inSubtreeOf(tree, b, branchId));
  thinFoliage(tree, 0.1);

  markDirty(tree);
  tutorialAdvanceIf(state, TUTORIAL_TRAIN);
  return true;
}

/**
 * Cut secondary trunk `trunkId` away at its base, with every branch and twig
 * on it; the survivors are renumbered as a prune renumbers them, and branches
 * on later secondaries follow their trunk's new index. Foliage thins by 0.1
 * as for a prune. The main trunk cannot be cut. Pruning's season gate
 * applies: refuses, changing nothing, outside `PRUNE_SEASONS` or when
 * `trunkId` names no secondary.
 */
export function pruneTrunk(tree: BonsaiTree, state: GameState, trunkId: number): boolean {
  if (!isPruneSeason(state.day)) return false;
  if (trunkId < 0 || trunkId >= tree.secondaryTrunks.length) return false;
  removeBranches(tree, state, (b) => b.trunkId === trunkId);
  for (const b of tree.branches) {
    if (b.trunkId > trunkId) b.trunkId -= 1;
  }
  tree.secondaryTrunks.splice(trunkId, 1);
  thinFoliage(tree, 0.1);

  markDirty(tree);
  tutorialAdvanceIf(state, TUTORIAL_TRAIN);
  return true;
}

/** A branch can be raised as a trunk only from this fraction of the main trunk's height or lower. */
export const RAISE_MAX_ORIGIN_FRACTION = 1 / 3;
/** Seasons a branch can be raised as a trunk in. */
export const RAISE_SEASONS: readonly Season[] = ['spring', 'summer'];

export type RaiseStatus =
  'ok' | 'no_branch' | 'jin' | 'twig' | 'too_high' | 'full' | 'out_of_season' | 'no_wire';

/**
 * Whether branch `branchId` can be raised as a trunk now: the branch first (a
 * live trunk branch on the main trunk from its lowest third; a branch on a
 * secondary trunk reads as too high), then room for another trunk, the season
 * and last the wire.
 */
export function raiseTrunkCheck(tree: BonsaiTree, branchId: number, state: GameState): RaiseStatus {
  const branch = tree.branches[branchId];
  if (branchId < 0 || branch === undefined) return 'no_branch';
  if (branch.dead) return 'jin';
  if (branch.parentId !== -1) return 'twig';
  if (branch.trunkId !== -1) return 'too_high';
  if (branch.originY > tree.trunk.heightCm * RAISE_MAX_ORIGIN_FRACTION) return 'too_high';
  if (tree.secondaryTrunks.length >= MAX_SECONDARY_TRUNKS) return 'full';
  if (!RAISE_SEASONS.includes(seasonForDay(state.day))) return 'out_of_season';
  if (!inventoryHas(state.inventory, 'wire', 1)) return 'no_wire';
  return 'ok';
}

/**
 * Raise a low branch as a secondary trunk, for 1 wire. The new trunk leaves
 * the main one where the branch did, toward the branch's heading, as long and
 * as thick as the branch, with the main trunk's taper and no movement. The
 * branch's twigs become the new trunk's branches at the same distance along
 * it, each keeping its own twigs one order shallower; the branch itself leaves `tree.branches` (its wire comes off with it)
 * and the survivors are renumbered. Refuses, changing nothing and using no
 * wire, unless `raiseTrunkCheck` is `ok`.
 */
export function raiseAsTrunk(tree: BonsaiTree, state: GameState, branchId: number): RaiseStatus {
  const status = raiseTrunkCheck(tree, branchId, state);
  const branch = tree.branches[branchId];
  if (status !== 'ok' || branch === undefined) return status;
  if (!inventoryRemove(state.inventory, 'wire', 1)) return 'no_wire';

  const trunkId = tree.secondaryTrunks.length;
  tree.secondaryTrunks.push({
    heightCm: branch.length,
    girthMm: branch.girth,
    taper: tree.trunk.taper,
    movement: [],
    originCm: branch.originY,
    angleDeg: ((branch.angle % 360) + 360) % 360,
  });
  const carried = tree.branches.filter((b) => b !== branch && inSubtreeOf(tree, b, branchId));
  for (const b of carried) {
    b.trunkId = trunkId;
    if (b.parentId === branchId) b.parentId = -1;
  }
  removeBranches(tree, state, (b) => b.id === branchId);

  markDirty(tree);
  tutorialAdvanceIf(state, TUTORIAL_TRAIN);
  return 'ok';
}

/**
 * A cutting planted as a trunk points this many degrees round from the main
 * trunk's base heading, so the two lean away from each other.
 */
export const CUTTING_TRUNK_HEADING_OFFSET_DEG = 180;

export type CuttingTrunkStatus = 'ok' | 'not_juniper' | 'full' | 'no_cutting';

/**
 * Whether a juniper cutting from the inventory can be planted as a trunk of
 * `tree`: only a juniper takes a cutting, there must be room for another
 * trunk, and a cutting must be in stock. The season is the repot's own gate.
 */
export function cuttingTrunkCheck(tree: BonsaiTree, state: GameState): CuttingTrunkStatus {
  if (tree.speciesKey !== 'juniper') return 'not_juniper';
  if (tree.secondaryTrunks.length >= MAX_SECONDARY_TRUNKS) return 'full';
  if (!inventoryHas(state.inventory, 'cutting_juniper', 1)) return 'no_cutting';
  return 'ok';
}

/**
 * Plant a juniper cutting from the inventory at the soil as a secondary trunk,
 * as tall and thick as a fresh cutting's trunk, with the main trunk's taper,
 * no movement and a heading `CUTTING_TRUNK_HEADING_OFFSET_DEG` from the main
 * trunk's. Consumes the cutting. Refuses, changing nothing, unless
 * `cuttingTrunkCheck` is `ok`. The repot's season gate is `repotTree`'s.
 */
export function plantCuttingAsTrunk(tree: BonsaiTree, state: GameState): CuttingTrunkStatus {
  const status = cuttingTrunkCheck(tree, state);
  if (status !== 'ok') return status;
  if (!inventoryRemove(state.inventory, 'cutting_juniper', 1)) return 'no_cutting';
  tree.secondaryTrunks.push({
    heightCm: CUTTING_TRUNK_HEIGHT_CM,
    girthMm: CUTTING_TRUNK_GIRTH_MM,
    taper: tree.trunk.taper,
    movement: [],
    originCm: 0,
    angleDeg: (((tree.trunk.baseAngleDeg + CUTTING_TRUNK_HEADING_OFFSET_DEG) % 360) + 360) % 360,
  });
  markDirty(tree);
  return 'ok';
}

/**
 * Drop the branches `drop` picks and renumber the survivors in order, keeping
 * the training histories aligned with the new ids.
 */
function removeBranches(tree: BonsaiTree, state: GameState, drop: (b: Branch) => boolean): void {
  // Survivors are renumbered in order and a twig's parentId follows its
  // parent's new id; every other field, `dead` included, stays as it was.
  const newId = new Map<number, number>();
  const kept = tree.branches.filter((b) => !drop(b));
  kept.forEach((b, i) => newId.set(b.id, i));
  for (const b of kept) {
    b.id = newId.get(b.id) ?? -1;
    if (b.parentId >= 0) b.parentId = newId.get(b.parentId) ?? -1;
  }
  tree.branches = kept;
  // Keep history ids aligned with the renumbered branches. The prototype did
  // not, so after a prune its wire records pointed at the wrong branch; a
  // removed branch's wire is retired (it left with the branch) and the rest
  // follow their branch's new id. Prune records are a log and keep the id as
  // it was on the day.
  for (const w of tree.wiresApplied) {
    if (w.branchId < 0) continue;
    const id = newId.get(w.branchId) ?? -1;
    if (id === -1 && w.removedDay === -1) w.removedDay = state.day;
    w.branchId = id;
  }
  for (const c of tree.clipsHistory) {
    if (c.branchId >= 0) c.branchId = newId.get(c.branchId) ?? -1;
  }
  // Pinch records only time the cooldown, so a removed branch's go with it.
  tree.pinchesHistory = tree.pinchesHistory.flatMap((p) => {
    const id = newId.get(p.branchId);
    return id === undefined ? [] : [{ branchId: id, day: p.day }];
  });
  // Strip records only time the twig boost, so a removed branch's go with it.
  tree.stripsHistory = tree.stripsHistory.flatMap((s) => {
    const id = newId.get(s.branchId);
    return id === undefined ? [] : [{ branchId: id, day: s.day }];
  });
}

/**
 * Add a bend event at `heightCm` (along that trunk's own arc) toward
 * `angleDeg` to trunk `trunkId`: -1, the default, for the main trunk, else a
 * secondary's index. Consumes 1 wire. A bend that would put more of the trunks
 * inside the pot is refused (see `trunkBendRefusal`), as is a `trunkId` that
 * names no trunk: nothing changes and no wire is used.
 */
export function wireTrunk(
  tree: BonsaiTree,
  state: GameState,
  heightCm: number,
  angleDeg: number,
  trunkId = -1,
): boolean {
  const trunk = trunkId === -1 ? tree.trunk : tree.secondaryTrunks[trunkId];
  if (trunk === undefined) return false;
  if (trunkBendRefusal(tree, state, heightCm, angleDeg, trunkId) !== null) return false;
  if (!inventoryRemove(state.inventory, 'wire', 1)) return false;
  trunk.movement.push({ y: heightCm, angleDeg });
  markDirty(tree);
  tutorialAdvanceIf(state, TUTORIAL_TRAIN);
  return true;
}
