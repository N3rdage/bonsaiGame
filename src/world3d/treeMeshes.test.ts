import { describe, expect, it } from 'vitest';
import { DISPLAY_SCALE, trunkFrames } from '../sim/geometry';
import { SCENARIOS } from '../sim/scenarios';
import { createTree } from '../sim/tree';
import { POT_SHAPES, potOf, type PotView } from '../sim/pots';
import { createNewGameState } from '../sim/state';
import type { BonsaiTree } from '../sim/types';
import {
  buildPotGeometry,
  FOOT_H,
  POT_DEPTH,
  POT_LIP,
  POT_R_TOP,
  potDisplayDims,
} from '../viewer/potGeometry';
import { potPalette } from '../viewer/potPalette';
import { DEAD_WOOD_RGB, buildDeadWoodMesh, buildTreeMesh } from '../viewer/treeMesh';
import { readFileSync } from 'node:fs';
import { VIEWER_FIXTURES } from '../viewer/viewerFixtures';
import { buildFoliageMesh } from '../viewer/foliageMesh';
import type { MeshArrays } from '../viewer/meshArrays';
import { BONSAI_SCALE, treeMeshData, worldMeshData } from './treeMeshes';

const tree = createTree('juniper', 'cutting', 0);
const potIn = (t: BonsaiTree): PotView => potOf(createNewGameState(), t);

describe('treeMeshData with mates in the pot', () => {
  const lead = createTree('juniper', 'cutting', 1);
  const mates = [2, 3, 4, 5].map((id) => {
    const t = createTree('juniper', 'cutting', id);
    t.potPosCm = { x: id * 2 - 5, y: id - 3 };
    return t;
  });

  it('draws one pot however many trees stand in it', () => {
    const alone = treeMeshData(lead, potIn(lead), 'summer');
    const forest = treeMeshData(lead, potIn(lead), 'summer', mates);
    const count = (parts: typeof alone, part: string): number =>
      parts.filter((p) => p.part === part).length;
    expect(count(forest, 'pot')).toBe(1);
    expect(forest.find((p) => p.part === 'pot')?.data.positions).toEqual(
      alone.find((p) => p.part === 'pot')?.data.positions,
    );
  });

  it('has five trunks, each its own cutting shifted by its potPosCm, in metres', () => {
    const alone = treeMeshData(lead, potIn(lead), 'summer').find((p) => p.part === 'trunk');
    const forest = treeMeshData(lead, potIn(lead), 'summer', mates).find((p) => p.part === 'trunk');
    const one = alone?.data.positions.length ?? 0;
    expect(forest?.data.positions.length).toBe(one * 5);
    // The first mate's first vertex: its own first vertex plus its offset (cm to
    // metres, scaled for the world; y of the plan is Babylon's z).
    const [first] = mates;
    const bare = { ...(first ?? lead), potPosCm: { x: 0, y: 0 } };
    const own = treeMeshData(bare, potIn(lead), 'summer').find((p) => p.part === 'trunk');
    const dx = ((first?.potPosCm.x ?? 0) / 100) * BONSAI_SCALE;
    const dz = ((first?.potPosCm.y ?? 0) / 100) * BONSAI_SCALE;
    expect(forest?.data.positions[one]).toBeCloseTo((own?.data.positions[0] ?? 0) + dx);
    expect(forest?.data.positions[one + 2]).toBeCloseTo((own?.data.positions[2] ?? 0) + dz);
  });

  it('is exactly the old drawing for a tree alone', () => {
    const trunk = treeMeshData(lead, potIn(lead), 'summer', []).find((p) => p.part === 'trunk');
    const pot = buildPotGeometry(potIn(lead).tier, potIn(lead).shape);
    let low = Infinity;
    for (let i = 2; i < pot.positions.length; i += 3) low = Math.min(low, pot.positions[i] ?? 0);
    const old = worldMeshData(buildTreeMesh(lead), -low, BONSAI_SCALE);
    expect(trunk?.data.positions).toEqual(old.positions);
    expect(trunk?.data.indices).toEqual(old.indices);
  });
});

describe('worldMeshData', () => {
  it('turns display units into metres and swaps y and z for y up', () => {
    const data = worldMeshData({
      positions: new Float32Array([4, 8, 12, 0, 0, 0, 0, 0, 0]),
      normals: new Float32Array([0, 1, 0, 0, 0, 1, 1, 0, 0]),
      colors: new Float32Array([1, 0.5, 0, 0, 0, 0, 1, 1, 1]),
      uvs: new Float32Array(6),
    });
    expect(Array.from(data.positions.subarray(0, 3))).toEqual([1, 3, 2]);
    expect(Array.from(data.normals)).toEqual([0, 0, 1, 0, 1, 0, 1, 0, 0]);
    expect(Array.from(data.colors.subarray(0, 8))).toEqual([1, 0.5, 0, 1, 0, 0, 0, 1]);
    expect(Array.from(data.indices)).toEqual([0, 1, 2, 0, 2, 1]);
  });

  it('scales positions about the origin and leaves normals alone', () => {
    const data = worldMeshData(
      {
        positions: new Float32Array([4, 8, 12, 0, 0, 0, 0, 0, 0]),
        normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
        colors: new Float32Array(9),
        uvs: new Float32Array(6),
      },
      0,
      2,
    );
    expect(Array.from(data.positions.subarray(0, 3))).toEqual([2, 6, 4]);
    expect(Array.from(data.normals.subarray(0, 3))).toEqual([0, 0, 1]);
  });
});

describe('treeMeshData on a rock', () => {
  const { tree: rocky, pot } = VIEWER_FIXTURES.rock();
  const parts = treeMeshData(rocky, pot, 'summer');
  const names = (t: BonsaiTree): string[] =>
    treeMeshData(t, potIn(t), 'summer').map(({ part }) => part);

  it('draws the rock as one part more than the same tree in the soil, and only then', () => {
    const inSoil = { ...rocky, rock: null, roots: [] };
    expect(parts.map(({ part }) => part)).toContain('rock');
    expect(parts).toHaveLength(treeMeshData(inSoil, pot, 'summer').length + 1);
    expect(names(tree)).not.toContain('rock');
  });

  it('has the rock as the viewer builds it, at its real height in metres', () => {
    const data = parts.find(({ part }) => part === 'rock')?.data;
    const top = Math.max(...Array.from(data?.positions ?? []).filter((_, i) => i % 3 === 1));
    const soil = Math.min(...Array.from(data?.positions ?? []).filter((_, i) => i % 3 === 1));
    expect((top - soil) / BONSAI_SCALE).toBeCloseTo((rocky.rock?.heightCm ?? 0) / 100, 5);
  });
});

describe('treeMeshData', () => {
  it('draws dead wood (jin) as its own part, in the bleached colour, only when there is some', () => {
    const parts = (t: typeof tree) => treeMeshData(t, potIn(t), 'summer').map((p) => p.part);
    expect(parts(tree)).not.toContain('deadwood');
    const jinned = structuredClone(tree);
    const branch = jinned.branches[0];
    if (!branch) throw new Error('tree has no branch');
    branch.dead = true;
    expect(parts(jinned)).toEqual(['pot', 'trunk', 'deadwood', 'foliage']);
    const dead = treeMeshData(jinned, potIn(jinned), 'summer').find(
      (p) => p.part === 'deadwood',
    )?.data;
    expect(dead?.positions.length).toBe(buildDeadWoodMesh(jinned).positions.length);
    expect(Array.from(dead?.colors.subarray(0, 4) ?? [])).toEqual(
      [DEAD_WOOD_RGB.r / 255, DEAD_WOOD_RGB.g / 255, DEAD_WOOD_RGB.b / 255, 1].map(Math.fround),
    );
  });

  it('is the viewer mesh at BONSAI_SCALE times real scale: the pot rim is 0.1 m of radius and its lip, the trunk is its cm tall', () => {
    const parts = treeMeshData(tree, potIn(tree), 'summer');
    const pot = parts.find((p) => p.part === 'pot')?.data;
    const trunk = parts.find((p) => p.part === 'trunk')?.data;
    expect(pot?.positions.length).toBe(buildPotGeometry(potIn(tree).tier).positions.length);
    expect(trunk?.positions.length).toBe(buildTreeMesh(tree).positions.length);
    const reach = (axis: number, data: Float32Array | undefined): number =>
      Math.max(...Array.from(data ?? []).filter((_, i) => i % 3 === axis));
    expect(reach(0, pot?.positions)).toBeCloseTo(
      ((POT_R_TOP + POT_LIP) / DISPLAY_SCALE) * BONSAI_SCALE,
      3,
    );
    expect(POT_R_TOP / DISPLAY_SCALE).toBeCloseTo(0.1);
    // y is up: above the soil (the pot's depth up), no trunk vertex is far above the tree's own height.
    const aboveSoil = reach(1, trunk?.positions) - (POT_DEPTH / DISPLAY_SCALE) * BONSAI_SCALE;
    expect(aboveSoil).toBeLessThan((tree.trunk.heightCm / 100) * 1.6 * BONSAI_SCALE);
    expect(aboveSoil).toBeGreaterThan((tree.trunk.heightCm / 100) * 0.5 * BONSAI_SCALE);
  });

  it('stands the pot on the surface, feet included, with the soil above its bottom and the trunk rooted there', () => {
    const ys = (data: Float32Array | undefined): number[] =>
      Array.from(data ?? []).filter((_, i) => i % 3 === 1);
    // The soil is the viewer's z 0; a pot on feet is raised by them.
    const soilAbove = { 0: POT_DEPTH, 1: POT_DEPTH + FOOT_H } as const;
    for (const potTier of [0, 1] as const) {
      const parts = treeMeshData(tree, { ...potIn(tree), tier: potTier }, 'summer');
      const pot = ys(parts.find((p) => p.part === 'pot')?.data.positions);
      const trunk = ys(parts.find((p) => p.part === 'trunk')?.data.positions);
      const soil = (soilAbove[potTier] / DISPLAY_SCALE) * BONSAI_SCALE;
      expect(Math.min(...pot)).toBeCloseTo(0, 5);
      expect(Math.min(...trunk)).toBeCloseTo(soil, 3);
    }
  });

  it('leans the trunk from the soil toward its heading, as trunkFrames does', () => {
    const reachX = (t: typeof tree): number => {
      const parts = treeMeshData(t, potIn(t), 'summer');
      const xs = Array.from(parts.find((p) => p.part === 'trunk')?.data.positions ?? []);
      return Math.max(...xs.filter((_, i) => i % 3 === 0));
    };
    const bare = { ...tree, branches: [] };
    const leaning = { ...bare, trunk: { ...tree.trunk, baseLeanDeg: 30, baseAngleDeg: 0 } };
    const apex = trunkFrames(leaning).at(-1)?.pos.x ?? 0;
    expect(apex).toBeGreaterThan(0);
    // The apex's x, in metres at the world's scale, beyond the upright trunk's girth.
    expect(reachX(leaning) - reachX(bare)).toBeCloseTo((apex / DISPLAY_SCALE) * BONSAI_SCALE, 2);
  });

  it.each(POT_SHAPES)(
    'roots the trunk in the soil of a %s pot standing on the surface',
    (shape) => {
      const ys = (data: Float32Array | undefined): number[] =>
        Array.from(data ?? []).filter((_, i) => i % 3 === 1);
      for (const potTier of [0, 1] as const) {
        const { depth, footH } = potDisplayDims(shape);
        const parts = treeMeshData(tree, { ...potIn(tree), tier: potTier, shape }, 'summer');
        const pot = ys(parts.find((p) => p.part === 'pot')?.data.positions);
        const trunk = ys(parts.find((p) => p.part === 'trunk')?.data.positions);
        const soil = ((depth + (potTier === 1 ? footH : 0)) / DISPLAY_SCALE) * BONSAI_SCALE;
        expect(Math.min(...pot)).toBeCloseTo(0, 5);
        expect(Math.min(...trunk)).toBeCloseTo(soil, 3);
      }
    },
  );

  it('colours the pot by tier, fancy pots included', () => {
    const colours = (potTier: 0 | 1): Set<string> => {
      const pot = treeMeshData(tree, { ...potIn(tree), tier: potTier }, 'summer').find(
        (p) => p.part === 'pot',
      );
      return new Set(Array.from(pot?.data.colors ?? []).map((c) => c.toFixed(4)));
    };
    for (const tier of [0, 1] as const) {
      const { r, g, b } = potPalette(tier).body;
      for (const channel of [r, g, b]) expect(colours(tier)).toContain((channel / 255).toFixed(4));
    }
    expect(colours(0)).not.toEqual(colours(1));
  });

  it('leaves out foliage when the species is bare', () => {
    const bare = { ...tree, speciesKey: 'maple' as const };
    const winter = treeMeshData(bare, potIn(bare), 'winter').map((p) => p.part);
    expect(winter).not.toContain('foliage');
    expect(treeMeshData(bare, potIn(bare), 'summer').map((p) => p.part)).toContain('foliage');
  });

  it('draws every tree BONSAI_SCALE (1.3) times its real size, a feel number', () => {
    expect(BONSAI_SCALE).toBe(1.3);
  });

  it('is the real-size build scaled about the feet: the base stays at y 0, the extent grows by the factor', () => {
    const reach = (data: Float32Array, axis: number): [number, number] => {
      const v = Array.from(data).filter((_, i) => i % 3 === axis);
      return [Math.min(...v), Math.max(...v)];
    };
    const all = (list: { positions: Float32Array }[]): Float32Array =>
      Float32Array.from(list.flatMap((d) => Array.from(d.positions)));
    for (const potTier of [0, 1] as const) {
      const pot = buildPotGeometry(potTier);
      const low = Math.min(...Array.from(pot.positions).filter((_, i) => i % 3 === 2));
      const real = all([
        worldMeshData(pot, -low),
        worldMeshData(buildTreeMesh(tree), -low),
        worldMeshData(buildFoliageMesh(tree, 'summer'), -low),
      ]);
      const potView = { ...potIn(tree), tier: potTier };
      const drawn = all(treeMeshData(tree, potView, 'summer').map((p) => p.data));
      expect(reach(drawn, 1)[0]).toBeCloseTo(0, 5);
      for (const axis of [0, 1, 2]) {
        expect(reach(drawn, axis)[0]).toBeCloseTo(reach(real, axis)[0] * BONSAI_SCALE, 4);
        expect(reach(drawn, axis)[1]).toBeCloseTo(reach(real, axis)[1] * BONSAI_SCALE, 4);
      }
    }
  });

  it("leaves the tree itself, the simulation's numbers, untouched", () => {
    const before = structuredClone(tree);
    treeMeshData(tree, potIn(tree), 'summer');
    expect(tree).toEqual(before);
  });
});

describe('the rooms draw every tree’s leaves at full size', () => {
  const roomAndViewer = (key: 'young-maple' | 'young-pine' | 'ramified-juniper') => {
    const tree = SCENARIOS[key].build().trees[0];
    if (!tree) throw new Error('no tree');
    const potView = potIn(tree);
    const pot = buildPotGeometry(potView.tier, potView.shape);
    const low = Math.min(...Array.from(pot.positions).filter((_, i) => i % 3 === 2));
    const place = (arrays: MeshArrays) =>
      Array.from(worldMeshData(arrays, -low, BONSAI_SCALE).positions);
    const room = treeMeshData(tree, potView, 'summer').find((p) => p.part === 'foliage');
    if (!room) throw new Error('no foliage');
    return {
      room: Array.from(room.data.positions),
      full: place(buildFoliageMesh(tree, 'summer', { scale: 1 })),
      viewer: place(buildFoliageMesh(tree, 'summer')),
    };
  };

  it('draws a seedling at scale 1 in a room, where the viewer draws it in proportion', () => {
    for (const key of ['young-maple', 'young-pine'] as const) {
      const { room, full, viewer } = roomAndViewer(key);
      expect(room).toEqual(full);
      expect(room).not.toEqual(viewer);
    }
  });

  it('draws a grown tree the same in a room as in the viewer', () => {
    const { room, viewer } = roomAndViewer('ramified-juniper');
    expect(room).toEqual(viewer);
  });
});

describe('source plants', () => {
  it('are not bonsai: details.ts draws them, never from treeMeshes, so the factor does not reach them', () => {
    const source = readFileSync(new URL('./details.ts', import.meta.url), 'utf8');
    expect(source).not.toContain('BONSAI_SCALE');
    expect(source).not.toContain('treeMeshes');
  });
});
