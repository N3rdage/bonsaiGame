/**
 * The world's modal panels (obj_ui_panel and its children) as plain data: the
 * box, title, rows and Close button, in logical px on the 480x270 canvas.
 * Pure; WorldScene draws them and maps row ids to actions. A tree's panel is
 * the inspector (inspector.ts).
 */

import type { BonsaiTree } from '../sim/types';
import { withCloseKey, type CloseKey } from './closeKey';
import { GAME_HEIGHT } from './resolution';
import { slotRowText, type SlotRow } from './saveSlots';
import { treeLabel } from './treeSprites';
import { controlPitch, type UiMetrics } from './uiScale';

/** A panel's box in logical px and the pitch of its rows. */
export interface PanelBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly rowSpacing: number;
}

/** The box, centred on the canvas (obj_ui_panel auto-centres); wide enough for a full slot row. */
export const PANEL = { x: 40, y: 60, w: 400, h: 150, rowSpacing: 22 } as const;
/** The taller box, also centred, for the repot, sell and style panels' longer lists. */
export const TALL_PANEL = { x: 40, y: 10, w: 400, h: 250, rowSpacing: 20 } as const;
/** Left inset of the title and the rows (text origin 0, 0.5). */
export const PANEL_INSET = 10;
/** Vertical centre of PANEL's title. */
export const PANEL_TITLE_Y = panelTitleY(PANEL);
/** Each row's band in PANEL; the first row's centre is 36 px below the top. */
export const PANEL_ROW_SPACING = PANEL.rowSpacing;
/** Centre of the Close button (text origin 0.5). */
export const PANEL_CLOSE = panelClose(PANEL);
/** The Close button's label, naming `key` (src/world/closeKey.ts). */
export function panelCloseLabel(key: CloseKey | undefined): string {
  return withCloseKey('Close', key);
}
/** The height of a panel's title band, the title centred in it (panelTitleY). */
export const PANEL_TITLE_H = 24;

/** Vertical centre of `box`'s title. */
export function panelTitleY(box: PanelBox): number {
  return box.y + 12;
}

/** Centre of `box`'s Close button. */
export function panelClose(box: PanelBox): { readonly x: number; readonly y: number } {
  return { x: box.x + box.w / 2, y: box.y + box.h - 16 };
}

export interface PanelRow {
  readonly text: string;
  /** Control id when the row can be tapped, '' for plain text. */
  readonly id: string;
  /** Vertical centre. */
  readonly y: number;
  /** Left edge, for a row in a column; the box's inset when absent. The right edge with `align: 'right'`. */
  readonly x?: number;
  /** 'right' for plain text right-aligned at `x` (text origin 1, 0.5), as a column of counts. */
  readonly align?: 'right';
  /** False for a greyed button: drawn in PANEL_STYLE.disabled (src/scenes/textStyle.ts) and not a control. */
  readonly enabled?: boolean;
  /** Text colour overriding the default. */
  readonly color?: string;
}

export interface PanelModel {
  /** The hook's `panel`: 'slots', 'shop', 'plant', 'pedestal:<pedestalKey>' or a tree's sub-panel ('repot:<id>', ...). */
  readonly key: string;
  readonly title: string;
  readonly rows: readonly PanelRow[];
  /** The box the rows are laid out in; PANEL when absent. */
  readonly box?: PanelBox;
  /** True while the player types into the panel, where Q is a letter and cannot name the close key. */
  readonly textEntry?: boolean;
}

/** Vertical centre of `box`'s line `i`: one `rowSpacing` apart from 36 px below its top. */
export function rowY(box: PanelBox, i: number): number {
  return box.y + 36 + i * box.rowSpacing;
}

/** Whether `row` is a control: it has an id and is not greyed. */
export function isControl(row: PanelRow): boolean {
  return row.id !== '' && row.enabled !== false;
}

/** Whether `fitRows` re-lays rows of `box` out at `ui`: its tap target is taller than the row pitch. */
export function needsFit(box: PanelBox, ui: UiMetrics): boolean {
  return controlPitch(ui) > box.rowSpacing;
}

/**
 * `model` re-laid out so every control's tap target fits its line (backlog
 * #87): where `ui.hit` is above the box's `rowSpacing`, a line (the rows
 * sharing a `y`) with a control gets `ui.hit` of pitch instead of
 * `rowSpacing`, a text line keeps it, each gap growing by half of each
 * neighbour's extra; the rows on Close's line stay on it. The box grows to
 * hold the lines above Close's tap target and is recentred on the canvas;
 * `x` and `w` stay. At or under `rowSpacing` the model is returned as is. A
 * single column of plain rows that would still overflow the canvas is split
 * into two columns first.
 */
export function fitRows(model: PanelModel, ui: UiMetrics): PanelModel {
  if (!needsFit(model.box ?? PANEL, ui)) return model;
  const single = fitLines(model, ui);
  const columns = (single.box?.h ?? 0) > GAME_HEIGHT ? twoColumns(model) : undefined;
  return columns ? fitLines(columns, ui) : single;
}

/**
 * `model` with its single column of plain rows (no `x`, one per line, Close
 * apart) split into two side-by-side columns, the left one the longer, so a
 * list too tall for the canvas at a large tap target takes half the lines.
 * Undefined when the rows are not such a column.
 */
function twoColumns(model: PanelModel): PanelModel | undefined {
  const box = model.box ?? PANEL;
  const closeY = panelClose(box).y;
  const list = model.rows.filter((r) => r.y !== closeY);
  if (list.length < 2 || list.some((r) => r.x !== undefined || r.align !== undefined))
    return undefined;
  if (new Set(list.map((r) => r.y)).size !== list.length) return undefined;
  const lines = Math.ceil(list.length / 2);
  return {
    ...model,
    rows: model.rows.map((r) => {
      const i = list.indexOf(r);
      if (i < 0) return r;
      return i < lines
        ? { ...r, y: rowY(box, i) }
        : { ...r, y: rowY(box, i - lines), x: box.x + box.w / 2 + PANEL_INSET };
    }),
  };
}

/** The one-line-per-pitch layout of `fitRows`, for a model that needs fitting. */
function fitLines(model: PanelModel, ui: UiMetrics): PanelModel {
  const box = model.box ?? PANEL;
  const spacing = box.rowSpacing;
  const closeY = panelClose(box).y;
  const lineYs = [...new Set(model.rows.map((r) => r.y))]
    .filter((y) => y !== closeY)
    .sort((a, b) => a - b);
  const band = (y: number): number =>
    model.rows.some((r) => r.y === y && isControl(r))
      ? Math.max(spacing, controlPitch(ui))
      : spacing;
  const offsets = new Map<number, number>();
  let prev: number | undefined;
  for (const y of lineYs) {
    const offset =
      prev === undefined
        ? y - box.y
        : (offsets.get(prev) ?? 0) + y - prev + (band(prev) + band(y)) / 2 - spacing;
    offsets.set(y, Math.ceil(offset));
    prev = y;
  }
  const closeBand = Math.max(spacing, controlPitch(ui));
  const last = prev === undefined ? 0 : (offsets.get(prev) ?? 0) + band(prev) / 2;
  const h = Math.max(box.h, Math.ceil(last + closeBand / 2 + (box.y + box.h - closeY)));
  const y = h === box.h ? box.y : Math.floor((GAME_HEIGHT - h) / 2);
  const fitted = { ...box, y, h };
  const fittedClose = panelClose(fitted).y;
  return {
    ...model,
    box: fitted,
    rows: model.rows.map((r) => ({
      ...r,
      y: r.y === closeY ? fittedClose : y + (offsets.get(r.y) ?? 0),
    })),
  };
}

/** Lays `items` out as rows of `box`, one per line. */
export function rows(items: readonly Omit<PanelRow, 'y'>[], box: PanelBox = PANEL): PanelRow[] {
  return items.map((item, i) => ({ ...item, y: rowY(box, i) }));
}

/**
 * `text` broken at spaces into lines of at most `maxChars` characters (a
 * longer word gets a line of its own), since a row is a single line.
 */
export function wrapLines(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  return line ? [...lines, line] : lines;
}

/**
 * obj_ui_pedestal for an empty pedestal: `Place <label>` while a tree is
 * carried, else how to display one (the prototype listed the shed's trees here).
 */
export function pedestalPanel(pedestalKey: string, carried: BonsaiTree | undefined): PanelModel {
  return {
    key: `pedestal:${pedestalKey}`,
    title: 'Display Pedestal',
    rows: rows([
      carried
        ? { text: `Place ${treeLabel(carried)}`, id: 'panel-place' }
        : { text: 'This pedestal is empty. Carry a tree here to display it.', id: '' },
    ]),
  };
}

/**
 * obj_ui_save_slots in load mode: one row per slot; only readable saves are
 * tappable and carry the `[Load]` action (an empty or unreadable one is shown, not offered).
 */
export function loadSlotsPanel(slots: readonly SlotRow[]): PanelModel {
  return {
    key: 'slots',
    title: 'Load Game',
    rows: rows(
      slots.map((row) =>
        row.status === 'occupied'
          ? { text: `${slotRowText(row)}  [Load]`, id: `panel-slot-${String(row.slot)}` }
          : { text: slotRowText(row), id: '' },
      ),
    ),
  };
}
