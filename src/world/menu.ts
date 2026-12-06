/**
 * Layout of the world HUD: the badge, the toast, the round Use button with its caption and the
 * Menu button (tap for its panel, hold for the Notebook) with its panel (Put down while carrying,
 * Place item or Stop placing and Next in a
 * room that takes furniture, Inventory, Notebook, Sleep, Sleep a week, Save, Load, Settings, Benchmark and Room times while the 3D world is on, Title), the
 * carry line, in logical px on the 480x270
 * canvas. Pure data; WorldScene draws it.
 */

import { withCloseKey } from './closeKey';
import { GAME_HEIGHT, GAME_WIDTH } from './resolution';
import { controlPitch, estimatedBox, estimatedHudBox, hitRect, type UiMetrics } from './uiScale';

/** Top-right anchor of the HUD badge (text origin 1, 0). */
export const HUD_BADGE = { right: 472, top: 2 } as const;
/** Top-left of the `Menu` button (text origin 0, 0), where the toast used to start. */
export const MENU_BUTTON = { left: 6, top: 2 } as const;
/** Smallest and largest diameter of the round Use button, in logical px. */
const USE_DIAMETER = { min: 30, max: 72 } as const;
/** Clear space between the Use button and the canvas edge, at least, in logical px. */
const USE_MARGIN = 6;
/** Distance between the Use button's top and its caption's bottom. */
export const USE_CAPTION_GAP = 2;
/** How long a press on the `Menu` button must last to open the Notebook instead of the menu. */
export const MENU_HOLD_MS = 500;

/** The round Use button: centre and radius in logical px. */
export interface UseCircle {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/**
 * The Use button, shown while a prop is in range: bottom-right, 1.5 tap targets
 * across (within USE_DIAMETER), the tap gap (at least USE_MARGIN) clear of the
 * canvas edges. Its caption is right-aligned above it.
 */
export function useCircle(ui: UiMetrics): UseCircle {
  const d = Math.min(USE_DIAMETER.max, Math.max(USE_DIAMETER.min, Math.round(ui.hit * 1.5)));
  const r = d / 2;
  const margin = Math.max(USE_MARGIN, ui.gap);
  return { x: GAME_WIDTH - margin - r, y: GAME_HEIGHT - margin - r, r };
}
/** Left edge of the toast, to the right of the Menu button. */
export const TOAST_X = 52;
/** The open panel's rectangle (top-left and size), just under the Menu button. */
export const MENU_PANEL = { x: 4, y: 16, w: 90, h: 134 } as const;
/** Left inset of the row labels inside the panel. */
export const MENU_ROW_INSET = 6;
/** Vertical distance between row centres; each row's tap band is this tall. */
export const MENU_ROW_SPACING = 16;

/** Top-right anchor of the `Carrying: <label>` line under the badge (text origin 1, 0). */
export const CARRY_TEXT = { right: 472, top: 14 } as const;
/** Top-right anchor of the time-of-day line under the carry line (text origin 1, 0). */
export const TIME_TEXT = { right: 472, top: 26 } as const;

export type MenuItemId =
  | 'putdown'
  | 'place'
  | 'place-next'
  | 'inventory'
  | 'notebook'
  | 'sleep'
  | 'sleep-week'
  | 'save'
  | 'load'
  | 'settings'
  | 'bench'
  | 'times'
  | 'title';

/** What the panel's leading rows depend on: a carried tree, and the placement mode. */
export interface MenuOptions {
  readonly carrying: boolean;
  /** The room takes furniture and some is in stock: `Place item` while not placing. */
  readonly placeable: boolean;
  readonly placing: boolean;
  /** While placing, the kind `Next:` switches to, if another is in stock. */
  readonly nextKind?: string | undefined;
  /** Whether Escape reaches the game (src/world/closeKey.ts): the Title item names it, else no key. */
  readonly escapeReaches: boolean;
}

export interface MenuItem {
  readonly id: MenuItemId;
  readonly label: string;
  /** Left edge of the label (text origin 0, 0.5). */
  readonly x: number;
  /** Vertical centre of the row. */
  readonly y: number;
}

const ITEMS: readonly { id: MenuItemId; label: string }[] = [
  { id: 'inventory', label: 'Inventory (I)' },
  { id: 'notebook', label: 'Notebook (J)' },
  { id: 'sleep', label: 'Sleep (Z)' },
  { id: 'sleep-week', label: 'Sleep a week' },
  { id: 'save', label: 'Save (F5)' },
  { id: 'load', label: 'Load (F9)' },
  { id: 'settings', label: 'Settings' },
];

/** The least room between the panel's edge and its rows' bands. */
const MENU_PAD = 3;

function entries(o: MenuOptions): readonly { id: MenuItemId; label: string }[] {
  const lead: { id: MenuItemId; label: string }[] = [];
  if (o.carrying) lead.push({ id: 'putdown', label: 'Put down' });
  if (o.placing) lead.push({ id: 'place', label: 'Stop placing' });
  else if (o.placeable) lead.push({ id: 'place', label: 'Place item' });
  if (o.placing && o.nextKind !== undefined) {
    lead.push({ id: 'place-next', label: `Next: ${o.nextKind}` });
  }
  return [
    ...lead,
    ...ITEMS,
    { id: 'bench', label: 'Benchmark' },
    { id: 'times', label: 'Room times' },
    { id: 'title', label: withCloseKey('Title', o.escapeReaches ? 'Esc' : undefined) },
  ];
}

/** The row pitch: MENU_ROW_SPACING, or the tap target and its gap where that is taller. */
export function menuRowPitch(ui: UiMetrics): number {
  return Math.max(MENU_ROW_SPACING, controlPitch(ui));
}

/** The bottom of the `Menu` button's tap target, from its estimated text box. */
function menuButtonHitBottom(ui: UiMetrics): number {
  const r = hitRect(estimatedHudBox('Menu', MENU_BUTTON.left, MENU_BUTTON.top, 0, 0, ui), ui.hit);
  return r.y + r.h;
}

/**
 * The panel's top, height and columns and where its rows start: MENU_PANEL,
 * its top lowered to just above the Menu button's tap target and its height
 * grown to hold rows of `ui`'s pitch, the rows centred in it. Where one column
 * would reach the canvas's bottom edge, the rows split evenly into as many
 * columns as keep it clear, and the panel hugs them.
 */
function layout(
  options: MenuOptions,
  ui: UiMetrics,
): { y: number; h: number; top: number; perColumn: number; xs: number[]; w: number } {
  const count = entries(options).length;
  const pitch = menuRowPitch(ui);
  const minTop = Math.max(MENU_PANEL.y + MENU_PAD, menuButtonHitBottom(ui) + ui.gap / 2);
  const y = Math.max(MENU_PANEL.y, minTop - MENU_PAD);
  const fit = Math.max(1, Math.floor((GAME_HEIGHT - ui.gap / 2 - y - 2 * MENU_PAD) / pitch));
  const columns = Math.ceil(count / fit);
  const perColumn = Math.ceil(count / columns);
  const rowsH = perColumn * pitch;
  const h = Math.max(columns === 1 ? MENU_PANEL.h : 0, rowsH + 2 * MENU_PAD);
  const { xs, w } = columnXs(entries(options), perColumn, ui);
  return { y, h, top: y + (h - rowsH) / 2, perColumn, xs, w };
}

/**
 * The left edge of each column's labels and the panel's width. A column is
 * as wide as its labels' tap targets (the text grown to
 * `ui.hit`), and the next column starts right of them
 * `ui.gap` on, so no two rows share a tap.
 */
function columnXs(
  rows: readonly { label: string }[],
  perColumn: number,
  ui: UiMetrics,
): { xs: number[]; w: number } {
  const columns = Math.ceil(rows.length / perColumn);
  const first = MENU_PANEL.x + MENU_ROW_INSET;
  const xs: number[] = [];
  let right = 0;
  for (let c = 0; c < columns; c++) {
    let overhang = 0;
    let reach = 0;
    for (const { label } of rows.slice(c * perColumn, (c + 1) * perColumn)) {
      const w = estimatedBox(label, 0, 0, 0, 0, ui).w;
      const grown = Math.max(w, ui.hit);
      overhang = Math.max(overhang, (grown - w) / 2);
      reach = Math.max(reach, (w + grown) / 2);
    }
    const x = c === 0 ? first : right + overhang + ui.gap;
    xs.push(x);
    right = x + reach;
  }
  // One column keeps MENU_PANEL.w; several hug the last column's labels.
  const w = columns === 1 ? MENU_PANEL.w : right + MENU_ROW_INSET - MENU_PANEL.x;
  return { xs, w };
}

/** The open panel's rectangle: MENU_PANEL, lower, taller and wider where `ui`'s rows need it. */
export function menuPanel(
  options: MenuOptions,
  ui: UiMetrics,
): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
  const { y, h, w } = layout(options, ui);
  return { ...MENU_PANEL, y, h, w };
}

/**
 * The panel's rows, top to bottom and then column by column, centred in the
 * panel's height and clear of the Menu button's tap target, one
 * `menuRowPitch` apart; `Put down` first while carrying a tree, then
 * `Place item` (or `Stop placing` and `Next: <kind>` while placing).
 */
export function menuItems(options: MenuOptions, ui: UiMetrics): readonly MenuItem[] {
  const pitch = menuRowPitch(ui);
  const { top, perColumn, xs } = layout(options, ui);
  return entries(options).map((item, i) => ({
    ...item,
    x: xs[Math.floor(i / perColumn)] ?? MENU_PANEL.x + MENU_ROW_INSET,
    y: top + ((i % perColumn) + 0.5) * pitch,
  }));
}
