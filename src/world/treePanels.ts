/**
 * The tree inspector's sub-panels as PanelModels (Rename in PANEL, the
 * others in TALL_PANEL): Repot
 * (obj_ui_tree_repot_confirm), Sell (obj_ui_tree_sell_confirm), Set Style
 * (obj_ui_tree_style_picker) and Rename (obj_ui_tree_rename). Pure;
 * WorldScene draws them and maps their rows to the sim's actions.
 */

import { PANEL_STYLE } from '../scenes/textStyle';
import { inventoryCount } from '../sim/inventory';
import { scoreTree } from '../sim/scoring';
import { sellPrice } from '../sim/shop';
import { getSpecies } from '../sim/species';
import { STYLE_KEYS, getStyle } from '../sim/styles';
import { MAX_TREE_NAME_LENGTH } from '../sim/tree';
import { cuttingTrunkCheck, type CuttingTrunkStatus } from '../sim/training';
import { potOf, potShapeLabel } from '../sim/pots';
import type { BonsaiTree, GameState, PotShape } from '../sim/types';
import {
  PANEL,
  PANEL_INSET,
  TALL_PANEL,
  needsFit,
  rowY,
  rows,
  type PanelModel,
  type PanelRow,
} from './panels';
import { DESKTOP_UI, type UiMetrics } from './uiScale';

/** The sale price in the note ink, the questions in ink (PANEL_STYLE). */
export const PRICE_COLOR = PANEL_STYLE.note;
const QUESTION_COLOR = PANEL_STYLE.text;

/** The prototype's `"<name>"`, or `(unnamed)`. */
function quoted(tree: BonsaiTree): string {
  return tree.name === '' ? '(unnamed)' : `"${tree.name}"`;
}

const species = (tree: BonsaiTree): string => `Species: ${getSpecies(tree.speciesKey).displayName}`;

/** Left edge of the second column (Fancy Pot, the right-hand styles) where the rows need a taller pitch. */
const SECOND_COLUMN_X = TALL_PANEL.x + 200;
/** Left edge of the repot panel's heading control, right of the lean on the planting line. */
const THIRD_X = TALL_PANEL.x + 300;
/** Left edge of the repot panel's cutting-as-trunk control or help line, right of the line above the planting line. */
const CUTTING_X = TALL_PANEL.x + 260;

/** The repot panel's help line where a juniper cutting cannot be planted as a trunk, by the check's refusal. */
const CUTTING_HELP: Record<Exclude<CuttingTrunkStatus, 'ok'>, string> = {
  not_juniper: 'Juniper cuttings only',
  full: 'Trunks full',
  no_cutting: 'No juniper cutting',
};

/**
 * Repot: the tree's pot, vigor and days since the last repot, the premium
 * soil toggle while any is in stock, then one line for how the tree is
 * planted: the shape the new pot will be (a tap cycles it through
 * POT_SHAPES), the lean of the trunk at the roots (a tap steps it by
 * BASE_LEAN_STEP_DEG up to MAX_BASE_LEAN_DEG) and the heading it leans
 * toward (by BASE_HEADING_STEP_DEG), each the tree's own until changed; the
 * cutting-as-trunk toggle at the right of the last of those lines, or in its
 * place the help line saying why a cutting cannot be planted as a trunk; and
 * one row per pot tier, greyed at 0. Where the rows need a taller pitch
 * (`needsFit`), the species and the current pot share a line, as do the vigor
 * and the days, and the two pot rows share a line, so the box still fits the
 * canvas.
 */
export function repotPanel(
  tree: BonsaiTree,
  state: GameState,
  premiumSoil: boolean,
  ui: UiMetrics = DESKTOP_UI,
  shape: PotShape = potOf(state, tree).shape,
  lean: number = tree.trunk.baseLeanDeg,
  heading: number = tree.trunk.baseAngleDeg,
  cuttingAsTrunk = false,
): PanelModel {
  const pot = potOf(state, tree);
  const fit = needsFit(TALL_PANEL, ui);
  const soil = inventoryCount(state.inventory, 'soil_premium');
  const pots = inventoryCount(state.inventory, 'pot');
  const fancy = inventoryCount(state.inventory, 'fancy_pot');
  const tier = pot.tier === 1 ? 'Fancy' : 'Standard';
  const vigor = `Vigor: ${String(Math.floor(tree.vigor))} / 100`;
  const days = String(state.day - pot.lastRepotDay);
  const items: Omit<PanelRow, 'y'>[] = [
    { text: `Repot ${quoted(tree)}?`, id: '', color: QUESTION_COLOR },
    ...(fit
      ? [
          {
            text: `${getSpecies(tree.speciesKey).displayName} in a ${tier.toLowerCase()} ${pot.shape} pot`,
            id: '',
          },
          { text: `${vigor}, repotted ${days} days ago`, id: '' },
        ]
      : [
          { text: species(tree), id: '' },
          { text: `Current pot: ${tier}, ${pot.shape}`, id: '' },
          { text: `${vigor} (resets to 50)`, id: '' },
          { text: `Days since last repot: ${days}`, id: '' },
        ]),
    { text: `Akadama mix: ${String(soil)}`, id: '' },
  ];
  if (soil > 0) {
    items.push({
      text: `[${premiumSoil ? 'x' : ' '}] Use premium soil (slower vigor loss)`,
      id: 'panel-soil',
    });
  }
  const cuttingY = rowY(TALL_PANEL, items.length - 1);
  const cuttingStatus = cuttingTrunkCheck(tree, state);
  const cutting: PanelRow =
    cuttingStatus === 'ok'
      ? {
          text: `Cutting as trunk: ${cuttingAsTrunk ? 'Yes' : 'No'}`,
          id: 'panel-repot-cutting',
          x: CUTTING_X,
          y: cuttingY,
        }
      : { text: CUTTING_HELP[cuttingStatus], id: '', x: CUTTING_X, y: cuttingY };
  const plantingY = rowY(TALL_PANEL, items.length);
  const planting: PanelRow[] = [
    {
      text: `Shape: ${potShapeLabel(shape)} (tap to change)`,
      id: 'panel-pot-shape',
      x: TALL_PANEL.x + PANEL_INSET,
      y: plantingY,
    },
    { text: `Lean: ${degrees(lean)}`, id: 'panel-base-lean', x: SECOND_COLUMN_X, y: plantingY },
    { text: `Toward: ${degrees(heading)}`, id: 'panel-base-heading', x: THIRD_X, y: plantingY },
  ];
  const standard = {
    text: `Standard Pot (${String(pots)})`,
    id: 'panel-repot-standard',
    enabled: pots > 0,
  };
  const fancyPot = {
    text: `Fancy Pot (${String(fancy)})`,
    id: 'panel-repot-fancy',
    enabled: fancy > 0,
  };
  const potsY = rowY(TALL_PANEL, items.length + 1);
  return {
    key: `repot:${String(tree.id)}`,
    title: 'Repot Tree',
    box: TALL_PANEL,
    rows: [
      ...rows(items, TALL_PANEL),
      cutting,
      ...planting,
      ...(fit
        ? [
            { ...standard, x: TALL_PANEL.x + PANEL_INSET, y: potsY },
            { ...fancyPot, x: SECOND_COLUMN_X, y: potsY },
          ]
        : [
            { ...standard, y: potsY },
            { ...fancyPot, y: rowY(TALL_PANEL, items.length + 2) },
          ]),
    ],
  };
}

/** Whole degrees: `15°`. */
function degrees(deg: number): string {
  return `${String(Math.round(deg))}°`;
}

/** Sell: the score and the price `sellTree` will bank, then the Sell row. */
export function sellPanel(tree: BonsaiTree, state: GameState): PanelModel {
  return {
    key: `sell:${String(tree.id)}`,
    title: 'Sell Tree',
    box: TALL_PANEL,
    rows: rows(
      [
        { text: `Sell ${quoted(tree)}?`, id: '', color: QUESTION_COLOR },
        { text: species(tree), id: '' },
        { text: `Score: ${String(scoreTree(tree, state).total)} / 100`, id: '' },
        { text: `Sale price: ${String(sellPrice(tree, state))} coins`, id: '', color: PRICE_COLOR },
        { text: 'Sell', id: 'panel-sell' },
      ],
      TALL_PANEL,
    ),
  };
}

/**
 * Set Style: one row per style, the current one marked `>`, then `(none)`.
 * A tap sets it at once (the prototype selected, then saved); the
 * descriptions are left out to fit the width. Where the rows need a taller
 * pitch (`needsFit`), the intro line is left out and the choices run down two
 * columns, the left one first, so the box still fits the canvas.
 */
export function stylePanel(tree: BonsaiTree, ui: UiMetrics = DESKTOP_UI): PanelModel {
  const intro = { text: 'Pick a target style for this tree.', id: '' };
  const choices = [
    ...STYLE_KEYS.map((key) => ({
      text: `${tree.targetStyle === key ? '>' : ' '} ${getStyle(key).displayName}`,
      id: `panel-style-${key}`,
    })),
    { text: `${tree.targetStyle === '' ? '>' : ' '} (none)`, id: 'panel-style-none' },
  ];
  const perColumn = Math.ceil(choices.length / 2);
  return {
    key: `style:${String(tree.id)}`,
    title: 'Tree Style',
    box: TALL_PANEL,
    rows: needsFit(TALL_PANEL, ui)
      ? choices.map((choice, i) => ({
          ...choice,
          x: i < perColumn ? TALL_PANEL.x + PANEL_INSET : SECOND_COLUMN_X,
          y: rowY(TALL_PANEL, i % perColumn),
        }))
      : rows([intro, ...choices], TALL_PANEL),
  };
}

/** Rename: the second row's right part is where the scene puts the DOM input; the third is its counter. */
export function renamePanel(tree: BonsaiTree, typed: string, escapeReaches: boolean): PanelModel {
  return {
    key: `rename:${String(tree.id)}`,
    title: 'Rename Tree',
    textEntry: true,
    rows: rows([
      { text: `Current name: ${quoted(tree)}`, id: '' },
      { text: 'New name:', id: '', color: QUESTION_COLOR },
      { text: renameCounter(typed, escapeReaches), id: '' },
      { text: 'Save', id: 'panel-rename-save' },
    ]),
  };
}

/**
 * The prototype's hint line with its `N/20` counter. `escapeReaches` is whether
 * Escape reaches the game (src/world/closeKey.ts); where it does not, the Close
 * button cancels, as Q is a letter while typing.
 */
export function renameCounter(typed: string, escapeReaches: boolean): string {
  const n = Math.min(typed.length, MAX_TREE_NAME_LENGTH);
  const cancel = escapeReaches ? 'Esc to cancel' : 'Close to cancel';
  return `Enter to save  |  ${cancel}  |  ${String(n)}/${String(MAX_TREE_NAME_LENGTH)}`;
}

/**
 * The rename input box in logical px for the panel as drawn (`model` after
 * `fitRows`): right of `New name:` on its row, to the inset.
 */
export function renameInput(model: PanelModel): {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
} {
  const box = model.box ?? PANEL;
  return { x: box.x + 80, y: model.rows[1]?.y ?? rowY(box, 1), w: box.w - 90, h: 16 };
}
