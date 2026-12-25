import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../sim/scenarios';
import { inventoryAdd } from '../sim/inventory';
import { createNewGameState } from '../sim/state';
import { applyWire } from '../sim/training';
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

  it('renumbers the wire records of kept branches and drops those of left-out twigs', () => {
    const state = SCENARIOS['ramified-juniper'].build();
    const tree = state.trees[0];
    if (tree === undefined) throw new Error('no tree');
    const live = tree.branches.filter((b) => !b.dead);
    const kept = tree.branches.filter((b) => branchOrder(tree, b) <= 1);
    const twigOnTwig = live.find((b) => branchOrder(tree, b) === 2);
    const trunkBranch = live.find((b) => branchOrder(tree, b) === 0);
    const movedTwig = live.find((b) => branchOrder(tree, b) === 1 && kept.indexOf(b) !== b.id);
    if (twigOnTwig === undefined || trunkBranch === undefined || movedTwig === undefined) {
      throw new Error('the scenario lacks a twig on a twig, a trunk branch or a renumbered twig');
    }
    tree.wiresApplied = [];
    inventoryAdd(state.inventory, 'wire', 3);
    expect(applyWire(tree, state, twigOnTwig.id, 20)).toBe(true);
    expect(applyWire(tree, state, trunkBranch.id, 25)).toBe(true);
    expect(applyWire(tree, state, movedTwig.id, 30)).toBe(true);
    tree.clipsHistory.push({ branchId: twigOnTwig.id, day: state.day, amount: 1 });
    tree.pinchesHistory.push({ branchId: movedTwig.id, day: state.day });
    tree.stripsHistory.push(
      { branchId: movedTwig.id, day: state.day },
      { branchId: twigOnTwig.id, day: state.day },
    );

    const old = classicTree(tree);
    const trunkId = kept.indexOf(trunkBranch);
    const twigId = kept.indexOf(movedTwig);
    expect(twigId).not.toBe(movedTwig.id);
    expect(old.wiresApplied).toEqual([
      expect.objectContaining({ branchId: trunkId, bendTarget: 25 }),
      expect.objectContaining({ branchId: twigId, bendTarget: 30 }),
    ]);
    expect(old.branches[trunkId]?.wired).toBe(true);
    expect(old.branches[twigId]?.wired).toBe(true);
    const keptClips = tree.clipsHistory.filter((c) => kept.some((b) => b.id === c.branchId));
    expect(keptClips.length).toBe(tree.clipsHistory.length - 1);
    expect(old.clipsHistory.length).toBe(keptClips.length);
    expect(old.pinchesHistory).toContainEqual({ branchId: twigId, day: state.day });
    expect(old.stripsHistory).toEqual([{ branchId: twigId, day: state.day }]);
    for (const r of [
      ...old.wiresApplied,
      ...old.clipsHistory,
      ...old.prunesHistory,
      ...old.pinchesHistory,
      ...old.stripsHistory,
    ]) {
      expect(old.branches[r.branchId]).toBeDefined();
    }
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
