import { describe, expect, it } from 'vitest';
import { BRANCH_BEND_PER_CLICK, TRUNK_BEND_PER_EVENT } from '../sim/geometry';
import { createNewGameState } from '../sim/state';
import { addBranch } from '../sim/tree';
import {
  MAX_DEAD_BRANCHES,
  MAX_SECONDARY_TRUNKS,
  PINCH_COOLDOWN_DAYS,
  PINCH_REMOVES_CM,
  RAISE_SEASONS,
  WIRE_SET_DAYS,
  type PinchStatus,
  type RaiseStatus,
  type StripStatus,
} from '../sim/training';
import type { BonsaiTree } from '../sim/types';
import { MIN_TAP_GAP_CSS } from './tapTarget';
import { createViewerUiState, type ViewerUiState } from './hotspots';
import {
  ACTION_TOGGLE_WIDTH,
  FINISH_LEFT,
  FINISH_ROW_WIDTH,
  LOOK_BOTTOM,
  LOOK_TOGGLE_WIDTH,
  BUTTON_BORDER,
  BUTTON_FILL,
  BUTTON_FILL_HOVER,
  BUTTON_HEIGHT,
  BUTTON_TEXT,
  BUTTON_TOP,
  CAMERA_BUTTONS,
  CAMERA_BUTTONS_RIGHT,
  CAMERA_BUTTON_GAP,
  CUT_TOGGLE_WIDTH,
  CAMERA_BUTTON_SIZE,
  CAMERA_HELP,
  PRUNE_HELP,
  CAPTION_GAP,
  DIR_TOGGLE_WIDTH,
  EXIT_BUTTON_WIDTH,
  EXIT_GAP,
  chooserLabel,
  cycleIndex,
  exitLabel,
  EXIT_RIGHT,
  HELP_FROM_BOTTOM,
  HELP_WIRE_FROM_BOTTOM,
  INFO_LEFT,
  INFO_LINE_HEIGHT,
  INFO_TOP,
  LABEL_COLOR,
  MODE_BUTTON_GAP,
  MODE_BUTTON_WIDTH,
  SELECTED_OUTLINE,
  SELECTED_OUTLINE_WIDTH,
  SHOW_TOGGLE_WIDTH,
  SUBROW_GAP,
  SUBROW_HEIGHT,
  SUBROW_LABEL_WIDTH,
  SUBROW_ONE_LINE_WIDTH,
  SUBROW_SEPARATOR,
  SUBROW_SEPARATOR_NARROW,
  SUBROW_TOP,
  TOGGLE_FILL_HOVER,
  TOGGLE_TEXT,
  TOOLBAR_BG,
  TOOLBAR_BG_ALPHA,
  buildToolbarModel,
  subRowSeparator,
  toolbarCssVars,
  treeInfo,
  wireAgeCaption,
} from './toolbar';
import { VIEWER_FIXTURES, WIRED_BRANCH_ID } from './viewerFixtures';

function starter(): BonsaiTree {
  const tree = createNewGameState().trees[0];
  if (!tree) throw new Error('new game has no starter tree');
  return tree;
}

function ui(overrides: Partial<ViewerUiState>): ViewerUiState {
  return { ...createViewerUiState(), ...overrides };
}

describe('toolbar constants', () => {
  // archive/gamemaker/objects/obj_viewer_3d/Draw_64.gml lines 1-157.
  it('pins the toolbar layout', () => {
    expect(TOOLBAR_BG).toEqual({ r: 25, g: 30, b: 25 });
    expect(TOOLBAR_BG_ALPHA).toBe(0.85);
    expect([INFO_LEFT, INFO_TOP, INFO_LINE_HEIGHT]).toEqual([16, 10, 22]);
    expect([BUTTON_TOP, BUTTON_HEIGHT, MODE_BUTTON_WIDTH, MODE_BUTTON_GAP]).toEqual([
      12, 48, 84, 8,
    ]);
    expect([EXIT_BUTTON_WIDTH, EXIT_GAP, EXIT_RIGHT]).toEqual([100, 16, 20]);
    expect(SELECTED_OUTLINE).toEqual({ r: 100, g: 140, b: 80 });
    expect(SELECTED_OUTLINE_WIDTH).toBe(2);
    expect(exitLabel('Esc')).toBe('Exit (Esc)');
    expect(exitLabel('Q')).toBe('Exit (Q)');
    expect(exitLabel(undefined)).toBe('Exit');
  });

  it('pins the wire sub-row layout', () => {
    expect([SUBROW_TOP, SUBROW_HEIGHT, SUBROW_GAP, SUBROW_SEPARATOR]).toEqual([68, 48, 8, 24]);
    expect(SUBROW_LABEL_WIDTH).toBe(50);
    expect([ACTION_TOGGLE_WIDTH, DIR_TOGGLE_WIDTH, SHOW_TOGGLE_WIDTH]).toEqual([60, 56, 72]);
    expect(LABEL_COLOR).toEqual({ r: 180, g: 180, b: 180 });
  });

  it('narrows the sub-row separator below the one-line width', () => {
    expect(SUBROW_ONE_LINE_WIDTH).toBe(818);
    expect(SUBROW_SEPARATOR_NARROW).toBe(12);
    expect(subRowSeparator(1280)).toBe(SUBROW_SEPARATOR);
    expect(subRowSeparator(SUBROW_ONE_LINE_WIDTH)).toBe(SUBROW_SEPARATOR);
    expect(subRowSeparator(SUBROW_ONE_LINE_WIDTH - 1)).toBe(SUBROW_SEPARATOR_NARROW);
    // The S22 Ultra in landscape is 824 wide: the whole bend row fits on one line at the wide separator.
    expect(subRowSeparator(824)).toBe(SUBROW_SEPARATOR);
    expect(SUBROW_ONE_LINE_WIDTH - 2 * (SUBROW_SEPARATOR - SUBROW_SEPARATOR_NARROW)).toBe(794);
  });

  // archive/gamemaker/scripts/scr_ui/scr_ui.gml: ui_button and ui_toggle.
  it('pins the button and toggle colours', () => {
    expect(BUTTON_FILL).toEqual({ r: 80, g: 110, b: 70 });
    expect(BUTTON_FILL_HOVER).toEqual({ r: 120, g: 150, b: 100 });
    expect(BUTTON_BORDER).toEqual({ r: 255, g: 255, b: 255 });
    expect(BUTTON_TEXT).toEqual({ r: 255, g: 255, b: 255 });
    expect(TOGGLE_TEXT).toEqual({ r: 180, g: 200, b: 170 });
    expect(TOGGLE_FILL_HOVER).toEqual({ r: 50, g: 70, b: 50 });
  });

  it('pins the help lines and caption offsets', () => {
    expect([HELP_WIRE_FROM_BOTTOM, HELP_FROM_BOTTOM]).toEqual([44, 24]);
    expect(CAPTION_GAP).toBe(4);
    expect(CAMERA_HELP).toBe(
      'Drag to rotate  |  Right-drag to pan  |  Pinch or scroll to zoom  |  Reset button or R',
    );
  });

  it('pins the camera column', () => {
    expect([CAMERA_BUTTON_SIZE, CAMERA_BUTTON_GAP, CAMERA_BUTTONS_RIGHT]).toEqual([48, 8, 20]);
    expect(CAMERA_BUTTON_SIZE).toBe(BUTTON_HEIGHT);
    expect(CAMERA_BUTTONS_RIGHT).toBe(EXIT_RIGHT);
    expect(CAMERA_BUTTONS).toEqual([
      ['in', '+', 'Zoom in'],
      ['out', '−', 'Zoom out'],
      ['reset', 'R', 'Reset camera'],
    ]);
    // A true minus sign (U+2212), not a hyphen.
    expect(CAMERA_BUTTONS[1]?.[1].codePointAt(0)).toBe(0x2212);
  });

  it('exposes the numbers as CSS custom properties', () => {
    const vars = toolbarCssVars();
    expect(vars['--tb-bg']).toBe('rgba(25, 30, 25, 0.85)');
    expect(vars['--tb-mode-width']).toBe('84px');
    expect(vars['--tb-button-height']).toBe('48px');
    expect(vars['--tb-button-offset']).toBe('2px');
    expect(vars['--tb-exit-width']).toBe('100px');
    expect(vars['--tb-camera-size']).toBe('48px');
    expect(vars['--tb-camera-gap']).toBe('8px');
    expect(vars['--tb-camera-right']).toBe('20px');
    expect(vars['--tb-selected']).toBe('rgb(100, 140, 80)');
    expect(vars['--tb-fill']).toBe('rgb(80, 110, 70)');
    expect(vars['--tb-fill-hover']).toBe('rgb(120, 150, 100)');
    expect(vars['--tb-toggle-text']).toBe('rgb(180, 200, 170)');
    expect(vars['--tb-toggle-hover']).toBe('rgb(50, 70, 50)');
    expect(vars['--tb-label']).toBe('rgb(180, 180, 180)');
    // The buttons end at 12 + 48 = 60, so the sub-row starts at 68.
    expect(vars['--tb-subrow-offset']).toBe('8px');
    expect(vars['--tb-subrow-height']).toBe('48px');
    // 20 px lines: the bottom one's top at 24 from the bottom, the wire one's at 44.
    expect(vars['--tb-help-line']).toBe('20px');
    expect(vars['--tb-help-bottom']).toBe('4px');
  });
});

describe('tree info', () => {
  it('shows the species, the quoted name, age and height to one decimal', () => {
    expect(treeInfo(starter())).toEqual(['Juniper "Granny\'s"', 'Age: 0d  |  Height: 25.0cm']);
  });

  it('leaves the name out when it is empty', () => {
    const tree = VIEWER_FIXTURES.maple().tree;
    tree.ageDays = 12;
    expect(treeInfo(tree)).toEqual(['Japanese Maple', 'Age: 12d  |  Height: 20.0cm']);
  });
});

describe('wireAgeCaption', () => {
  it('marks a wire early until it has set', () => {
    expect(WIRE_SET_DAYS).toBe(56);
    expect(wireAgeCaption(0)).toBe('0d (early)');
    expect(wireAgeCaption(55)).toBe('55d (early)');
    expect(wireAgeCaption(56)).toBe('56d');
    expect(wireAgeCaption(120)).toBe('120d');
  });
});

describe('buildToolbarModel', () => {
  it('is 60 px high with the view button selected and no sub-row by default', () => {
    const model = buildToolbarModel(starter(), createViewerUiState(), 10, 0);
    expect(model.height).toBe(60);
    expect(model.modes).toEqual([
      { mode: 'view', label: 'View (V)', selected: true },
      { mode: 'wire', label: 'Wire (W)', selected: false },
      { mode: 'clip', label: 'Clip (C)', selected: false },
      { mode: 'pinch', label: 'Pinch (N)', selected: false },
      { mode: 'prune', label: 'Prune (P)', selected: false },
    ]);
    expect(model.subRow).toEqual([]);
    expect(model.help).toEqual([CAMERA_HELP]);
    expect(model.branchCaptions).toEqual(['', '', '', '']);
  });

  it('selects the current mode', () => {
    const model = buildToolbarModel(starter(), ui({ mode: 'clip' }), 10, 0);
    expect(model.modes.filter((m) => m.selected).map((m) => m.mode)).toEqual(['clip']);
    expect(model.height).toBe(124);
    expect(model.subRow.map((g) => g.label)).toEqual(['Cut:']);
    expect(model.help).toEqual([CAMERA_HELP]);
  });

  it('offers Clip and Strip in clip mode, narrower than the bend sub-row', () => {
    const model = buildToolbarModel(starter(), ui({ mode: 'clip', clipAction: 'strip' }), 10, 0);
    expect(model.subRow.map((g) => [g.label, g.toggleWidth])).toEqual([['Cut:', 92]]);
    expect(model.subRow[0]?.toggles.map((t) => [t.kind, t.value, t.label, t.selected])).toEqual([
      ['clipcut', 'clip', 'Clip', false],
      ['clipcut', 'strip', 'Strip', true],
    ]);
    const width = SUBROW_LABEL_WIDTH + 2 * (SUBROW_GAP + CUT_TOGGLE_WIDTH);
    expect(width).toBeLessThan(SUBROW_ONE_LINE_WIDTH);
  });

  it('writes the strip help line from the season and the last strip', () => {
    const strip = ui({ mode: 'clip', clipAction: 'strip' });
    const help = (day: number, last?: StripStatus): string[] =>
      buildToolbarModel(starter(), strip, 10, day, undefined, undefined, undefined, last).help;
    expect(help(10)).toEqual([
      'Click a branch to strip its leaves (spring or summer, 2 vitality each)',
      CAMERA_HELP,
    ]);
    expect(help(40, 'ok')).toEqual([
      'Stripped: the leaves grow back, and finer twigs sprout for 28 days  |  -2 vitality',
      CAMERA_HELP,
    ]);
    expect(help(40, 'bare')).toEqual([
      'That branch has no leaves to strip, so nothing was spent',
      CAMERA_HELP,
    ]);
    expect(help(60, 'ok')).toEqual(['Strip: requires spring or summer', CAMERA_HELP]);
    expect(help(100)).toEqual(['Strip: requires spring or summer', CAMERA_HELP]);
  });

  it('offers Remove and Make jin in prune mode, on the taller strip', () => {
    const toggles = (pruneAction: 'remove' | 'jin') => {
      const model = buildToolbarModel(starter(), ui({ mode: 'prune', pruneAction }), 10, 100);
      expect(model.height).toBe(124);
      expect(model.subRow.map((g) => [g.label, g.toggleWidth])).toEqual([['Cut:', 92]]);
      expect(model.help).toEqual([PRUNE_HELP[pruneAction], CAMERA_HELP]);
      return model.subRow[0]?.toggles.map((t) => [t.kind, t.value, t.label, t.selected]);
    };
    expect(toggles('remove')).toEqual([
      ['cut', 'remove', 'Remove', true],
      ['cut', 'jin', 'Make jin', false],
    ]);
    expect(toggles('jin')).toEqual([
      ['cut', 'remove', 'Remove', false],
      ['cut', 'jin', 'Make jin', true],
    ]);
  });

  it('says why Make jin does nothing once the tree carries the most jin, in winter', () => {
    const tree = starter();
    const jin = ui({ mode: 'prune', pruneAction: 'jin' });
    expect(buildToolbarModel(tree, jin, 10, 100).help).toEqual([PRUNE_HELP.jin, CAMERA_HELP]);
    while (tree.branches.length < MAX_DEAD_BRANCHES) addBranch(tree, -1, 1, 0, 5);
    for (const b of tree.branches.slice(0, MAX_DEAD_BRANCHES)) b.dead = true;
    const full = `This tree carries ${String(MAX_DEAD_BRANCHES)} jins, the most it can: prune one away to make another`;
    expect(buildToolbarModel(tree, jin, 10, 100).help).toEqual([full, CAMERA_HELP]);
    expect(buildToolbarModel(tree, jin, 10, 10).help).toEqual([
      'Prune: requires winter',
      CAMERA_HELP,
    ]);
    const remove = ui({ mode: 'prune', pruneAction: 'remove' });
    expect(buildToolbarModel(tree, remove, 10, 100).help).toEqual([PRUNE_HELP.remove, CAMERA_HELP]);
  });

  it('says why a wire on dead wood was refused', () => {
    expect(
      buildToolbarModel(starter(), ui({ mode: 'wire' }), 10, 0, undefined, 'dead-wood').help,
    ).toEqual(['That branch is jin: dead wood takes no wire, so none was used', CAMERA_HELP]);
  });

  it('notes that pruning requires winter, in prune mode only, from the game day', () => {
    for (const day of [0, 28, 29, 56, 57, 84, 113]) {
      expect(buildToolbarModel(starter(), ui({ mode: 'prune' }), 10, day).help).toEqual([
        'Prune: requires winter',
        CAMERA_HELP,
      ]);
    }
    for (const day of [85, 100, 112]) {
      expect(buildToolbarModel(starter(), ui({ mode: 'prune' }), 10, day).help).toEqual([
        PRUNE_HELP.remove,
        CAMERA_HELP,
      ]);
    }
    expect(buildToolbarModel(starter(), ui({ mode: 'clip' }), 10, 0).help).toEqual([CAMERA_HELP]);
    expect(buildToolbarModel(starter(), ui({ mode: 'view' }), 10, 0).help).toEqual([CAMERA_HELP]);
  });

  it('says what a pinch does in pinch mode, then how the last one went, from the sim numbers', () => {
    const help = (pinch?: PinchStatus): string[] =>
      buildToolbarModel(starter(), ui({ mode: 'pinch' }), 10, 0, pinch).help;
    const cm = String(PINCH_REMOVES_CM);
    const days = String(PINCH_COOLDOWN_DAYS);
    expect(help()).toEqual([
      `Click a branch to pinch its tip (${cm} cm, once in ${days} days)`,
      CAMERA_HELP,
    ]);
    expect(help('ok')[0]).toBe(`Pinched: the tip is ${cm} cm shorter`);
    expect(help('twig')[0]).toBe(`Pinched: the tip is ${cm} cm shorter and a new twig started`);
    expect(help('cooling')[0]).toBe(
      `That branch was pinched in the last ${days} days: let it grow first`,
    );
    expect(buildToolbarModel(starter(), ui({ mode: 'pinch' }), 10, 0).height).toBe(60);
    expect(buildToolbarModel(starter(), ui({ mode: 'clip' }), 10, 0, 'twig').help).toEqual([
      CAMERA_HELP,
    ]);
  });

  it('says why a trunk bend was refused, in wire + bend only', () => {
    const wire = ui({ mode: 'wire' });
    expect(buildToolbarModel(starter(), wire, 10, 0, undefined, 'into-pot').help).toEqual([
      'That bend would push the trunk into the pot, so no wire was used',
      CAMERA_HELP,
    ]);
    expect(buildToolbarModel(starter(), wire, 10, 0).help[0]).toMatch(/^Click branch or trunk/);
    expect(
      buildToolbarModel(
        starter(),
        ui({ mode: 'wire', wireAction: 'remove' }),
        10,
        0,
        undefined,
        'into-pot',
      ).help[0],
    ).toMatch(/^Click a wired branch/);
  });

  it('adds the action, bend and show groups in wire + bend', () => {
    const model = buildToolbarModel(starter(), ui({ mode: 'wire', showUnwired: false }), 10, 0);
    expect(model.height).toBe(124);
    expect(model.subRow.map((g) => [g.label, g.toggleWidth])).toEqual([
      ['Action:', 60],
      ['Bend:', 56],
      ['Show:', 72],
    ]);
    expect(
      model.subRow.map((g) => g.toggles.map((t) => [t.kind, t.value, t.label, t.selected])),
    ).toEqual([
      [
        ['action', 'bend', 'Bend', true],
        ['action', 'remove', 'Remove', false],
        ['action', 'raise', 'Raise', false],
      ],
      [
        ['dir', 'up', 'Up', false],
        ['dir', 'left', 'Left', true],
        ['dir', 'down', 'Down', false],
        ['dir', 'right', 'Right', false],
      ],
      [
        ['show', 'wired', 'Wired', true],
        ['show', 'unwired', 'Unwired', false],
      ],
    ]);
  });

  it('keeps only the action group in wire + remove', () => {
    const model = buildToolbarModel(starter(), ui({ mode: 'wire', wireAction: 'remove' }), 10, 0);
    expect(model.height).toBe(124);
    expect(model.subRow).toHaveLength(1);
    expect(model.subRow[0]?.toggles.map((t) => t.selected)).toEqual([false, true, false]);
  });

  it('keeps only the action group in wire + raise', () => {
    const model = buildToolbarModel(starter(), ui({ mode: 'wire', wireAction: 'raise' }), 10, 0);
    expect(model.height).toBe(124);
    expect(model.subRow.map((g) => g.label)).toEqual(['Action:']);
    expect(model.subRow[0]?.toggles.map((t) => [t.value, t.selected])).toEqual([
      ['bend', false],
      ['remove', false],
      ['raise', true],
    ]);
  });

  it('says what a raise does, then how the last one went, and why one was refused', () => {
    const help = (raise?: RaiseStatus, wire = 10): string[] =>
      buildToolbarModel(
        starter(),
        ui({ mode: 'wire', wireAction: 'raise' }),
        wire,
        0,
        undefined,
        'into-pot',
        raise,
      ).help;
    expect(RAISE_SEASONS).toEqual(['spring', 'summer']);
    const click =
      'Click a low branch to raise it as a trunk (1 wire, spring or summer)  |  Wire: 10';
    expect(help()).toEqual([click, CAMERA_HELP]);
    expect(help('no_branch')).toEqual([click, CAMERA_HELP]);
    expect(help(undefined, 0)[0]).toBe(
      'Click a low branch to raise it as a trunk (1 wire, spring or summer)  |  Wire: 0  (out)',
    );
    expect(help('ok')[0]).toBe('Raised: that branch is now a trunk');
    expect(help('jin')[0]).toBe(
      'That branch is jin: dead wood cannot become a trunk, so no wire was used',
    );
    expect(help('twig')[0]).toBe('A twig is too slight to become a trunk, so no wire was used');
    expect(help('too_high')[0]).toBe(
      "Only a branch from the main trunk's lowest third can be raised, so no wire was used",
    );
    expect(MAX_SECONDARY_TRUNKS).toBe(4);
    expect(help('full')[0]).toBe(
      'This tree has 4 trunks beside the main one, the most it can, so no wire was used',
    );
    expect(help('out_of_season')[0]).toBe(
      'A trunk can be raised only in spring or summer, so no wire was used',
    );
    expect(help('no_wire')[0]).toBe('Raising a trunk takes 1 wire, and there is none');
    // The raise line belongs to raise alone.
    expect(
      buildToolbarModel(starter(), ui({ mode: 'wire' }), 10, 0, undefined, undefined, 'ok').help[0],
    ).toMatch(/^Click branch or trunk/);
  });

  it('shows the bend help with the sim bend steps and the wire stock', () => {
    const model = buildToolbarModel(starter(), ui({ mode: 'wire' }), 10, 0);
    expect([BRANCH_BEND_PER_CLICK, TRUNK_BEND_PER_EVENT]).toEqual([15, 20]);
    expect(model.help).toEqual([
      `Click branch or trunk to bend (${String(BRANCH_BEND_PER_CLICK)}° per click on branches, ${String(TRUNK_BEND_PER_EVENT)}° on trunks)  |  Wire: 10`,
      CAMERA_HELP,
    ]);
    expect(model.help[0]).toBe(
      'Click branch or trunk to bend (15° per click on branches, 20° on trunks)  |  Wire: 10',
    );
  });

  it('shows the remove help, and marks the wire out at 0', () => {
    const remove = ui({ mode: 'wire', wireAction: 'remove' });
    expect(buildToolbarModel(starter(), remove, 3, 0).help[0]).toBe(
      'Click a wired branch to remove its wire  |  Wire: 3',
    );
    expect(buildToolbarModel(starter(), remove, 0, 0).help[0]).toBe(
      'Click a wired branch to remove its wire  |  Wire: 0  (out)',
    );
    expect(buildToolbarModel(starter(), ui({ mode: 'wire' }), 0, 0).help[0]).toMatch(
      /\| {2}Wire: 0 {2}\(out\)$/,
    );
  });

  it('captions wired branches with the wire age in wire mode only', () => {
    const tree = VIEWER_FIXTURES.wired().tree;
    const expected = ['', '', '', ''];
    expected[WIRED_BRANCH_ID] = '0d (early)';
    expect(buildToolbarModel(tree, ui({ mode: 'wire' }), 10, 0).branchCaptions).toEqual(expected);
    expected[WIRED_BRANCH_ID] = '56d';
    expect(
      buildToolbarModel(tree, ui({ mode: 'wire', wireAction: 'remove' }), 10, 56).branchCaptions,
    ).toEqual(expected);
    expect(buildToolbarModel(tree, ui({ mode: 'clip' }), 10, 0).branchCaptions).toEqual([
      '',
      '',
      '',
      '',
    ]);
  });

  it('captions a wired branch with no active record as 0 days, like the prototype', () => {
    const tree = VIEWER_FIXTURES.wired().tree;
    tree.wiresApplied = [];
    expect(
      buildToolbarModel(tree, ui({ mode: 'wire' }), 10, 90).branchCaptions[WIRED_BRANCH_ID],
    ).toBe('0d (early)');
  });
});

describe('tree chooser', () => {
  it('labels the shown tree by name, or species, with its place among the trees', () => {
    const tree = VIEWER_FIXTURES.maple().tree;
    tree.name = '';
    expect(chooserLabel(tree, 0, 5)).toBe('Japanese Maple 1/5');
    tree.name = 'Oak';
    expect(chooserLabel(tree, 4, 5)).toBe('Oak 5/5');
  });

  it('cycles both ways and wraps round', () => {
    expect(cycleIndex(0, 1, 5)).toBe(1);
    expect(cycleIndex(4, 1, 5)).toBe(0);
    expect(cycleIndex(0, -1, 5)).toBe(4);
    expect(cycleIndex(2, -1, 5)).toBe(1);
  });
});

describe('the finish toggle on a 824 x 384 landscape phone', () => {
  const width = 824;
  const height = 384;
  const toggleTop = height - LOOK_BOTTOM - BUTTON_HEIGHT;
  const cameraBottom = height / 2 + (3 * CAMERA_BUTTON_SIZE + 2 * CAMERA_BUTTON_GAP) / 2;

  const finishRight = FINISH_LEFT + FINISH_ROW_WIDTH;

  it('sits at the bottom left, clear of the look toggle at the bottom right', () => {
    expect(FINISH_LEFT).toBeGreaterThan(0);
    // 'Look:' is about 42 px at 14 px monospace.
    const lookLeft =
      width - CAMERA_BUTTONS_RIGHT - (42 + 2 * (MIN_TAP_GAP_CSS + LOOK_TOGGLE_WIDTH));
    expect(lookLeft - finishRight).toBeGreaterThanOrEqual(MIN_TAP_GAP_CSS);
  });

  it('keeps off the pot in the middle of the page', () => {
    expect(finishRight).toBeLessThanOrEqual(0.3 * width);
  });

  it('clears the camera column, centred on the page like the tree chooser, and the help lines', () => {
    expect(toggleTop - cameraBottom).toBeGreaterThanOrEqual(MIN_TAP_GAP_CSS);
    const helpTop = height - HELP_WIRE_FROM_BOTTOM;
    expect(helpTop).toBeGreaterThanOrEqual(toggleTop + BUTTON_HEIGHT);
  });
});
