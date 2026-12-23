/**
 * The tree inspector (obj_ui_tree_inspector/Create_0.gml) as plain data: the
 * stat lines, status notes, score breakdown, bars, buttons and footer, laid
 * out in logical px on the 480x270 canvas, and the dispatch of its care
 * actions. Pure; WorldScene draws the model and owns Pick up and View in 3D.
 *
 * Three layouts, chosen by `inspectorLayout` from the screen's UI metrics:
 * - 'one', the prototype's: the stats and notes full width on top, then two
 *   columns (bars left, score right), then the buttons and the footer.
 * - 'two', where that does not fit (the phone's 12 px line pitch and 34 px
 *   tap targets): the stats and notes join the bars in the left column and
 *   the score column starts at the top (backlog #88).
 * - 'compact', where even that does not fit (labels over 12 px, as on a
 *   phone with the browser's bars showing): the stats and notes fill a wider
 *   left column, the right column holds the score, a toggle and the bars, and
 *   the toggle swaps the left column to the score breakdown.
 */

import { PANEL_STYLE } from '../scenes/textStyle';
import {
  VITALITY_LOSS_DRY,
  REPOT_COOLDOWN_DAYS,
  WATER_DRY_BELOW,
  WATER_WET_ABOVE,
  fertilizeTree,
  liftOutCheck,
  repotCheck,
  skipTimeCost,
  skipTreeTime,
  waterTree,
} from '../sim/growth';
import { inventoryHas } from '../sim/inventory';
import { scoreTree } from '../sim/scoring';
import { seasonForDay, seasonGrowthMultiplier, seasonLabel } from '../sim/seasons';
import { getSpecies } from '../sim/species';
import { findStyle } from '../sim/styles';
import { inForest, potOf, treesInPot } from '../sim/pots';
import { scorePot } from '../sim/forestScore';
import { trunkBranches } from '../sim/tree';
import { TUTORIAL_SKIP_WEEK, TUTORIAL_WATER, tutorialAdvanceIf } from '../sim/tutorial';
import type { BonsaiTree, GameState, Rng } from '../sim/types';
import type { CloseKey } from './closeKey';
import { treeLabel } from './treeSprites';
import { controlPitch, type UiMetrics } from './uiScale';

/** Days the Skip button fast-forwards. */
export const SKIP_DAYS = 7;

/** The box, centred on the canvas; the 400x150 PANEL stays for the other panels. */
export const INSPECTOR_PANEL = { x: 20, y: 4, w: 440, h: 262 } as const;
/** Height of the title band (obj_ui_panel's title bar). */
export const INSPECTOR_TITLE_H = 22;
/** Left and right inset of the content. */
export const INSPECTOR_INSET = 10;
/**
 * Upper bounds of a glyph's width at the desktop sizes, 0.625 and 0.6 em, for
 * 8 px text (stats, notes, score, bars, footer) and 10 px (title, buttons):
 * Caveat's lines average 0.35 to 0.37 em a character and its digits 0.45,
 * the sans-serif fallback's lowercase 0.49 (src/scenes/textStyle.test.ts).
 */
export const SMALL_GLYPH_W = 5;
export const GLYPH_W = 6;

const LEFT = INSPECTOR_PANEL.x + INSPECTOR_INSET;
const RIGHT = INSPECTOR_PANEL.x + INSPECTOR_PANEL.w - INSPECTOR_INSET;
/** Centre of the first line, under the title bar. */
export const INSPECTOR_TOP = INSPECTOR_PANEL.y + INSPECTOR_TITLE_H + 8;
/** Stat lines in one row each; the narrower layouts split `Pot | Soil` into two. */
const STAT_ROWS = 5;
/** At most two notes: dormancy only outside spring, one repot or low-vigor note, or a species' season quirk beside one of them. */
const NOTE_ROWS = 2;
/** `Score: N / 100` and the breakdown: six criteria, the style's, the vitality multiplier. */
const SCORE_ROWS = 9;
/** Extra space between the stats and notes and the bars under them. */
const LOWER_GAP = 6;
/** Bars: label, track and `N/100` columns (the GML's _x, _x + 120, _x + 330 scaled down). */
const BAR_TRACK_X = LEFT + 48;
const BAR_TRACK_W = 100;
const BAR_TEXT_X = BAR_TRACK_X + BAR_TRACK_W + 6;
/** The score column, and the breakdown's value column within it. */
const SCORE_X = INSPECTOR_PANEL.x + 220;
const SCORE_VALUE_X = SCORE_X + 125;
/** The compact layout's columns: the stats or breakdown left, the score, toggle and bars right. */
const COMPACT_RIGHT_X = RIGHT - 170;
const COMPACT_BAR_TRACK_X = COMPACT_RIGHT_X + 46;
const COMPACT_BAR_TRACK_W = 70;
const COMPACT_BAR_TEXT_X = COMPACT_BAR_TRACK_X + COMPACT_BAR_TRACK_W + 6;
const COMPACT_VALUE_X = LEFT + 125;
/** The two columns, left edge and width: the bars (and, in two columns, the stats and notes) left, the score right. */
export const INSPECTOR_LEFT_COLUMN = { x: LEFT, w: SCORE_X - 10 - LEFT } as const;
export const INSPECTOR_SCORE_COLUMN = { x: SCORE_X, w: RIGHT - SCORE_X } as const;
export const INSPECTOR_COMPACT_LEFT_COLUMN = { x: LEFT, w: COMPACT_RIGHT_X - 10 - LEFT } as const;
export const INSPECTOR_COMPACT_RIGHT_COLUMN = {
  x: COMPACT_RIGHT_X,
  w: RIGHT - COMPACT_RIGHT_X,
} as const;
/** Centre of the grey footer line. */
export const INSPECTOR_FOOTER_Y = INSPECTOR_PANEL.y + INSPECTOR_PANEL.h - 12;

/** The close hint naming `key`, right-aligned in the title bar opposite the tree's label (text origin 1, 0.5). */
export function inspectorCloseLabel(key: CloseKey | undefined): string {
  return key === undefined ? 'Close' : `[${key.toUpperCase()}] Close`;
}
export const INSPECTOR_CLOSE = {
  x: RIGHT,
  y: INSPECTOR_PANEL.y + INSPECTOR_TITLE_H / 2,
} as const;

/** Row pitch of the label-sized lines: the size plus 2, at least the desktop's 11 (11 at 8 px, 12 at 10 px). */
export function inspectorLine(ui: UiMetrics): number {
  return Math.max(11, ui.label + 2);
}

/** Half the height of a button's tap target, centred on its row. */
const hitHalf = (ui: UiMetrics): number => Math.max(ui.hit, ui.body) / 2;

/**
 * Centres of the two button rows (care and carrying, then the sub-panels):
 * the second as close over the footer as its tap targets allow, at least
 * 18 px; the first `max(14, hit + gap)` above it, so the rows' targets are a gap apart.
 */
export function inspectorButtonRows(ui: UiMetrics): readonly [number, number] {
  const second = INSPECTOR_FOOTER_Y - Math.max(18, Math.ceil(ui.label / 2 + hitHalf(ui)));
  return [second - Math.max(14, controlPitch(ui)), second];
}

export type InspectorLayout = 'one' | 'two' | 'compact';
/** What the compact layout's left column shows: the stats and notes, or the score breakdown. */
export type InspectorView = 'stats' | 'score';

/** The widest label size the two-column layout's 200 px left column holds a stat line at. */
const TWO_COLUMN_MAX_LABEL = 12;

/**
 * The layout that fits at `ui`: 'one' when the stats and notes full width and
 * the score column's nine lines under them stay above the first button row's
 * tap targets (the desktop); else 'two' when its columns do, a gap clear of
 * those targets, and its left column holds the stat lines; else 'compact'.
 * A forest has one more stat line (its score and its names stand in for Species).
 */
export function inspectorLayout(ui: UiMetrics, forest = false): InspectorLayout {
  const line = inspectorLine(ui);
  const buttonTop = inspectorButtonRows(ui)[0] - hitHalf(ui);
  const extra = forest ? 1 : 0;
  const oneLast =
    INSPECTOR_TOP + (STAT_ROWS + extra + NOTE_ROWS) * line + LOWER_GAP + (SCORE_ROWS - 1) * line;
  if (oneLast + line / 2 <= buttonTop) return 'one';
  const barsLast =
    INSPECTOR_TOP + (STAT_ROWS + 1 + extra + NOTE_ROWS) * line + LOWER_GAP + 2 * line;
  const scoreLast = INSPECTOR_TOP + (SCORE_ROWS - 1) * line;
  const fits = Math.max(barsLast, scoreLast) + line / 2 <= buttonTop - ui.gap;
  return fits && ui.label <= TWO_COLUMN_MAX_LABEL ? 'two' : 'compact';
}

/** The status notes in the note ink, the footer softer, a greyed button faded (PANEL_STYLE). */
export const NOTE_COLOR = PANEL_STYLE.note;
export const FOOTER_COLOR = PANEL_STYLE.soft;
export const DISABLED_COLOR = PANEL_STYLE.disabled;

/** One line of label-sized text; text origin (0, 0.5), so `y` is its vertical centre. */
export interface InspectorText {
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

/** ui_bar: an ink track, the filled fraction in `color`, then `N/100`. */
export interface InspectorBar {
  readonly label: string;
  readonly value: number;
  readonly max: 100;
  readonly text: string;
  readonly color: number;
  /** Ticks drawn across the track, in bar units (Water marks its dry and soaking lines). */
  readonly marks: readonly number[];
  readonly x: number;
  readonly y: number;
  readonly trackX: number;
  readonly trackW: number;
  readonly textX: number;
}

/** The inspector's own care actions; Pick up and View in 3D are the scene's. */
export type InspectorCare = 'water' | 'fertilise' | 'skip';
export type InspectorButtonId = InspectorCare | 'pickup' | 'view' | 'breakdown' | InspectorSubPanel;
/** The buttons that open a sub-panel (treePanels.ts). */
export type InspectorSubPanel = 'rename' | 'style' | 'sell' | 'repot';

export interface InspectorButton {
  /** The control id is `panel-<id>`. */
  readonly id: InspectorButtonId;
  readonly label: string;
  readonly enabled: boolean;
  /** Left edge and vertical centre, body-sized text. */
  readonly x: number;
  readonly y: number;
}

export interface InspectorModel {
  /** The hook's `panel`, `tree:<id>`. */
  readonly key: string;
  readonly title: string;
  readonly stats: readonly InspectorText[];
  /** The prototype's status notes (dormancy, repot season or cooldown, low vigor), drawn in NOTE_COLOR; at most NOTE_ROWS. */
  readonly notes: readonly InspectorText[];
  readonly score: InspectorText;
  /** In the compact layout, only on the score view (the stats and notes are empty then). */
  readonly breakdown: readonly { readonly label: InspectorText; readonly value: InspectorText }[];
  /** The compact layout's switch between its two views, labelled with the one it shows. */
  readonly toggle?: InspectorButton;
  readonly bars: readonly InspectorBar[];
  readonly buttons: readonly InspectorButton[];
  readonly footer: InspectorText;
}

/** The longest a forest's names line runs, in characters: what the narrowest column (200 px at 5 px a character) holds. */
const FOREST_NAMES_LINE_MAX = 40;

/** The two lines that stand in for the Species line of a forest: `Forest score: S / 100`, then `Forest of N: name, name, ...` cut to one line. */
function forestLines(trees: readonly BonsaiTree[], forestScore: number): string[] {
  const names = `Forest of ${String(trees.length)}: ${trees.map(treeLabel).join(', ')}`;
  return [
    `Forest score: ${String(forestScore)} / 100`,
    names.length <= FOREST_NAMES_LINE_MAX
      ? names
      : `${names.slice(0, FOREST_NAMES_LINE_MAX - 3)}...`,
  ];
}

/** The inspector of `tree` laid out at the screen's metrics `ui`; `view` matters only in the compact layout. */
export function inspectorPanel(
  tree: BonsaiTree,
  state: GameState,
  ui: UiMetrics,
  view: InspectorView = 'stats',
): InspectorModel {
  const line = inspectorLine(ui);
  const forest = inForest(state, tree);
  const layout = inspectorLayout(ui, forest);
  const columns = layout !== 'one';
  const compact = layout === 'compact';
  const row = (i: number): number => INSPECTOR_TOP + i * line;
  const species = getSpecies(tree.speciesKey);
  const season = seasonForDay(state.day);
  const dormant = seasonGrowthMultiplier(species.seasonsActive, season) <= 0;
  const repot = repotCheck(tree, state);
  const style = tree.targetStyle === '' ? undefined : findStyle(tree.targetStyle);
  const held = potOf(state, tree);
  const pot = held.tier === 1 ? 'Fancy (+25% display)' : 'Standard';
  const soil = held.soil === 1 ? 'Akadama (slower vigor loss)' : 'Basic';

  const stats = [
    ...(forest
      ? forestLines(treesInPot(state, tree), scorePot(state, tree).total)
      : [`Species: ${species.displayName}`]),
    `Age: ${String(tree.ageDays)} days  |  Origin: ${tree.origin}`,
    `Trunk: ${tree.trunk.heightCm.toFixed(1)} cm tall, ${tree.trunk.girthMm.toFixed(1)} mm thick`,
    `Branches: ${String(trunkBranches(tree).length)}  |  Style: ${style?.displayName ?? '(none)'}`,
    // Beside a column the full line (63 glyphs, 21.3 em in Caveat: 213 px at 10 px) is wider than the left one's 200.
    ...(columns ? [`Pot: ${pot}`, `Soil: ${soil}`] : [`Pot: ${pot}  |  Soil: ${soil}`]),
  ];
  const barsTop = row(stats.length + NOTE_ROWS) + LOWER_GAP;
  const scoreTop = columns ? INSPECTOR_TOP : barsTop;
  const scoreX = compact ? COMPACT_RIGHT_X : SCORE_X;
  const showStats = !compact || view === 'stats';
  const toggleY = INSPECTOR_TOP + line / 2 + ui.gap + hitHalf(ui);
  const compactBarsTop = toggleY + hitHalf(ui) + ui.gap + line / 2;
  const [buttonY, button2Y] = inspectorButtonRows(ui);

  const notes: string[] = [];
  if (dormant) notes.push(`Dormant - ${seasonLabel(season)} operations limited`);
  if (repot === 'out_of_season') notes.push('Repot: requires spring');
  else if (repot === 'cooldown') {
    const wait = REPOT_COOLDOWN_DAYS - (state.day - held.lastRepotDay);
    notes.push(`Repot: cooldown - wait ${String(wait)}d`);
  }
  if (tree.vigor <= 30 && repot === 'ok') notes.push('Low vigor - repotting would refresh it');
  if (species.springClipDensity !== undefined && season === 'spring') {
    notes.push('Candling: a spring clip thickens the pads');
  }
  const scorch = species.summerDroughtMultiplier;
  if (scorch !== undefined && season === 'summer') {
    notes.push(`Scorch: dry loses ${String(VITALITY_LOSS_DRY * scorch)} vitality a day`);
  }

  const score = scoreTree(tree, state);
  const bars = (
    [
      ['Vitality', tree.vitality, 0x78c864, []],
      ['Water', tree.waterLevel, 0x64a0dc, [WATER_DRY_BELOW, WATER_WET_ABOVE]],
      ['Vigor', tree.vigor, 0xdcb450, []],
    ] as readonly (readonly [string, number, number, readonly number[]])[]
  ).map(([label, value, color, marks], i) => ({
    label,
    value,
    max: 100 as const,
    text: `${String(Math.floor(value))}/100`,
    color,
    marks,
    x: compact ? COMPACT_RIGHT_X : LEFT,
    y: (compact ? compactBarsTop : barsTop) + i * line,
    trackX: compact ? COMPACT_BAR_TRACK_X : BAR_TRACK_X,
    trackW: compact ? COMPACT_BAR_TRACK_W : BAR_TRACK_W,
    textX: compact ? COMPACT_BAR_TEXT_X : BAR_TEXT_X,
  }));

  const skipCost = skipTimeCost(SKIP_DAYS) * treesInPot(state, tree).length;
  const fertilizer = state.inventory.fertilizer;
  const fed =
    state.day < tree.fertilizedUntilDay
      ? `  |  Fertilized: ${String(tree.fertilizedUntilDay - state.day)}d left`
      : '';

  return {
    key: `tree:${String(tree.id)}`,
    title: treeLabel(tree),
    stats: showStats ? stats.map((text, i) => ({ text, x: LEFT, y: row(i) })) : [],
    notes: showStats ? notes.map((text, i) => ({ text, x: LEFT, y: row(stats.length + i) })) : [],
    score: {
      text: `Score: ${String(score.total)} / 100`,
      x: scoreX,
      y: scoreTop,
    },
    breakdown: (compact && showStats ? [] : score.breakdown).map((c, i) => {
      // The compact layout's breakdown replaces the stats in the left column, from the top.
      const y = compact ? row(i) : scoreTop + (i + 1) * line;
      const value = c.isMultiplier ? `x ${c.value.toFixed(2)}` : `${c.points.toFixed(1)} pts`;
      return {
        label: { text: c.label, x: compact ? LEFT : SCORE_X, y },
        value: { text: value, x: compact ? COMPACT_VALUE_X : SCORE_VALUE_X, y },
      };
    }),
    ...(compact && {
      toggle: {
        id: 'breakdown' as const,
        label: view === 'stats' ? 'Score breakdown' : 'Tree stats',
        enabled: true,
        x: COMPACT_RIGHT_X,
        y: toggleY,
      },
    }),
    bars,
    buttons: [
      ...spread(buttonY, [
        ['water', 'Water', true],
        ['fertilise', 'Fertilise', inventoryHas(state.inventory, 'fertilizer', 1) && !dormant],
        [
          'skip',
          `Skip ${String(SKIP_DAYS)}d (${String(skipCost)}f)`,
          inventoryHas(state.inventory, 'fertilizer', skipCost),
        ],
        ['pickup', 'Pick up', true],
        ['view', 'View in 3D', true],
      ]),
      // The prototype's second row; Repot needs repot_check ok and a pot of either tier.
      ...spread(button2Y, [
        ['rename', 'Rename', true],
        ['style', 'Set Style', true],
        ['sell', 'Sell', true],
        [
          'repot',
          'Repot',
          (repot === 'ok' || (inForest(state, tree) && liftOutCheck(tree, state) === 'ok')) &&
            (inventoryHas(state.inventory, 'pot', 1) ||
              inventoryHas(state.inventory, 'fancy_pot', 1)),
        ],
      ]),
    ],
    footer: {
      text:
        `Fertilizer: ${String(fertilizer)}  |  Wire: ${String(state.inventory.wire)}` +
        `  |  Day: ${String(state.day)}  |  $${String(state.money)}${fed}`,
      x: LEFT,
      y: INSPECTOR_FOOTER_Y,
    },
  };
}

/** One row of buttons at `y` from the left inset to the right one, equal gaps between them. */
function spread(
  y: number,
  items: readonly [InspectorButtonId, string, boolean][],
): InspectorButton[] {
  const widths = items.map(([, label]) => label.length * GLYPH_W);
  const gap = (RIGHT - LEFT - widths.reduce((a, b) => a + b, 0)) / (items.length - 1);
  let x = LEFT;
  return items.map(([id, label, enabled], i) => {
    const button = { id, label, enabled, x, y };
    x += (widths[i] ?? 0) + gap;
    return button;
  });
}

/**
 * The inspector's Water, Fertilise and Skip buttons; false when refused. The
 * button is already greyed in that case: the Dormant note explains a dormant
 * Fertilise, and the footer's `Fertilizer: N` count a shortage, as in the
 * prototype, which had no out-of-fertiliser note. Water and a successful Skip
 * advance the tutorial as the prototype's buttons did.
 */
export function inspectorAction(
  state: GameState,
  tree: BonsaiTree,
  id: InspectorCare,
  rng: Rng = Math.random,
): boolean {
  switch (id) {
    case 'water':
      waterTree(tree, state);
      tutorialAdvanceIf(state, TUTORIAL_WATER);
      return true;
    case 'fertilise':
      return fertilizeTree(tree, state);
    case 'skip':
      if (!skipTreeTime(tree, state, SKIP_DAYS, rng)) return false;
      tutorialAdvanceIf(state, TUTORIAL_SKIP_WEEK);
      return true;
  }
}
