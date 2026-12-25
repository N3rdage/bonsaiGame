/**
 * The viewer's two looks at one tree, for comparing them. The new look draws
 * the tree as it is: twigs on twigs, each pad with its own foliage. The old
 * look is the tree before ramification and per-pad foliage: trunk branches and
 * their twigs only, every pad (and the trunk tip) holding the tree's one
 * average foliage. Pure: no three.js or DOM import, and the tree is never
 * mutated, so the old look is view-only.
 */

import { branchOrder, foliageDensity, foliagePads } from '../sim/tree';
import type { BonsaiTree, Branch } from '../sim/types';

export type ViewerLook = 'new' | 'old';

/** The deepest branch order the old look keeps: trunk branches and their twigs; twigs on twigs are left out. */
export const CLASSIC_MAX_BRANCH_ORDER = 1;

/** A deep copy of `tree` as the old look draws it. */
export function classicTree(tree: BonsaiTree): BonsaiTree {
  const kept = tree.branches.filter((b) => branchOrder(tree, b) <= CLASSIC_MAX_BRANCH_ORDER);
  const newId = new Map(kept.map((b, i) => [b.id, i]));
  const copy = structuredClone(tree);
  copy.branches = kept.map((b): Branch => {
    const parentId = newId.get(b.parentId);
    return { ...structuredClone(b), id: newId.get(b.id) ?? 0, parentId: parentId ?? -1 };
  });
  copy.wiresApplied = remapRecords(copy.wiresApplied, newId);
  copy.clipsHistory = remapRecords(copy.clipsHistory, newId);
  copy.prunesHistory = remapRecords(copy.prunesHistory, newId);
  copy.pinchesHistory = remapRecords(copy.pinchesHistory, newId);
  copy.stripsHistory = remapRecords(copy.stripsHistory, newId);
  const density = foliageDensity(tree);
  copy.trunk.foliage = density;
  for (const b of copy.branches) b.foliage = density;
  return copy;
}

/** The per-branch records of the kept branches, renumbered to their new ids; those of left-out branches are dropped. */
function remapRecords<R extends { branchId: number }>(
  records: R[],
  newId: Map<number, number>,
): R[] {
  return records.flatMap((r) => {
    const id = newId.get(r.branchId);
    return id === undefined ? [] : [{ ...r, branchId: id }];
  });
}

/** Whether the two looks differ for `tree`: it has twigs on twigs, or its pads' foliage is uneven. */
export function looksDiffer(tree: BonsaiTree): boolean {
  if (tree.branches.some((b) => branchOrder(tree, b) > CLASSIC_MAX_BRANCH_ORDER)) return true;
  const pads = foliagePads(tree);
  return pads.some((p) => p.foliage !== pads[0]?.foliage);
}
