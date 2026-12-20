import { describe, expect, it } from 'vitest';
import { DISPLAY_SCALE } from '../sim/geometry';
import { addBranch, createTree } from '../sim/tree';
import type { BonsaiTree } from '../sim/types';
import { TWIG_RADIUS_FRACTION, branchBaseRadius, branchRadiusAt } from './treeMesh';

/** A trunk branch with a twig on it, a twig on that and a twig on that, each as thick as the first by girth. */
function orderedTree(): { tree: BonsaiTree; ids: number[] } {
  const tree = createTree('juniper', 'seed', 2);
  tree.trunk.heightCm = 30;
  const ids = [addBranch(tree, -1, 15, 0, 40)];
  for (let order = 1; order <= 3; order++) {
    ids.push(addBranch(tree, ids[order - 1] ?? -1, 10, 30, 40));
  }
  for (const b of tree.branches) b.girth = 12;
  return { tree, ids };
}

describe('twig thickness by order', () => {
  it('draws a trunk branch at its own girth', () => {
    const { tree, ids } = orderedTree();
    const branch = tree.branches[ids[0] ?? 0];
    if (!branch) throw new Error('no branch');
    expect(branchBaseRadius(tree, branch)).toBeCloseTo((12 / 1000) * DISPLAY_SCALE, 9);
  });

  it('makes each order thinner than its parent where they join', () => {
    const { tree, ids } = orderedTree();
    const bases = ids.map((id) => {
      const b = tree.branches[id];
      if (!b) throw new Error('no branch');
      return branchBaseRadius(tree, b);
    });
    for (let order = 1; order < bases.length; order++) {
      const parent = tree.branches[ids[order - 1] ?? 0];
      const twig = tree.branches[ids[order] ?? 0];
      if (!parent || !twig) throw new Error('no branch');
      const s = twig.originY / parent.length;
      const parentHere = branchRadiusAt(parent, s, bases[order - 1]);
      expect(bases[order]).toBeCloseTo(TWIG_RADIUS_FRACTION * parentHere, 9);
      expect(bases[order]).toBeLessThan(parentHere);
    }
  });

  it('never thickens a twig that is already finer than the cap', () => {
    const { tree, ids } = orderedTree();
    const twig = tree.branches[ids[1] ?? 0];
    if (!twig) throw new Error('no twig');
    twig.girth = 1;
    expect(branchBaseRadius(tree, twig)).toBeCloseTo((1 / 1000) * DISPLAY_SCALE, 9);
  });
});
