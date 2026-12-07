/**
 * Foliage pads as flat textured triangle-list arrays. Pure: no three.js
 * import, so it is unit-tested in Node.
 *
 * Every foliage-bearing branch without twigs, and every twig of a
 * foliage-bearing branch, carries a pad of leaves along its outer half
 * (`branchPoint` from t = 0.5 to t = 1), scattered wider than tall, so the pad
 * follows a bent or wired branch and a clipped branch has a shorter, smaller
 * one. A branch with twigs leaves its foliage to them. The leaf count grows with the branch's length and the tree's foliage
 * density, and never falls below the tuft the prototype put at a branch tip.
 *
 * The leaf shape and numbers come from `add_foliage_cluster`, `_add_quad_xz`,
 * `_add_quad_yz` and the foliage gate at the end of `build_branch` in
 * archive/gamemaker/scripts/scr_bonsai_mesh/scr_bonsai_mesh.gml. Each leaf is
 * two crossed quads textured with the foliage sprite and tinted by the
 * species' seasonal colour through the vertex colour; the species' `look`
 * stretches the quads (leaf aspect) and scales leaf size and count, all 1 for
 * the juniper, which is the prototype's leaf. The season is an input:
 * nothing here reads a day counter.
 */

import type { BonsaiTree, Branch, SpeciesLook, Vec3 } from '../sim/types';
import { DISPLAY_SCALE, branchPoint } from '../sim/geometry';
import type { Season } from '../sim/seasons';
import { getSpecies, speciesSeasonalColor } from '../sim/species';
import { parentBranch, twigsOf } from '../sim/tree';
import { clamp } from '../sim/vec3';
import { TriangleList, unit, type MeshArrays } from './meshArrays';
import type { Rgb } from './potPalette';
import { seededRandom } from './seededRandom';

/** Branches whose origin sits at or below this fraction of trunk height carry no foliage. */
export const FOLIAGE_MIN_ORIGIN_FRACTION = 0.3;
/** Leaves per cluster: floor(base + density * per-density). */
export const LEAF_COUNT_BASE = 4;
export const LEAF_COUNT_PER_DENSITY = 6;
/** Leaf half-size in display units: (base + density * per-density) * DISPLAY_SCALE. */
export const LEAF_SIZE_BASE = 0.008;
export const LEAF_SIZE_PER_DENSITY = 0.006;
/** Horizontal leaf scatter around the branch's centreline; vertical is half this. */
export const LEAF_SPREAD = 0.025 * DISPLAY_SCALE;
/** A pad runs from this fraction of the branch's length out to the tip. */
export const PAD_START = 0.5;
/** Pad leaves per cm of branch length: base + density * per-density, before the species' count scale. */
export const PAD_LEAVES_PER_CM_BASE = 2.5;
export const PAD_LEAVES_PER_CM_PER_DENSITY = 5;
/** No branch carries more leaves than this, however long it grows. */
export const PAD_LEAF_CAP = 120;
/** Two crossed quads of two triangles each. */
export const VERTICES_PER_LEAF = 12;

/** Parses a `#rrggbb` colour into 0..255 channels. */
export function hexToRgb(hex: string): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m?.[1] || !m[2] || !m[3]) throw new Error(`not a #rrggbb colour: ${hex}`);
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

/** The prototype's count, scaled by the species' `leafCountScale` and floored again. */
export function leafCount(density: number, countScale = 1): number {
  return Math.floor(Math.floor(LEAF_COUNT_BASE + density * LEAF_COUNT_PER_DENSITY) * countScale);
}

/** The prototype's half-size (a leaf's half-height), scaled by the species' `leafSizeScale`. */
export function leafHalfSize(density: number, sizeScale = 1): number {
  return (LEAF_SIZE_BASE + density * LEAF_SIZE_PER_DENSITY) * DISPLAY_SCALE * sizeScale;
}

/**
 * Leaves in one branch's pad: the per-cm rate times the branch's length, scaled
 * by the species, never fewer than the prototype's tip tuft (`leafCount`) and
 * never more than `PAD_LEAF_CAP`.
 */
export function padLeafCount(lengthCm: number, density: number, countScale = 1): number {
  const perCm = PAD_LEAVES_PER_CM_BASE + density * PAD_LEAVES_PER_CM_PER_DENSITY;
  const grown = Math.floor(Math.max(0, lengthCm) * perCm * countScale);
  return Math.min(PAD_LEAF_CAP, Math.max(leafCount(density, countScale), grown));
}

/**
 * The `build_branch` gate: only branches starting above 30% of trunk height
 * leaf out. A twig passes when the branch it grows from does.
 */
export function branchCarriesFoliage(tree: BonsaiTree, branch: Branch): boolean {
  const onTrunk = parentBranch(tree, branch) ?? branch;
  return clamp(onTrunk.originY / tree.trunk.heightCm, 0, 1) > FOLIAGE_MIN_ORIGIN_FRACTION;
}

/** Whether `branch` draws a pad: it carries foliage and has no twigs to pass it to. */
export function branchBearsPad(tree: BonsaiTree, branch: Branch): boolean {
  return branchCarriesFoliage(tree, branch) && twigsOf(tree, branch.id).length === 0;
}

/** Stable per-branch seed, so rebuilds never reroll the leaves (the prototype's jitter fix). */
export function foliageSeed(tree: BonsaiTree, branch: Branch): number {
  return tree.id * 1000 + branch.id;
}

const UV = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 0],
  [1, 1],
  [0, 1],
] as const;

function addQuad(
  list: TriangleList,
  corners: readonly [Vec3, Vec3, Vec3, Vec3],
  c: Rgb,
  n: Vec3,
): void {
  const [p1, p2, p3, p4] = corners;
  [p1, p2, p3, p1, p3, p4].forEach((p, i) => {
    const [u, v] = UV[i] ?? [0, 0];
    list.vertex(p, c, n, u, v);
  });
}

/**
 * One leaf: `_add_quad_xz` then `_add_quad_yz` around `c`, two upright quads
 * crossed about the vertical (z) axis. Each is `s` half-tall in z and
 * `aspect * s` half-wide across (x for the first, y for the second), so an
 * aspect of 1 is the prototype's square leaf, above 1 a broad leaf and below 1
 * a tall needle tuft. Both quads take the shading normal `n`.
 */
export function addLeaf(
  list: TriangleList,
  c: Vec3,
  s: number,
  aspect: number,
  col: Rgb,
  n: Vec3,
): void {
  const w = aspect * s;
  addQuad(
    list,
    [
      { x: c.x - w, y: c.y, z: c.z - s },
      { x: c.x + w, y: c.y, z: c.z - s },
      { x: c.x + w, y: c.y, z: c.z + s },
      { x: c.x - w, y: c.y, z: c.z + s },
    ],
    col,
    n,
  );
  addQuad(
    list,
    [
      { x: c.x, y: c.y - w, z: c.z - s },
      { x: c.x, y: c.y + w, z: c.z - s },
      { x: c.x, y: c.y + w, z: c.z + s },
      { x: c.x, y: c.y - w, z: c.z + s },
    ],
    col,
    n,
  );
}

/** How far the leaf normals lean up from the pad's centreline, in display units: the tops of pads catch the light. */
export const LEAF_NORMAL_LIFT = LEAF_SPREAD * 0.5;

/**
 * A leaf's shading normal: out from the branch's centreline (offset `o`),
 * leaning up by `LEAF_NORMAL_LIFT`, so a pad shades as one rounded mass
 * whichever way its crossed quads happen to face.
 */
export function leafNormal(o: Vec3): Vec3 {
  return unit({ x: o.x, y: o.y, z: o.z + LEAF_NORMAL_LIFT });
}

/**
 * One branch's pad: seeded leaves along its outer half, each scattered around
 * the centreline (wider than tall) and shaded by its offset from it.
 */
export function addFoliagePad(
  list: TriangleList,
  tree: BonsaiTree,
  branch: Branch,
  col: Rgb,
  look: SpeciesLook,
): void {
  const density = tree.foliageDensity;
  const rng = seededRandom(foliageSeed(tree, branch));
  const count = padLeafCount(branch.length, density, look.leafCountScale);
  const size = leafHalfSize(density, look.leafSizeScale);
  for (let i = 0; i < count; i++) {
    // Stratified along the pad so leaves cover it evenly rather than clumping.
    const t = PAD_START + (1 - PAD_START) * ((i + rng.next()) / count);
    const centre = branchPoint(tree, branch, t);
    const ox = rng.range(-LEAF_SPREAD, LEAF_SPREAD);
    const oy = rng.range(-LEAF_SPREAD, LEAF_SPREAD);
    const oz = rng.range(-LEAF_SPREAD * 0.5, LEAF_SPREAD * 0.5);
    const c = { x: centre.x + ox, y: centre.y + oy, z: centre.z + oz };
    addLeaf(list, c, size, look.leafAspect, col, leafNormal({ x: ox, y: oy, z: oz }));
  }
}

/** Every branch's foliage pad for `season`; empty when the species is bare that season. */
export function buildFoliageMesh(tree: BonsaiTree, season: Season): MeshArrays {
  const list = new TriangleList();
  const species = getSpecies(tree.speciesKey);
  const hex = speciesSeasonalColor(species, season);
  if (hex === undefined) return list.build();
  const col = hexToRgb(hex);
  for (const branch of tree.branches) {
    if (!branchBearsPad(tree, branch)) continue;
    addFoliagePad(list, tree, branch, col, species.look);
  }
  return list.build();
}
