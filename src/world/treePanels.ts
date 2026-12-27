/**
 * The tree inspector's sub-panels as PanelModels (Rename in PANEL, the
 * others in TALL_PANEL): Repot
 * (obj_ui_tree_repot_confirm), Sell (obj_ui_tree_sell_confirm), Set Style
 * (obj_ui_tree_style_picker) and Rename (obj_ui_tree_rename). Pure;
 * WorldScene draws them and maps their rows to the sim's actions.
 */

import { PANEL_STYLE } from '../scenes/textStyle';
import { scorePot } from '../sim/forestScore';
import {
  joinForestCheck,
  liftOutCheck,
  repotCheck,
  type JoinStatus,
  type LiftOutStatus,
} from '../sim/growth';
import { inventoryCount } from '../sim/inventory';
import { sellPrice } from '../sim/shop';
import { getSpecies } from '../sim/species';
import { STYLE_KEYS, getStyle } from '../sim/styles';
import { MAX_TREE_NAME_LENGTH } from '../sim/tree';
import {
  ROOT_REMOVE_VITALITY,
  UNCOVER_EXTRA_STEP_VITALITY,
  overRockCheck,
  removeRootCheck,
  uncoverCheck,
  uncoverCheckAfterRemoval,
  type OverRockStatus,
} from '../sim/rock';
import { cuttingTrunkCheck, type CuttingTrunkStatus } from '../sim/training';
import { MAX_FOREST_TREES, inForest, potOf, potShapeLabel } from '../sim/pots';
import type { BonsaiTree, GameState, PotShape } from '../sim/types';
import {
  PANEL,
  PANEL_INSET,
  panelClose,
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
/** Left edge of the repot panel's Fancy Pot row where the cutting control shares its line, between Standard Pot and the cutting. */
const FANCY_BESIDE_CUTTING_X = TALL_PANEL.x + 130;

/** The repot panel's help line where a juniper cutting cannot be planted as a trunk, by the check's refusal. */
const CUTTING_HELP: Record<Exclude<CuttingTrunkStatus, 'ok'>, string> = {
  not_juniper: 'Juniper cuttings only',
  full: 'Trunks full',
  no_cutting: 'No juniper cutting',
};

/** The repot panel's help line where a tree cannot be planted over a rock, by the check's refusal. */
const OVER_ROCK_HELP: Record<Exclude<OverRockStatus, 'ok' | 'on_rock'>, string> = {
  in_forest: 'Forest trees cannot',
  no_rock: 'No rock in stock',
};

/** The repot panel's help line where a tree on a rock has no root it can spare. */
const REMOVE_ROOT_HELP = 'Only one root left';

/** The uncover row's text where the root being removed is the last with soil left on it. */
const UNCOVER_BLOCKED = 'Uncover roots: none left after removal';

/**
 * The uncover steps a repot of `tree` takes: `uncoverSteps`, or 0 where
 * `removeRoot` would take the last root with soil left on it (the sim refuses
 * that combination, so the panel greys the uncover row).
 */
export function repotUncoverSteps(
  tree: BonsaiTree,
  uncoverSteps: number,
  removeRoot: boolean,
): number {
  return removeRoot && uncoverCheckAfterRemoval(tree) !== 'ok' ? 0 : uncoverSteps;
}

/** The uncover row's label for `steps` steps, with its vitality cost beyond the first step. */
function uncoverLabel(steps: number): string {
  if (steps === 0) return 'Uncover roots: No';
  const cost = (steps - 1) * UNCOVER_EXTRA_STEP_VITALITY;
  const unit = steps === 1 ? 'step' : 'steps';
  return `Uncover roots: ${String(steps)} ${unit}${cost > 0 ? ` (-${String(cost)} vitality)` : ''}`;
}

/** Why a tree cannot join a forest, in the order the check makes them: later ones are nearer to joining. */
export const JOIN_HELP: Record<Exclude<JoinStatus, 'ok'>, string> = {
  out_of_season: 'Spring only',
  same_pot: 'Already in this pot',
  in_forest: 'Lift it out of its forest first',
  not_here: 'Not here or carried',
  pot_shape: 'Forest pots are oval or slab',
  species: 'One species to a forest',
  full: `Forest full (${String(MAX_FOREST_TREES)} trees)`,
  cooldown: 'Repotted too recently',
  no_pot: 'No pot in stock',
};

/** The repot panel's help line where a tree cannot be lifted out of its forest. */
export const LIFT_OUT_HELP: Record<Exclude<LiftOutStatus, 'ok'>, string> = {
  out_of_season: 'Spring only',
  not_forest: 'Not in a forest',
  not_on_floor: "Lift out on a room's floor",
  no_pot: 'No pot in stock',
};

/** The help line where Plant with... has no other tree of the species to offer. */
const NO_PARTNER = 'No other tree of this species';
/** The most trees the Plant with... chooser lists. */
const MAX_CHOICES = 6;

/** A tree's name, or its species where unnamed. */
function label(tree: BonsaiTree): string {
  return tree.name === '' ? getSpecies(tree.speciesKey).displayName : tree.name;
}

/** Every other unsold tree of `tree`'s species with the check's verdict on its joining `tree`'s pot, those that can first. */
function partners(tree: BonsaiTree, state: GameState): { tree: BonsaiTree; status: JoinStatus }[] {
  return state.trees
    .filter(
      (t) => t !== tree && t.speciesKey === tree.speciesKey && potOf(state, t).location !== 'sold',
    )
    .map((t) => ({ tree: t, status: joinForestCheck(t, tree, state) }))
    .sort((a, b) => Number(b.status === 'ok') - Number(a.status === 'ok'));
}

/** The Plant with... control, or the help line saying why not: the refusal nearest to joining among the candidates. */
function plantWith(tree: BonsaiTree, state: GameState): Pick<PanelRow, 'text' | 'id'> {
  const found = partners(tree, state);
  if (found.length === 0) return { text: NO_PARTNER, id: '' };
  if (found.some((p) => p.status === 'ok'))
    return { text: 'Plant with...', id: 'panel-plant-with' };
  const order: readonly JoinStatus[] = Object.keys(JOIN_HELP) as JoinStatus[];
  let nearest = 0;
  found.forEach((p, i) => {
    if (order.indexOf(p.status) > order.indexOf(found[nearest]?.status ?? 'ok')) nearest = i;
  });
  const status = found[nearest]?.status ?? 'ok';
  return { text: status === 'ok' ? '' : JOIN_HELP[status], id: '' };
}

/** The Lift out control, or the help line saying why not. */
function liftOutRow(tree: BonsaiTree, state: GameState): Pick<PanelRow, 'text' | 'id'> {
  const status = liftOutCheck(tree, state);
  return status === 'ok'
    ? { text: 'Lift out', id: 'panel-lift-out' }
    : { text: LIFT_OUT_HELP[status], id: '' };
}

/**
 * Plant with...: the trees of the same species that could join `tree`'s pot
 * (one row each, a tap plants it here) and, as help lines, those that cannot,
 * at most MAX_CHOICES.
 */
export function plantWithPanel(tree: BonsaiTree, state: GameState): PanelModel {
  const choices = partners(tree, state)
    .slice(0, MAX_CHOICES)
    .map(({ tree: t, status }) =>
      status === 'ok'
        ? { text: label(t), id: `panel-join-${String(t.id)}` }
        : { text: `${label(t)}: ${JOIN_HELP[status]}`, id: '' },
    );
  return {
    key: `plant-with:${String(tree.id)}`,
    title: 'Plant With',
    box: TALL_PANEL,
    rows: rows(
      [{ text: `Who joins ${quoted(tree)}?`, id: '', color: QUESTION_COLOR }, ...choices],
      TALL_PANEL,
    ),
  };
}

/**
 * Repot: the tree's pot, vigor and days since the last repot, the premium
 * soil toggle while any is in stock, then one line for how the tree is
 * planted: the shape the new pot will be (a tap cycles it through
 * POT_SHAPES), the lean of the trunk at the roots (a tap steps it by
 * BASE_LEAN_STEP_DEG up to MAX_BASE_LEAN_DEG) and the heading it leans
 * toward (by BASE_HEADING_STEP_DEG), each the tree's own until changed; the
 * cutting-as-trunk toggle at the right of the last of those lines, or in its
 * place the help line saying why a cutting cannot be planted as a trunk; the
 * over-a-rock toggle (or the help line saying why not) two lines above that
 * row, at the same left edge, beside the tree's days or vigor line (for a tree
 * already on a rock, the remove-a-root toggle or the help line saying it has
 * one root left, in that place; while it has roots to bare, the uncover roots
 * row is a line of its own with that toggle beside it, greyed where the root
 * being removed is the last with soil left on it, the premium soil toggle
 * sits at the right of the vigor line instead of a line of its own, and the
 * cutting control or its help line moves to the pot line, with the Fancy Pot
 * row between Standard Pot and it); and
 * one row per pot tier, greyed at 0. Where the rows need a taller pitch
 * (`needsFit`), the species and the current pot share a line, as do the vigor
 * and the days, and the two pot rows share a line, so the box still fits the
 * canvas. The Plant with... and Lift out controls sit right of the two pot
 * rows (on a line of their own where the pots share one); each is replaced by
 * the help line saying why not where the sim would refuse it.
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
  overRock = false,
  uncoverSteps = 0,
  removeRoot = false,
): PanelModel {
  const pot = potOf(state, tree);
  const open = repotCheck(tree, state) === 'ok';
  const rockStatus = overRockCheck(tree, state);
  // The uncover row's label is too long for the right-hand column, so it is a line of its own,
  // and the panel takes the compact layout of the phone to make room for it.
  const uncovering = rockStatus === 'on_rock' && uncoverCheck(tree) === 'ok';
  const fit = needsFit(TALL_PANEL, ui) || uncovering;
  const soil = inventoryCount(state.inventory, 'soil_premium');
  const pots = inventoryCount(state.inventory, 'pot');
  const fancy = inventoryCount(state.inventory, 'fancy_pot');
  const tier = pot.tier === 1 ? 'Fancy' : 'Standard';
  const vigor = `Vigor: ${String(Math.floor(tree.vigor))} / 100`;
  const days = String(state.day - pot.lastRepotDay);
  const items: Omit<PanelRow, 'y'>[] = [
    { text: `Repot ${quoted(tree)}?`, id: '', color: QUESTION_COLOR },
    ...(fit
      ? [{ text: `${vigor}, repotted ${days} days ago`, id: '' }]
      : [
          { text: species(tree), id: '' },
          { text: `Current pot: ${tier}, ${pot.shape}`, id: '' },
          { text: `${vigor} (resets to 50)`, id: '' },
          { text: `Days since last repot: ${days}`, id: '' },
        ]),
  ];
  const mark = `[${premiumSoil ? 'x' : ' '}]`;
  // With the uncover row in place there is no soil line (the toggle sits beside the vigor line),
  // so the box still fits the canvas.
  if (soil === 0) {
    if (!uncovering) items.push({ text: 'Akadama mix: 0', id: '' });
  } else if (!uncovering) {
    if (fit) {
      items.push({ text: `${mark} Use premium soil (${String(soil)} in stock)`, id: 'panel-soil' });
    } else {
      items.push(
        { text: `Akadama mix: ${String(soil)}`, id: '' },
        { text: `${mark} Use premium soil (slower vigor loss)`, id: 'panel-soil' },
      );
    }
  }
  if (uncovering) {
    items.push(
      repotUncoverSteps(tree, 1, removeRoot) === 0
        ? { text: UNCOVER_BLOCKED, id: 'panel-repot-uncover', enabled: false }
        : { text: uncoverLabel(uncoverSteps), id: 'panel-repot-uncover' },
    );
  }
  // The right-hand column holds the cutting row on the last line and the rock row on the one
  // above; with the uncover row in place the remove-a-root toggle sits beside it, a control line
  // already, and the cutting control sits on the pot line, so neither adds height to the fitted panel.
  const potsY = rowY(TALL_PANEL, items.length + 1);
  const cuttingY = uncovering ? potsY : rowY(TALL_PANEL, items.length - 1);
  const rockY = rowY(TALL_PANEL, items.length - (uncovering ? 1 : 2));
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
  const rock: PanelRow =
    rockStatus === 'on_rock'
      ? removeRootCheck(tree) === 'ok'
        ? {
            text: `Remove root: ${removeRoot ? `Yes (-${String(ROOT_REMOVE_VITALITY)})` : 'No'}`,
            id: 'panel-repot-remove-root',
            x: CUTTING_X,
            y: rockY,
          }
        : { text: REMOVE_ROOT_HELP, id: '', x: CUTTING_X, y: rockY }
      : rockStatus === 'ok'
        ? {
            text: `Over a rock: ${overRock ? 'Yes' : 'No'}`,
            id: 'panel-repot-rock',
            x: CUTTING_X,
            y: rockY,
          }
        : { text: OVER_ROCK_HELP[rockStatus], id: '', x: CUTTING_X, y: rockY };
  const soilBesideVigor: PanelRow[] =
    uncovering && soil > 0
      ? [
          {
            text: `${mark} Premium soil (${String(soil)})`,
            id: 'panel-soil',
            x: CUTTING_X,
            y: rowY(TALL_PANEL, 1),
          },
        ]
      : [];
  const itemRows = rows(items, TALL_PANEL)
    .slice(1)
    .flatMap((row) => [row, ...[...soilBesideVigor, rock, cutting].filter((r) => r.y === row.y)]);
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
    enabled: pots > 0 && open,
  };
  const fancyPot = {
    text: `Fancy Pot (${String(fancy)})`,
    id: 'panel-repot-fancy',
    enabled: fancy > 0 && open,
  };
  const left = TALL_PANEL.x + PANEL_INSET;
  const speciesBesideQuestion: PanelRow[] = fit
    ? [
        {
          text: `${getSpecies(tree.speciesKey).displayName}, ${tier.toLowerCase()} ${pot.shape}`,
          id: '',
          x: SECOND_COLUMN_X,
          y: rowY(TALL_PANEL, 0),
        },
      ]
    : [];
  const plant = plantWith(tree, state);
  const lift = liftOutRow(tree, state);
  return {
    key: `repot:${String(tree.id)}`,
    title: 'Repot Tree',
    box: TALL_PANEL,
    rows: [
      ...rows(items.slice(0, 1), TALL_PANEL),
      ...speciesBesideQuestion,
      ...itemRows,
      ...planting,
      ...(fit
        ? [
            { ...standard, x: left, y: potsY },
            { ...fancyPot, x: uncovering ? FANCY_BESIDE_CUTTING_X : SECOND_COLUMN_X, y: potsY },
            ...(uncovering ? [cutting] : []),
            { ...plant, x: left, y: rowY(TALL_PANEL, items.length + 2) },
            { ...lift, x: SECOND_COLUMN_X, y: rowY(TALL_PANEL, items.length + 2) },
          ]
        : [
            { ...standard, y: potsY },
            { ...plant, x: SECOND_COLUMN_X, y: potsY },
            { ...fancyPot, y: rowY(TALL_PANEL, items.length + 2) },
            { ...lift, x: SECOND_COLUMN_X, y: rowY(TALL_PANEL, items.length + 2) },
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
        {
          text: `${inForest(state, tree) ? 'Forest score' : 'Score'}: ${String(scorePot(state, tree).total)} / 100`,
          id: '',
        },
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
 * descriptions are left out to fit the width. The styles run down two
 * columns, the left one first, and `(none)` sits on Close's line at the left,
 * so the list stays clear of Close at either row pitch.
 */
export function stylePanel(tree: BonsaiTree): PanelModel {
  const choices = STYLE_KEYS.map((key) => ({
    text: `${tree.targetStyle === key ? '>' : ' '} ${getStyle(key).displayName}`,
    id: `panel-style-${key}`,
  }));
  const perColumn = Math.ceil(choices.length / 2);
  return {
    key: `style:${String(tree.id)}`,
    title: 'Tree Style',
    box: TALL_PANEL,
    rows: [
      ...choices.map((choice, i) => ({
        ...choice,
        x: i < perColumn ? TALL_PANEL.x + PANEL_INSET : SECOND_COLUMN_X,
        y: rowY(TALL_PANEL, i % perColumn),
      })),
      {
        text: `${tree.targetStyle === '' ? '>' : ' '} (none)`,
        id: 'panel-style-none',
        x: TALL_PANEL.x + PANEL_INSET,
        y: panelClose(TALL_PANEL).y,
      },
    ],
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
