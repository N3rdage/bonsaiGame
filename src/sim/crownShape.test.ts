import { afterEach, describe, expect, it, vi } from 'vitest';
import { CROWN_BANDS, crownShape } from './crownShape';
import * as geometry from './geometry';
import { addBranch, createTree, setFoliage } from './tree';
import type { Branch, BonsaiTree, Vec3 } from './types';

const { DISPLAY_SCALE, trunkFrameAt } = geometry;

/** Branch tip positions a test has pinned, by branch id, in display units. */
const pinned = vi.hoisted(() => new Map<number, Vec3>());

vi.mock('./geometry', async (importOriginal) => {
  const actual = await importOriginal<typeof geometry>();
  return {
    ...actual,
    branchPoint: (tree: BonsaiTree, branch: Branch, tAlong: number): Vec3 => {
      const tip = tAlong === 1 ? pinned.get(branch.id) : undefined;
      return tip ?? actual.branchPoint(tree, branch, tAlong);
    },
  };
});

/** A 30 cm trunk with a branch per [originY cm, angle degrees, length cm]. */
function crown(branches: readonly (readonly [number, number, number])[]): BonsaiTree {
  const tree = createTree('juniper', 'seed', 0);
  tree.trunk.heightCm = 30;
  setFoliage(tree, 0.5);
  for (const [y, angle, length] of branches) addBranch(tree, -1, y, angle, length);
  return tree;
}

/** Pins branch `id`'s tip at `reachCm` from the base axis, `headingDeg` round it, `heightCm` up. */
function pinTip(
  tree: BonsaiTree,
  id: number,
  reachCm: number,
  headingDeg: number,
  heightCm: number,
): void {
  const base = trunkFrameAt(tree, 0).pos;
  const scale = DISPLAY_SCALE / 100;
  const heading = (headingDeg * Math.PI) / 180;
  pinned.set(id, {
    x: base.x + reachCm * Math.cos(heading) * scale,
    y: base.y + reachCm * Math.sin(heading) * scale,
    z: heightCm * scale,
  });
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
  afterEach(() => {
    pinned.clear();
  });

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

  it('counts a tip at negative-zero dy in the west sector, not as a missed pad', () => {
    const tree = crown([
      [10, 0, 10],
      [14, 90, 10],
      [18, 180, 10],
      [22, 270, 10],
    ]);
    const base = trunkFrameAt(tree, 0).pos;
    const scale = DISPLAY_SCALE / 100;
    // A tip 10 cm due west of the base with dy = -0: its heading must read 180, not -180.
    pinned.set(2, { x: base.x - 10 * scale, y: -0, z: 18 * scale });
    const angleGaps = crownShape(tree).gaps.filter((g) => g.kind === 'angle');
    expect(angleGaps.map((g) => [g.from, g.to])).toEqual([
      [45, 90],
      [135, 180],
      [225, 270],
      [315, 360],
    ]);
  });

  it('scores a perfect triangle exactly 1: each band is read on the line at its own tip', () => {
    // Tips on the line reach = 22 cm - height, widest 12 cm at 10 cm, one per band.
    const tips: readonly (readonly [number, number, number])[] = [
      [10, 12, 0],
      [11.2, 10.8, 90],
      [13.6, 8.4, 180],
      [16, 6, 270],
      [18.4, 3.6, 45],
      [20.8, 1.2, 225],
      [22, 0, 135],
    ];
    const tree = crown(tips.map(() => [10, 0, 5]));
    tips.forEach(([height, reach, heading], id) => {
      pinTip(tree, id, reach, heading, height);
    });
    const shape = crownShape(tree);
    expect(shape.apexCm).toBeCloseTo(22, 6);
    expect(shape.widthCm).toBeCloseTo(24, 6);
    expect(shape.triangleFit).toBeCloseTo(1, 6);
  });
});
