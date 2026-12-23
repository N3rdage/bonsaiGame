import { readFileSync } from 'node:fs';
import { textWidthEm } from '../scenes/caveatMetrics';
import { inkPadding } from '../scenes/textStyle';
import { describe, expect, it } from 'vitest';
import { WATER_DRY_BELOW, WATER_POUR, WATER_WET_ABOVE, joinForest, liftOut } from '../sim/growth';
import { scorePot } from '../sim/forestScore';
import { scoreTree } from '../sim/scoring';
import { deserializeSave } from '../sim/save';
import { createNewGameState } from '../sim/state';
import { TUTORIAL_DONE, TUTORIAL_SKIP_WEEK, TUTORIAL_TRAIN, TUTORIAL_WATER } from '../sim/tutorial';
import type { BonsaiTree, GameState } from '../sim/types';
import { STYLE_KEYS } from '../sim/styles';
import { MAX_FOREST_TREES, addTree, ownPot, potOf } from '../sim/pots';
import { MAX_TREE_NAME_LENGTH, spawnTree } from '../sim/tree';
import {
  GLYPH_W,
  INSPECTOR_CLOSE,
  INSPECTOR_COMPACT_LEFT_COLUMN,
  INSPECTOR_COMPACT_RIGHT_COLUMN,
  inspectorCloseLabel,
  INSPECTOR_FOOTER_Y,
  INSPECTOR_INSET,
  INSPECTOR_LEFT_COLUMN,
  INSPECTOR_PANEL,
  INSPECTOR_SCORE_COLUMN,
  INSPECTOR_TITLE_H,
  INSPECTOR_TOP,
  SKIP_DAYS,
  SMALL_GLYPH_W,
  inspectorAction,
  inspectorButtonRows,
  inspectorLayout,
  inspectorLine,
  inspectorPanel,
  type InspectorButton,
  type InspectorModel,
  type InspectorText,
  type InspectorView,
} from './inspector';
import {
  DESKTOP_UI,
  PHONE_UI,
  cssPerLogical,
  uiMetrics,
  textHeight,
  estimatedBox,
  hitRect,
  rectsGap,
  rectsOverlap,
  type UiMetrics,
  type UiRect,
} from './uiScale';

const NEVER = (): number => 0.99;

function starter(): { state: GameState; tree: BonsaiTree } {
  const state = createNewGameState();
  const tree = state.trees[0];
  if (!tree) throw new Error('no starter');
  return { state, tree };
}

/** The day-730 prototype save: autumn, 3 fertiliser, two trained junipers with premium soil. */
function day730(): { state: GameState; tree: BonsaiTree } {
  const text = readFileSync(
    new URL('../sim/__fixtures__/prototype-save-v1-day730.json', import.meta.url),
    'utf8',
  );
  const state = deserializeSave(text);
  const tree = state.trees[0];
  if (!tree) throw new Error('no fixture tree');
  return { state, tree };
}

const CARE = ['water', 'fertilise', 'skip', 'pickup', 'view'];
/** The sub-panel buttons a tree whose repot is refused shows: Repot greyed. */
const SUB = ['rename', 'style', 'sell'];
const texts = (lines: readonly { text: string }[]): string[] => lines.map((l) => l.text);
const enabled = (m: InspectorModel): string[] =>
  m.buttons.filter((b) => b.enabled).map((b) => b.id);

describe('inspector panel model', () => {
  it('shows the new-game starter as the prototype did', () => {
    const { state, tree } = starter();
    const m = inspectorPanel(tree, state, DESKTOP_UI);
    expect([m.key, m.title]).toEqual(['tree:0', "Granny's"]);
    expect(texts(m.stats)).toEqual([
      'Species: Juniper',
      'Age: 0 days  |  Origin: seed',
      'Trunk: 25.0 cm tall, 18.0 mm thick',
      'Branches: 4  |  Style: (none)',
      'Pot: Standard  |  Soil: Basic',
    ]);
    // lastRepotDay starts at 0, so a new tree waits out the cooldown, as in the prototype.
    expect(texts(m.notes)).toEqual(['Repot: cooldown - wait 60d']);
    expect(m.bars.map((b) => [b.label, b.text])).toEqual([
      ['Vitality', '100/100'],
      ['Water', '50/100'],
      ['Vigor', '50/100'],
    ]);
    expect(m.bars.map((b) => [b.label, [...b.marks]])).toEqual([
      ['Vitality', []],
      ['Water', [WATER_DRY_BELOW, WATER_WET_ABOVE]],
      ['Vigor', []],
    ]);
    expect(m.buttons.map((b) => b.label)).toEqual([
      'Water',
      'Fertilise',
      'Skip 7d (4f)',
      'Pick up',
      'View in 3D',
      'Rename',
      'Set Style',
      'Sell',
      'Repot',
    ]);
    expect(enabled(m)).toEqual([...CARE, ...SUB]);
    expect(m.footer.text).toBe('Fertilizer: 50  |  Wire: 10  |  Day: 0  |  $100');
  });

  it('shows the forest score line, not in the tree own header, for a tree in a forest', () => {
    const { state, tree } = starter();
    state.day = 113;
    state.inventory.pot = 20;
    ownPot(state, tree).shape = 'oval';
    ownPot(state, tree).lastRepotDay = 0;
    const other = spawnTree(state, 'juniper', 'seed');
    addTree(state, other, potOf(state, tree).location);
    expect(joinForest(other, tree, state)).toBe('ok');
    const m = inspectorPanel(tree, state, DESKTOP_UI);
    expect(m.score.text).toBe(`Score: ${String(scoreTree(tree, state).total)} / 100`);
    expect(m.stats[0]?.text).toContain(
      `Forest score: ${String(scorePot(state, tree).total)} / 100`,
    );
    // Planted today, the pot is in its repot cooldown, yet Repot opens the panel for Lift out.
    expect(m.buttons.find((b) => b.id === 'repot')?.enabled).toBe(true);
    expect(liftOut(other, state)).toBe('ok');
    const alone = inspectorPanel(other, state, DESKTOP_UI);
    expect(alone.stats[0]?.text).toMatch(/^Species/);
    expect(alone.buttons.find((b) => b.id === 'repot')?.enabled).toBe(false);
  });

  it('formats the score and its breakdown from scoreTree', () => {
    const { state, tree } = starter();
    const m = inspectorPanel(tree, state, DESKTOP_UI);
    expect(m.score.text).toMatch(/^Score: \d+ \/ 100$/);
    const last = m.breakdown.at(-1);
    expect([last?.label.text, last?.value.text]).toEqual(['Vitality', 'x 1.00']);
    tree.vitality = 87.5;
    expect(inspectorPanel(tree, state, DESKTOP_UI).breakdown.at(-1)?.value.text).toBe('x 0.88');
    for (const c of m.breakdown.slice(0, -1)) expect(c.value.text).toMatch(/^\d+\.\d pts$/);
    expect(m.breakdown.map((c) => c.label.text)).toEqual([
      'Trunk taper',
      'Trunk proportion',
      'Branch count',
      'Angular spread',
      'Vertical spread',
      'Foliage',
      'Vitality',
    ]);
  });

  it('shows a fixture tree: style, fancy pot, premium soil, dormancy and repot notes', () => {
    const { state, tree } = day730();
    const m = inspectorPanel(tree, state, DESKTOP_UI);
    expect(m.title).toBe("Granny's");
    expect(m.stats[3]?.text).toMatch(/^Branches: \d+ {2}\| {2}Style: /);
    expect(m.stats[3]?.text).not.toContain('(none)');
    expect(m.stats[4]?.text).toBe(
      `Pot: ${potOf(state, tree).tier === 1 ? 'Fancy (+25% display)' : 'Standard'}  |  Soil: ${
        potOf(state, tree).soil === 1 ? 'Akadama (slower vigor loss)' : 'Basic'
      }`,
    );
    // Day 730 is autumn: the juniper still grows, a repot needs spring.
    expect(texts(m.notes)).toEqual(['Repot: requires spring']);
    expect(m.breakdown.some((c) => c.label.text.startsWith('Style: '))).toBe(true);
    expect(m.footer.text).toBe(
      `Fertilizer: 3  |  Wire: ${String(state.inventory.wire)}  |  Day: 730  |  $${String(state.money)}`,
    );
    expect(enabled(m)).toEqual(['water', 'fertilise', 'pickup', 'view', ...SUB]);
  });

  it("notes a pine's spring candling and a maple's summer scorch, and no quirk on a juniper", () => {
    const { state, tree } = starter();
    state.day = 120; // spring
    tree.speciesKey = 'pine';
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).notes)).toContain(
      'Candling: a spring clip thickens the pads',
    );
    state.day = 150; // summer
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).notes)).toEqual([
      'Repot: requires spring',
    ]);
    tree.speciesKey = 'maple';
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).notes)).toEqual([
      'Repot: requires spring',
      'Scorch: dry loses 4 vitality a day',
    ]);
    tree.speciesKey = 'juniper';
    state.day = 120;
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).notes)).not.toContain(
      'Candling: a spring clip thickens the pads',
    );
  });

  it('notes dormancy, cooldown and low vigor', () => {
    const { state, tree } = starter();
    state.day = 85; // winter
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).notes)).toEqual([
      'Dormant - Winter operations limited',
      'Repot: requires spring',
    ]);
    state.day = 120; // spring, year 2
    ownPot(state, tree).lastRepotDay = 100;
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).notes)).toEqual([
      'Repot: cooldown - wait 40d',
    ]);
    ownPot(state, tree).lastRepotDay = 0;
    tree.vigor = 30;
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).notes)).toEqual([
      'Low vigor - repotting would refresh it',
    ]);
  });

  it('hides the low-vigor nudge while repotting is out of season or on cooldown', () => {
    const { state, tree } = starter();
    tree.vigor = 30;
    state.day = 85; // winter: dormant, repot out of season
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).notes)).toEqual([
      'Dormant - Winter operations limited',
      'Repot: requires spring',
    ]);
    state.day = 120; // spring, year 2, 20 days after a repot
    ownPot(state, tree).lastRepotDay = 100;
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).notes)).toEqual([
      'Repot: cooldown - wait 40d',
    ]);
  });

  it('greys Fertilise in dormancy and without fertiliser, Skip below its cost', () => {
    const { state, tree } = starter();
    state.day = 85;
    expect(enabled(inspectorPanel(tree, state, DESKTOP_UI))).toEqual([
      'water',
      'skip',
      'pickup',
      'view',
      ...SUB,
    ]);
    state.day = 0;
    state.inventory.fertilizer = 3;
    expect(enabled(inspectorPanel(tree, state, DESKTOP_UI))).toEqual([
      'water',
      'fertilise',
      'pickup',
      'view',
      ...SUB,
    ]);
    state.inventory.fertilizer = 0;
    expect(enabled(inspectorPanel(tree, state, DESKTOP_UI))).toEqual([
      'water',
      'pickup',
      'view',
      ...SUB,
    ]);
  });

  it('offers Repot only in season, off cooldown and with a pot of either tier', () => {
    const { state, tree } = starter();
    const repot = (): boolean =>
      inspectorPanel(tree, state, DESKTOP_UI).buttons.find((b) => b.id === 'repot')?.enabled ??
      false;
    expect(repot()).toBe(false); // day 0: cooldown
    state.day = 85; // winter
    expect(repot()).toBe(false);
    state.day = 120; // spring, year 2
    expect(state.inventory.pot).toBeGreaterThan(0);
    expect(repot()).toBe(true);
    state.inventory.pot = 0;
    state.inventory.fancy_pot = 0;
    expect(repot()).toBe(false);
    state.inventory.fancy_pot = 1;
    expect(repot()).toBe(true);
    ownPot(state, tree).lastRepotDay = 100; // 20 days ago
    expect(repot()).toBe(false);
  });

  it('adds the fertilised days left to the footer', () => {
    const { state, tree } = starter();
    expect(inspectorAction(state, tree, 'fertilise')).toBe(true);
    state.day = 3;
    expect(inspectorPanel(tree, state, DESKTOP_UI).footer.text).toBe(
      'Fertilizer: 49  |  Wire: 10  |  Day: 3  |  $100  |  Fertilized: 4d left',
    );
  });

  it('splits Pot and Soil into two lines in the two-column layout, the notes under them', () => {
    const { state, tree } = starter();
    ownPot(state, tree).tier = 1;
    ownPot(state, tree).soil = 1;
    const m = inspectorPanel(tree, state, PHONE_UI);
    expect(texts(m.stats).slice(4)).toEqual([
      'Pot: Fancy (+25% display)',
      'Soil: Akadama (slower vigor loss)',
    ]);
    expect(texts(m.notes)).toEqual(['Repot: cooldown - wait 60d']);
    expect(texts(inspectorPanel(tree, state, DESKTOP_UI).stats)[4]).toBe(
      'Pot: Fancy (+25% display)  |  Soil: Akadama (slower vigor loss)',
    );
  });
});

const VIEWS: readonly InspectorView[] = ['stats', 'score'];

/** The states the layout must hold for. */
function layoutCases(): { state: GameState; tree: BonsaiTree }[] {
  const cases = [starter(), day730()];
  // Winter with low vigor: the two notes that can show together, never a third.
  const winter = starter();
  winter.state.day = 85;
  winter.tree.vigor = 30;
  cases.push(winter);
  // The longest note: spring, off cooldown, low vigor.
  const spring = starter();
  spring.state.day = 120;
  spring.tree.vigor = 30;
  cases.push(spring);
  // The widest stat lines and breakdown labels: every style, a fancy pot and akadama, fed.
  for (const key of STYLE_KEYS) {
    const wide = starter();
    wide.tree.targetStyle = key;
    ownPot(wide.state, wide.tree).tier = 1;
    ownPot(wide.state, wide.tree).soil = 1;
    wide.tree.fertilizedUntilDay = 7;
    wide.state.money = 123456;
    cases.push(wide);
  }
  return cases;
}
const CASES = layoutCases();

/** Every state the layout must hold for, at one screen's metrics, in both views. */
function layoutModels(ui: UiMetrics): InspectorModel[] {
  return CASES.flatMap((c) => VIEWS.map((view) => inspectorPanel(c.tree, c.state, ui, view)));
}

/** Touch metrics of a landscape phone viewport, as sceneUi derives them. */
const touch = (w: number, h: number): UiMetrics => uiMetrics(cssPerLogical(w, h), true);
/** `touch(w, h)` with the text sizes of another viewport: the scene's create-time label and body, its resize-time hit and gap. */
const mixed = (text: UiMetrics, size: UiMetrics): UiMetrics => ({
  ...size,
  label: text.label,
  body: text.body,
});
const caveat =
  (ui: UiMetrics) =>
  (t: string): number =>
    textWidthEm(t) * ui.label + inkPadding(ui.label);
const MIXED_UI = mixed(PHONE_UI, touch(711, 273));

/**
 * The width of a label-sized line each layout is checked at. At the desktop
 * metrics, SMALL_GLYPH_W a character, the layouts' upper bound; on the touch
 * screens, the line measured in Caveat (src/scenes/caveatMetrics.ts) with its
 * ink overhang, which BootScene loads before any text draws: the bound's 6 px
 * a character would not fit the narrower columns.
 */
const METRICS = [
  { name: 'desktop', ui: DESKTOP_UI, small: (t: string) => t.length * SMALL_GLYPH_W },
  { name: 'phone', ui: PHONE_UI, small: caveat(PHONE_UI) },
  { name: '800x360', ui: touch(800, 360), small: caveat(touch(800, 360)) },
  { name: '780x330', ui: touch(780, 330), small: caveat(touch(780, 330)) },
  { name: '711x273', ui: touch(711, 273), small: caveat(touch(711, 273)) },
  { name: 'mixed 824x384 text, 711x273 sizes', ui: MIXED_UI, small: caveat(MIXED_UI) },
] as const;

const rightOf = (l: InspectorText, width: (t: string) => number): number => l.x + width(l.text);

describe('inspector layout', () => {
  const { x, y, w, h } = INSPECTOR_PANEL;

  it('centres a box larger than the 400x150 panel inside 480x270', () => {
    expect(x * 2 + w).toBe(480);
    expect(y * 2 + h).toBe(270);
    expect(w).toBeGreaterThan(400);
    expect(h).toBeGreaterThan(150);
  });

  it('keeps the desktop layout: stats full width, then bars and score, at 11 px', () => {
    expect(inspectorLine(DESKTOP_UI)).toBe(11);
    expect(inspectorLayout(DESKTOP_UI)).toBe('one');
    const m = inspectorPanel(starter().tree, starter().state, DESKTOP_UI);
    expect(m.stats.map((l) => [l.x, l.y])).toEqual([
      [30, 34],
      [30, 45],
      [30, 56],
      [30, 67],
      [30, 78],
    ]);
    expect([m.notes[0]?.x, m.notes[0]?.y]).toEqual([30, 89]);
    expect(m.bars.map((b) => [b.x, b.y, b.trackX, b.trackW, b.textX])).toEqual([
      [30, 117, 78, 100, 184],
      [30, 128, 78, 100, 184],
      [30, 139, 78, 100, 184],
    ]);
    expect([m.score.x, m.score.y]).toEqual([240, 117]);
    const first = m.breakdown[0];
    expect([first?.label.x, first?.label.y, first?.value.x]).toEqual([240, 128, 365]);
    expect(inspectorButtonRows(DESKTOP_UI)).toEqual([222, 236]);
    expect(m.buttons.map((b) => b.y)).toEqual([222, 222, 222, 222, 222, 236, 236, 236, 236]);
    expect([m.footer.x, m.footer.y]).toEqual([30, 254]);
    expect(INSPECTOR_FOOTER_Y).toBe(254);
    expect(INSPECTOR_CLOSE).toEqual({ x: 450, y: 15 });
  });

  it('lays the phone out in two columns at 12 px: stats, notes and bars left, score right', () => {
    expect(inspectorLine(PHONE_UI)).toBe(12);
    expect(inspectorLayout(PHONE_UI)).toBe('two');
    const m = inspectorPanel(starter().tree, starter().state, PHONE_UI);
    expect(m.stats.map((l) => [l.x, l.y])).toEqual([
      [30, 34],
      [30, 46],
      [30, 58],
      [30, 70],
      [30, 82],
      [30, 94],
    ]);
    expect([m.notes[0]?.x, m.notes[0]?.y]).toEqual([30, 106]);
    expect(m.bars.map((b) => [b.x, b.y, b.trackX, b.trackW, b.textX])).toEqual([
      [30, 136, 78, 100, 184],
      [30, 148, 78, 100, 184],
      [30, 160, 78, 100, 184],
    ]);
    expect([m.score.x, m.score.y]).toEqual([240, INSPECTOR_TOP]);
    expect(inspectorButtonRows(PHONE_UI)).toEqual([192, 232]);
    expect([m.footer.x, m.footer.y]).toEqual([30, 254]);
    expect(INSPECTOR_LEFT_COLUMN).toEqual({ x: 30, w: 200 });
    expect(INSPECTOR_SCORE_COLUMN).toEqual({ x: 240, w: 210 });
  });

  it('fits a 20-character name and the close hint in the title bar', () => {
    const title = MAX_TREE_NAME_LENGTH * GLYPH_W;
    const hint = inspectorCloseLabel('Esc').length * GLYPH_W;
    expect(title + GLYPH_W + hint).toBeLessThanOrEqual(w - 2 * INSPECTOR_INSET);
  });

  describe.each(METRICS)('at the $name metrics', ({ ui, small }) => {
    const models = layoutModels(ui);
    const line = inspectorLine(ui);
    const layout = inspectorLayout(ui);
    const buttonsOf = (m: InspectorModel): InspectorButton[] =>
      m.toggle ? [m.toggle, ...m.buttons] : [...m.buttons];
    const barTexts = (m: InspectorModel): InspectorText[] =>
      m.bars.flatMap((b) => [
        { text: b.label, x: b.x, y: b.y },
        { text: b.text, x: b.textX, y: b.y },
      ]);
    const lines = (m: InspectorModel): InspectorText[] => [
      ...m.stats,
      ...m.notes,
      m.score,
      ...m.breakdown.flatMap((c) => [c.label, c.value]),
      ...barTexts(m),
      m.footer,
    ];
    /** A label-sized line's box, text origin (0, 0.5). */
    const lineBox = (l: InspectorText): UiRect => ({
      x: l.x,
      y: l.y - ui.label / 2,
      w: small(l.text),
      h: ui.label,
    });
    const buttonHit = (b: { label: string; x: number; y: number }): UiRect =>
      hitRect(estimatedBox(b.label, b.x, b.y, 0, 0.5, ui), ui.hit);
    const closeHit = hitRect(
      estimatedBox(inspectorCloseLabel('Esc'), INSPECTOR_CLOSE.x, INSPECTOR_CLOSE.y, 1, 0.5, ui),
      ui.hit,
    );

    it('keeps every line inside the box, under the title bar', () => {
      for (const m of models) {
        for (const l of lines(m)) {
          expect(l.y - line / 2).toBeGreaterThanOrEqual(y + INSPECTOR_TITLE_H);
          expect(l.y + line / 2).toBeLessThanOrEqual(y + h);
          expect(l.x).toBeGreaterThanOrEqual(x + INSPECTOR_INSET);
          expect(rightOf(l, small)).toBeLessThanOrEqual(x + w - INSPECTOR_INSET);
        }
      }
    });

    it("keeps every button's tap target inside the box, Close's inside the canvas", () => {
      for (const m of models) {
        for (const b of buttonsOf(m)) {
          const r = buttonHit(b);
          expect(r.h).toBe(Math.max(ui.hit, textHeight(ui.body)));
          expect(r.x).toBeGreaterThanOrEqual(x);
          expect(r.y).toBeGreaterThanOrEqual(y);
          expect(r.x + r.w).toBeLessThanOrEqual(x + w);
          expect(r.y + r.h).toBeLessThanOrEqual(y + h);
        }
      }
      expect(closeHit.h).toBe(Math.max(ui.hit, textHeight(ui.body)));
      expect(closeHit.y).toBeGreaterThanOrEqual(0);
      expect(closeHit.x + closeHit.w).toBeLessThanOrEqual(x + w);
    });

    it('keeps the tap targets apart from each other, from every line and from the footer', () => {
      for (const m of models) {
        const hits = [...buttonsOf(m).map(buttonHit), closeHit];
        hits.forEach((a, i) => {
          for (const b of hits.slice(i + 1)) expect(rectsGap(a, b)).toBeGreaterThanOrEqual(ui.gap);
          for (const l of lines(m)) expect(rectsOverlap(a, lineBox(l))).toBe(false);
        });
      }
    });

    it('stacks the rows: stats, notes, the bars under them, then the buttons and the footer', () => {
      const [button, second] = inspectorButtonRows(ui);
      expect(second - button).toBe(Math.max(14, ui.hit + ui.gap));
      for (const m of models) {
        // The left column's lines; the compact one's breakdown stands in for the stats.
        const breakdown = layout === 'compact' ? m.breakdown.map((c) => c.label) : [];
        const top = [...m.stats, ...m.notes, ...breakdown].map((l) => l.y);
        for (let i = 1; i < top.length; i++) {
          expect((top[i] ?? 0) - (top[i - 1] ?? 0)).toBeGreaterThanOrEqual(line);
        }
        if (layout === 'compact') {
          // Score, then the toggle, then the bars, a gap between each, in the right column.
          const toggle = m.toggle;
          if (!toggle) throw new Error('no toggle');
          expect(m.score.x).toBe(toggle.x);
          expect(toggle.y - ui.hit / 2 - (m.score.y + line / 2)).toBeGreaterThanOrEqual(ui.gap);
          expect((m.bars[0]?.y ?? 0) - line / 2 - (toggle.y + ui.hit / 2)).toBeGreaterThanOrEqual(
            ui.gap,
          );
          expect(m.bars.map((b) => b.y)).toEqual(
            m.bars.map((_, i) => (m.bars[0]?.y ?? 0) + i * line),
          );
          expect(toggle.label).toBe(m.breakdown.length > 0 ? 'Tree stats' : 'Score breakdown');
          expect(m.stats.length > 0).toBe(m.breakdown.length === 0);
        } else {
          expect(m.toggle).toBeUndefined();
          const lowest = Math.max(...top);
          expect((m.bars[0]?.y ?? 0) - lowest).toBeGreaterThanOrEqual(line);
          if (layout === 'one') expect(m.score.y - lowest).toBeGreaterThanOrEqual(line);
        }
        expect(m.buttons.map((b) => b.y)).toEqual([
          ...Array<number>(5).fill(button),
          ...Array<number>(4).fill(second),
        ]);
        expect(m.footer.y - second).toBeGreaterThanOrEqual(line);
        expect(m.footer.y + line / 2).toBeLessThanOrEqual(y + h);
      }
    });

    it('keeps the two columns disjoint, the bars clear of their labels and values', () => {
      const compact = layout === 'compact';
      const leftColumn = compact ? INSPECTOR_COMPACT_LEFT_COLUMN : INSPECTOR_LEFT_COLUMN;
      const rightColumn = compact ? INSPECTOR_COMPACT_RIGHT_COLUMN : INSPECTOR_SCORE_COLUMN;
      const leftEnd = leftColumn.x + leftColumn.w;
      const rightEnd = rightColumn.x + rightColumn.w;
      expect(leftEnd).toBeLessThan(rightColumn.x);
      for (const m of models) {
        const breakdown = m.breakdown.flatMap((c) => [c.label, c.value]);
        const left = compact
          ? [...m.stats, ...m.notes, ...breakdown]
          : [...(layout === 'one' ? [] : [...m.stats, ...m.notes]), ...barTexts(m)];
        const right = compact ? [m.score, ...barTexts(m)] : [m.score, ...breakdown];
        for (const l of left) {
          expect(l.x).toBeGreaterThanOrEqual(leftColumn.x);
          expect(rightOf(l, small)).toBeLessThanOrEqual(leftEnd);
        }
        for (const l of right) {
          expect(l.x).toBeGreaterThanOrEqual(rightColumn.x);
          expect(rightOf(l, small)).toBeLessThanOrEqual(rightEnd);
        }
        if (m.toggle) {
          expect(m.toggle.x).toBe(rightColumn.x);
          const box = estimatedBox(m.toggle.label, m.toggle.x, m.toggle.y, 0, 0.5, ui);
          expect(box.x + box.w).toBeLessThanOrEqual(rightEnd);
        }
        for (const b of m.bars) {
          expect(b.x + small(b.label)).toBeLessThan(b.trackX);
          expect(b.trackX + b.trackW).toBeLessThan(b.textX);
        }
        for (const c of m.breakdown) expect(rightOf(c.label, small)).toBeLessThan(c.value.x);
      }
    });

    it('fits the longest stat line and note in their column', () => {
      const column = layout === 'compact' ? INSPECTOR_COMPACT_LEFT_COLUMN : INSPECTOR_LEFT_COLUMN;
      const end = layout === 'one' ? x + w - INSPECTOR_INSET : column.x + column.w;
      const all = models.flatMap((m) => [...m.stats, ...m.notes]);
      expect(all.map((l) => l.text)).toContain('Low vigor - repotting would refresh it');
      expect(all.map((l) => l.text)).toContain('Branches: 4  |  Style: Windswept (Fukinagashi)');
      for (const l of all) expect(rightOf(l, small)).toBeLessThanOrEqual(end);
    });
  });

  it('picks one column on the desktop, two on the phone, compact with the browser bars showing', () => {
    expect(inspectorLayout(DESKTOP_UI)).toBe('one');
    expect(inspectorLayout(PHONE_UI)).toBe('two');
    expect(inspectorLayout(touch(711, 273))).toBe('compact');
  });

  it('keeps the bars and every text line above the first button row at every touch viewport', () => {
    // The viewports from the bars-showing phone (711x273) to the full-screen one (824x384),
    // with the text sizes the scene made at create and the sizes a resize since gave it.
    const viewports = Array.from({ length: 384 - 273 + 1 }, (_, i) => {
      const height = 273 + i;
      return touch(Math.max(711, Math.round((height * 824) / 384)), height);
    });
    for (const size of viewports) {
      for (const text of [size, ...viewports.filter((_, i) => i % 10 === 0)]) {
        const ui = mixed(text, size);
        const line = inspectorLine(ui);
        const buttonTop = hitRect(
          estimatedBox('Water', x + INSPECTOR_INSET, inspectorButtonRows(ui)[0], 0, 0.5, ui),
          ui.hit,
        ).y;
        for (const m of layoutModels(ui)) {
          const lowest = [
            ...m.stats,
            ...m.notes,
            ...m.breakdown.flatMap((c) => [c.label, c.value]),
            ...m.bars,
          ].map((l) => l.y);
          expect(Math.max(...lowest) + line / 2).toBeLessThanOrEqual(buttonTop);
        }
      }
    }
  });

  it('spreads each row of buttons (five, then four) across the box, the last inside the edge', () => {
    for (const m of [...layoutModels(DESKTOP_UI), ...layoutModels(PHONE_UI)]) {
      const rowsOf = [m.buttons.slice(0, 5), m.buttons.slice(5)];
      expect(rowsOf.map((r) => r.length)).toEqual([5, 4]);
      for (const b of rowsOf) {
        expect(new Set(b.map((button) => button.y)).size).toBe(1);
        for (let i = 1; i < b.length; i++) {
          const prev = b[i - 1];
          const cur = b[i];
          if (!prev || !cur) throw new Error('buttons');
          expect(cur.x).toBeGreaterThan(prev.x + prev.label.length * GLYPH_W);
        }
        const last = b.at(-1);
        if (!last) throw new Error('buttons');
        expect(last.x + last.label.length * GLYPH_W).toBeLessThanOrEqual(x + w - INSPECTOR_INSET);
        expect(b[0]?.x).toBe(x + INSPECTOR_INSET);
      }
    }
  });
});

/** The starter joined by `names.length - 1` seedlings in one oval pot, named `names` in order. */
function forestOf(names: readonly string[]): { state: GameState; tree: BonsaiTree } {
  const { state, tree } = starter();
  state.day = 113;
  state.inventory.pot = 20;
  ownPot(state, tree).shape = 'oval';
  ownPot(state, tree).lastRepotDay = 0;
  tree.name = names[0] ?? '';
  for (const name of names.slice(1)) {
    const other = spawnTree(state, 'juniper', 'seed');
    other.name = name;
    addTree(state, other, potOf(state, tree).location);
    expect(joinForest(other, tree, state)).toBe('ok');
    ownPot(state, tree).lastRepotDay = 0;
  }
  return { state, tree };
}

describe('inspector forest lines', () => {
  it('puts the score and the names on two lines of their own, in place of Species', () => {
    const { state, tree } = forestOf(['Ash', 'Birch', 'Cedar']);
    const m = inspectorPanel(tree, state, DESKTOP_UI);
    expect(texts(m.stats).slice(0, 3)).toEqual([
      `Forest score: ${String(scorePot(state, tree).total)} / 100`,
      'Forest of 3: Ash, Birch, Cedar',
      'Age: 0 days  |  Origin: seed',
    ]);
  });

  describe.each(METRICS)('at the $name metrics', ({ ui, small }) => {
    it('holds a full forest of long names above the buttons, inside its column', () => {
      const names = Array.from({ length: MAX_FOREST_TREES }, (_, i) =>
        `${String(i)} Weeping Willow`.slice(0, MAX_TREE_NAME_LENGTH),
      );
      const { state, tree } = forestOf(names);
      const layout = inspectorLayout(ui, true);
      const column = layout === 'compact' ? INSPECTOR_COMPACT_LEFT_COLUMN : INSPECTOR_LEFT_COLUMN;
      const end =
        layout === 'one'
          ? INSPECTOR_PANEL.x + INSPECTOR_PANEL.w - INSPECTOR_INSET
          : column.x + column.w;
      const buttonTop = hitRect(
        estimatedBox(
          'Water',
          INSPECTOR_PANEL.x + INSPECTOR_INSET,
          inspectorButtonRows(ui)[0],
          0,
          0.5,
          ui,
        ),
        ui.hit,
      ).y;
      for (const view of VIEWS) {
        const m = inspectorPanel(tree, state, ui, view);
        expect(m.stats.length === 0).toBe(view === 'score' && layout === 'compact');
        for (const l of [...m.stats, ...m.notes])
          expect(rightOf(l, small)).toBeLessThanOrEqual(end);
        const lowest = [...m.stats, ...m.notes, ...m.bars, ...m.breakdown.map((c) => c.label)];
        expect(Math.max(...lowest.map((l) => l.y)) + inspectorLine(ui) / 2).toBeLessThanOrEqual(
          buttonTop,
        );
        if (view === 'stats' || layout !== 'compact') {
          expect(m.stats[1]?.text).toMatch(/^Forest of 7: 0 Weeping Willow, 1 Wee/);
        }
      }
    });
  });
});

describe('inspector actions', () => {
  it('pours one measure and advances the Water tutorial step', () => {
    const { state, tree } = starter();
    expect(state.tutorialStep).toBe(TUTORIAL_WATER);
    expect(inspectorAction(state, tree, 'water')).toBe(true);
    expect(tree.waterLevel).toBe(50 + WATER_POUR);
    expect(state.tutorialStep).toBe(TUTORIAL_SKIP_WEEK);
  });

  it('waters without rewinding a later tutorial step', () => {
    const { state, tree } = starter();
    state.tutorialStep = TUTORIAL_DONE;
    expect(inspectorAction(state, tree, 'water')).toBe(true);
    expect(state.tutorialStep).toBe(TUTORIAL_DONE);
  });

  it('fertilises for 7 days at the cost of one', () => {
    const { state, tree } = starter();
    expect(inspectorAction(state, tree, 'fertilise')).toBe(true);
    expect(state.inventory.fertilizer).toBe(49);
    expect(tree.fertilizedUntilDay).toBe(7);
  });

  it('refuses Fertilise in dormancy and without fertiliser, consuming nothing', () => {
    const { state, tree } = starter();
    state.day = 85;
    expect(inspectorAction(state, tree, 'fertilise')).toBe(false);
    expect(state.inventory.fertilizer).toBe(50);
    state.day = 0;
    state.inventory.fertilizer = 0;
    expect(inspectorAction(state, tree, 'fertilise')).toBe(false);
    expect(tree.fertilizedUntilDay).toBe(0);
  });

  it('skips 7 days for 4 fertiliser and advances the Skip tutorial step', () => {
    const { state, tree } = starter();
    state.tutorialStep = TUTORIAL_SKIP_WEEK;
    const age = tree.ageDays;
    const revision = tree.revision;
    expect(inspectorAction(state, tree, 'skip', NEVER)).toBe(true);
    expect(state.inventory.fertilizer).toBe(46);
    expect(tree.ageDays).toBe(age + SKIP_DAYS);
    expect(tree.revision).toBeGreaterThan(revision);
    expect(state.tutorialStep).toBe(TUTORIAL_TRAIN);
  });

  it('refuses Skip with too little fertiliser and leaves the tutorial where it was', () => {
    const { state, tree } = starter();
    state.tutorialStep = TUTORIAL_SKIP_WEEK;
    state.inventory.fertilizer = 3;
    const before = structuredClone(tree);
    expect(inspectorAction(state, tree, 'skip', NEVER)).toBe(false);
    expect(state.inventory.fertilizer).toBe(3);
    expect(tree).toEqual(before);
    expect(state.tutorialStep).toBe(TUTORIAL_SKIP_WEEK);
  });
});
