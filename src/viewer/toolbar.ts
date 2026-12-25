/**
 * The viewer's toolbar, wire sub-row, help lines and wire-age captions, as
 * plain data. Pure: no three.js or DOM import; `ViewerToolbar.ts` draws it.
 *
 * Ported from archive/gamemaker/objects/obj_viewer_3d/Draw_64.gml (toolbar,
 * sub-row, help text and the hotspot age caption) and the `ui_button` and
 * `ui_toggle` looks in archive/gamemaker/scripts/scr_ui/scr_ui.gml.
 */

import { BRANCH_BEND_PER_CLICK, TRUNK_BEND_PER_EVENT } from '../sim/geometry';
import { STRIP_BOOST_DAYS } from '../sim/growth';
import type { WireRefusal } from '../sim/pots';
import { getSpecies } from '../sim/species';
import { seasonForDay } from '../sim/seasons';
import { deadBranchCount } from '../sim/tree';
import {
  MAX_DEAD_BRANCHES,
  MAX_SECONDARY_TRUNKS,
  PINCH_COOLDOWN_DAYS,
  PINCH_REMOVES_CM,
  STRIP_SEASONS,
  STRIP_VITALITY_COST,
  RAISE_SEASONS,
  WIRE_SET_DAYS,
  activeWireForBranch,
  isPruneSeason,
  type PinchStatus,
  type RaiseStatus,
  type StripStatus,
} from '../sim/training';
import type { BonsaiTree } from '../sim/types';
import {
  uiStripHeight,
  type BendDir,
  type ClipAction,
  type PruneAction,
  type ViewerMode,
  type ViewerUiState,
  type WireAction,
} from './hotspots';
import type { ViewerLook } from './classicLook';
import { withCloseKey, type CloseKey } from '../world/closeKey';
import type { Rgb } from './potPalette';
import { MIN_TAP_CSS, MIN_TAP_GAP_CSS } from './tapTarget';

export const TOOLBAR_BG: Rgb = { r: 25, g: 30, b: 25 };
export const TOOLBAR_BG_ALPHA = 0.85;

/** Tree info: left edge, first line's top, and the second line 22 px below (y 10 and 32). */
export const INFO_LEFT = 16;
export const INFO_TOP = 10;
export const INFO_LINE_HEIGHT = 22;

export const BUTTON_TOP = 12;
export const BUTTON_HEIGHT = MIN_TAP_CSS;
export const MODE_BUTTON_WIDTH = 84;
export const MODE_BUTTON_GAP = MIN_TAP_GAP_CSS;
export const EXIT_BUTTON_WIDTH = 100;
/** The mode group ends this far before the Exit button. */
export const EXIT_GAP = 16;
/** Exit sits at `width - 120` and is 100 wide, so 20 px from the right edge. */
export const EXIT_RIGHT = 20;
/**
 * The camera column (zoom in, zoom out, reset) at the right edge, vertically
 * centred: square buttons as tall as the toolbar's, in line with Exit.
 */
export const CAMERA_BUTTON_SIZE = BUTTON_HEIGHT;
export const CAMERA_BUTTON_GAP = MIN_TAP_GAP_CSS;
export const CAMERA_BUTTONS_RIGHT = EXIT_RIGHT;
export const SELECTED_OUTLINE: Rgb = { r: 100, g: 140, b: 80 };
export const SELECTED_OUTLINE_WIDTH = 2;

/** `ui_button`, and `ui_toggle` when selected. */
export const BUTTON_FILL: Rgb = { r: 80, g: 110, b: 70 };
export const BUTTON_FILL_HOVER: Rgb = { r: 120, g: 150, b: 100 };
export const BUTTON_BORDER: Rgb = { r: 255, g: 255, b: 255 };
export const BUTTON_TEXT: Rgb = { r: 255, g: 255, b: 255 };
/** `ui_toggle` when not selected: outline only, tinted text, a faint fill on hover. */
export const TOGGLE_TEXT: Rgb = { r: 180, g: 200, b: 170 };
export const TOGGLE_FILL_HOVER: Rgb = { r: 50, g: 70, b: 50 };

/** The sub-row starts a tap gap below the toolbar buttons. */
export const SUBROW_TOP = BUTTON_TOP + BUTTON_HEIGHT + MIN_TAP_GAP_CSS;
export const SUBROW_HEIGHT = MIN_TAP_CSS;
export const SUBROW_GAP = MIN_TAP_GAP_CSS;
export const SUBROW_SEPARATOR = 24;
export const SUBROW_LABEL_WIDTH = 50;
/** Wire mode's Bend, Remove and Raise toggles: 'Remove' at 14 px monospace is about 51 px. */
export const ACTION_TOGGLE_WIDTH = 60;
/** Clip mode's Clip and Strip toggles, and prune mode's Remove and Make jin. */
export const CUT_TOGGLE_WIDTH = 92;
export const DIR_TOGGLE_WIDTH = 56;
/** 'Unwired' at 14 px monospace is about 59 px. */
export const SHOW_TOGGLE_WIDTH = 72;
/** The group separator on viewports narrower than `SUBROW_ONE_LINE_WIDTH`. */
export const SUBROW_SEPARATOR_NARROW = 12;
/**
 * The bend sub-row (the Action group's three toggles, then the Bend and Show
 * groups) on one line at `SUBROW_SEPARATOR`, edge to edge: 818 px, so it fits
 * a phone in landscape (the S22 Ultra is 824 px wide) and the toolbar stays
 * 110 px tall. Below it the narrow separator keeps the row on one line down
 * to 794 px.
 */
export const SUBROW_ONE_LINE_WIDTH =
  3 * SUBROW_LABEL_WIDTH +
  3 * (SUBROW_GAP + ACTION_TOGGLE_WIDTH) +
  4 * (SUBROW_GAP + DIR_TOGGLE_WIDTH) +
  2 * (SUBROW_GAP + SHOW_TOGGLE_WIDTH) +
  2 * SUBROW_SEPARATOR;

/** The sub-row's group separator for a viewport `viewportWidth` CSS px wide. */
export function subRowSeparator(viewportWidth: number): number {
  return viewportWidth < SUBROW_ONE_LINE_WIDTH ? SUBROW_SEPARATOR_NARROW : SUBROW_SEPARATOR;
}

/** Sub-row labels and the help lines. */
export const LABEL_COLOR: Rgb = { r: 180, g: 180, b: 180 };

/** Tops of the help lines, measured up from the bottom edge. */
export const HELP_WIRE_FROM_BOTTOM = 44;
export const HELP_FROM_BOTTOM = 24;

/** The wire-age caption's top sits this far below the hotspot circle. */
export const CAPTION_GAP = 4;

export function exitLabel(key: CloseKey | undefined): string {
  return withCloseKey('Exit', key);
}
export const CAMERA_HELP =
  'Drag to rotate  |  Right-drag to pan  |  Pinch or scroll to zoom  |  Reset button or R';
/** Prune mode's note while `isPruneSeason` refuses the game's day (the inspector's `Repot: requires spring`). */
export const PRUNE_OUT_OF_SEASON = 'Prune: requires winter';

export type CameraAction = 'in' | 'out' | 'reset';

/** The camera column, top to bottom: label, accessible name and `data-camera` value. */
export const CAMERA_BUTTONS: readonly (readonly [CameraAction, string, string])[] = [
  ['in', '+', 'Zoom in'],
  ['out', '−', 'Zoom out'],
  ['reset', 'R', 'Reset camera'],
];

/** The look toggle (bottom right, view mode, only when the two looks differ): its label and the two looks. */
export const LOOK_LABEL = 'Look:';
export const LOOK_BUTTONS: readonly (readonly [ViewerLook, string])[] = [
  ['new', 'New'],
  ['old', 'Old'],
];
export const LOOK_TOGGLE_WIDTH = 64;
/** Gap between the look toggle's bottom edge and the viewport's: clear of the help line. */
export const LOOK_BOTTOM = 56;
/**
 * The finish toggle (view mode, a pot of junipers, maples or pines): its label and the two finishes, at
 * the bottom left on the look toggle's row (same bottom), where it stays clear
 * of the pot in the middle of the page and of the look toggle at the right.
 */
export const FINISH_LABEL = 'Finish:';
export const FINISH_TOGGLE_WIDTH = 64;
/** The finish toggle's left edge, from the viewport's: the camera column's margin, mirrored. */
export const FINISH_LEFT = CAMERA_BUTTONS_RIGHT;
/** The finish toggle's row: 'Finish:' at 14 px monospace is about 59 px, plus two toggles and two gaps. */
export const FINISH_ROW_WIDTH = 59 + 2 * (MIN_TAP_GAP_CSS + FINISH_TOGGLE_WIDTH);

export type PreviewCameraAction = 'left' | 'right' | CameraAction;

/** The notebook preview's camera buttons, left to right: label, accessible name and `data-camera` value. */
export const PREVIEW_CAMERA_BUTTONS: readonly (readonly [PreviewCameraAction, string, string])[] = [
  ['left', '<', 'Spin left'],
  ['right', '>', 'Spin right'],
  ['in', '+', 'Zoom in'],
  ['out', '−', 'Zoom out'],
  ['reset', 'R', 'Reset camera'],
];
/** A preview camera button's side in CSS px. */
export const PREVIEW_BUTTON_SIZE = MIN_TAP_CSS;
export const PREVIEW_BUTTON_GAP = MIN_TAP_GAP_CSS;
/** Space between the preview's bottom edge and its buttons, CSS px. */
export const PREVIEW_BUTTONS_INSET = 4;
/** Height of the preview's bottom strip, CSS px: the buttons and their inset, below the tree. */
export const PREVIEW_BUTTONS_STRIP = PREVIEW_BUTTON_SIZE + 2 * PREVIEW_BUTTONS_INSET;

export interface ModeButton {
  mode: ViewerMode;
  label: string;
  selected: boolean;
}

export type ShowFilter = 'wired' | 'unwired';

interface Toggle<K extends string, V extends string> {
  kind: K;
  value: V;
  label: string;
  selected: boolean;
}

/** A sub-row toggle; `kind` names its data attribute (`data-action`, `data-cut`, `data-dir`, `data-show`). */
export type ToolbarToggle =
  | Toggle<'action', WireAction>
  | Toggle<'clipcut', ClipAction>
  | Toggle<'cut', PruneAction>
  | Toggle<'dir', BendDir>
  | Toggle<'show', ShowFilter>;

export interface SubRowGroup {
  label: string;
  toggleWidth: number;
  toggles: ToolbarToggle[];
}

export interface ToolbarModel {
  /** The background strip's height: the canvas's no-drag strip. */
  height: number;
  info: readonly [string, string];
  modes: ModeButton[];
  /** Wire, clip and prune modes only; empty otherwise. */
  subRow: SubRowGroup[];
  /** Bottom help lines, top to bottom. */
  help: string[];
  /** Caption under each branch's hotspot, by branch index; '' for none. */
  branchCaptions: string[];
}

const MODES: readonly (readonly [ViewerMode, string])[] = [
  ['view', 'View (V)'],
  ['wire', 'Wire (W)'],
  ['clip', 'Clip (C)'],
  ['pinch', 'Pinch (N)'],
  ['prune', 'Prune (P)'],
];

const DIRS: readonly (readonly [BendDir, string])[] = [
  ['up', 'Up'],
  ['left', 'Left'],
  ['down', 'Down'],
  ['right', 'Right'],
];

/** `Nd`, marked early while the wire has not set. */
export function wireAgeCaption(ageDays: number): string {
  return ageDays < WIRE_SET_DAYS ? `${String(ageDays)}d (early)` : `${String(ageDays)}d`;
}

export function treeInfo(tree: BonsaiTree): readonly [string, string] {
  const name = getSpecies(tree.speciesKey).displayName;
  return [
    tree.name === '' ? name : `${name} "${tree.name}"`,
    `Age: ${String(tree.ageDays)}d  |  Height: ${tree.trunk.heightCm.toFixed(1)}cm`,
  ];
}

/** The tree chooser's label for the tree shown among a forest's `count` trees: its name, with its place. */
export function chooserLabel(tree: BonsaiTree, index: number, count: number): string {
  const name = tree.name === '' ? getSpecies(tree.speciesKey).displayName : tree.name;
  return `${name} ${String(index + 1)}/${String(count)}`;
}

/** The index `delta` steps from `index` among `count` trees, wrapping round. */
export function cycleIndex(index: number, delta: number, count: number): number {
  return (((index + delta) % count) + count) % count;
}

function subRow(ui: ViewerUiState): SubRowGroup[] {
  if (ui.mode === 'clip') {
    const cut = (value: ClipAction, label: string): ToolbarToggle => ({
      kind: 'clipcut',
      value,
      label,
      selected: ui.clipAction === value,
    });
    return [
      {
        label: 'Cut:',
        toggleWidth: CUT_TOGGLE_WIDTH,
        toggles: [cut('clip', 'Clip'), cut('strip', 'Strip')],
      },
    ];
  }
  if (ui.mode === 'prune') {
    const cut = (value: PruneAction, label: string): ToolbarToggle => ({
      kind: 'cut',
      value,
      label,
      selected: ui.pruneAction === value,
    });
    return [
      {
        label: 'Cut:',
        toggleWidth: CUT_TOGGLE_WIDTH,
        toggles: [cut('remove', 'Remove'), cut('jin', 'Make jin')],
      },
    ];
  }
  if (ui.mode !== 'wire') return [];
  const action: SubRowGroup = {
    label: 'Action:',
    toggleWidth: ACTION_TOGGLE_WIDTH,
    toggles: [
      { kind: 'action', value: 'bend', label: 'Bend', selected: ui.wireAction === 'bend' },
      { kind: 'action', value: 'remove', label: 'Remove', selected: ui.wireAction === 'remove' },
      { kind: 'action', value: 'raise', label: 'Raise', selected: ui.wireAction === 'raise' },
    ],
  };
  if (ui.wireAction !== 'bend') return [action];
  return [
    action,
    {
      label: 'Bend:',
      toggleWidth: DIR_TOGGLE_WIDTH,
      toggles: DIRS.map(([value, label]) => ({
        kind: 'dir',
        value,
        label,
        selected: ui.bendDir === value,
      })),
    },
    {
      label: 'Show:',
      toggleWidth: SHOW_TOGGLE_WIDTH,
      toggles: [
        { kind: 'show', value: 'wired', label: 'Wired', selected: ui.showWired },
        { kind: 'show', value: 'unwired', label: 'Unwired', selected: ui.showUnwired },
      ],
    },
  ];
}

/** Pinch mode's help line: what a click does, or how the last pinch went. */
export function pinchHelp(last: PinchStatus | undefined): string {
  const cm = String(PINCH_REMOVES_CM);
  const days = String(PINCH_COOLDOWN_DAYS);
  switch (last) {
    case 'ok':
      return `Pinched: the tip is ${cm} cm shorter`;
    case 'twig':
      return `Pinched: the tip is ${cm} cm shorter and a new twig started`;
    case 'cooling':
      return `That branch was pinched in the last ${days} days: let it grow first`;
    default:
      return `Click a branch to pinch its tip (${cm} cm, once in ${days} days)`;
  }
}

/** Clip mode's help line with Strip chosen: what a click does, or how the last strip went. */
export function stripHelp(day: number, last: StripStatus | undefined): string {
  const seasons = STRIP_SEASONS.join(' or ');
  const cost = String(STRIP_VITALITY_COST);
  if (!STRIP_SEASONS.includes(seasonForDay(day))) {
    return `Strip: requires ${seasons}`;
  }
  switch (last) {
    case 'ok':
      return `Stripped: the leaves grow back, and finer twigs sprout for ${String(STRIP_BOOST_DAYS)} days  |  -${cost} vitality`;
    case 'bare':
      return 'That branch has no leaves to strip, so nothing was spent';
    default:
      return `Click a branch to strip its leaves (${seasons}, ${cost} vitality each)`;
  }
}

/** Wire mode's help line after a refused bend: why, and that no wire was used. */
const WIRE_REFUSAL_HELP: Record<WireRefusal, string> = {
  'into-pot': 'That bend would push the trunk into the pot, so no wire was used',
  'dead-wood': 'That branch is jin: dead wood takes no wire, so none was used',
};

/** Wire mode's help line after a refused raise: why, and that no wire was used. */
const RAISE_REFUSAL_HELP: Record<Exclude<RaiseStatus, 'ok' | 'no_branch'>, string> = {
  jin: 'That branch is jin: dead wood cannot become a trunk, so no wire was used',
  twig: 'A twig is too slight to become a trunk, so no wire was used',
  too_high: "Only a branch from the main trunk's lowest third can be raised, so no wire was used",
  full: `This tree has ${String(MAX_SECONDARY_TRUNKS)} trunks beside the main one, the most it can, so no wire was used`,
  out_of_season: `A trunk can be raised only in ${RAISE_SEASONS.join(' or ')}, so no wire was used`,
  no_wire: 'Raising a trunk takes 1 wire, and there is none',
};

/** Wire mode's help line with Raise chosen: what a click does, or how the last raise went. */
export function raiseHelp(last: RaiseStatus | undefined, wireStock: number): string {
  switch (last) {
    case 'ok':
      return 'Raised: that branch is now a trunk';
    case undefined:
    case 'no_branch': {
      const out = wireStock <= 0 ? '  (out)' : '';
      return `Click a low branch to raise it as a trunk (1 wire, ${RAISE_SEASONS.join(' or ')})  |  Wire: ${String(wireStock)}${out}`;
    }
    default:
      return RAISE_REFUSAL_HELP[last];
  }
}

/** Prune mode's help line in winter: what a click does. */
export const PRUNE_HELP: Record<PruneAction, string> = {
  remove: 'Click a branch to cut it off with its twigs',
  jin: 'Click a branch to make it jin: it stays as bare, bleached dead wood',
};

/** Prune mode's help line in winter, Make jin chosen, when the tree already carries all the jin it can. */
const JIN_FULL_HELP = `This tree carries ${String(MAX_DEAD_BRANCHES)} jins, the most it can: prune one away to make another`;

function helpLines(
  ui: ViewerUiState,
  wireStock: number,
  day: number,
  pinch: PinchStatus | undefined,
  refusal: WireRefusal | undefined,
  jinFull: boolean,
  raise: RaiseStatus | undefined,
  strip: StripStatus | undefined,
): string[] {
  if (ui.mode === 'clip' && ui.clipAction === 'strip') return [stripHelp(day, strip), CAMERA_HELP];
  if (ui.mode === 'prune') {
    if (!isPruneSeason(day)) return [PRUNE_OUT_OF_SEASON, CAMERA_HELP];
    const first = ui.pruneAction === 'jin' && jinFull ? JIN_FULL_HELP : PRUNE_HELP[ui.pruneAction];
    return [first, CAMERA_HELP];
  }
  if (ui.mode === 'pinch') return [pinchHelp(pinch), CAMERA_HELP];
  if (ui.mode !== 'wire') return [CAMERA_HELP];
  if (ui.wireAction === 'raise') return [raiseHelp(raise, wireStock), CAMERA_HELP];
  const what =
    ui.wireAction === 'bend'
      ? `Click branch or trunk to bend (${String(BRANCH_BEND_PER_CLICK)}° per click on branches, ${String(TRUNK_BEND_PER_EVENT)}° on trunks)`
      : 'Click a wired branch to remove its wire';
  const out = wireStock <= 0 ? '  (out)' : '';
  if (ui.wireAction === 'bend' && refusal !== undefined) {
    return [WIRE_REFUSAL_HELP[refusal], CAMERA_HELP];
  }
  return [`${what}  |  Wire: ${String(wireStock)}${out}`, CAMERA_HELP];
}

function branchCaptions(tree: BonsaiTree, ui: ViewerUiState, day: number): string[] {
  return tree.branches.map((branch, i) => {
    if (ui.mode !== 'wire' || !branch.wired) return '';
    const wire = activeWireForBranch(tree, i);
    return wireAgeCaption(wire === undefined ? 0 : day - wire.appliedDay);
  });
}

export function buildToolbarModel(
  tree: BonsaiTree,
  ui: ViewerUiState,
  wireStock: number,
  day: number,
  pinch?: PinchStatus,
  refusal?: WireRefusal,
  raise?: RaiseStatus,
  strip?: StripStatus,
): ToolbarModel {
  return {
    height: uiStripHeight(ui.mode),
    info: treeInfo(tree),
    modes: MODES.map(([mode, label]) => ({ mode, label, selected: ui.mode === mode })),
    subRow: subRow(ui),
    help: helpLines(
      ui,
      wireStock,
      day,
      pinch,
      refusal,
      deadBranchCount(tree) >= MAX_DEAD_BRANCHES,
      raise,
      strip,
    ),
    branchCaptions: branchCaptions(tree, ui, day),
  };
}

export function rgb({ r, g, b }: Rgb): string {
  return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
}

export function px(n: number): string {
  return `${String(n)}px`;
}

/** The numbers above as CSS custom properties, for the rules in index.html. */
export function toolbarCssVars(): Record<string, string> {
  const { r, g, b } = TOOLBAR_BG;
  const helpLine = HELP_WIRE_FROM_BOTTOM - HELP_FROM_BOTTOM;
  return {
    '--tb-bg': `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(TOOLBAR_BG_ALPHA)})`,
    '--tb-info-left': px(INFO_LEFT),
    '--tb-info-top': px(INFO_TOP),
    '--tb-info-line': px(INFO_LINE_HEIGHT),
    '--tb-button-offset': px(BUTTON_TOP - INFO_TOP),
    '--tb-button-height': px(BUTTON_HEIGHT),
    '--tb-mode-width': px(MODE_BUTTON_WIDTH),
    '--tb-mode-gap': px(MODE_BUTTON_GAP),
    '--tb-exit-width': px(EXIT_BUTTON_WIDTH),
    '--tb-exit-gap': px(EXIT_GAP),
    '--tb-exit-right': px(EXIT_RIGHT),
    '--tb-camera-size': px(CAMERA_BUTTON_SIZE),
    '--tb-camera-gap': px(CAMERA_BUTTON_GAP),
    '--tb-camera-right': px(CAMERA_BUTTONS_RIGHT),
    '--tb-look-width': px(LOOK_TOGGLE_WIDTH),
    '--tb-look-bottom': px(LOOK_BOTTOM),
    '--tb-finish-width': px(FINISH_TOGGLE_WIDTH),
    '--tb-finish-left': px(FINISH_LEFT),
    '--tb-preview-size': px(PREVIEW_BUTTON_SIZE),
    '--tb-preview-gap': px(PREVIEW_BUTTON_GAP),
    '--tb-selected': rgb(SELECTED_OUTLINE),
    '--tb-selected-width': px(SELECTED_OUTLINE_WIDTH),
    '--tb-fill': rgb(BUTTON_FILL),
    '--tb-fill-hover': rgb(BUTTON_FILL_HOVER),
    '--tb-border': rgb(BUTTON_BORDER),
    '--tb-text': rgb(BUTTON_TEXT),
    '--tb-toggle-text': rgb(TOGGLE_TEXT),
    '--tb-toggle-hover': rgb(TOGGLE_FILL_HOVER),
    // The button row ends at BUTTON_TOP + BUTTON_HEIGHT; the sub-row starts at SUBROW_TOP.
    '--tb-subrow-offset': px(SUBROW_TOP - BUTTON_TOP - BUTTON_HEIGHT),
    '--tb-subrow-height': px(SUBROW_HEIGHT),
    '--tb-subrow-gap': px(SUBROW_GAP),
    '--tb-subrow-separator': px(SUBROW_SEPARATOR),
    '--tb-label-width': px(SUBROW_LABEL_WIDTH),
    '--tb-label': rgb(LABEL_COLOR),
    // Help lines stack upward from the bottom one, whose top is HELP_FROM_BOTTOM up.
    '--tb-help-line': px(helpLine),
    '--tb-help-bottom': px(HELP_FROM_BOTTOM - helpLine),
  };
}
