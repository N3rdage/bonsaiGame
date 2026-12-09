import { describe, expect, it } from 'vitest';
import { repotTree } from './growth';
import { createNewGameState } from './state';
import {
  CUTTING_TRUNK_HEADING_OFFSET_DEG,
  MAX_SECONDARY_TRUNKS,
  cuttingTrunkCheck,
  plantCuttingAsTrunk,
} from './training';
import { CUTTING_TRUNK_GIRTH_MM, CUTTING_TRUNK_HEIGHT_CM, createTree } from './tree';
import type { BonsaiTree, GameState, SecondaryTrunk, SpeciesKey } from './types';

const SPRING = 120;
const SUMMER = 150;

function fixture(day = SPRING, species: SpeciesKey = 'juniper') {
  const state: GameState = createNewGameState();
  state.day = day;
  state.inventory.pot = 2;
  state.inventory.cutting_juniper = 2;
  const tree: BonsaiTree = createTree(species, 'seed', 99);
  tree.trunk.taper = 0.6;
  return { state, tree };
}

const trunk: SecondaryTrunk = {
  heightCm: 5,
  girthMm: 2,
  taper: 0.7,
  movement: [],
  originCm: 3,
  angleDeg: 90,
};

describe('cuttingTrunkCheck', () => {
  it('is ok for a juniper with room and a cutting', () => {
    const { state, tree } = fixture();
    expect(cuttingTrunkCheck(tree, state)).toBe('ok');
  });

  it('refuses a tree that is not a juniper first', () => {
    const { state, tree } = fixture(SPRING, 'maple');
    expect(cuttingTrunkCheck(tree, state)).toBe('not_juniper');
  });

  it('refuses at MAX_SECONDARY_TRUNKS', () => {
    const { state, tree } = fixture();
    for (let i = 0; i < MAX_SECONDARY_TRUNKS; i++) tree.secondaryTrunks.push({ ...trunk });
    expect(cuttingTrunkCheck(tree, state)).toBe('full');
  });

  it('refuses without a cutting', () => {
    const { state, tree } = fixture();
    state.inventory.cutting_juniper = 0;
    expect(cuttingTrunkCheck(tree, state)).toBe('no_cutting');
  });
});

describe('plantCuttingAsTrunk', () => {
  it('plants a fresh-cutting trunk at the soil, opposite the main heading, and uses the cutting', () => {
    const { state, tree } = fixture();
    tree.trunk.baseAngleDeg = 270;
    const rev = tree.revision;
    expect(plantCuttingAsTrunk(tree, state)).toBe('ok');
    expect(state.inventory.cutting_juniper).toBe(1);
    expect(tree.secondaryTrunks).toEqual([
      {
        heightCm: 8,
        girthMm: 4,
        taper: 0.6,
        movement: [],
        originCm: 0,
        angleDeg: 270 + CUTTING_TRUNK_HEADING_OFFSET_DEG - 360,
      },
    ]);
    expect(tree.revision).toBe(rev + 1);
    expect(CUTTING_TRUNK_HEIGHT_CM).toBe(createTree('juniper', 'cutting', 1).trunk.heightCm);
    expect(CUTTING_TRUNK_GIRTH_MM).toBe(createTree('juniper', 'cutting', 1).trunk.girthMm);
  });
});

describe('repotTree with a cutting as a trunk', () => {
  it('repots, consumes the pot and exactly one cutting, and adds the trunk', () => {
    const { state, tree } = fixture();
    expect(repotTree(tree, state, 0, 0, 'round', 0, 0, true)).toBe(true);
    expect(state.inventory.pot).toBe(1);
    expect(state.inventory.cutting_juniper).toBe(1);
    expect(tree.secondaryTrunks).toHaveLength(1);
    expect(tree.secondaryTrunks[0]?.originCm).toBe(0);
    expect(tree.secondaryTrunks[0]?.angleDeg).toBe(CUTTING_TRUNK_HEADING_OFFSET_DEG);
  });

  it('plants the trunk opposite the heading the repot sets', () => {
    const { state, tree } = fixture();
    expect(repotTree(tree, state, 0, 0, 'round', 15, 90, true)).toBe(true);
    expect(tree.secondaryTrunks[0]?.angleDeg).toBe(270);
  });

  it('leaves the cutting alone when it is not asked for', () => {
    const { state, tree } = fixture();
    expect(repotTree(tree, state, 0)).toBe(true);
    expect(state.inventory.cutting_juniper).toBe(2);
    expect(tree.secondaryTrunks).toEqual([]);
  });

  const refusals: [string, (s: GameState, t: BonsaiTree) => void][] = [
    ['outside spring', (s) => void (s.day = SUMMER)],
    ['for a tree that is not a juniper', (_, t) => void (t.speciesKey = 'maple')],
    [
      'at MAX_SECONDARY_TRUNKS',
      (_, t) => {
        for (let i = 0; i < MAX_SECONDARY_TRUNKS; i++) t.secondaryTrunks.push({ ...trunk });
      },
    ],
    ['with no cutting', (s) => void (s.inventory.cutting_juniper = 0)],
  ];
  it.each(refusals)('refuses %s, changing and consuming nothing', (_name, spoil) => {
    const { state, tree } = fixture();
    state.inventory.soil_premium = 1;
    spoil(state, tree);
    const inventory = { ...state.inventory };
    const before = structuredClone(tree);
    expect(repotTree(tree, state, 0, 1, 'cascade', 30, 90, true)).toBe(false);
    expect(state.inventory).toEqual(inventory);
    expect(tree).toEqual(before);
  });
});
