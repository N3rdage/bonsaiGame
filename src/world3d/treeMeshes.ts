/**
 * A tree's meshes for the 3D world, as pure data: the tree viewer's own
 * builders (src/viewer: the pot, the trunk and branches, the foliage) bring
 * the shape, and `worldMeshData` puts their arrays in the world's frame and
 * scale for Babylon. There is no second tree model: a tree is the same
 * triangles here as in the viewer, but that a room draws a young tree's leaves
 * at full size (`ROOM_FOLIAGE`).
 */

import { DISPLAY_SCALE } from '../sim/geometry';
import type { PotView } from '../sim/pots';
import type { Season } from '../sim/seasons';
import type { BonsaiTree } from '../sim/types';
import { buildFoliageMesh } from '../viewer/foliageMesh';
import { forestMesh } from '../viewer/forest';
import type { MeshArrays } from '../viewer/meshArrays';
import { buildPotGeometry } from '../viewer/potGeometry';
import { buildRockMesh } from '../viewer/rockMesh';
import { bothWindings } from '../viewer/toon';
import { buildDeadWoodMesh, buildTreeMesh } from '../viewer/treeMesh';

/**
 * How much bigger than its real size every bonsai is drawn in the 3D world, tree
 * and pot together, about the feet. Sizes in 3D are feel: the bonsai are meant to
 * read well beside the player and the furniture, not to scale (compare
 * `AVATAR_SCALE` in character.ts). Only the drawing changes; the tree's own
 * numbers (`heightCm`, the trunk, the pot) are the simulation's and stay real.
 */
export const BONSAI_SCALE = 1.3;

/**
 * A room draws every tree's leaves at full size, whatever its height. A tree in
 * a room is read at a distance, where a seedling's leaves drawn in proportion
 * to it read as a dark clump; the viewer frames the tree, so it draws them in
 * proportion. The shape still comes from the viewer's own builder.
 */
export const ROOM_FOLIAGE = { scale: 1 } as const;

/** A mesh in Babylon's frame (y up) and metres, ready for `VertexData`. */
export interface WorldMeshData {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** RGBA, alpha 1; sRGB as the palette gives it. */
  readonly colors: Float32Array;
  /** Each triangle in both windings, so it draws from both sides with its normal as built (as the viewer does). */
  readonly indices: Uint32Array;
}

/**
 * The viewer's arrays (display units, z up, `DISPLAY_SCALE` of them to the
 * metre, soil at z 0) in Babylon's: metres, y up, raised by `lift` display
 * units, then scaled by `scale` about the origin. The viewer is right-handed and Babylon left-handed, so swapping y and
 * z (a reflection) keeps the tree looking as it does there, not mirrored.
 */
export function worldMeshData(
  { positions, normals, colors }: MeshArrays,
  lift = 0,
  scale = 1,
): WorldMeshData {
  const unit = scale / DISPLAY_SCALE;
  const count = positions.length / 3;
  const world = new Float32Array(positions.length);
  const worldNormals = new Float32Array(normals.length);
  const rgba = new Float32Array(count * 4);
  for (let v = 0; v < count; v += 1) {
    const [x = 0, y = 0, z = 0] = positions.subarray(v * 3, v * 3 + 3);
    world.set([x * unit, (z + lift) * unit, y * unit], v * 3);
    const [nx = 0, ny = 0, nz = 0] = normals.subarray(v * 3, v * 3 + 3);
    worldNormals.set([nx, nz, ny], v * 3);
    rgba.set([...colors.subarray(v * 3, v * 3 + 3), 1], v * 4);
  }
  return {
    positions: world,
    normals: worldNormals,
    colors: rgba,
    indices: bothWindings(count),
  };
}

export type TreePart = 'pot' | 'rock' | 'trunk' | 'deadwood' | 'foliage';

/** The lowest z of a mesh, display units; 0 for an empty one. */
function lowestZ({ positions }: MeshArrays): number {
  let low = Infinity;
  for (let i = 2; i < positions.length; i += 3) low = Math.min(low, positions[i] ?? 0);
  return Number.isFinite(low) ? low : 0;
}

/**
 * The parts a tree is drawn in, each its viewer mesh; the rock is its own
 * part (grey, not bark, and absent from a tree in the soil) while the roots
 * are in the trunk's mesh, so a rock adds one mesh; dead wood is left out
 * when there is none, and foliage when the species is bare in `season`. The viewer puts the soil at z 0 with the pot
 * below it, so every part is lifted by the depth of the pot (feet included):
 * the lowest point of the pot is y 0, the surface it stands on, and the tree
 * stays in its pot. `mates` are the other trees in the same pot: the pot is
 * built once and every tree's trunk, dead wood and foliage stand at its
 * `potPosCm` (src/viewer/forest.ts). The whole tree is then drawn `BONSAI_SCALE` times larger
 * about that point, so its feet stay on the surface.
 */
export function treeMeshData(
  tree: BonsaiTree,
  potView: Pick<PotView, 'tier' | 'shape'>,
  season: Season,
  mates: readonly BonsaiTree[] = [],
): { readonly part: TreePart; readonly data: WorldMeshData }[] {
  const pot = buildPotGeometry(potView.tier, potView.shape);
  const lift = -lowestZ(pot);
  const parts: [TreePart, MeshArrays][] = [
    ['pot', pot],
    ['rock', forestMesh(tree, mates, buildRockMesh)],
    ['trunk', forestMesh(tree, mates, (t) => buildTreeMesh(t))],
    ['deadwood', forestMesh(tree, mates, buildDeadWoodMesh)],
    ['foliage', forestMesh(tree, mates, (t) => buildFoliageMesh(t, season, ROOM_FOLIAGE))],
  ];
  return parts
    .filter(([, arrays]) => arrays.positions.length > 0)
    .map(([part, arrays]) => ({ part, data: worldMeshData(arrays, lift, BONSAI_SCALE) }));
}
