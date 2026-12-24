import { describe, expect, it } from 'vitest';
import { DISPLAY_SCALE, branchPoint } from '../sim/geometry';
import { createNewGameState } from '../sim/state';
import { SPECIES } from '../sim/species';
import {
  FOLIAGE_MIN_ORIGIN_FRACTION,
  addBranch,
  branchBearsPad,
  branchCarriesFoliage,
  createTree,
  foliageDensity,
  markDirty,
  setFoliage,
} from '../sim/tree';
import type { BonsaiTree, Branch, Vec3 } from '../sim/types';
import {
  LEAF_COUNT_BASE,
  LEAF_COUNT_PER_DENSITY,
  LEAF_NORMAL_LIFT,
  LEAF_SIZE_BASE,
  LEAF_SIZE_PER_DENSITY,
  LEAF_SPREAD,
  PAD_LEAF_CAP,
  PAD_LEAVES_PER_CM_BASE,
  PAD_LEAVES_PER_CM_PER_DENSITY,
  PAD_START,
  TUFT_CARDS,
  TUFT_OFFSET,
  VERTICES_PER_LEAF,
  VERTICES_PER_TUFT_CARD,
  addLeaf,
  buildFoliageMesh,
  foliageSeed,
  hexToRgb,
  leafCount,
  leafHalfSize,
  leafNormal,
  padLeafCount,
  LEAF_CARDS,
} from './foliageMesh';
import { TriangleList, type MeshArrays } from './meshArrays';

function starterTree(): BonsaiTree {
  const tree = createNewGameState().trees[0];
  if (!tree) throw new Error('no starter');
  return tree;
}

/** A 10 cm juniper with one branch starting at `originY` cm. */
function oneBranchTree(originY: number, density = 0.5): BonsaiTree {
  const tree = createTree('juniper', 'seed', 3);
  tree.trunk.heightCm = 10;
  markDirty(tree);
  addBranch(tree, -1, originY, 45, 4);
  setFoliage(tree, density);
  return tree;
}

function firstBranch(tree: BonsaiTree): Branch {
  const branch = tree.branches[0];
  if (!branch) throw new Error('no branch');
  return branch;
}

function positionAt(mesh: MeshArrays, v: number): Vec3 {
  const p = mesh.positions;
  return { x: p[v * 3] ?? NaN, y: p[v * 3 + 1] ?? NaN, z: p[v * 3 + 2] ?? NaN };
}

function normalAt(mesh: MeshArrays, v: number): Vec3 {
  const n = mesh.normals;
  return { x: n[v * 3] ?? NaN, y: n[v * 3 + 1] ?? NaN, z: n[v * 3 + 2] ?? NaN };
}

function uvsOf(mesh: MeshArrays, first: number, n: number): number[][] {
  return Array.from({ length: n }, (_, k) => [
    mesh.uvs[(first + k) * 2] ?? NaN,
    mesh.uvs[(first + k) * 2 + 1] ?? NaN,
  ]);
}

function expectVec(actual: Vec3, expected: Vec3, digits = 6): void {
  expect(actual.x).toBeCloseTo(expected.x, digits);
  expect(actual.y).toBeCloseTo(expected.y, digits);
  expect(actual.z).toBeCloseTo(expected.z, digits);
}

describe('foliage constants (add_foliage_cluster, build_branch)', () => {
  it('pins the canon numbers', () => {
    expect(FOLIAGE_MIN_ORIGIN_FRACTION).toBe(0.3);
    expect(LEAF_COUNT_BASE).toBe(4);
    expect(LEAF_COUNT_PER_DENSITY).toBe(6);
    expect(LEAF_SIZE_BASE).toBe(0.008);
    expect(LEAF_SIZE_PER_DENSITY).toBe(0.006);
    expect(LEAF_SPREAD).toBeCloseTo(0.025 * 4, 12);
    expect(DISPLAY_SCALE).toBe(4);
    expect(VERTICES_PER_LEAF).toBe(12);
  });

  it('pins the pad numbers', () => {
    expect(PAD_START).toBe(0.5);
    expect(PAD_LEAVES_PER_CM_BASE).toBe(2.5);
    expect(PAD_LEAVES_PER_CM_PER_DENSITY).toBe(5);
    expect(PAD_LEAF_CAP).toBe(120);
  });

  it('pad leaf count is floor(length * (2.5 + 5 * density) * countScale), within [tuft, cap]', () => {
    expect(padLeafCount(11, 0.5)).toBe(55);
    expect(padLeafCount(8, 0.5)).toBe(40);
    expect(padLeafCount(4, 0.5, 0.8)).toBe(16);
    expect(padLeafCount(4, 0.5, 1.6)).toBe(32);
    // A very short branch still gets the prototype's tip tuft.
    expect(padLeafCount(0.5, 0.5)).toBe(leafCount(0.5));
    expect(padLeafCount(0, 1, 1.6)).toBe(leafCount(1, 1.6));
    // A very long branch is capped.
    expect(padLeafCount(500, 1, 1.6)).toBe(PAD_LEAF_CAP);
  });

  it('leaf count is floor(4 + density * 6)', () => {
    expect(leafCount(0)).toBe(4);
    expect(leafCount(0.1)).toBe(4);
    expect(leafCount(0.25)).toBe(5);
    expect(leafCount(0.5)).toBe(7);
    expect(leafCount(1)).toBe(10);
  });

  it('leaf half-size is (0.008 + density * 0.006) * DISPLAY_SCALE', () => {
    expect(leafHalfSize(0)).toBeCloseTo(0.032, 12);
    expect(leafHalfSize(0.5)).toBeCloseTo(0.044, 12);
    expect(leafHalfSize(1)).toBeCloseTo(0.056, 12);
  });

  it('seeds each cluster with tree.id * 1000 + branch.id', () => {
    const tree = starterTree();
    tree.id = 7;
    expect(tree.branches.map((b) => foliageSeed(tree, b))).toEqual([7000, 7001, 7002, 7003]);
  });
});

describe('hexToRgb', () => {
  it('parses #rrggbb in either case', () => {
    expect(hexToRgb('#4a6741')).toEqual({ r: 74, g: 103, b: 65 });
    expect(hexToRgb('#B33A2A')).toEqual({ r: 179, g: 58, b: 42 });
  });

  it('rejects anything else', () => {
    expect(() => hexToRgb('4a6741')).toThrow();
    expect(() => hexToRgb('#4a674')).toThrow();
    expect(() => hexToRgb('#4a6741ff')).toThrow();
  });
});

describe('the foliage gate', () => {
  it('a branch at exactly 30% of trunk height draws nothing; just above draws', () => {
    const at = oneBranchTree(3);
    expect(at.branches[0]?.originY).toBe(3);
    expect(at.trunk.heightCm).toBe(10);
    expect(branchCarriesFoliage(at, firstBranch(at))).toBe(false);
    expect(buildFoliageMesh(at, 'summer').positions).toHaveLength(0);

    const above = oneBranchTree(3.01);
    expect(branchCarriesFoliage(above, firstBranch(above))).toBe(true);
    expect(buildFoliageMesh(above, 'summer').positions.length / 3).toBe(20 * 12);
  });

  it('gives dead wood (jin) no foliage', () => {
    const tree = oneBranchTree(5);
    expect(buildFoliageMesh(tree, 'summer').positions.length).toBeGreaterThan(0);
    firstBranch(tree).dead = true;
    expect(branchCarriesFoliage(tree, firstBranch(tree))).toBe(false);
    expect(branchBearsPad(tree, firstBranch(tree))).toBe(false);
    expect(buildFoliageMesh(tree, 'summer').positions).toHaveLength(0);
  });

  it('moves a branch pad onto its twigs, each sized by its own length', () => {
    const tree = oneBranchTree(5);
    addBranch(tree, 0, 2, 90, 1.5);
    addBranch(tree, 0, 3, 0, 2);
    const [branch, a, b] = tree.branches;
    if (!branch || !a || !b) throw new Error('no twigs');
    expect(branchBearsPad(tree, branch)).toBe(false);
    expect([branchBearsPad(tree, a), branchBearsPad(tree, b)]).toEqual([true, true]);
    const leaves = padLeafCount(1.5, 0.5) + padLeafCount(2, 0.5);
    expect(buildFoliageMesh(tree, 'summer').positions.length / 3).toBe(leaves * 12);
  });

  it('leaves the twigs of a branch at or under 30% of the trunk bare', () => {
    const tree = oneBranchTree(3);
    addBranch(tree, 0, 2, 90, 1.5);
    expect(branchCarriesFoliage(tree, tree.branches[1] ?? firstBranch(tree))).toBe(false);
    expect(buildFoliageMesh(tree, 'summer').positions).toHaveLength(0);
  });

  it('clamps the origin fraction, so a branch above the trunk top still leafs out', () => {
    const tree = oneBranchTree(12);
    expect(buildFoliageMesh(tree, 'summer').positions.length / 3).toBe(20 * 12);
  });
});

describe('addLeaf (_add_quad_xz then _add_quad_yz)', () => {
  it('emits two crossed quads in the prototype vertex order with its UVs', () => {
    const list = new TriangleList();
    const c = { x: 1, y: 2, z: 3 };
    const s = 0.5;
    addLeaf(list, c, s, 1, { r: 10, g: 20, b: 30 }, { x: 0, y: 0.6, z: 0.8 });
    const mesh = list.build();
    expect(mesh.positions.length / 3).toBe(12);

    const xz = [
      { x: 0.5, y: 2, z: 2.5 },
      { x: 1.5, y: 2, z: 2.5 },
      { x: 1.5, y: 2, z: 3.5 },
      { x: 0.5, y: 2, z: 2.5 },
      { x: 1.5, y: 2, z: 3.5 },
      { x: 0.5, y: 2, z: 3.5 },
    ];
    const yz = [
      { x: 1, y: 1.5, z: 2.5 },
      { x: 1, y: 2.5, z: 2.5 },
      { x: 1, y: 2.5, z: 3.5 },
      { x: 1, y: 1.5, z: 2.5 },
      { x: 1, y: 2.5, z: 3.5 },
      { x: 1, y: 1.5, z: 3.5 },
    ];
    [...xz, ...yz].forEach((p, v) => {
      expectVec(positionAt(mesh, v), p);
    });

    const quadUvs = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ];
    // The scale card is the first third of the atlas.
    const card = (uvs: number[][]) =>
      uvs.map(([u, v]) => [Math.round((u ?? 0) * 3 * 1e4) / 1e4, v]);
    expect(card(uvsOf(mesh, 0, 6))).toEqual(quadUvs);
    expect(card(uvsOf(mesh, 6, 6))).toEqual(quadUvs);
    expect(Array.from(mesh.colors.slice(0, 3))).toEqual(
      [10 / 255, 20 / 255, 30 / 255].map(Math.fround),
    );
    // Both quads take the leaf's one shading normal.
    for (let v = 0; v < 12; v++) {
      expectVec(normalAt(mesh, v), { x: 0, y: 0.6, z: 0.8 });
    }
  });

  it('stretches both quads across by the aspect and keeps their height', () => {
    const list = new TriangleList();
    addLeaf(list, { x: 1, y: 2, z: 3 }, 0.5, 2, { r: 0, g: 0, b: 0 }, { x: 0, y: 0, z: 1 });
    const mesh = list.build();
    // xz quad: corners 1 and 3 are (c.x + 1, c.y, c.z - 0.5) and (c.x - 1, c.y, c.z + 0.5).
    expectVec(positionAt(mesh, 1), { x: 2, y: 2, z: 2.5 });
    expectVec(positionAt(mesh, 5), { x: 0, y: 2, z: 3.5 });
    // yz quad: the same across y.
    expectVec(positionAt(mesh, 7), { x: 1, y: 3, z: 2.5 });
    expectVec(positionAt(mesh, 11), { x: 1, y: 1, z: 3.5 });
  });
});

describe('leafNormal', () => {
  it('points out from the cluster centre, lifted by LEAF_NORMAL_LIFT, at unit length', () => {
    expect(LEAF_NORMAL_LIFT).toBeCloseTo(LEAF_SPREAD * 0.5, 12);
    const n = leafNormal({ x: LEAF_NORMAL_LIFT, y: 0, z: 0 });
    expectVec(n, { x: Math.SQRT1_2, y: 0, z: Math.SQRT1_2 }, 12);
  });

  it('points straight up for a leaf at the centre, and never has zero length', () => {
    expectVec(leafNormal({ x: 0, y: 0, z: 0 }), { x: 0, y: 0, z: 1 }, 12);
    const n = leafNormal({ x: 0, y: 0, z: -LEAF_NORMAL_LIFT });
    expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 12);
  });

  it('gives every leaf of a built cluster one normal per leaf, at unit length', () => {
    const mesh = buildFoliageMesh(starterTree(), 'spring');
    const count = mesh.positions.length / 3;
    for (let leaf = 0; leaf < count; leaf += VERTICES_PER_LEAF) {
      const first = normalAt(mesh, leaf);
      expect(Math.hypot(first.x, first.y, first.z)).toBeCloseTo(1, 6);
      for (let v = 1; v < VERTICES_PER_LEAF; v++) expectVec(normalAt(mesh, leaf + v), first);
    }
  });
});

describe('species leaf shape', () => {
  /** Width (x) and height (z) of the first leaf's xz quad. */
  function firstLeafSize(mesh: MeshArrays): { w: number; h: number } {
    const a = positionAt(mesh, 0);
    const b = positionAt(mesh, 2);
    return { w: b.x - a.x, h: b.z - a.z };
  }

  it('the juniper keeps the prototype leaf: square, at density 0.5', () => {
    const tree = starterTree();
    const { w, h } = firstLeafSize(buildFoliageMesh(tree, 'summer'));
    expect(w).toBeCloseTo(2 * leafHalfSize(0.5), 6);
    expect(h).toBeCloseTo(2 * leafHalfSize(0.5), 6);
  });

  it('scales count and size: floor(floor(4 + 6d) * countScale), half-size times sizeScale', () => {
    expect(leafCount(0.5, 0.8)).toBe(5);
    expect(leafCount(0.5, 1.6)).toBe(11);
    expect(leafHalfSize(0.5, 1.3)).toBeCloseTo(0.044 * 1.3, 12);
  });

  it('a maple leaf is broad (1.2 times as wide as tall) and 1.3 times the size, 16 leaves on a 4 cm branch', () => {
    const maple = createTree('maple', 'seed', 1);
    maple.trunk.heightCm = 10;
    markDirty(maple);
    addBranch(maple, -1, 5, 45, 4);
    setFoliage(maple, 0.5);
    const mesh = buildFoliageMesh(maple, 'summer');
    expect(mesh.positions.length / 3).toBe(16 * 12);
    const { w, h } = firstLeafSize(mesh);
    expect(h).toBeCloseTo(2 * 0.044 * 1.3, 5);
    expect(w / h).toBeCloseTo(1.2, 5);
  });

  it('a pine leaf is a needle tuft (0.6 times as wide as tall), 1.1 times the size, 32 leaves on a 4 cm branch', () => {
    const pine = createTree('pine', 'seed', 1);
    pine.trunk.heightCm = 10;
    markDirty(pine);
    addBranch(pine, -1, 5, 45, 4);
    setFoliage(pine, 0.5);
    const mesh = buildFoliageMesh(pine, 'summer');
    expect(mesh.positions.length / 3).toBe(32 * 12);
    const { w, h } = firstLeafSize(mesh);
    expect(h).toBeCloseTo(2 * 0.044 * 1.1, 5);
    expect(w / h).toBeCloseTo(0.6, 4);
  });
});

describe('buildFoliageMesh', () => {
  it('builds count * 12 vertices per branch above the gate', () => {
    const tree = starterTree();
    // All four starter branches (12, 11, 10 and 9 cm long) clear the 0.3 gate; density 0.5 -> 5 leaves per cm.
    expect(tree.branches.every((b) => branchCarriesFoliage(tree, b))).toBe(true);
    expect(tree.branches.map((b) => b.length)).toEqual([12, 11, 10, 9]);
    const mesh = buildFoliageMesh(tree, 'summer');
    expect(mesh.positions.length / 3).toBe((60 + 55 + 50 + 45) * 12);
    expect(mesh.positions.length / 3).toBe(2520);
    expect(mesh.colors).toHaveLength(mesh.positions.length);
    expect(mesh.uvs).toHaveLength((mesh.positions.length / 3) * 2);
  });

  it('tints every vertex with the seasonal colour: juniper summer #589654 -> (88, 150, 84)', () => {
    const mesh = buildFoliageMesh(starterTree(), 'summer');
    for (let i = 0; i < mesh.colors.length; i += 3) {
      expect(mesh.colors[i]).toBeCloseTo(88 / 255, 6);
      expect(mesh.colors[i + 1]).toBeCloseTo(150 / 255, 6);
      expect(mesh.colors[i + 2]).toBeCloseTo(84 / 255, 6);
    }
  });

  it('draws nothing for a deciduous tree in winter', () => {
    const maple = createTree('maple', 'seed', 1);
    maple.trunk.heightCm = 20;
    markDirty(maple);
    addBranch(maple, -1, 12, 0, 6);
    const winter = buildFoliageMesh(maple, 'winter');
    expect(winter.positions).toHaveLength(0);
    expect(winter.colors).toHaveLength(0);
    expect(winter.uvs).toHaveLength(0);
    expect(buildFoliageMesh(maple, 'autumn').positions.length).toBeGreaterThan(0);
  });

  it('is deterministic: the same tree always gives the same mesh; another tree id differs', () => {
    const a = buildFoliageMesh(starterTree(), 'spring');
    const b = buildFoliageMesh(starterTree(), 'spring');
    expect(b.positions).toEqual(a.positions);
    expect(b.uvs).toEqual(a.uvs);

    const other = starterTree();
    other.id = 1;
    const c = buildFoliageMesh(other, 'spring');
    expect(c.positions).toHaveLength(a.positions.length);
    expect(c.positions).not.toEqual(a.positions);
  });

  it('the season changes colour only, never leaf placement', () => {
    const tree = starterTree();
    expect(buildFoliageMesh(tree, 'winter').positions).toEqual(
      buildFoliageMesh(tree, 'summer').positions,
    );
  });

  it('keeps every leaf centre within the spread of the branch point it sits at, along the outer half', () => {
    const tree = starterTree();
    const mesh = buildFoliageMesh(tree, 'summer');
    const s = leafHalfSize(foliageDensity(tree));
    const eps = 1e-6;
    let first = 0;
    for (const branch of tree.branches) {
      const count = padLeafCount(branch.length, foliageDensity(tree));
      for (let leaf = 0; leaf < count; leaf++, first += VERTICES_PER_LEAF) {
        // Vertex 0 of the xz quad is (cx - s, cy, cz - s).
        const p = positionAt(mesh, first);
        const centre = { x: p.x + s, y: p.y, z: p.z + s };
        // The leaf's t is stratified into its own slice of [PAD_START, 1].
        const t0 = PAD_START + ((1 - PAD_START) * leaf) / count;
        const t1 = PAD_START + ((1 - PAD_START) * (leaf + 1)) / count;
        const a = branchPoint(tree, branch, t0);
        const b = branchPoint(tree, branch, t1);
        expect(centre.x).toBeGreaterThanOrEqual(Math.min(a.x, b.x) - LEAF_SPREAD - eps);
        expect(centre.x).toBeLessThanOrEqual(Math.max(a.x, b.x) + LEAF_SPREAD + eps);
        expect(centre.y).toBeGreaterThanOrEqual(Math.min(a.y, b.y) - LEAF_SPREAD - eps);
        expect(centre.y).toBeLessThanOrEqual(Math.max(a.y, b.y) + LEAF_SPREAD + eps);
        expect(centre.z).toBeGreaterThanOrEqual(Math.min(a.z, b.z) - LEAF_SPREAD / 2 - eps);
        expect(centre.z).toBeLessThanOrEqual(Math.max(a.z, b.z) + LEAF_SPREAD / 2 + eps);
      }
    }
    expect(first).toBe(mesh.positions.length / 3);
  });

  it('a clipped branch has a shorter, smaller pad that stays near its own tip', () => {
    const long = oneBranchTree(5);
    const clipped = oneBranchTree(5);
    firstBranch(clipped).length = 2;
    const longMesh = buildFoliageMesh(long, 'summer');
    const clippedMesh = buildFoliageMesh(clipped, 'summer');
    expect(clippedMesh.positions.length).toBeLessThan(longMesh.positions.length);
    const reach = (mesh: MeshArrays, tree: BonsaiTree): number => {
      const root = branchPoint(tree, firstBranch(tree), 0);
      let far = 0;
      for (let v = 0; v < mesh.positions.length / 3; v++) {
        const p = positionAt(mesh, v);
        far = Math.max(far, Math.hypot(p.x - root.x, p.y - root.y, p.z - root.z));
      }
      return far;
    };
    expect(reach(clippedMesh, clipped)).toBeLessThan(reach(longMesh, long));
  });

  it('is flatter than wide: the vertical scatter of leaf centres stays within half the horizontal', () => {
    const tree = oneBranchTree(5, 1);
    const branch = firstBranch(tree);
    branch.length = 20;
    const mesh = buildFoliageMesh(tree, 'summer');
    const s = leafHalfSize(1);
    const slack = 1e-6;
    const count = padLeafCount(20, 1);
    for (let leaf = 0; leaf < count; leaf++) {
      const p = positionAt(mesh, leaf * VERTICES_PER_LEAF);
      const t = PAD_START + ((1 - PAD_START) * (leaf + 0.5)) / count;
      const on = branchPoint(tree, branch, t);
      const slice = (1 - PAD_START) / count;
      const along = Math.abs(branchPoint(tree, branch, t + slice).z - on.z) + slack;
      expect(Math.abs(p.z + s - on.z)).toBeLessThanOrEqual(LEAF_SPREAD / 2 + along);
    }
  });
});

describe('leaf cards', () => {
  it('puts a leaf in the atlas slot of its card', () => {
    LEAF_CARDS.forEach((card, slot) => {
      const list = new TriangleList();
      addLeaf(list, { x: 0, y: 0, z: 0 }, 1, 1, { r: 0, g: 0, b: 0 }, { x: 0, y: 0, z: 1 }, card);
      const us = Array.from(list.build().uvs).filter((_, i) => i % 2 === 0);
      expect(Math.min(...us)).toBeCloseTo(slot / LEAF_CARDS.length);
      expect(Math.max(...us)).toBeCloseTo((slot + 1) / LEAF_CARDS.length);
    });
  });

  it('gives every species its own card', () => {
    expect(LEAF_CARDS).toEqual(['scale', 'palmate', 'needle']);
    const cards = Object.values(SPECIES).map((s) => s.look.leafCard);
    expect(new Set(cards).size).toBe(3);
  });
});

describe('Real-finish tufts', () => {
  const tree = oneBranchTree(5, 0.6);
  const inked = buildFoliageMesh(tree, 'summer');
  const real = buildFoliageMesh(tree, 'summer', { tufts: true });
  const leaves = inked.positions.length / 3 / VERTICES_PER_LEAF;

  function meanOf(mesh: MeshArrays, first: number, n: number): Vec3 {
    const sum = { x: 0, y: 0, z: 0 };
    for (let v = first; v < first + n; v++) {
      const p = positionAt(mesh, v);
      sum.x += p.x;
      sum.y += p.y;
      sum.z += p.z;
    }
    return { x: sum.x / n, y: sum.y / n, z: sum.z / n };
  }

  it('builds the same tree to the same tufts twice, and differently from Inked', () => {
    const again = buildFoliageMesh(tree, 'summer', { tufts: true });
    expect(Array.from(again.positions)).toEqual(Array.from(real.positions));
    expect(Array.from(again.uvs)).toEqual(Array.from(real.uvs));
    expect(real.positions.length).not.toBe(inked.positions.length);
  });

  it('builds the Inked mesh when the option is off', () => {
    const off = buildFoliageMesh(tree, 'summer', { tufts: false });
    expect(Array.from(off.positions)).toEqual(Array.from(inked.positions));
    expect(Array.from(off.uvs)).toEqual(Array.from(inked.uvs));
  });

  it('has leaves x cards per tuft x 6 vertices', () => {
    expect(leaves).toBeGreaterThan(0);
    expect(real.positions.length / 3).toBe(leaves * TUFT_CARDS * VERTICES_PER_TUFT_CARD);
  });

  it('keeps every leaf where it was, its tuft within the offset of the Inked centre', () => {
    const per = TUFT_CARDS * VERTICES_PER_TUFT_CARD;
    const size = leafHalfSize(firstBranch(tree).foliage);
    for (let i = 0; i < leaves; i++) {
      const c = meanOf(inked, i * VERTICES_PER_LEAF, VERTICES_PER_LEAF);
      const t = meanOf(real, i * per, per);
      const reach = TUFT_OFFSET * size + 1e-6;
      expect(Math.abs(t.x - c.x)).toBeLessThanOrEqual(reach);
      expect(Math.abs(t.y - c.y)).toBeLessThanOrEqual(reach);
      expect(Math.abs(t.z - c.z)).toBeLessThanOrEqual(reach);
    }
  });

  it('keeps each leaf shading normal and colour', () => {
    const per = TUFT_CARDS * VERTICES_PER_TUFT_CARD;
    for (let i = 0; i < leaves; i++) {
      const n = normalAt(inked, i * VERTICES_PER_LEAF);
      for (let v = i * per; v < (i + 1) * per; v++) expect(normalAt(real, v)).toEqual(n);
    }
    expect(Array.from(real.colors.slice(0, 3))).toEqual(Array.from(inked.colors.slice(0, 3)));
  });

  it('keeps every UV inside the leaf card slot, and varies the windows', () => {
    const slot = LEAF_CARDS.indexOf(SPECIES.juniper.look.leafCard);
    const us = new Set<number>();
    for (let v = 0; v < real.positions.length / 3; v++) {
      const u = (real.uvs[v * 2] ?? NaN) * LEAF_CARDS.length;
      const w = real.uvs[v * 2 + 1] ?? NaN;
      expect(u).toBeGreaterThanOrEqual(slot - 1e-6);
      expect(u).toBeLessThanOrEqual(slot + 1 + 1e-6);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThanOrEqual(1);
      us.add(Math.round(u * 1000));
    }
    expect(us.size).toBeGreaterThan(10);
  });

  it('draws cards of uneven size', () => {
    const sizes = new Set<number>();
    for (let k = 0; k < leaves * TUFT_CARDS; k++) {
      const a = positionAt(real, k * VERTICES_PER_TUFT_CARD);
      const b = positionAt(real, k * VERTICES_PER_TUFT_CARD + 1);
      sizes.add(Math.round(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 1e5));
    }
    expect(sizes.size).toBeGreaterThan(leaves);
  });
});
