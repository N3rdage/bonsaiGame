/**
 * Trunk and branch bark as flat triangle-list arrays, ready to feed a three.js
 * BufferGeometry. Pure: no three.js import, so it is unit-tested in Node.
 *
 * Ported from `build_trunk`, the bark and wire parts of `build_branch`,
 * `add_wire_coil`, `add_wire_anchor`, `build_ring_with_basis`,
 * `build_oriented_ring`, `build_ring` and `stitch_rings` in
 * archive/gamemaker/scripts/scr_bonsai_mesh/scr_bonsai_mesh.gml. Shape comes
 * from `trunkFrames` and the `*FrameAt` lookups only, so what
 * you see is what you score; a twig grows from its parent branch, its tube
 * starting on the parent's curve. A wired branch's wire coil and anchor are
 * appended to the bark list right after that branch's bark, as the prototype
 * appended them to its bark buffer. Bark takes the species' `look` colours.
 * Foliage is built separately in `foliageMesh.ts`.
 */

import type { BonsaiTree, Branch, Frame, SpeciesKey, Vec3 } from '../sim/types';
import {
  DISPLAY_SCALE,
  branchFrameAt,
  trunkFrameAt,
  trunkFrameAtOf,
  trunkFramesOf,
  trunkRadiusAt,
} from '../sim/geometry';
import { getSpecies } from '../sim/species';
import { branchLineage, isTwig, parentBranch, trunkShapeOf } from '../sim/tree';
import { clamp, dcos, dsin } from '../sim/vec3';
import { hexToRgb } from './foliageMesh';
import { TriangleList, unit, type MeshArrays } from './meshArrays';
import type { Rgb } from './potPalette';
import { rootPath } from './rockMesh';

export const TRUNK_RING_SEGMENTS = 10;
export const ROOT_RING_SEGMENTS = 8;

/** Rings along a branch, base to tip, minus one. */
export const BRANCH_SEGMENTS = 6;
export const BRANCH_RING_SEGMENTS = 6;
/** Branch radius at the tip as a fraction of its base radius. */
export const BRANCH_TIP_FRACTION = 0.2;
export const BRANCH_MIN_RADIUS = 0.005;
/** A twig's base radius is at most this fraction of its parent's radius where it joins, so each order is finer than the last. */
export const TWIG_RADIUS_FRACTION = 0.7;

/** Training wire in a dark ink brown, below every species' bark, so the coil reads as a drawn line over it. */
export const WIRE_RGB: Rgb = { r: 46, g: 30, b: 22 };
/** Jin: weathered dead wood, a bleached silver-white well above every species' bark. */
export const DEAD_WOOD_RGB: Rgb = { r: 226, g: 222, b: 210 };
/** Wire radius as a fraction of the branch's base radius, unbent and at full bend. */
export const WIRE_GAUGE_MIN = 0.15;
export const WIRE_GAUGE_MAX = 0.3;
/** Bend magnitude (degrees) at which the wire reaches its thickest gauge. */
export const WIRE_FULL_BEND_DEG = 60;
export const WIRE_MIN_RADIUS = 0.002;
/** Coil pitch in wire diameters: a comfortable, hand-applied wrap with visible gaps. */
export const WIRE_PITCH_DIAMETERS = 3;
export const WIRE_SEGS_PER_TURN = 8;
export const WIRE_MIN_SEGS = 20;
export const WIRE_RING_SEGMENTS = 6;
/** Turns the anchor wraps around the trunk before feeding into the branch. */
export const ANCHOR_TURNS = 1.5;
export const ANCHOR_MIN_SEGS = 16;

export interface Bark {
  readonly trunk: Rgb;
  readonly branch: Rgb;
}

/** The species' trunk and branch bark colours. */
export function speciesBark(key: SpeciesKey): Bark {
  const { look } = getSpecies(key);
  return { trunk: hexToRgb(look.trunkBark), branch: hexToRgb(look.branchBark) };
}

/**
 * The Real finish's branch bark, as a multiple of the trunk's colour, for a
 * species whose branches it draws its own way: the maple's pale branch grey
 * reads near white under Real's lighting on thin tubes, so its branches take
 * the trunk's grey a little darkened, which lights to about the trunk's value.
 */
export const REAL_BRANCH_FROM_TRUNK: Partial<Record<SpeciesKey, number>> = { maple: 0.85 };

/** The species' bark colours in the Real finish: `speciesBark`, with the branches of `REAL_BRANCH_FROM_TRUNK` species from the trunk's. */
export function realSpeciesBark(key: SpeciesKey): Bark {
  const bark = speciesBark(key);
  const k = REAL_BRANCH_FROM_TRUNK[key];
  if (k === undefined) return bark;
  const { r, g, b } = bark.trunk;
  return { trunk: bark.trunk, branch: { r: r * k, g: g * k, b: b * k } };
}

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

/** `segments` points around `centre` in the plane spanned by the unit vectors u and v. */
export function buildRingWithBasis(
  centre: Vec3,
  radius: number,
  segments: number,
  u: Vec3,
  v: Vec3,
): Vec3[] {
  const ring: Vec3[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * 360;
    const ca = dcos(a);
    const sa = dsin(a);
    ring.push({
      x: centre.x + (ca * u.x + sa * v.x) * radius,
      y: centre.y + (ca * u.y + sa * v.y) * radius,
      z: centre.z + (ca * u.z + sa * v.z) * radius,
    });
  }
  return ring;
}

/** `segments` points around `centre` in the horizontal plane through it. */
export function buildRing(centre: Vec3, radius: number, segments: number): Vec3[] {
  const ring: Vec3[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * 360;
    ring.push({ x: centre.x + dcos(a) * radius, y: centre.y + dsin(a) * radius, z: centre.z });
  }
  return ring;
}

/** A ring's in-plane basis: unit `u` (point 0's direction) and `v = n × u`. */
export interface RingBasis {
  readonly u: Vec3;
  readonly v: Vec3;
}

function crossN(n: Vec3, u: Vec3): Vec3 {
  return {
    x: n.y * u.z - n.z * u.y,
    y: n.z * u.x - n.x * u.z,
    z: n.x * u.y - n.y * u.x,
  };
}

/**
 * The basis of a ring perpendicular to the unit vector `n`, from a fixed
 * reference axis: world +z, or +x when `n` is nearly vertical so the cross
 * product cannot collapse. Good for a single ring; along a tube the reference
 * flip turns consecutive rings against each other (see `transportBasis`).
 */
export function referenceBasis(n: Vec3): RingBasis {
  const ref = Math.abs(n.z) < 0.95 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const ux = ref.y * n.z - ref.z * n.y;
  const uy = ref.z * n.x - ref.x * n.z;
  const uz = ref.x * n.y - ref.y * n.x;
  let ulen = Math.sqrt(ux * ux + uy * uy + uz * uz);
  if (ulen < 0.0001) ulen = 1;
  const u = { x: ux / ulen, y: uy / ulen, z: uz / ulen };
  return { u, v: crossN(n, u) };
}

/**
 * The basis of the next ring along a tube whose unit tangent there is `n`,
 * carried from the previous ring's `prevU` by parallel transport: `prevU` less
 * its component along `n`, normalised, and `v = n × u`. Stitching joins point
 * i to point i, so a basis rebuilt from a fixed reference at every ring would
 * twist the tube where the reference flips (the prototype's warning on
 * `build_ring_with_basis`); a carried basis turns only as the tangent does.
 * Falls back to `referenceBasis` if `n` is parallel to `prevU`.
 */
export function transportBasis(prevU: Vec3, n: Vec3): RingBasis {
  const k = prevU.x * n.x + prevU.y * n.y + prevU.z * n.z;
  const ux = prevU.x - k * n.x;
  const uy = prevU.y - k * n.y;
  const uz = prevU.z - k * n.z;
  const ulen = Math.sqrt(ux * ux + uy * uy + uz * uz);
  if (ulen < 1e-6) return referenceBasis(n);
  const u = { x: ux / ulen, y: uy / ulen, z: uz / ulen };
  return { u, v: crossN(n, u) };
}

/**
 * `segments` points around `centre` in the plane perpendicular to the unit
 * vector `n`, on its `referenceBasis`. For a lone ring; a tube carries its
 * basis with `transportBasis` instead.
 */
export function buildOrientedRing(centre: Vec3, radius: number, segments: number, n: Vec3): Vec3[] {
  const { u, v } = referenceBasis(n);
  return buildRingWithBasis(centre, radius, segments, u, v);
}

function centroid(ring: Vec3[]): Vec3 {
  const n = ring.length;
  const sum = ring.reduce((s, p) => ({ x: s.x + p.x, y: s.y + p.y, z: s.z + p.z }), {
    x: 0,
    y: 0,
    z: 0,
  });
  return { x: sum.x / n, y: sum.y / n, z: sum.z / n };
}

/** Each ring point's outward unit normal: away from the ring's centre, so the tube shades smooth. */
export function ringNormals(ring: Vec3[]): Vec3[] {
  const c = centroid(ring);
  return ring.map((p) => unit({ x: p.x - c.x, y: p.y - c.y, z: p.z - c.z }));
}

/**
 * Each ring point's surface normal on a tube running along the unit `tangent`
 * through `centre`: the part of its offset from the centre perpendicular to
 * the tangent. A ring that is not perpendicular to its tube (a branch's flat
 * rings on a rising branch) needs this; `ringNormals` would tilt with the ring.
 */
export function tubeNormals(ring: Vec3[], centre: Vec3, tangent: Vec3): Vec3[] {
  return ring.map((p) => {
    const d = { x: p.x - centre.x, y: p.y - centre.y, z: p.z - centre.z };
    const along = d.x * tangent.x + d.y * tangent.y + d.z * tangent.z;
    return unit({
      x: d.x - along * tangent.x,
      y: d.y - along * tangent.y,
      z: d.z - along * tangent.z,
    });
  });
}

/**
 * Bark texture coordinate around a ring: 0 to 2 once round, so the
 * mirrored-repeat bark texture runs forward then back and meets itself
 * without a seam.
 */
export function ringU(i: number, segments: number): number {
  return (2 * i) / segments;
}

/** Bark texture coordinate along a tube: one texture height per this many display units. */
export const BARK_TILE_LENGTH = 0.25;

/**
 * Two triangles per ring segment, (a1, b1, a2) then (a2, b1, b2), in one
 * colour, with smooth outward normals and bark texture coordinates: u around
 * (`ringU`), `vA` and `vB` along. Normals are `normals.a` and `normals.b` when
 * given, one per ring point, else each ring's `ringNormals`.
 */
export function stitchRings(
  list: TriangleList,
  ringA: Vec3[],
  ringB: Vec3[],
  c: Rgb,
  vA = 0,
  vB = 0,
  normals?: { readonly a: Vec3[]; readonly b: Vec3[] },
): void {
  const n = ringA.length;
  const na = normals?.a ?? ringNormals(ringA);
  const nb = normals?.b ?? ringNormals(ringB);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a1 = ringA[i];
    const a2 = ringA[j];
    const b1 = ringB[i];
    const b2 = ringB[j];
    const na1 = na[i];
    const na2 = na[j];
    const nb1 = nb[i];
    const nb2 = nb[j];
    if (!a1 || !a2 || !b1 || !b2 || !na1 || !na2 || !nb1 || !nb2) return;
    const u1 = ringU(i, n);
    const u2 = ringU(i + 1, n);
    list.vertex(a1, c, na1, u1, vA);
    list.vertex(b1, c, nb1, u1, vB);
    list.vertex(a2, c, na2, u2, vA);
    list.vertex(a2, c, na2, u2, vA);
    list.vertex(b1, c, nb1, u1, vB);
    list.vertex(b2, c, nb2, u2, vB);
  }
}

/**
 * A tube laid ring by ring: each ring is stitched to the one before, its bark
 * v the distance its centre has travelled along the tube in `BARK_TILE_LENGTH`s.
 * Normals are each ring's `ringNormals` unless the ring brings its own.
 */
class Tube {
  private prev: { ring: Vec3[]; normals: Vec3[]; centre: Vec3; v: number } | undefined;

  constructor(
    private readonly list: TriangleList,
    private readonly c: Rgb,
  ) {}

  ring(centre: Vec3, ring: Vec3[], normals = ringNormals(ring)): void {
    const { prev } = this;
    const v = prev ? prev.v + dist(prev.centre, centre) / BARK_TILE_LENGTH : 0;
    if (prev) {
      stitchRings(this.list, prev.ring, ring, this.c, prev.v, v, { a: prev.normals, b: normals });
    }
    this.prev = { ring, normals, centre, v };
  }
}

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** The main trunk's bark tube, then each secondary's, in the trunk bark colour. */
function buildTrunk(list: TriangleList, tree: BonsaiTree, bark: Rgb): void {
  for (let trunkId = -1; trunkId < tree.secondaryTrunks.length; trunkId++) {
    const frames = trunkFramesOf(tree, trunkId);
    const shape = trunkShapeOf(tree, trunkId);
    const n = frames.length;
    const tube = new Tube(list, bark);
    frames.forEach((f, i) => {
      const t = n > 1 ? i / (n - 1) : 0;
      const r = trunkRadiusAt(shape, t);
      tube.ring(f.pos, buildRingWithBasis(f.pos, r, TRUNK_RING_SEGMENTS, f.normal, f.binormal));
    });
  }
}

/**
 * Each root of a tree on a rock as a tapered bark tube running down the rock
 * from the trunk base (`rootPath`). A root's `exposedCm` is how much of it
 * shows above the soil, counted from the trunk base: the first `exposedCm` of
 * its path is drawn, down to where the soil covers it, and the rest, buried
 * (past `lengthCm`, or past the rock's foot), is not. A tree with no rock
 * draws none.
 */
function buildRoots(list: TriangleList, tree: BonsaiTree, bark: Rgb): void {
  for (const root of tree.roots) {
    const tube = new Tube(list, bark);
    let basis: RingBasis | undefined;
    const path = rootPath(
      tree.rock,
      root.angleDeg,
      root.girthMm,
      Math.min(root.exposedCm, root.lengthCm),
    );
    for (const { centre, tangent, radius } of path) {
      basis = basis ? transportBasis(basis.u, tangent) : referenceBasis(tangent);
      tube.ring(centre, buildRingWithBasis(centre, radius, ROOT_RING_SEGMENTS, basis.u, basis.v));
    }
  }
}

/**
 * Branch bark radius at `t` (0 at the base, 1 at the tip) in display units:
 * the base radius (the girth in mm unless `baseRadius` says otherwise)
 * tapering to `BRANCH_TIP_FRACTION` of it at the tip, never under
 * `BRANCH_MIN_RADIUS`.
 */
export function branchRadiusAt(
  branch: Branch,
  t: number,
  baseRadius = (branch.girth / 1000) * DISPLAY_SCALE,
): number {
  return Math.max(lerp(baseRadius, baseRadius * BRANCH_TIP_FRACTION, t), BRANCH_MIN_RADIUS);
}

/**
 * The base radius a branch is drawn with: its girth, but for a twig no more
 * than `TWIG_RADIUS_FRACTION` of the parent's drawn radius where it joins, so
 * a twig of any order is thinner than the branch it grows from.
 */
export function branchBaseRadius(tree: BonsaiTree, branch: Branch): number {
  let parent: Branch | undefined;
  let drawn = 0;
  for (const b of branchLineage(tree, branch).reverse()) {
    const own = (b.girth / 1000) * DISPLAY_SCALE;
    if (parent === undefined) {
      drawn = own;
    } else {
      const s = clamp(parent.length > 0 ? b.originY / parent.length : 0, 0, 1);
      drawn = Math.min(own, TWIG_RADIUS_FRACTION * branchRadiusAt(parent, s, drawn));
    }
    parent = b;
  }
  return drawn;
}

function buildBranchBark(
  list: TriangleList,
  tree: BonsaiTree,
  branch: Branch,
  bark: Rgb,
  crossSection: boolean,
): void {
  const tube = new Tube(list, bark);
  const base = branchBaseRadius(tree, branch);
  let basis: RingBasis | undefined;
  for (let i = 0; i <= BRANCH_SEGMENTS; i++) {
    const t = i / BRANCH_SEGMENTS;
    const r = branchRadiusAt(branch, t, base);
    const { pos, tangent } = branchFrameAt(tree, branch, t);
    // Flat rings (the prototype's shape), shaded radial to the branch's tangent;
    // or rings square to the branch, which keep a level branch round seen side on.
    let ring: Vec3[];
    if (crossSection) {
      basis = basis ? transportBasis(basis.u, tangent) : referenceBasis(tangent);
      ring = buildRingWithBasis(pos, r, BRANCH_RING_SEGMENTS, basis.u, basis.v);
    } else {
      ring = buildRing(pos, r, BRANCH_RING_SEGMENTS);
    }
    tube.ring(pos, ring, tubeNormals(ring, pos, tangent));
  }
}

/** Wire radius for a branch: thicker for thicker and more sharply bent branches. */
export function wireRadius(branch: Branch): number {
  const branchRBase = (branch.girth / 1000) * DISPLAY_SCALE;
  const bendFactor = clamp(Math.abs(branch.bend) / WIRE_FULL_BEND_DEG, 0, 1);
  return Math.max(WIRE_MIN_RADIUS, branchRBase * lerp(WIRE_GAUGE_MIN, WIRE_GAUGE_MAX, bendFactor));
}

/**
 * Distance of the coil's centre line from the branch's centre line at `s`
 * (0 at the base, 1 at the tip): the floored bark radius plus the wire
 * radius, so the wire lies on the bark and never enters it.
 */
export function wireCoilOffset(branch: Branch, s: number, baseRadius?: number): number {
  return branchRadiusAt(branch, s, baseRadius) + wireRadius(branch);
}

/** Coil turns along a branch: its length over the pitch, at least one. */
export function wireCoilTurns(branch: Branch): number {
  const pitch = WIRE_PITCH_DIAMETERS * (2 * wireRadius(branch));
  const lengthWorld = (branch.length / 100) * DISPLAY_SCALE;
  return Math.max(1, lengthWorld / pitch);
}

/** Bands in a branch's coil (rings minus one). */
export function wireCoilSegments(branch: Branch): number {
  return Math.max(WIRE_MIN_SEGS, Math.ceil(wireCoilTurns(branch) * WIRE_SEGS_PER_TURN));
}

/** Bands in a trunk anchor (rings minus one). */
export const ANCHOR_SEGMENTS = Math.max(
  ANCHOR_MIN_SEGS,
  Math.ceil(ANCHOR_TURNS * WIRE_SEGS_PER_TURN),
);

/**
 * Centre and unit tangent of a helix of radius `offset` around `f.pos`, at
 * `theta` degrees in the frame's normal/binormal plane, lifted `axial` along
 * its tangent. Speeds are lengths per unit of the sweep parameter.
 */
function helixSample(
  f: Frame,
  theta: number,
  offset: number,
  axial: number,
  axialSpeed: number,
  radialSpeed: number,
): { centre: Vec3; tangent: Vec3 } {
  const ca = dcos(theta);
  const sa = dsin(theta);
  const centre = {
    x: f.pos.x + (ca * f.normal.x + sa * f.binormal.x) * offset + f.tangent.x * axial,
    y: f.pos.y + (ca * f.normal.y + sa * f.binormal.y) * offset + f.tangent.y * axial,
    z: f.pos.z + (ca * f.normal.z + sa * f.binormal.z) * offset + f.tangent.z * axial,
  };
  const radialMag = offset * radialSpeed;
  const tx = f.tangent.x * axialSpeed + (-sa * f.normal.x + ca * f.binormal.x) * radialMag;
  const ty = f.tangent.y * axialSpeed + (-sa * f.normal.y + ca * f.binormal.y) * radialMag;
  const tz = f.tangent.z * axialSpeed + (-sa * f.normal.z + ca * f.binormal.z) * radialMag;
  const tlen = Math.sqrt(tx * tx + ty * ty + tz * tz);
  return { centre, tangent: { x: tx / tlen, y: ty / tlen, z: tz / tlen } };
}

/**
 * What a wire anchor wraps: the trunk at a branch's base, or for a twig its
 * parent branch at the twig's base. `endAngle` (in the host frame's
 * normal/binormal plane) is the side the branch leaves from; a branch frame's
 * normal points left of its heading, so a twig turned left ends at 0.
 */
function anchorHost(
  tree: BonsaiTree,
  branch: Branch,
): { f: Frame; hostR: number; endAngle: number } {
  const parent = parentBranch(tree, branch);
  if (parent !== undefined && !isTwig(parent)) {
    const s = clamp(parent.length > 0 ? branch.originY / parent.length : 0, 0, 1);
    const turn = branch.angle - parent.angle;
    return {
      f: branchFrameAt(tree, parent, s),
      hostR: branchRadiusAt(parent, s, branchBaseRadius(tree, parent)),
      endAngle: dsin(turn) >= 0 ? 0 : 180,
    };
  }
  const trunk = trunkShapeOf(tree, branch.trunkId);
  const t = clamp(branch.originY / trunk.heightCm, 0, 1);
  return {
    f: trunkFrameAtOf(tree, branch.trunkId, t),
    hostR: trunkRadiusAt(trunk, t),
    endAngle: branch.angle,
  };
}

/**
 * Anchor: a short helix wrapped around the trunk at the branch's base (or the
 * parent branch at a twig's), along the host's local tangent, ending on the
 * side the branch leaves from so it reads as feeding into the coil. Its rings carry their basis
 * along the helix (`transportBasis`), as the coil's do.
 */
export function addWireAnchor(
  list: TriangleList,
  tree: BonsaiTree,
  branch: Branch,
  wireR: number,
  col: Rgb,
): void {
  const { f, hostR, endAngle } = anchorHost(tree, branch);

  const anchorH = ANCHOR_TURNS * WIRE_PITCH_DIAMETERS * (2 * wireR);
  const offset = hostR + wireR;
  const startAngle = endAngle - ANCHOR_TURNS * 360;
  const radialSpeed = ANCHOR_TURNS * 2 * Math.PI;

  const tube = new Tube(list, col);
  let basis: RingBasis | undefined;
  for (let i = 0; i <= ANCHOR_SEGMENTS; i++) {
    const s = i / ANCHOR_SEGMENTS;
    const { centre, tangent } = helixSample(
      f,
      lerp(startAngle, endAngle, s),
      offset,
      (s - 0.5) * anchorH,
      anchorH,
      radialSpeed,
    );
    basis = basis ? transportBasis(basis.u, tangent) : referenceBasis(tangent);
    tube.ring(centre, buildRingWithBasis(centre, wireR, WIRE_RING_SEGMENTS, basis.u, basis.v));
  }
}

/**
 * Wire helix around a wired branch, following its curve through
 * `branchFrameAt` and riding on its bark at `wireCoilOffset` (the floored
 * bark radius plus the wire radius, so the wire never enters the bark), then
 * the trunk anchor.
 * Rings are perpendicular to the helix tangent, not the branch axis, so the
 * tight pitch does not skew them, and each carries the last one's basis
 * (`transportBasis`) so the tube never twists or pinches between rings.
 */
export function addWireCoil(list: TriangleList, tree: BonsaiTree, branch: Branch): void {
  const wireR = wireRadius(branch);
  const lengthWorld = (branch.length / 100) * DISPLAY_SCALE;
  const turns = wireCoilTurns(branch);
  const segs = wireCoilSegments(branch);
  const radialSpeed = turns * 2 * Math.PI;
  const base = branchBaseRadius(tree, branch);

  const tube = new Tube(list, WIRE_RGB);
  let basis: RingBasis | undefined;
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const offset = wireCoilOffset(branch, s, base);
    const { centre, tangent } = helixSample(
      branchFrameAt(tree, branch, s),
      s * turns * 360,
      offset,
      0,
      lengthWorld,
      radialSpeed,
    );
    basis = basis ? transportBasis(basis.u, tangent) : referenceBasis(tangent);
    tube.ring(centre, buildRingWithBasis(centre, wireR, WIRE_RING_SEGMENTS, basis.u, basis.v));
  }

  addWireAnchor(list, tree, branch, wireR, WIRE_RGB);
}

/** Options of `buildTreeMesh`. */
export interface TreeMeshOptions {
  /**
   * Draw a coil up the trunk from its base to the highest bend in
   * `trunk.movement`. The sim keeps no trunk wire, so this is for a picture
   * of wiring (the notebook's preview) and is off for the world and the
   * inspector.
   */
  readonly trunkWire?: boolean;
  /**
   * Cut each branch's rings square to the branch, not flat. The flat rings are
   * the Inked finish's, where the ink hull gives a level branch its width; a
   * level branch of them is a ribbon with no height, which vanishes edge on
   * where nothing draws a hull.
   */
  readonly crossSectionBranches?: boolean;
  /** Draw in these bark colours rather than the species' own (`realSpeciesBark` in the Real finish). */
  readonly bark?: Bark;
}

/** Radius of a trunk coil's wire, as a fraction of the trunk's base radius. */
export const TRUNK_WIRE_FRACTION = 0.1;
/** Turns the trunk coil makes per cm of the trunk it covers. */
const TRUNK_WIRE_TURNS_PER_CM = 0.4;

/**
 * Wire helix up the trunk from its base to the highest `movement` y, riding on
 * the bark through `trunkFrameAt` and built as `addWireCoil` builds a
 * branch's. Nothing is added while the trunk has no movement.
 */
export function addTrunkWireCoil(list: TriangleList, tree: BonsaiTree): void {
  const { trunk } = tree;
  const top = Math.max(0, ...trunk.movement.map((m) => m.y));
  if (top <= 0 || trunk.heightCm <= 0) return;
  const reach = clamp(top / trunk.heightCm, 0, 1);
  const wireR = Math.max(
    WIRE_MIN_RADIUS,
    (trunk.girthMm / 1000 / 2) * DISPLAY_SCALE * TRUNK_WIRE_FRACTION,
  );
  const turns = Math.max(1, top * TRUNK_WIRE_TURNS_PER_CM);
  const segs = Math.max(WIRE_MIN_SEGS, Math.ceil(turns * WIRE_SEGS_PER_TURN));
  const lengthWorld = ((reach * trunk.heightCm) / 100) * DISPLAY_SCALE;
  const radialSpeed = turns * 2 * Math.PI;
  const tube = new Tube(list, WIRE_RGB);
  let basis: RingBasis | undefined;
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const t = s * reach;
    const { centre, tangent } = helixSample(
      trunkFrameAt(tree, t),
      s * turns * 360,
      trunkRadiusAt(trunk, t) + wireR,
      0,
      lengthWorld,
      radialSpeed,
    );
    basis = basis ? transportBasis(basis.u, tangent) : referenceBasis(tangent);
    tube.ring(centre, buildRingWithBasis(centre, wireR, WIRE_RING_SEGMENTS, basis.u, basis.v));
  }
}

/**
 * The trunk, its roots over a rock, then each live branch in order (bark, then its wire if wired), as
 * one triangle list, in the species' bark colours (or `options.bark`); with `trunkWire`, the
 * trunk's coil last. Dead wood is `buildDeadWoodMesh`'s.
 */
export function buildTreeMesh(tree: BonsaiTree, options: TreeMeshOptions = {}): MeshArrays {
  const list = new TriangleList();
  const bark = options.bark ?? speciesBark(tree.speciesKey);
  buildTrunk(list, tree, bark.trunk);
  buildRoots(list, tree, bark.trunk);
  for (const branch of tree.branches) {
    if (branch.dead) continue;
    buildBranchBark(list, tree, branch, bark.branch, options.crossSectionBranches === true);
    if (branch.wired) addWireCoil(list, tree, branch);
  }
  if (options.trunkWire === true) addTrunkWireCoil(list, tree);
  return list.build();
}

/**
 * Jin (dead) branches as their own triangle list in `DEAD_WOOD_RGB`: the same
 * tubes as live branches, drawn without the bark texture so they read bare
 * and bleached. Empty when the tree has no dead wood.
 */
export function buildDeadWoodMesh(tree: BonsaiTree, crossSectionBranches = false): MeshArrays {
  const list = new TriangleList();
  for (const branch of tree.branches) {
    if (branch.dead) buildBranchBark(list, tree, branch, DEAD_WOOD_RGB, crossSectionBranches);
  }
  return list.build();
}
