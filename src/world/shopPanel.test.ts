import { describe, expect, it } from 'vitest';
import { SHOP_CATALOGUE, shopBuy } from '../sim/shop';
import { createNewGameState } from '../sim/state';
import { fitRows, panelCloseLabel, PANEL_INSET, panelClose, panelTitleY } from './panels';
import { FRONT_GARDEN_ROOM, SHOP_VEHICLE_KEY } from './frontGardenRoom';
import { SHED_ROOM } from './shedRoom';
import {
  SHOP_PANEL,
  SHOP_ROWS_PER_BLOCK,
  shopBlocks,
  shopColumns,
  shopItemFor,
  shopPanel,
} from './shopPanel';
import { PHONE_UI, estimatedBox } from './uiScale';

// At 10 px, the layouts' bound of 0.6 em a character (Caveat's lines average 0.35 to 0.37 em and its digits 0.45, the sans-serif fallback's lowercase 0.49) and the 1.2 em line (Phaser draws Caveat 12 px tall): 6 px a glyph and a 12 px line. Generous upper bounds.
const GLYPH_W = 6;
const LINE_H = 12;

const lines = (state = createNewGameState()) => {
  const byY = new Map<number, string[]>();
  for (const row of shopPanel(state).rows) byY.set(row.y, [...(byY.get(row.y) ?? []), row.text]);
  return [...byY.values()];
};

describe('shop panel', () => {
  it('opens from the front garden bicycle, titled Shop, and from nothing in the shed', () => {
    const bicycle = FRONT_GARDEN_ROOM.props.find((p) => p.key === SHOP_VEHICLE_KEY);
    expect([bicycle?.key, bicycle?.prompt]).toEqual(['shop_bicycle', 'Go to the shop']);
    expect(SHED_ROOM.props.map((p) => p.prompt)).not.toContain('Shop');
    expect(SHED_ROOM.props.some((p) => p.key === SHOP_VEHICLE_KEY)).toBe(false);
    const model = shopPanel(createNewGameState());
    expect([model.key, model.title, model.box]).toEqual(['shop', 'Shop', SHOP_PANEL]);
  });

  it('lists the catalogue in order under the headers, with prices, counts and the footer', () => {
    const state = createNewGameState();
    state.inventory.clay = 3;
    state.inventory.fancy_pot = 1;
    state.inventory.seed_pine = 2;
    state.inventory.floor_shelf = 4;
    expect(lines(state)).toEqual([
      ['Item', 'Price', 'Owned', 'Item', 'Price', 'Owned'],
      ['Clay', '$4', '3', 'Buy', 'Rock', '$20', '0', 'Buy'],
      ['Pot', '$12', String(state.inventory.pot), 'Buy', 'Juniper Seed', '$9', '1', 'Buy'],
      ['Wire', '$8', String(state.inventory.wire), 'Buy', 'Maple Seed', '$9', '1', 'Buy'],
      [
        'Fertilizer',
        '$10',
        String(state.inventory.fertilizer),
        'Buy',
        'Pine Seed',
        '$9',
        '2',
        'Buy',
      ],
      ['Fancy Pot', '$80', '1', 'Buy', 'Pedestal', '$30', '1', 'Buy'],
      [
        'Akadama Mix',
        '$18',
        String(state.inventory.soil_premium),
        'Buy',
        'Floor shelf',
        '$50',
        '4',
        'Buy',
      ],
      ['Money: $100'],
    ]);
  });

  it('enables a Buy only while the money covers one unit', () => {
    const state = createNewGameState();
    const enabled = () =>
      shopPanel(state)
        .rows.filter((r) => r.id !== '' && r.enabled !== false)
        .map((r) => r.id);
    state.money = 80;
    expect(enabled()).toEqual(SHOP_CATALOGUE.map((i) => `panel-buy-${i.key}`));
    state.money = 79;
    expect(enabled()).not.toContain('panel-buy-fancy_pot');
    expect(enabled()).toContain('panel-buy-floor_shelf');
    state.money = 49;
    expect(enabled()).not.toContain('panel-buy-floor_shelf');
    expect(enabled()).toContain('panel-buy-pedestal');
    state.money = 29;
    expect(enabled()).toEqual([
      'panel-buy-clay',
      'panel-buy-pot',
      'panel-buy-wire',
      'panel-buy-fertilizer',
      'panel-buy-soil_premium',
      'panel-buy-rock',
      'panel-buy-seed_juniper',
      'panel-buy-seed_maple',
      'panel-buy-seed_pine',
    ]);
    state.money = 10;
    expect(enabled()).toEqual([
      'panel-buy-clay',
      'panel-buy-wire',
      'panel-buy-fertilizer',
      'panel-buy-seed_juniper',
      'panel-buy-seed_maple',
      'panel-buy-seed_pine',
    ]);
    state.money = 8;
    expect(enabled()).toEqual(['panel-buy-clay', 'panel-buy-wire']);
    state.money = 3;
    expect(enabled()).toEqual([]);
  });

  it('maps a Buy id back to its item, and a buy shows in the next model', () => {
    const state = createNewGameState();
    const clay = shopItemFor('panel-buy-clay');
    expect(clay).toEqual({ key: 'clay', label: 'Clay', price: 4, section: 'supplies' });
    expect(shopItemFor('panel-buy-pedestal')?.price).toBe(30);
    expect(shopItemFor('panel-buy-floor_shelf')?.price).toBe(50);
    expect(shopItemFor('panel-close')).toBeUndefined();
    const owned = state.inventory.clay;
    if (clay) expect(shopBuy(state, clay.key, 1, clay.price)).toBe(true);
    expect(lines(state)[1]).toEqual([
      'Clay',
      '$4',
      String(owned + 1),
      'Buy',
      'Rock',
      '$20',
      '0',
      'Buy',
    ]);
    expect(lines(state)[7]).toEqual(['Money: $96']);
  });

  it('fits the 480x270 canvas: columns apart, lines apart, all above Close', () => {
    expect(SHOP_PANEL.x * 2 + SHOP_PANEL.w).toBe(480);
    expect(SHOP_PANEL.y * 2 + SHOP_PANEL.h).toBe(270);
    const state = createNewGameState();
    state.money = 9_999_999;
    state.inventory.clay = 999;
    state.inventory.seed_pine = 999;
    state.inventory.floor_shelf = 999;
    const rows = shopPanel(state).rows;
    const edges = [0, 1].flatMap((block) => {
      const cols = shopColumns(block);
      return [cols.item, cols.price, cols.owned, cols.buy];
    });
    expect(edges).toEqual([...edges].sort((a, b) => a - b));
    for (const row of rows) {
      const left = row.x ?? NaN;
      // A block's Buy stops short of the next block's Item, the last one short of the inset.
      const next =
        edges.find((e) => e > left) ?? SHOP_PANEL.x + SHOP_PANEL.w - PANEL_INSET + GLYPH_W;
      // The footer spans the line; columns stay short of the next one.
      const limit = row.text.startsWith('Money') ? SHOP_PANEL.x + SHOP_PANEL.w : next - GLYPH_W;
      expect(left + row.text.length * GLYPH_W).toBeLessThanOrEqual(limit);
    }
    const ys = [...new Set(rows.map((r) => r.y))];
    expect(ys).toHaveLength(SHOP_ROWS_PER_BLOCK + 2);
    expect(SHOP_CATALOGUE.length).toBeLessThanOrEqual(2 * SHOP_ROWS_PER_BLOCK);
    let above = panelTitleY(SHOP_PANEL);
    expect(above - LINE_H / 2).toBeGreaterThanOrEqual(SHOP_PANEL.y);
    for (const y of ys) {
      expect(y - above).toBeGreaterThanOrEqual(LINE_H);
      above = y;
    }
    const close = panelClose(SHOP_PANEL);
    expect(above + LINE_H / 2).toBeLessThanOrEqual(close.y - LINE_H / 2);
    expect(close.y + LINE_H / 2).toBeLessThanOrEqual(SHOP_PANEL.y + SHOP_PANEL.h);
    expect((panelCloseLabel('Esc').length * GLYPH_W) / 2).toBeLessThan(SHOP_PANEL.w / 2);
  });

  it('on the phone, ends the text of every column short of the next column, in every block', () => {
    const state = createNewGameState();
    state.money = 9_999_999;
    for (const key of ['clay', 'seed_juniper', 'seed_pine', 'floor_shelf'] as const) {
      state.inventory[key] = 999;
    }
    const blocks = shopBlocks(PHONE_UI);
    expect(blocks).toBe(3);
    const edges = Array.from({ length: blocks }, (_, b) => shopColumns(b, blocks)).flatMap(
      (cols) => [cols.item, cols.price, cols.owned, cols.buy],
    );
    expect(edges).toEqual([...edges].sort((a, b) => a - b));
    const end = SHOP_PANEL.x + SHOP_PANEL.w - PANEL_INSET;
    const rows = fitRows(shopPanel(state, PHONE_UI), PHONE_UI).rows;
    for (const row of rows) {
      if (row.text.startsWith('Money')) continue;
      const left = row.x ?? NaN;
      // The next text on the line (the headers have no Buy), or the panel's inset.
      const next =
        edges.find((e) => e > left && rows.some((r) => r.y === row.y && r.x === e)) ?? end;
      // Caveat at the phone's body size, by the layouts' own estimate, and 2 px clear.
      const right = left + estimatedBox(row.text, 0, 0, 0, 0, PHONE_UI).w;
      expect(right, row.text).toBeLessThanOrEqual(next - 2);
    }
  });
});
