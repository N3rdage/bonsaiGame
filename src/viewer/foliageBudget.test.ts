import { describe, expect, it } from 'vitest';
import { branchBearsPad, addBranch, createTree, markDirty, setFoliage } from '../sim/tree';
import type { BonsaiTree } from '../sim/types';
import {
  PAD_LEAF_CAP,
  VERTICES_PER_LEAF,
  buildFoliageMesh,
  fitLeafBudget,
  leafHalfSize,
  padLeafCount,
  treeLeafBudget,
} from './foliageMesh';
import type { MeshArrays } from './meshArrays';

/** A 10 cm juniper with one branch at 5 cm, foliage `density`. */
function oneBranchTree(density: number): BonsaiTree {
  const tree = createTree('juniper', 'seed', 3);
  tree.trunk.heightCm = 10;
  markDirty(tree);
  addBranch(tree, -1, 5, 45, 4);
  setFoliage(tree, density);
  return tree;
}

/** `trunkBranches` long branches, each ramified to order 3 with `fan` twigs on every branch. */
function ramifiedTree(trunkBranches: number, fan: number): BonsaiTree {
  const tree = createTree('juniper', 'seed', 5);
  tree.trunk.heightCm = 40;
  markDirty(tree);
  for (let b = 0; b < trunkBranches; b++) {
    let parents = [addBranch(tree, -1, 20 + b, b * 40, 30)];
    for (let order = 1; order <= 3; order++) {
      parents = parents.flatMap((p) =>
        Array.from({ length: fan }, (_, i) => addBranch(tree, p, 5 + i, i * 30, 30)),
      );
    }
  }
  setFoliage(tree, 1);
  return tree;
}

function leavesOf(mesh: MeshArrays): number {
  return mesh.positions.length / 3 / VERTICES_PER_LEAF;
}

function zHeight(mesh: MeshArrays, leaf: number): number {
  const zs: number[] = [];
  for (let v = 0; v < VERTICES_PER_LEAF; v++) {
    zs.push(mesh.positions[(leaf * VERTICES_PER_LEAF + v) * 3 + 2] ?? 0);
  }
  return Math.max(...zs) - Math.min(...zs);
}

describe('the leaf budget', () => {
  it('is PAD_LEAF_CAP per live trunk branch, one branch at least', () => {
    expect(treeLeafBudget(oneBranchTree(0.5))).toBe(PAD_LEAF_CAP);
    expect(treeLeafBudget(ramifiedTree(3, 1))).toBe(PAD_LEAF_CAP * 3);
    expect(treeLeafBudget(createTree('juniper', 'seed', 1))).toBe(PAD_LEAF_CAP);
  });

  it('leaves counts that fit as they are and scales the rest down together', () => {
    expect(fitLeafBudget([10, 20], 30)).toEqual([10, 20]);
    expect(fitLeafBudget([100, 50, 50], 100)).toEqual([50, 25, 25]);
    expect(fitLeafBudget([7, 7, 7], 10).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(10);
  });

  it('keeps one leaf on every pad that wants one, within the budget', () => {
    const fitted = fitLeafBudget([100, 100, 1], 100);
    expect(fitted[2]).toBe(1);
    expect(fitted.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);
    expect(fitted).toEqual([49, 49, 1]);
  });

  it('leaves a pad that wants none at none', () => {
    expect(fitLeafBudget([0, 100, 100], 100)).toEqual([0, 50, 50]);
  });

  it('gives every pad its one leaf when the floors alone pass the budget', () => {
    expect(fitLeafBudget([5, 9, 1], 2)).toEqual([1, 1, 1]);
  });

  it('never lets a tree of many order-3 twigs draw more leaves than its budget', () => {
    for (const [trunk, fan] of [
      [1, 2],
      [2, 3],
      [3, 3],
    ] as const) {
      const tree = ramifiedTree(trunk, fan);
      const pads = tree.branches.filter((b) => branchBearsPad(tree, b));
      expect(pads).toHaveLength(trunk * fan ** 3);
      const leaves = leavesOf(buildFoliageMesh(tree, 'summer', { scale: 1 }));
      expect(leaves).toBeGreaterThan(0);
      expect(leaves).toBeLessThanOrEqual(treeLeafBudget(tree));
    }
  });

  it("shares a branch's leaves among its twigs: ramifying never adds past the budget", () => {
    const tree = oneBranchTree(1);
    for (let i = 0; i < 6; i++) addBranch(tree, 0, 1 + i * 0.5, i * 40, 4);
    expect(leavesOf(buildFoliageMesh(tree, 'summer', { scale: 1 }))).toBeLessThanOrEqual(
      PAD_LEAF_CAP,
    );
  });
});

describe('a pad by its own foliage', () => {
  it('draws a thinned pad with fewer, smaller leaves than a full one beside it', () => {
    const tree = oneBranchTree(0.5);
    addBranch(tree, 0, 2, 90, 3);
    addBranch(tree, 0, 3, 0, 3);
    const [, full, thin] = tree.branches;
    if (!full || !thin) throw new Error('no twigs');
    full.foliage = 1;
    thin.foliage = 0.2;
    const mesh = buildFoliageMesh(tree, 'summer', { scale: 1 });
    const fullLeaves = padLeafCount(3, 1);
    const thinLeaves = padLeafCount(3, 0.2);
    expect(thinLeaves).toBeLessThan(fullLeaves);
    expect(leavesOf(mesh)).toBe(fullLeaves + thinLeaves);
    expect(zHeight(mesh, 0)).toBeCloseTo(2 * leafHalfSize(1), 6);
    expect(zHeight(mesh, fullLeaves)).toBeCloseTo(2 * leafHalfSize(0.2), 6);
  });
});
