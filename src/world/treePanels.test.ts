import { describe, expect, it } from 'vitest';
import { scorePot } from '../sim/forestScore';
import { joinForest } from '../sim/growth';
import { addTree, addTreeToPot, ownPot, potOf } from '../sim/pots';
import { sellPrice } from '../sim/shop';
import { createNewGameState } from '../sim/state';
import { SCENARIOS } from '../sim/scenarios';
import { CARRIED, setLocation, spawnTree } from '../sim/tree';
import { STYLE_KEYS } from '../sim/styles';
import { MAX_SECONDARY_TRUNKS } from '../sim/training';
import type { BonsaiTree, GameState } from '../sim/types';
import { PANEL, PANEL_INSET, fitRows, panelClose, panelTitleY, type PanelModel } from './panels';
import { DESKTOP_UI, PHONE_UI } from './uiScale';
import {
  PRICE_COLOR,
  renameCounter,
  renameInput,
  renamePanel,
  plantWithPanel,
  repotPanel,
  repotUncoverSteps,
  sellPanel,
  stylePanel,
} from './treePanels';

// At 10 px, the layouts' bound of 0.6 em a character (Caveat's lines average 0.35 to 0.37 em and its digits 0.45, the sans-serif fallback's lowercase 0.49) and the 1.2 em line (Phaser draws Caveat 12 px tall): generous upper bounds of a glyph's width and a line's height.
const GLYPH_W = 6;
const LINE_H = 12;

function starter(): { state: GameState; tree: BonsaiTree } {
  const state = createNewGameState();
  const tree = state.trees[0];
  if (!tree) throw new Error('no starter');
  return { state, tree };
}

const lines = (m: PanelModel): [string, string][] => m.rows.map((r) => [r.text, r.id]);

/** Title, lines and Close inside the box, in order and at least a line apart; rows sharing a line in order across it. */
function fits(m: PanelModel): boolean {
  const box = m.box ?? PANEL;
  const close = panelClose(box);
  let above = panelTitleY(box);
  let right = box.x;
  for (const row of m.rows) {
    const x = row.x ?? box.x + PANEL_INSET;
    if (row.y === above ? x < right : row.y - above < LINE_H) return false;
    right = x + row.text.length * GLYPH_W;
    if (right > box.x + box.w - PANEL_INSET) return false;
    above = row.y;
  }
  return (
    close.y - above >= LINE_H &&
    close.y + LINE_H / 2 <= box.y + box.h &&
    box.x * 2 + box.w === 480 &&
    box.y >= 0 &&
    box.y * 2 + box.h === 270
  );
}

describe('repot panel', () => {
  it('shows the prototype lines and the standard pot only, without akadama', () => {
    const { state, tree } = starter();
    state.day = 120;
    tree.vigor = 31.7;
    state.inventory.pot = 2;
    state.inventory.fancy_pot = 0;
    state.inventory.soil_premium = 0;
    const m = repotPanel(tree, state, false);
    expect([m.key, m.title]).toEqual(['repot:0', 'Repot Tree']);
    expect(lines(m)).toEqual([
      ['Repot "Granny\'s"?', ''],
      ['Species: Juniper', ''],
      ['Current pot: Standard, round', ''],
      ['Vigor: 31 / 100 (resets to 50)', ''],
      ['Days since last repot: 120', ''],
      ['No rock in stock', ''],
      ['Akadama mix: 0', ''],
      ['No juniper cutting', ''],
      ['Shape: Round (tap to change)', 'panel-pot-shape'],
      ['Lean: 0°', 'panel-base-lean'],
      ['Toward: 0°', 'panel-base-heading'],
      ['Standard Pot (2)', 'panel-repot-standard'],
      ['No other tree of this species', ''],
      ['Fancy Pot (0)', 'panel-repot-fancy'],
      ['Not in a forest', ''],
    ]);
    expect(new Set(m.rows.slice(-7, -4).map((r) => r.y)).size).toBe(1);
    const pots = m.rows.filter((r) => r.id.startsWith('panel-repot-'));
    expect(pots.map((r) => r.enabled ?? true)).toEqual([true, false]);
    expect(fits(m)).toBe(true);
  });

  it('greys the standard pot without stock and offers the soil toggle with akadama', () => {
    const { state, tree } = starter();
    tree.name = '';
    state.day = 113;
    ownPot(state, tree).tier = 1;
    state.inventory.pot = 0;
    state.inventory.fancy_pot = 1;
    state.inventory.soil_premium = 3;
    const off = repotPanel(tree, state, false);
    expect(off.rows[0]?.text).toBe('Repot (unnamed)?');
    expect(off.rows[2]?.text).toBe('Current pot: Fancy, round');
    expect(lines(off).slice(-11)).toEqual([
      ['Akadama mix: 3', ''],
      ['No rock in stock', ''],
      ['[ ] Use premium soil (slower vigor loss)', 'panel-soil'],
      ['No juniper cutting', ''],
      ['Shape: Round (tap to change)', 'panel-pot-shape'],
      ['Lean: 0°', 'panel-base-lean'],
      ['Toward: 0°', 'panel-base-heading'],
      ['Standard Pot (0)', 'panel-repot-standard'],
      ['No other tree of this species', ''],
      ['Fancy Pot (1)', 'panel-repot-fancy'],
      ['Not in a forest', ''],
    ]);
    const pots = off.rows.filter((r) => r.id.startsWith('panel-repot-'));
    expect(pots.map((r) => r.enabled)).toEqual([false, true]);
    const on = repotPanel(tree, state, true);
    expect(on.rows.at(-9)?.text).toBe('[x] Use premium soil (slower vigor loss)');
    expect(fits(on)).toBe(true);
  });

  it('offers the cutting as a trunk toggle for a juniper with room and a cutting', () => {
    const { state, tree } = starter();
    state.inventory.cutting_juniper = 1;
    state.inventory.soil_premium = 1;
    const row = (m: PanelModel) => m.rows.find((r) => r.id === 'panel-repot-cutting')?.text;
    expect(row(repotPanel(tree, state, false))).toBe('Cutting as trunk: No');
    const yes = repotPanel(tree, state, false, DESKTOP_UI, 'round', 0, 0, true);
    expect(row(yes)).toBe('Cutting as trunk: Yes');
    expect(fits(yes)).toBe(true);
    expect(fits(repotPanel(tree, state, false))).toBe(true);
  });

  it('shows why a cutting cannot be a trunk instead of offering it', () => {
    const { state, tree } = starter();
    const none = repotPanel(tree, state, false, DESKTOP_UI, 'round', 0, 0, true);
    expect(none.rows.map((r) => r.text)).toContain('No juniper cutting');
    expect(none.rows.some((r) => r.id === 'panel-repot-cutting')).toBe(false);
    state.inventory.cutting_juniper = 1;
    for (let i = 0; i < MAX_SECONDARY_TRUNKS; i++) {
      tree.secondaryTrunks.push({
        heightCm: 5,
        girthMm: 2,
        taper: 0.7,
        movement: [],
        originCm: 0,
        angleDeg: 0,
      });
    }
    const full = repotPanel(tree, state, false);
    expect(full.rows.map((r) => r.text)).toContain('Trunks full');
    expect(full.rows.some((r) => r.id === 'panel-repot-cutting')).toBe(false);
    tree.secondaryTrunks = [];
    tree.speciesKey = 'maple';
    const maple = repotPanel(tree, state, false);
    expect(maple.rows.map((r) => r.text)).toContain('Juniper cuttings only');
    expect(fits(maple)).toBe(true);
  });

  it('offers the over a rock toggle with a rock in stock, on every layout', () => {
    const { state, tree } = starter();
    state.inventory.rock = 1;
    const row = (m: PanelModel) => m.rows.find((r) => r.id === 'panel-repot-rock')?.text;
    for (const ui of [DESKTOP_UI, PHONE_UI]) {
      for (const soil of [0, 3]) {
        state.inventory.soil_premium = soil;
        const no = fitRows(repotPanel(tree, state, false, ui), ui);
        expect(row(no)).toBe('Over a rock: No');
        expect(fits(no)).toBe(true);
        const yes = fitRows(repotPanel(tree, state, false, ui, 'round', 0, 0, true, true), ui);
        expect(row(yes)).toBe('Over a rock: Yes');
        expect(fits(yes)).toBe(true);
      }
    }
  });

  it('shows why a tree cannot go over a rock instead of offering it', () => {
    const { state, tree } = starter();
    for (const ui of [DESKTOP_UI, PHONE_UI]) {
      const none = fitRows(repotPanel(tree, state, false, ui, 'round', 0, 0, false, true), ui);
      expect(none.rows.map((r) => r.text)).toContain('No rock in stock');
      expect(none.rows.some((r) => r.id === 'panel-repot-rock')).toBe(false);
      expect(fits(none)).toBe(true);
    }
    state.inventory.rock = 1;
    tree.rock = { heightCm: 8, widthCm: 12, seed: 1 };
    const on = repotPanel(tree, state, false);
    expect(on.rows.some((r) => r.id === 'panel-repot-rock')).toBe(false);
    tree.rock = null;
    addTreeToPot(state, spawnTree(state, 'juniper', 'seed'), tree);
    const forest = repotPanel(tree, state, false);
    expect(forest.rows.map((r) => r.text)).toContain('Forest trees cannot');
    expect(fits(forest)).toBe(true);
  });

  it('offers the uncover roots row to a tree on a rock with roots to bare, on every layout', () => {
    const { state, tree } = starter();
    tree.rock = { heightCm: 8, widthCm: 12, seed: 1 };
    tree.roots = [{ angleDeg: 0, lengthCm: 10, girthMm: 1, exposedCm: 2 }];
    const labels = [
      'Uncover roots: No',
      'Uncover roots: 1 step',
      'Uncover roots: 2 steps (-10 vitality)',
      'Uncover roots: 3 steps (-20 vitality)',
    ];
    for (const ui of [DESKTOP_UI, PHONE_UI]) {
      for (const soil of [0, 3]) {
        state.inventory.soil_premium = soil;
        labels.forEach((label, steps) => {
          const m = fitRows(
            repotPanel(tree, state, false, ui, 'round', 0, 0, false, false, steps),
            ui,
          );
          expect(m.rows.find((r) => r.id === 'panel-repot-uncover')?.text).toBe(label);
          expect(m.rows.some((r) => r.id === 'panel-repot-rock')).toBe(false);
          expect(fits(m)).toBe(true);
        });
      }
    }
  });

  it('hides the uncover row when a tree on a rock has every root bare', () => {
    const { state, tree } = starter();
    tree.rock = { heightCm: 8, widthCm: 12, seed: 1 };
    tree.roots = [{ angleDeg: 0, lengthCm: 10, girthMm: 1, exposedCm: 10 }];
    for (const ui of [DESKTOP_UI, PHONE_UI]) {
      const m = fitRows(repotPanel(tree, state, false, ui), ui);
      expect(m.rows.some((r) => r.id === 'panel-repot-uncover')).toBe(false);
      expect(fits(m)).toBe(true);
    }
  });

  it('offers the remove a root toggle to a tree on a rock with a root to spare, on every layout', () => {
    const { state, tree } = starter();
    tree.rock = { heightCm: 8, widthCm: 12, seed: 1 };
    tree.roots = [
      { angleDeg: 0, lengthCm: 10, girthMm: 1, exposedCm: 2 },
      { angleDeg: 180, lengthCm: 10, girthMm: 1, exposedCm: 10 },
    ];
    const row = (m: PanelModel) => m.rows.find((r) => r.id === 'panel-repot-remove-root')?.text;
    for (const ui of [DESKTOP_UI, PHONE_UI]) {
      for (const soil of [0, 3]) {
        state.inventory.soil_premium = soil;
        for (const uncover of [0, 2]) {
          const no = fitRows(
            repotPanel(tree, state, false, ui, 'round', 0, 0, false, false, uncover),
            ui,
          );
          expect(row(no)).toBe('Remove root: No');
          expect(fits(no)).toBe(true);
          const yes = fitRows(
            repotPanel(tree, state, false, ui, 'round', 0, 0, false, false, uncover, true),
            ui,
          );
          expect(row(yes)).toBe('Remove root: Yes (-5)');
          expect(fits(yes)).toBe(true);
        }
        tree.roots[0] = { angleDeg: 0, lengthCm: 10, girthMm: 1, exposedCm: 10 };
        const bare = fitRows(repotPanel(tree, state, false, ui), ui);
        expect(row(bare)).toBe('Remove root: No');
        expect(fits(bare)).toBe(true);
        tree.roots[0] = { angleDeg: 0, lengthCm: 10, girthMm: 1, exposedCm: 2 };
      }
    }
  });

  it('greys the uncover row while removing a root leaves none with soil to uncover, on every layout', () => {
    const { state, tree } = starter();
    tree.rock = { heightCm: 8, widthCm: 12, seed: 1 };
    tree.roots = [
      { angleDeg: 0, lengthCm: 10, girthMm: 1, exposedCm: 2 },
      { angleDeg: 180, lengthCm: 10, girthMm: 1, exposedCm: 10 },
    ];
    const uncover = (m: PanelModel) => m.rows.find((r) => r.id === 'panel-repot-uncover');
    for (const ui of [DESKTOP_UI, PHONE_UI]) {
      for (const soil of [0, 3]) {
        state.inventory.soil_premium = soil;
        tree.roots[1] = { angleDeg: 180, lengthCm: 10, girthMm: 1, exposedCm: 10 };
        const blocked = fitRows(
          repotPanel(tree, state, false, ui, 'round', 0, 0, false, false, 2, true),
          ui,
        );
        expect(uncover(blocked)?.enabled).toBe(false);
        expect(uncover(blocked)?.text).toBe('Uncover roots: none left after removal');
        expect(fits(blocked)).toBe(true);
        const kept = fitRows(
          repotPanel(tree, state, false, ui, 'round', 0, 0, false, false, 2, false),
          ui,
        );
        expect(uncover(kept)?.enabled).not.toBe(false);
        expect(uncover(kept)?.text).toBe('Uncover roots: 2 steps (-10 vitality)');
        expect(fits(kept)).toBe(true);
        tree.roots[1] = { angleDeg: 180, lengthCm: 10, girthMm: 1, exposedCm: 4 };
        const spare = fitRows(
          repotPanel(tree, state, false, ui, 'round', 0, 0, false, false, 2, true),
          ui,
        );
        expect(uncover(spare)?.enabled).not.toBe(false);
        expect(uncover(spare)?.text).toBe('Uncover roots: 2 steps (-10 vitality)');
        expect(fits(spare)).toBe(true);
      }
    }
  });

  it('takes the asked uncover steps unless removing the root leaves none with soil to uncover', () => {
    const { tree } = starter();
    tree.rock = { heightCm: 8, widthCm: 12, seed: 1 };
    tree.roots = [
      { angleDeg: 0, lengthCm: 10, girthMm: 1, exposedCm: 2 },
      { angleDeg: 180, lengthCm: 10, girthMm: 1, exposedCm: 10 },
    ];
    expect(repotUncoverSteps(tree, 2, true)).toBe(0);
    expect(repotUncoverSteps(tree, 2, false)).toBe(2);
    expect(repotUncoverSteps(tree, 0, true)).toBe(0);
    tree.roots[1] = { angleDeg: 180, lengthCm: 10, girthMm: 1, exposedCm: 4 };
    expect(repotUncoverSteps(tree, 2, true)).toBe(2);
  });

  it('puts the remove a root toggle beside the uncover row and fits the canvas in spring with no premium soil', () => {
    for (const cuttings of [0, 1]) {
      const state = SCENARIOS['root-over-rock-repot'].build();
      state.inventory.soil_premium = 0;
      state.inventory.cutting_juniper = cuttings;
      const tree = state.trees[0];
      if (!tree) throw new Error('no tree');
      for (const ui of [DESKTOP_UI, PHONE_UI]) {
        for (const remove of [false, true]) {
          const m = fitRows(
            repotPanel(tree, state, false, ui, 'round', 0, 0, false, false, 3, remove),
            ui,
          );
          const y = (id: string): number | undefined => m.rows.find((r) => r.id === id)?.y;
          expect(y('panel-repot-standard')).toBeDefined();
          expect(y('panel-repot-remove-root')).toBe(y('panel-repot-uncover'));
          expect(m.rows.some((r) => r.text === 'Akadama mix: 0')).toBe(false);
          expect(fits(m)).toBe(true);
        }
      }
    }
  });

  it('puts the premium soil toggle beside the vigor line and the cutting control on the pot line, fitting the canvas', () => {
    for (const cuttings of [0, 1]) {
      const state = SCENARIOS['root-over-rock-repot'].build();
      state.inventory.soil_premium = 3;
      state.inventory.cutting_juniper = cuttings;
      const tree = state.trees[0];
      if (!tree) throw new Error('no tree');
      for (const ui of [DESKTOP_UI, PHONE_UI]) {
        for (const remove of [false, true]) {
          for (const soil of [false, true]) {
            const m = fitRows(
              repotPanel(tree, state, soil, ui, 'round', 0, 0, false, false, 3, remove),
              ui,
            );
            const y = (id: string): number | undefined => m.rows.find((r) => r.id === id)?.y;
            const vigor = m.rows.find((r) => r.text.startsWith('Vigor:'));
            expect(vigor).toBeDefined();
            expect(y('panel-soil')).toBe(vigor?.y);
            expect(m.rows.find((r) => r.id === 'panel-soil')?.text).toBe(
              `[${soil ? 'x' : ' '}] Premium soil (3)`,
            );
            const cutting =
              cuttings === 1
                ? y('panel-repot-cutting')
                : m.rows.find((r) => r.text === 'No juniper cutting')?.y;
            expect(cutting).toBeDefined();
            expect(cutting).toBe(y('panel-repot-standard'));
            expect(y('panel-repot-fancy')).toBe(y('panel-repot-standard'));
            expect(y('panel-repot-remove-root')).toBe(y('panel-repot-uncover'));
            expect(fits(m)).toBe(true);
          }
        }
      }
    }
  });

  it('says so when a tree on a rock has one root left', () => {
    const { state, tree } = starter();
    tree.rock = { heightCm: 8, widthCm: 12, seed: 1 };
    tree.roots = [{ angleDeg: 0, lengthCm: 10, girthMm: 1, exposedCm: 2 }];
    for (const ui of [DESKTOP_UI, PHONE_UI]) {
      const m = fitRows(
        repotPanel(tree, state, false, ui, 'round', 0, 0, false, false, 0, true),
        ui,
      );
      expect(m.rows.map((r) => r.text)).toContain('Only one root left');
      expect(m.rows.some((r) => r.id === 'panel-repot-remove-root')).toBe(false);
      expect(fits(m)).toBe(true);
    }
  });

  it('offers no remove a root toggle to a tree off a rock', () => {
    const { state, tree } = starter();
    expect(
      repotPanel(tree, state, false).rows.some((r) => r.id === 'panel-repot-remove-root'),
    ).toBe(false);
  });

  it('offers the tree current shape by default and shows the one chosen', () => {
    const { state, tree } = starter();
    ownPot(state, tree).tier = 1;
    ownPot(state, tree).shape = 'slab';
    state.inventory.soil_premium = 1;
    expect(repotPanel(tree, state, false).rows[2]?.text).toBe('Current pot: Fancy, slab');
    const shapeRow = (m: PanelModel) => m.rows.find((r) => r.id === 'panel-pot-shape')?.text;
    expect(shapeRow(repotPanel(tree, state, false))).toBe('Shape: Slab (tap to change)');
    const cascade = repotPanel(tree, state, false, DESKTOP_UI, 'cascade');
    expect(shapeRow(cascade)).toBe('Shape: Cascade (tap to change)');
    expect(fits(cascade)).toBe(true);
    const phone = fitRows(repotPanel(tree, state, true, PHONE_UI, 'cascade'), PHONE_UI);
    expect(phone.rows[1]?.text).toBe('Juniper, fancy slab');
    expect(phone.rows[2]?.text).toMatch(/^Vigor: \d+ \/ 100, repotted \d+ days ago$/);
    const box = phone.box ?? PANEL;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.h).toBeLessThanOrEqual(270);
  });

  it('offers the tree current lean by default and shows the one chosen, on one line', () => {
    const { state, tree } = starter();
    tree.trunk.baseLeanDeg = 30;
    tree.trunk.baseAngleDeg = 225;
    state.inventory.soil_premium = 1;
    const text = (m: PanelModel, id: string) => m.rows.find((r) => r.id === id)?.text;
    const own = repotPanel(tree, state, true);
    expect([text(own, 'panel-base-lean'), text(own, 'panel-base-heading')]).toEqual([
      'Lean: 30°',
      'Toward: 225°',
    ]);
    const chosen = repotPanel(tree, state, true, DESKTOP_UI, 'cascade', 45, 315);
    expect([text(chosen, 'panel-base-lean'), text(chosen, 'panel-base-heading')]).toEqual([
      'Lean: 45°',
      'Toward: 315°',
    ]);
    expect(fits(chosen)).toBe(true);
    const phone = fitRows(repotPanel(tree, state, true, PHONE_UI, 'cascade', 45, 315), PHONE_UI);
    const planting = phone.rows.filter(
      (r) => r.id.startsWith('panel-base') || r.id === 'panel-pot-shape',
    );
    expect(new Set(planting.map((r) => r.y)).size).toBe(1);
    const box = phone.box ?? PANEL;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.h).toBeLessThanOrEqual(270);
  });
});

describe('sell panel', () => {
  it('shows the score and the price sellTree banks, in gold', () => {
    const { tree, state } = starter();
    const m = sellPanel(tree, state);
    expect([m.key, m.title]).toEqual(['sell:0', 'Sell Tree']);
    expect(lines(m)).toEqual([
      ['Sell "Granny\'s"?', ''],
      ['Species: Juniper', ''],
      ['Score: 74 / 100', ''],
      ['Sale price: 148 coins', ''],
      ['Sell', 'panel-sell'],
    ]);
    expect(m.rows[3]?.color).toBe(PRICE_COLOR);
    expect(fits(m)).toBe(true);
  });
});

describe('style panel', () => {
  it('lists every style, the current one marked, then (none)', () => {
    const { tree } = starter();
    const none = stylePanel(tree);
    expect([none.key, none.title]).toEqual(['style:0', 'Tree Style']);
    expect(lines(none)).toEqual([
      ['  Formal Upright (Chokkan)', 'panel-style-formal_upright'],
      ['  Informal Upright (Moyogi)', 'panel-style-informal_upright'],
      ['  Slanting (Shakan)', 'panel-style-slanting'],
      ['  Cascade (Kengai)', 'panel-style-cascade'],
      ['  Broom (Hokidachi)', 'panel-style-broom'],
      ['  Windswept (Fukinagashi)', 'panel-style-windswept'],
      ['  Twin Trunk (Sokan)', 'panel-style-twin_trunk'],
      ['  Clump (Kabudachi)', 'panel-style-clump'],
      ['  Root over Rock (Sekijoju)', 'panel-style-root_over_rock'],
      ['  Literati (Bunjin)', 'panel-style-literati'],
      ['> (none)', 'panel-style-none'],
    ]);
    expect(none.rows).toHaveLength(STYLE_KEYS.length + 1);
    tree.targetStyle = 'cascade';
    const cascade = stylePanel(tree);
    expect(cascade.rows.filter((r) => r.text.startsWith('>')).map((r) => r.id)).toEqual([
      'panel-style-cascade',
    ]);
    const [left, right] = [cascade.rows.slice(0, 5), cascade.rows.slice(5, 10)];
    expect(left.every((r) => r.x === left[0]?.x)).toBe(true);
    expect(right.every((r) => r.x === right[0]?.x)).toBe(true);
    expect(left[0]?.x).toBeLessThan(right[0]?.x ?? 0);
    expect(fits({ ...cascade, rows: left })).toBe(true);
    expect(fits({ ...cascade, rows: right })).toBe(true);
  });
});

describe('rename panel', () => {
  it('shows the current name, the input row, the counter and Save', () => {
    const { tree } = starter();
    const m = renamePanel(tree, "Granny's", true);
    expect([m.key, m.title]).toEqual(['rename:0', 'Rename Tree']);
    expect(lines(m)).toEqual([
      ['Current name: "Granny\'s"', ''],
      ['New name:', ''],
      ['Enter to save  |  Esc to cancel  |  8/20', ''],
      ['Save', 'panel-rename-save'],
    ]);
    tree.name = '';
    expect(renamePanel(tree, '', true).rows[0]?.text).toBe('Current name: (unnamed)');
    expect(renameCounter('x'.repeat(25), true)).toMatch(/ 20\/20$/);
    expect(fits(m)).toBe(true);
  });

  it('puts the input on the New name row, right of its label, inside the box', () => {
    const { tree } = starter();
    for (const ui of [DESKTOP_UI, PHONE_UI]) {
      const m = fitRows(renamePanel(tree, '', true), ui);
      const box = m.box ?? PANEL;
      const row = m.rows[1];
      if (!row) throw new Error('no row');
      const input = renameInput(m);
      expect(input.y).toBe(row.y);
      expect(input.x).toBeGreaterThan(box.x + PANEL_INSET + row.text.length * GLYPH_W);
      expect(input.x + input.w).toBeLessThanOrEqual(box.x + box.w - PANEL_INSET);
      expect(input.h).toBeLessThan(box.rowSpacing);
    }
    // At the desktop scale the panel is drawn as modelled, the input where it always was.
    expect(renameInput(renamePanel(tree, '', true))).toEqual({ x: 120, y: 118, w: 310, h: 16 });
  });
});

/** A spring state with the starter tree in an oval pot and a second juniper beside it. */
function pair(): { state: GameState; tree: BonsaiTree; other: BonsaiTree } {
  const { state, tree } = starter();
  state.day = 113;
  state.inventory.pot = 3;
  ownPot(state, tree).shape = 'oval';
  ownPot(state, tree).lastRepotDay = 0;
  const other = spawnTree(state, 'juniper', 'seed');
  addTree(state, other, potOf(state, tree).location);
  return { state, tree, other };
}

const texts = (m: PanelModel): string[] => m.rows.map((r) => r.text);

describe('forest rows in the repot panel', () => {
  it('offers Plant with... and, in a forest, Lift out', () => {
    const { state, tree, other } = pair();
    const m = repotPanel(tree, state, false);
    expect(m.rows.filter((r) => r.id === 'panel-plant-with')).toHaveLength(1);
    expect(texts(m)).toContain('Not in a forest');
    expect(joinForest(other, tree, state)).toBe('ok');
    const forest = repotPanel(tree, state, false);
    expect(forest.rows.filter((r) => r.id === 'panel-lift-out')).toHaveLength(1);
    expect(fits(forest)).toBe(true);
  });

  it('keeps Lift out usable and the pot rows disabled in the spring a forest is planted', () => {
    const { state, tree, other } = pair();
    expect(joinForest(other, tree, state)).toBe('ok');
    const m = repotPanel(tree, state, false);
    expect(m.rows.filter((r) => r.id === 'panel-lift-out')).toHaveLength(1);
    const pots = m.rows.filter((r) => /^panel-repot-(standard|fancy)$/.test(r.id));
    expect(pots).toHaveLength(2);
    expect(pots.every((r) => r.enabled === false)).toBe(true);
  });

  it('shows every refusal as its help line', () => {
    const { state, tree, other } = pair();
    state.day = 30;
    expect(texts(repotPanel(tree, state, false)).filter((t) => t === 'Spring only')).toHaveLength(
      2,
    );
    state.day = 113;
    ownPot(state, tree).shape = 'round';
    expect(texts(repotPanel(tree, state, false))).toContain('Forest pots are oval or slab');
    ownPot(state, tree).shape = 'oval';
    state.inventory.pot = 0;
    expect(texts(repotPanel(tree, state, false))).toContain('No pot in stock');
    state.inventory.pot = 3;
    ownPot(state, other).lastRepotDay = 113;
    expect(texts(repotPanel(tree, state, false))).toContain('Repotted too recently');
    ownPot(state, other).lastRepotDay = 0;
    other.speciesKey = 'maple';
    expect(texts(repotPanel(tree, state, false))).toContain('No other tree of this species');
    other.speciesKey = 'juniper';
    expect(joinForest(other, tree, state)).toBe('ok');
    ownPot(state, tree).lastRepotDay = 0;
    setLocation(state, tree, CARRIED);
    expect(texts(repotPanel(tree, state, false))).toContain("Lift out on a room's floor");
  });

  it('lists the trees that can join in the chooser and why the others cannot', () => {
    const { state, tree, other } = pair();
    const far = spawnTree(state, 'juniper', 'seed');
    addTree(state, far, 'garden');
    const m = plantWithPanel(tree, state);
    expect(m.rows[1]?.id).toBe(`panel-join-${String(other.id)}`);
    expect(m.rows[2]?.id).toBe('');
    expect(m.rows[2]?.text).toMatch(/: Not here or carried$/);
    expect(fits(m)).toBe(true);
  });

  it('keeps the new rows inside the box on a phone', () => {
    const { state, tree } = pair();
    state.inventory.soil_premium = 2;
    for (const model of [repotPanel(tree, state, true, PHONE_UI), plantWithPanel(tree, state)]) {
      const box = fitRows(model, PHONE_UI).box ?? PANEL;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.h).toBeLessThanOrEqual(270);
    }
    const phone = fitRows(repotPanel(tree, state, true, PHONE_UI), PHONE_UI);
    expect(phone.rows.filter((r) => r.id === 'panel-plant-with')).toHaveLength(1);
  });
});

describe('forest score in the sell panel', () => {
  it('shows the forest score beside the forest price for a tree in a forest', () => {
    const { state, tree, other } = pair();
    expect(sellPanel(tree, state).rows[2]?.text).toBe('Score: 74 / 100');
    expect(joinForest(other, tree, state)).toBe('ok');
    const m = sellPanel(tree, state);
    expect(m.rows[2]?.text).toBe(`Forest score: ${String(scorePot(state, tree).total)} / 100`);
    expect(m.rows[3]?.text).toBe(`Sale price: ${String(sellPrice(tree, state))} coins`);
  });
});
