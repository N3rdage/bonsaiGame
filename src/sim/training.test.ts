import { describe, expect, it } from 'vitest';
import { MAX_TWIGS_PER_BRANCH, STRIP_BOOST_DAYS, treeDailyTick } from './growth';
import { addTree } from './pots';
import { MAX_SAVE_HISTORY, deserializeSave, serializeState } from './save';
import { seasonForDay } from './seasons';
import { createNewGameState } from './state';
import {
  addBranch,
  branchOrder,
  createTree,
  deadBranchCount,
  foliageDensity,
  setFoliage,
  stripFoliage,
  twigsOf,
} from './tree';
import {
  MAX_DEAD_BRANCHES,
  MAX_SECONDARY_TRUNKS,
  PINCH_COOLDOWN_DAYS,
  PINCH_REMOVES_CM,
  PINCH_TWIG_CHANCE,
  RAISE_MAX_ORIGIN_FRACTION,
  RAISE_SEASONS,
  STRIP_SEASONS,
  STRIP_VITALITY_COST,
  type RaiseStatus,
  activeWireForBranch,
  applyWire,
  clipBranch,
  jinBranch,
  maxSafeBendDeg,
  pinchBranch,
  pinchCheck,
  pruneBranch,
  pruneCheck,
  pruneTrunk,
  raiseAsTrunk,
  raiseTrunkCheck,
  removeWire,
  stripBranch,
  stripCheck,
  wireTrunk,
} from './training';
import { TUTORIAL_TAKE_CUTTING, TUTORIAL_TRAIN } from './tutorial';
import type { BonsaiTree, GameState, SecondaryTrunk, TrunkMovement } from './types';

function fixture(): { state: GameState; tree: BonsaiTree } {
  const state = createNewGameState();
  state.day = 10;
  const tree = createTree('juniper', 'seed', 99);
  // girth = max(2, length * 0.3) = 2 mm, so maxSafe = 60 - 0.2 * 20 = 56.
  addBranch(tree, -1, 1, 0, 5);
  addBranch(tree, -1, 1.5, 180, 4);
  addBranch(tree, -1, 1.8, 90, 6);
  return { state, tree };
}

function secondaryTrunk(): SecondaryTrunk {
  return { heightCm: 10, girthMm: 4, taper: 0.3, movement: [], originCm: 2, angleDeg: 0 };
}

describe('applyWire', () => {
  it('consumes 1 wire, sets both bends and records the wire', () => {
    const { state, tree } = fixture();
    const rev = tree.revision;
    expect(applyWire(tree, state, 1, 15, 5)).toBe(true);
    expect(state.inventory.wire).toBe(9);
    const b = tree.branches[1];
    expect(b?.wired).toBe(true);
    expect(b?.bend).toBe(15);
    expect(b?.bendV).toBe(5);
    expect(tree.wiresApplied).toEqual([
      { branchId: 1, appliedDay: 10, removedDay: -1, bendTarget: 15, bendTargetV: 5 },
    ]);
    expect(tree.revision).toBe(rev + 1);
  });

  it('refuses with no wire', () => {
    const { state, tree } = fixture();
    state.inventory.wire = 0;
    expect(applyWire(tree, state, 0, 15)).toBe(false);
    expect(tree.branches[0]?.wired).toBe(false);
    expect(tree.wiresApplied).toEqual([]);
  });

  it('refuses invalid branch ids without consuming wire', () => {
    const { state, tree } = fixture();
    expect(applyWire(tree, state, -1, 15)).toBe(false);
    expect(applyWire(tree, state, 3, 15)).toBe(false);
    expect(state.inventory.wire).toBe(10);
  });

  it('costs 10 vitality on crossing the safe threshold, once', () => {
    const { state, tree } = fixture();
    applyWire(tree, state, 0, 56);
    expect(tree.vitality).toBe(100);
    applyWire(tree, state, 0, 57);
    expect(tree.vitality).toBe(90);
    applyWire(tree, state, 0, 80);
    expect(tree.vitality).toBe(90);
  });

  it('judges the threshold on the combined magnitude', () => {
    const { state, tree } = fixture();
    // sqrt(40^2 + 40^2) ~ 56.6 > 56
    applyWire(tree, state, 0, 40, 40);
    expect(tree.vitality).toBe(90);
  });

  it('lets a young branch take the first 15-degree click without cost', () => {
    const { state, tree } = fixture();
    applyWire(tree, state, 0, 15);
    applyWire(tree, state, 0, 30);
    applyWire(tree, state, 0, 45);
    expect(tree.vitality).toBe(100);
  });

  it('tightens the safe bend as the branch thickens', () => {
    const { state, tree } = fixture();
    const branch = tree.branches[0];
    if (branch === undefined) throw new Error('fixture has no branch 0');
    branch.girth = 25; // 2.5 cm: maxSafe = 60 - 2.5 * 20 = 10
    applyWire(tree, state, 0, 10);
    expect(tree.vitality).toBe(100);
    applyWire(tree, state, 0, 11);
    expect(tree.vitality).toBe(90);
  });

  it('wires a twig under the same safe-bend rule', () => {
    const { state, tree } = fixture();
    addBranch(tree, 0, 3, 40, 1.5); // girth 2 mm: maxSafe 56
    applyWire(tree, state, 3, 56);
    expect(tree.vitality).toBe(100);
    applyWire(tree, state, 3, 57);
    expect(tree.vitality).toBe(90);
    expect(tree.branches[3]?.wired).toBe(true);
  });

  it('advances the tutorial from the train step', () => {
    const { state, tree } = fixture();
    state.tutorialStep = TUTORIAL_TRAIN;
    applyWire(tree, state, 0, 10);
    expect(state.tutorialStep).toBe(TUTORIAL_TAKE_CUTTING);
  });
});

describe('maxSafeBendDeg', () => {
  it('reads girth in centimetres: 60 minus 20 per cm', () => {
    expect(maxSafeBendDeg(0)).toBe(60);
    expect(maxSafeBendDeg(2)).toBe(56);
    expect(maxSafeBendDeg(3.6)).toBeCloseTo(52.8, 10);
    expect(maxSafeBendDeg(25)).toBe(10);
    expect(maxSafeBendDeg(30)).toBe(0);
  });

  it('is negative past 3 cm, so any wire there costs vitality', () => {
    expect(maxSafeBendDeg(40)).toBeLessThan(0);
  });
});

describe('removeWire', () => {
  it('springs both bends back to 30% when removed inside 56 days', () => {
    const { state, tree } = fixture();
    applyWire(tree, state, 0, 30, -20);
    state.day += 55;
    removeWire(tree, state, 0);
    const b = tree.branches[0];
    expect(b?.wired).toBe(false);
    expect(b?.bend).toBeCloseTo(9, 10);
    expect(b?.bendV).toBeCloseTo(-6, 10);
    expect(tree.wiresApplied[0]?.removedDay).toBe(65);
    expect(activeWireForBranch(tree, 0)).toBeUndefined();
  });

  it('keeps the bend once the wire has been on 56 days', () => {
    const { state, tree } = fixture();
    applyWire(tree, state, 0, 30, -20);
    state.day += 56;
    removeWire(tree, state, 0);
    expect(tree.branches[0]?.bend).toBe(30);
    expect(tree.branches[0]?.bendV).toBe(-20);
  });

  it('closes the active record and drops the removed one when the next wire goes on', () => {
    const { state, tree } = fixture();
    applyWire(tree, state, 0, 10);
    removeWire(tree, state, 0);
    state.day = 20;
    applyWire(tree, state, 0, 10);
    removeWire(tree, state, 0);
    expect(tree.wiresApplied.map((w) => w.removedDay)).toEqual([20]);
  });
});

describe('activeWireForBranch', () => {
  it('returns the unremoved record for the branch or undefined', () => {
    const { state, tree } = fixture();
    expect(activeWireForBranch(tree, 2)).toBeUndefined();
    applyWire(tree, state, 2, 10);
    expect(activeWireForBranch(tree, 2)?.bendTarget).toBe(10);
    expect(activeWireForBranch(tree, 1)).toBeUndefined();
  });
});

describe('clipBranch', () => {
  it("shortens the branch, clamps at 1 cm and thins that branch's pad 0.05", () => {
    const { state, tree } = fixture();
    expect(clipBranch(tree, state, 0, 2)).toBe(true);
    expect(tree.branches[0]?.length).toBe(3);
    expect(tree.branches.map((b) => b.foliage)).toEqual([0.05, 0.1, 0.1]);
    expect(foliageDensity(tree)).toBeCloseTo(0.25 / 3, 10);
    clipBranch(tree, state, 0, 10);
    expect(tree.branches[0]?.length).toBe(1);
    expect(tree.branches[0]?.foliage).toBe(0);
    expect(tree.clipsHistory).toEqual([
      { branchId: 0, day: 10, amount: 2 },
      { branchId: 0, day: 10, amount: 10 },
    ]);
  });

  it.each([
    ['juniper', 10, 0.05],
    ['maple', 10, 0.05],
    ['pine', 10, 0.15],
    ['pine', 38, 0.05],
  ] as const)('a %s clipped on day %d ends with that pad at %d', (species, day, expected) => {
    const { state, tree } = fixture();
    tree.speciesKey = species;
    state.day = day;
    clipBranch(tree, state, 0, 2);
    expect(tree.branches[0]?.foliage).toBeCloseTo(expected, 10);
    expect(tree.branches[1]?.foliage).toBe(0.1);
  });

  it('candling stops at full density and leaves dead wood alone', () => {
    const { state, tree } = fixture();
    tree.speciesKey = 'pine';
    const [live, dead] = [tree.branches[0], tree.branches[1]];
    if (!live || !dead) throw new Error('fixture has no branches');
    live.foliage = 0.98;
    dead.dead = true;
    dead.foliage = 0.1;
    clipBranch(tree, state, 0, 2);
    clipBranch(tree, state, 1, 2);
    expect(live.foliage).toBe(1);
    expect(dead.foliage).toBe(0.1);
  });

  it('shortens a twig like any branch, down to 1 cm', () => {
    const { state, tree } = fixture();
    addBranch(tree, 0, 3, 40, 1.8);
    expect(clipBranch(tree, state, 3, 0.5)).toBe(true);
    expect(tree.branches[3]?.length).toBeCloseTo(1.3, 10);
    clipBranch(tree, state, 3, 1);
    expect(tree.branches[3]?.length).toBe(1);
  });

  it('returns false for invalid ids', () => {
    const { state, tree } = fixture();
    expect(clipBranch(tree, state, -1, 1)).toBe(false);
    expect(clipBranch(tree, state, 3, 1)).toBe(false);
    expect(tree.clipsHistory).toEqual([]);
  });
});

/** A day in the middle of the first winter (days 85 to 112). */
const WINTER_DAY = 100;

describe('pruneCheck', () => {
  it.each([
    [0, 'spring'],
    [1, 'spring'],
    [28, 'spring'],
    [29, 'summer'],
    [56, 'summer'],
    [57, 'autumn'],
    [84, 'autumn'],
    [113, 'spring'],
    [196, 'autumn'],
  ])('refuses on day %i (%s) as out of season', (day, season) => {
    const { state, tree } = fixture();
    state.day = day;
    expect(seasonForDay(day)).toBe(season);
    expect(pruneCheck(tree, 0, state)).toBe('out_of_season');
  });

  it.each([85, WINTER_DAY, 112, 197, 224])('allows day %i, in winter', (day) => {
    const { state, tree } = fixture();
    state.day = day;
    expect(seasonForDay(day)).toBe('winter');
    expect(pruneCheck(tree, 0, state)).toBe('ok');
  });

  it('names a missing branch in winter, and the season before the branch', () => {
    const { state, tree } = fixture();
    state.day = WINTER_DAY;
    expect(pruneCheck(tree, -1, state)).toBe('no_branch');
    expect(pruneCheck(tree, 3, state)).toBe('no_branch');
    state.day = 10;
    expect(pruneCheck(tree, 3, state)).toBe('out_of_season');
  });
});

describe('pruneBranch', () => {
  it('removes the branch, renumbers survivors and thins foliage 0.1', () => {
    const { state, tree } = fixture();
    state.day = WINTER_DAY;
    setFoliage(tree, 0.5);
    expect(pruneBranch(tree, state, 1)).toBe(true);
    expect(tree.branches.map((b) => b.id)).toEqual([0, 1]);
    expect(tree.branches.map((b) => b.angle)).toEqual([0, 90]);
    expect(foliageDensity(tree)).toBeCloseTo(0.4, 10);
    expect(tree.prunesHistory).toEqual([{ branchId: 1, day: WINTER_DAY }]);
  });

  it('returns false for invalid ids', () => {
    const { state, tree } = fixture();
    state.day = WINTER_DAY;
    expect(pruneBranch(tree, state, -1)).toBe(false);
    expect(pruneBranch(tree, state, 3)).toBe(false);
    expect(tree.branches).toHaveLength(3);
  });

  it.each([0, 29, 57, 84, 113])('refuses on day %i, outside winter, and changes nothing', (day) => {
    const { state, tree } = fixture();
    applyWire(tree, state, 1, 10);
    clipBranch(tree, state, 2, 1);
    state.day = day;
    state.tutorialStep = TUTORIAL_TRAIN;
    const before = structuredClone(tree);
    expect(pruneBranch(tree, state, 1)).toBe(false);
    expect(tree).toEqual(before);
    expect(tree.revision).toBe(before.revision);
    expect(state.tutorialStep).toBe(TUTORIAL_TRAIN);
  });

  it('takes the branch twigs with it and keeps other twigs on their renumbered parents', () => {
    const { state, tree } = fixture();
    addBranch(tree, 0, 2, 30, 1.5); // 3: twig of 0
    addBranch(tree, 1, 2, 200, 1.5); // 4: twig of 1, pruned with it
    addBranch(tree, 2, 3, 120, 1.5); // 5: twig of 2
    applyWire(tree, state, 4, 10);
    applyWire(tree, state, 5, 10);
    clipBranch(tree, state, 4, 0.5);
    clipBranch(tree, state, 5, 0.5);
    state.day = WINTER_DAY;
    expect(pruneBranch(tree, state, 1)).toBe(true);
    expect(tree.branches.map((b) => [b.id, b.parentId, b.angle])).toEqual([
      [0, -1, 0],
      [1, -1, 90],
      [2, 0, 30],
      [3, 1, 120],
    ]);
    expect(tree.wiresApplied.map((w) => [w.branchId, w.removedDay])).toEqual([
      [-1, WINTER_DAY],
      [3, -1],
    ]);
    expect(tree.clipsHistory.map((c) => c.branchId)).toEqual([-1, 3]);
  });

  it('takes twigs at every order with the branch and renumbers parents at every depth', () => {
    const { state, tree } = fixture();
    addBranch(tree, 1, 2, 10, 3); // 3: twig of 1
    addBranch(tree, 3, 1, 11, 2); // 4: of 3
    addBranch(tree, 2, 2, 20, 3); // 5: twig of 2
    addBranch(tree, 4, 1, 12, 1); // 6: of 4
    addBranch(tree, 5, 1, 21, 2); // 7: of 5
    addBranch(tree, 7, 1, 22, 1); // 8: of 7
    state.day = WINTER_DAY;
    expect(pruneBranch(tree, state, 3)).toBe(true);
    expect(tree.branches.map((b) => [b.id, b.parentId, b.angle])).toEqual([
      [0, -1, 0],
      [1, -1, 180],
      [2, -1, 90],
      [3, 2, 20],
      [4, 3, 21],
      [5, 4, 22],
    ]);
    expect(pruneBranch(tree, state, 2)).toBe(true);
    expect(tree.branches.map((b) => b.id)).toEqual([0, 1]);
  });

  it('leaves clipping open in every season', () => {
    for (const day of [10, 40, 70, WINTER_DAY]) {
      const { state, tree } = fixture();
      state.day = day;
      expect(clipBranch(tree, state, 0, 1)).toBe(true);
      expect(tree.branches[0]?.length).toBe(4);
    }
  });
});

describe('jinBranch', () => {
  it('leaves the branch dead in place, thins foliage 0.1 and logs no prune', () => {
    const { state, tree } = fixture();
    state.day = WINTER_DAY;
    state.tutorialStep = TUTORIAL_TRAIN;
    setFoliage(tree, 0.5);
    const rev = tree.revision;
    expect(jinBranch(tree, state, 1)).toBe(true);
    expect(tree.branches.map((b) => [b.id, b.dead])).toEqual([
      [0, false],
      [1, true],
      [2, false],
    ]);
    expect(foliageDensity(tree)).toBeCloseTo(0.4, 10);
    expect(tree.prunesHistory).toEqual([]);
    expect(tree.revision).toBeGreaterThan(rev);
    expect(state.tutorialStep).not.toBe(TUTORIAL_TRAIN);
  });

  it('refuses outside winter, on a missing branch and on dead wood, changing nothing', () => {
    const { state, tree } = fixture();
    state.day = 10;
    expect(jinBranch(tree, state, 1)).toBe(false);
    state.day = WINTER_DAY;
    expect(jinBranch(tree, state, 3)).toBe(false);
    expect(jinBranch(tree, state, 1)).toBe(true);
    const before = structuredClone(tree);
    expect(jinBranch(tree, state, 1)).toBe(false);
    expect(tree).toEqual(before);
  });

  it('cuts its twigs away, takes its wire off holding the bend, and renumbering keeps dead', () => {
    const { state, tree } = fixture();
    addBranch(tree, 1, 2, 200, 1.5); // 3: twig of 1, cut away by the jin
    addBranch(tree, 2, 3, 120, 1.5); // 4: twig of 2
    applyWire(tree, state, 1, 20);
    state.day = WINTER_DAY;
    expect(jinBranch(tree, state, 1)).toBe(true);
    expect(tree.branches.map((b) => [b.id, b.parentId, b.dead])).toEqual([
      [0, -1, false],
      [1, -1, true],
      [2, -1, false],
      [3, 2, false],
    ]);
    expect(tree.branches[1]).toMatchObject({ wired: false, bend: 20 });
    expect(tree.wiresApplied.map((w) => [w.branchId, w.removedDay])).toEqual([[1, WINTER_DAY]]);
    // A twig cannot be made jin: the pad and twig rules read every twig as live.
    const beforeTwig = structuredClone(tree);
    expect(jinBranch(tree, state, 3)).toBe(false);
    expect(tree).toEqual(beforeTwig);
    // A later prune removes the dead wood; the survivors keep their own flags.
    expect(jinBranch(tree, state, 0)).toBe(true);
    expect(pruneBranch(tree, state, 1)).toBe(true);
    expect(tree.branches.map((b) => [b.id, b.parentId, b.dead])).toEqual([
      [0, -1, true],
      [1, -1, false],
      [2, 1, false],
    ]);
  });

  it('cuts away twigs at every order and keeps the other branches twigs', () => {
    const { state, tree } = fixture();
    addBranch(tree, 1, 2, 10, 3); // 3: twig of 1
    addBranch(tree, 2, 2, 20, 3); // 4: twig of 2
    addBranch(tree, 3, 1, 11, 2); // 5: of 3
    addBranch(tree, 4, 1, 21, 2); // 6: of 4
    addBranch(tree, 5, 1, 12, 1); // 7: of 5
    state.day = WINTER_DAY;
    expect(jinBranch(tree, state, 1)).toBe(true);
    expect(tree.branches.map((b) => [b.id, b.parentId, b.dead, b.angle])).toEqual([
      [0, -1, false, 0],
      [1, -1, true, 180],
      [2, -1, false, 90],
      [3, 2, false, 20],
      [4, 3, false, 21],
    ]);
  });

  it('caps the trunks beside the main one at four', () => {
    expect(MAX_SECONDARY_TRUNKS).toBe(4);
  });

  it('carries at most MAX_DEAD_BRANCHES jins; pruning one away frees a place', () => {
    expect(MAX_DEAD_BRANCHES).toBe(5);
    const { state, tree } = fixture();
    state.day = WINTER_DAY;
    while (tree.branches.length < MAX_DEAD_BRANCHES + 2) addBranch(tree, -1, 1, 0, 5);
    for (let id = 0; id < MAX_DEAD_BRANCHES; id++) expect(jinBranch(tree, state, id)).toBe(true);
    const before = structuredClone(tree);
    expect(jinBranch(tree, state, MAX_DEAD_BRANCHES)).toBe(false);
    expect(tree).toEqual(before);
    expect(pruneBranch(tree, state, 0)).toBe(true);
    expect(jinBranch(tree, state, MAX_DEAD_BRANCHES - 1)).toBe(true);
    expect(deadBranchCount(tree)).toBe(MAX_DEAD_BRANCHES);
  });

  it('dead wood takes no wire, no pinch, and a clip leaves the foliage alone', () => {
    const { state, tree } = fixture();
    state.day = WINTER_DAY;
    jinBranch(tree, state, 0);
    setFoliage(tree, 0.5);
    expect(applyWire(tree, state, 0, 15)).toBe(false);
    expect(state.inventory.wire).toBe(10);
    expect(pinchCheck(tree, 0, state)).toBe('no_branch');
    expect(pinchBranch(tree, state, 0)).toBe('no_branch');
    expect(clipBranch(tree, state, 0, 1)).toBe(true);
    expect(tree.branches[0]?.length).toBe(4);
    expect(foliageDensity(tree)).toBe(0.5);
  });
});

describe('pruneTrunk', () => {
  /** Branches 0 and 1 on the main trunk, 2 (with twig 3) on secondary 0, 4 (with twig 5) on secondary 1. */
  function threeTrunks(): { state: GameState; tree: BonsaiTree } {
    const state = createNewGameState();
    state.day = WINTER_DAY;
    const tree = createTree('juniper', 'seed', 99);
    tree.secondaryTrunks.push(secondaryTrunk(), { ...secondaryTrunk(), angleDeg: 180 });
    addBranch(tree, -1, 1, 0, 5);
    addBranch(tree, -1, 1.5, 180, 6);
    addBranch(tree, -1, 3, 90, 5, 0);
    addBranch(tree, 2, 2, 120, 1);
    addBranch(tree, -1, 4, 270, 5, 1);
    addBranch(tree, 4, 2, 300, 1);
    return { state, tree };
  }

  it('cuts a secondary with its branches and twigs, renumbering the rest', () => {
    const { state, tree } = threeTrunks();
    setFoliage(tree, 0.5);
    const second = tree.secondaryTrunks[1];
    const rev = tree.revision;
    expect(pruneTrunk(tree, state, 0)).toBe(true);
    expect(tree.secondaryTrunks).toEqual([second]);
    expect(tree.branches.map((b) => [b.id, b.parentId, b.trunkId, b.angle])).toEqual([
      [0, -1, -1, 0],
      [1, -1, -1, 180],
      [2, -1, 0, 270],
      [3, 2, 0, 300],
    ]);
    expect(foliageDensity(tree)).toBeCloseTo(0.4, 10);
    expect(tree.revision).toBeGreaterThan(rev);
  });

  it('keeps the histories on their branches, retiring the cut ones', () => {
    const { state, tree } = threeTrunks();
    applyWire(tree, state, 2, 15);
    applyWire(tree, state, 4, 15);
    clipBranch(tree, state, 4, 1);
    pinchBranch(tree, state, 2, () => 0.99);
    pinchBranch(tree, state, 5, () => 0.99);
    expect(pruneTrunk(tree, state, 0)).toBe(true);
    expect(tree.wiresApplied.map((w) => [w.branchId, w.removedDay])).toEqual([
      [-1, WINTER_DAY],
      [2, -1],
    ]);
    expect(tree.clipsHistory.map((c) => c.branchId)).toEqual([2]);
    expect(tree.pinchesHistory.map((p) => p.branchId)).toEqual([3]);
  });

  it('refuses the main trunk, a missing trunk and any day outside winter', () => {
    const { state, tree } = threeTrunks();
    const before = structuredClone(tree);
    expect(pruneTrunk(tree, state, -1)).toBe(false);
    expect(pruneTrunk(tree, state, 2)).toBe(false);
    state.day = 10;
    expect(pruneTrunk(tree, state, 0)).toBe(false);
    expect(tree).toEqual(before);
  });
});

describe('raiseAsTrunk', () => {
  const SPRING_DAY = 10;
  const SUMMER_DAY = 40;
  const AUTUMN_DAY = 60;

  /** A 9 cm main trunk (lowest third up to 3 cm): branch 0 low with twigs 3 and 4, 1 low, 2 high. */
  function lowBranches(): { state: GameState; tree: BonsaiTree } {
    const state = createNewGameState();
    state.day = SPRING_DAY;
    const tree = createTree('juniper', 'seed', 99);
    tree.trunk.heightCm = 9;
    tree.trunk.taper = 0.4;
    addBranch(tree, -1, 2, -30, 6);
    addBranch(tree, -1, 3, 90, 5);
    addBranch(tree, -1, 3.1, 180, 5);
    addBranch(tree, 0, 1.5, 200, 2);
    addBranch(tree, 0, 4, 250, 1.5);
    return { state, tree };
  }

  it('raises from the main trunk lowest third, in spring or summer, for 1 wire', () => {
    expect(RAISE_MAX_ORIGIN_FRACTION).toBeCloseTo(1 / 3, 12);
    expect(RAISE_SEASONS).toEqual(['spring', 'summer']);
    expect(seasonForDay(SPRING_DAY)).toBe('spring');
    expect(seasonForDay(SUMMER_DAY)).toBe('summer');
    expect(seasonForDay(AUTUMN_DAY)).toBe('autumn');
  });

  it('turns the branch into a secondary trunk and its twigs into that trunk branches', () => {
    const { state, tree } = lowBranches();
    state.tutorialStep = TUTORIAL_TRAIN;
    const raised = structuredClone(tree.branches[0]);
    const rev = tree.revision;
    expect(raiseTrunkCheck(tree, 0, state)).toBe('ok');
    expect(raiseAsTrunk(tree, state, 0)).toBe('ok');
    expect(state.inventory.wire).toBe(9);
    expect(tree.secondaryTrunks).toEqual([
      {
        heightCm: 6,
        girthMm: raised?.girth,
        taper: 0.4,
        movement: [],
        originCm: 2,
        angleDeg: 330,
      },
    ]);
    expect(tree.branches.map((b) => [b.id, b.parentId, b.trunkId, b.originY, b.angle])).toEqual([
      [0, -1, -1, 3, 90],
      [1, -1, -1, 3.1, 180],
      [2, -1, 0, 1.5, 200],
      [3, -1, 0, 4, 250],
    ]);
    expect(tree.revision).toBeGreaterThan(rev);
    expect(state.tutorialStep).not.toBe(TUTORIAL_TRAIN);
  });

  it('carries the twigs of its twigs onto the new trunk, one order shallower', () => {
    const { state, tree } = lowBranches();
    addBranch(tree, 3, 1, 210, 1); // 5: twig of twig 3
    addBranch(tree, 5, 0.5, 220, 0.5); // 6: of 5
    expect(raiseAsTrunk(tree, state, 0)).toBe('ok');
    expect(tree.branches.map((b) => [b.id, b.parentId, b.trunkId, b.angle])).toEqual([
      [0, -1, -1, 90],
      [1, -1, -1, 180],
      [2, -1, 0, 200],
      [3, -1, 0, 250],
      [4, 2, 0, 210],
      [5, 4, 0, 220],
    ]);
    expect(tree.branches.map((b) => branchOrder(tree, b))).toEqual([0, 0, 0, 0, 1, 2]);
  });

  it('retires the raised branch wire and keeps the other histories on their branches', () => {
    const { state, tree } = lowBranches();
    applyWire(tree, state, 0, 15);
    applyWire(tree, state, 3, 10);
    clipBranch(tree, state, 1, 1);
    pinchBranch(tree, state, 0, () => 0.99);
    pinchBranch(tree, state, 4, () => 0.99);
    state.day = SUMMER_DAY - 1;
    expect(raiseAsTrunk(tree, state, 0)).toBe('ok');
    expect(state.inventory.wire).toBe(7);
    expect(tree.wiresApplied.map((w) => [w.branchId, w.removedDay])).toEqual([
      [-1, SUMMER_DAY - 1],
      [2, -1],
    ]);
    expect(tree.clipsHistory.map((c) => c.branchId)).toEqual([0]);
    expect(tree.pinchesHistory.map((p) => p.branchId)).toEqual([3]);
  });

  it('raises in summer, and the new trunk survives a save round-trip', () => {
    const { state, tree } = lowBranches();
    state.day = SUMMER_DAY;
    expect(raiseAsTrunk(tree, state, 1)).toBe('ok');
    state.trees = [];
    addTree(state, tree, 'shed');
    const loaded = deserializeSave(serializeState(state, new Date(0)));
    expect(loaded.trees[0]?.secondaryTrunks).toEqual(tree.secondaryTrunks);
    expect(loaded.trees[0]?.branches).toEqual(tree.branches);
  });

  it.each<[RaiseStatus, (f: { state: GameState; tree: BonsaiTree }) => number]>([
    ['no_branch', () => 9],
    [
      'jin',
      ({ tree: t }) => {
        if (t.branches[1]) t.branches[1].dead = true;
        return 1;
      },
    ],
    ['twig', () => 3],
    ['too_high', () => 2],
    [
      'too_high',
      ({ tree: t }) => {
        t.secondaryTrunks.push(secondaryTrunk());
        if (t.branches[1]) t.branches[1].trunkId = 0;
        return 1;
      },
    ],
    [
      'full',
      ({ tree: t }) => {
        while (t.secondaryTrunks.length < MAX_SECONDARY_TRUNKS)
          t.secondaryTrunks.push(secondaryTrunk());
        return 1;
      },
    ],
    [
      'out_of_season',
      ({ state: s }) => {
        s.day = AUTUMN_DAY;
        return 1;
      },
    ],
    [
      'out_of_season',
      ({ state: s }) => {
        s.day = WINTER_DAY;
        return 1;
      },
    ],
    [
      'no_wire',
      ({ state: s }) => {
        s.inventory.wire = 0;
        return 1;
      },
    ],
  ])('refuses with %s, changing nothing and using no wire', (status, setup) => {
    const { state, tree } = lowBranches();
    const id = setup({ state, tree });
    const before = structuredClone(tree);
    const wire = state.inventory.wire;
    expect(raiseTrunkCheck(tree, id, state)).toBe(status);
    expect(raiseAsTrunk(tree, state, id)).toBe(status);
    expect(tree).toEqual(before);
    expect(state.inventory.wire).toBe(wire);
  });
});

describe('wireTrunk', () => {
  it('consumes 1 wire and appends a movement event', () => {
    const { state, tree } = fixture();
    const rev = tree.revision;
    expect(wireTrunk(tree, state, 5, 90)).toBe(true);
    expect(state.inventory.wire).toBe(9);
    expect(tree.trunk.movement).toEqual([{ y: 5, angleDeg: 90 }]);
    expect(tree.revision).toBe(rev + 1);
  });

  it('refuses with no wire', () => {
    const { state, tree } = fixture();
    state.inventory.wire = 0;
    expect(wireTrunk(tree, state, 5, 90)).toBe(false);
    expect(tree.trunk.movement).toEqual([]);
  });

  it('bends a secondary trunk, and refuses a trunk id that names none', () => {
    const { state, tree } = fixture();
    tree.secondaryTrunks.push(secondaryTrunk(), secondaryTrunk());
    expect(wireTrunk(tree, state, 3, 45, 1)).toBe(true);
    expect(tree.secondaryTrunks[1]?.movement).toEqual([{ y: 3, angleDeg: 45 }]);
    expect(tree.secondaryTrunks[0]?.movement).toEqual([]);
    expect(tree.trunk.movement).toEqual([]);
    expect(wireTrunk(tree, state, 3, 45, 2)).toBe(false);
    expect(state.inventory.wire).toBe(9);
  });

  it('refuses a secondary bend that would put that trunk into the pot', () => {
    const { state, tree } = fixture();
    tree.trunk.heightCm = 30;
    tree.secondaryTrunks.push({ ...secondaryTrunk(), heightCm: 30, originCm: 0 });
    // Leaving the base 20 degrees out, three bends lay it level, as four do the main trunk.
    const level = Array.from({ length: 3 }, () => ({ y: 0, angleDeg: 0 }));
    for (const event of level) tree.secondaryTrunks[0]?.movement.push(event);
    const before = structuredClone(tree);
    expect(wireTrunk(tree, state, 0, 0, 0)).toBe(false);
    expect(tree).toEqual(before);
    expect(state.inventory.wire).toBe(10);
    expect(wireTrunk(tree, state, 12, 0, 0)).toBe(true);
    expect(tree.secondaryTrunks[0]?.movement).toHaveLength(4);
  });

  describe('against the pot', () => {
    const level = (n: number): TrunkMovement[] =>
      Array.from({ length: n }, () => ({ y: 0, angleDeg: 0 }));

    it('refuses a bend that would put the trunk into the pot and changes nothing', () => {
      const { state, tree } = fixture();
      tree.trunk.heightCm = 30;
      tree.trunk.movement = level(4);
      const before = structuredClone({ tree, inventory: state.inventory });
      expect(wireTrunk(tree, state, 0, 0)).toBe(false);
      expect({ tree, inventory: state.inventory }).toEqual(before);
      expect(state.inventory.wire).toBe(10);
    });

    it('still allows a bend that keeps the trunk out of the pot', () => {
      const { state, tree } = fixture();
      tree.trunk.heightCm = 30;
      tree.trunk.movement = level(4);
      expect(wireTrunk(tree, state, 12, 0)).toBe(true);
      expect(state.inventory.wire).toBe(9);
      expect(tree.trunk.movement).toHaveLength(5);
    });

    it('lets a trunk that already runs through the pot bend without making it worse', () => {
      const { state, tree } = fixture();
      tree.trunk.heightCm = 30;
      tree.trunk.movement = level(9);
      expect(wireTrunk(tree, state, 10, 180)).toBe(true);
      expect(tree.trunk.movement).toHaveLength(10);
    });
  });
});

describe('pinchBranch', () => {
  /** An rng that returns `values` in turn, then 0.5. */
  function seq(...values: number[]): () => number {
    return () => values.shift() ?? 0.5;
  }

  it('pins the numbers', () => {
    expect(PINCH_REMOVES_CM).toBe(0.3);
    expect(PINCH_TWIG_CHANCE).toBe(0.3);
    expect(PINCH_COOLDOWN_DAYS).toBe(7);
  });

  it('shortens the tip, records the pinch and leaves foliage and inventory alone', () => {
    const { state, tree } = fixture();
    const inventory = { ...state.inventory };
    const density = foliageDensity(tree);
    const rev = tree.revision;
    expect(pinchBranch(tree, state, 0, seq(0.99))).toBe('ok');
    expect(tree.branches[0]?.length).toBeCloseTo(5 - PINCH_REMOVES_CM);
    expect(foliageDensity(tree)).toBe(density);
    expect(state.inventory).toEqual(inventory);
    expect(tree.pinchesHistory).toEqual([{ branchId: 0, day: 10 }]);
    expect(tree.revision).toBeGreaterThan(rev);
  });

  it('floors the length at 1 cm', () => {
    const { state, tree } = fixture();
    addBranch(tree, -1, 1, 0, 1.1);
    pinchBranch(tree, state, 3, seq(0.99));
    expect(tree.branches[3]?.length).toBe(1);
  });

  it('starts a twig on a roll under the chance times the spring multiplier (1.3)', () => {
    const { state, tree } = fixture();
    expect(seasonForDay(state.day)).toBe('spring');
    expect(pinchBranch(tree, state, 0, seq(PINCH_TWIG_CHANCE * 1.3 - 0.01))).toBe('twig');
    expect(tree.branches[3]?.parentId).toBe(0);
    const again = fixture();
    expect(pinchBranch(again.tree, again.state, 0, seq(PINCH_TWIG_CHANCE * 1.3 + 0.01))).toBe('ok');
    expect(again.tree.branches).toHaveLength(3);
  });

  it('starts no twig while the species is dormant', () => {
    const { state, tree } = fixture();
    state.day = WINTER_DAY;
    expect(pinchBranch(tree, state, 0, seq(0))).toBe('ok');
    expect(tree.branches).toHaveLength(3);
  });

  it('starts twigs in winter on a winter-active species, at the winter multiplier (0.4)', () => {
    const { state, tree } = fixture();
    tree.speciesKey = 'pine';
    state.day = WINTER_DAY;
    expect(pinchBranch(tree, state, 0, seq(PINCH_TWIG_CHANCE * 0.4 - 0.01))).toBe('twig');
  });

  it('draws no roll for a branch or twig too short for its order to take a twig', () => {
    const { state, tree } = fixture();
    addBranch(tree, -1, 1, 0, 4.2); // 3: under TWIG_MIN_PARENT_CM once pinched
    addBranch(tree, 0, 2, 30, 3.2); // 4: twig of 0, under 3 cm once pinched
    let draws = 0;
    const rng = (): number => {
      draws++;
      return 0;
    };
    expect(pinchBranch(tree, state, 3, rng)).toBe('ok');
    expect(pinchBranch(tree, state, 4, rng)).toBe('ok');
    expect(draws).toBe(0);
    expect(tree.branches).toHaveLength(5);
  });

  it('starts a twig on a long enough twig, one order deeper, but never on an order-3 twig', () => {
    const { state, tree } = fixture();
    const twig = addBranch(tree, 0, 2, 30, 3.5); // order 1
    const roll = PINCH_TWIG_CHANCE * 1.3 - 0.01;
    expect(pinchBranch(tree, state, twig, seq(roll))).toBe('twig');
    const sub = tree.branches.length - 1;
    expect(tree.branches[sub]).toMatchObject({ parentId: twig, length: 0.6 + 0.5 * 0.6 });
    const deepest = addBranch(tree, sub, 0.5, 0, 9); // order 3
    let draws = 0;
    expect(
      pinchBranch(tree, state, deepest, () => {
        draws++;
        return 0;
      }),
    ).toBe('ok');
    expect(draws).toBe(0);
  });

  it('keeps only the pinches the cooldown still needs', () => {
    const { state, tree } = fixture();
    pinchBranch(tree, state, 0, seq(0.99));
    state.day += 1;
    pinchBranch(tree, state, 1, seq(0.99));
    state.day += PINCH_COOLDOWN_DAYS - 1;
    pinchBranch(tree, state, 2, seq(0.99));
    expect(tree.pinchesHistory).toEqual([
      { branchId: 1, day: 11 },
      { branchId: 2, day: 10 + PINCH_COOLDOWN_DAYS },
    ]);
  });

  it('stays loadable after more pinches than a save keeps', () => {
    const { state, tree } = fixture();
    for (let i = 0; i <= MAX_SAVE_HISTORY; i++) {
      pinchBranch(tree, state, i % 3, seq(0.99));
      state.day += PINCH_COOLDOWN_DAYS;
    }
    state.trees = [];
    addTree(state, tree, 'shed');
    const loaded = deserializeSave(serializeState(state, new Date(0)));
    expect(loaded.trees[0]?.pinchesHistory).toHaveLength(1);
  });

  it('advances the tutorial from the train step', () => {
    const { state, tree } = fixture();
    state.tutorialStep = TUTORIAL_TRAIN;
    pinchBranch(tree, state, 0, seq(0.99));
    expect(state.tutorialStep).toBe(TUTORIAL_TAKE_CUTTING);
  });

  it('respects the twigs-a-branch cap', () => {
    const { state, tree } = fixture();
    for (let i = 0; i < MAX_TWIGS_PER_BRANCH; i++) addBranch(tree, 0, 2, 30, 1.5);
    expect(pinchBranch(tree, state, 0, seq(0))).toBe('ok');
    expect(twigsOf(tree, 0)).toHaveLength(MAX_TWIGS_PER_BRANCH);
  });

  it('cools a branch for PINCH_COOLDOWN_DAYS, changing nothing meanwhile', () => {
    const { state, tree } = fixture();
    pinchBranch(tree, state, 0, seq(0.99));
    const length = tree.branches[0]?.length;
    state.day += PINCH_COOLDOWN_DAYS - 1;
    expect(pinchCheck(tree, 0, state)).toBe('cooling');
    expect(pinchBranch(tree, state, 0, seq(0))).toBe('cooling');
    expect(tree.branches[0]?.length).toBe(length);
    expect(tree.pinchesHistory).toHaveLength(1);
    expect(pinchBranch(tree, state, 1, seq(0.99))).toBe('ok');
    state.day += 1;
    expect(pinchBranch(tree, state, 0, seq(0.99))).toBe('ok');
  });

  it('names a missing branch', () => {
    const { state, tree } = fixture();
    expect(pinchBranch(tree, state, -1)).toBe('no_branch');
    expect(pinchBranch(tree, state, 3)).toBe('no_branch');
    expect(tree.pinchesHistory).toEqual([]);
  });

  it('follows pruneBranch renumbering, dropping the pruned branch and its twigs', () => {
    const { state, tree } = fixture();
    addBranch(tree, 1, 2, 200, 1.5); // 3: twig of 1, pruned with it
    for (const id of [0, 1, 2, 3]) pinchBranch(tree, state, id, seq(0.99));
    state.day = WINTER_DAY;
    expect(pruneBranch(tree, state, 1)).toBe(true);
    expect(tree.pinchesHistory).toEqual([
      { branchId: 0, day: 10 },
      { branchId: 1, day: 10 },
    ]);
  });
});

describe('training on foliage pads', () => {
  it("removes a pruned branch's pads with it before thinning the rest 0.1", () => {
    const { state, tree } = fixture();
    state.day = WINTER_DAY;
    setFoliage(tree, 0.5);
    const pruned = tree.branches[1];
    if (!pruned) throw new Error('fixture has branch 1');
    pruned.foliage = 0.875;
    expect(foliageDensity(tree)).toBe(0.625);
    expect(pruneBranch(tree, state, 1)).toBe(true);
    expect(tree.branches).not.toContain(pruned);
    expect(tree.branches.map((b) => b.foliage)).toEqual([0.4, 0.4]);
    expect(foliageDensity(tree)).toBe(0.4);
  });

  it("thins a clipped branch's twigs with it and leaves the other pads alone", () => {
    const { state, tree } = fixture();
    setFoliage(tree, 0.5);
    addBranch(tree, 0, 2, 30, 2);
    clipBranch(tree, state, 0, 1);
    expect(tree.branches.map((b) => b.foliage)).toEqual([0.45, 0.5, 0.5, 0.45]);
  });

  it('thins the same 0.05 a clip took from the whole tree when it has one pad', () => {
    const state = createNewGameState();
    const tree = createTree('juniper', 'seed', 99);
    addBranch(tree, -1, 1, 0, 5);
    setFoliage(tree, 0.5);
    clipBranch(tree, state, 0, 1);
    expect(foliageDensity(tree)).toBe(0.45);
  });
});

describe('stripBranch', () => {
  const SUMMER_DAY = 40;
  const AUTUMN_DAY = 60;
  const WINTER_DAY = 90;
  const NEVER = (): number => 0.99;

  /** The fixture in summer with a twig on branch 0 and every pad at 0.8. */
  function leafy(): { state: GameState; tree: BonsaiTree; twig: number } {
    const { state, tree } = fixture();
    state.day = SUMMER_DAY;
    const twig = addBranch(tree, 0, 2, 0, 2);
    setFoliage(tree, 0.8);
    tree.vitality = 100;
    return { state, tree, twig };
  }

  it('pins the numbers', () => {
    expect(STRIP_SEASONS).toEqual(['spring', 'summer']);
    expect(STRIP_VITALITY_COST).toBe(2);
  });

  it('takes the branch and its twig to 0, costs vitality and leaves the sibling branches', () => {
    const { state, tree, twig } = leafy();
    const rev = tree.revision;
    const length = tree.branches[0]?.length;
    expect(stripBranch(tree, state, 0)).toBe('ok');
    expect(tree.branches[0]?.foliage).toBe(0);
    expect(tree.branches[twig]?.foliage).toBe(0);
    expect(tree.branches[1]?.foliage).toBe(0.8);
    expect(tree.branches[2]?.foliage).toBe(0.8);
    expect(tree.vitality).toBe(100 - STRIP_VITALITY_COST);
    expect(tree.branches[0]?.length).toBe(length);
    expect(tree.branches[0]?.dead).toBe(false);
    expect(tree.revision).toBeGreaterThan(rev);
  });

  it('strips just a twig, and not its parent', () => {
    const { state, tree, twig } = leafy();
    expect(stripBranch(tree, state, twig)).toBe('ok');
    expect(tree.branches[twig]?.foliage).toBe(0);
    expect(tree.branches[0]?.foliage).toBe(0.8);
  });

  it('works in spring and refuses in autumn and winter, changing nothing', () => {
    const { state, tree } = leafy();
    state.day = 10;
    expect(stripCheck(tree, 0, state)).toBe('ok');
    for (const day of [AUTUMN_DAY, WINTER_DAY]) {
      state.day = day;
      const before = structuredClone(tree);
      expect(stripBranch(tree, state, 0)).toBe('out_of_season');
      expect(tree).toEqual(before);
    }
  });

  it('checks the season before the branch', () => {
    const { state, tree } = leafy();
    state.day = WINTER_DAY;
    expect(stripCheck(tree, 99, state)).toBe('out_of_season');
  });

  it('refuses a missing branch and dead wood, changing nothing', () => {
    const { state, tree } = leafy();
    const dead = tree.branches[1];
    if (dead !== undefined) dead.dead = true;
    for (const id of [-1, 99, 1]) {
      const before = structuredClone(tree);
      expect(stripBranch(tree, state, id)).toBe('no_branch');
      expect(tree).toEqual(before);
    }
  });

  it('refuses a branch whose subtree is already bare and spends nothing', () => {
    const { state, tree } = leafy();
    stripFoliage(tree, 0);
    const before = structuredClone(tree);
    expect(stripBranch(tree, state, 0)).toBe('bare');
    expect(tree).toEqual(before);
    expect(tree.vitality).toBe(100);
  });

  it('strips a bare parent whose twig still has leaves', () => {
    const { state, tree, twig } = leafy();
    const parent = tree.branches[0];
    if (parent !== undefined) parent.foliage = 0;
    expect(stripCheck(tree, 0, state)).toBe('ok');
    expect(stripBranch(tree, state, 0)).toBe('ok');
    expect(tree.branches[twig]?.foliage).toBe(0);
  });

  it('refuses a parent whose only pad, on its twig, is stripped, though its own hidden foliage is not', () => {
    const { state, tree, twig } = leafy();
    expect(stripBranch(tree, state, twig)).toBe('ok');
    expect(tree.branches[0]?.foliage).toBe(0.8);
    const before = structuredClone(tree);
    expect(stripBranch(tree, state, 0)).toBe('bare');
    expect(tree).toEqual(before);
  });

  it('records the strip, and only refusals record nothing', () => {
    const { state, tree, twig } = leafy();
    expect(stripBranch(tree, state, twig)).toBe('ok');
    expect(stripBranch(tree, state, twig)).toBe('bare');
    expect(tree.stripsHistory).toEqual([{ branchId: twig, day: SUMMER_DAY }]);
  });

  it('drops the records past the twig boost when it records a new one', () => {
    const { state, tree } = leafy();
    state.day = 10;
    stripBranch(tree, state, 1);
    state.day = 20;
    stripBranch(tree, state, 2);
    state.day = 10 + STRIP_BOOST_DAYS;
    stripBranch(tree, state, 0);
    expect(tree.stripsHistory).toEqual([
      { branchId: 2, day: 20 },
      { branchId: 0, day: 10 + STRIP_BOOST_DAYS },
    ]);
  });

  it('follows pruneBranch renumbering, dropping the pruned branch and its twigs', () => {
    const { state, tree, twig } = leafy();
    for (const id of [1, 2, twig]) stripBranch(tree, state, id);
    state.day = WINTER_DAY;
    expect(pruneBranch(tree, state, 0)).toBe(true);
    expect(tree.stripsHistory).toEqual([
      { branchId: 0, day: SUMMER_DAY },
      { branchId: 1, day: SUMMER_DAY },
    ]);
  });

  it('never takes vitality below 0', () => {
    const { state, tree } = leafy();
    tree.vitality = 1;
    expect(stripBranch(tree, state, 0)).toBe('ok');
    expect(tree.vitality).toBe(0);
  });

  it('advances the train step of the tutorial', () => {
    const { state, tree } = leafy();
    state.tutorialStep = TUTORIAL_TRAIN;
    stripBranch(tree, state, 0);
    expect(state.tutorialStep).not.toBe(TUTORIAL_TRAIN);
  });

  it('lets the leaves grow back with the daily tick', () => {
    const { state, tree } = leafy();
    stripBranch(tree, state, 0);
    for (let i = 0; i < 10; i++) {
      state.day += 1;
      treeDailyTick(tree, state, false, NEVER);
    }
    expect(tree.branches[0]?.foliage).toBeGreaterThan(0);
    expect(tree.branches[0]?.foliage).toBeLessThan(0.8);
  });

  it('does not regrow on a deciduous tree in its dormant season', () => {
    const { state } = leafy();
    const maple = createTree('maple', 'seed', 99);
    addBranch(maple, -1, 1, 0, 5);
    setFoliage(maple, 0.8);
    maple.vitality = 100;
    maple.waterLevel = 50;
    state.day = SUMMER_DAY;
    expect(stripBranch(maple, state, 0)).toBe('ok');
    state.day = WINTER_DAY;
    treeDailyTick(maple, state, false, NEVER);
    expect(maple.branches[0]?.foliage).toBe(0);
  });
});
