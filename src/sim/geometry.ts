/**
 * Trunk and branch curve geometry, in display units (sim lengths converted to
 * metres, then scaled by DISPLAY_SCALE). This is the single source of truth for tree shape: the
 * renderer, the trunk hotspot UI and the trunk-shape style scorers all read
 * from here, so what the player sees is what they are scored on. Don't write a
 * parallel curve derivation; call these.
 *
 * Ported from archive/gamemaker/scripts/scr_bonsai_mesh/scr_bonsai_mesh.gml:
 * the macros at the top plus trunk_frames, trunk_frame_at, branch_point and
 * branch_frame_at. The vertex-buffer mesh builder itself is not ported here.
 * Secondary trunks have no prototype counterpart; they share the main trunk's
 * frame integration.
 */

import type { BonsaiTree, Branch, Frame, SecondaryTrunk, TrunkMovement, Vec3 } from './types';
import { parentBranch, trunkShapeOf, type TrunkShape } from './tree';
import { clamp, dcos, dsin, vec3, vec3Normalize, vec3Rotate } from './vec3';

/**
 * Display units per metre: every call site converts sim lengths to metres
 * first (cm / 100, mm / 1000), so 1 m renders as 4 viewer units.
 */
export const DISPLAY_SCALE = 4;
/** Smallest trunk radius in display units, so a fully tapered apex keeps a drawn tip. */
export const TRUNK_MIN_RADIUS = 0.001;
/** Degrees of tangent deflection per trunk-wire click. */
export const TRUNK_BEND_PER_EVENT = 20;
/** Degrees of bend added per branch-wire click. */
export const BRANCH_BEND_PER_CLICK = 15;

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

/**
 * Trunk radius in display units at fraction `t` of its height: the girth (a
 * diameter in mm) halved at the base, tapering linearly to `1 - taper` of that
 * at the apex, never under `TRUNK_MIN_RADIUS`. The trunk's bark rings, branch
 * bases and wire anchors all read it, so they meet on the same surface.
 */
export function trunkRadiusAt(trunk: TrunkShape, t: number): number {
  const base = (trunk.girthMm / 1000 / 2) * DISPLAY_SCALE;
  return Math.max(lerp(base, base * (1 - trunk.taper), t), TRUNK_MIN_RADIUS);
}

/**
 * Degrees a secondary trunk diverges from the main trunk where it leaves it,
 * toward the secondary's heading. It is one trunk-wire bend, so a twin trunk
 * starts as a clear fork and the player's own bends build on it.
 */
export const SECONDARY_DIVERGENCE_DEG = TRUNK_BEND_PER_EVENT;

interface FrameCache {
  signature: string;
  frames: Frame[];
}

/**
 * Frames are memoised per tree and trunk on a cheap signature of what feeds
 * them, because scoring and the mesh builder ask for them once per branch
 * sample. The main trunk's signature is its revision, height, base lean and
 * bend events; a secondary's adds its origin, heading, height and bend events,
 * and carries the main trunk's signature too, since it rides on the main
 * trunk. Mutating a trunk without `markDirty` still invalidates, since the
 * signature reads the trunks themselves.
 */
const frameCache = new WeakMap<BonsaiTree, FrameCache>();
const secondaryFrameCache = new WeakMap<BonsaiTree, Map<number, FrameCache>>();

function movementSignature(trunk: TrunkShape): string {
  return trunk.movement.map((m) => `${String(m.y)}:${String(m.angleDeg)}`).join(',');
}

function trunkSignature(tree: BonsaiTree): string {
  const { trunk } = tree;
  const lean = `${String(trunk.baseLeanDeg)}:${String(trunk.baseAngleDeg)}`;
  const rock = String(tree.rock?.heightCm ?? 0);
  return `${String(tree.revision)}|${String(trunk.heightCm)}|${lean}|${rock}|${movementSignature(trunk)}`;
}

function secondarySignature(tree: BonsaiTree, secondary: SecondaryTrunk): string {
  const { originCm, angleDeg, heightCm } = secondary;
  const own = `${String(originCm)}:${String(angleDeg)}:${String(heightCm)}`;
  return `${trunkSignature(tree)}#${own}|${movementSignature(secondary)}`;
}

/**
 * Height of the main trunk's base above the soil, display units: 0 in the
 * soil, the rock's top (its height) on a tree planted over a rock.
 */
export function trunkBaseZ(tree: Pick<BonsaiTree, 'rock'>): number {
  return tree.rock === null ? 0 : (tree.rock.heightCm / 100) * DISPLAY_SCALE;
}

/** Frames along the main trunk; see `trunkFramesOf`. */
export function trunkFrames(tree: BonsaiTree): Frame[] {
  return trunkFramesOf(tree, -1);
}

/**
 * Sample N+1 parallel-transported frames along a trunk's curve: the main trunk
 * for `trunkId` -1 (or an index no secondary has), else that secondary. Frame i
 * has { pos, tangent, normal, binormal }, an orthonormal right-handed basis
 * where tangent is the trunk's local "up" direction.
 *
 * The main trunk starts at the origin (raised to the rock's top on a tree
 * planted over a rock, `trunkBaseZ`) with world +z tilted `trunk.baseLeanDeg`
 * toward (cos baseAngleDeg, sin baseAngleDeg, 0), the angle the tree was
 * planted at. A secondary starts at the main trunk's frame `originCm` up it,
 * turned SECONDARY_DIVERGENCE_DEG toward (cos angleDeg, sin angleDeg, 0), so the
 * lean tilts every trunk. Each `movement` event below the current sample
 * height deflects the tangent (and the whole frame, via Rodrigues) by
 * TRUNK_BEND_PER_EVENT degrees toward (cos angleDeg, sin angleDeg, 0). Position
 * integrates from tangent step-by-step, so `heightCm` reads as arc length: a
 * curved trunk is shorter vertically than its arc length, which matches how
 * wire-bent real trunks behave. A secondary's event `y` is cm along its own arc
 * from where it leaves the main trunk.
 */
export function trunkFramesOf(tree: BonsaiTree, trunkId: number): Frame[] {
  const secondary = tree.secondaryTrunks[trunkId];
  if (secondary === undefined) {
    const signature = trunkSignature(tree);
    const hit = frameCache.get(tree);
    if (hit?.signature === signature) return hit.frames;
    const { trunk } = tree;
    const leanAxis = vec3(-dsin(trunk.baseAngleDeg), dcos(trunk.baseAngleDeg), 0);
    const upright: Frame = {
      pos: vec3(0, 0, trunkBaseZ(tree)),
      tangent: vec3(0, 0, 1),
      normal: vec3(1, 0, 0),
      binormal: vec3(0, 1, 0),
    };
    const frames = integrateFrames(trunk, rotateFrame(upright, leanAxis, trunk.baseLeanDeg));
    frameCache.set(tree, { signature, frames });
    return frames;
  }

  const signature = secondarySignature(tree, secondary);
  let perTrunk = secondaryFrameCache.get(tree);
  if (perTrunk === undefined) {
    perTrunk = new Map();
    secondaryFrameCache.set(tree, perTrunk);
  }
  const hit = perTrunk.get(trunkId);
  if (hit?.signature === signature) return hit.frames;
  const fraction =
    tree.trunk.heightCm > 0 ? clamp(secondary.originCm / tree.trunk.heightCm, 0, 1) : 0;
  const divergeAxis = vec3(-dsin(secondary.angleDeg), dcos(secondary.angleDeg), 0);
  const start = rotateFrame(
    trunkFrameAtOf(tree, -1, fraction),
    divergeAxis,
    SECONDARY_DIVERGENCE_DEG,
  );
  const frames = integrateFrames(secondary, start);
  perTrunk.set(trunkId, { signature, frames });
  return frames;
}

function rotateFrame(f: Frame, axis: Vec3, deg: number): Frame {
  return {
    pos: f.pos,
    tangent: vec3Rotate(f.tangent, axis, deg),
    normal: vec3Rotate(f.normal, axis, deg),
    binormal: vec3Rotate(f.binormal, axis, deg),
  };
}

/** Integrate a trunk's frames from `start` (its first frame), bending at each movement event. */
function integrateFrames(trunk: TrunkShape, start: Frame): Frame[] {
  const arcWorld = (trunk.heightCm / 100) * DISPLAY_SCALE;
  const segments = Math.max(8, Math.floor(arcWorld * 20));

  // Sort movement events by height. Rotations don't commute, so the trunk
  // bends event-by-event from the base upward; an event at y=5 rotates
  // everything above y=5, including subsequent events' deflection axes.
  const events: TrunkMovement[] = [...trunk.movement].sort((a, b) => a.y - b.y);

  const frames: Frame[] = [];
  let pos = start.pos;
  let T = start.tangent;
  let N = start.normal;
  let B = start.binormal;
  const ds = segments > 0 ? arcWorld / segments : 0;
  let nextEvent = 0;

  for (let i = 0; i <= segments; i++) {
    const t = segments > 0 ? i / segments : 0;
    const arcNow = t * arcWorld;

    // Apply any events whose height we've reached or passed.
    // Axis is world_up x d, NOT current_T x d: using current_T flips sign
    // when the trunk passes horizontal (cascade case), so further bends
    // would un-bend the trunk instead of continuing the cascade. With a
    // world-frame axis, cumulative bends compose consistently no matter
    // how much the trunk has already curved.
    for (let ev = events[nextEvent]; ev !== undefined; ev = events[nextEvent]) {
      const evArc = (ev.y / 100) * DISPLAY_SCALE;
      if (evArc > arcNow) break;

      // up x d, with up = (0,0,1), d = (cos, sin, 0), simplifies to
      // (-sin, cos, 0), already unit-length.
      const ax = vec3(-dsin(ev.angleDeg), dcos(ev.angleDeg), 0);
      T = vec3Rotate(T, ax, TRUNK_BEND_PER_EVENT);
      N = vec3Rotate(N, ax, TRUNK_BEND_PER_EVENT);
      B = vec3Rotate(B, ax, TRUNK_BEND_PER_EVENT);
      nextEvent++;
    }

    frames.push({ pos, tangent: T, normal: N, binormal: B });

    if (i < segments) {
      pos = vec3(pos.x + T.x * ds, pos.y + T.y * ds, pos.z + T.z * ds);
    }
  }

  return frames;
}

function lerpVec3(a: Vec3, b: Vec3, f: number): Vec3 {
  return vec3(lerp(a.x, b.x, f), lerp(a.y, b.y, f), lerp(a.z, b.z, f));
}

/**
 * Frame at fractional height `t` in [0..1] along the arc of trunk `trunkId`
 * (-1 for the main trunk). Linearly
 * interpolates between sampled frames and renormalises: adjacent frames
 * differ only by small angles, so lerp+renormalise is a cheap stand-in for
 * slerp. Used by branchPoint and the wire anchor for any-height lookups.
 */
export function trunkFrameAtOf(tree: BonsaiTree, trunkId: number, t: number): Frame {
  const frames = trunkFramesOf(tree, trunkId);
  const n = frames.length;
  const first = frames[0];
  if (first === undefined) {
    return {
      pos: vec3(0, 0, 0),
      tangent: vec3(0, 0, 1),
      normal: vec3(1, 0, 0),
      binormal: vec3(0, 1, 0),
    };
  }
  if (n === 1) return first;

  const idxF = clamp(t, 0, 1) * (n - 1);
  const i0 = Math.floor(idxF);
  const i1 = Math.min(i0 + 1, n - 1);
  const f = idxF - i0;
  const a = frames[i0] ?? first;
  const b = frames[i1] ?? first;

  return {
    pos: lerpVec3(a.pos, b.pos, f),
    tangent: vec3Normalize(lerpVec3(a.tangent, b.tangent, f)),
    normal: vec3Normalize(lerpVec3(a.normal, b.normal, f)),
    binormal: vec3Normalize(lerpVec3(a.binormal, b.binormal, f)),
  };
}

/** Frame at fractional height `t` along the main trunk; see `trunkFrameAtOf`. */
export function trunkFrameAt(tree: BonsaiTree, t: number): Frame {
  return trunkFrameAtOf(tree, -1, t);
}

/**
 * Where a branch starts. A trunk branch attaches to the surface of its own
 * trunk (`branch.trunkId`) at `originY` cm up that trunk's arc, in a direction
 * expressed in the trunk's LOCAL basis: cos(angle) along normal, sin(angle)
 * along binormal. A twig, at any order, starts on its parent's centreline,
 * `originY` cm along the parent's (bent) curve.
 */
export function branchBase(tree: BonsaiTree, branch: Branch): Vec3 {
  const parent = parentBranch(tree, branch);
  if (parent !== undefined) {
    const along = parent.length > 0 ? branch.originY / parent.length : 0;
    return branchPoint(tree, parent, clamp(along, 0, 1));
  }
  const trunk = trunkShapeOf(tree, branch.trunkId);
  const ot = clamp(branch.originY / trunk.heightCm, 0, 1);
  const tf = trunkFrameAtOf(tree, branch.trunkId, ot);
  const trunkR = trunkRadiusAt(trunk, ot);
  const ca0 = dcos(branch.angle);
  const sa0 = dsin(branch.angle);
  return vec3(
    tf.pos.x + (ca0 * tf.normal.x + sa0 * tf.binormal.x) * trunkR,
    tf.pos.y + (ca0 * tf.normal.y + sa0 * tf.binormal.y) * trunkR,
    tf.pos.z + (ca0 * tf.normal.z + sa0 * tf.binormal.z) * trunkR,
  );
}

/**
 * The turn a twig inherits from its parent's wire bend at the twig's base: the
 * parent's vertical bend about its vAxis, then its horizontal bend about world
 * z, both scaled by how far along the parent the twig sits, then the turn the
 * parent itself inherits, so a twig at any order follows every wired branch
 * it grows from. Undefined for trunk branches and for a twig with no bent
 * branch below it, which leave the heading as stored.
 */
function parentTurn(tree: BonsaiTree, branch: Branch): ((v: Vec3) => Vec3) | undefined {
  const parent = parentBranch(tree, branch);
  if (parent === undefined) return undefined;
  const outer = parentTurn(tree, parent);
  if (Math.abs(parent.bend) < 0.001 && Math.abs(parent.bendV) < 0.001) return outer;
  const along = parent.length > 0 ? clamp(branch.originY / parent.length, 0, 1) : 0;
  const vAxis = vec3(dsin(parent.angle), -dcos(parent.angle), 0);
  const zAxis = vec3(0, 0, 1);
  const own = (v: Vec3): Vec3 =>
    vec3Rotate(vec3Rotate(v, vAxis, parent.bendV * along), zAxis, parent.bend * along);
  return outer === undefined ? own : (v) => outer(own(v));
}

/**
 * Point at fractional length `tAlong` along a branch, from `branchBase`. With bendV = 0 this is
 * the closed-form circular-arc integral plus a linear 0.25 z lift; otherwise a
 * 12-step numerical integration of the V-then-H rotated tangent. A twig's
 * displacement from its base is then turned by its parent's bend at the base
 * (`parentTurn`), so a twig follows the wired branch it grows from.
 */
export function branchPoint(tree: BonsaiTree, branch: Branch, tAlong: number): Vec3 {
  const ca0 = dcos(branch.angle);
  const sa0 = dsin(branch.angle);
  const { x: ox, y: oy, z: oz } = branchBase(tree, branch);

  const lengthM = (branch.length / 100) * DISPLAY_SCALE;
  const bendV = branch.bendV;

  let hx = 0;
  let hy = 0;
  let hz = 0;
  if (Math.abs(bendV) < 0.001) {
    // Pure horizontal: closed-form arc integral + linear z lift.
    if (Math.abs(branch.bend) < 0.001) {
      hx = lengthM * tAlong * ca0;
      hy = lengthM * tAlong * sa0;
    } else {
      // integral of cos(a0 + k s) ds = (1/k) * (sin(a0 + k s) - sin(a0))
      // Convert k from rad to deg via the (180/pi) factor.
      const angleT = branch.angle + branch.bend * tAlong;
      const scale = (lengthM / branch.bend) * (180 / Math.PI);
      hx = scale * (dsin(angleT) - dsin(branch.angle));
      hy = scale * (-dcos(angleT) + dcos(branch.angle));
    }
    hz = lengthM * tAlong * 0.25;
  } else {
    // Mixed bend: numerical integration. T0 stays unnormalised (mag
    // sqrt(1.0625)) so its z component matches the legacy 0.25 lift.
    const vAxis = vec3(sa0, -ca0, 0);
    const zAxis = vec3(0, 0, 1);
    const T0 = vec3(ca0, sa0, 0.25);
    const steps = 12;
    const ds = (lengthM * tAlong) / steps;
    for (let i = 0; i < steps; i++) {
      const u = ((i + 0.5) / steps) * tAlong;
      const Tv = vec3Rotate(T0, vAxis, bendV * u);
      const T = vec3Rotate(Tv, zAxis, branch.bend * u);
      hx += T.x * ds;
      hy += T.y * ds;
      hz += T.z * ds;
    }
  }

  const turn = parentTurn(tree, branch);
  if (turn !== undefined) {
    const d = turn(vec3(hx, hy, hz));
    return vec3(ox + d.x, oy + d.y, oz + d.z);
  }
  return vec3(ox + hx, oy + hy, oz + hz);
}

/**
 * Frame at fractional length `t` along the branch. With bendV = 0 the frame is
 * closed-form (cos/sin direct). With bendV != 0, rotate the initial unit frame
 * by R_v then R_h: same composition order as the position integral above, so
 * the tangent here matches the integrand exactly. A twig's frame is then
 * turned by its parent's bend at the base, as its points are.
 */
export function branchFrameAt(tree: BonsaiTree, branch: Branch, t: number): Frame {
  const frame = ownFrameAt(tree, branch, t);
  const turn = parentTurn(tree, branch);
  if (turn === undefined) return frame;
  return {
    pos: frame.pos,
    tangent: turn(frame.tangent),
    normal: turn(frame.normal),
    binormal: turn(frame.binormal),
  };
}

function ownFrameAt(tree: BonsaiTree, branch: Branch, t: number): Frame {
  const pos = branchPoint(tree, branch, t);

  const bendV = branch.bendV;
  const ca0 = dcos(branch.angle);
  const sa0 = dsin(branch.angle);
  const inv = 1 / Math.sqrt(1.0625);

  if (Math.abs(bendV) < 0.001) {
    // Pure horizontal: closed-form rotation of the initial frame.
    const angleT = branch.angle + branch.bend * t;
    const ca = dcos(angleT);
    const sa = dsin(angleT);
    return {
      pos,
      tangent: vec3(ca * inv, sa * inv, 0.25 * inv),
      normal: vec3(-sa, ca, 0),
      binormal: vec3(-0.25 * ca * inv, -0.25 * sa * inv, inv),
    };
  }

  // Mixed: rotate initial T0/N0/B0 by R_v(bendV*t) then R_h(bend*t).
  const vAxis = vec3(sa0, -ca0, 0);
  const zAxis = vec3(0, 0, 1);
  const T0 = vec3(ca0 * inv, sa0 * inv, 0.25 * inv);
  const N0 = vec3(-sa0, ca0, 0);
  const B0 = vec3(-0.25 * ca0 * inv, -0.25 * sa0 * inv, inv);

  const av = bendV * t;
  const ah = branch.bend * t;

  const Tv = vec3Rotate(T0, vAxis, av);
  const Nv = vec3Rotate(N0, vAxis, av);
  const Bv = vec3Rotate(B0, vAxis, av);

  return {
    pos,
    tangent: vec3Rotate(Tv, zAxis, ah),
    normal: vec3Rotate(Nv, zAxis, ah),
    binormal: vec3Rotate(Bv, zAxis, ah),
  };
}
