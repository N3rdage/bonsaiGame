/**
 * Granny's notebook (obj_ui_notebook) as a PanelModel, in sections: the
 * Tutorial (one page per step with its title, status badge and texts from
 * src/sim/tutorial.ts, and a finale once it is done), Seasons, "A tree's
 * numbers" and Care (notebookNotes.ts), then Scoring, Styles and Wiring (the
 * criteria, one page per style and per example, and Granny's two wiring parts,
 * the trunk and a branch, each with a note page and one page per example, from
 * src/sim/grannyNotes.ts). A contents page lists the sections as buttons, one
 * row each; every page has `< Prev`, `Next >` and `Contents` on Close's line.
 * An example page (of a style or of a wiring part) wraps its text narrower,
 * leaving the right of the box to a live 3D tree (`NOTEBOOK_PREVIEW`, drawn by
 * the viewer's preview mode), and carries one chip per example of its group,
 * the style or the wiring part (`1 good`, `2 bad`), above the footer.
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
import { forestNote, scoringNotes, styleNotes, wiringNotes } from '../sim/grannyNotes';
import { getStyle } from '../sim/styles';
import { PRUNE_SEASONS, WIRE_SET_DAYS } from '../sim/training';
import type { GameState, StyleKey } from '../sim/types';
import { keyProse, type InputMode } from './keyHints';
import { carePages, numbersPages, type NotesPage } from './notebookNotes';
import {
  PANEL_INSET,
  panelClose,
  rowY,
  wrapLines,
  type PanelBox,
  type PanelModel,
  type PanelRow,
} from './panels';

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
/**
 * On a style's example page the tree takes the right of the box, so the text
 * wraps at this many characters: its widest line ends 16 px short of the tree.
 */
export const NOTEBOOK_EXAMPLE_WRAP = 34;
/** Width of the 3D preview, and its gap above the title row and the footer, in px. */
const PREVIEW_W = 200;
const PREVIEW_TOP = 48;
const PREVIEW_FOOTER_GAP = 12;
/** Id prefix of an example chip; the example's index follows. */
export const EXAMPLE_ID_PREFIX = 'notebook-example-';
/** Pitch of the chips in a row. */
const CHIP_PITCH = 54;
const PROMPT_INDENT = 12;
const PROMPT_WRAP = 66;
/** Left edge of `Page i / n`, room for `Page 10 / 10` before the box's inset. */
const INDICATOR_X = NOTEBOOK_PANEL.x + NOTEBOOK_PANEL.w - PANEL_INSET - 72;

/**
 * Where the example page's 3D tree is drawn inside `box` (the notebook's box,
 * or that box as `fitRows` laid it out for taps `hit` px tall): the right of
 * the box, below the title row and clear of the footer's tap targets.
 */
export function notebookPreviewBox(box: PanelBox, hit = 0): PanelBox {
  const y = box.y + PREVIEW_TOP;
  const bottom = panelClose(box).y - Math.max(PREVIEW_FOOTER_GAP, Math.ceil(hit / 2) + 2);
  return {
    x: box.x + box.w - PANEL_INSET - PREVIEW_W,
    y,
    w: PREVIEW_W,
    h: bottom - y,
    rowSpacing: box.rowSpacing,
  };
}

/** The preview's box in the notebook's own box, in game px. */
export const NOTEBOOK_PREVIEW = notebookPreviewBox(NOTEBOOK_PANEL);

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
/**
 * Pixels a character takes at the layouts' 6 px a character. The contents
 * page's blurbs share one column after the longest row; a blurb that would
 * pass the wrap from there is left out.
 */
export const CHAR_PX = 6;
const BLURB_GAP = 2;
const BLURB_COLOR = PANEL_STYLE.soft;

/** The sections a later slice adds to are keys here and entries in SECTIONS. */
export type NotebookSectionKey =
  'tutorial' | 'seasons' | 'numbers' | 'care' | 'scoring' | 'styles' | 'wiring';
/** The two parts of the Wiring section. */
export type WiringPart = 'trunk' | 'branch';
const WIRING_PARTS: readonly WiringPart[] = ['trunk', 'branch'];
/** The hook's `notebook.section`: the open page's section, or 'contents'. */
export type NotebookSectionName = NotebookSectionKey | 'contents';

/** A page of the notebook: a tutorial step (TUTORIAL_DONE for the finale), or a page of notes. */
export type NotebookPage =
  | { readonly section: 'tutorial'; readonly step: number }
  | {
      readonly section: NotebookSectionKey;
      readonly notes: NotesPage;
      /** On a Styles page, the style it is about. */
      readonly style?: StyleKey;
      /** On a Styles example page, the example's index in that style's `styleNote(key).examples`. */
      readonly example?: number;
      /** On a Wiring page, the part it is about. */
      readonly wiring?: WiringPart;
    };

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
    blurb: 'The year, and what each season allows.',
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
  {
    key: 'scoring',
    title: 'Scoring',
    blurb: 'What each mark in the score looks at.',
    pages: () => notesPages('scoring', scoringPages()),
  },
  {
    key: 'styles',
    title: 'Styles',
    blurb: 'Each style, with good and bad trees.',
    pages: () => stylesPages(),
  },
  {
    key: 'wiring',
    title: 'Wiring',
    blurb: 'Wire on the trunk and on a branch.',
    pages: () => wiringPages(),
  },
];

/** How many lines fit under the title and above the footer line. */
function pageLines(): number {
  const box = NOTEBOOK_PANEL;
  return Math.floor((panelClose(box).y - box.rowSpacing - rowY(box, 0)) / box.rowSpacing);
}

/**
 * The Scoring pages: each criterion's label (a heading), then the forest note's, and its wrapped note,
 * a blank line between criteria, packed onto pages by measured line count.
 */
function scoringPages(): NotesPage[] {
  const capacity = pageLines();
  const groups: { paragraphs: string[]; headings: number[] }[] = [];
  let rows = 0;
  for (const { label, text } of [...scoringNotes(), forestNote()]) {
    const need = 1 + wrapLines(text, NOTEBOOK_WRAP).length;
    const group = groups[groups.length - 1];
    if (group === undefined || rows + 1 + need > capacity) {
      groups.push({ paragraphs: [label, text], headings: [0] });
      rows = need;
    } else {
      group.headings.push(group.paragraphs.length + 1);
      group.paragraphs.push('', label, text);
      rows += 1 + need;
    }
  }
  return groups.map((g, i) => ({
    title: `Scoring (${String(i + 1)} of ${String(groups.length)})`,
    paragraphs: g.paragraphs,
    headings: g.headings,
  }));
}

interface StyleText {
  readonly key: StyleKey;
  readonly note: string;
  readonly examples: readonly {
    readonly kind: string;
    readonly label: string;
    readonly note: string;
  }[];
}

let styleTexts: readonly StyleText[] | undefined;

/** The text of every style note, read once: `styleNotes()` builds its example trees on every call. */
function styleTextsOnce(): readonly StyleText[] {
  styleTexts ??= styleNotes().map((s) => ({
    key: s.key,
    note: s.note,
    examples: s.examples.map((e) => ({ kind: e.kind, label: e.label, note: e.note })),
  }));
  return styleTexts;
}

/** A style's name as a page title has it: 'Formal upright'. */
function styleShortName(key: StyleKey): string {
  const name = getStyle(key).displayName;
  const paren = name.indexOf(' (');
  const short = paren >= 0 ? name.slice(0, paren) : name;
  return short.charAt(0) + short.slice(1).toLowerCase();
}

/** The Styles pages: for each style its note, then one page per example. */
function stylesPages(): NotebookPage[] {
  return styleTextsOnce().flatMap((s): NotebookPage[] => {
    const name = styleShortName(s.key);
    return [
      {
        section: 'styles',
        style: s.key,
        notes: { title: `${name}: the style`, paragraphs: [s.note] },
      },
      ...s.examples.map((e, i): NotebookPage => ({
        section: 'styles',
        style: s.key,
        example: i,
        notes: {
          title: `${name}: ${e.kind}, ${String(i + 1)} of ${String(s.examples.length)}`,
          paragraphs: [e.label, e.note],
          headings: [0],
        },
      })),
    ];
  });
}

interface ExampleText {
  readonly kind: string;
  readonly label: string;
  readonly note: string;
}

let wiringTexts: Readonly<Record<WiringPart, readonly ExampleText[]>> | undefined;

/** The text of every wiring example, read once: `wiringNotes()` builds its trees on every call. */
function wiringTextsOnce(): Readonly<Record<WiringPart, readonly ExampleText[]>> {
  if (wiringTexts === undefined) {
    const notes = wiringNotes();
    const text = (part: WiringPart): ExampleText[] =>
      notes[part].map((e) => ({ kind: e.kind, label: e.label, note: e.note }));
    wiringTexts = { trunk: text('trunk'), branch: text('branch') };
  }
  return wiringTexts;
}

/** Granny's note on each wiring part, before its examples. */
const WIRING_INTRO: Readonly<Record<WiringPart, { title: string; paragraphs: string[] }>> = {
  trunk: {
    title: 'Wiring: the trunk',
    paragraphs: [
      'I wire the trunk to set a bend that stays. Tap the trunk where you want it to bend, and it bends there, the way you chose, for good. Each bend takes one wire from the shelf. The wire does not stay on, but the bend does.',
      'The coil you see on the examples is only my drawing, to show where the wire went.',
    ],
  },
  branch: {
    title: 'Wiring: a branch',
    paragraphs: [
      'I wire a branch to bend it. The coil stays on the branch until I take it off, so you can always see which ones I have wired. Keep the bend small on a thin branch, and it stays healthy.',
      `Leave the wire on ${String(WIRE_SET_DAYS)} days before you take it off, and the bend holds. Take it off sooner and the branch springs partway back.`,
    ],
  },
};

/** The Wiring pages: for each part its note, then one page per example. */
function wiringPages(): NotebookPage[] {
  const texts = wiringTextsOnce();
  return WIRING_PARTS.flatMap((part): NotebookPage[] => {
    const intro = WIRING_INTRO[part];
    const examples = texts[part];
    return [
      { section: 'wiring', wiring: part, notes: intro },
      ...examples.map((e, i): NotebookPage => ({
        section: 'wiring',
        wiring: part,
        example: i,
        notes: {
          title: `Wiring, ${part === 'trunk' ? 'the trunk' : 'a branch'}: ${e.kind}, ${String(i + 1)} of ${String(examples.length)}`,
          paragraphs: [e.label, e.note],
          headings: [0],
        },
      })),
    ];
  });
}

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
    `Repots are ${String(REPOT_COOLDOWN_DAYS)} days apart. Wire, clip and pinch in any season.`,
    dormancyText(),
  ];
}

/** An example group: a style's examples, or a wiring part's. Chips only step within one. */
type ExampleGroup = { readonly style: StyleKey } | { readonly wiring: WiringPart };

/** Whether two example groups are the same group. */
function sameGroup(a: ExampleGroup, b: ExampleGroup | undefined): boolean {
  if (b === undefined) return false;
  return 'style' in a
    ? 'style' in b && a.style === b.style
    : 'wiring' in b && a.wiring === b.wiring;
}

/**
 * The group of examples an example page belongs to (a style's, or a wiring
 * part's: chips only step within it) and its index, undefined on any other page.
 */
function exampleOf(
  page: NotebookPage | undefined,
): { group: ExampleGroup; example: number } | undefined {
  if (page === undefined || !('notes' in page)) return undefined;
  const { example } = page;
  if (example === undefined) return undefined;
  const group: ExampleGroup | undefined =
    page.style !== undefined
      ? { style: page.style }
      : page.wiring !== undefined
        ? { wiring: page.wiring }
        : undefined;
  return group === undefined ? undefined : { group, example };
}

/** The examples of an example group, as the chips list them. */
function groupExamples(group: ExampleGroup | undefined): readonly ExampleText[] {
  if (group === undefined) return [];
  if ('style' in group) {
    const style = group.style;
    return styleTextsOnce().find((s) => s.key === style)?.examples ?? [];
  }
  return wiringTextsOnce()[group.wiring];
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

/** The page `id` (a footer button, a contents row or an example chip) leads to from `page`, undefined for any other id. */
export function notebookAction(state: GameState, page: number, id: string): number | undefined {
  if (id === 'panel-prev') return page - 1;
  if (id === 'panel-next') return page + 1;
  if (id === 'panel-contents') return CONTENTS_PAGE;
  if (id.startsWith(EXAMPLE_ID_PREFIX)) {
    const pages = notebookPages(state.tutorialStep);
    const from = exampleOf(pages[page]);
    const example = Number(id.slice(EXAMPLE_ID_PREFIX.length));
    const target = pages.findIndex((p) => {
      const e = exampleOf(p);
      return e !== undefined && sameGroup(e.group, from?.group) && e.example === example;
    });
    return target < 0 ? undefined : target;
  }
  if (!id.startsWith(SECTION_ID_PREFIX)) return undefined;
  const key = id.slice(SECTION_ID_PREFIX.length);
  return notebookSections(state.tutorialStep).find((s) => s.key === key)?.first;
}

/** What page `page` shows at the top: the indicator, the title, the badge ('' off the tutorial steps) and the section. */
export function notebookHeader(
  state: GameState,
  page: number,
): {
  indicator: string;
  title: string;
  badge: string;
  section: NotebookSectionName;
  style?: StyleKey;
  wiring?: WiringPart;
  example?: number;
} {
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
      ...(current?.style === undefined ? {} : { style: current.style }),
      ...(current?.wiring === undefined ? {} : { wiring: current.wiring }),
      ...(current?.example === undefined ? {} : { example: current.example }),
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
  const shown = exampleOf(current);
  const wrap = shown === undefined ? NOTEBOOK_WRAP : NOTEBOOK_EXAMPLE_WRAP;
  const paragraph = (from: number, text: string, color: string): PanelRow[] =>
    wrapLines(keyProse(text, mode), wrap).map((t, i) => line(from + i, t, color));

  let content: PanelRow[] = [];
  if (page === CONTENTS_PAGE) {
    const sections = notebookSections(state.tutorialStep).map((s) => ({
      ...s,
      text: `${s.title} - page ${String(s.first + 1)}`,
    }));
    const column = Math.max(...sections.map((s) => s.text.length)) + BLURB_GAP;
    sections.forEach((s, i) => {
      content.push({
        text: s.text,
        id: `${SECTION_ID_PREFIX}${s.key}`,
        x: left,
        y: rowY(box, 1 + i),
      });
      if (column + s.blurb.length <= NOTEBOOK_WRAP) {
        content.push(line(1 + i, s.blurb, BLURB_COLOR, left + column * CHAR_PX));
      }
    });
  } else if (current !== undefined && !('step' in current)) {
    let i = 1;
    const { paragraphs, headings = [] } = current.notes;
    for (const [index, text] of paragraphs.entries()) {
      const color = headings.includes(index) ? TITLE_COLOR : FLAVOUR_COLOR;
      const lines = text === '' ? [] : paragraph(i, text, color);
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
  const chips: PanelRow[] = groupExamples(shown?.group).map((e, i) => ({
    text: `${String(i + 1)} ${e.kind}`,
    id: `${EXAMPLE_ID_PREFIX}${String(i)}`,
    x: left + i * CHIP_PITCH,
    y: footer - box.rowSpacing,
    enabled: i !== shown?.example,
  }));
  return {
    key: NOTEBOOK_KEY,
    title: "Granny's Notebook",
    box,
    rows: [
      line(0, header.title, TITLE_COLOR),
      line(0, header.indicator, INDICATOR_COLOR, INDICATOR_X),
      ...content,
      ...chips,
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
