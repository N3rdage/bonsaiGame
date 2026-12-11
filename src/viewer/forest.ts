/**
 * Several trees in one pot, as pure data. A tree's `potPosCm` is where its
 * trunk stands in the pot, in cm from the pot's centre: x runs across the pot's
 * long axis (the axis `POT_DIMENSIONS.aspect` shortens the other way from), y
 * runs front to back across its short axis. These are the viewer's own x and y
 * (z up), so a tree's mesh is moved by exactly `potPosCm` in display units, and
 * a tree alone, at (0, 0), is not moved at all. Real units stay in the data;
 * the display scale is applied here, in the drawing.
 */

import { DISPLAY_SCALE } from '../sim/geometry';
import type { BonsaiTree, GameState } from '../sim/types';
import type { MeshArrays } from './meshArrays';

/** The trees that stand in the same pot as `tree`, not counting it, in the state's order. */
export function matesOf(state: Pick<GameState, 'trees'>, tree: BonsaiTree): BonsaiTree[] {
  return state.trees.filter((t) => t !== tree && t.potId === tree.potId);
}

/** A tree's offset from the pot's centre in display units. */
export function potOffset(tree: Pick<BonsaiTree, 'potPosCm'>): { x: number; y: number } {
  const scale = DISPLAY_SCALE / 100;
  return { x: tree.potPosCm.x * scale, y: tree.potPosCm.y * scale };
}

/**
 * Where `other` stands as seen from `shown`, in display units: the viewer keeps
 * the tree it shows at its origin, so the pot (`other` at the pot's centre,
 * potPosCm 0, 0) and every other tree in it sit at this offset.
 */
export function offsetFrom(
  shown: Pick<BonsaiTree, 'potPosCm'>,
  other: Pick<BonsaiTree, 'potPosCm'> = { potPosCm: { x: 0, y: 0 } },
): { x: number; y: number } {
  const a = potOffset(shown);
  const b = potOffset(other);
  return { x: b.x - a.x, y: b.y - a.y };
}

/** `arrays` moved by (`dx`, `dy`) display units; the same arrays, untouched, when there is no move. */
export function translateMesh(arrays: MeshArrays, dx: number, dy: number): MeshArrays {
  if (dx === 0 && dy === 0) return arrays;
  const positions = new Float32Array(arrays.positions);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (positions[i] ?? 0) + dx;
    positions[i + 1] = (positions[i + 1] ?? 0) + dy;
  }
  return { ...arrays, positions };
}

/** One mesh of all of `parts`. A single part is returned as it is. */
export function mergeMeshes(parts: readonly MeshArrays[]): MeshArrays {
  const [first] = parts;
  if (parts.length === 1 && first) return first;
  const join = (pick: (m: MeshArrays) => Float32Array): Float32Array => {
    const out = new Float32Array(parts.reduce((n, m) => n + pick(m).length, 0));
    let at = 0;
    for (const m of parts) {
      out.set(pick(m), at);
      at += pick(m).length;
    }
    return out;
  };
  return {
    positions: join((m) => m.positions),
    normals: join((m) => m.normals),
    colors: join((m) => m.colors),
    uvs: join((m) => m.uvs),
  };
}

/**
 * `build` run on `tree` and each of `mates`, every result at its tree's place
 * in the pot, as one mesh. With `centre`, places are measured from that tree
 * rather than from the pot's centre: the viewer keeps the tree it shows at
 * its origin, where its hotspots and camera are, and moves the pot instead.
 */
export function forestMesh(
  tree: BonsaiTree,
  mates: readonly BonsaiTree[],
  build: (t: BonsaiTree) => MeshArrays,
  centre?: Pick<BonsaiTree, 'potPosCm'>,
): MeshArrays {
  return mergeMeshes(
    [tree, ...mates].map((t) => {
      const { x, y } = centre ? offsetFrom(centre, t) : potOffset(t);
      return translateMesh(build(t), x, y);
    }),
  );
}
