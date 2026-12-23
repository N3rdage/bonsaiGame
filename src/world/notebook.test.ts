import { describe, expect, it } from 'vitest';
import { createNewGameState } from '../sim/state';
import {
  TUTORIAL_DONE,
  TUTORIAL_PLANT,
  TUTORIAL_SKIP_WEEK,
  TUTORIAL_TRAIN,
  TUTORIAL_WATER,
  tutorialAllSteps,
  tutorialStepBody,
  tutorialStepFlavour,
} from '../sim/tutorial';
import {
  FERTILIZER_DAYS,
  FERTILIZER_MULT,
  MAX_NATURAL_BRANCHES,
  PREMIUM_SOIL_DRIFT_MULT,
  PREMIUM_SOIL_STRESS_MULT,
  REPOT_COOLDOWN_DAYS,
  REPOT_SEASONS,
  REPOT_VIGOR,
  VIGOR_DRIFT_PER_DAY,
  VIGOR_FLOOR,
  VITALITY_LOSS_DRY,
  VITALITY_LOSS_WET,
  VITALITY_RECOVERY_PER_DAY,
  WATER_DRY_BELOW,
  WATER_POUR,
  WATER_WET_ABOVE,
} from '../sim/growth';
import {
  DAYS_PER_SEASON,
  SEASONS,
  seasonGrowthMultiplier,
  seasonLabel,
  seasonWaterMultiplier,
} from '../sim/seasons';
import { CUTTING_SEASONS } from '../sim/sourcePlant';
import { SPECIES, SPECIES_KEYS } from '../sim/species';
import {
  PINCH_COOLDOWN_DAYS,
  PINCH_REMOVES_CM,
  PRUNE_SEASONS,
  WIRE_SET_DAYS,
} from '../sim/training';
import { PANEL_STYLE } from '../scenes/textStyle';
import { forestNote, scoringNotes, styleNotes, wiringNotes } from '../sim/grannyNotes';
import { getStyle } from '../sim/styles';
import { WATER_NEEDS_BELOW } from '../sim/tree';
import { PANEL_INSET, panelClose, panelTitleY, rowY, type PanelModel } from './panels';
import {
  CHAR_PX,
  CONTENTS_PAGE,
  EXAMPLE_ID_PREFIX,
  NOTEBOOK_EXAMPLE_WRAP,
  NOTEBOOK_PANEL,
  NOTEBOOK_PREVIEW,
  NOTEBOOK_WRAP,
  SECTION_ID_PREFIX,
  multiplierText,
  notebookAction,
  notebookHeader,
  notebookOpeningPage,
  notebookPages,
  notebookPanel,
  notebookPreviewBox,
  notebookSections,
  seasonsPageParagraphs,
} from './notebook';

// At 10 px, the layouts' bound of 0.6 em a character (Caveat's lines average 0.35 to 0.37 em and its digits 0.45, the sans-serif fallback's lowercase 0.49) and the 1.2 em line (Phaser draws Caveat 12 px tall): 6 px a glyph and a 12 px line. Generous upper bounds.
const GLYPH_W = 6;
const LINE_H = 12;

const at = (step: number) => {
  const state = createNewGameState();
  state.tutorialStep = step;
  return state;
};
const texts = (m: PanelModel) => m.rows.filter((r) => r.id === '').map((r) => r.text);
const enabled = (m: PanelModel) =>
  m.rows
    .filter((r) => r.id !== '' && r.enabled !== false && !r.id.startsWith(EXAMPLE_ID_PREFIX))
    .map((r) => r.id);

describe("Granny's notebook", () => {
  it('pages through the tutorial, Seasons, numbers, care, scoring and styles, with the finale only once done', () => {
    const steps = (tutorialStep: number) =>
      notebookPages(tutorialStep).flatMap((p) => ('step' in p ? [p.step] : []));
    expect(steps(TUTORIAL_WATER)).toEqual(tutorialAllSteps());
    expect(steps(TUTORIAL_PLANT)).toEqual(tutorialAllSteps());
    expect(steps(TUTORIAL_DONE)).toEqual([...tutorialAllSteps(), TUTORIAL_DONE]);
    const sections = (tutorialStep: number) => [
      ...new Set(notebookPages(tutorialStep).map((p) => p.section)),
    ];
    expect(sections(TUTORIAL_WATER)).toEqual([
      'tutorial',
      'seasons',
      'numbers',
      'care',
      'scoring',
      'styles',
      'wiring',
    ]);
    expect(notebookPages(TUTORIAL_WATER)).toHaveLength(62);
    expect(notebookPages(TUTORIAL_DONE)).toHaveLength(63);
  });

  it('lists each present section on the contents page with its first page', () => {
    const state = at(TUTORIAL_WATER);
    const sections = notebookSections(TUTORIAL_WATER);
    expect(sections.map((s) => [s.key, s.first])).toEqual([
      ['tutorial', 0],
      ['seasons', 5],
      ['numbers', 6],
      ['care', 11],
      ['scoring', 14],
      ['styles', 20],
      ['wiring', 56],
    ]);
    const m = notebookPanel(state, CONTENTS_PAGE);
    expect(notebookHeader(state, CONTENTS_PAGE)).toEqual({
      indicator: '62 pages',
      title: 'Contents',
      badge: '',
      section: 'contents',
    });
    const rows = m.rows.filter((r) => r.id.startsWith(SECTION_ID_PREFIX));
    expect(rows.map((r) => [r.id, r.text])).toEqual(
      sections.map((s) => [
        `${SECTION_ID_PREFIX}${s.key}`,
        `${s.title} - page ${String(s.first + 1)}`,
      ]),
    );
    expect(enabled(m)).toEqual([...rows.map((r) => r.id), 'panel-next']);
    // The finale shifts later sections by one page.
    expect(notebookSections(TUTORIAL_DONE).map((s) => s.first)).toEqual([0, 6, 7, 12, 15, 21, 57]);
  });

  it('jumps from a contents row to its first page, and back with Contents', () => {
    const state = at(TUTORIAL_WATER);
    const pages = notebookPages(TUTORIAL_WATER);
    for (const s of notebookSections(TUTORIAL_WATER)) {
      const target = notebookAction(state, CONTENTS_PAGE, `${SECTION_ID_PREFIX}${s.key}`);
      expect(target).toBe(s.first);
      expect(pages[target ?? -1]?.section).toBe(s.key);
      expect(notebookHeader(state, target ?? CONTENTS_PAGE).section).toBe(s.key);
      expect(pages[(target ?? 0) - 1]?.section).not.toBe(s.key);
    }
    expect(notebookAction(state, 7, 'panel-contents')).toBe(CONTENTS_PAGE);
    expect(notebookAction(state, CONTENTS_PAGE, 'panel-next')).toBe(0);
    expect(notebookAction(state, 7, 'panel-next')).toBe(8);
    expect(notebookAction(state, 7, 'panel-prev')).toBe(6);
    expect(notebookAction(state, 7, 'panel-close')).toBeUndefined();
    expect(enabled(notebookPanel(state, 7))).toContain('panel-contents');
  });

  it("opens on the active step's page, or the finale when done", () => {
    expect(notebookOpeningPage(TUTORIAL_WATER)).toBe(0);
    expect(notebookOpeningPage(TUTORIAL_TRAIN)).toBe(2);
    expect(notebookOpeningPage(TUTORIAL_DONE)).toBe(5);
  });

  it("prints the sim's numbers on every numbers and care page", () => {
    const sections = ['numbers', 'care'] as const;
    const figures: Record<string, readonly (number | string)[]> = {
      "A tree's numbers: Vitality": [
        VITALITY_RECOVERY_PER_DAY,
        WATER_DRY_BELOW,
        WATER_WET_ABOVE,
        VITALITY_LOSS_DRY,
        VITALITY_LOSS_WET,
        Math.round((1 - PREMIUM_SOIL_STRESS_MULT) * 100),
      ],
      "A tree's numbers: Water": [WATER_POUR, WATER_NEEDS_BELOW, WATER_WET_ABOVE],
      "A tree's numbers: Vigor": [
        VIGOR_DRIFT_PER_DAY,
        VIGOR_FLOOR,
        REPOT_VIGOR,
        REPOT_COOLDOWN_DAYS,
        REPOT_SEASONS.join(' and '),
        Math.round((1 - PREMIUM_SOIL_DRIFT_MULT) * 100),
      ],
      "A tree's numbers: Trunk and growth": [FERTILIZER_MULT, FERTILIZER_DAYS],
      "A tree's numbers: Foliage, branches, age": [
        MAX_NATURAL_BRANCHES,
        PRUNE_SEASONS.join(' and '),
      ],
      'Care: What a tree likes': [
        WATER_DRY_BELOW,
        WATER_WET_ABOVE,
        VITALITY_RECOVERY_PER_DAY,
        FERTILIZER_MULT,
        FERTILIZER_DAYS,
        REPOT_SEASONS.join(' and '),
        PRUNE_SEASONS.join(' and '),
        PINCH_REMOVES_CM,
        PINCH_COOLDOWN_DAYS,
      ],
      'Care: Each species': [
        SPECIES.maple.summerDroughtMultiplier ?? NaN,
        VITALITY_LOSS_DRY * (SPECIES.maple.summerDroughtMultiplier ?? NaN),
        SPECIES.pine.springClipDensity ?? NaN,
      ],
      'Care: What to avoid': [
        VITALITY_LOSS_DRY,
        VITALITY_LOSS_WET,
        REPOT_COOLDOWN_DAYS,
        REPOT_SEASONS.join(' and '),
      ],
    };
    const state = at(TUTORIAL_WATER);
    const seen: string[] = [];
    notebookPages(TUTORIAL_WATER).forEach((p, i) => {
      if (!sections.some((s) => s === p.section) || 'step' in p) return;
      const text = texts(notebookPanel(state, i)).join(' ');
      seen.push(p.notes.title);
      for (const figure of figures[p.notes.title] ?? [NaN]) expect(text).toContain(String(figure));
    });
    expect(seen).toEqual(Object.keys(figures));
  });

  it('shows a reached page with its badge, flavour and quick prompt', () => {
    const state = at(TUTORIAL_SKIP_WEEK);
    const m = notebookPanel(state, 0);
    expect([m.key, m.title]).toEqual(['notebook', "Granny's Notebook"]);
    expect(notebookHeader(state, 0)).toEqual({
      indicator: 'Page 1 / 62',
      title: "Water Granny's juniper",
      badge: 'done',
      section: 'tutorial',
    });
    const lines = texts(m);
    expect(lines.slice(0, 3)).toEqual(["Water Granny's juniper", 'Page 1 / 62', 'done']);
    const prompt = lines.indexOf('Quick prompt:');
    expect(lines.slice(3, prompt).join(' ')).toBe(tutorialStepFlavour(TUTORIAL_WATER));
    expect(lines.slice(prompt + 1).join(' ')).toBe(tutorialStepBody(TUTORIAL_WATER));
    expect(notebookHeader(state, 1).badge).toBe('in progress');
  });

  it('leaves a page not yet reached blank', () => {
    const state = at(TUTORIAL_SKIP_WEEK);
    expect(texts(notebookPanel(state, 2))).toEqual([
      'Train a branch in the 3D viewer',
      'Page 3 / 62',
      'not yet',
      'Granny left this page blank for now.',
    ]);
  });

  it('ends the tutorial on the finale with its flavour alone once done', () => {
    const state = at(TUTORIAL_DONE);
    expect(notebookHeader(state, 4).badge).toBe('done');
    expect(notebookHeader(state, 5)).toEqual({
      indicator: 'Page 6 / 63',
      title: 'All caught up',
      badge: '',
      section: 'tutorial',
    });
    const lines = texts(notebookPanel(state, 5));
    expect(lines.slice(0, 2)).toEqual(['All caught up', 'Page 6 / 63']);
    expect(lines.slice(2).join(' ')).toBe(tutorialStepFlavour(TUTORIAL_DONE));
  });

  it('has a Seasons page after the tutorial, with no badge', () => {
    expect(notebookHeader(at(TUTORIAL_WATER), 5)).toEqual({
      indicator: 'Page 6 / 62',
      title: 'Seasons',
      badge: '',
      section: 'seasons',
    });
    expect(notebookHeader(at(TUTORIAL_DONE), 6)).toEqual({
      indicator: 'Page 7 / 63',
      title: 'Seasons',
      badge: '',
      section: 'seasons',
    });
    const lines = texts(notebookPanel(at(TUTORIAL_DONE), 6));
    expect(lines.slice(0, 2)).toEqual(['Seasons', 'Page 7 / 63']);
    expect(lines.slice(2).join(' ')).toBe(
      seasonsPageParagraphs()
        .filter((p) => p !== '')
        .join(' '),
    );
  });

  it("prints the sim's season numbers, so a changed number changes the page", () => {
    const page = texts(notebookPanel(at(TUTORIAL_WATER), 5)).join(' ');
    expect(page).toContain(
      `lasts ${String(DAYS_PER_SEASON)} days, so a year is ${String(DAYS_PER_SEASON * 4)}`,
    );
    for (const season of SEASONS) {
      const growth = multiplierText(seasonGrowthMultiplier(SEASONS, season));
      const water = multiplierText(seasonWaterMultiplier(season));
      expect(page).toContain(`${seasonLabel(season)}: growth ${growth}, water use ${water}`);
    }
    expect(page).toContain(`Repots are ${String(REPOT_COOLDOWN_DAYS)} days apart`);
    // Today's numbers, as the player reads them.
    expect(seasonsPageParagraphs()).toEqual([
      'Each season lasts 28 days, so a year is 112; day 1 is spring.',
      '',
      'Spring: growth 1.3x, water use 1.0x; repot, take cuttings',
      'Summer: growth 1.0x, water use 1.5x; take cuttings',
      'Autumn: growth 0.5x, water use 0.7x',
      'Winter: growth 0.4x, water use 0.3x; prune',
      '',
      'Repots are 60 days apart. Wire, clip and pinch in any season.',
      'Dormant (no growth, no fertilising): Juniper in winter, Japanese Maple in winter. Pine grows all year.',
    ]);
  });

  it("lists the season actions from the sim's season lists", () => {
    const paragraphs = seasonsPageParagraphs();
    for (const season of SEASONS) {
      const line = paragraphs.find((p) => p.startsWith(`${seasonLabel(season)}:`)) ?? '';
      expect(line.includes('repot')).toBe(REPOT_SEASONS.includes(season));
      expect(line.includes('take cuttings')).toBe(CUTTING_SEASONS.includes(season));
      expect(line.includes('prune')).toBe(PRUNE_SEASONS.includes(season));
    }
  });

  it("names each species' dormant seasons from the species data", () => {
    const dormancy = seasonsPageParagraphs().at(-1) ?? '';
    for (const key of SPECIES_KEYS) {
      const species = SPECIES[key];
      const resting = SEASONS.filter((s) => !species.seasonsActive.includes(s));
      expect(dormancy).toContain(
        resting.length > 0
          ? `${species.displayName} in ${resting.join(' and ')}`
          : `${species.displayName} grows all year`,
      );
    }
  });

  it('enables Prev except on the first page and Next except on the last', () => {
    const state = at(TUTORIAL_WATER);
    expect(enabled(notebookPanel(state, 0))).toEqual(['panel-next', 'panel-contents']);
    expect(enabled(notebookPanel(state, 2))).toEqual([
      'panel-prev',
      'panel-next',
      'panel-contents',
    ]);
    expect(enabled(notebookPanel(state, 61))).toEqual(['panel-prev', 'panel-contents']);
    expect(enabled(notebookPanel(at(TUTORIAL_DONE), 12))).toEqual([
      'panel-prev',
      'panel-next',
      'panel-contents',
    ]);
  });

  it('fits every page inside 480x270: lines inside the box and above Prev, Next and Close', () => {
    const box = NOTEBOOK_PANEL;
    expect(box.x * 2 + box.w).toBe(480);
    expect(box.y * 2 + box.h).toBe(270);
    const close = panelClose(box);
    const closeHalf = ('Close (Esc)'.length * GLYPH_W) / 2;
    for (const step of [...tutorialAllSteps(), TUTORIAL_DONE]) {
      const state = at(step);
      const indexes = [CONTENTS_PAGE, ...notebookPages(step).map((_, page) => page)];
      indexes.forEach((page) => {
        const m = notebookPanel(state, page);
        let above = panelTitleY(box);
        for (const row of m.rows) {
          const left = row.x ?? NaN;
          const right = left + row.text.length * GLYPH_W;
          expect(right).toBeLessThanOrEqual(box.x + box.w - PANEL_INSET);
          if (
            row.id === '' ||
            row.id.startsWith(SECTION_ID_PREFIX) ||
            row.id.startsWith(EXAMPLE_ID_PREFIX)
          ) {
            expect(row.y - above === 0 || row.y - above >= LINE_H).toBe(true);
            above = row.y;
          } else {
            expect(row.y).toBe(close.y);
            expect(right).toBeLessThan(close.x - closeHalf);
          }
        }
        expect(above + LINE_H / 2).toBeLessThanOrEqual(close.y - LINE_H / 2);
      });
    }
    // The page title stays clear of the indicator on its line.
    for (const page of [CONTENTS_PAGE, ...notebookPages(TUTORIAL_DONE).map((_, i) => i)]) {
      const title = notebookPanel(at(TUTORIAL_DONE), page).rows.slice(0, 2);
      expect((title[0]?.x ?? 0) + (title[0]?.text.length ?? 0) * GLYPH_W).toBeLessThan(
        title[1]?.x ?? 0,
      );
    }
  });
});

describe('notebook Scoring and Styles sections', () => {
  const state = at(TUTORIAL_WATER);
  const pagesOf = (section: string) =>
    notebookPages(TUTORIAL_WATER).flatMap((p, i) =>
      p.section === section && 'notes' in p ? [{ page: p, index: i }] : [],
    );
  const plainRows = (page: number) =>
    notebookPanel(state, page)
      .rows.filter((r) => r.id === '')
      .slice(2);

  it('puts Scoring and Styles after Care', () => {
    expect(notebookSections(TUTORIAL_WATER).map((s) => s.key)).toEqual([
      'tutorial',
      'seasons',
      'numbers',
      'care',
      'scoring',
      'styles',
      'wiring',
    ]);
  });

  it('holds every scoring criterion and the forest note exactly once, label in the heading ink then its note', () => {
    const shown = pagesOf('scoring').flatMap(({ index }) =>
      plainRows(index)
        .filter((r) => r.color === PANEL_STYLE.heading)
        .map((r) => r.text),
    );
    expect(shown).toEqual([...scoringNotes(), forestNote()].map((n) => n.label));
    const text = pagesOf('scoring')
      .flatMap(({ page }) => page.notes.paragraphs)
      .join(' ');
    for (const n of [...scoringNotes(), forestNote()]) expect(text).toContain(n.text);
  });

  it('has a page for each style and each of its examples, titled by style, kind and place', () => {
    const notes = styleNotes();
    const pages = pagesOf('styles');
    expect(pages).toHaveLength(notes.reduce((sum, s) => sum + 1 + s.examples.length, 0));
    expect(pages.map(({ page }) => page.notes.title)).toEqual(
      notes.flatMap((s) => {
        const name = getStyle(s.key).displayName.replace(/ \(.*\)$/, '');
        const short = name.charAt(0) + name.slice(1).toLowerCase();
        const of = String(s.examples.length);
        return [
          `${short}: the style`,
          ...s.examples.map((e, i) => `${short}: ${e.kind}, ${String(i + 1)} of ${of}`),
        ];
      }),
    );
    expect(notebookHeader(state, pages[1]?.index ?? 0)).toMatchObject({
      title: 'Formal upright: good, 1 of 3',
      section: 'styles',
      style: 'formal_upright',
      example: 0,
    });
    const intro = notebookHeader(state, pages[0]?.index ?? 0);
    expect(intro).toMatchObject({ style: 'formal_upright' });
    expect(intro).not.toHaveProperty('example');
    expect(notebookHeader(state, 0)).not.toHaveProperty('style');
  });

  it('shows the example label in the heading ink and its note below', () => {
    const example = styleNotes()[0]?.examples[0];
    const rows = plainRows(pagesOf('styles')[1]?.index ?? 0);
    expect(rows[0]).toMatchObject({ text: example?.label, color: PANEL_STYLE.heading });
    expect(
      rows
        .slice(1)
        .map((r) => r.text)
        .join(' '),
    ).toBe(example?.note);
  });

  it('keeps every row of every page inside the box and above the footer line', () => {
    const box = NOTEBOOK_PANEL;
    const footer = panelClose(box).y;
    for (const step of [TUTORIAL_WATER, TUTORIAL_DONE]) {
      for (const page of [CONTENTS_PAGE, ...notebookPages(step).keys()]) {
        for (const row of notebookPanel(at(step), page).rows) {
          if (row.y === footer) continue;
          expect(row.y).toBeGreaterThanOrEqual(box.y);
          expect(row.y + box.rowSpacing).toBeLessThanOrEqual(footer);
        }
      }
    }
  });

  it('lists every section on the contents page above the footer, with room for one more', () => {
    const box = NOTEBOOK_PANEL;
    const sections = notebookSections(TUTORIAL_DONE);
    const rows = notebookPanel(at(TUTORIAL_DONE), CONTENTS_PAGE).rows.filter((r) =>
      r.id.startsWith(SECTION_ID_PREFIX),
    );
    expect(rows).toHaveLength(sections.length);
    expect(rowY(box, sections.length + 1) + box.rowSpacing).toBeLessThanOrEqual(panelClose(box).y);
  });

  it('shows every section blurb on its contents line, in one column inside the wrap', () => {
    const rows = notebookPanel(state, CONTENTS_PAGE).rows;
    const blurbs = notebookSections(TUTORIAL_WATER).map((s) => {
      const row = rows.find((r) => r.id === `${SECTION_ID_PREFIX}${s.key}`);
      const blurb = rows.find((r) => r.text === s.blurb);
      expect(blurb?.y).toBe(row?.y);
      return blurb;
    });
    const xs = new Set(blurbs.map((b) => b?.x));
    expect(xs.size).toBe(1);
    const column = ((blurbs[0]?.x ?? NaN) - NOTEBOOK_PANEL.x - PANEL_INSET) / CHAR_PX;
    for (const b of blurbs) {
      expect(column + (b?.text.length ?? NaN)).toBeLessThanOrEqual(NOTEBOOK_WRAP);
    }
  });
});

describe('notebook example pages', () => {
  const state = at(TUTORIAL_WATER);
  const pages = notebookPages(TUTORIAL_WATER);
  const examplePages = pages.flatMap((p, i) => ('example' in p ? [i] : []));
  const box = NOTEBOOK_PANEL;
  const footer = panelClose(box).y;
  const chipId = (i: number) => `${EXAMPLE_ID_PREFIX}${String(i)}`;

  it('puts the preview in the right of the box, under the title row and over the footer', () => {
    const p = NOTEBOOK_PREVIEW;
    expect(p.x).toBeGreaterThan(box.x + box.w / 2);
    expect(p.x + p.w).toBeLessThanOrEqual(box.x + box.w - PANEL_INSET);
    expect(p.y).toBeGreaterThan(rowY(box, 0) + LINE_H / 2);
    expect(p.y + p.h).toBeLessThan(footer);
    expect(p.h).toBeGreaterThan(p.w / 2);
  });

  it('keeps the preview clear of the footer taps when the box is fitted to larger targets', () => {
    const fitted = { ...box, y: 10, h: 250 };
    const p = notebookPreviewBox(fitted, 31);
    expect(p.y).toBe(fitted.y + (NOTEBOOK_PREVIEW.y - box.y));
    expect(p.y + p.h).toBeLessThanOrEqual(panelClose(fitted).y - 31 / 2);
  });

  it('wraps every example page to end left of the preview, with its text above the chips', () => {
    expect(examplePages.length).toBeGreaterThan(0);
    const chipY = footer - box.rowSpacing;
    for (const page of examplePages) {
      const rows = notebookPanel(state, page).rows.filter((r) => r.y > rowY(box, 0));
      for (const row of rows) {
        expect((row.x ?? 0) + row.text.length * CHAR_PX).toBeLessThan(NOTEBOOK_PREVIEW.x);
      }
      for (const row of rows.filter((r) => r.id === '')) {
        expect(row.text.length).toBeLessThanOrEqual(NOTEBOOK_EXAMPLE_WRAP);
        expect(row.y + box.rowSpacing).toBeLessThanOrEqual(chipY);
      }
    }
  });

  it('has one chip per example, the current one greyed, in a row clear of the footer', () => {
    const chipY = footer - box.rowSpacing;
    for (const page of examplePages.filter((p) => notebookHeader(state, p).style !== undefined)) {
      const header = notebookHeader(state, page);
      const examples = styleNotes().find((s) => s.key === header.style)?.examples ?? [];
      const model = notebookPanel(state, page);
      const chips = model.rows.filter((r) => r.id.startsWith(EXAMPLE_ID_PREFIX));
      expect(chips.map((c) => c.id)).toEqual(examples.map((_, i) => chipId(i)));
      expect(chips.map((c) => c.text)).toEqual(
        examples.map((e, i) => `${String(i + 1)} ${e.kind}`),
      );
      expect(chips.map((c) => c.enabled)).toEqual(examples.map((_, i) => i !== header.example));
      expect(chips.every((c) => c.y === chipY)).toBe(true);
      expect(new Set(chips.map((c) => c.x)).size).toBe(examples.length);
      expect(chips.filter((c) => c.enabled !== false).map((c) => c.id)).not.toContain(
        chipId(header.example ?? -1),
      );
    }
  });

  it('has one chip per example of the style or wiring part the page is in', () => {
    for (const page of examplePages) {
      const header = notebookHeader(state, page);
      const examples =
        header.wiring === undefined
          ? (styleNotes().find((s) => s.key === header.style)?.examples ?? [])
          : wiringNotes()[header.wiring];
      const chips = notebookPanel(state, page).rows.filter((r) =>
        r.id.startsWith(EXAMPLE_ID_PREFIX),
      );
      expect(chips.map((c) => c.id)).toEqual(examples.map((_, i) => chipId(i)));
    }
  });

  it('has no chips off the example pages', () => {
    for (const page of [CONTENTS_PAGE, ...pages.keys()]) {
      if (examplePages.includes(page)) continue;
      const ids = notebookPanel(state, page).rows.map((r) => r.id);
      expect(ids.some((id) => id.startsWith(EXAMPLE_ID_PREFIX))).toBe(false);
    }
  });

  it('turns to the example a chip names, within the same style', () => {
    const first = examplePages[0] ?? 0;
    expect(notebookAction(state, first, chipId(2))).toBe(first + 2);
    expect(notebookAction(state, first + 2, chipId(0))).toBe(first);
    expect(notebookAction(state, first, chipId(9))).toBeUndefined();
    expect(notebookAction(state, 0, chipId(0))).toBeUndefined();
  });

  it("keeps a later style's chips on that style's own examples", () => {
    const last =
      examplePages.filter((p) => notebookHeader(state, p).style !== undefined).pop() ?? 0;
    const style = notebookHeader(state, last).style;
    const own = examplePages.filter((i) => notebookHeader(state, i).style === style);
    expect(style).not.toBe(notebookHeader(state, examplePages[0] ?? 0).style);
    expect(notebookAction(state, last, chipId(0))).toBe(own[0]);
  });
});

describe('notebook Wiring section', () => {
  const state = at(TUTORIAL_WATER);
  const pages = notebookPages(TUTORIAL_WATER);
  const wiring = pages.flatMap((p, i) => (p.section === 'wiring' ? [i] : []));
  const chipId = (i: number) => `${EXAMPLE_ID_PREFIX}${String(i)}`;
  const notes = wiringNotes();

  it('follows Styles, with a note page then the examples of the trunk, then of a branch', () => {
    const sections = notebookSections(TUTORIAL_WATER);
    expect(sections.map((s) => s.key).slice(-2)).toEqual(['styles', 'wiring']);
    expect(sections[sections.length - 1]?.first).toBe(wiring[0]);
    expect(wiring[wiring.length - 1]).toBe(pages.length - 1);
    const shape = wiring.map((i) => {
      const h = notebookHeader(state, i);
      return [h.wiring, h.example];
    });
    expect(shape).toEqual([
      ['trunk', undefined],
      ...notes.trunk.map((_, i) => ['trunk', i]),
      ['branch', undefined],
      ...notes.branch.map((_, i) => ['branch', i]),
    ]);
  });

  it('has a page for every example, showing its label and note beside the preview', () => {
    for (const part of ['trunk', 'branch'] as const) {
      notes[part].forEach((e, i) => {
        const page = wiring.find((p) => {
          const h = notebookHeader(state, p);
          return h.wiring === part && h.example === i;
        });
        expect(page).toBeDefined();
        const rows = notebookPanel(state, page ?? 0).rows.filter((r) => r.id === '');
        const text = rows.map((r) => r.text).join(' ');
        expect(text).toContain(e.label.split(' ')[0]);
        expect(text.replace(/\s+/g, ' ')).toContain(e.note.split(' ').slice(0, 4).join(' '));
        for (const row of rows) expect(row.text.length).toBeLessThanOrEqual(NOTEBOOK_WRAP);
      });
    }
  });

  it('keeps a chip on the examples of its own part, and none across to the other part or Styles', () => {
    for (const part of ['trunk', 'branch'] as const) {
      const own = wiring.filter((p) => {
        const h = notebookHeader(state, p);
        return h.wiring === part && h.example !== undefined;
      });
      expect(own).toHaveLength(notes[part].length);
      for (const from of own) {
        const chips = notebookPanel(state, from).rows.filter((r) =>
          r.id.startsWith(EXAMPLE_ID_PREFIX),
        );
        expect(chips).toHaveLength(notes[part].length);
        notes[part].forEach((_, i) => {
          expect(notebookAction(state, from, chipId(i))).toBe(own[i]);
        });
        expect(notebookAction(state, from, chipId(notes[part].length))).toBeUndefined();
      }
    }
  });

  it('shows a coil on the branch examples (the tree after the wire has a wired branch) and the trunk ones a movement', () => {
    for (const e of notes.branch) expect(e.after.branches.some((b) => b.wired)).toBe(true);
    for (const e of notes.trunk) expect(e.after.trunk.movement.length).toBeGreaterThan(0);
  });

  it("says on the branch note page how long a wire stays on to set, from the sim's WIRE_SET_DAYS", () => {
    const branchIntro = wiring.find((p) => {
      const h = notebookHeader(state, p);
      return h.wiring === 'branch' && h.example === undefined;
    });
    const text = notebookPanel(state, branchIntro ?? 0)
      .rows.map((r) => r.text)
      .join(' ')
      .replace(/\s+/g, ' ');
    expect(text).toContain(`${String(WIRE_SET_DAYS)} days`);
  });

  it('publishes the part on its pages and not on others', () => {
    expect(notebookHeader(state, wiring[1] ?? 0)).toMatchObject({
      section: 'wiring',
      wiring: 'trunk',
      example: 0,
    });
    expect(notebookHeader(state, wiring[0] ?? 0)).not.toHaveProperty('example');
    expect(notebookHeader(state, 0)).not.toHaveProperty('wiring');
  });
});

describe('notebook wording by input', () => {
  it('words the quick prompt for a tap by touch and keeps the keys with a keyboard', () => {
    const state = at(TUTORIAL_WATER);
    const keyboard = texts(notebookPanel(state, 0, 'keyboard')).join(' ');
    const touch = texts(notebookPanel(state, 0, 'touch')).join(' ');
    expect(keyboard).toContain('Press E on Granny');
    expect(texts(notebookPanel(state, 0)).join(' ')).toBe(keyboard);
    expect(touch).toContain('Walk to Granny');
    expect(touch).toContain('tap Use');
    expect(touch).not.toMatch(/Press|click|\bJ\b|\bE\b/);
  });

  it('does not name J on the last page by touch', () => {
    const last = notebookOpeningPage(TUTORIAL_DONE);
    const keyboard = texts(notebookPanel(at(TUTORIAL_DONE), last, 'keyboard')).join(' ');
    const touch = texts(notebookPanel(at(TUTORIAL_DONE), last, 'touch')).join(' ');
    expect(keyboard).toContain('flip back here any time with J.');
    expect(touch).toContain('flip back here any time from the Menu.');
    expect(touch).not.toMatch(/\bJ\b/);
  });
});
