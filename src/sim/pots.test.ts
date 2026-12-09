import { describe, expect, it } from 'vitest';
import {
  BASE_HEADING_STEP_DEG,
  BASE_LEAN_STEP_DEG,
  MAX_BASE_LEAN_DEG,
  POT_DIMENSIONS,
  POT_SHAPES,
  baseHeading,
  baseLean,
  nextBaseHeading,
  nextBaseLean,
  nextPotShape,
  potFouling,
  potShape,
  potShapeLabel,
  trunkBendRefusal,
} from './pots';
import { createTree } from './tree';
import type { BonsaiTree, PotShape, TrunkMovement } from './types';

describe('pot shapes', () => {
  it('pins each shape, round being the prototype pot', () => {
    expect(POT_SHAPES).toEqual(['round', 'oval', 'cascade', 'slab']);
    expect(POT_DIMENSIONS).toEqual({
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
    });
  });

  it('is shallow for the oval and slab, tall and narrow for the cascade', () => {
    const { round, oval, cascade, slab } = POT_DIMENSIONS;
    expect(oval.depthCm).toBeLessThan(round.depthCm);
    expect(slab.depthCm).toBeLessThan(oval.depthCm);
    expect(slab.rTopCm).toBeGreaterThan(round.rTopCm);
    expect(cascade.depthCm).toBeGreaterThan(2 * cascade.rTopCm);
    for (const d of Object.values(POT_DIMENSIONS)) {
      expect(d.soilDropCm).toBeLessThan(d.depthCm);
      expect(d.rBotCm).toBeLessThanOrEqual(d.rTopCm);
    }
  });

  it('reads anything that is not a shape as round', () => {
    expect(potShape('slab')).toBe('slab');
    for (const v of ['square', '', 3, undefined, null, {}]) expect(potShape(v)).toBe('round');
  });

  it('cycles round, oval, cascade, slab and labels them', () => {
    expect(POT_SHAPES.map(nextPotShape)).toEqual(['oval', 'cascade', 'slab', 'round']);
    expect(potShapeLabel('cascade')).toBe('Cascade');
  });
});

describe('the lean at the roots', () => {
  it('caps the lean at 45 degrees, chosen in 15 degree steps toward 8 headings', () => {
    expect(MAX_BASE_LEAN_DEG).toBe(45);
    expect(BASE_LEAN_STEP_DEG).toBe(15);
    expect(BASE_HEADING_STEP_DEG).toBe(45);
  });

  it('cycles the lean 0, 15, 30, 45 and the heading round the compass', () => {
    expect([0, 15, 30, 45].map(nextBaseLean)).toEqual([15, 30, 45, 0]);
    expect(nextBaseLean(20)).toBe(30);
    const headings = [0, 45, 90, 135, 180, 225, 270, 315];
    expect(headings.map(nextBaseHeading)).toEqual([45, 90, 135, 180, 225, 270, 315, 0]);
    expect(nextBaseHeading(100)).toBe(135);
  });

  it('reads junk as upright, clamps the lean and normalises the heading', () => {
    for (const v of [NaN, Infinity, -Infinity, 'abc', undefined, null, {}]) {
      expect(baseLean(v)).toBe(0);
      expect(baseHeading(v)).toBe(0);
    }
    expect(baseLean(30)).toBe(30);
    expect(baseLean(90)).toBe(MAX_BASE_LEAN_DEG);
    expect(baseLean(-10)).toBe(0);
    expect(baseHeading(405)).toBe(45);
    expect(baseHeading(-90)).toBe(270);
    expect(baseHeading(360)).toBe(0);
  });
});

describe('pot fouling', () => {
  function treeWith(movement: TrunkMovement[], shape: PotShape = 'round'): BonsaiTree {
    const tree = createTree('juniper', 'seed', 1);
    tree.potShape = shape;
    tree.trunk.heightCm = 30;
    tree.trunk.movement = movement;
    return tree;
  }
  const events = (n: number, y: number, angleDeg = 0): TrunkMovement[] =>
    Array.from({ length: n }, () => ({ y, angleDeg }));

  it('counts nothing for a trunk that stays above the soil', () => {
    expect(potFouling(treeWith([]))).toEqual({ fouled: 0, below: 0 });
    expect(potFouling(treeWith(events(4, 0)))).toEqual({ fouled: 0, below: 0 });
  });

  it('fouls every below-soil sample of a trunk that runs straight down through the pot', () => {
    const { fouled, below } = potFouling(treeWith(events(9, 0)));
    expect(below).toBeGreaterThan(0);
    expect(fouled).toBe(below);
  });

  it('does not foul a trunk that goes out past the rim before it drops', () => {
    const { fouled, below } = potFouling(treeWith([...events(4, 0), ...events(5, 12)]));
    expect(below).toBeGreaterThan(0);
    expect(fouled).toBe(0);
  });

  it('measures the rim at rTopCm + lipCm: a drop at 11 cm is in, one at 12 cm is out', () => {
    expect(potFouling(treeWith([...events(4, 0), ...events(5, 11)])).fouled).toBeGreaterThan(0);
    expect(potFouling(treeWith([...events(4, 0), ...events(5, 12)])).fouled).toBe(0);
  });

  it('reads an oval pot as an ellipse with its short side along y', () => {
    // Dropping 10 cm out clears the short rim (8.6 cm) but not the long one (13.2 cm).
    const shortSide = [...events(4, 0, 90), ...events(5, 10, 90)];
    const longSide = [...events(4, 0, 0), ...events(5, 10, 0)];
    expect(potFouling(treeWith(shortSide, 'oval')).fouled).toBe(0);
    expect(potFouling(treeWith(longSide, 'oval')).fouled).toBeGreaterThan(0);
  });

  it('refuses a bend only when it adds fouling, and leaves the tree alone', () => {
    const clear = treeWith(events(4, 0));
    const before = structuredClone(clear);
    expect(trunkBendRefusal(clear, 0, 0)).toBe('into-pot');
    expect(clear).toEqual(before);
    expect(trunkBendRefusal(clear, 12, 0)).toBeNull();
    expect(trunkBendRefusal(treeWith(events(9, 0)), 10, 180)).toBeNull();
  });

  /** A secondary from the base, leaving 20 degrees out, with `movement` along its own arc. */
  function withSecondary(tree: BonsaiTree, movement: TrunkMovement[]): BonsaiTree {
    tree.secondaryTrunks.push({
      heightCm: 30,
      girthMm: 4,
      taper: 0.3,
      movement,
      originCm: 0,
      angleDeg: 0,
    });
    return tree;
  }

  it('reads every trunk: a secondary dropping through the pot fouls it', () => {
    const { fouled, below } = potFouling(withSecondary(treeWith([]), events(8, 0)));
    expect(below).toBeGreaterThan(0);
    expect(fouled).toBe(below);
  });

  it('tries a bend on the trunk it names, leaving the tree alone', () => {
    const tree = withSecondary(treeWith([]), events(3, 0));
    const before = structuredClone(tree);
    expect(trunkBendRefusal(tree, 0, 0, 0)).toBe('into-pot');
    expect(trunkBendRefusal(tree, 12, 0, 0)).toBeNull();
    // A bend at the main trunk's base tilts the secondary leaving it down into the pot too.
    expect(trunkBendRefusal(tree, 0, 0)).toBe('into-pot');
    expect(trunkBendRefusal(tree, 10, 180)).toBeNull();
    expect(tree).toEqual(before);
  });
});
