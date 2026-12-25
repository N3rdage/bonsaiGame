import { describe, expect, it } from 'vitest';
import { branchFrameAt } from '../sim/geometry';
import { SCENARIOS } from '../sim/scenarios';
import type { Season } from '../sim/seasons';
import { addBranch, branchBearsPad, createTree, markDirty } from '../sim/tree';
import type { BonsaiTree, Vec3 } from '../sim/types';
import {
  FINE_TWIGS,
  MAPLE_FINE_TWIGS,
  buildFineTwigMesh,
  buildSeasonTwigMesh,
  fineTwigSegments,
  twigParamsFor,
  type TwigSegment,
} from './fineTwigs';
import { realDetailScale, realGrowthScale } from './realScale';
import { LEAF_SPREAD } from './foliageMesh';
import { realSpeciesBark } from './treeMesh';

function ramified(key: 'ramified-maple' | 'ramified-juniper'): BonsaiTree {
  const tree = SCENARIOS[key].build().trees[0];
  if (!tree) throw new Error('no tree');
  return tree;
}

/** Whether a twig starts `sink` of its base radii back inside the joint at `at`, on its own line. */
const sunkAt = (s: TwigSegment, at: Vec3): boolean => {
  const d = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const back = MAPLE_FINE_TWIGS.sink * s.r0;
  return (
    Math.abs(d(s.from, at) - back) < 1e-9 && Math.abs(d(s.from, s.to) - back - d(at, s.to)) < 1e-9
  );
};

describe('fine twigs', () => {
  const maple = ramified('ramified-maple');
  const p = MAPLE_FINE_TWIGS;
  const perPad = p.perPad * (2 ** (p.forks + 1) - 1);

  it('draws the same twigs twice', () => {
    const bark = realSpeciesBark('maple').branch;
    const a = buildFineTwigMesh(maple, p, bark, true);
    const b = buildFineTwigMesh(ramified('ramified-maple'), p, bark, true);
    expect(a.positions.length).toBeGreaterThan(0);
    expect(Array.from(b.positions)).toEqual(Array.from(a.positions));
    expect(Array.from(b.colors)).toEqual(Array.from(a.colors));
  });

  it('grows a spray only from a branch that bears a pad, inside where its leaves sit', () => {
    const pads = maple.branches.filter((b) => !b.dead && branchBearsPad(maple, b));
    const bare = maple.branches.filter((b) => !branchBearsPad(maple, b));
    expect(pads.length).toBeGreaterThan(0);
    expect(bare.length).toBeGreaterThan(0);
    const segments = fineTwigSegments(maple, p);
    expect(segments).toHaveLength(pads.length * perPad);
    // Each spray's first twigs start on its own pad's branch, the last at its tip.
    const spray = perPad / p.perPad;
    pads.forEach((branch, i) => {
      const firsts = segments.slice(i * perPad, (i + 1) * perPad).filter((_, k) => k % spray === 0);
      expect(firsts).toHaveLength(p.perPad);
      const tipTwig = firsts.at(-1);
      if (!tipTwig) throw new Error('no tip twig');
      expect(sunkAt(tipTwig, branchFrameAt(maple, branch, 1).pos)).toBe(true);
      for (const s of firsts) {
        expect(Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y, s.to.z - s.from.z)).toBeLessThan(
          LEAF_SPREAD,
        );
      }
    });
  });

  it('draws none on a tree with no branch at all or only jin, and some on a low live branch', () => {
    const tree = createTree('maple', 'seed', 1);
    tree.trunk.heightCm = 20;
    markDirty(tree);
    expect(fineTwigSegments(tree, p)).toEqual([]);
    addBranch(tree, -1, 2, 0, 6);
    const branch = tree.branches[0];
    if (!branch) throw new Error('no branch');
    expect(branchBearsPad(tree, branch)).toBe(true);
    expect(fineTwigSegments(tree, p).length).toBeGreaterThan(0);
    // Jin carries no foliage, so it bears no pad.
    branch.dead = true;
    expect(tree.branches.some((b) => branchBearsPad(tree, b))).toBe(false);
    expect(fineTwigSegments(tree, p)).toEqual([]);
  });

  it('makes each fork thinner and shorter than the twig it grows from', () => {
    const segments = fineTwigSegments(maple, p).slice(0, perPad);
    for (const s of segments) {
      expect(s.r1).toBeLessThanOrEqual(s.r0);
      expect(s.r1).toBeGreaterThanOrEqual(p.minRadius);
    }
    // Depth first: a twig, its first fork, that fork's first fork (a tip).
    const [first, fork, last] = segments;
    if (!first || !fork || !last) throw new Error('no twigs');
    expect(sunkAt(fork, first.to)).toBe(true);
    expect(fork.r0).toBe(first.r1);
    const len = (s: typeof first): number =>
      Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y, s.to.z - s.from.z);
    expect(len(fork)).toBeLessThan(len(first));
    expect([first.tip, fork.tip, last.tip]).toEqual([false, false, true]);
  });

  it('draws the maple twigs with buds in winter and hides them in leaf', () => {
    const triangles = (season: Season): number =>
      buildSeasonTwigMesh(maple, season).positions.length / 9;
    const segments = fineTwigSegments(maple, p);
    const tips = segments.filter((s) => s.tip).length;
    const ring = p.ringSegments;
    expect(triangles('winter')).toBe(segments.length * 2 * ring + tips * 3 * ring);
    for (const season of ['spring', 'summer', 'autumn'] as const) expect(triangles(season)).toBe(0);
  });

  it("shortens a small tree's sprays by its growth scale and keeps their twigs and forks", () => {
    const young = SCENARIOS['young-maple'].build().trees[0];
    if (!young) throw new Error('no tree');
    const k = realGrowthScale(young);
    const sized = twigParamsFor(young, p);
    expect(sized.length).toBeCloseTo(p.length * k, 12);
    expect(sized.perPad).toBe(p.perPad);
    expect(sized.forks).toBe(p.forks);
    expect(sized.minRadius).toBeCloseTo(p.minRadius * realDetailScale(k), 12);
    expect(sized.bud?.length).toBeCloseTo((p.bud?.length ?? 0) * realDetailScale(k), 12);
    expect(sized.minRadius).toBeGreaterThanOrEqual(p.minRadius * 0.5);
  });

  it('is the maple and the pine: the juniper draws none', () => {
    expect(Object.keys(FINE_TWIGS)).toEqual(['maple', 'pine']);
    expect(buildSeasonTwigMesh(ramified('ramified-juniper'), 'winter').positions.length).toBe(0);
  });
});
