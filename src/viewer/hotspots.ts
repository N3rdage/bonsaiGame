/**
 * The viewer's interaction state and hotspots, as plain data. Pure: no three.js
 * import; screen projection is passed in where it is needed.
 *
 * Ported from archive/gamemaker/objects/obj_viewer_3d: Create_0 for the mode
 * defaults, Step_0 for the no-drag strip, and Draw_64 for the branch and trunk
 * hotspots (`_draw_branch_hotspots`, `_draw_trunk_hotspots`) and the two
 * direction helpers (`_branch_bend_sign`, `_trunk_bend_world_angle`). Nothing
 * here mutates the tree.
 */

import { BRANCH_BEND_PER_CLICK, branchPoint, trunkFrameAtOf } from '../sim/geometry';
import { trunkShapeOf } from '../sim/tree';
import type { BonsaiTree, Branch, Vec3 } from '../sim/types';
import type { Rgb } from './potPalette';
import { MIN_TAP_CSS } from './tapTarget';

export type ViewerMode = 'view' | 'wire' | 'clip' | 'pinch' | 'prune';
/** What a click does in wire mode. */
export type WireAction = 'bend' | 'remove' | 'raise';
/** What a click does in prune mode: cut the branch off, or leave it as dead wood (jin). */
export type PruneAction = 'remove' | 'jin';
/** What a click does in clip mode: clip the branch shorter, or strip its leaves. */
export type ClipAction = 'clip' | 'strip';
/** Screen-relative bend direction, shared by trunk and branch bends. */
export type BendDir = 'up' | 'left' | 'down' | 'right';

export interface ViewerUiState {
  mode: ViewerMode;
  wireAction: WireAction;
  pruneAction: PruneAction;
  clipAction: ClipAction;
  bendDir: BendDir;
  /** Wire + bend: show hotspots on branches that already carry wire. */
  showWired: boolean;
  /** Wire + bend: show hotspots on branches without wire. */
  showUnwired: boolean;
}

export function createViewerUiState(): ViewerUiState {
  return {
    mode: 'view',
    wireAction: 'bend',
    pruneAction: 'remove',
    clipAction: 'clip',
    bendDir: 'left',
    showWired: true,
    showUnwired: true,
  };
}

/** CSS px at the top of the viewer where a pointer-down never starts a drag (the toolbar). */
export const UI_STRIP_HEIGHT = 60;
/** Wire, clip and prune modes add a sub-row of toggles below the toolbar, so their strip is taller. */
export const UI_STRIP_HEIGHT_WIRE = 124;

export function uiStripHeight(mode: ViewerMode): number {
  return mode === 'wire' || mode === 'clip' || mode === 'prune'
    ? UI_STRIP_HEIGHT_WIRE
    : UI_STRIP_HEIGHT;
}

/** CSS px at the top of the canvas the tree is framed below: nothing in view mode, the toolbar strip in a tool mode. */
export function frameTopInset(mode: ViewerMode): number {
  return mode === 'view' ? 0 : uiStripHeight(mode);
}

/** Branch hotspots sit this far along the branch. */
export const BRANCH_HOTSPOT_T = 0.7;
/** Trunk hotspots: this many, evenly spaced between the two arc fractions below. */
export const TRUNK_HOTSPOT_COUNT = 4;
export const TRUNK_HOTSPOT_T_LO = 0.2;
export const TRUNK_HOTSPOT_T_HI = 0.8;

/** Hotspot circle radius in CSS px, idle and hovered. */
export const HOTSPOT_RADIUS = 8;
export const HOTSPOT_RADIUS_HOVER = 12;
/** Each hotspot's hover and click circle, `MIN_TAP_CSS` across. */
export const HOTSPOT_HIT_RADIUS = MIN_TAP_CSS / 2;
export const HOTSPOT_ALPHA = 0.6;
export const HOTSPOT_ALPHA_HOVER = 0.9;

export const CLIP_HOTSPOT_COLOR: Rgb = { r: 255, g: 200, b: 80 };
export const PINCH_HOTSPOT_COLOR: Rgb = { r: 200, g: 150, b: 255 };
export const PRUNE_HOTSPOT_COLOR: Rgb = { r: 255, g: 100, b: 100 };
/** Prune + make jin: bleached like the dead wood it makes. */
export const JIN_HOTSPOT_COLOR: Rgb = { r: 235, g: 228, b: 210 };
export const WIRE_REMOVE_HOTSPOT_COLOR: Rgb = { r: 255, g: 130, b: 40 };
/** Wire + bend on a branch that already carries wire. */
export const WIRE_BEND_WIRED_HOTSPOT_COLOR: Rgb = { r: 255, g: 180, b: 80 };
/** Wire + bend on a branch without wire. */
export const WIRE_BEND_UNWIRED_HOTSPOT_COLOR: Rgb = { r: 100, g: 200, b: 255 };
export const TRUNK_HOTSPOT_COLOR: Rgb = { r: 120, g: 220, b: 140 };

/** Degrees the branch's bend is nudged by to find which sign moves its tip the chosen way. */
export const BEND_SIGN_PROBE_DEG = 5;

/** A point on screen in CSS px, y growing downward. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * The point whose centre is nearest `tap`, among those within `radius` of it
 * (inclusive). A tie goes to the earlier point; none in reach gives undefined.
 */
export function nearestHotspot<T extends ScreenPoint>(
  points: readonly T[],
  tap: ScreenPoint,
  radius = HOTSPOT_HIT_RADIUS,
): T | undefined {
  let best: T | undefined;
  let bestDistance = Infinity;
  for (const point of points) {
    const distance = Math.hypot(point.x - tap.x, point.y - tap.y);
    if (distance <= radius && distance < bestDistance) {
      best = point;
      bestDistance = distance;
    }
  }
  return best;
}

export interface WorldHotspot {
  kind: 'branch' | 'trunk';
  /** Branch index for a branch hotspot; for a trunk one, 0-based slot up the trunks, the main trunk's first. */
  id: number;
  /** The trunk a trunk hotspot sits on (-1 main, else a secondary's index); the branch's for a branch one. */
  trunkId: number;
  label: string;
  /** Fraction along the branch or the trunk's arc where it sits. */
  t: number;
  /** World position in display units (not yet mirrored into viewer space). */
  world: Vec3;
  color: Rgb;
}

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

function branchVisible(branch: Branch, ui: ViewerUiState): boolean {
  // Dead wood has no soft tip to pinch and no leaves to strip, and is jin already; only a trunk
  // branch can be made jin (`jinBranch` refuses twigs).
  if (ui.mode === 'prune' && ui.pruneAction === 'jin')
    return !branch.dead && branch.parentId === -1;
  if (ui.mode === 'pinch' || (ui.mode === 'clip' && ui.clipAction === 'strip')) return !branch.dead;
  if (ui.mode !== 'wire') return true;
  if (ui.wireAction === 'remove') return branch.wired;
  // Only a live branch on the main trunk can be raised (`raiseTrunkCheck`);
  // the high ones still show, so a click says why they cannot.
  if (ui.wireAction === 'raise')
    return !branch.dead && branch.parentId === -1 && branch.trunkId === -1;
  return branch.wired ? ui.showWired : ui.showUnwired;
}

function branchColor(branch: Branch, ui: ViewerUiState): Rgb {
  if (ui.mode === 'clip') return CLIP_HOTSPOT_COLOR;
  if (ui.mode === 'pinch') return PINCH_HOTSPOT_COLOR;
  if (ui.mode === 'prune')
    return ui.pruneAction === 'jin' ? JIN_HOTSPOT_COLOR : PRUNE_HOTSPOT_COLOR;
  if (ui.wireAction === 'remove') return WIRE_REMOVE_HOTSPOT_COLOR;
  if (ui.wireAction === 'raise') return TRUNK_HOTSPOT_COLOR;
  return branch.wired ? WIRE_BEND_WIRED_HOTSPOT_COLOR : WIRE_BEND_UNWIRED_HOTSPOT_COLOR;
}

/** Hotspots shown in the current mode, in world space, branch ones first. */
export function hotspotWorldPoints(tree: BonsaiTree, ui: ViewerUiState): WorldHotspot[] {
  if (ui.mode === 'view') return [];
  const hotspots: WorldHotspot[] = [];
  tree.branches.forEach((branch, i) => {
    if (!branchVisible(branch, ui)) return;
    hotspots.push({
      kind: 'branch',
      id: i,
      trunkId: branch.trunkId,
      label: String(i),
      t: BRANCH_HOTSPOT_T,
      world: branchPoint(tree, branch, BRANCH_HOTSPOT_T),
      color: branchColor(branch, ui),
    });
  });
  if (ui.mode === 'wire' && ui.wireAction === 'bend') {
    for (let trunkId = -1; trunkId < tree.secondaryTrunks.length; trunkId++) {
      const heightCm = trunkShapeOf(tree, trunkId).heightCm;
      for (let i = 0; i < TRUNK_HOTSPOT_COUNT; i++) {
        const t = lerp(TRUNK_HOTSPOT_T_LO, TRUNK_HOTSPOT_T_HI, i / (TRUNK_HOTSPOT_COUNT - 1));
        hotspots.push({
          kind: 'trunk',
          id: (trunkId + 1) * TRUNK_HOTSPOT_COUNT + i,
          trunkId,
          label: String(Math.round(t * heightCm)),
          t,
          world: trunkFrameAtOf(tree, trunkId, t).pos,
          color: TRUNK_HOTSPOT_COLOR,
        });
      }
    }
  }
  return hotspots;
}

/**
 * World XY angle (degrees) for a trunk bend in a screen direction at camera
 * `yaw`. Up is away from the camera, down toward it; left and right are
 * swapped from the naive derivation by the prototype's left-handed view (see
 * `toViewerSpace`). Independent of pitch: trunk bends stay horizontal.
 */
export function trunkBendWorldAngle(dir: BendDir, yaw: number): number {
  switch (dir) {
    case 'right':
      return -90 - yaw;
    case 'left':
      return 90 - yaw;
    case 'up':
      return 180 - yaw;
    case 'down':
      return -yaw;
  }
}

const SCREEN_DIRECTION: Record<BendDir, ScreenPoint> = {
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
  // Screen y grows downward.
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

/**
 * Sign of a branch bend increment that moves the tip toward `dir` on screen:
 * nudges the named bend (`h` for `bend`, `v` for `bendV`) on a copy of the
 * branch, projects the tip before and after, and compares the motion with the
 * direction. Falls back to +1 when either projection is off screen.
 */
export function branchBendSign(
  tree: BonsaiTree,
  branch: Branch,
  dir: BendDir,
  axis: 'h' | 'v',
  project: (p: Vec3) => ScreenPoint | undefined,
): 1 | -1 {
  const probe: Branch =
    axis === 'v'
      ? { ...branch, bendV: branch.bendV + BEND_SIGN_PROBE_DEG }
      : { ...branch, bend: branch.bend + BEND_SIGN_PROBE_DEG };
  const before = project(branchPoint(tree, branch, 1));
  const after = project(branchPoint(tree, probe, 1));
  if (before === undefined || after === undefined) return 1;
  const target = SCREEN_DIRECTION[dir];
  const dot = (after.x - before.x) * target.x + (after.y - before.y) * target.y;
  return dot >= 0 ? 1 : -1;
}

/** Up and down bend the branch vertically (`bendV`); left and right horizontally (`bend`). */
export function bendAxis(dir: BendDir): 'h' | 'v' {
  return dir === 'up' || dir === 'down' ? 'v' : 'h';
}

/**
 * The bends a wire-mode click asks `applyWire` for: one `BRANCH_BEND_PER_CLICK`
 * step of `sign` (from `branchBendSign`) on the axis `dir` names, the other
 * bend kept as it is.
 */
export function branchBendTarget(
  branch: Branch,
  dir: BendDir,
  sign: 1 | -1,
): { bend: number; bendV: number } {
  const delta = sign * BRANCH_BEND_PER_CLICK;
  return bendAxis(dir) === 'v'
    ? { bend: branch.bend, bendV: branch.bendV + delta }
    : { bend: branch.bend + delta, bendV: branch.bendV };
}
