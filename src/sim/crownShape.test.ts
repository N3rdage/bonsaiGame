import { describe, expect, it } from 'vitest';
import { CROWN_BANDS, crownShape } from './crownShape';
import { crownRemarks } from './grannyNotes';
import { addBranch, createTree, setFoliage } from './tree';
import type { BonsaiTree } from './types';

/** A 30 cm trunk with a branch per [originY cm, angle degrees, length cm]. */
function crown(branches: readonly (readonly [number, number, number])[]): BonsaiTree {
  const tree = createTree('juniper', 'seed', 0);
  tree.trunk.heightCm = 30;
  setFoliage(tree, 0.5);
  for (const [y, angle, length] of branches) addBranch(tree, -1, y, angle, length);
  return tree;
}

/** Two opposite branches per tier, long at the foot and short at the top. */
const TRIANGLE: readonly (readonly [number, number, number])[] = [
  [10, 20, 14],
  [10, 200, 14],
  [14, 65, 11],
  [14, 245, 11],
  [18, 110, 8],
  [18, 290, 8],
  [22, 155, 5],
  [22, 335, 5],
  [26, 20, 2],
  [26, 200, 2],
];

describe('crownShape', () => {
  it('has no outline for a tree with no branch pads', () => {
    const shape = crownShape(crown([]));
    expect(shape.widthCm).toBe(0);
    expect(shape.triangleFit).toBe(0);
    expect(shape.gaps).toEqual([]);
    expect(shape.apexCm).toBeGreaterThan(20);
  });

  it('reads a clean triangle: wide low, narrowing to the apex, no gaps', () => {
    const shape = crownShape(crown(TRIANGLE));
    expect(shape.apexCm).toBeCloseTo(26.5, 0);
    expect(shape.widthCm).toBeGreaterThan(28);
    expect(shape.widthCm).toBeLessThan(32);
    expect(shape.widestAtCm).toBeLessThan(15);
    expect(shape.triangleFit).toBeGreaterThan(0.8);
    expect(shape.gaps).toEqual([]);
    expect(crownRemarks(crown(TRIANGLE))).toEqual([]);
  });

  it('scores an inverted crown, wide at the top, lower than the triangle', () => {
    const inverted = TRIANGLE.map(([y, angle, length]): [number, number, number] => [
      36 - y,
      angle,
      length,
    ]);
    const shape = crownShape(crown(inverted));
    expect(shape.widestAtCm).toBeGreaterThan(crownShape(crown(TRIANGLE)).widestAtCm);
    expect(shape.triangleFit).toBeLessThan(crownShape(crown(TRIANGLE)).triangleFit - 0.3);
  });

  it('finds the bare side of a lopsided crown', () => {
    const lopsided = TRIANGLE.map(([y, , length], i): [number, number, number] => [
      y,
      20 + (i % 2) * 40,
      length,
    ]);
    const shape = crownShape(crown(lopsided));
    const angleGaps = shape.gaps.filter((g) => g.kind === 'angle');
    expect(angleGaps).toHaveLength(1);
    const gap = angleGaps[0];
    expect(((gap?.to ?? 0) - (gap?.from ?? 0) + 360) % 360).toBeGreaterThanOrEqual(225);
    expect(crownRemarks(crown(lopsided))[0]).toContain('bare on one side');
  });

  it('finds the hole in a crown with no branches mid-height', () => {
    const withHole = crown([
      [10, 20, 14],
      [10, 110, 14],
      [26, 20, 2],
      [26, 110, 2],
    ]);
    const heightGaps = crownShape(withHole).gaps.filter((g) => g.kind === 'height');
    expect(heightGaps).toHaveLength(1);
    // Tips sit at about 13.5 and 26.5 cm: the three bands between them are empty.
    const span = (26.5 - 13.5) * ((CROWN_BANDS - 2) / CROWN_BANDS);
    expect((heightGaps[0]?.to ?? 0) - (heightGaps[0]?.from ?? 0)).toBeCloseTo(span, 0);
    expect(crownRemarks(withHole)[0]).toContain('hole in the crown');
  });

  it('ignores branches that bear no pad (a dead branch)', () => {
    const tree = crown(TRIANGLE);
    const before = crownShape(tree);
    const tall = addBranch(tree, -1, 28, 20, 20);
    const branch = tree.branches[tall];
    if (branch === undefined) throw new Error('expected a branch');
    branch.dead = true;
    expect(crownShape(tree)).toEqual(before);
  });
});
