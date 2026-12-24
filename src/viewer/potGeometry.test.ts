import { describe, expect, it } from 'vitest';
import type { PotShape, Vec3 } from '../sim/types';
import { REAL_CELADON_RIM, potPalette, realRim, type Rgb } from './potPalette';
import {
  POT_ATLAS_PX,
  POT_REGION_GUTTER_PX,
  POT_UV_REGIONS,
  regionUv,
  REAL_POT_SEGMENTS,
  REAL_RIM_BEVEL_STEPS,
  type PotUvRegion,
  FOOT_COUNT,
  FOOT_H,
  FOOT_HALF,
  POT_DEPTH,
  POT_LIP,
  POT_LIP_H,
  POT_R_BOT,
  POT_R_SOIL,
  POT_R_TOP,
  POT_SEGMENTS,
  POT_SOIL_Z,
  TRIANGLES_PER_FOOT,
  TRIANGLES_PER_SEGMENT,
  buildPotGeometry,
  innerWallNormal,
  potDisplayDims,
  wallNormal,
} from './potGeometry';
import { DISPLAY_SCALE } from '../sim/geometry';
import { POT_DIMENSIONS, POT_SHAPES } from '../sim/pots';
import type { MeshArrays } from './meshArrays';

const tier0Triangles = POT_SEGMENTS * TRIANGLES_PER_SEGMENT;

function positionAt(mesh: MeshArrays, v: number): Vec3 {
  const p = mesh.positions;
  return { x: p[v * 3] ?? NaN, y: p[v * 3 + 1] ?? NaN, z: p[v * 3 + 2] ?? NaN };
}

function normalAt(mesh: MeshArrays, v: number): Vec3 {
  const n = mesh.normals;
  return { x: n[v * 3] ?? NaN, y: n[v * 3 + 1] ?? NaN, z: n[v * 3 + 2] ?? NaN };
}

function colorAt(mesh: MeshArrays, v: number): [number, number, number] {
  const c = mesh.colors;
  return [c[v * 3] ?? NaN, c[v * 3 + 1] ?? NaN, c[v * 3 + 2] ?? NaN];
}

function expectVec(actual: Vec3, expected: Vec3): void {
  expect(Math.abs(actual.x - expected.x)).toBeLessThan(1e-6);
  expect(Math.abs(actual.y - expected.y)).toBeLessThan(1e-6);
  expect(Math.abs(actual.z - expected.z)).toBeLessThan(1e-6);
}

function expectColor(actual: [number, number, number], { r, g, b }: Rgb): void {
  const expected = [r / 255, g / 255, b / 255];
  actual.forEach((c, i) => {
    expect(c).toBeCloseTo(expected[i] ?? NaN, 6);
  });
}

describe('buildPotGeometry (obj_viewer_3d _draw_pot)', () => {
  it('pins the prototype dimensions in display units', () => {
    expect(POT_R_TOP).toBeCloseTo(0.4, 10);
    expect(POT_R_BOT).toBeCloseTo(0.288, 10);
    expect(POT_DEPTH).toBeCloseTo(0.24, 10);
    expect(POT_LIP).toBeCloseTo(0.056, 10);
    expect(POT_LIP_H).toBeCloseTo(0.064, 10);
    expect(POT_SOIL_Z).toBeCloseTo(-0.048, 10);
    expect(POT_R_SOIL).toBeCloseTo(0.36, 10);
    expect(POT_SEGMENTS).toBe(28);
    expect(FOOT_HALF).toBeCloseTo(0.088, 10);
    expect(FOOT_H).toBeCloseTo(0.104, 10);
    expect(TRIANGLES_PER_SEGMENT).toBe(8);
    expect(TRIANGLES_PER_FOOT).toBe(10);
    expect(FOOT_COUNT).toBe(4);
  });

  it('emits one triangle list with matching colour data', () => {
    const pot = buildPotGeometry(0);
    expect(pot.positions.length).toBe(tier0Triangles * 3 * 3);
    expect(pot.colors.length).toBe(pot.positions.length);
    expect(pot.uvs.length).toBe((pot.positions.length / 3) * 2);
  });

  it('maps the soil disc onto the inscribed circle of the texture, and every other vertex to (0, 0)', () => {
    const pot = buildPotGeometry(0);
    const first = (TRIANGLES_PER_SEGMENT - 1) * 3;
    expect([pot.uvs[first * 2], pot.uvs[first * 2 + 1]]).toEqual([0.5, 0.5]);
    expect(pot.uvs[(first + 1) * 2]).toBeCloseTo(1, 10);
    expect(pot.uvs[(first + 1) * 2 + 1]).toBeCloseTo(0.5, 10);
    let mapped = 0;
    for (let v = 0; v < pot.positions.length / 3; v++) {
      if (pot.uvs[v * 2] !== 0 || pot.uvs[v * 2 + 1] !== 0) mapped += 1;
    }
    expect(mapped).toBe((tier0Triangles / TRIANGLES_PER_SEGMENT) * 3);
  });

  it('adds four feet to the fancy pot', () => {
    const pot = buildPotGeometry(1);
    expect(pot.positions.length).toBe((tier0Triangles + FOOT_COUNT * TRIANGLES_PER_FOOT) * 3 * 3);
    expect(FOOT_COUNT * TRIANGLES_PER_FOOT * 3).toBe(4 * 5 * 2 * 3);
  });

  it('builds the first segment of the terracotta pot vertex for vertex', () => {
    const body = { r: 204, g: 112, b: 74 };
    const dark = { r: 128, g: 68, b: 46 };
    const rim = { r: 220, g: 136, b: 96 };
    const soil = { r: 120, g: 96, b: 78 };
    const a = (2 * Math.PI) / 28;
    const ring = (r: number, z: number, second: boolean): Vec3 =>
      second ? { x: Math.cos(a) * r, y: Math.sin(a) * r, z } : { x: r, y: 0, z };
    const wt1 = ring(0.4, 0, false);
    const wt2 = ring(0.4, 0, true);
    const wb1 = ring(0.288, -0.24, false);
    const wb2 = ring(0.288, -0.24, true);
    const ro1 = ring(0.456, 0, false);
    const ro2 = ring(0.456, 0, true);
    const rb1 = ring(0.456, -0.064, false);
    const rb2 = ring(0.456, -0.064, true);
    const expected: [Vec3, Rgb][] = [
      [wt1, body],
      [wt2, body],
      [wb2, dark],
      [wt1, body],
      [wb2, dark],
      [wb1, dark],
      [{ x: 0, y: 0, z: -0.24 }, dark],
      [wb1, dark],
      [wb2, dark],
      [wt1, rim],
      [ro1, rim],
      [ro2, rim],
      [wt1, rim],
      [ro2, rim],
      [wt2, rim],
      [ro1, rim],
      [rb1, rim],
      [rb2, rim],
      [ro1, rim],
      [rb2, rim],
      [ro2, rim],
      [{ x: 0, y: 0, z: -0.048 }, soil],
      [ring(0.36, -0.048, false), soil],
      [ring(0.36, -0.048, true), soil],
    ];
    expect(expected).toHaveLength(TRIANGLES_PER_SEGMENT * 3);
    const pot = buildPotGeometry(0);
    expected.forEach(([p, c], v) => {
      expectVec(positionAt(pot, v), p);
      expectColor(colorAt(pot, v), c);
    });
  });

  it('hangs the first celadon foot at 45 degrees under the base', () => {
    const pot = buildPotGeometry(1);
    const first = tier0Triangles * 3;
    const centre = Math.cos(Math.PI / 4) * 0.17856;
    const h = 0.088;
    const corners: Vec3[] = [];
    for (const z of [-0.24, -0.344]) {
      for (const [dx, dy] of [
        [-h, -h],
        [h, -h],
        [h, h],
        [-h, h],
      ] as const) {
        corners.push({ x: centre + dx, y: centre + dy, z });
      }
    }
    const vertices = Array.from({ length: TRIANGLES_PER_FOOT * 3 }, (_, i) =>
      positionAt(pot, first + i),
    );
    for (const corner of corners) {
      const match = vertices.some(
        (v) =>
          Math.abs(v.x - corner.x) < 1e-6 &&
          Math.abs(v.y - corner.y) < 1e-6 &&
          Math.abs(v.z - corner.z) < 1e-6,
      );
      expect(match).toBe(true);
    }
    for (const v of vertices) {
      expect(corners.some((c) => Math.abs(v.x - c.x) < 1e-6 && Math.abs(v.y - c.y) < 1e-6)).toBe(
        true,
      );
    }
    for (let i = 0; i < TRIANGLES_PER_FOOT * 3; i++) {
      const sides = i < 24;
      expectColor(
        colorAt(pot, first + i),
        sides ? { r: 132, g: 176, b: 156 } : { r: 74, g: 114, b: 104 },
      );
      if (!sides) expect(positionAt(pot, first + i).z).toBeCloseTo(-0.344, 6);
    }
  });

  it.each([0, 1] as const)('keeps tier %i between the feet and the soil line', (tier) => {
    const { positions } = buildPotGeometry(tier);
    let maxRadius = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] ?? NaN;
      const y = positions[i + 1] ?? NaN;
      const z = positions[i + 2] ?? NaN;
      expect(z).toBeLessThanOrEqual(0);
      expect(z).toBeGreaterThanOrEqual(-(POT_DEPTH + FOOT_H) - 1e-6);
      maxRadius = Math.max(maxRadius, Math.hypot(x, y));
    }
    expect(maxRadius).toBeCloseTo(POT_R_TOP + POT_LIP, 5);
  });

  it('gives the wall a radial normal tipped down by its slope', () => {
    const n = wallNormal(1, 0);
    const slope = (POT_R_TOP - POT_R_BOT) / POT_DEPTH;
    expect(n.y).toBe(0);
    expect(n.z / n.x).toBeCloseTo(-slope, 12);
    expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 12);
  });

  it('faces every part of the first segment outward', () => {
    const pot = buildPotGeometry(0);
    const down = { x: 0, y: 0, z: -1 };
    const up = { x: 0, y: 0, z: 1 };
    const a = (2 * Math.PI) / 28;
    const wall1 = wallNormal(1, 0);
    const wall2 = wallNormal(Math.cos(a), Math.sin(a));
    const band1 = { x: 1, y: 0, z: 0 };
    const band2 = { x: Math.cos(a), y: Math.sin(a), z: 0 };
    const expected: Vec3[] = [
      ...[wall1, wall2, wall2, wall1, wall2, wall1],
      ...[down, down, down],
      ...[up, up, up, up, up, up],
      ...[band1, band1, band2, band1, band2, band2],
      ...[up, up, up],
    ];
    expected.forEach((n, v) => {
      expectVec(normalAt(pot, v), n);
    });
  });

  it.each([0, 1] as const)('gives tier %i a unit normal per vertex', (tier) => {
    const pot = buildPotGeometry(tier);
    expect(pot.normals).toHaveLength(pot.positions.length);
    for (let v = 0; v < pot.normals.length / 3; v++) {
      const n = normalAt(pot, v);
      expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 6);
    }
  });

  it('keeps colours in 0..1', () => {
    for (const c of [...buildPotGeometry(0).colors, ...buildPotGeometry(1).colors]) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
    }
  });
});

describe('pot shapes', () => {
  const extent = (pot: MeshArrays, axis: number): [number, number] => {
    const v = Array.from(pot.positions).filter((_, i) => i % 3 === axis);
    return [Math.min(...v), Math.max(...v)];
  };

  it('draws round as the prototype pot', () => {
    expect(buildPotGeometry(0, 'round')).toEqual(buildPotGeometry(0));
    expect(buildPotGeometry(1, 'round')).toEqual(buildPotGeometry(1));
  });

  it.each(POT_SHAPES.flatMap((shape) => ([0, 1] as const).map((tier) => [shape, tier] as const)))(
    'sizes a %s pot of tier %i from its cm dimensions',
    (shape, tier) => {
      const d = POT_DIMENSIONS[shape];
      const u = (cm: number) => (cm / 100) * DISPLAY_SCALE;
      const pot = buildPotGeometry(tier, shape);
      expect(pot.positions.length).toBe(buildPotGeometry(tier).positions.length);
      expect(extent(pot, 0)[1]).toBeCloseTo(u(d.rTopCm + d.lipCm), 5);
      expect(extent(pot, 1)[1]).toBeCloseTo(u(d.rTopCm + d.lipCm) * d.aspect, 5);
      expect(extent(pot, 2)[1]).toBeCloseTo(0, 9);
      expect(extent(pot, 2)[0]).toBeCloseTo(-u(d.depthCm + (tier === 1 ? d.footHCm : 0)), 6);
      expect(potDisplayDims(shape).depth).toBeCloseTo(u(d.depthCm), 12);
      for (let v = 0; v < pot.normals.length / 3; v++) {
        const n = normalAt(pot, v);
        expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 6);
      }
      // The glaze marks a fancy pot of any shape.
      expect(new Set(pot.colors)).toEqual(new Set(buildPotGeometry(tier).colors));
    },
  );

  it('faces an oval wall across the ellipse, tipped down', () => {
    const n = wallNormal(0, 1, 'oval');
    expect(n.x).toBeCloseTo(0, 12);
    expect(n.y).toBeGreaterThan(0);
    expect(n.z).toBeLessThan(0);
  });
});

describe('the Real pot', () => {
  const REAL = { real: true } as const;
  const UPWARD: Vec3 = { x: 0, y: 0, z: 1 };
  /** Whether vertex `v`'s uv lies at least the gutter inside `r`. */
  const inRegion = (mesh: MeshArrays, v: number, r: PotUvRegion): boolean => {
    const u = mesh.uvs[v * 2] ?? NaN;
    const w = mesh.uvs[v * 2 + 1] ?? NaN;
    const g = POT_REGION_GUTTER_PX / POT_ATLAS_PX - 1e-9;
    return u >= r.u0 + g && u <= r.u1 - g && w >= r.v0 + g && w <= r.v1 - g;
  };

  it('keeps a 4-texel gutter inside each region, reaching it at the region’s corners', () => {
    expect(POT_REGION_GUTTER_PX).toBe(4);
    const g = POT_REGION_GUTTER_PX / POT_ATLAS_PX;
    for (const r of Object.values(POT_UV_REGIONS)) {
      const [u0, v0] = regionUv(r, 0, 0);
      const [u1, v1] = regionUv(r, 1, 1);
      expect(u0).toBeCloseTo(r.u0 + g, 12);
      expect(v0).toBeCloseTo(r.v0 + g, 12);
      expect(u1).toBeCloseTo(r.u1 - g, 12);
      expect(v1).toBeCloseTo(r.v1 - g, 12);
    }
  });
  const isSoil = (mesh: MeshArrays, v: number, shape: PotShape): boolean =>
    Math.abs(positionAt(mesh, v).z - potDisplayDims(shape).soilZ) < 1e-6 &&
    normalAt(mesh, v).z > 0.999;

  it('is cut finer than the Inked pot, with the rim in steps', () => {
    const real = buildPotGeometry(0, 'round', REAL);
    const triangles = real.positions.length / 9;
    // Wall 2, base 1, top face 2, the rim's bevel steps and band, soil 1.
    const perSegment = 2 + 1 + 2 + 2 * (REAL_RIM_BEVEL_STEPS + 1) + 1;
    expect(triangles).toBe(REAL_POT_SEGMENTS * perSegment);
    expect(REAL_POT_SEGMENTS).toBeGreaterThan(POT_SEGMENTS);
    expect(triangles).toBeGreaterThan(tier0Triangles);
    const fancy = buildPotGeometry(1, 'round', REAL);
    // The glaze adds its inner wall, 2 a segment.
    expect(fancy.positions.length / 9).toBe(
      triangles + 2 * REAL_POT_SEGMENTS + FOOT_COUNT * TRIANGLES_PER_FOOT,
    );
  });

  it('turns the rim in smaller steps than the Inked pot’s right angle', () => {
    /** The largest angle, in degrees, between the normals one after another down the rim at angle 0. */
    const steepest = (mesh: MeshArrays): number => {
      const byHeight = new Map<string, Vec3>();
      for (let v = 0; v < mesh.positions.length / 3; v++) {
        const p = positionAt(mesh, v);
        const rim = Math.abs(p.y) < 1e-9 && p.x > POT_R_TOP + 1e-9 && p.z > -POT_LIP_H - 1e-9;
        const n = normalAt(mesh, v);
        if (rim) byHeight.set(n.z.toFixed(6), n);
      }
      const sorted = [...byHeight.values()].sort((a, b) => b.z - a.z);
      let worst = 0;
      for (let i = 1; i < sorted.length; i++) {
        const a = sorted[i - 1] ?? UPWARD;
        const b = sorted[i] ?? UPWARD;
        worst = Math.max(worst, (Math.acos(a.x * b.x + a.y * b.y + a.z * b.z) * 180) / Math.PI);
      }
      return worst;
    };
    expect(steepest(buildPotGeometry(0))).toBeCloseTo(90, 3);
    expect(steepest(buildPotGeometry(0, 'round', REAL))).toBeLessThanOrEqual(
      90 / REAL_RIM_BEVEL_STEPS + 1e-3,
    );
  });

  it.each(([0, 1] as const).flatMap((tier) => POT_SHAPES.map((shape) => [tier, shape] as const)))(
    'maps tier %i %s into its own region and the soil into the soil',
    (tier, shape) => {
      const pot = buildPotGeometry(tier, shape, REAL);
      const surface = POT_UV_REGIONS[tier === 1 ? 'glaze' : 'clay'];
      let soilVertices = 0;
      for (let v = 0; v < pot.positions.length / 3; v++) {
        if (isSoil(pot, v, shape)) {
          soilVertices += 1;
          expect(inRegion(pot, v, POT_UV_REGIONS.soil)).toBe(true);
        } else {
          expect(inRegion(pot, v, surface)).toBe(true);
        }
        const n = normalAt(pot, v);
        expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 6);
      }
      expect(soilVertices).toBe(REAL_POT_SEGMENTS * 3);
    },
  );

  it('runs u once around the wall, so the grain wraps', () => {
    const pot = buildPotGeometry(0, 'round', REAL);
    const clay = POT_UV_REGIONS.clay;
    const wallU: number[] = [];
    for (let v = 0; v < pot.positions.length / 3; v++) {
      const p = positionAt(pot, v);
      if (Math.abs(p.z) < 1e-6 && Math.abs(Math.hypot(p.x, p.y) - POT_R_TOP) < 1e-6) {
        wallU.push(pot.uvs[v * 2] ?? NaN);
      }
    }
    const g = POT_REGION_GUTTER_PX / POT_ATLAS_PX;
    expect(Math.min(...wallU)).toBeCloseTo(clay.u0 + g, 9);
    expect(Math.max(...wallU)).toBeCloseTo(clay.u1 - g, 9);
  });

  it('lifts the clay rim from the body colour, softer than the Inked wash', () => {
    const { body, rim } = potPalette(0);
    const lifted = realRim(0);
    for (const c of ['r', 'g', 'b'] as const) {
      expect(lifted[c]).toBeGreaterThan(body[c]);
      expect(lifted[c]).toBeLessThanOrEqual(rim[c]);
    }
  });

  it('gives the glaze a deeper celadon rim than its body, still green, so it does not light to pale mint', () => {
    expect(REAL_CELADON_RIM).toEqual({ r: 80, g: 122, b: 104 });
    expect(realRim(1)).toEqual(REAL_CELADON_RIM);
    const { body } = potPalette(1);
    for (const c of ['r', 'g', 'b'] as const) expect(REAL_CELADON_RIM[c]).toBeLessThan(body[c]);
    expect(REAL_CELADON_RIM.g).toBeGreaterThan(REAL_CELADON_RIM.b);
    expect(REAL_CELADON_RIM.b).toBeGreaterThan(REAL_CELADON_RIM.r);
    const pot = buildPotGeometry(1, 'round', REAL);
    let rimVertices = 0;
    for (let v = 0; v < pot.positions.length / 3; v++) {
      const p = positionAt(pot, v);
      if (Math.hypot(p.x, p.y) > POT_R_TOP + 1e-6 && p.z > -POT_LIP_H - 1e-9) {
        rimVertices += 1;
        expectColor(colorAt(pot, v), REAL_CELADON_RIM);
      }
    }
    expect(rimVertices).toBeGreaterThan(0);
  });

  it.each(POT_SHAPES)(
    'lines the glazed %s pot from the rim to the soil in its celadon shade, facing in and up',
    (shape) => {
      const dims = potDisplayDims(shape);
      /** Whether vertex `v`'s normal faces back toward the pot's axis and tips up, as no outer surface does. */
      const facesIn = (mesh: MeshArrays, v: number): boolean => {
        const p = positionAt(mesh, v);
        const n = normalAt(mesh, v);
        return (
          p.z > dims.soilZ - 1e-6 && p.x * n.x + p.y * n.y < -1e-9 && n.z > 1e-9 && n.z < 0.999
        );
      };
      const pot = buildPotGeometry(1, shape, REAL);
      let inner = 0;
      for (let v = 0; v < pot.positions.length / 3; v++) {
        if (!facesIn(pot, v)) continue;
        inner += 1;
        const z = positionAt(pot, v).z;
        expect(Math.abs(z) < 1e-6 || Math.abs(z - dims.soilZ) < 1e-6).toBe(true);
        expectColor(colorAt(pot, v), potPalette(1).bodyLine);
      }
      expect(inner).toBe(REAL_POT_SEGMENTS * 6);
      const n = innerWallNormal({ x: 1, y: 0, z: 0 }, dims);
      expect(n.x).toBeLessThan(0);
      expect(n.z).toBeGreaterThan(0);
      const clay = buildPotGeometry(0, shape, REAL);
      for (let v = 0; v < clay.positions.length / 3; v++) expect(facesIn(clay, v)).toBe(false);
    },
  );

  it('leaves the Inked pot alone: real: false is the pot with no options', () => {
    expect(buildPotGeometry(1, 'oval', { real: false })).toEqual(buildPotGeometry(1, 'oval'));
  });
});
