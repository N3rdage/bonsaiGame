import { describe, expect, it } from 'vitest';
import {
  PROPORTION_EXAMPLE_HEIGHT_CM,
  STYLE_NOTE_LABEL,
  forestNote,
  scoringNotes,
  styleNote,
  styleNotes,
  wiringNotes,
} from './grannyNotes';
import {
  BASE_WEIGHT,
  BRANCH_COUNT_BAND,
  FOLIAGE_BAND,
  PROPORTION_BAND,
  STYLE_LABEL_PREFIX,
  STYLE_WEIGHT,
  TAPER_TARGET,
  VERTICAL_SPREAD_TARGET,
  scoreTree,
} from './scoring';
import { FOREST_DOMINANT_RATIO } from './forestScore';
import { FOREST_MIN_GAP_CM } from './pots';
import { STYLE_KEYS, WINDSWEPT_LEAN_BAND, broomCrown } from './styles';
import { rootPathLengthCm } from './rock';
import { createTree, isTwig, trunkBranches, twigsOf } from './tree';
import type { BonsaiTree } from './types';
import { createNewGameState } from './state';

const testState = createNewGameState();

function criterion(tree: BonsaiTree, label: string): number {
  const found = scoreTree(tree, testState).breakdown.find((c) => c.label === label);
  if (found === undefined) throw new Error(`no criterion ${label}`);
  return found.value;
}

function styleCriterion(tree: BonsaiTree): number {
  const found = scoreTree(tree, testState).breakdown.find((c) =>
    c.label.startsWith(STYLE_LABEL_PREFIX),
  );
  if (found === undefined) throw new Error('no style criterion');
  return found.value;
}

describe('scoringNotes', () => {
  it('has a note for every criterion scoreTree emits', () => {
    const tree = createTree('juniper', 'cutting', 0);
    tree.targetStyle = 'slanting';
    const labels = scoreTree(tree, testState).breakdown.map((c) =>
      c.label.startsWith(STYLE_LABEL_PREFIX) ? STYLE_NOTE_LABEL : c.label,
    );
    const noted = scoringNotes().map((n) => n.label);
    expect([...noted].sort()).toEqual([...labels].sort());
  });

  it('puts the exported figures in the text', () => {
    const text = (label: string): string =>
      scoringNotes().find((n) => n.label === label)?.text ?? '';
    expect(text('Trunk taper')).toContain(String(TAPER_TARGET));
    const thick = (ratio: number): string => String(PROPORTION_EXAMPLE_HEIGHT_CM / ratio);
    expect(text('Trunk proportion')).toContain(
      `between ${thick(PROPORTION_BAND.hi)} and ${thick(PROPORTION_BAND.lo)} cm thick`,
    );
    expect(text('Branch count')).toContain(String(BRANCH_COUNT_BAND.lo));
    expect(text('Branch count')).toContain(String(BRANCH_COUNT_BAND.hi));
    expect(text('Vertical spread')).toContain(String(VERTICAL_SPREAD_TARGET));
    expect(text('Foliage')).toContain(String(FOLIAGE_BAND.lo));
    expect(text('Foliage')).toContain(String(FOLIAGE_BAND.hi));
    expect(text(STYLE_NOTE_LABEL)).toContain(String(STYLE_WEIGHT / BASE_WEIGHT));
  });
});

describe('forestNote', () => {
  it('describes the forest figures', () => {
    const { label, text } = forestNote();
    expect(label).toBe('Forests');
    expect(text).toContain('60%');
    expect(text).toContain('40%');
    expect(text).toContain(String(FOREST_DOMINANT_RATIO));
    expect(text).toContain(`${String(FOREST_MIN_GAP_CM)} cm`);
    expect(text).toContain('10% more');
  });
});

describe('style examples', () => {
  it('covers every style with a note, a good and a bad example', () => {
    expect(styleNotes().map((s) => s.key)).toEqual([...STYLE_KEYS]);
    for (const key of STYLE_KEYS) {
      const note = styleNote(key);
      expect(note.note.length).toBeGreaterThan(0);
      expect(note.examples.some((e) => e.kind === 'good')).toBe(true);
      expect(note.examples.some((e) => e.kind === 'bad')).toBe(true);
    }
  });

  it('scores good examples at 0.75 or more and bad ones below 0.4', () => {
    for (const key of STYLE_KEYS) {
      for (const e of styleNote(key).examples) {
        e.tree.targetStyle = key;
        const value =
          e.criterion === undefined ? styleCriterion(e.tree) : criterion(e.tree, e.criterion);
        if (e.kind === 'good') expect(value, `${key}: ${e.label}`).toBeGreaterThanOrEqual(0.75);
        else expect(value, `${key}: ${e.label}`).toBeLessThan(0.4);
      }
    }
  });

  it('totals every good example above every bad one', () => {
    const totals = { good: [] as number[], bad: [] as number[] };
    for (const key of STYLE_KEYS) {
      for (const e of styleNote(key).examples) {
        e.tree.targetStyle = key;
        totals[e.kind].push(scoreTree(e.tree, testState).total);
      }
    }
    expect(Math.min(...totals.good)).toBeGreaterThan(Math.max(...totals.bad));
  });

  it('gives every example at least 5 trunk branches and every good one a count in the sweet spot', () => {
    for (const key of STYLE_KEYS) {
      for (const e of styleNote(key).examples) {
        const count = trunkBranches(e.tree).length;
        expect(count, `${key}: ${e.label}`).toBeGreaterThanOrEqual(5);
        if (e.kind === 'good') {
          expect(count, `${key}: ${e.label}`).toBeGreaterThanOrEqual(BRANCH_COUNT_BAND.lo);
          expect(count, `${key}: ${e.label}`).toBeLessThanOrEqual(BRANCH_COUNT_BAND.hi);
        }
      }
    }
  });

  it('tapers every good example, its branches shorter as they climb', () => {
    for (const key of STYLE_KEYS) {
      for (const e of styleNote(key).examples.filter((x) => x.kind === 'good')) {
        const byHeight = trunkBranches(e.tree).sort((a, b) => a.originY - b.originY);
        const lengths = byHeight.map((b) => b.length);
        expect(lengths, `${key}: ${e.label}`).toEqual([...lengths].sort((a, b) => b - a));
        expect(new Set(lengths).size, `${key}: ${e.label}`).toBeGreaterThan(1);
      }
    }
  });

  it('shows the broom wanting twigs and green up in the crown', () => {
    const examples = styleNote('broom').examples;
    const good = examples.find((e) => e.kind === 'good');
    const low = examples.find((e) => e.label === 'The green sits low');
    if (good === undefined || low === undefined) throw new Error('missing broom example');
    expect(broomCrown(good.tree)).toBe(1);
    expect(trunkBranches(low.tree).some((b) => twigsOf(low.tree, b.id).length > 0)).toBe(true);
    expect(broomCrown(low.tree)).toBeLessThan(0.25);
  });

  it('shows the windswept wanting a lean the way its branches and twigs sweep', () => {
    const examples = styleNote('windswept').examples;
    const good = examples.find((e) => e.kind === 'good');
    const upright = examples.find((e) => e.label === 'Standing up in a gale');
    if (good === undefined || upright === undefined) throw new Error('missing windswept example');
    expect(good.tree.trunk.baseLeanDeg).toBeGreaterThanOrEqual(WINDSWEPT_LEAN_BAND.lo);
    expect(good.tree.trunk.baseLeanDeg).toBeLessThanOrEqual(WINDSWEPT_LEAN_BAND.hi);
    expect(good.tree.branches.some(isTwig)).toBe(true);
    expect(upright.tree.trunk.baseLeanDeg).toBe(0);
    expect(upright.tree.branches).toEqual(good.tree.branches);
    expect(styleNote('windswept').note).toContain(
      `between ${String(WINDSWEPT_LEAN_BAND.lo)} and ${String(WINDSWEPT_LEAN_BAND.hi)} degrees`,
    );
  });

  it("stands every root-over-rock example on a rock with roots, and states the score's figures", () => {
    const { note, examples } = styleNote('root_over_rock');
    for (const e of examples) {
      expect(e.tree.rock, e.label).not.toBeNull();
      expect(e.tree.roots.length, e.label).toBeGreaterThan(0);
    }
    const [good] = examples;
    const rock = good?.tree.rock;
    if (good === undefined || rock === null || rock === undefined)
      throw new Error('missing example');
    for (const root of good.tree.roots) expect(root.exposedCm).toBe(rootPathLengthCm(rock));
    expect(note).toContain('3 to 5 roots');
    expect(note).toContain('between 30% and 70% of the trunk');
  });

  it('builds fresh trees on every call', () => {
    const first = styleNote('slanting').examples[0];
    const second = styleNote('slanting').examples[0];
    expect(first?.tree).not.toBe(second?.tree);
  });
});

describe('wiring examples', () => {
  it('lets a good trunk wire raise the criterion and a bad one lower it', () => {
    for (const e of wiringNotes().trunk) {
      const before = criterion(e.before, e.criterion);
      const after = criterion(e.after, e.criterion);
      if (e.kind === 'good') expect(after).toBeGreaterThan(before);
      else expect(after).toBeLessThan(before);
      expect(e.after.trunk.movement).toHaveLength(e.before.trunk.movement.length + 1);
    }
  });

  it('keeps vitality for a good branch wire and costs it for a bad one', () => {
    for (const e of wiringNotes().branch) {
      const before = criterion(e.before, e.criterion);
      const after = criterion(e.after, e.criterion);
      if (e.kind === 'good') expect(after).toBe(before);
      else expect(after).toBeLessThan(before);
      expect(e.after.wiresApplied).toHaveLength(1);
      expect(criterion(e.after, 'Angular spread')).toBe(criterion(e.before, 'Angular spread'));
      expect(criterion(e.after, 'Vertical spread')).toBe(criterion(e.before, 'Vertical spread'));
    }
  });
});
