import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../sim/scenarios';
import { createNewGameState } from '../sim/state';
import { branchBearsPad, branchOrder, foliageDensity, foliagePads } from '../sim/tree';
import type { BonsaiTree } from '../sim/types';
import { classicTree, looksDiffer } from './classicLook';

function ramified(): BonsaiTree {
  const tree = SCENARIOS['ramified-juniper'].build().trees[0];
  if (tree === undefined) throw new Error('no tree');
  return tree;
}

describe('classicTree', () => {
  it('drops every branch of order 2 or more and keeps the rest, ids matching positions', () => {
    const tree = ramified();
    const old = classicTree(tree);
    const kept = tree.branches.filter((b) => branchOrder(tree, b) <= 1);
    expect(old.branches.length).toBe(kept.length);
    expect(old.branches.length).toBeLessThan(tree.branches.length);
    old.branches.forEach((b, i) => {
      expect(b.id).toBe(i);
      expect(branchOrder(old, b)).toBeLessThanOrEqual(1);
      expect(b.length).toBe(kept[i]?.length);
    });
  });

  it('gives every pad and the trunk tip the input tree average foliage', () => {
    const tree = ramified();
    const average = foliageDensity(tree);
    const old = classicTree(tree);
    expect(old.trunk.foliage).toBe(average);
    const pads = old.branches.filter((b) => branchBearsPad(old, b));
    expect(pads.length).toBeGreaterThan(0);
    for (const pad of pads) expect(pad.foliage).toBe(average);
    expect(foliageDensity(old)).toBe(average);
  });

  it('leaves the input tree unchanged', () => {
    const tree = ramified();
    const before = structuredClone(tree);
    const old = classicTree(tree);
    expect(tree).toEqual(before);
    expect(old).not.toBe(tree);
    expect(old.branches[0]).not.toBe(tree.branches[0]);
  });
});

describe('looksDiffer', () => {
  it('is true for the ramified tree and false for a young one', () => {
    expect(looksDiffer(ramified())).toBe(true);
    const young = createNewGameState().trees[0];
    if (young === undefined) throw new Error('no tree');
    expect(looksDiffer(young)).toBe(false);
  });

  it('is true for uneven pads with no twigs on twigs, and false once they are equal', () => {
    const tree = classicTree(ramified());
    const pads = foliagePads(tree);
    for (const pad of pads) pad.foliage = 0.5;
    expect(looksDiffer(tree)).toBe(false);
    const first = pads[0];
    if (first === undefined) throw new Error('no pad');
    first.foliage = 0.2;
    expect(looksDiffer(tree)).toBe(true);
  });
});
