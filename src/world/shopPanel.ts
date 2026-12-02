/**
 * The shop's panel (obj_shop_kiosk, obj_ui_shop) as a PanelModel:
 * `Item`, `Price` and `Owned` headers over each block, one line per
 * SHOP_CATALOGUE entry with its `Buy` button, and the `Money: $N` footer. Pure; WorldScene draws it and
 * buys through `shopBuy`, then reopens it with the new state.
 */

import { PANEL_STYLE } from '../scenes/textStyle';
import { inventoryCount } from '../sim/inventory';
import { SHOP_CATALOGUE, type ShopItem } from '../sim/shop';
import type { GameState } from '../sim/types';
import { PANEL_INSET, needsFit, panelClose, rowY, type PanelModel, type PanelRow } from './panels';
import { GAME_HEIGHT } from './resolution';
import { DESKTOP_UI, controlPitch, type UiMetrics } from './uiScale';

/**
 * The shop's box, centred on the canvas: two blocks side by side, each with
 * headers and up to `SHOP_ROWS_PER_BLOCK` items, and the footer above Close.
 */
export const SHOP_PANEL = { x: 10, y: 25, w: 460, h: 220, rowSpacing: 20 } as const;

/**
 * Items per block with a mouse: six lines, so the catalogue's seed packets
 * start a second block and the furniture follows them there.
 */
export const SHOP_ROWS_PER_BLOCK = 6;

/** The box height the shop's title, headers and Close take, and what `fitRows` adds for each Buy line (see shopRowsPerBlock). */
const SHOP_FIXED_H = 62;

/**
 * Items per block at `ui`: SHOP_ROWS_PER_BLOCK with a mouse; with a finger as
 * many Buy lines of `controlPitch` as the canvas holds under the headers and
 * above Close, the catalogue spread over more blocks.
 */
export function shopRowsPerBlock(ui: UiMetrics): number {
  if (!needsFit(SHOP_PANEL, ui)) return SHOP_ROWS_PER_BLOCK;
  const room = (GAME_HEIGHT - SHOP_FIXED_H) / controlPitch(ui) - 0.5;
  return Math.min(SHOP_ROWS_PER_BLOCK, Math.max(1, Math.floor(room)));
}

/** The number of blocks the catalogue takes at `ui`. */
export function shopBlocks(ui: UiMetrics): number {
  return Math.ceil(SHOP_CATALOGUE.length / shopRowsPerBlock(ui));
}

/**
 * Left edges of block `block`'s columns (obj_ui_shop's item, price, owned and
 * buy columns) among `blocks` blocks: the prototype's spacing for two, a
 * tighter one that keeps the Buy button inside its block for more.
 */
export function shopColumns(
  block: number,
  blocks = 2,
): {
  item: number;
  price: number;
  owned: number;
  buy: number;
} {
  const left = SHOP_PANEL.x + (block * SHOP_PANEL.w) / blocks;
  if (blocks > 2) {
    return { item: left + 6, price: left + 66, owned: left + 92, buy: left + 112 };
  }
  return { item: left + PANEL_INSET, price: left + 100, owned: left + 140, buy: left + 185 };
}

/** The headers in the heading ink, the items in ink, the footer in the softer ink (PANEL_STYLE). */
export const SHOP_HEADER_COLOR = PANEL_STYLE.heading;
export const SHOP_FOOTER_COLOR = PANEL_STYLE.soft;
const ITEM_COLOR: string = PANEL_STYLE.text;

/** The control id of `item`'s Buy button. */
export function buyId(item: ShopItem): string {
  return `panel-buy-${item.key}`;
}

/** The catalogue entry a Buy control id names, if any. */
export function shopItemFor(id: string): ShopItem | undefined {
  return SHOP_CATALOGUE.find((item) => buyId(item) === id);
}

/**
 * The shop over `state`: a Buy is enabled only while the player can afford
 * one unit. Where the Buy rows need a taller pitch (`needsFit`), the footer
 * moves onto Close's line, left of it, so the box still fits the canvas.
 */
export function shopPanel(
  state: Pick<GameState, 'money' | 'inventory'>,
  ui: UiMetrics = DESKTOP_UI,
): PanelModel {
  const cell = (line: number, x: number, text: string, color = ITEM_COLOR): PanelRow => ({
    text,
    id: '',
    x,
    y: rowY(SHOP_PANEL, line),
    color,
  });
  const perBlock = shopRowsPerBlock(ui);
  const blocks = shopBlocks(ui);
  const header = Array.from({ length: blocks }, (_, b) => shopColumns(b, blocks)).flatMap(
    (cols) => [
      cell(0, cols.item, 'Item', SHOP_HEADER_COLOR),
      cell(0, cols.price, 'Price', SHOP_HEADER_COLOR),
      cell(0, cols.owned, 'Owned', SHOP_HEADER_COLOR),
    ],
  );
  const items = SHOP_CATALOGUE.flatMap((item, i) => {
    const cols = shopColumns(Math.floor(i / perBlock), blocks);
    const line = (i % perBlock) + 1;
    return [
      cell(line, cols.item, item.label),
      cell(line, cols.price, `$${String(item.price)}`),
      cell(line, cols.owned, String(inventoryCount(state.inventory, item.key))),
      {
        text: 'Buy',
        id: buyId(item),
        x: cols.buy,
        y: rowY(SHOP_PANEL, line),
        enabled: state.money >= item.price,
      },
    ];
  });
  const money = `Money: $${String(state.money)}`;
  const left = shopColumns(0).item;
  const footer = needsFit(SHOP_PANEL, ui)
    ? { ...cell(0, left, money, SHOP_FOOTER_COLOR), y: panelClose(SHOP_PANEL).y }
    : cell(SHOP_ROWS_PER_BLOCK + 1, left, money, SHOP_FOOTER_COLOR);
  return { key: 'shop', title: 'Shop', box: SHOP_PANEL, rows: [...header, ...items, footer] };
}
