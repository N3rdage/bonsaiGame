import { describe, expect, it } from 'vitest';
import { DISPLAY_SCALE, trunkBaseZ, trunkFrames, trunkFramesOf } from '../sim/geometry';
import { plantOverRock, rootPathLengthCm } from '../sim/rock';
import { createTree } from '../sim/tree';
import type { BonsaiTree, Rock } from '../sim/types';
import { buildRockMesh, rockEnvelopeZ, rootPath } from './rockMesh';
import { ROOT_RING_SEGMENTS, buildTreeMesh } from './treeMesh';
import { VIEWER_FIXTURES } from './viewerFixtures';

const ROCK: Rock = { heightCm: 8, widthCm: 15, seed: 5 };
const cm = (n: number): number => (n / 100) * DISPLAY_SCALE;

function onRock(): BonsaiTree {
  const tree = createTree('juniper', 'cutting', 1);
  plantOverRock(tree, ROCK, () => 0.5);
  return tree;
}

function points(positions: Float32Array): { x: number; y: number; z: number }[] {
  const out = [];
  for (let i = 0; i < positions.length; i += 3) {
    out.push({ x: positions[i] ?? 0, y: positions[i + 1] ?? 0, z: positions[i + 2] ?? 0 });
  }
  return out;
}

describe('buildRockMesh', () => {
  const mesh = buildRockMesh({ rock: ROCK });
  const verts = points(mesh.positions);

  it('stands in the soil, as high as heightCm and as wide as widthCm', () => {
    expect(Math.max(...verts.map((v) => v.z))).toBeCloseTo(cm(ROCK.heightCm), 5);
    expect(Math.min(...verts.map((v) => v.z))).toBeCloseTo(0, 5);
    const reach = verts.map((v) => Math.hypot(v.x, v.y));
    expect(Math.max(...reach)).toBeCloseTo(cm(ROCK.widthCm / 2), 5);
  });

  it('lies under its envelope', () => {
    for (const v of verts) {
      expect(v.z).toBeLessThanOrEqual(rockEnvelopeZ(ROCK, Math.hypot(v.x, v.y)) + 1e-6);
    }
  });

  it('is grey with unit normals and whole triangles', () => {
    expect(verts.length % 3).toBe(0);
    for (let i = 0; i < mesh.colors.length; i += 3) {
      const [r = 0, g = 0, b = 0] = mesh.colors.subarray(i, i + 3);
      expect(Math.abs(r - b)).toBeLessThan(0.05);
      expect(g).toBeGreaterThan(0.35);
      expect(g).toBeLessThan(0.6);
    }
    for (let i = 0; i < mesh.normals.length; i += 3) {
      const [x = 0, y = 0, z = 0] = mesh.normals.subarray(i, i + 3);
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 5);
    }
  });

  it('is the same for the same seed and different for another', () => {
    expect(buildRockMesh({ rock: { ...ROCK } })).toEqual(mesh);
    expect(buildRockMesh({ rock: { ...ROCK, seed: 6 } }).positions).not.toEqual(mesh.positions);
  });

  it('is empty without a rock', () => {
    expect(buildRockMesh({ rock: null }).positions).toHaveLength(0);
    expect(buildRockMesh({ rock: { ...ROCK, heightCm: 0 } }).positions).toHaveLength(0);
  });
});

describe('the trunk on a rock', () => {
  it('starts at the rock top, and a tree in the soil at the soil', () => {
    const tree = onRock();
    expect(trunkBaseZ(tree)).toBeCloseTo(cm(ROCK.heightCm), 8);
    expect(trunkFrames(tree)[0]?.pos.z).toBeCloseTo(cm(ROCK.heightCm), 8);
    expect(trunkFrames(createTree('juniper', 'cutting', 1))[0]?.pos.z).toBe(0);
  });

  it('lifts a secondary trunk with it', () => {
    const tree = onRock();
    tree.secondaryTrunks.push({
      heightCm: 5,
      girthMm: 3,
      taper: tree.trunk.taper,
      movement: [],
      originCm: 0,
      angleDeg: 90,
    });
    expect(trunkFramesOf(tree, 0)[0]?.pos.z).toBeCloseTo(cm(ROCK.heightCm), 8);
  });
});

describe('rootPath', () => {
  const foot = cm(ROCK.widthCm / 2);
  const full = rootPathLengthCm(ROCK);

  it('draws nothing without a rock or an exposed length', () => {
    expect(rootPath(null, 0, 5, 10)).toEqual([]);
    expect(rootPath(ROCK, 0, 5, 0)).toEqual([]);
  });

  it('starts over the trunk base and ends at the soil when fully exposed', () => {
    const path = rootPath(ROCK, 30, 5, full);
    const first = path[0];
    const last = path[path.length - 1];
    expect(first && Math.hypot(first.centre.x, first.centre.y)).toBeCloseTo(0, 3);
    expect(first?.centre.z).toBeGreaterThanOrEqual(cm(ROCK.heightCm));
    expect(last && Math.hypot(last.centre.x, last.centre.y)).toBeGreaterThanOrEqual(foot - 1e-6);
    expect(last?.centre.z).toBeLessThan((last?.radius ?? 0) * 2);
    expect(last?.centre.z).toBeGreaterThanOrEqual(0);
  });

  it('heads along angleDeg', () => {
    for (const angle of [0, 90, 215]) {
      const last = rootPath(ROCK, angle, 5, full).at(-1);
      const heading = Math.atan2(last?.centre.y ?? 0, last?.centre.x ?? 0);
      expect(((heading * 180) / Math.PI + 360) % 360).toBeCloseTo(angle, 3);
    }
  });

  it('draws only the exposed part, from the trunk base', () => {
    const half = rootPath(ROCK, 0, 5, full / 2);
    const whole = rootPath(ROCK, 0, 5, full);
    const reach = (p: typeof half): number => Math.hypot(p.at(-1)?.centre.x ?? 0, 0);
    expect(reach(half)).toBeLessThan(reach(whole));
    expect(half[0]?.centre).toEqual(whole[0]?.centre);
    expect(rootPath(ROCK, 0, 5, full * 3)).toEqual(whole);
  });

  it('tapers and runs outside the rock', () => {
    const path = rootPath(ROCK, 120, 6, full);
    expect(path[0]?.radius).toBeCloseTo((0.006 / 2) * DISPLAY_SCALE, 6);
    expect(path.at(-1)?.radius).toBeLessThan(path[0]?.radius ?? 0);
    for (const { centre, tangent, radius } of path) {
      expect(Math.hypot(tangent.x, tangent.y, tangent.z)).toBeCloseTo(1, 5);
      const r = Math.hypot(centre.x, centre.y);
      // The centre line is at least (nearly) a radius from every point of the envelope.
      let nearest = Infinity;
      for (let k = 0; k <= 400; k++) {
        const er = (k / 400) * foot;
        nearest = Math.min(nearest, Math.hypot(r - er, centre.z - rockEnvelopeZ(ROCK, er)));
      }
      expect(nearest).toBeGreaterThanOrEqual(radius * 0.97);
    }
  });
});

describe('roots in the tree mesh', () => {
  /** A bare trunk on the rock with four roots, half of each showing. */
  function rooted(): BonsaiTree {
    const tree = onRock();
    for (const root of tree.roots) {
      root.lengthCm = rootPathLengthCm(ROCK);
      root.exposedCm = root.lengthCm / 2;
    }
    return tree;
  }

  it('leaves a tree with no rock exactly as it was', () => {
    const tree = createTree('juniper', 'cutting', 1);
    const before = buildTreeMesh(tree);
    tree.roots = [];
    expect(buildTreeMesh(tree)).toEqual(before);
  });

  it('draws each root as a tube after the trunk, outside the rock', () => {
    const tree = rooted();
    const trunkOnly = buildTreeMesh({ ...tree, roots: [] });
    const all = points(buildTreeMesh(tree).positions);
    const roots = all.slice(trunkOnly.positions.length / 3);
    expect(roots.length).toBeGreaterThan(0);
    expect(roots.length % (ROOT_RING_SEGMENTS * 6)).toBe(0);
    for (const v of roots) {
      expect(v.z).toBeGreaterThanOrEqual(rockEnvelopeZ(ROCK, Math.hypot(v.x, v.y)) - 1e-3);
    }
  });

  it('draws more of a root the more of it is exposed, and none when none is', () => {
    const tree = rooted();
    const count = (): number => buildTreeMesh(tree).positions.length;
    const half = count();
    for (const root of tree.roots) root.exposedCm = root.lengthCm;
    expect(count()).toBeGreaterThan(half);
    for (const root of tree.roots) root.exposedCm = 0;
    expect(count()).toBe(buildTreeMesh({ ...tree, roots: [] }).positions.length);
  });

  it('shows the fixture rock with roots', () => {
    const { tree } = VIEWER_FIXTURES.rock();
    expect(buildTreeMesh(tree).positions.length).toBeGreaterThan(
      buildTreeMesh({ ...tree, roots: [] }).positions.length,
    );
  });
});
