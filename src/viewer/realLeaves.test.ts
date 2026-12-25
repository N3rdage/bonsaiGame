import { describe, expect, it } from 'vitest';
import { DISPLAY_SCALE, branchPoint } from '../sim/geometry';
import { getSpecies } from '../sim/species';
import { SCENARIOS } from '../sim/scenarios';
import type { Season } from '../sim/seasons';
import { branchBearsPad } from '../sim/tree';
import type { BonsaiTree, Vec3 } from '../sim/types';
import { MAPLE_FINE_TWIGS, PINE_FINE_TWIGS, fineTwigSegments, twigParamsFor } from './fineTwigs';
import {
  PAD_START,
  TUFT_CARDS,
  VERTICES_PER_TUFT_CARD,
  addFoliagePad,
  buildFoliageMesh,
  foliageSeed,
  leafHalfSize,
  padLeafCount,
  treeLeafBudget,
} from './foliageMesh';
import { TriangleList, type MeshArrays } from './meshArrays';
import { REAL_COUNT_BOOST_MAX, realGrowthScale } from './realScale';
import { seededRandom } from './seededRandom';
import {
  BLADE_WINDOWS,
  LEAF_CLUSTER,
  LEAF_STYLES,
  NEEDLE_WINDOWS,
  SHOOT_COLOURS,
  SOIL_CLEARANCE,
  SOIL_Z,
  STALK_LENGTH_MAX,
  type LeafPlacement,
  buildRealFoliageMesh,
  buildRealLeafMesh,
  buildRealTwigMesh,
  realLeafPlacements,
} from './realLeaves';

type MapleKey = 'young-maple' | 'mid-maple' | 'ramified-maple';
const MAPLES: MapleKey[] = ['young-maple', 'mid-maple', 'ramified-maple'];
const LEAF_SEASONS: Season[] = ['spring', 'summer', 'autumn'];

type PineKey = 'young-pine' | 'mid-pine' | 'ramified-pine';
const PINES: PineKey[] = ['young-pine', 'mid-pine', 'ramified-pine'];
const ALL_SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];

type SceneKey = MapleKey | PineKey | 'ramified-juniper' | 'young-juniper' | 'mid-juniper';

function tree(key: SceneKey): BonsaiTree {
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

  it.each(MAPLES)('draw no leaves on %s once every pad is stripped', (key) => {
    const t = tree(key);
    for (const b of t.branches) b.foliage = 0;
    expect(realLeafPlacements(t, 'summer')).toEqual([]);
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

/** The largest value of colour channel `c` (0 red, 1 green, 2 blue) over a mesh's vertices. */
function maxChannel(mesh: MeshArrays, c: number): number {
  let best = 0;
  for (let i = c; i < mesh.colors.length; i += 3) best = Math.max(best, mesh.colors[i] ?? 0);
  return best;
}

describe('the Real pine needle bundles', () => {
  it('place the same bundles twice', () => {
    const t = tree('ramified-pine');
    const a = buildRealLeafMesh(t, 'summer', realLeafPlacements(t, 'summer'));
    const b = buildRealLeafMesh(t, 'summer', realLeafPlacements(t, 'summer'));
    expect(a.positions.length).toBeGreaterThan(0);
    expect(Array.from(b.positions)).toEqual(Array.from(a.positions));
  });

  it.each(PINES)('stand each bundle on a twig by its base, on a short sheath, on %s', (key) => {
    const t = tree(key);
    const segments = fineTwigSegments(t, PINE_FINE_TWIGS);
    const style = LEAF_STYLES.pine;
    if (!style) throw new Error('no pine style');
    const size = leafHalfSize(1, getSpecies('pine').look.leafSizeScale);
    for (const season of ALL_SEASONS) {
      const bundles = realLeafPlacements(t, season);
      expect(bundles.length).toBeGreaterThan(0);
      for (const bundle of bundles) {
        const segment = segments[bundle.twig];
        if (!segment) throw new Error('no twig');
        expect(segment.pad).toBe(bundle.pad);
        expect(bundle.card).toBe('needle');
        expect(bundle.window).toBeLessThan(NEEDLE_WINDOWS.length);
        expect(distToSegment(bundle.base, segment.from, segment.to)).toBeLessThanOrEqual(
          Math.max(segment.r0, segment.r1) + 1e-9,
        );
        const sheath = Math.hypot(
          bundle.end.x - bundle.base.x,
          bundle.end.y - bundle.base.y,
          bundle.end.z - bundle.base.z,
        );
        expect(sheath).toBeGreaterThan(0);
        expect(sheath).toBeLessThanOrEqual(size * style.stalk[1] + 1e-9);
        // The needles carry straight on from the sheath.
        expect(bundle.axis.x).toBeCloseTo((bundle.end.x - bundle.base.x) / sheath, 9);
        expect(bundle.axis.y).toBeCloseTo((bundle.end.y - bundle.base.y) / sheath, 9);
        expect(bundle.axis.z).toBeCloseTo((bundle.end.z - bundle.base.z) / sheath, 9);
      }
    }
  });

  it('hold no bundle below the soil line', () => {
    for (const key of PINES) {
      const t = tree(key);
      const mesh = buildRealLeafMesh(t, 'summer', realLeafPlacements(t, 'summer'));
      for (let i = 2; i < mesh.positions.length; i += 3) {
        expect(mesh.positions[i] ?? 0).toBeGreaterThanOrEqual(SOIL_Z + SOIL_CLEARANCE - 1e-6);
      }
    }
  });

  it('keep an evergreen: bundles in every season, none bare', () => {
    const t = tree('ramified-pine');
    for (const season of ALL_SEASONS) {
      const placements = realLeafPlacements(t, season);
      expect(buildRealFoliageMesh(t, season, placements).positions.length).toBeGreaterThan(0);
      expect(buildRealTwigMesh(t, season, placements).positions.length).toBeGreaterThan(0);
    }
  });

  it('stay within the leaf budget of the tree', () => {
    for (const key of PINES) {
      const t = tree(key);
      expect(realLeafPlacements(t, 'summer').length).toBeLessThanOrEqual(
        Math.ceil(treeLeafBudget(t) * (LEAF_STYLES.pine?.cluster ?? 0)),
      );
    }
  });

  it('tint the needles from the species table: lighter candles in spring, a darker winter', () => {
    const t = tree('ramified-pine');
    const green = (season: Season): number =>
      maxChannel(buildRealLeafMesh(t, season, realLeafPlacements(t, season)), 1);
    const table = getSpecies('pine').seasonal;
    const channel = (hex: string | undefined, at: number): number =>
      parseInt((hex ?? '#000000').slice(at, at + 2), 16);
    expect(green('spring') / green('summer')).toBeCloseTo(
      channel(table.spring, 3) / channel(table.summer, 3),
      5,
    );
    expect(green('winter') / green('summer')).toBeCloseTo(
      channel(table.winter, 3) / channel(table.summer, 3),
      5,
    );
    expect(green('spring')).toBeGreaterThan(green('summer'));
    expect(green('winter')).toBeLessThan(green('summer'));
    expect(green('autumn')).toBeCloseTo(green('summer'), 9);
  });

  it('colour the shoots and sheaths from their own table, paler in spring', () => {
    expect(SHOOT_COLOURS.pine?.spring.g).toBeGreaterThan(SHOOT_COLOURS.pine?.summer.g ?? 0);
    expect(SHOOT_COLOURS.maple).toBeUndefined();
  });

  it('are bundles of needles unlike the maple leaf: long, narrow and on short sheaths', () => {
    const pine = LEAF_STYLES.pine;
    const maple = LEAF_STYLES.maple;
    if (!pine || !maple) throw new Error('no style');
    expect(pine.stalk[1]).toBeLessThan(maple.stalk[0]);
    expect(pine.droop).toBeNull();
    expect(getSpecies('pine').look.leafAspect).toBeLessThan(1);
    for (const w of NEEDLE_WINDOWS) {
      expect((w.y1 - w.y0) / (w.x1 - w.x0)).toBeGreaterThan(1.4);
      expect(w.fx).toBeGreaterThan(w.x0);
      expect(w.fx).toBeLessThan(w.x1);
      expect(w.fy).toBeGreaterThan(w.y0);
      expect(w.fy).toBeLessThanOrEqual(w.y1);
    }
  });

  it('draws each bundle and sheath at the scale of the tree, with more bundles on a small one', () => {
    const full = realLeafPlacements(atHeight('mid-pine', 30), 'summer');
    const small = atHeight('mid-pine', 15);
    const k = realGrowthScale(small);
    const half = realLeafPlacements(small, 'summer');
    const byKey = new Map(full.map((l) => [`${String(l.pad)}:${String(l.index)}`, l]));
    let compared = 0;
    for (const bundle of half) {
      const big = byKey.get(`${String(bundle.pad)}:${String(bundle.index)}`);
      if (!big) continue;
      compared++;
      expect(bundle.half).toBeCloseTo(big.half * k, 12);
      expect(bundle.window).toBe(big.window);
    }
    expect(compared).toBeGreaterThan(10);
    expect(half.length).toBeGreaterThan(full.length * 1.2);
  });

  it('draws a 30 cm pine with the twigs unscaled', () => {
    expect(twigParamsFor(atHeight('mid-pine', 30), PINE_FINE_TWIGS)).toBe(PINE_FINE_TWIGS);
    expect(twigParamsFor(atHeight('mid-pine', 15), PINE_FINE_TWIGS).length).toBeLessThan(
      PINE_FINE_TWIGS.length,
    );
  });
});

function atHeight(key: SceneKey, heightCm: number): BonsaiTree {
  const t = tree(key);
  t.trunk.heightCm = heightCm;
  return t;
}

describe('the Real finish in proportion to the tree', () => {
  it('draws a 30 cm tree as the unscaled build does', () => {
    const t = atHeight('mid-juniper', 30);
    const plain = buildFoliageMesh(t, 'summer', { tufts: true });
    const real = buildRealFoliageMesh(t, 'summer', []);
    expect(Array.from(real.positions)).toEqual(Array.from(plain.positions));
    expect(twigParamsFor(atHeight('mid-maple', 30), MAPLE_FINE_TWIGS)).toBe(MAPLE_FINE_TWIGS);
  });

  it('keeps the Inked build as it is: the scale option is for tufts only', () => {
    const t = tree('young-juniper');
    const plain = buildFoliageMesh(t, 'summer');
    const scaled = buildFoliageMesh(t, 'summer', { scale: 0.25 });
    expect(plain.positions.length).toBeGreaterThan(0);
    expect(Array.from(scaled.positions)).toEqual(Array.from(plain.positions));
  });

  it('keeps the sim numbers: leaf size and count do not read the height', () => {
    expect(leafHalfSize(0.5)).toBeCloseTo((0.008 + 0.5 * 0.006) * DISPLAY_SCALE, 12);
    expect(padLeafCount(10, 0.5)).toBe(50);
  });

  it('draws each maple blade and stalk at the scale of the tree', () => {
    const full = realLeafPlacements(atHeight('mid-maple', 30), 'summer');
    const small = atHeight('mid-maple', 15);
    const k = realGrowthScale(small);
    expect(k).toBeCloseTo(Math.SQRT1_2, 12);
    const half = realLeafPlacements(small, 'summer');
    const byKey = new Map(full.map((l) => [`${String(l.pad)}:${String(l.index)}`, l]));
    const stalk = (l: LeafPlacement): number =>
      Math.hypot(l.end.x - l.base.x, l.end.y - l.base.y, l.end.z - l.base.z);
    let compared = 0;
    for (const leaf of half) {
      const big = byKey.get(`${String(leaf.pad)}:${String(leaf.index)}`);
      if (!big) continue;
      compared++;
      expect(leaf.half).toBeCloseTo(big.half * k, 12);
      expect(leaf.window).toBe(big.window);
      expect(stalk(leaf)).toBeCloseTo(stalk(big) * k, 9);
    }
    expect(compared).toBeGreaterThan(10);
  });

  it('keeps a small maple as full: more, smaller blades', () => {
    const full = realLeafPlacements(atHeight('mid-maple', 30), 'summer').length;
    const small = realLeafPlacements(atHeight('mid-maple', 15), 'summer').length;
    expect(small).toBeGreaterThan(full * 1.2);
  });

  it('draws each tuft at the scale of the tree about the same centre', () => {
    const t = tree('young-juniper');
    const branch = t.branches.find((b) => branchBearsPad(t, b));
    if (!branch) throw new Error('no pad');
    const pad = (scale: number): MeshArrays => {
      const list = new TriangleList();
      const look = getSpecies('juniper').look;
      addFoliagePad(list, t, branch, 1, { r: 90, g: 120, b: 60 }, look, true, false, scale);
      return list.build();
    };
    const first = seededRandom(foliageSeed(t, branch)).next();
    const centre = branchPoint(t, branch, PAD_START + (1 - PAD_START) * first);
    const axes = [centre.x, centre.y, centre.z];
    const full = pad(1);
    const small = pad(0.4);
    expect(small.positions).toHaveLength(full.positions.length);
    full.positions.forEach((value, i) => {
      const axis = axes[i % 3] ?? NaN;
      expect((small.positions[i] ?? NaN) - axis).toBeCloseTo((value - axis) * 0.4, 5);
    });
  });

  it('gives a seedling juniper more, smaller tufts, within the budget of a grown tree', () => {
    const seedling = tree('young-juniper');
    const grown = buildFoliageMesh(seedling, 'summer', { tufts: true });
    const small = buildRealFoliageMesh(seedling, 'summer', []);
    const perTuft = VERTICES_PER_TUFT_CARD * TUFT_CARDS * 3;
    const grownCount = grown.positions.length / perTuft;
    const smallCount = small.positions.length / perTuft;
    expect(smallCount).toBeGreaterThan(grownCount);
    expect(smallCount).toBeLessThanOrEqual(grownCount * REAL_COUNT_BOOST_MAX);
    expect(smallCount).toBeLessThanOrEqual(treeLeafBudget(seedling));
  });
});
