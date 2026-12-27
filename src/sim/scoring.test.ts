import { describe, expect, it } from 'vitest';
import { scoreBand, scoreGauss, scoreTree } from './scoring';
import { STYLE_KEYS } from './styles';
import { addBranch, createTree } from './tree';
import type { StyleKey, TreeScore } from './types';
import { createNewGameState } from './state';

const testState = createNewGameState();

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('expected a value');
  return v;
}

describe('scoreGauss', () => {
  it('is 1 at the target and exp(-0.5) one sigma away', () => {
    expect(scoreGauss(0.6, 0.6, 0.2)).toBe(1);
    expect(scoreGauss(0.8, 0.6, 0.2)).toBeCloseTo(Math.exp(-0.5), 12);
    expect(scoreGauss(0.4, 0.6, 0.2)).toBeCloseTo(Math.exp(-0.5), 12);
  });
});

describe('scoreBand', () => {
  it('is 1 inside the band, falls off linearly, and is 0 beyond the falloff', () => {
    expect(scoreBand(3, 3, 7, 4)).toBe(1);
    expect(scoreBand(5, 3, 7, 4)).toBe(1);
    expect(scoreBand(7, 3, 7, 4)).toBe(1);
    expect(scoreBand(2, 3, 7, 4)).toBeCloseTo(0.75, 12);
    expect(scoreBand(9, 3, 7, 4)).toBeCloseTo(0.5, 12);
    expect(scoreBand(11, 3, 7, 4)).toBe(0);
    expect(scoreBand(-5, 3, 7, 4)).toBe(0);
  });
});

describe('scoreTree', () => {
  it('scores a fresh cutting at the hand-computed total', () => {
    // taper 0.7 -> exp(-0.125) = 0.8825; proportion 8*10/4 = 20 -> 0;
    // 2 branches -> 0.75; angles 45/225 opposite -> 1; originY 3/8, 5/8 sd 0.125
    // -> exp(-0.175^2/0.045) = 0.5063; foliage 0.25 -> 1 - 0.05/0.3 = 0.8333.
    // Sum 3.9722 / 6 = 0.6620 -> 66.2 at vitality 100 -> floor 66.
    const t = createTree('juniper', 'cutting', 0);
    const s = scoreTree(t, testState);
    expect(s.total).toBe(66);
    const values = s.breakdown.map((c) => c.value);
    expect(values[0]).toBeCloseTo(Math.exp(-0.125), 12);
    expect(values[1]).toBe(0);
    expect(values[2]).toBeCloseTo(0.75, 12);
    expect(values[3]).toBeCloseTo(1, 12);
    expect(values[4]).toBeCloseTo(Math.exp(-(0.175 * 0.175) / 0.045), 12);
    expect(values[5]).toBeCloseTo(0.25 / 0.3, 12);
  });

  it('leaves dead wood (jin) out of the branch count and the spreads', () => {
    const live = createTree('juniper', 'cutting', 0);
    const jinned = createTree('juniper', 'cutting', 0);
    addBranch(jinned, -1, 6, 120, 5);
    must(jinned.branches[2]).dead = true;
    expect(scoreTree(jinned, testState)).toEqual(scoreTree(live, testState));
    expect(scoreTree(jinned, testState).breakdown[2]?.value).toBeCloseTo(0.75, 12); // still 2 branches
  });

  it('counts branches on every trunk, each at its height up its own trunk', () => {
    const tree = createTree('juniper', 'cutting', 0);
    tree.branches = [];
    tree.trunk.heightCm = 30;
    tree.secondaryTrunks.push({
      heightCm: 10,
      girthMm: 3,
      taper: 0.5,
      movement: [],
      originCm: 2,
      angleDeg: 0,
    });
    addBranch(tree, -1, 15, 0, 5);
    addBranch(tree, -1, 5, 180, 5, 0);
    addBranch(tree, -1, 24, 90, 5);
    addBranch(tree, -1, 8, 270, 5, 0);
    // Count 4 -> 1; angles all round -> 1; heights 0.5, 0.5, 0.8, 0.8 -> sd 0.15.
    const values = scoreTree(tree, testState).breakdown.map((c) => c.value);
    expect(values[2]).toBe(1);
    expect(values[3]).toBeCloseTo(1, 12);
    expect(values[4]).toBeCloseTo(Math.exp(-0.5), 12);
  });

  it('lists the six base criteria at weight 1 then the vitality multiplier', () => {
    const s = scoreTree(createTree('juniper', 'cutting', 0), testState);
    expect(s.breakdown.map((c) => c.label)).toEqual([
      'Trunk taper',
      'Trunk proportion',
      'Branch count',
      'Angular spread',
      'Vertical spread',
      'Foliage',
      'Vitality',
    ]);
    for (const c of s.breakdown.slice(0, 6)) {
      expect(c.weight).toBe(1);
      expect(c.isMultiplier).toBe(false);
    }
    expect(s.breakdown.at(-1)).toEqual({
      label: 'Vitality',
      value: 1,
      weight: 0,
      points: 0,
      isMultiplier: true,
    });
    const pointSum = s.breakdown.reduce((acc, c) => acc + c.points, 0);
    expect(Math.floor(pointSum)).toBe(s.total);
  });

  it('gives bunched branches 0 angular spread and spread branches near 1', () => {
    const bunched = createTree('juniper', 'cutting', 0);
    for (const b of bunched.branches) b.angle = 0;
    expect(scoreTree(bunched, testState).breakdown[3]?.value).toBeCloseTo(0, 12);

    const spread = createTree('juniper', 'cutting', 0);
    spread.branches.push({ ...must(spread.branches[0]), id: 2, angle: 135 });
    spread.branches.push({ ...must(spread.branches[0]), id: 3, angle: 315 });
    expect(scoreTree(spread, testState).breakdown[3]?.value).toBeCloseTo(1, 12);
  });

  it('scales the total by vitality', () => {
    const t = createTree('juniper', 'cutting', 0);
    t.vitality = 50;
    const s = scoreTree(t, testState);
    expect(s.total).toBe(33); // floor(66.2 / 2)
    expect(s.breakdown.at(-1)?.value).toBe(0.5);
  });

  it('adds a weighted style criterion without the parenthetical name', () => {
    const t = createTree('juniper', 'cutting', 0);
    t.targetStyle = 'windswept';
    const s = scoreTree(t, testState);
    expect(s.breakdown).toHaveLength(8);
    const style = s.breakdown[6];
    expect(style?.label).toBe('Style: Windswept');
    expect(style?.weight).toBe(1.5);
    expect(s.breakdown.at(-1)?.isMultiplier).toBe(true);
  });
});

describe('scoreTree with twigs', () => {
  /** The styles whose score reads twigs (formal_upright now reads the crown, which twigs' pads shape: #1184). */
  const READS_TWIGS: readonly StyleKey[] = ['broom', 'windswept', 'formal_upright', 'literati'];

  function twiggedPair(style: StyleKey | ''): { before: TreeScore; after: TreeScore } {
    const tree = createTree('juniper', 'cutting', 0);
    addBranch(tree, -1, 6, 120, 5);
    tree.trunk.movement.push({ y: 3, angleDeg: 30 });
    tree.targetStyle = style;
    const before = scoreTree(tree, testState);
    addBranch(tree, 0, 2, 80, 1.5);
    addBranch(tree, 0, 2.5, 10, 1.2);
    addBranch(tree, 2, 1, 300, 2);
    return { before, after: scoreTree(tree, testState) };
  }

  it.each(['', ...STYLE_KEYS.filter((k) => !READS_TWIGS.includes(k))] as const)(
    'gives the same score and breakdown with or without twigs (style %s)',
    (style) => {
      const { before, after } = twiggedPair(style);
      expect(after).toEqual(before);
    },
  );

  it.each(READS_TWIGS)('lets twigs move only the style criterion (style %s)', (style) => {
    const { before, after } = twiggedPair(style);
    const plain = (s: TreeScore) => s.breakdown.filter((c) => !c.label.startsWith('Style'));
    expect(plain(after)).toEqual(plain(before));
    expect(after.breakdown[6]?.value).not.toBe(before.breakdown[6]?.value);
  });
});
