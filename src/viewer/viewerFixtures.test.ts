import { describe, expect, it } from 'vitest';
import { trunkFrames } from '../sim/geometry';
import { REPOT_COOLDOWN_DAYS } from '../sim/growth';
import { SEASONS, seasonForDay, type Season } from '../sim/seasons';
import { createNewGameState } from '../sim/state';
import { branchCarriesFoliage, foliageDensity, markDirty } from '../sim/tree';
import type { BonsaiTree } from '../sim/types';
import { darccos } from '../sim/vec3';
import { buildFoliageMesh } from './foliageMesh';
import { buildTreeMesh } from './treeMesh';
import {
  FANCY_REPOT_DAY,
  MAPLE_BRANCHES,
  MAPLE_HEIGHT_CM,
  PINE_BRANCHES,
  ROCK_FIXTURE_ROCK,
  PINE_HEIGHT_CM,
  TWIGS_PER_BRANCH,
  TWIG_GROWN_CM,
  VIEWER_FIXTURES,
  WIRED_BEND_DEG,
  WIRED_BRANCH_ID,
  isViewerFixtureKey,
} from './viewerFixtures';

const vertices = (key: keyof typeof VIEWER_FIXTURES): number =>
  buildTreeMesh(VIEWER_FIXTURES[key]().tree).positions.length / 3;

describe('viewer fixtures', () => {
  it('recognises only the fixture keys', () => {
    expect(isViewerFixtureKey('cutting')).toBe(true);
    expect(isViewerFixtureKey('bent')).toBe(true);
    expect(isViewerFixtureKey('cascade')).toBe(true);
    expect(isViewerFixtureKey('maple')).toBe(true);
    expect(isViewerFixtureKey('twigs')).toBe(true);
    expect(isViewerFixtureKey('pine')).toBe(true);
    expect(isViewerFixtureKey('wired')).toBe(true);
    expect(isViewerFixtureKey('fancy')).toBe(true);
    expect(isViewerFixtureKey('twin')).toBe(true);
    expect(isViewerFixtureKey('forest')).toBe(true);
    expect(isViewerFixtureKey('rock')).toBe(true);
    expect(isViewerFixtureKey('starter')).toBe(false);
    expect(isViewerFixtureKey('toString')).toBe(false);
    expect(isViewerFixtureKey(null)).toBe(false);
  });

  it('cutting is a fresh, unwired juniper cutting', () => {
    const tree = VIEWER_FIXTURES.cutting().tree;
    expect(tree.speciesKey).toBe('juniper');
    expect(tree.trunk.heightCm).toBe(8);
    expect(tree.trunk.movement).toEqual([]);
    expect(tree.branches).toHaveLength(2);
    // 8 trunk segments x 10 x 2 + 2 branches x 6 x 6 x 2 = 304 triangles (e2e pins this too).
    expect(vertices('cutting')).toBe(912);
  });

  it('bent is the starter with two -135 degree trunk bends, leaning into the (-x, -y) quadrant', () => {
    const tree = VIEWER_FIXTURES.bent().tree;
    expect(tree.trunk.heightCm).toBe(25);
    expect(tree.trunk.girthMm).toBe(18);
    expect(tree.branches).toHaveLength(4);
    expect(tree.trunk.movement).toEqual([
      { y: 5, angleDeg: -135 },
      { y: 12, angleDeg: -135 },
    ]);
    const tip = trunkFrames(tree).at(-1);
    expect(darccos(tip?.tangent.z ?? 1)).toBeCloseTo(40, 9);
    expect(tip?.pos.x ?? 0).toBeLessThan(0);
    expect(tip?.pos.y ?? 0).toBeLessThan(0);
    // Same topology as the starter: 688 triangles.
    expect(vertices('bent')).toBe(2064);
  });

  it('cascade carries the trunk past horizontal so the tip descends below the soil line', () => {
    const tree = VIEWER_FIXTURES.cascade().tree;
    expect(tree.trunk.heightCm).toBe(30);
    expect(tree.trunk.movement.map((m) => m.y)).toEqual([0, 2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20]);
    expect(tree.trunk.movement.every((m) => m.angleDeg === -135)).toBe(true);
    const frames = trunkFrames(tree);
    const tip = frames.at(-1);
    // 9 events x 20 degrees = 180: the tangent points straight down.
    expect(tip?.tangent.z ?? 0).toBeCloseTo(-1, 9);
    // The last 10 cm (0.4 units) hang below the soil line.
    expect(tip?.pos.z ?? 0).toBeLessThan(-0.3);
    // Inside the default framing: target z 0.6, distance 2.5, fov 60 sees about 1.44 above and below.
    for (const f of frames) expect(Math.abs(f.pos.z - 0.6)).toBeLessThan(1.2);
    // Inside the portrait phone frame (about 0.65 units either side at yaw 45):
    // the 0.57-unit sweep along (-1,-1) is 0.40 per axis.
    for (const f of frames) {
      expect(Math.abs(f.pos.x)).toBeLessThan(0.46);
      expect(Math.abs(f.pos.y)).toBeLessThan(0.46);
    }
    // 30 cm -> arc 1.2 -> 24 segments: 24 x 10 x 2 + 4 x 72 = 768 triangles.
    expect(vertices('cascade')).toBe(2304);
  });

  it('maple is a young seed-grown maple with three branches above the foliage gate', () => {
    const tree = VIEWER_FIXTURES.maple().tree;
    expect(tree.speciesKey).toBe('maple');
    expect(tree.origin).toBe('seed');
    expect(tree.trunk.heightCm).toBe(MAPLE_HEIGHT_CM);
    expect(foliageDensity(tree)).toBe(0.5);
    expect(tree.branches.map((b) => b.originY)).toEqual(MAPLE_BRANCHES.map(([y]) => y));
    expect(tree.branches.every((b) => branchCarriesFoliage(tree, b))).toBe(true);
    // 20 cm -> arc 0.8 -> 16 segments: 16 x 10 x 2 + 3 x 72 = 536 triangles.
    expect(vertices('maple')).toBe(1608);
  });

  it('twigs is the maple with three twigs sprouted on each branch, all carrying foliage', () => {
    const tree = VIEWER_FIXTURES.twigs().tree;
    expect(tree.branches.filter((b) => b.parentId === -1)).toHaveLength(MAPLE_BRANCHES.length);
    MAPLE_BRANCHES.forEach((_, id) => {
      expect(tree.branches.filter((b) => b.parentId === id)).toHaveLength(TWIGS_PER_BRANCH);
    });
    expect(tree.branches.every((b) => branchCarriesFoliage(tree, b))).toBe(true);
    expect(tree.branches.filter((b) => b.parentId >= 0).map((b) => b.length)).toEqual(
      Array<number>(MAPLE_BRANCHES.length * TWIGS_PER_BRANCH).fill(TWIG_GROWN_CM),
    );
  });

  it('pine is a young seed-grown pine with three branches above the foliage gate', () => {
    const tree = VIEWER_FIXTURES.pine().tree;
    expect(tree.speciesKey).toBe('pine');
    expect(tree.origin).toBe('seed');
    expect(tree.trunk.heightCm).toBe(PINE_HEIGHT_CM);
    expect(tree.trunk.girthMm).toBe(10);
    expect(foliageDensity(tree)).toBe(0.5);
    expect(tree.branches.map((b) => [b.originY, b.angle])).toEqual(
      PINE_BRANCHES.map(([y, angle]) => [y, angle]),
    );
    expect(tree.branches.every((b) => branchCarriesFoliage(tree, b))).toBe(true);
    // 18 cm -> arc 0.72 -> 14 segments: 14 x 10 x 2 + 3 x 72 = 496 triangles.
    expect(vertices('pine')).toBe(1488);
  });

  it('wired is the starter with its 210-degree branch wired to a 40-degree bend', () => {
    // The fixture throws if applyWire refuses, so getting a tree means it returned true.
    const tree = VIEWER_FIXTURES.wired().tree;
    const branch = tree.branches[WIRED_BRANCH_ID];
    expect(branch?.angle).toBe(210);
    expect(branch?.wired).toBe(true);
    expect(branch?.bend).toBe(WIRED_BEND_DEG);
    expect(tree.branches.filter((b) => b.wired)).toHaveLength(1);
    expect(tree.wiresApplied).toHaveLength(1);
    // The bend sweeps the tip from 210 round to 250 degrees, toward the camera
    // side of the default yaw-45 view (world (+1, -1)).
    expect(WIRED_BEND_DEG).toBe(40);
    // 2064 bark + coil 178 bands x 36 = 6408 + anchor 16 bands x 36 = 576 (treeMesh.test.ts).
    expect(vertices('wired')).toBe(9048);
  });

  it('fancy is the starter repotted into a bought fancy pot on the first day it can be', () => {
    expect(FANCY_REPOT_DAY).toBe(113);
    expect(seasonForDay(FANCY_REPOT_DAY)).toBe('spring');
    expect(FANCY_REPOT_DAY).toBeGreaterThanOrEqual(REPOT_COOLDOWN_DAYS);
    // The fixture throws if the purchase or the repot is refused.
    const { tree, pot } = VIEWER_FIXTURES.fancy();
    expect(pot.tier).toBe(1);
    expect(pot.shape).toBe('round');
    expect(tree.repotsHistory).toEqual([{ day: 113, toTier: 1, toShape: 'round', soilTier: 0 }]);
    // Same tree as the starter: 688 triangles.
    expect(vertices('fancy')).toBe(2064);
  });
});

// The e2e suite pins the same counts through window.__bonsai.viewer.foliageVertices.
describe('viewer fixture foliage', () => {
  const foliage = (tree: BonsaiTree, season: Season): number =>
    buildFoliageMesh(tree, season).positions.length / 3;

  it('the starter juniper (four branches above the gate, density 0.5) leafs out in every season', () => {
    const tree = createNewGameState().trees[0];
    if (!tree) throw new Error('no starter');
    expect(foliageDensity(tree)).toBe(0.5);
    // 4 branches of 12, 11, 10 and 9 cm at 5 leaves per cm, 12 vertices a leaf.
    for (const season of SEASONS) expect(foliage(tree, season)).toBe(2520);
  });

  it('maple is bare in winter and carries 3 pads of 4 broad leaves per cm in autumn', () => {
    expect(foliage(VIEWER_FIXTURES.maple().tree, 'winter')).toBe(0);
    // Branches of 9, 8 and 6 cm: floor(5 x 0.8) = 4 leaves per cm.
    expect(foliage(VIEWER_FIXTURES.maple().tree, 'autumn')).toBe((36 + 32 + 24) * 12);
    expect(foliage(VIEWER_FIXTURES.maple().tree, 'autumn')).toBe(1104);
  });

  it('pine keeps 3 pads of 8 needle tufts per cm in every season', () => {
    // Branches of 8, 7 and 5 cm at 5 x 1.6 leaves per cm.
    for (const season of SEASONS) expect(foliage(VIEWER_FIXTURES.pine().tree, season)).toBe(1920);
  });

  it('cutting, bent and cascade foliage counts', () => {
    // Cutting: 2 short branches (3 and 5 of 8 cm up the trunk), density 0.25, 20 leaves in all.
    expect(foliage(VIEWER_FIXTURES.cutting().tree, 'spring')).toBe(240);
    expect(foliage(VIEWER_FIXTURES.bent().tree, 'spring')).toBe(2520);
    // Cascade: at 30 cm the 8 cm branch sits at 0.27 of the trunk, low, and still leafs.
    expect(foliage(VIEWER_FIXTURES.cascade().tree, 'spring')).toBe((55 + 50 + 45 + 60) * 12);
  });

  it('wired and fancy keep the starter foliage (wire and pot add no leaves)', () => {
    expect(foliage(VIEWER_FIXTURES.wired().tree, 'spring')).toBe(2520);
    expect(foliage(VIEWER_FIXTURES.fancy().tree, 'spring')).toBe(2520);
  });

  it('twin is a juniper with a second, thinner trunk and branches on both', () => {
    const tree = VIEWER_FIXTURES.twin().tree;
    expect(tree.speciesKey).toBe('juniper');
    expect(tree.secondaryTrunks).toHaveLength(1);
    const second = tree.secondaryTrunks[0];
    expect(second?.heightCm).toBeCloseTo(tree.trunk.heightCm * 0.7, 9);
    expect(second?.girthMm).toBeLessThan(tree.trunk.girthMm);
    expect(tree.branches.slice(-3).map((b) => b.trunkId)).toEqual([-1, 0, 0]);
  });

  it('twin draws more than the same tree without its second trunk', () => {
    const tree = VIEWER_FIXTURES.twin().tree;
    const single = VIEWER_FIXTURES.twin().tree;
    single.secondaryTrunks.length = 0;
    for (const b of single.branches) b.trunkId = -1;
    markDirty(single);
    const count = (t: BonsaiTree): number => buildTreeMesh(t).positions.length / 3;
    expect(count(tree)).toBeGreaterThan(count(single));
  });

  it('rock is a juniper over a rock with three to five roots, a fair part exposed', () => {
    const tree = VIEWER_FIXTURES.rock().tree;
    expect(tree.speciesKey).toBe('juniper');
    expect(tree.rock).toEqual(ROCK_FIXTURE_ROCK);
    expect(tree.roots.length).toBeGreaterThanOrEqual(3);
    expect(tree.roots.length).toBeLessThanOrEqual(5);
    const exposed = tree.roots.reduce((n, r) => n + r.exposedCm, 0);
    const length = tree.roots.reduce((n, r) => n + r.lengthCm, 0);
    expect(exposed / length).toBeGreaterThan(0.4);
    expect(exposed / length).toBeLessThan(1);
    for (const r of tree.roots) expect(r.exposedCm).toBeLessThanOrEqual(r.lengthCm);
  });

  it('draws a tree with no secondaries exactly as its main trunk alone', () => {
    const tree = VIEWER_FIXTURES.maple().tree;
    const frames = trunkFrames(tree);
    // Trunk rings (10 segments x 2 triangles x 3) per band, then 72 triangles per branch.
    const trunkVertices = (frames.length - 1) * 10 * 6;
    expect(vertices('maple')).toBe(trunkVertices + tree.branches.length * 72 * 3);
  });
});
