import { describe, expect, it } from 'vitest';
import {
  REPOT_COOLDOWN_DAYS,
  REPOT_VIGOR,
  joinForest,
  joinForestCheck,
  liftOut,
  liftOutCheck,
  repotTree,
} from './growth';
import {
  FOREST_MIN_GAP_CM,
  FOREST_POT_SHAPES,
  MAX_FOREST_TREES,
  POT_DIMENSIONS,
  addTree,
  forestPlacement,
  nextForestShape,
  ownPot,
  potOf,
  treesInPot,
} from './pots';
import { forestMult, scorePot } from './forestScore';
import { sellPrice, sellTree } from './shop';
import { scoreTree } from './scoring';
import { createNewGameState } from './state';
import {
  CARRIED,
  carriedTree,
  isDisplayed,
  pickUpTree,
  placeTree,
  putDownTree,
  spawnTree,
  treesInRoom,
} from './tree';
import type { BonsaiTree, GameState, PotShape, SpeciesKey } from './types';
import { roundHalfToEven } from './world';

/** Day 113 is the first day of the second spring, well past a day-0 repot's cooldown. */
const SPRING = 113;
const SUMMER = 30;

function emptyState(day = SPRING): GameState {
  const state = createNewGameState();
  state.trees = [];
  state.pots = [];
  state.day = day;
  state.inventory.pot = 5;
  return state;
}

function plant(
  state: GameState,
  location = 'shed',
  heightCm = 10,
  species: SpeciesKey = 'juniper',
): BonsaiTree {
  const tree = spawnTree(state, species, 'seed');
  tree.trunk.heightCm = heightCm;
  addTree(state, tree, location);
  return tree;
}

/** A host tree in an oval pot in the shed. */
function host(state: GameState, shape: PotShape = 'oval'): BonsaiTree {
  const tree = plant(state, 'shed', 20);
  ownPot(state, tree).shape = shape;
  return tree;
}

function minGap(spots: { x: number; y: number }[]): number {
  let least = Infinity;
  spots.forEach((a, i) => {
    spots.slice(i + 1).forEach((b) => {
      least = Math.min(least, Math.hypot(a.x - b.x, a.y - b.y));
    });
  });
  return least;
}

describe('forest numbers', () => {
  it('pins the forest limits', () => {
    expect(MAX_FOREST_TREES).toBe(7);
    expect(FOREST_POT_SHAPES).toEqual(['oval', 'slab']);
    expect(FOREST_MIN_GAP_CM).toBe(3);
  });
});

describe('forestPlacement', () => {
  it('stands a lone tree at the centre', () => {
    expect(forestPlacement([12], POT_DIMENSIONS.oval)).toEqual([{ x: 0, y: 0 }]);
  });

  for (const shape of FOREST_POT_SHAPES) {
    it(`fits up to ${String(MAX_FOREST_TREES)} trunks in a ${shape} pot, inside the rim and apart`, () => {
      const dims = POT_DIMENSIONS[shape];
      for (let n = 2; n <= MAX_FOREST_TREES; n++) {
        const heights = Array.from({ length: n }, (_, i) => 30 - i * 3);
        const spots = forestPlacement(heights, dims);
        expect(spots).toHaveLength(n);
        expect(minGap(spots)).toBeGreaterThanOrEqual(FOREST_MIN_GAP_CM);
        const rx = dims.rTopCm;
        const ry = dims.rTopCm * dims.aspect;
        for (const p of spots) expect((p.x / rx) ** 2 + (p.y / ry) ** 2).toBeLessThan(1);
      }
    });
  }

  it('stands the tallest a third of the way across, the smallest further back and out', () => {
    const dims = POT_DIMENSIONS.oval;
    const across = dims.rTopCm - dims.soilInsetCm;
    const spots = forestPlacement([8, 25, 14, 5, 18], dims);
    expect(spots[1]?.x).toBeCloseTo(-across / 3);
    expect(spots[1]?.y).toBe(0);
    // Tallest first, alternating sides: 18 and 8 to the right, 14 and 5 to the left.
    const at = (i: number): { x: number; y: number } => spots[i] ?? { x: 0, y: 0 };
    const lead = at(1).x;
    expect(at(4).x).toBeGreaterThan(lead);
    expect(at(0).x).toBeGreaterThan(at(4).x);
    expect(at(0).y).toBeGreaterThan(at(4).y);
    expect(at(2).x).toBeLessThan(lead);
    expect(at(3).y).toBeGreaterThan(at(2).y);
    const fromLead = (i: number): number => Math.hypot(at(i).x - lead, at(i).y);
    expect(fromLead(3)).toBeGreaterThan(fromLead(2));
  });

  it('is deterministic and keeps input order for equal heights', () => {
    const a = forestPlacement([10, 10, 10, 10], POT_DIMENSIONS.slab);
    expect(forestPlacement([10, 10, 10, 10], POT_DIMENSIONS.slab)).toEqual(a);
    expect(a[0]?.x).toBeCloseTo(
      -(POT_DIMENSIONS.slab.rTopCm - POT_DIMENSIONS.slab.soilInsetCm) / 3,
    );
  });
});

describe('joinForest', () => {
  it('joins in spring: one pot spent, the old pot gone, the forest placed and repotted', () => {
    const state = emptyState();
    const big = host(state);
    const small = plant(state, 'shed', 8);
    const oldPot = small.potId;
    small.vigor = 20;
    expect(joinForestCheck(small, big, state)).toBe('ok');
    expect(joinForest(small, big, state)).toBe('ok');
    expect(small.potId).toBe(big.potId);
    expect(state.pots.some((p) => p.id === oldPot)).toBe(false);
    expect(state.pots).toHaveLength(1);
    expect(state.inventory.pot).toBe(4);
    expect(potOf(state, big).lastRepotDay).toBe(SPRING);
    expect(small.vigor).toBe(REPOT_VIGOR);
    expect(big.repotsHistory).toEqual([{ day: SPRING, toTier: 0, toShape: 'oval', soilTier: 0 }]);
    expect(big.potPosCm).toEqual(forestPlacement([20, 8], POT_DIMENSIONS.oval)[0]);
    expect(small.potPosCm).toEqual(forestPlacement([20, 8], POT_DIMENSIONS.oval)[1]);
  });

  it('charges a fancy pot and premium soil for a fancy, premium forest pot', () => {
    const state = emptyState();
    const big = host(state);
    Object.assign(ownPot(state, big), { tier: 1, soil: 1 });
    const small = plant(state, CARRIED);
    expect(joinForestCheck(small, big, state)).toBe('no_pot');
    state.inventory.fancy_pot = 1;
    state.inventory.soil_premium = 1;
    expect(joinForest(small, big, state)).toBe('ok');
    expect(state.inventory.fancy_pot).toBe(0);
    expect(state.inventory.soil_premium).toBe(0);
    expect(state.inventory.pot).toBe(5);
    expect(potOf(state, small).location).toBe('shed');
  });

  it('drops a premium forest to basic soil when none is in stock, as a repot does', () => {
    const state = emptyState();
    const big = host(state);
    ownPot(state, big).soil = 1;
    expect(joinForest(plant(state), big, state)).toBe('ok');
    expect(potOf(state, big).soil).toBe(0);
  });

  it('refuses each rule with its reason, changing nothing', () => {
    const state = emptyState(SUMMER);
    const big = host(state);
    const other = plant(state, 'shed');
    expect(joinForestCheck(other, big, state)).toBe('out_of_season');
    state.day = SPRING;
    expect(joinForestCheck(big, big, state)).toBe('same_pot');
    expect(joinForestCheck(plant(state, 'garden'), big, state)).toBe('not_here');
    expect(joinForestCheck(plant(state, 'shed', 5, 'maple'), big, state)).toBe('species');
    const round = host(state, 'round');
    expect(joinForestCheck(other, round, state)).toBe('pot_shape');
    ownPot(state, other).lastRepotDay = SPRING - REPOT_COOLDOWN_DAYS + 1;
    expect(joinForestCheck(other, big, state)).toBe('cooldown');
    ownPot(state, other).lastRepotDay = 0;
    ownPot(state, big).lastRepotDay = SPRING - 1;
    expect(joinForestCheck(other, big, state)).toBe('cooldown');
    ownPot(state, big).lastRepotDay = 0;
    state.inventory.pot = 0;
    expect(joinForest(other, big, state)).toBe('no_pot');
    expect(treesInPot(state, big)).toEqual([big]);
  });

  it('refuses a tree already in a forest, and an eighth tree', () => {
    const state = emptyState();
    state.inventory.pot = 20;
    const big = host(state);
    for (let i = 1; i < MAX_FOREST_TREES; i++) {
      const t = plant(state, 'shed', 5);
      ownPot(state, t).lastRepotDay = 0;
      expect(joinForest(t, big, state)).toBe('ok');
      ownPot(state, big).lastRepotDay = 0;
    }
    expect(treesInPot(state, big)).toHaveLength(MAX_FOREST_TREES);
    expect(joinForestCheck(plant(state), big, state)).toBe('full');
    const second = host(state);
    expect(joinForestCheck(big, second, state)).toBe('in_forest');
    const spots = treesInPot(state, big).map((t) => t.potPosCm);
    expect(minGap(spots)).toBeGreaterThanOrEqual(FOREST_MIN_GAP_CM);
  });
});

describe('liftOut', () => {
  function forest(n: number): { state: GameState; trees: BonsaiTree[] } {
    const state = emptyState();
    state.inventory.pot = 20;
    const big = host(state);
    const trees = [big];
    for (let i = 1; i < n; i++) {
      const t = plant(state, 'shed', 20 - i * 3);
      joinForest(t, big, state);
      ownPot(state, big).lastRepotDay = 0;
      trees.push(t);
    }
    state.inventory.pot = 1;
    return { state, trees };
  }

  it('lifts a tree into a new pot of its own at the forest, re-placing the rest', () => {
    const { state, trees } = forest(3);
    const [big, mid, small] = trees as [BonsaiTree, BonsaiTree, BonsaiTree];
    const forestPot = big.potId;
    const nextId = state.nextPotId;
    expect(liftOutCheck(mid, state)).toBe('ok');
    expect(liftOut(mid, state)).toBe('ok');
    expect(state.inventory.pot).toBe(0);
    expect(mid.potId).toBe(nextId);
    expect(state.nextPotId).toBe(nextId + 1);
    expect(mid.potPosCm).toEqual({ x: 0, y: 0 });
    expect(potOf(state, mid)).toMatchObject({ location: 'shed', shape: 'round', tier: 0, soil: 0 });
    expect(big.potId).toBe(forestPot);
    const spots = forestPlacement([20, 14], POT_DIMENSIONS.oval);
    expect(big.potPosCm).toEqual(spots[0]);
    expect(small.potPosCm).toEqual(spots[1]);
  });

  it('may leave a tree alone, standing at the centre', () => {
    const { state, trees } = forest(2);
    const [big, small] = trees as [BonsaiTree, BonsaiTree];
    expect(liftOut(small, state)).toBe('ok');
    expect(big.potPosCm).toEqual({ x: 0, y: 0 });
  });

  it('refuses out of season, a tree alone, and without a pot', () => {
    const { state, trees } = forest(2);
    const [, small] = trees as [BonsaiTree, BonsaiTree];
    state.day = SUMMER;
    expect(liftOutCheck(small, state)).toBe('out_of_season');
    state.day = SPRING;
    expect(liftOutCheck(plant(state), state)).toBe('not_forest');
    state.inventory.pot = 0;
    expect(liftOut(small, state)).toBe('no_pot');
    expect(treesInPot(state, small)).toHaveLength(2);
  });

  it('refuses unless the forest stands on a floor: carried, on a pedestal or sold', () => {
    const { state, trees } = forest(2);
    const [big, small] = trees as [BonsaiTree, BonsaiTree];
    const pots = state.pots.length;
    pickUpTree(state, big);
    expect(liftOut(small, state)).toBe('not_on_floor');
    placeTree(state, big, 'p1');
    expect(liftOut(small, state)).toBe('not_on_floor');
    pickUpTree(state, big);
    putDownTree(state, big, 'shed');
    sellTree(state, big);
    expect(liftOut(small, state)).toBe('not_on_floor');
    expect(treesInPot(state, small)).toHaveLength(2);
    expect(state.pots).toHaveLength(pots);
    expect(state.inventory.pot).toBe(1);
  });
});

describe('a forest moves as one pot', () => {
  function pair(): { state: GameState; a: BonsaiTree; b: BonsaiTree } {
    const state = emptyState();
    const a = host(state);
    const b = plant(state, 'shed', 8);
    joinForest(b, a, state);
    return { state, a, b };
  }

  it('carries, puts down and displays every tree in the pot', () => {
    const { state, a, b } = pair();
    expect(pickUpTree(state, b)).toBe(true);
    expect(pickUpTree(state, a)).toBe(true);
    expect(carriedTree(state)).toBe(a);
    expect(potOf(state, b).location).toBe(CARRIED);
    expect(putDownTree(state, b, 'garden')).toBe(true);
    expect(treesInRoom(state, 'garden')).toEqual([a, b]);
    pickUpTree(state, a);
    expect(placeTree(state, a, 'p1')).toBe(true);
    expect(isDisplayed(state, a) && isDisplayed(state, b)).toBe(true);
  });

  it('sells the pot and every tree in it, priced on the forest score with the tree bonus', () => {
    const { state, a, b } = pair();
    const price = roundHalfToEven(scorePot(state, a).total * 2 * forestMult(2));
    expect(sellPrice(b, state)).toBe(price);
    const money = state.money;
    expect(sellTree(state, b)).toBe(price);
    expect(state.money).toBe(money + price);
    expect(potOf(state, a).location).toBe('sold');
    expect(state.pots.some((p) => p.id === a.potId)).toBe(true);
    expect(sellTree(state, a)).toBeUndefined();
  });

  it('prices a tree alone as before', () => {
    const state = emptyState();
    const t = plant(state);
    expect(sellPrice(t, state)).toBe(roundHalfToEven(scoreTree(t, state).total * 2));
  });
});

describe('repotting a forest', () => {
  it('refuses a round or cascade pot, keeps the forest shapes and cycles only through them', () => {
    const state = emptyState();
    const big = host(state);
    expect(joinForest(plant(state), big, state)).toBe('ok');
    ownPot(state, big).lastRepotDay = 0;
    for (const shape of ['round', 'cascade'] as const) {
      expect(repotTree(big, state, 0, 0, shape)).toBe(false);
    }
    expect(state.inventory.pot).toBe(4);
    expect(potOf(state, big).shape).toBe('oval');
    expect(repotTree(big, state, 0, 0, 'slab')).toBe(true);
    expect(treesInPot(state, big).every((t) => potOf(state, t).shape === 'slab')).toBe(true);
    expect(FOREST_POT_SHAPES.map(nextForestShape)).toEqual(['slab', 'oval']);
    expect(nextForestShape('round')).toBe('oval');
  });
});
