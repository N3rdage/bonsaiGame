import { describe, expect, it } from 'vitest';
import { getSpecies } from '../sim/species';
import { SCENARIOS } from '../sim/scenarios';
import type { Season } from '../sim/seasons';
import type { BonsaiTree, Vec3 } from '../sim/types';
import { MAPLE_FINE_TWIGS, fineTwigSegments } from './fineTwigs';
import { buildFoliageMesh, leafHalfSize, treeLeafBudget } from './foliageMesh';
import {
  BLADE_WINDOWS,
  LEAF_CLUSTER,
  SOIL_CLEARANCE,
  SOIL_Z,
  STALK_LENGTH_MAX,
  buildRealFoliageMesh,
  buildRealLeafMesh,
  buildRealTwigMesh,
  realLeafPlacements,
} from './realLeaves';

type MapleKey = 'young-maple' | 'mid-maple' | 'ramified-maple';
const MAPLES: MapleKey[] = ['young-maple', 'mid-maple', 'ramified-maple'];
const LEAF_SEASONS: Season[] = ['spring', 'summer', 'autumn'];

function tree(key: MapleKey | 'ramified-juniper'): BonsaiTree {
  const t = SCENARIOS[key].build().trees[0];
  if (!t) throw new Error('no tree');
  return t;
}

/** Distance from `p` to the segment `a`..`b`. */
function distToSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const ap = { x: p.x - a.x, y: p.y - a.y, z: p.z - a.z };
  const len2 = ab.x ** 2 + ab.y ** 2 + ab.z ** 2;
  const t =
    len2 === 0 ? 0 : Math.max(0, Math.min(1, (ap.x * ab.x + ap.y * ab.y + ap.z * ab.z) / len2));
  return Math.hypot(p.x - (a.x + ab.x * t), p.y - (a.y + ab.y * t), p.z - (a.z + ab.z * t));
}

describe('the Real maple leaves', () => {
  it('place the same leaves twice', () => {
    const t = tree('ramified-maple');
    const a = buildRealLeafMesh(t, 'summer', realLeafPlacements(t, 'summer'));
    const b = buildRealLeafMesh(t, 'summer', realLeafPlacements(t, 'summer'));
    expect(a.positions.length).toBeGreaterThan(0);
    expect(Array.from(b.positions)).toEqual(Array.from(a.positions));
    expect(Array.from(b.colors)).toEqual(Array.from(a.colors));
  });

  it.each(MAPLES)('hang every leaf by a stalk from a twig on %s', (key) => {
    const t = tree(key);
    const segments = fineTwigSegments(t, MAPLE_FINE_TWIGS);
    const size = leafHalfSize(1, getSpecies('maple').look.leafSizeScale);
    for (const season of LEAF_SEASONS) {
      const leaves = realLeafPlacements(t, season);
      expect(leaves.length).toBeGreaterThan(0);
      for (const leaf of leaves) {
        const segment = segments[leaf.twig];
        if (!segment) throw new Error('no twig');
        expect(segment.pad).toBe(leaf.pad);
        expect(distToSegment(leaf.base, segment.from, segment.to)).toBeLessThanOrEqual(
          Math.max(segment.r0, segment.r1) + 1e-9,
        );
        const stalk = Math.hypot(
          leaf.end.x - leaf.base.x,
          leaf.end.y - leaf.base.y,
          leaf.end.z - leaf.base.z,
        );
        expect(stalk).toBeGreaterThan(0);
        expect(stalk).toBeLessThanOrEqual(size * STALK_LENGTH_MAX + 1e-9);
      }
    }
  });

  it.each(MAPLES)('keep within the cluster-scaled leaf budget on %s', (key) => {
    const t = tree(key);
    expect(realLeafPlacements(t, 'summer').length).toBeLessThanOrEqual(
      Math.ceil(treeLeafBudget(t) * LEAF_CLUSTER),
    );
  });

  it.each(MAPLES)('hold no leaf below the soil line on %s', (key) => {
    for (const season of LEAF_SEASONS) {
      const t = tree(key);
      const mesh = buildRealLeafMesh(t, season, realLeafPlacements(t, season));
      for (let i = 2; i < mesh.positions.length; i += 3) {
        expect(mesh.positions[i] ?? 0).toBeGreaterThanOrEqual(SOIL_Z + SOIL_CLEARANCE - 1e-6);
      }
    }
  });

  it('carry fewer leaves on the young maple than the ramified one', () => {
    expect(realLeafPlacements(tree('young-maple'), 'summer').length).toBeLessThan(
      realLeafPlacements(tree('ramified-maple'), 'summer').length,
    );
  });

  it('leave no twig tip of the ramified maple without a leaf', () => {
    const t = tree('ramified-maple');
    const segments = fineTwigSegments(t, MAPLE_FINE_TWIGS);
    const carried = new Set(realLeafPlacements(t, 'summer').map((l) => l.twig));
    segments.forEach((s, i) => {
      if (s.tip) expect(carried.has(i)).toBe(true);
    });
  });

  it('end every stalk on a leaf window of the card', () => {
    for (const leaf of realLeafPlacements(tree('ramified-maple'), 'summer')) {
      expect(leaf.window).toBeGreaterThanOrEqual(0);
      expect(leaf.window).toBeLessThan(BLADE_WINDOWS.length);
    }
  });

  it('are bare in winter: twigs and buds only', () => {
    const t = tree('ramified-maple');
    expect(realLeafPlacements(t, 'winter')).toHaveLength(0);
    expect(
      buildRealFoliageMesh(t, 'winter', realLeafPlacements(t, 'winter')).positions,
    ).toHaveLength(0);
    expect(
      buildRealTwigMesh(t, 'winter', realLeafPlacements(t, 'winter')).positions.length,
    ).toBeGreaterThan(0);
  });

  it('draw the twigs and the stalks in leaf', () => {
    const t = tree('ramified-maple');
    const bare = buildRealTwigMesh(t, 'winter', realLeafPlacements(t, 'winter'));
    const leafy = buildRealTwigMesh(t, 'summer', realLeafPlacements(t, 'summer'));
    expect(leafy.positions.length).toBeGreaterThan(0);
    expect(leafy.positions.length).not.toBe(bare.positions.length);
  });

  it('leave the juniper on its tufts', () => {
    const t = tree('ramified-juniper');
    const real = buildRealFoliageMesh(t, 'summer', realLeafPlacements(t, 'summer'));
    const tufts = buildFoliageMesh(t, 'summer', { tufts: true });
    expect(Array.from(real.positions)).toEqual(Array.from(tufts.positions));
    expect(realLeafPlacements(t, 'summer')).toHaveLength(0);
    expect(buildRealTwigMesh(t, 'summer', realLeafPlacements(t, 'summer')).positions).toHaveLength(
      0,
    );
  });
});
