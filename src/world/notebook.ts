/**
 * Granny's notebook (obj_ui_notebook) as a PanelModel, in sections: the
 * Tutorial (one page per step with its title, status badge and texts from
 * src/sim/tutorial.ts, and a finale once it is done), Seasons, "A tree's
 * numbers" and Care (notebookNotes.ts). A contents page lists the sections as
 * buttons; every page has `< Prev`, `Next >` and `Contents` on Close's line.
 * Pure; WorldScene keeps the page index and reopens the panel on the page
 * `notebookAction` names.
 */

import { PANEL_STYLE } from '../scenes/textStyle';
import {
  TUTORIAL_DONE,
  tutorialAllSteps,
  tutorialStepBody,
  tutorialStepFlavour,
  tutorialStepLabel,
  tutorialStepStatus,
} from '../sim/tutorial';
import { REPOT_COOLDOWN_DAYS, REPOT_SEASONS } from '../sim/growth';
import { isDormant } from '../sim/seasonTip';
import {
  DAYS_PER_SEASON,
  SEASONS,
  seasonGrowthMultiplier,
  seasonLabel,
  seasonWaterMultiplier,
  type Season,
} from '../sim/seasons';
import { CUTTING_SEASONS } from '../sim/sourcePlant';
import { SPECIES_KEYS, getSpecies } from '../sim/species';
import { PRUNE_SEASONS } from '../sim/training';
import type { GameState } from '../sim/types';
import { keyProse, type InputMode } from './keyHints';
import { carePages, numbersPages, type NotesPage } from './notebookNotes';
import { PANEL_INSET, panelClose, rowY, wrapLines, type PanelModel, type PanelRow } from './panels';

/** The hook's `panel` while the notebook is open. */
export const NOTEBOOK_KEY = 'notebook';

/** The notebook's box, centred on the canvas. */
export const NOTEBOOK_PANEL = { x: 20, y: 25, w: 440, h: 220, rowSpacing: 14 } as const;
/**
 * Characters per line at 10 px inside the box at the layouts' 6 px a
 * character (Caveat's prose averages about 3.6, the sans-serif fallback's
 * about 4.9); the quick prompt is indented.
 */
export const NOTEBOOK_WRAP = 68;
const PROMPT_INDENT = 12;
const PROMPT_WRAP = 66;
/** Left edge of `Page i / n`, room for `Page 10 / 10` before the box's inset. */
const INDICATOR_X = NOTEBOOK_PANEL.x + NOTEBOOK_PANEL.w - PANEL_INSET - 72;

/** The page's inks (PANEL_STYLE): the title and prompt heading in the heading ink, the indicator and prompt softer, the badges marked. */
const TITLE_COLOR = PANEL_STYLE.heading;
const INDICATOR_COLOR = PANEL_STYLE.soft;
const FLAVOUR_COLOR = PANEL_STYLE.text;
const PROMPT_HEADING_COLOR = PANEL_STYLE.heading;
const PROMPT_COLOR = PANEL_STYLE.soft;
const BADGES = {
  completed: { text: 'done', color: PANEL_STYLE.good },
  active: { text: 'in progress', color: PANEL_STYLE.note },
  locked: { text: 'not yet', color: PANEL_STYLE.disabled },
} as const;

/** The page index of the contents page, which is not one of `notebookPages`. */
export const CONTENTS_PAGE = -1;
const CONTENTS_TITLE = 'Contents';
/** Id prefix of a contents row; the section key follows. */
export const SECTION_ID_PREFIX = 'notebook-section-';
const BLURB_INDENT = 12;
const BLURB_COLOR = PANEL_STYLE.soft;

/** The sections a later slice adds to are keys here and entries in SECTIONS. */
export type NotebookSectionKey = 'tutorial' | 'seasons' | 'numbers' | 'care';
/** The hook's `notebook.section`: the open page's section, or 'contents'. */
export type NotebookSectionName = NotebookSectionKey | 'contents';

/** A page of the notebook: a tutorial step (TUTORIAL_DONE for the finale), or a page of notes. */
export type NotebookPage =
  | { readonly section: 'tutorial'; readonly step: number }
  | { readonly section: NotebookSectionKey; readonly notes: NotesPage };

interface SectionDef {
  readonly key: NotebookSectionKey;
  readonly title: string;
  /** One line under its contents row. */
  readonly blurb: string;
  readonly pages: (tutorialStep: number) => NotebookPage[];
}

const notesPages = (section: NotebookSectionKey, notes: NotesPage[]): NotebookPage[] =>
  notes.map((page) => ({ section, notes: page }));

/** The sections in order; one with no pages is not shown. */
const SECTIONS: readonly SectionDef[] = [
  {
    key: 'tutorial',
    title: 'Tutorial',
    blurb: 'My first steps, one page each.',
    pages: (tutorialStep) => [
      ...tutorialAllSteps().map((step): NotebookPage => ({ section: 'tutorial', step })),
      ...(tutorialStep === TUTORIAL_DONE
        ? [{ section: 'tutorial', step: TUTORIAL_DONE } as const]
        : []),
    ],
  },
  {
    key: 'seasons',
    title: 'Seasons',
    blurb: 'How the year turns and what each season allows.',
    pages: () => notesPages('seasons', [{ title: 'Seasons', paragraphs: seasonsPageParagraphs() }]),
  },
  {
    key: 'numbers',
    title: "A tree's numbers",
    blurb: 'What each figure means and what moves it.',
    pages: () => notesPages('numbers', numbersPages()),
  },
  {
    key: 'care',
    title: 'Care',
    blurb: 'What a tree likes and what hurts it.',
    pages: () => notesPages('care', carePages()),
  },
];

/** A multiplier as the page prints it: 1.3x, 1.0x. */
export function multiplierText(m: number): string {
  return `${m.toFixed(1)}x`;
}

/** Every species' name, and whether it ever rests. */
function dormancyText(): string {
  const resting: string[] = [];
  const awake: string[] = [];
  for (const key of SPECIES_KEYS) {
    const species = getSpecies(key);
    const seasons = SEASONS.filter((s) => isDormant(species, s));
    if (seasons.length > 0) resting.push(`${species.displayName} in ${seasons.join(' and ')}`);
    else awake.push(species.displayName);
  }
  const grows = awake.length > 0 ? ` ${awake.join(' and ')} grows all year.` : '';
  return `Dormant (no growth, no fertilising): ${resting.join(', ')}.${grows}`;
}

/**
 * The Seasons page's paragraphs, '' for a blank line: the season length,
 * each season's growth multiplier (for a species awake then) and water use
 * with what can be done in it, the repot cooldown and each species' dormancy.
 * Built from the sim's exports, so the page cannot drift from the rules.
 */
export function seasonsPageParagraphs(): string[] {
  const year = DAYS_PER_SEASON * SEASONS.length;
  const actions = (season: Season): string[] => [
    ...(REPOT_SEASONS.includes(season) ? ['repot'] : []),
    ...(CUTTING_SEASONS.includes(season) ? ['take cuttings'] : []),
    ...(PRUNE_SEASONS.includes(season) ? ['prune'] : []),
  ];
  return [
    `Each season lasts ${String(DAYS_PER_SEASON)} days, so a year is ${String(year)}; day 1 is spring.`,
    '',
    ...SEASONS.map((season) => {
      const can = actions(season);
      return (
        `${seasonLabel(season)}: growth ${multiplierText(seasonGrowthMultiplier(SEASONS, season))}, ` +
        `water use ${multiplierText(seasonWaterMultiplier(season))}` +
        (can.length > 0 ? `; ${can.join(', ')}` : '')
      );
    }),
    '',
    `Repots are ${String(REPOT_COOLDOWN_DAYS)} days apart. Wire and clip in any season.`,
    dormancyText(),
  ];
}

/** The pages the notebook turns through, section by section: the tutorial's steps (and the finale once done), Seasons, numbers and care. */
export function notebookPages(tutorialStep: number): NotebookPage[] {
  return SECTIONS.flatMap((s) => s.pages(tutorialStep));
}

/** The sections that have pages, each with the index of its first page. */
export function notebookSections(
  tutorialStep: number,
): { key: NotebookSectionKey; title: string; blurb: string; first: number }[] {
  const sections: { key: NotebookSectionKey; title: string; blurb: string; first: number }[] = [];
  let first = 0;
  for (const s of SECTIONS) {
    const count = s.pages(tutorialStep).length;
    if (count > 0) sections.push({ key: s.key, title: s.title, blurb: s.blurb, first });
    first += count;
  }
  return sections;
}

/** The page it opens on: the active step's, or the finale once the tutorial is done. */
export function notebookOpeningPage(tutorialStep: number): number {
  const index = notebookPages(tutorialStep).findIndex(
    (p) => p.section === 'tutorial' && 'step' in p && p.step === tutorialStep,
  );
  return Math.max(0, index);
}

/** The page `id` (a footer button or a contents row) leads to from `page`, undefined for any other id. */
export function notebookAction(state: GameState, page: number, id: string): number | undefined {
  if (id === 'panel-prev') return page - 1;
  if (id === 'panel-next') return page + 1;
  if (id === 'panel-contents') return CONTENTS_PAGE;
  if (!id.startsWith(SECTION_ID_PREFIX)) return undefined;
  const key = id.slice(SECTION_ID_PREFIX.length);
  return notebookSections(state.tutorialStep).find((s) => s.key === key)?.first;
}

/** What page `page` shows at the top: the indicator, the title, the badge ('' off the tutorial steps) and the section. */
export function notebookHeader(
  state: GameState,
  page: number,
): { indicator: string; title: string; badge: string; section: NotebookSectionName } {
  const pages = notebookPages(state.tutorialStep);
  if (page === CONTENTS_PAGE) {
    return {
      indicator: `${String(pages.length)} pages`,
      title: CONTENTS_TITLE,
      badge: '',
      section: 'contents',
    };
  }
  const current = pages[page];
  const indicator = `Page ${String(page + 1)} / ${String(pages.length)}`;
  if (current === undefined || !('step' in current)) {
    return {
      indicator,
      title: current?.notes.title ?? '',
      badge: '',
      section: current?.section ?? 'tutorial',
    };
  }
  if (current.step === TUTORIAL_DONE) {
    return { indicator, title: 'All caught up', badge: '', section: 'tutorial' };
  }
  return {
    indicator,
    title: tutorialStepLabel(current.step),
    badge: BADGES[tutorialStepStatus(state, current.step)].text,
    section: 'tutorial',
  };
}

/** Page `page` (an index into `notebookPages`, or CONTENTS_PAGE) of the notebook over `state`. */
export function notebookPanel(
  state: GameState,
  page: number,
  mode: InputMode = 'keyboard',
): PanelModel {
  const box = NOTEBOOK_PANEL;
  const left = box.x + PANEL_INSET;
  const pages = notebookPages(state.tutorialStep);
  const current = pages[page];
  const header = notebookHeader(state, page);
  const line = (i: number, text: string, color: string, x = left): PanelRow => ({
    text,
    id: '',
    x,
    y: rowY(box, i),
    color,
  });
  const paragraph = (from: number, text: string, color: string): PanelRow[] =>
    wrapLines(keyProse(text, mode), NOTEBOOK_WRAP).map((t, i) => line(from + i, t, color));

  let content: PanelRow[] = [];
  if (page === CONTENTS_PAGE) {
    notebookSections(state.tutorialStep).forEach((s, i) => {
      content.push(
        {
          text: `${s.title} - page ${String(s.first + 1)}`,
          id: `${SECTION_ID_PREFIX}${s.key}`,
          x: left,
          y: rowY(box, 1 + 2 * i),
        },
        line(2 + 2 * i, s.blurb, BLURB_COLOR, left + BLURB_INDENT),
      );
    });
  } else if (current !== undefined && !('step' in current)) {
    let i = 1;
    for (const text of current.notes.paragraphs) {
      const lines = text === '' ? [] : paragraph(i, text, FLAVOUR_COLOR);
      content.push(...lines);
      i += Math.max(1, lines.length);
    }
  } else if (current?.step === TUTORIAL_DONE) {
    content = paragraph(2, tutorialStepFlavour(TUTORIAL_DONE), FLAVOUR_COLOR);
  } else if (current !== undefined) {
    const step = current.step;
    const status = tutorialStepStatus(state, step);
    const badge = line(1, header.badge, BADGES[status].color);
    if (status === 'locked') {
      content = [badge, line(3, 'Granny left this page blank for now.', BADGES.locked.color)];
    } else {
      const flavour = paragraph(3, tutorialStepFlavour(step), FLAVOUR_COLOR);
      const prompt = 4 + flavour.length;
      content = [
        badge,
        ...flavour,
        line(prompt, 'Quick prompt:', PROMPT_HEADING_COLOR),
        ...wrapLines(keyProse(tutorialStepBody(step), mode), PROMPT_WRAP).map((t, i) =>
          line(prompt + 1 + i, t, PROMPT_COLOR, left + PROMPT_INDENT),
        ),
      ];
    }
  }

  const footer = panelClose(box).y;
  return {
    key: NOTEBOOK_KEY,
    title: "Granny's Notebook",
    box,
    rows: [
      line(0, header.title, TITLE_COLOR),
      line(0, header.indicator, INDICATOR_COLOR, INDICATOR_X),
      ...content,
      { text: '< Prev', id: 'panel-prev', x: left, y: footer, enabled: page > 0 },
      {
        text: 'Next >',
        id: 'panel-next',
        x: left + 54,
        y: footer,
        enabled: page < pages.length - 1,
      },
      ...(page === CONTENTS_PAGE
        ? []
        : [{ text: 'Contents', id: 'panel-contents', x: left + 108, y: footer }]),
    ],
  };
}
