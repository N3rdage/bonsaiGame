import { describe, expect, it } from 'vitest';
import {
  BRANCH_GROWTH_FLOOR,
  FERTILIZER_DAYS,
  MAX_NATURAL_BRANCHES,
  MAX_TWIGS_PER_BRANCH,
  MAX_TWIG_ORDER,
  REPOT_COOLDOWN_DAYS,
  TWIG_ORDER_RULES,
  TWIG_ANGLE_MAX_DEG,
  TWIG_ANGLE_MIN_DEG,
  TWIG_FIRST_AT,
  TWIG_MAX_CM,
  TWIG_MIN_CM,
  TWIG_MIN_PARENT_CM,
  TWIG_SPAWN_CHANCE,
  TWIG_STEP,
  REPOT_SEASONS,
  REPOT_VIGOR,
  ROOT_GIRTH_MM_PER_DAY,
  ROOT_GROWTH_CM_PER_DAY,
  ROOT_SOIL_REACH_CM,
  SECONDARY_TRUNK_MAX_HEIGHT_FRACTION,
  STRIP_BOOST_DAYS,
  STRIP_TWIG_BOOST,
  VITALITY_LOSS_DRY,
  VITALITY_LOSS_WET,
  VITALITY_RECOVERY_PER_DAY,
  WATER_DRY_BELOW,
  WATER_POUR,
  WATER_WET_ABOVE,
  branchGrowthFactor,
  fertilizeTree,
  repotCheck,
  repotTree,
  skipTimeCost,
  skipTreeTime,
  spawnBranchNaturally,
  spawnTwig,
  sproutRule,
  stripBoostFor,
  treeDailyTick,
  waterTree,
} from './growth';
import { stripBranch } from './training';
import { ownPot, potOf } from './pots';
import { createNewGameState } from './state';
import { plantOverRock, rootPathLengthCm } from './rock';
import { DAYS_PER_SEASON, SEASONS, YEAR_LENGTH } from './seasons';
import { SPECIES_KEYS } from './species';
import {
  WATER_NEEDS_BELOW,
  addBranch,
  branchOrder,
  createTree,
  foliageDensity,
  needsWater,
  setFoliage,
  strippableBranches,
  trunkBranches,
  twigsOf,
} from './tree';
import type { BonsaiTree, GameState, Rng } from './types';

const SUMMER = 29;
const WINTER = 85;
const SPRING_YEAR_2 = 120;
const NEVER = (): number => 0.99;
const ALWAYS = (): number => 0;

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('expected a value');
  return v;
}

function fixture(day: number): { state: GameState; tree: BonsaiTree } {
  const state = createNewGameState();
  state.day = day;
  const tree = createTree('juniper', 'seed', 99);
  addBranch(tree, -1, 1, 0, 5);
  addBranch(tree, -1, 1.5, 180, 4);
  tree.vitality = 100;
  tree.vigor = 50;
  tree.waterLevel = 50;
  return { state, tree };
}

describe('treeDailyTick', () => {
  it('grows a juniper at exactly the base rates in summer (growth mult 1)', () => {
    const { state, tree } = fixture(SUMMER);
    // Vigor drifts 0.2 before the growth multiplier is computed, so start at
    // 50.2 to land on vigor/50 = 1 exactly.
    tree.vigor = 50.2;
    // Short branches on a tall trunk, so the slowdown is a known fraction.
    tree.trunk.heightCm = 20;
    for (const b of tree.branches) b.length = 1;
    const before = structuredClone(tree);
    treeDailyTick(tree, state, false, NEVER);

    expect(tree.trunk.heightCm - before.trunk.heightCm).toBeCloseTo(0.02, 10);
    expect(tree.trunk.girthMm - before.trunk.girthMm).toBeCloseTo(0.05, 10);
    tree.branches.forEach((b, i) => {
      const old = before.branches[i];
      expect(b.length - (old?.length ?? 0)).toBeCloseTo(0.1 * (1 - 1 / 20.02), 10);
      expect(b.girth - (old?.girth ?? 0)).toBeCloseTo(0.01, 10);
    });
    expect(foliageDensity(tree) - foliageDensity(before)).toBeCloseTo(0.01, 10);
    expect(tree.branches).toHaveLength(2);
    expect(tree.ageDays).toBe(1);
    expect(tree.revision).toBe(before.revision + 1);
  });

  it('slows a trunk branch by 1 - length / trunk height in one tick', () => {
    const { state, tree } = fixture(SUMMER);
    tree.vigor = 50.2;
    tree.trunk.heightCm = 10;
    const branch = must(tree.branches[0]);
    branch.length = 4;
    treeDailyTick(tree, state, false, NEVER);
    expect(branch.length - 4).toBeCloseTo(0.1 * (1 - 4 / 10.02), 10);
  });

  it('measures a twig against its parent branch, not the trunk', () => {
    const { state, tree } = fixture(SUMMER);
    tree.vigor = 50.2;
    tree.trunk.heightCm = 30;
    must(tree.branches[0]).length = 6;
    const twigId = addBranch(tree, 0, 3, 40, 2);
    treeDailyTick(tree, state, false, NEVER);
    expect(must(tree.branches[twigId]).length - 2).toBeCloseTo(0.1 * (1 - 2 / 6), 10);
  });

  it('never grows or twigs dead wood (jin), and leaves it out of the natural branch cap', () => {
    const { state, tree } = fixture(SUMMER);
    const dead = tree.branches[0];
    if (!dead) throw new Error('fixture has no branch');
    dead.dead = true;
    dead.length = TWIG_MIN_PARENT_CM + 5;
    const before = structuredClone(dead);
    for (let day = 0; day < 30; day++) treeDailyTick(tree, state, false, ALWAYS);
    expect(dead).toEqual(before);
    expect(twigsOf(tree, dead.id)).toEqual([]);
    expect(twigsOf(tree, 1).length).toBeGreaterThan(0);
    expect(trunkBranches(tree)).not.toContain(dead);
    expect(trunkBranches(tree)).toHaveLength(MAX_NATURAL_BRANCHES);
  });

  it('with vigor 50 the post-drift vigor (49.8) scales growth to 0.996', () => {
    const { state, tree } = fixture(SUMMER);
    treeDailyTick(tree, state, false, NEVER);
    expect(tree.trunk.heightCm).toBeCloseTo(2 + 0.02 * 0.996, 10);
  });

  it('juniper is dormant in winter: no morphology change, but ages, drifts and dries', () => {
    const { state, tree } = fixture(WINTER);
    const before = structuredClone(tree);
    treeDailyTick(tree, state, false, ALWAYS);

    expect(tree.trunk).toEqual(before.trunk);
    expect(tree.branches).toEqual(before.branches);
    expect(foliageDensity(tree)).toBe(foliageDensity(before));
    expect(tree.ageDays).toBe(1);
    expect(tree.vigor).toBeCloseTo(49.8, 10);
    expect(tree.waterLevel).toBeCloseTo(50 - 0.8 * 5 * 0.3, 10);
  });

  it('water decays by waterNeed * 5 * 1.5 in summer', () => {
    const { state, tree } = fixture(SUMMER);
    treeDailyTick(tree, state, false, NEVER);
    expect(tree.waterLevel).toBeCloseTo(50 - 0.8 * 5 * 1.5, 10);
  });

  it('water floors at 0', () => {
    const { state, tree } = fixture(SUMMER);
    tree.waterLevel = 3;
    treeDailyTick(tree, state, false, NEVER);
    expect(tree.waterLevel).toBe(0);
  });

  it('isolated ticks do not decay water', () => {
    const { state, tree } = fixture(SUMMER);
    treeDailyTick(tree, state, true, NEVER);
    expect(tree.waterLevel).toBe(50);
  });

  it.each([
    [5, 0, 98],
    [95, 0, 99],
    [5, 1, 99],
    [95, 1, 99.5],
  ] as const)('water %d on soil tier %d takes vitality 100 to %d', (water, soil, expected) => {
    const { state, tree } = fixture(SUMMER);
    tree.waterLevel = water;
    ownPot(state, tree).soil = soil;
    treeDailyTick(tree, state, true, NEVER);
    expect(tree.vitality).toBeCloseTo(expected, 10);
  });

  it.each([
    ['juniper', SUMMER, 0, 98],
    ['pine', SUMMER, 0, 98],
    ['maple', SUMMER, 0, 96],
    ['maple', SUMMER, 1, 98],
    ['maple', 1, 0, 98],
    ['maple', SUMMER + 28, 0, 98],
  ] as const)(
    'a dry %s on day %d, soil tier %d, goes 100 to %d',
    (species, day, soil, expected) => {
      const { state, tree } = fixture(day);
      tree.speciesKey = species;
      tree.waterLevel = 5;
      ownPot(state, tree).soil = soil;
      treeDailyTick(tree, state, true, NEVER);
      expect(tree.vitality).toBeCloseTo(expected, 10);
    },
  );

  it('in-band water recovers 0.3 vitality, capped at 100', () => {
    const { state, tree } = fixture(SUMMER);
    tree.vitality = 50;
    treeDailyTick(tree, state, true, NEVER);
    expect(tree.vitality).toBeCloseTo(50.3, 10);
    tree.vitality = 99.9;
    treeDailyTick(tree, state, true, NEVER);
    expect(tree.vitality).toBe(100);
  });

  it('vitality clamps at 0', () => {
    const { state, tree } = fixture(SUMMER);
    tree.vitality = 1;
    tree.waterLevel = 0;
    treeDailyTick(tree, state, true, NEVER);
    expect(tree.vitality).toBe(0);
  });

  it('vigor drifts 0.2/day to a floor of 10, half as fast on premium soil', () => {
    const { state, tree } = fixture(SUMMER);
    treeDailyTick(tree, state, true, NEVER);
    expect(tree.vigor).toBeCloseTo(49.8, 10);
    tree.vigor = 10.1;
    treeDailyTick(tree, state, true, NEVER);
    expect(tree.vigor).toBe(10);

    const premium = fixture(SUMMER).tree;
    ownPot(state, premium).soil = 1;
    treeDailyTick(premium, state, true, NEVER);
    expect(premium.vigor).toBeCloseTo(49.9, 10);
  });

  it('fertilised trees grow 1.5x while state.day < fertilizedUntilDay', () => {
    const { state, tree } = fixture(SUMMER);
    tree.vigor = 50.2;
    tree.fertilizedUntilDay = SUMMER + 1;
    treeDailyTick(tree, state, false, NEVER);
    expect(tree.trunk.heightCm).toBeCloseTo(2 + 0.03, 10);

    const expired = fixture(SUMMER).tree;
    expired.vigor = 50.2;
    expired.fertilizedUntilDay = SUMMER;
    treeDailyTick(expired, state, false, NEVER);
    expect(expired.trunk.heightCm).toBeCloseTo(2 + 0.02, 10);
  });

  it('trunk height stops at the species max but girth keeps growing', () => {
    const { state, tree } = fixture(SUMMER);
    tree.trunk.heightCm = 45;
    treeDailyTick(tree, state, false, NEVER);
    expect(tree.trunk.heightCm).toBe(45);
    expect(tree.trunk.girthMm).toBeGreaterThan(1.5);
  });

  it('spawns a branch when the rng roll is low, up to MAX_NATURAL_BRANCHES', () => {
    const { state, tree } = fixture(SUMMER);
    treeDailyTick(tree, state, false, ALWAYS);
    expect(trunkBranches(tree)).toHaveLength(3);

    while (trunkBranches(tree).length < MAX_NATURAL_BRANCHES) addBranch(tree, -1, 1, 0, 2);
    treeDailyTick(tree, state, false, ALWAYS);
    expect(trunkBranches(tree)).toHaveLength(15);
  });

  it('pins the twig constants', () => {
    expect([TWIG_MIN_PARENT_CM, TWIG_SPAWN_CHANCE, MAX_TWIGS_PER_BRANCH]).toEqual([4, 0.05, 4]);
    expect([TWIG_MIN_CM, TWIG_MAX_CM, TWIG_ANGLE_MIN_DEG, TWIG_ANGLE_MAX_DEG]).toEqual([
      1, 2, 20, 60,
    ]);
    expect([TWIG_FIRST_AT, TWIG_STEP]).toEqual([0.4, 0.15]);
  });

  it('sprouts twigs only on trunk branches of TWIG_MIN_PARENT_CM or longer, up to four each', () => {
    const { state, tree } = fixture(SUMMER);
    addBranch(tree, -1, 1.8, 90, 3);
    for (let day = 0; day < 6; day++) treeDailyTick(tree, state, true, ALWAYS);
    const trunk = trunkBranches(tree);
    expect(trunk.map((b) => twigsOf(tree, b.id).length)).toEqual([4, 4, 0, 0, 0, 0, 0, 0, 0]);
    expect(
      tree.branches.filter((b) => b.parentId >= 0).every((b) => twigsOf(tree, b.id).length === 0),
    ).toBe(true);
  });

  it('rolls TWIG_SPAWN_CHANCE x growthMult per eligible branch, after the trunk-branch roll', () => {
    const { state, tree } = fixture(SUMMER);
    tree.vigor = 50.2;
    const rolls = [0.99, 0.049, 0.5, 0.5, 0.5, 0.051];
    let i = 0;
    treeDailyTick(tree, state, true, () => rolls[i++] ?? 0.5);
    expect(trunkBranches(tree)).toHaveLength(2);
    expect(twigsOf(tree, 0)).toHaveLength(1);
    expect(twigsOf(tree, 1)).toHaveLength(0);
  });

  it('draws no twig roll while no branch is long enough', () => {
    const { state, tree } = fixture(SUMMER);
    for (const b of tree.branches) b.length = 2;
    let draws = 0;
    treeDailyTick(tree, state, true, () => {
      draws++;
      return 0.99;
    });
    expect(draws).toBe(1);
  });

  it('pins the twig order rules, each order shorter and slower than the one before', () => {
    expect(MAX_TWIG_ORDER).toBe(3);
    expect(TWIG_ORDER_RULES).toEqual([
      { minParentCm: 4, spawnChance: 0.05, minCm: 1, maxCm: 2, maxTwigs: 4 },
      { minParentCm: 3, spawnChance: 0.03, minCm: 0.6, maxCm: 1.2, maxTwigs: 2 },
      { minParentCm: 2, spawnChance: 0.02, minCm: 0.4, maxCm: 0.8, maxTwigs: 2 },
    ]);
  });

  it('rolls the twigs after the trunk branches, each by its own order, and never an order-3 twig', () => {
    const { state, tree } = fixture(SUMMER);
    tree.vigor = 50.2; // drifts to 50: growthMult 1, and every branch grows 0.1 cm
    for (let i = 0; i < MAX_TWIGS_PER_BRANCH; i++) addBranch(tree, 0, 2, 0, 1);
    const twig = addBranch(tree, 1, 1, 0, 3); // order 1, long enough
    addBranch(tree, 1, 1, 0, 2.8); // order 1, too short
    const sub = addBranch(tree, twig, 1, 0, 2); // order 2, long enough
    const deepest = addBranch(tree, sub, 1, 0, 9); // order 3
    expect([1, twig, sub, deepest].map((id) => branchOrder(tree, must(tree.branches[id])))).toEqual(
      [0, 1, 2, 3],
    );
    expect(sproutRule(tree, must(tree.branches[deepest]))).toBeUndefined();
    // The trunk-branch spawn; branch 0 (full) draws nothing, branch 1 its
    // order-1 roll; then the order-1 twig sprouts (three draws place it) and
    // the order-2 twig misses; the order-3 twig draws nothing.
    const rolls = [0.99, 0.5, 0.029, 0.5, 0.5, 0.5, 0.0201];
    let i = 0;
    treeDailyTick(tree, state, true, () => rolls[i++] ?? 0.99);
    expect(i).toBe(rolls.length);
    expect(twigsOf(tree, twig)).toHaveLength(2);
    const added = must(twigsOf(tree, twig)[1]);
    expect(branchOrder(tree, added)).toBe(2);
    expect(added.length).toBeCloseTo(0.9, 12);
    expect(tree.branches).toHaveLength(deepest + 2);
  });

  it('stops a twig sprouting once it carries two twigs, where a trunk branch takes four', () => {
    const { tree } = fixture(SUMMER);
    const twig = addBranch(tree, 0, 2, 0, 5);
    addBranch(tree, twig, 1, 0, 1);
    expect(sproutRule(tree, must(tree.branches[twig]))).toBeDefined();
    addBranch(tree, twig, 2, 0, 1);
    expect(sproutRule(tree, must(tree.branches[twig]))).toBeUndefined();
  });

  it('never sprouts a twig on dead wood', () => {
    const { tree } = fixture(SUMMER);
    const twig = addBranch(tree, 0, 2, 0, 5);
    must(tree.branches[0]).dead = true;
    must(tree.branches[twig]).dead = true;
    expect(sproutRule(tree, must(tree.branches[0]))).toBeUndefined();
    expect(sproutRule(tree, must(tree.branches[twig]))).toBeUndefined();
  });

  it('does not spawn when dormant even with the lowest roll', () => {
    const { state, tree } = fixture(WINTER);
    treeDailyTick(tree, state, false, ALWAYS);
    expect(tree.branches).toHaveLength(2);
  });
});

describe('spawnBranchNaturally', () => {
  it('follows the 0/180 alternation with 90 every third after the second', () => {
    const tree = createTree('juniper', 'seed', 1);
    tree.trunk.heightCm = 20;
    for (let i = 0; i < 9; i++) spawnBranchNaturally(tree, () => 0.5);
    expect(tree.branches.map((b) => b.angle)).toEqual([0, 180, 0, 180, 0, 90, 0, 180, 90]);
    expect(tree.branches.every((b) => b.length === 3)).toBe(true);
    // targetT = 0.3 + count * 0.08, clamped to [0.2, 0.95].
    expect(tree.branches[0]?.originY).toBeCloseTo(0.3 * 20, 10);
    expect(tree.branches[2]?.originY).toBeCloseTo(0.46 * 20, 10);
    expect(tree.branches[8]?.originY).toBeCloseTo(0.94 * 20, 10);
    spawnBranchNaturally(tree, () => 0.5);
    expect(tree.branches[9]?.originY).toBeCloseTo(0.95 * 20, 10);
  });

  it('maps rng to random_range offsets', () => {
    const tree = createTree('juniper', 'seed', 1);
    tree.trunk.heightCm = 10;
    spawnBranchNaturally(tree, () => 0);
    expect(tree.branches[0]?.angle).toBe(-30);
    expect(tree.branches[0]?.length).toBe(2);
    expect(tree.branches[0]?.originY).toBeCloseTo(0.25 * 10, 10);
  });

  it('spreads by trunk branches only, so twigs do not push the next branch up', () => {
    const tree = createTree('juniper', 'seed', 1);
    tree.trunk.heightCm = 20;
    spawnBranchNaturally(tree, () => 0.5);
    spawnTwig(tree, 0, () => 0.5);
    spawnBranchNaturally(tree, () => 0.5);
    expect(tree.branches[2]?.angle).toBe(180);
    expect(tree.branches[2]?.originY).toBeCloseTo(0.38 * 20, 10);
  });
});

describe('secondary trunks', () => {
  function withSecondary(tree: BonsaiTree, heightCm: number): void {
    tree.secondaryTrunks.push({
      heightCm,
      girthMm: 4,
      taper: 0.3,
      movement: [],
      originCm: 2,
      angleDeg: 0,
    });
  }

  it('pins the 90% height cap', () => {
    expect(SECONDARY_TRUNK_MAX_HEIGHT_FRACTION).toBe(0.9);
  });

  it("grows each secondary at the main trunk's rates", () => {
    const { state, tree } = fixture(SUMMER);
    tree.vigor = 50.2;
    tree.trunk.heightCm = 20;
    withSecondary(tree, 5);
    withSecondary(tree, 8);
    treeDailyTick(tree, state, false, NEVER);
    expect(tree.secondaryTrunks[0]?.heightCm).toBeCloseTo(5.02, 10);
    expect(tree.secondaryTrunks[0]?.girthMm).toBeCloseTo(4.05, 10);
    expect(tree.secondaryTrunks[1]?.heightCm).toBeCloseTo(8.02, 10);
    expect(tree.secondaryTrunks[1]?.girthMm).toBeCloseTo(4.05, 10);
  });

  it("stops a secondary at 90% of the main trunk's height, but its girth goes on", () => {
    const { state, tree } = fixture(SUMMER);
    tree.vigor = 50.2;
    tree.trunk.heightCm = 20;
    // The main trunk grows first, to 20.02, so the cap is 18.018.
    withSecondary(tree, 18.1);
    withSecondary(tree, 18.01);
    treeDailyTick(tree, state, false, NEVER);
    expect(tree.secondaryTrunks[0]?.heightCm).toBe(18.1);
    expect(tree.secondaryTrunks[0]?.girthMm).toBeCloseTo(4.05, 10);
    expect(tree.secondaryTrunks[1]?.heightCm).toBeCloseTo(18.018, 10);
  });

  it('caps natural branches at MAX_NATURAL_BRANCHES across every trunk', () => {
    const { state, tree } = fixture(SUMMER);
    tree.trunk.heightCm = 20;
    withSecondary(tree, 15);
    for (let day = 0; day < 60; day++) treeDailyTick(tree, state, false, ALWAYS);
    expect(trunkBranches(tree)).toHaveLength(MAX_NATURAL_BRANCHES);
  });

  it('places a branch on a trunk drawn in proportion to height, spaced on that trunk', () => {
    const tree = createTree('juniper', 'seed', 1);
    tree.trunk.heightCm = 20;
    withSecondary(tree, 10);
    withSecondary(tree, 10);
    // Heights 20, 10, 10: a roll below 0.5 is the main trunk, then 0.25 each.
    const rolls = (trunkRoll: number): (() => number) => {
      const values = [trunkRoll];
      return () => values.shift() ?? 0.5;
    };
    spawnBranchNaturally(tree, rolls(0.49));
    spawnBranchNaturally(tree, rolls(0.5));
    spawnBranchNaturally(tree, rolls(0.74));
    spawnBranchNaturally(tree, rolls(0.75));
    spawnBranchNaturally(tree, rolls(0.99));
    expect(tree.branches.map((b) => b.trunkId)).toEqual([-1, 0, 0, 1, 1]);
    // Count and side are each trunk's own: first branch at 0.3, second at 0.38 and 180.
    expect(tree.branches.map((b) => b.angle)).toEqual([0, 0, 180, 0, 180]);
    expect(tree.branches[0]?.originY).toBeCloseTo(0.3 * 20, 10);
    expect(tree.branches[1]?.originY).toBeCloseTo(0.3 * 10, 10);
    expect(tree.branches[2]?.originY).toBeCloseTo(0.38 * 10, 10);
  });

  it('draws no trunk roll for a tree with one trunk', () => {
    const tree = createTree('juniper', 'seed', 1);
    tree.trunk.heightCm = 10;
    let draws = 0;
    spawnBranchNaturally(tree, () => {
      draws++;
      return 0;
    });
    expect(draws).toBe(3);
    expect(tree.branches[0]?.trunkId).toBe(-1);
  });
});

describe('spawnTwig', () => {
  it('places twigs along the parent, alternating sides, 1..2 cm long', () => {
    const tree = createTree('juniper', 'seed', 1);
    addBranch(tree, -1, 5, 90, 10);
    spawnTwig(tree, 0, () => 0.5);
    spawnTwig(tree, 0, () => 0);
    expect(tree.branches[1]).toMatchObject({ parentId: 0, angle: 130, length: 1.5 });
    expect(tree.branches[1]?.originY).toBeCloseTo(0.4 * 10, 10);
    expect(tree.branches[2]).toMatchObject({ parentId: 0, angle: 70, length: 1 });
    expect(tree.branches[2]?.originY).toBeCloseTo(0.5 * 10, 10);
  });
});

describe('waterTree', () => {
  it('pours a fixed 40', () => {
    expect(WATER_POUR).toBe(40);
  });

  it('adds one pour and stamps the day', () => {
    const { state, tree } = fixture(SUMMER);
    tree.waterLevel = 20;
    waterTree(tree, state);
    expect(tree.waterLevel).toBe(20 + WATER_POUR);
    expect(tree.lastWateredDay).toBe(SUMMER);
  });

  it('caps at 100', () => {
    const { state, tree } = fixture(SUMMER);
    tree.waterLevel = 80;
    waterTree(tree, state);
    expect(tree.waterLevel).toBe(100);
  });

  it('lands a thirsty tree and an empty pot in the good band', () => {
    for (const start of [WATER_NEEDS_BELOW - 0.1, 0]) {
      const { state, tree } = fixture(SUMMER);
      tree.waterLevel = start;
      waterTree(tree, state);
      expect(tree.waterLevel).toBeGreaterThan(WATER_DRY_BELOW);
      expect(tree.waterLevel).toBeLessThanOrEqual(WATER_WET_ABOVE);
    }
  });

  it('never waterlogs a tree watered at the needs-water line, any species or season', () => {
    for (const speciesKey of SPECIES_KEYS) {
      SEASONS.forEach((_season, i) => {
        const { state, tree } = fixture(i * 28 + 5);
        tree.speciesKey = speciesKey;
        tree.waterLevel = WATER_NEEDS_BELOW - 0.1;
        expect(needsWater(tree)).toBe(true);
        waterTree(tree, state);
        for (let d = 0; d < 20; d++) {
          treeDailyTick(tree, state, false, NEVER);
          expect(tree.waterLevel).toBeLessThanOrEqual(WATER_WET_ABOVE);
          expect(tree.vitality).toBe(100);
          if (needsWater(tree)) waterTree(tree, state);
        }
      });
    }
  });
});

describe('fertilizeTree', () => {
  it('refuses a dormant juniper in winter without consuming', () => {
    const { state, tree } = fixture(WINTER);
    const before = state.inventory.fertilizer;
    expect(fertilizeTree(tree, state)).toBe(false);
    expect(state.inventory.fertilizer).toBe(before);
    expect(tree.fertilizedUntilDay).toBe(0);
  });

  it('consumes exactly 1 and opens a 7-day window', () => {
    const { state, tree } = fixture(SUMMER);
    const before = state.inventory.fertilizer;
    expect(fertilizeTree(tree, state)).toBe(true);
    expect(state.inventory.fertilizer).toBe(before - 1);
    expect(tree.fertilizedUntilDay).toBe(SUMMER + FERTILIZER_DAYS);
    expect(tree.lastFedDay).toBe(SUMMER);
  });

  it('refuses with no fertiliser', () => {
    const { state, tree } = fixture(SUMMER);
    state.inventory.fertilizer = 0;
    expect(fertilizeTree(tree, state)).toBe(false);
    expect(tree.fertilizedUntilDay).toBe(0);
  });
});

describe('repotCheck', () => {
  it('repots in spring only, 60 days apart (the prototype numbers)', () => {
    expect(REPOT_SEASONS).toEqual(['spring']);
    expect(REPOT_COOLDOWN_DAYS).toBe(60);
  });

  it('is out_of_season outside spring', () => {
    const { state, tree } = fixture(SUMMER);
    expect(repotCheck(tree, state)).toBe('out_of_season');
  });

  it('is cooldown within 60 days of the last repot', () => {
    const { state, tree } = fixture(SPRING_YEAR_2);
    ownPot(state, tree).lastRepotDay = SPRING_YEAR_2 - REPOT_COOLDOWN_DAYS + 1;
    expect(repotCheck(tree, state)).toBe('cooldown');
  });

  it('is ok in spring once the cooldown has passed', () => {
    const { state, tree } = fixture(SPRING_YEAR_2);
    ownPot(state, tree).lastRepotDay = SPRING_YEAR_2 - REPOT_COOLDOWN_DAYS;
    expect(repotCheck(tree, state)).toBe('ok');
  });
});

describe('repotTree', () => {
  it('consumes a standard pot, resets vigor to 50 and records history', () => {
    const { state, tree } = fixture(SPRING_YEAR_2);
    tree.vigor = 20;
    const rev = tree.revision;
    expect(repotTree(tree, state, 0)).toBe(true);
    expect(state.inventory.pot).toBe(1);
    expect(tree.vigor).toBe(50);
    expect(potOf(state, tree).lastRepotDay).toBe(SPRING_YEAR_2);
    expect(tree.repotsHistory).toEqual([
      { day: SPRING_YEAR_2, toTier: 0, toShape: 'round', soilTier: 0 },
    ]);
    expect(tree.revision).toBe(rev + 1);
  });

  it('repots into the shape asked for, keeping the tier and recording the shape', () => {
    const { state, tree } = fixture(SPRING_YEAR_2);
    expect(repotTree(tree, state, 0, 0, 'cascade')).toBe(true);
    expect(potOf(state, tree).shape).toBe('cascade');
    expect(potOf(state, tree).tier).toBe(0);
    expect(state.inventory.pot).toBe(1);
    expect(tree.repotsHistory[0]?.toShape).toBe('cascade');
    ownPot(state, tree).lastRepotDay -= 365;
    expect(repotTree(tree, state, 0)).toBe(true);
    expect(potOf(state, tree).shape).toBe('cascade');
  });

  it('plants the trunk at the lean and heading asked for, keeping them when not asked', () => {
    const { state, tree } = fixture(SPRING_YEAR_2);
    expect(repotTree(tree, state, 0, 0, 'round', 30, 225)).toBe(true);
    expect([tree.trunk.baseLeanDeg, tree.trunk.baseAngleDeg]).toEqual([30, 225]);
    ownPot(state, tree).lastRepotDay -= 365;
    expect(repotTree(tree, state, 0)).toBe(true);
    expect([tree.trunk.baseLeanDeg, tree.trunk.baseAngleDeg]).toEqual([30, 225]);
    ownPot(state, tree).lastRepotDay -= 365;
    state.inventory.pot = 1;
    expect(repotTree(tree, state, 0, 0, 'round', 60, -45)).toBe(true);
    expect([tree.trunk.baseLeanDeg, tree.trunk.baseAngleDeg]).toEqual([45, 315]);
  });

  it('leaves the lean alone when the repot is refused', () => {
    const { state, tree } = fixture(SPRING_YEAR_2);
    state.inventory.pot = 0;
    expect(repotTree(tree, state, 0, 0, 'round', 30, 90)).toBe(false);
    expect([tree.trunk.baseLeanDeg, tree.trunk.baseAngleDeg]).toEqual([0, 0]);
  });

  it('consumes a fancy pot and premium soil when both are in stock', () => {
    const { state, tree } = fixture(SPRING_YEAR_2);
    state.inventory.fancy_pot = 1;
    state.inventory.soil_premium = 2;
    expect(repotTree(tree, state, 1, 1)).toBe(true);
    expect(state.inventory.fancy_pot).toBe(0);
    expect(state.inventory.pot).toBe(2);
    expect(state.inventory.soil_premium).toBe(1);
    expect(potOf(state, tree).tier).toBe(1);
    expect(potOf(state, tree).soil).toBe(1);
  });

  it('downgrades premium soil to basic when none is in stock', () => {
    const { state, tree } = fixture(SPRING_YEAR_2);
    expect(repotTree(tree, state, 0, 1)).toBe(true);
    expect(potOf(state, tree).soil).toBe(0);
    expect(tree.repotsHistory[0]?.soilTier).toBe(0);
  });

  it('refuses with no pot before consuming soil', () => {
    const { state, tree } = fixture(SPRING_YEAR_2);
    state.inventory.soil_premium = 1;
    expect(repotTree(tree, state, 1, 1)).toBe(false);
    expect(state.inventory.soil_premium).toBe(1);
    expect(tree.repotsHistory).toEqual([]);
  });

  it('refuses out of season without consuming', () => {
    const { state, tree } = fixture(SUMMER);
    expect(repotTree(tree, state, 0)).toBe(false);
    expect(state.inventory.pot).toBe(2);
  });
});

describe('skipTreeTime', () => {
  it.each([
    [1, 1],
    [2, 1],
    [3, 2],
    [7, 4],
  ])('skipTimeCost(%d) is %d', (days, cost) => {
    expect(skipTimeCost(days)).toBe(cost);
  });

  it.each([
    [1, 1],
    [7, 4],
    [14, 7],
  ])('skipping %d days costs %d fertiliser', (days, cost) => {
    const { state, tree } = fixture(SUMMER);
    const before = state.inventory.fertilizer;
    expect(skipTreeTime(tree, state, days, NEVER)).toBe(true);
    expect(state.inventory.fertilizer).toBe(before - cost);
    expect(tree.ageDays).toBe(days);
    expect(tree.waterLevel).toBe(50); // isolated ticks
    expect(state.day).toBe(SUMMER);
  });

  it('refuses when short and leaves everything unchanged', () => {
    const { state, tree } = fixture(SUMMER);
    state.inventory.fertilizer = 3;
    const before = structuredClone(tree);
    expect(skipTreeTime(tree, state, 7, NEVER)).toBe(false);
    expect(state.inventory.fertilizer).toBe(3);
    expect(tree).toEqual(before);
  });
});

describe('the water and vigor numbers the notebook prints', () => {
  it('pins the thresholds, the vitality changes and the repot vigor', () => {
    expect([WATER_DRY_BELOW, WATER_WET_ABOVE]).toEqual([10, 90]);
    expect([VITALITY_LOSS_DRY, VITALITY_LOSS_WET, VITALITY_RECOVERY_PER_DAY]).toEqual([2, 1, 0.3]);
    expect(REPOT_VIGOR).toBe(50);
  });
});

describe('roots over a rock', () => {
  const ROCK = { heightCm: 8, widthCm: 10, seed: 3 };

  function onRock(day: number): { state: GameState; tree: BonsaiTree } {
    const f = fixture(day);
    plantOverRock(f.tree, ROCK, () => 0.5);
    return f;
  }

  it('pins the root growth numbers', () => {
    expect(ROOT_GROWTH_CM_PER_DAY).toBe(0.1);
    expect(ROOT_SOIL_REACH_CM).toBe(3);
    expect(ROOT_GIRTH_MM_PER_DAY).toBe(0.02);
  });

  it('grows each root by the trunk growth multiplier', () => {
    const { state, tree } = onRock(SUMMER);
    tree.vigor = 50.2; // growth mult 1, as the base-rate test
    tree.fertilizedUntilDay = SUMMER + 1;
    const before = structuredClone(tree.roots);
    const rev = tree.revision;
    treeDailyTick(tree, state, false, NEVER);
    tree.roots.forEach((r, i) => {
      const old = before[i];
      expect(r.lengthCm - (old?.lengthCm ?? 0)).toBeCloseTo(ROOT_GROWTH_CM_PER_DAY * 1.5, 10);
      expect(r.girthMm - (old?.girthMm ?? 0)).toBeCloseTo(ROOT_GIRTH_MM_PER_DAY * 1.5, 10);
      expect(r.exposedCm).toBe(0);
    });
    expect(tree.revision).toBeGreaterThan(rev);
  });

  it('does not grow roots while the species is dormant', () => {
    const { state, tree } = onRock(WINTER);
    const before = structuredClone(tree.roots);
    treeDailyTick(tree, state, false, NEVER);
    expect(tree.roots).toEqual(before);
  });

  it('stops a root ROOT_SOIL_REACH_CM past the rock and keeps it no thicker than the trunk', () => {
    const { state, tree } = onRock(SUMMER);
    for (const root of tree.roots) {
      root.lengthCm = rootPathLengthCm(ROCK) + ROOT_SOIL_REACH_CM - 0.01;
      root.girthMm = tree.trunk.girthMm;
    }
    treeDailyTick(tree, state, false, NEVER);
    for (const root of tree.roots) {
      expect(root.lengthCm).toBe(rootPathLengthCm(ROCK) + ROOT_SOIL_REACH_CM);
      expect(root.girthMm).toBeLessThanOrEqual(tree.trunk.girthMm);
    }
  });

  it('reaches the soil in the second year with normal care', () => {
    const { state, tree } = onRock(0);
    let reachedDay = -1;
    for (let day = 0; day < 3 * YEAR_LENGTH && reachedDay < 0; day++) {
      state.day = day;
      if (day % YEAR_LENGTH === 0) tree.vigor = REPOT_VIGOR; // repotted each spring
      if (needsWater(tree)) tree.waterLevel += WATER_POUR;
      treeDailyTick(tree, state, false, NEVER);
      if (tree.roots.every((r) => r.lengthCm >= rootPathLengthCm(ROCK))) reachedDay = day;
    }
    expect(reachedDay).toBeGreaterThanOrEqual(YEAR_LENGTH);
    expect(reachedDay).toBeLessThan(2 * YEAR_LENGTH);
  });

  it('draws the same rng sequence with or without a rock', () => {
    const draws = (rock: boolean): number => {
      const { state, tree } = fixture(SUMMER);
      if (rock) plantOverRock(tree, ROCK, () => 0.5);
      let n = 0;
      treeDailyTick(tree, state, false, () => {
        n++;
        return 0.99;
      });
      return n;
    };
    expect(draws(true)).toBe(draws(false));
  });
});

describe('foliage pads and daily growth', () => {
  it("grows every pad by the same day's amount, clamped at 1", () => {
    const { state, tree } = fixture(SUMMER);
    const [a, b] = tree.branches;
    if (!a || !b) throw new Error('fixture has two branches');
    a.foliage = 0.2;
    b.foliage = 1;
    tree.trunk.foliage = 0.4;
    treeDailyTick(tree, state, false, NEVER);
    // Vigor drifts to 49.8 before growth, so the day's growth is 0.01 * 0.996.
    expect(a.foliage).toBeCloseTo(0.2 + 0.00996, 10);
    expect(b.foliage).toBe(1);
    expect(tree.trunk.foliage).toBeCloseTo(0.4 + 0.00996, 10);
  });

  it('moves equal pads exactly as the old tree-wide density, through sprouting twigs and branches', () => {
    const state = createNewGameState();
    state.day = SPRING_YEAR_2;
    const tree = must(state.trees[0]);
    setFoliage(tree, 0);
    let seed = 7;
    const rng = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let density = foliageDensity(tree);
    for (let day = 0; day < YEAR_LENGTH * 2; day++, state.day++) {
      tree.waterLevel = 50;
      const girth = tree.trunk.girthMm;
      treeDailyTick(tree, state, false, rng);
      // The trunk thickens 0.05 mm per unit of the day's growth multiplier.
      density = Math.min(1, density + (0.01 * (tree.trunk.girthMm - girth)) / 0.05);
      const live = [tree.trunk, ...tree.branches.filter((b) => !b.dead)];
      expect(new Set(live.map((h) => h.foliage)).size).toBe(1);
      expect(foliageDensity(tree)).toBeCloseTo(density, 9);
    }
    expect(tree.branches.length).toBeGreaterThan(4);
  });
});

describe('branchGrowthFactor', () => {
  it('is 1 when short, falls in a straight line, and holds a twentieth from 95% of the reach', () => {
    expect(branchGrowthFactor(0, 10)).toBe(1);
    expect(branchGrowthFactor(5, 10)).toBe(0.5);
    expect(branchGrowthFactor(0.95 * 10, 10)).toBeCloseTo(BRANCH_GROWTH_FLOOR, 12);
    expect(branchGrowthFactor(10, 10)).toBe(BRANCH_GROWTH_FLOOR);
    expect(branchGrowthFactor(30, 10)).toBe(BRANCH_GROWTH_FLOOR);
    expect(BRANCH_GROWTH_FLOOR).toBe(0.05);
  });

  it('gives the floor when there is no reach to measure against', () => {
    expect(branchGrowthFactor(0, 0)).toBe(BRANCH_GROWTH_FLOOR);
    expect(branchGrowthFactor(3, -2)).toBe(BRANCH_GROWTH_FLOOR);
  });
});

describe('a seed tree left alone', () => {
  function fixedRng(seed: number): () => number {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const CASES = SPECIES_KEYS.flatMap((species) =>
    [1, 2, 4].map((seasons) => [species, seasons] as const),
  );

  it.each(CASES)(
    '%s over %i season(s) keeps its longest trunk branch near the trunk height',
    (species, seasons) => {
      const state = createNewGameState();
      const tree = createTree(species, 'seed', 99);
      state.trees = [tree];
      const days = seasons * DAYS_PER_SEASON;
      const rng = fixedRng(days);
      for (let d = 0; d < days; d++) {
        state.day++;
        treeDailyTick(tree, state, false, rng);
        if (needsWater(tree)) waterTree(tree, state);
      }
      const longest = Math.max(0, ...trunkBranches(tree).map((b) => b.length));
      const bound = Math.max(tree.trunk.heightCm, 4) + 0.1 * 0.05 * 1.5 * 1.3 * days;
      expect(longest).toBeLessThanOrEqual(bound);
    },
  );

  it('settles a short branch at about 0.83 of a tall trunk, repotted each spring for ten years', () => {
    const state = createNewGameState();
    const tree = createTree('juniper', 'seed', 99);
    state.trees = [tree];
    tree.trunk.heightCm = 10;
    const branch = must(tree.branches[addBranch(tree, -1, 5, 0, 2)]);
    for (let d = 0; d < 10 * YEAR_LENGTH; d++) {
      state.day++;
      if (d % YEAR_LENGTH === 0) tree.vigor = REPOT_VIGOR;
      treeDailyTick(tree, state, false, NEVER);
      if (needsWater(tree)) waterTree(tree, state);
    }
    const ratio = branch.length / tree.trunk.heightCm;
    expect(ratio).toBeGreaterThan(0.78);
    expect(ratio).toBeLessThan(0.86);
  });
});

describe('the twig boost after a strip', () => {
  const SPRING = 0;

  /** mulberry32, so a run draws the same numbers every time. */
  function fixedRng(seed: number): Rng {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** The fixture on `day` with long branches on a tall trunk and full pads. */
  function leafy(day = SPRING): { state: GameState; tree: BonsaiTree } {
    const { state, tree } = fixture(day);
    tree.trunk.heightCm = 30;
    for (const b of tree.branches) b.length = 12;
    setFoliage(tree, 0.8);
    return { state, tree };
  }

  /** Grow `days` days, a tick a day, watered. */
  function grow(tree: BonsaiTree, state: GameState, days: number, rng: Rng): void {
    for (let i = 0; i < days; i++) {
      tree.waterLevel = 50;
      treeDailyTick(tree, state, false, rng);
      state.day += 1;
    }
  }

  it('pins the numbers', () => {
    expect(STRIP_BOOST_DAYS).toBe(28);
    expect(STRIP_TWIG_BOOST).toBe(3);
  });

  it('boosts the stripped branch and its twigs, sprouted since too, and nothing else', () => {
    const { state, tree } = leafy();
    const twig = addBranch(tree, 0, 2, 0, 5);
    expect(stripBranch(tree, state, twig)).toBe('ok');
    const later = addBranch(tree, twig, 1, 0, 3);
    const at = (id: number): number => stripBoostFor(tree, must(tree.branches[id]), state.day);
    expect(at(twig)).toBe(STRIP_TWIG_BOOST);
    expect(at(later)).toBe(STRIP_TWIG_BOOST);
    expect(at(0)).toBe(1);
    expect(at(1)).toBe(1);
  });

  it('lasts STRIP_BOOST_DAYS days and is back to normal after', () => {
    const { state, tree } = leafy();
    stripBranch(tree, state, 0);
    const branch = must(tree.branches[0]);
    expect(stripBoostFor(tree, branch, SPRING + STRIP_BOOST_DAYS - 1)).toBe(STRIP_TWIG_BOOST);
    expect(stripBoostFor(tree, branch, SPRING + STRIP_BOOST_DAYS)).toBe(1);
  });

  it('ignores a strip dated after the day, as a hand-edited save could hold', () => {
    const { state, tree } = leafy();
    stripBranch(tree, state, 0);
    expect(stripBoostFor(tree, must(tree.branches[0]), SPRING - 1)).toBe(1);
  });

  it('multiplies the daily chance: a roll the plain chance misses sprouts inside the window only', () => {
    const roll = TWIG_SPAWN_CHANCE * 2;
    const inside = leafy();
    stripBranch(inside.tree, inside.state, 0);
    treeDailyTick(inside.tree, inside.state, false, () => roll);
    expect(twigsOf(inside.tree, 0)).toHaveLength(1);
    expect(twigsOf(inside.tree, 1)).toHaveLength(0);

    const after = leafy();
    stripBranch(after.tree, after.state, 0);
    after.state.day += STRIP_BOOST_DAYS;
    treeDailyTick(after.tree, after.state, false, () => roll);
    expect(twigsOf(after.tree, 0)).toHaveLength(0);
  });

  it('sprouts more twigs on a stripped branch over the window than on the same tree unstripped', () => {
    const plain = leafy();
    grow(plain.tree, plain.state, STRIP_BOOST_DAYS, fixedRng(7));
    const stripped = leafy();
    stripBranch(stripped.tree, stripped.state, 0);
    grow(stripped.tree, stripped.state, STRIP_BOOST_DAYS, fixedRng(7));
    const twigCount = (tree: BonsaiTree): number => strippableBranches(tree, 0).length - 1;
    expect(twigCount(stripped.tree)).toBeGreaterThan(twigCount(plain.tree));
  });

  it("keeps every order's maxTwigs under the boost", () => {
    const { state, tree } = leafy();
    stripBranch(tree, state, 0);
    grow(tree, state, STRIP_BOOST_DAYS, ALWAYS);
    for (const b of tree.branches) {
      const rule = TWIG_ORDER_RULES[branchOrder(tree, b)];
      expect(twigsOf(tree, b.id).length).toBeLessThanOrEqual(rule?.maxTwigs ?? 0);
    }
    expect(twigsOf(tree, 0)).toHaveLength(MAX_TWIGS_PER_BRANCH);
  });

  it('sprouts nothing while the species is dormant', () => {
    const { state } = leafy(WINTER);
    const maple = createTree('maple', 'seed', 99);
    addBranch(maple, -1, 1, 0, 12);
    maple.trunk.heightCm = 30;
    maple.vitality = 100;
    maple.vigor = 50;
    maple.stripsHistory.push({ branchId: 0, day: WINTER });
    grow(maple, state, 5, ALWAYS);
    expect(maple.branches).toHaveLength(1);
  });
});
