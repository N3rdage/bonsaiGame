/**
 * Daily growth tick and the care actions that feed it: watering, fertilising,
 * repotting and the fertiliser-paid time skip.
 *
 * Ported from archive/gamemaker/scripts/scr_growth/scr_growth.gml.
 * Skipped: `advance_day_all_trees` (lives in world.ts, it needs scoring) and
 * `pot_palette` (rendering). `mesh_dirty = true` becomes `markDirty(tree)`.
 */

import { clamp } from './vec3';
import { inventoryHas, inventoryRemove } from './inventory';
import {
  MAX_FOREST_TREES,
  baseHeading,
  baseLean,
  inForest,
  isForestShape,
  markRepotted,
  moveToNewPot,
  ownPot,
  placeTreesInPot,
  potOf,
  removePot,
  setPot,
  treesInPot,
} from './pots';
import {
  seasonForDay,
  seasonGrowthMultiplier,
  seasonWaterMultiplier,
  type Season,
} from './seasons';
import {
  overRockCheck,
  plantOverNewRock,
  removeRoot as removeRockRoot,
  removeRootCheck,
  rootPathLengthCm,
  uncoverCheck,
  uncoverCheckAfterRemoval,
  uncoverRoots,
  uncoverStepsValid,
} from './rock';
import { getSpecies } from './species';
import { cuttingTrunkCheck, plantCuttingAsTrunk } from './training';
import {
  CARRIED,
  DISPLAYED_PREFIX,
  addBranch,
  allTrunks,
  appendToLog,
  branchOrder,
  growFoliage,
  inSubtreeOf,
  isTwig,
  markDirty,
  trunkBranches,
  trunkShapeOf,
  twigsOf,
} from './tree';
import type {
  BonsaiTree,
  Branch,
  GameState,
  InventoryKey,
  PotShape,
  PotTier,
  Rng,
  SoilTier,
} from './types';

/**
 * Vigor slowly falls as the pot ages; repotting resets it to REPOT_VIGOR. Floored so a
 * neglected tree goes sluggish (growth scales with vigor/50) but never freezes.
 * Time-based like ageDays, so it applies on isolated/skip ticks too.
 */
export const VIGOR_DRIFT_PER_DAY = 0.2;
export const VIGOR_FLOOR = 10;

/** A tree is dry below this water level and loses VITALITY_LOSS_DRY a day. */
export const WATER_DRY_BELOW = 10;
/** A tree is waterlogged above this water level and loses VITALITY_LOSS_WET a day. */
export const WATER_WET_ABOVE = 90;
/**
 * Water one pour adds, capped at 100. One pour on a tree under the needs-water
 * line (WATER_NEEDS_BELOW) lands in the good band; a second pour on a wet tree
 * tips it over WATER_WET_ABOVE.
 */
export const WATER_POUR = 40;
/** Vitality lost a day while dry, and while waterlogged (premium soil halves both). */
export const VITALITY_LOSS_DRY = 2;
export const VITALITY_LOSS_WET = 1;
/** Vitality regained a day while the water level sits between the two thresholds. */
export const VITALITY_RECOVERY_PER_DAY = 0.3;
/** The vigor a repot resets a tree to. */
export const REPOT_VIGOR = 50;

/** Premium soil (soilTier 1) ages slower and softens water-stress penalties. */
export const PREMIUM_SOIL_DRIFT_MULT = 0.5;
export const PREMIUM_SOIL_STRESS_MULT = 0.5;

/** Minimum days between repots. */
export const REPOT_COOLDOWN_DAYS = 60;
/** The seasons a tree can be repotted in. */
export const REPOT_SEASONS: readonly Season[] = ['spring'];

/** A secondary trunk grows no taller than this fraction of the main trunk's height. */
export const SECONDARY_TRUNK_MAX_HEIGHT_FRACTION = 0.9;

/** A branch's full lengthening, cm a day, before the growth multiplier and the slowdown. */
export const BRANCH_GROWTH_CM_PER_DAY = 0.1;
/** The slowest a branch lengthens, as a fraction of full speed: a twentieth, so clipping still shapes it. */
export const BRANCH_GROWTH_FLOOR = 0.05;

/**
 * How much of full speed a branch of length `lengthCm` lengthens at, given
 * `reachCm`, its trunk's height (for a twig, its parent branch's length). A
 * short branch grows at full speed and slows in a straight line as it nears
 * that reach, down to a twentieth of full speed from 95% of it on. It never
 * stops, so a long branch still answers to clipping. The trunk grows a fifth
 * as fast as a branch, so a branch left alone settles at about 0.83 of its
 * trunk's height whatever the season or vigour. A reach of zero or less gives
 * the floor.
 */
export function branchGrowthFactor(lengthCm: number, reachCm: number): number {
  if (reachCm <= 0) return BRANCH_GROWTH_FLOOR;
  return Math.max(BRANCH_GROWTH_FLOOR, 1 - lengthCm / reachCm);
}

/** Natural branch spawning stops once a tree has this many trunk branches across all its trunks (twigs aside). */
export const MAX_NATURAL_BRANCHES = 15;

/** A trunk branch this long (cm) or longer sprouts twigs. */
export const TWIG_MIN_PARENT_CM = 4;
/** Daily chance per eligible branch of a new twig, times the growth multiplier. */
export const TWIG_SPAWN_CHANCE = 0.05;
/** A branch stops sprouting twigs once it has this many. */
export const MAX_TWIGS_PER_BRANCH = 4;
/** A new twig's length range, cm. */
export const TWIG_MIN_CM = 1;
export const TWIG_MAX_CM = 2;
/** Degrees either side of its parent's heading a twig turns, alternating sides. */
export const TWIG_ANGLE_MIN_DEG = 20;
export const TWIG_ANGLE_MAX_DEG = 60;
/** Fraction along the parent of the first twig, and the step to each next one (±0.05 jitter). */
export const TWIG_FIRST_AT = 0.4;
export const TWIG_STEP = 0.15;

/**
 * How twigs of one order grow: the length (cm) their parent must reach to
 * sprout one, the parent's daily chance of a new one (times the growth
 * multiplier), and a new twig's length range, cm.
 */
export interface TwigOrderRule {
  readonly minParentCm: number;
  readonly spawnChance: number;
  readonly minCm: number;
  readonly maxCm: number;
  /** The parent stops sprouting twigs of this order once it carries this many. */
  readonly maxTwigs: number;
}

/**
 * Twigs grow twigs (ramification), each order shorter and slower than the one
 * it grows from. Entry `i` is the rule for twigs of order `i + 1`, sprouted by
 * a branch of order `i`: a trunk branch (order 0) grows order-1 twigs by the
 * TWIG_* numbers above, an order-1 twig order-2 ones, an order-2 twig order-3
 * ones, and an order-3 twig none. A twig carries at most 2 twigs, so a fully
 * ramified trunk branch ends in 16 tips (pads), which keeps the leaves a tree
 * draws within a few times what a tree with order-1 twigs only draws.
 */
export const TWIG_ORDER_RULES: readonly TwigOrderRule[] = [
  {
    minParentCm: TWIG_MIN_PARENT_CM,
    spawnChance: TWIG_SPAWN_CHANCE,
    minCm: TWIG_MIN_CM,
    maxCm: TWIG_MAX_CM,
    maxTwigs: MAX_TWIGS_PER_BRANCH,
  },
  { minParentCm: 3, spawnChance: 0.03, minCm: 0.6, maxCm: 1.2, maxTwigs: 2 },
  { minParentCm: 2, spawnChance: 0.02, minCm: 0.4, maxCm: 0.8, maxTwigs: 2 },
];
/** The deepest twig order; a twig of this order never sprouts. */
export const MAX_TWIG_ORDER = TWIG_ORDER_RULES.length;

/**
 * The rule for the twigs `branch` would sprout now, or undefined when it
 * cannot: dead wood, a twig of MAX_TWIG_ORDER, a branch shorter than the
 * rule's `minParentCm`, or one already carrying the rule's `maxTwigs`.
 */
export function sproutRule(tree: BonsaiTree, branch: Branch): TwigOrderRule | undefined {
  const rule = TWIG_ORDER_RULES[branchOrder(tree, branch)];
  if (rule === undefined || branch.dead || branch.length < rule.minParentCm) return undefined;
  return twigsOf(tree, branch.id).length < rule.maxTwigs ? rule : undefined;
}

/** Days after a strip (training.ts `stripBranch`) that the stripped branch and its twigs sprout twigs faster. */
export const STRIP_BOOST_DAYS = 28;
/** What a strip multiplies its branch's and twigs' daily twig chance by, inside STRIP_BOOST_DAYS. */
export const STRIP_TWIG_BOOST = 3;

/**
 * The multiplier on `branch`'s daily twig chance on day `day`:
 * STRIP_TWIG_BOOST when it, or a branch it grows from at any order, was
 * stripped in the last STRIP_BOOST_DAYS (twigs sprouted since included), else 1.
 * A strip dated after `day`, which only a hand-edited save could hold, boosts nothing.
 */
export function stripBoostFor(tree: BonsaiTree, branch: Branch, day: number): number {
  const boosted = tree.stripsHistory.some(
    (s) => s.day <= day && day - s.day < STRIP_BOOST_DAYS && inSubtreeOf(tree, branch, s.branchId),
  );
  return boosted ? STRIP_TWIG_BOOST : 1;
}

/**
 * A root on a rock grows this many cm a day, times the growth multiplier, the
 * rate a branch lengthens. A juniper kept watered and repotted each spring
 * runs a root down an 8 cm high, 10 cm wide rock (`rootPathLengthCm` 13 cm)
 * to the soil in its second year.
 */
export const ROOT_GROWTH_CM_PER_DAY = 0.1;
/** A root keeps growing this far past the rock's foot into the soil, cm, and stops. */
export const ROOT_SOIL_REACH_CM = 3;
/** A root on a rock thickens this many mm a day, times the growth multiplier, up to the main trunk's girth. */
export const ROOT_GIRTH_MM_PER_DAY = 0.02;

/** A fertiliser dose lasts this many days and multiplies growth by FERTILIZER_MULT. */
export const FERTILIZER_DAYS = 7;
export const FERTILIZER_MULT = 1.5;

/** GML random_range(a, b) over a [0, 1) source. */
function randomRange(rng: Rng, a: number, b: number): number {
  return a + rng() * (b - a);
}

/**
 * Advance one tree by one day. `isolated` ticks (time skip) skip water decay.
 * Uses `state.day` for the fertiliser window and the season.
 */
export function treeDailyTick(
  tree: BonsaiTree,
  state: GameState,
  isolated = false,
  rng: Rng = Math.random,
): void {
  const species = getSpecies(tree.speciesKey);
  const season = seasonForDay(state.day);
  tree.ageDays++;

  const driftMult = potOf(state, tree).soil === 1 ? PREMIUM_SOIL_DRIFT_MULT : 1;
  tree.vigor = Math.max(VIGOR_FLOOR, tree.vigor - VIGOR_DRIFT_PER_DAY * driftMult);

  if (!isolated) {
    // Water pulls harder in summer, barely in winter.
    tree.waterLevel = Math.max(
      0,
      tree.waterLevel - species.waterNeed * 5 * seasonWaterMultiplier(season),
    );
  }

  const stressMult = potOf(state, tree).soil === 1 ? PREMIUM_SOIL_STRESS_MULT : 1;
  if (tree.waterLevel < WATER_DRY_BELOW) {
    const scorch = season === 'summer' ? (species.summerDroughtMultiplier ?? 1) : 1;
    tree.vitality -= VITALITY_LOSS_DRY * scorch * stressMult;
  } else if (tree.waterLevel > WATER_WET_ABOVE) tree.vitality -= VITALITY_LOSS_WET * stressMult;
  else tree.vitality = Math.min(100, tree.vitality + VITALITY_RECOVERY_PER_DAY);
  tree.vitality = clamp(tree.vitality, 0, 100);

  // 0 = dormant (no morphology change this tick).
  let growthMult =
    (tree.vitality / 100) *
    (tree.vigor / 50) *
    species.growthRate *
    seasonGrowthMultiplier(species.seasonsActive, season);
  if (state.day < tree.fertilizedUntilDay) growthMult *= FERTILIZER_MULT;

  if (tree.trunk.heightCm < species.maxTrunkCm) {
    tree.trunk.heightCm += 0.02 * growthMult;
  }
  tree.trunk.girthMm += 0.05 * growthMult;
  const secondaryCap = tree.trunk.heightCm * SECONDARY_TRUNK_MAX_HEIGHT_FRACTION;
  for (const secondary of tree.secondaryTrunks) {
    if (secondary.heightCm < secondaryCap) {
      secondary.heightCm = Math.min(secondaryCap, secondary.heightCm + 0.02 * growthMult);
    }
    secondary.girthMm += 0.05 * growthMult;
  }

  growRoots(tree, growthMult);

  // Reaches come from the lengths at the start of the day, so a twig is
  // measured against its parent's length whichever of the two grows first.
  const startLengths = tree.branches.map((b) => b.length);
  for (const branch of tree.branches) {
    if (branch.dead) continue;
    const reachCm = isTwig(branch)
      ? (startLengths[branch.parentId] ?? 0)
      : trunkShapeOf(tree, branch.trunkId).heightCm;
    branch.length +=
      BRANCH_GROWTH_CM_PER_DAY * growthMult * branchGrowthFactor(branch.length, reachCm);
    branch.girth += 0.01 * growthMult;
  }

  // rng is drawn before the branch-count check, matching GML evaluation order.
  if (rng() < 0.1 * growthMult && trunkBranches(tree).length < MAX_NATURAL_BRANCHES) {
    spawnBranchNaturally(tree, rng);
  }

  // Twig rolls come after, and only for eligible branches, so a tree with
  // none draws exactly the sequence it did before twigs existed. Trunk
  // branches roll first, then the twigs, so a tree with no twig long enough
  // to sprout draws what it did before twigs grew twigs. A recent strip
  // multiplies the chance, never the number of draws.
  for (const branch of [...trunkBranches(tree), ...tree.branches.filter(isTwig)]) {
    const rule = sproutRule(tree, branch);
    if (
      rule !== undefined &&
      rng() < rule.spawnChance * growthMult * stripBoostFor(tree, branch, state.day)
    ) {
      spawnTwig(tree, branch.id, rng);
    }
  }

  growFoliage(tree, 0.01 * growthMult);
  markDirty(tree);
}

/**
 * Lengthen each root of a tree on a rock toward ROOT_SOIL_REACH_CM past the
 * rock's foot and thicken it toward the main trunk's girth, both scaled by
 * `growthMult`, the trunk's. How much of a root shows (`exposedCm`) is left
 * as it is. A tree with no rock draws nothing and changes nothing.
 */
function growRoots(tree: BonsaiTree, growthMult: number): void {
  if (tree.rock === null) return;
  const reach = rootPathLengthCm(tree.rock) + ROOT_SOIL_REACH_CM;
  for (const root of tree.roots) {
    root.lengthCm = Math.max(
      root.lengthCm,
      Math.min(reach, root.lengthCm + ROOT_GROWTH_CM_PER_DAY * growthMult),
    );
    root.girthMm = Math.min(tree.trunk.girthMm, root.girthMm + ROOT_GIRTH_MM_PER_DAY * growthMult);
  }
}

/**
 * Add a trunk branch at a height/angle that spreads branches up and around its
 * trunk. With secondary trunks, the trunk is drawn first, in proportion to each
 * trunk's height; a single-trunk tree draws no value for it. Height, side and
 * spacing then follow the chosen trunk's own height and branches.
 */
export function spawnBranchNaturally(tree: BonsaiTree, rng: Rng = Math.random): void {
  const trunkId = tree.secondaryTrunks.length > 0 ? pickTrunk(tree, rng()) : -1;
  const count = trunkBranches(tree).filter((b) => b.trunkId === trunkId).length;
  const trunkH = trunkShapeOf(tree, trunkId).heightCm;

  let targetT = 0.3 + count * 0.08 + randomRange(rng, -0.05, 0.05);
  targetT = clamp(targetT, 0.2, 0.95);
  const y = targetT * trunkH;

  let baseAngle = count % 2 === 0 ? 0 : 180;
  if (count > 2 && count % 3 === 2) baseAngle = 90;

  const angle = baseAngle + randomRange(rng, -30, 30);
  const length = randomRange(rng, 2, 4);

  addBranch(tree, -1, y, angle, length, trunkId);
}

/** The trunk (-1 main, else a secondary's index) `roll` in [0, 1) lands on, weighted by height. */
function pickTrunk(tree: BonsaiTree, roll: number): number {
  const heights = allTrunks(tree).map((t) => Math.max(0, t.heightCm));
  let at = roll * heights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < heights.length; i++) {
    at -= heights[i] ?? 0;
    if (at < 0) return i - 1;
  }
  return -1;
}

/**
 * Add a twig to branch `parentId`: spaced out along the parent from
 * TWIG_FIRST_AT of its length, alternating sides of its heading, as long as
 * its order's rule in TWIG_ORDER_RULES says. A parent of MAX_TWIG_ORDER gets
 * none.
 */
export function spawnTwig(tree: BonsaiTree, parentId: number, rng: Rng = Math.random): void {
  const parent = tree.branches[parentId];
  if (parent === undefined) return;
  const rule = TWIG_ORDER_RULES[branchOrder(tree, parent)];
  if (rule === undefined) return;
  const count = twigsOf(tree, parentId).length;
  const t = clamp(TWIG_FIRST_AT + count * TWIG_STEP + randomRange(rng, -0.05, 0.05), 0.3, 0.95);
  const side = count % 2 === 0 ? 1 : -1;
  const angle = parent.angle + side * randomRange(rng, TWIG_ANGLE_MIN_DEG, TWIG_ANGLE_MAX_DEG);
  const length = randomRange(rng, rule.minCm, rule.maxCm);
  addBranch(tree, parentId, t * parent.length, angle, length);
}

/** One pour waters every tree in the tree's pot; each keeps its own water level. */
export function waterTree(tree: BonsaiTree, state: GameState): void {
  for (const t of treesInPot(state, tree)) {
    t.waterLevel = Math.min(100, t.waterLevel + WATER_POUR);
    t.lastWateredDay = state.day;
  }
}

/**
 * Consume 1 fertiliser to feed every tree in the pot for a FERTILIZER_DAYS-day growth window. Refuses
 * (without consuming) when the species is dormant this season, or when there
 * is no fertiliser.
 */
export function fertilizeTree(tree: BonsaiTree, state: GameState): boolean {
  const species = getSpecies(tree.speciesKey);
  if (seasonGrowthMultiplier(species.seasonsActive, seasonForDay(state.day)) <= 0) return false;
  if (!inventoryRemove(state.inventory, 'fertilizer', 1)) return false;
  for (const t of treesInPot(state, tree)) {
    t.fertilizedUntilDay = state.day + FERTILIZER_DAYS;
    t.lastFedDay = state.day;
  }
  return true;
}

export type RepotStatus = 'ok' | 'out_of_season' | 'cooldown';

/** Whether the tree can be repotted now: in REPOT_SEASONS (spring) only, REPOT_COOLDOWN_DAYS apart. */
export function repotCheck(tree: BonsaiTree, state: GameState): RepotStatus {
  if (!REPOT_SEASONS.includes(seasonForDay(state.day))) return 'out_of_season';
  if (state.day - potOf(state, tree).lastRepotDay < REPOT_COOLDOWN_DAYS) return 'cooldown';
  return 'ok';
}

/**
 * Repot into a pot of `newTier` and `shape` (the tree's current shape unless
 * given), optionally with premium soil, planting the trunk at `lean` degrees
 * from vertical toward `heading` (the tree's current lean unless given;
 * clamped by `baseLean`, normalised by `baseHeading`). The single mutation
 * site for the pot and the base lean.
 * With `cuttingAsTrunk`, a juniper cutting is planted as a second trunk
 * (`plantCuttingAsTrunk`); its check is made first and a refusal refuses the
 * whole repot. With `overRock`, the tree is planted over a rock from the
 * inventory (`plantOverNewRock`, its rock's shape drawn with `rng`), checked
 * and refused the same way. With `uncoverSteps` above 0, the roots of a tree
 * on a rock are uncovered that many steps (`uncoverRoots`), checked and refused
 * the same way, and each step may show a new root (drawn with `rng`). With
 * `removeRoot`, the thinnest root of a tree on a rock is removed (before any
 * uncovering, so a root just shown is never the one removed), checked and
 * refused the same way; with both, the uncovering is checked on the roots
 * left after the removal (`uncoverCheckAfterRemoval`). A tree is never both over a
 * new rock and uncovered or trimmed: planting over a rock needs a tree off a
 * rock, and the others need one on a rock. A tree in a forest keeps to FOREST_POT_SHAPES:
 * any other shape refuses. Premium soil silently downgrades to basic if none
 * is in stock; the pot is checked before anything is consumed.
 */
export function repotTree(
  tree: BonsaiTree,
  state: GameState,
  newTier: PotTier,
  soilTier: SoilTier = 0,
  shape: PotShape = potOf(state, tree).shape,
  lean: number = tree.trunk.baseLeanDeg,
  heading: number = tree.trunk.baseAngleDeg,
  cuttingAsTrunk = false,
  overRock = false,
  uncoverSteps = 0,
  removeRoot = false,
  rng: Rng = Math.random,
): boolean {
  if (repotCheck(tree, state) !== 'ok') return false;
  if (inForest(state, tree) && !isForestShape(shape)) return false;
  if (cuttingAsTrunk && cuttingTrunkCheck(tree, state) !== 'ok') return false;
  if (overRock && overRockCheck(tree, state) !== 'ok') return false;
  if (removeRoot && removeRootCheck(tree) !== 'ok') return false;
  const uncoverable = removeRoot ? uncoverCheckAfterRemoval(tree) : uncoverCheck(tree);
  if (uncoverSteps !== 0 && (!uncoverStepsValid(uncoverSteps) || uncoverable !== 'ok')) {
    return false;
  }
  const potKey: InventoryKey = newTier === 1 ? 'fancy_pot' : 'pot';
  let soil: SoilTier = soilTier;
  if (soil === 1 && !inventoryHas(state.inventory, 'soil_premium', 1)) soil = 0;
  if (!inventoryHas(state.inventory, potKey, 1)) return false;
  inventoryRemove(state.inventory, potKey, 1);
  if (soil === 1) inventoryRemove(state.inventory, 'soil_premium', 1);

  setPot(state, tree, { tier: newTier, shape, soil });
  tree.trunk.baseLeanDeg = baseLean(lean);
  tree.trunk.baseAngleDeg = baseHeading(heading);
  if (cuttingAsTrunk) plantCuttingAsTrunk(tree, state);
  if (overRock) plantOverNewRock(tree, state, rng);
  if (removeRoot) removeRockRoot(tree);
  if (uncoverSteps > 0) uncoverRoots(tree, uncoverSteps, rng);
  tree.vigor = REPOT_VIGOR;
  markRepotted(state, tree);
  appendToLog(tree.repotsHistory, {
    day: state.day,
    toTier: newTier,
    toShape: shape,
    soilTier: soil,
  });
  markDirty(tree);
  return true;
}

/**
 * Why a tree may not join another's pot as a forest. `out_of_season` and
 * `cooldown` are the repot's; `same_pot` it is in that pot already;
 * `in_forest` it shares its own pot (lift it out first); `not_here` it is
 * neither where that pot is nor carried; `pot_shape` the pot is not one of
 * FOREST_POT_SHAPES; `species` the pot holds another species; `full` the pot
 * holds MAX_FOREST_TREES; `no_pot` no pot of the forest pot's tier is in stock.
 */
export type JoinStatus =
  | 'ok'
  | 'out_of_season'
  | 'same_pot'
  | 'in_forest'
  | 'not_here'
  | 'pot_shape'
  | 'species'
  | 'full'
  | 'cooldown'
  | 'no_pot';

/** The inventory item a pot of `tier` takes. */
function potItem(tier: PotTier): InventoryKey {
  return tier === 1 ? 'fancy_pot' : 'pot';
}

/**
 * Whether `tree` can join the pot `host` stands in, making or growing a
 * forest: spring only, both pots past the repot cooldown, `tree` alone in its
 * pot and where the host's pot is or carried, the host's pot oval or slab,
 * one species to a forest, at most MAX_FOREST_TREES trees, and a pot of the
 * forest pot's tier in stock.
 */
export function joinForestCheck(tree: BonsaiTree, host: BonsaiTree, state: GameState): JoinStatus {
  if (!REPOT_SEASONS.includes(seasonForDay(state.day))) return 'out_of_season';
  if (tree === host || tree.potId === host.potId) return 'same_pot';
  if (inForest(state, tree)) return 'in_forest';
  const pot = potOf(state, host);
  const from = potOf(state, tree).location;
  if (pot.location === 'sold' || (from !== pot.location && from !== CARRIED)) return 'not_here';
  if (!isForestShape(pot.shape)) return 'pot_shape';
  const forest = treesInPot(state, host);
  if (forest.some((t) => t.speciesKey !== tree.speciesKey)) return 'species';
  if (forest.length >= MAX_FOREST_TREES) return 'full';
  if (repotCheck(tree, state) !== 'ok' || repotCheck(host, state) !== 'ok') return 'cooldown';
  if (!inventoryHas(state.inventory, potItem(pot.tier), 1)) return 'no_pot';
  return 'ok';
}

/**
 * Plants `tree` in `host`'s pot, a repot of the whole forest: refuses,
 * changing nothing, unless `joinForestCheck` is `ok`. Costs one pot of the
 * forest pot's tier and, when the forest pot holds premium soil, one premium
 * soil (none in stock: the soil becomes basic, as `repotTree`). `tree`'s old
 * pot record is removed; every tree in the forest is re-placed
 * (`placeTreesInPot`), repotted today, reset to REPOT_VIGOR and logged.
 */
export function joinForest(tree: BonsaiTree, host: BonsaiTree, state: GameState): JoinStatus {
  const status = joinForestCheck(tree, host, state);
  if (status !== 'ok') return status;
  const pot = ownPot(state, host);
  inventoryRemove(state.inventory, potItem(pot.tier), 1);
  if (pot.soil === 1 && !inventoryRemove(state.inventory, 'soil_premium', 1)) pot.soil = 0;
  const oldPotId = tree.potId;
  tree.potId = pot.id;
  removePot(state, oldPotId);
  placeTreesInPot(state, host);
  markRepotted(state, host);
  for (const t of treesInPot(state, host)) {
    t.vigor = REPOT_VIGOR;
    appendToLog(t.repotsHistory, {
      day: state.day,
      toTier: pot.tier,
      toShape: pot.shape,
      soilTier: pot.soil,
    });
    markDirty(t);
  }
  return 'ok';
}

/**
 * Why a tree may not be lifted out of its forest: `out_of_season` the
 * repot's; `not_forest` it is alone in its pot; `not_on_floor` the forest is
 * carried, on a pedestal or sold (the new pot stands where the forest does,
 * and only a room's floor holds two pots); `no_pot` no pot in stock.
 */
export type LiftOutStatus = 'ok' | 'out_of_season' | 'not_forest' | 'not_on_floor' | 'no_pot';

/** Whether `tree` can be lifted out of its forest into a pot of its own: spring only, the forest on a room's floor, and a pot in stock. */
export function liftOutCheck(tree: BonsaiTree, state: GameState): LiftOutStatus {
  if (!REPOT_SEASONS.includes(seasonForDay(state.day))) return 'out_of_season';
  if (!inForest(state, tree)) return 'not_forest';
  const { location } = potOf(state, tree);
  if (location === CARRIED || location === 'sold' || location.startsWith(DISPLAYED_PREFIX)) {
    return 'not_on_floor';
  }
  if (!inventoryHas(state.inventory, 'pot', 1)) return 'no_pot';
  return 'ok';
}

/**
 * Lifts `tree` out of its forest into a new plain round pot of basic soil
 * at the forest's location (`moveToNewPot`), costing one pot: refuses,
 * changing nothing, unless `liftOutCheck` is `ok`. The new pot is repotted
 * today and the tree reset to REPOT_VIGOR and logged; the trees left behind
 * are re-placed (a tree left alone stands at the centre).
 */
export function liftOut(tree: BonsaiTree, state: GameState): LiftOutStatus {
  const status = liftOutCheck(tree, state);
  if (status !== 'ok') return status;
  inventoryRemove(state.inventory, 'pot', 1);
  const left = treesInPot(state, tree).find((t) => t !== tree);
  const pot = moveToNewPot(state, tree);
  pot.lastRepotDay = state.day;
  if (left) placeTreesInPot(state, left);
  tree.vigor = REPOT_VIGOR;
  appendToLog(tree.repotsHistory, {
    day: state.day,
    toTier: pot.tier,
    toShape: pot.shape,
    soilTier: pot.soil,
  });
  markDirty(tree);
  return 'ok';
}

/** Fertiliser a `days`-day time skip costs: max(1, ceil(days * 0.5)). */
export function skipTimeCost(days: number): number {
  return Math.max(1, Math.ceil(days * 0.5));
}

/**
 * Spend fertiliser to fast-forward one tree by `days` isolated ticks (no water
 * decay; the world day does not advance), at `skipTimeCost(days)` per tree in
 * its pot: a forest is paid for and ticked as a whole.
 * Ignores `state.paused`: an inspector action the prototype could not reach from the viewer.
 */
export function skipTreeTime(
  tree: BonsaiTree,
  state: GameState,
  days: number,
  rng: Rng = Math.random,
): boolean {
  const trees = treesInPot(state, tree);
  if (!inventoryRemove(state.inventory, 'fertilizer', skipTimeCost(days) * trees.length)) {
    return false;
  }
  for (const t of trees) {
    for (let i = 0; i < days; i++) {
      treeDailyTick(t, state, true, rng);
    }
  }
  return true;
}
