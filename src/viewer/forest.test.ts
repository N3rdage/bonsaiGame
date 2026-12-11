import { describe, expect, it } from 'vitest';
import { DISPLAY_SCALE } from '../sim/geometry';
import { createTree, markDirty } from '../sim/tree';
import type { BonsaiTree } from '../sim/types';
import { forestMesh, matesOf, mergeMeshes, offsetFrom, potOffset, translateMesh } from './forest';
import type { MeshArrays } from './meshArrays';
import { buildTreeMesh } from './treeMesh';
import { FOREST_POT_ID, FOREST_TREES, VIEWER_FIXTURES } from './viewerFixtures';

const triangle = (x: number, y: number, z: number): MeshArrays => ({
  positions: new Float32Array([x, y, z, x + 1, y, z, x, y + 1, z]),
  normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  colors: new Float32Array(9),
  uvs: new Float32Array(6),
});

const trunkAt = (id: number, x: number, y: number): BonsaiTree => {
  const tree = createTree('juniper', 'cutting', id);
  tree.potPosCm = { x, y };
  tree.potId = 7;
  markDirty(tree);
  return tree;
};

describe('potOffset', () => {
  it('turns cm from the pot centre into display units: x across the long axis, y front to back', () => {
    const { x, y } = potOffset({ potPosCm: { x: 5, y: -2 } });
    expect(x).toBeCloseTo((5 / 100) * DISPLAY_SCALE);
    expect(y).toBeCloseTo((-2 / 100) * DISPLAY_SCALE);
  });
});

describe('translateMesh', () => {
  it('moves x and y and leaves z, normals and colours alone', () => {
    const mesh = triangle(0, 0, 3);
    const moved = translateMesh(mesh, 2, -1);
    expect(Array.from(moved.positions)).toEqual([2, -1, 3, 3, -1, 3, 2, 0, 3]);
    expect(moved.normals).toBe(mesh.normals);
  });

  it('returns the very same arrays for no move', () => {
    const mesh = triangle(1, 2, 3);
    expect(translateMesh(mesh, 0, 0)).toBe(mesh);
  });
});

describe('mergeMeshes', () => {
  it('returns one part as it is and concatenates several', () => {
    const a = triangle(0, 0, 0);
    const b = triangle(5, 5, 5);
    expect(mergeMeshes([a])).toBe(a);
    const both = mergeMeshes([a, b]);
    expect(both.positions).toHaveLength(18);
    expect(both.uvs).toHaveLength(12);
    expect(Array.from(both.positions.subarray(9, 12))).toEqual([5, 5, 5]);
  });
});

describe('matesOf', () => {
  it('lists the other trees sharing the pot, in order', () => {
    const [a, b, c] = [trunkAt(1, 0, 0), trunkAt(2, 4, 0), trunkAt(3, -4, 0)];
    const other = trunkAt(4, 0, 0);
    other.potId = 8;
    expect(matesOf({ trees: [a, b, other, c] }, a)).toEqual([b, c]);
    expect(matesOf({ trees: [a, other] }, a)).toEqual([]);
  });
});

describe('forestMesh', () => {
  it('is the tree alone, untouched, with no mates at (0, 0)', () => {
    const tree = createTree('juniper', 'cutting', 1);
    tree.potPosCm = { x: 0, y: 0 };
    const alone = forestMesh(tree, [], buildTreeMesh);
    expect(Array.from(alone.positions)).toEqual(Array.from(buildTreeMesh(tree).positions));
  });

  it('draws every tree with its own trunk at its offset', () => {
    const trees = [trunkAt(1, -4, 0), trunkAt(2, 6, -3), trunkAt(3, 9, 3.5)];
    const [lead, ...mates] = trees;
    if (!lead) throw new Error('no lead');
    const forest = forestMesh(lead, mates, buildTreeMesh);
    const each = trees.map((t) => buildTreeMesh(t).positions.length);
    expect(forest.positions).toHaveLength(each.reduce((n, v) => n + v, 0));
    // Each tree's block is its own mesh shifted by its offset.
    let at = 0;
    for (const tree of trees) {
      const own = buildTreeMesh(tree).positions;
      const { x, y } = potOffset(tree);
      expect(forest.positions[at]).toBeCloseTo((own[0] ?? 0) + x);
      expect(forest.positions[at + 1]).toBeCloseTo((own[1] ?? 0) + y);
      expect(forest.positions[at + 2]).toBeCloseTo(own[2] ?? 0);
      at += own.length;
    }
  });
});

describe('offsetFrom', () => {
  it('puts the pot, and its ground, opposite the shown tree, and a mate at the difference', () => {
    const shown = { potPosCm: { x: -4.5, y: 2 } };
    const pot = offsetFrom(shown);
    expect(pot.x).toBeCloseTo(-potOffset(shown).x);
    expect(pot.y).toBeCloseTo(-potOffset(shown).y);
    const mate = { potPosCm: { x: 6, y: -3.5 } };
    const at = offsetFrom(shown, mate);
    expect(at.x).toBeCloseTo(potOffset(mate).x - potOffset(shown).x);
    expect(at.y).toBeCloseTo(potOffset(mate).y - potOffset(shown).y);
  });

  it('is nothing at all for a tree alone at the centre', () => {
    const pot = offsetFrom({ potPosCm: { x: 0, y: 0 } });
    expect(pot.x + 0).toBe(0);
    expect(pot.y + 0).toBe(0);
  });
});

describe('forestMesh measured from the shown tree', () => {
  it('leaves an off-centre shown tree where its hotspots are, and moves its mates by the difference', () => {
    const shown = trunkAt(1, -4.5, 0);
    const mate = trunkAt(2, 6, -3.5);
    const forest = forestMesh(shown, [mate], buildTreeMesh, shown);
    const own = buildTreeMesh(shown).positions;
    // The shown tree's block is its own mesh, unshifted: the frame
    // `hotspotWorldPoints` and `branchBendSign` place points in.
    expect(Array.from(forest.positions.slice(0, own.length))).toEqual(Array.from(own));
    const mateOwn = buildTreeMesh(mate).positions;
    const d = {
      x: potOffset(mate).x - potOffset(shown).x,
      y: potOffset(mate).y - potOffset(shown).y,
    };
    expect(forest.positions[own.length]).toBeCloseTo((mateOwn[0] ?? 0) + d.x);
    expect(forest.positions[own.length + 1]).toBeCloseTo((mateOwn[1] ?? 0) + d.y);
  });
});

describe('the forest fixture', () => {
  const { tree, mates, pot } = VIEWER_FIXTURES.forest();
  const all = [tree, ...(mates ?? [])];

  it('is five trees of one species sharing one oval pot', () => {
    expect(all).toHaveLength(5);
    expect(new Set(all.map((t) => t.speciesKey)).size).toBe(1);
    expect(all.every((t) => t.potId === FOREST_POT_ID)).toBe(true);
    expect(pot.shape).toBe('oval');
  });

  it('puts the tallest first, a third of the way across, and every trunk 3 cm or more apart', () => {
    expect(Math.max(...all.map((t) => t.trunk.heightCm))).toBe(tree.trunk.heightCm);
    expect(tree.potPosCm.x).toBeCloseTo(-4.5);
    for (const [i, a] of all.entries()) {
      for (const b of all.slice(i + 1)) {
        expect(
          Math.hypot(a.potPosCm.x - b.potPosCm.x, a.potPosCm.y - b.potPosCm.y),
        ).toBeGreaterThanOrEqual(3);
      }
    }
    expect(all.map((t) => t.potPosCm)).toEqual(FOREST_TREES.map(([, x, y]) => ({ x, y })));
  });
});
