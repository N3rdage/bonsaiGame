import { describe, expect, it } from 'vitest';
import { FURNITURE_MODELS, modelVertices } from './furnitureModels';
import { torus, torusVertexCount } from './shapes';

describe('the bicycle model', () => {
  const { size, parts } = FURNITURE_MODELS.bicycle;

  it('is solid tyres and tubes, not runs of beads', () => {
    expect(parts.filter((p) => p.shape === 'ring')).toHaveLength(2);
    expect(parts.filter((p) => p.shape === 'tube')).toHaveLength(10);
    // Only the two hubs are balls; the old model had over eighty parts.
    expect(parts.filter((p) => p.shape === 'ball')).toHaveLength(2);
    expect(parts.length).toBeLessThanOrEqual(20);
  });

  it('keeps its size: wheels a metre apart on the floor, the handlebars at the full height', () => {
    expect(size).toEqual({ w: 1.7, d: 0.25, h: 1 });
    const tyres = parts.filter((p) => p.shape === 'ring');
    expect(tyres.map((p) => (p.x0 + p.x1) / 2)).toEqual([-0.5, 0.5]);
    for (const tyre of tyres) {
      expect(tyre.z0).toBe(0);
      expect(tyre.x1 - tyre.x0).toBeCloseTo(tyre.z1 - tyre.z0, 12);
    }
    expect(Math.min(...parts.map((p) => p.x0))).toBeCloseTo(-0.85, 9);
    expect(Math.max(...parts.map((p) => p.x1))).toBeCloseTo(0.85, 9);
    expect(Math.max(...parts.map((p) => p.z1))).toBeCloseTo(1, 9);
  });

  it('ends every spoke inside its tyre', () => {
    const tyres = parts.filter((p) => p.shape === 'ring');
    const spokes = parts.filter((p) => p.shape === 'tube' && p.object === 'woodDark');
    expect(spokes).toHaveLength(4);
    for (const spoke of spokes) {
      const hubX = (spoke.x0 + spoke.x1) / 2;
      const tyre = tyres.find((t) => (t.x0 + t.x1) / 2 === hubX);
      expect(tyre, `a tyre round the spoke at x ${String(hubX)}`).toBeDefined();
      if (tyre === undefined) continue;
      const outer = (tyre.x1 - tyre.x0) / 2;
      const hubZ = (tyre.z0 + tyre.z1) / 2;
      for (const x of [spoke.x0, spoke.x1]) {
        for (const z of [spoke.z0, spoke.z1]) {
          expect(Math.hypot(x - hubX, z - hubZ)).toBeLessThan(outer - (tyre.y1 - tyre.y0) / 4);
        }
      }
    }
  });

  it('is light: a third of the vertices the beads drew', () => {
    expect(modelVertices('bicycle')).toBeLessThan(1500);
  });
});

describe('a torus', () => {
  const { positions, normals, indices } = torus(0.7, 0.05);

  it('has the vertices it counts, all of them used', () => {
    expect(positions).toHaveLength(3 * torusVertexCount());
    expect(new Set(indices).size).toBe(torusVertexCount());
  });

  it('is as wide as its diameter and as thick as its tube', () => {
    const xs = positions.filter((_, i) => i % 3 === 0);
    const zs = positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...xs)).toBeCloseTo(0.35, 9);
    expect(Math.max(...zs)).toBeCloseTo(0.025, 9);
  });

  it('winds every triangle as Babylon fronts it, away from its normals', () => {
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t] ?? 0, indices[t + 1] ?? 0, indices[t + 2] ?? 0];
      const p = (n: number): number[] => [0, 1, 2].map((k) => positions[3 * n + k] ?? 0);
      const [pa, pb, pc] = [p(a), p(b), p(c)];
      const e1 = [0, 1, 2].map((k) => (pb[k] ?? 0) - (pa[k] ?? 0));
      const e2 = [0, 1, 2].map((k) => (pc[k] ?? 0) - (pa[k] ?? 0));
      const cross = [
        (e1[1] ?? 0) * (e2[2] ?? 0) - (e1[2] ?? 0) * (e2[1] ?? 0),
        (e1[2] ?? 0) * (e2[0] ?? 0) - (e1[0] ?? 0) * (e2[2] ?? 0),
        (e1[0] ?? 0) * (e2[1] ?? 0) - (e1[1] ?? 0) * (e2[0] ?? 0),
      ];
      const dot = [0, 1, 2].reduce((s, k) => s + (cross[k] ?? 0) * (normals[3 * a + k] ?? 0), 0);
      expect(dot).toBeLessThan(0);
    }
  });
});
