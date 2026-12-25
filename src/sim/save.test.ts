import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MAX_SAVE_BRANCHES,
  MAX_SAVE_HISTORY,
  MAX_SAVE_KEY_LENGTH,
  MAX_SAVE_PLACED,
  MAX_SAVE_POTS,
  MAX_SAVE_ROOTS,
  MAX_SAVE_STYLE_TAGS,
  MAX_SAVE_TREES,
  MAX_SAVE_TRUNK_MOVEMENTS,
  MemorySaveStorage,
  SAVE_SLOT_COUNT,
  SAVE_VERSION,
  camelizeKeys,
  deserializeSave,
  formatSaveTimestamp,
  importPrototypeSave,
  loadGame,
  mostRecentSaveSlot,
  saveGame,
  saveSlotMetadata,
  serializeState,
} from './save';
import {
  MAX_NATURAL_BRANCHES,
  MAX_TWIGS_PER_BRANCH,
  MAX_TWIG_ORDER,
  TWIG_ORDER_RULES,
  spawnTwig,
} from './growth';
import { plantOverRock } from './rock';
import { scoreTree } from './scoring';
import { START_ROOM, createNewGameState } from './state';
import { addTree, markRepotted, ownPot, potOf, setPot } from './pots';
import {
  MAX_TREE_NAME_LENGTH,
  addBranch,
  branchOrder,
  createTree,
  foliageDensity,
  setLocation,
} from './tree';
import { MAX_DEAD_BRANCHES, MAX_SECONDARY_TRUNKS } from './training';
import type { BonsaiTree, Branch, GameState, SecondaryTrunk } from './types';

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('expected a value');
  return v;
}

function fixture(name: string): string {
  return readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');
}

const DAY14 = fixture('prototype-save-v1-day14.json');
const DAY730 = fixture('prototype-save-v1-day730.json');
const NOW = new Date(2026, 0, 2, 3, 4);

/** `state` as a version-12 file: no pots, each tree carrying its own pot's fields. */
function v12File(state: GameState): Record<string, unknown> {
  const file = JSON.parse(serializeState(state, NOW)) as Record<string, unknown>;
  delete file.pots;
  delete file.nextPotId;
  const trees = state.trees.map((t) => {
    const pot = potOf(state, t);
    const saved: Record<string, unknown> = { ...structuredClone(t), location: pot.location };
    delete saved.potId;
    delete saved.potPosCm;
    const { tier, shape, soil, lastRepotDay } = pot;
    return { ...saved, potTier: tier, potShape: shape, soilTier: soil, lastRepotDay };
  });
  return { ...file, version: 12, trees };
}

function expectIntegerIds(state: GameState): void {
  expect(Number.isInteger(state.day)).toBe(true);
  expect(Number.isInteger(state.nextTreeId)).toBe(true);
  for (const t of state.trees) {
    expect(Number.isInteger(t.id)).toBe(true);
    expect(Number.isInteger(t.ageDays)).toBe(true);
    for (const b of t.branches) {
      expect(Number.isInteger(b.id)).toBe(true);
      expect(Number.isInteger(b.parentId)).toBe(true);
    }
    for (const w of t.wiresApplied) {
      expect(Number.isInteger(w.branchId)).toBe(true);
      expect(Number.isInteger(w.appliedDay)).toBe(true);
    }
  }
}

describe('constants', () => {
  it('match the spec', () => {
    expect(SAVE_VERSION).toBe(18);
    expect(SAVE_SLOT_COUNT).toBe(3);
  });
});

describe('formatSaveTimestamp', () => {
  it('zero-pads every field', () => {
    expect(formatSaveTimestamp(new Date(2026, 0, 2, 3, 4))).toBe('2026-01-02 03:04');
    expect(formatSaveTimestamp(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31 23:59');
  });
});

describe('v18 round trip', () => {
  it('is deep-equal and does not alias the original', () => {
    const state = createNewGameState();
    must(state.trees[0]).trunk.movement.push({ y: 5, angleDeg: 90 });
    const text = serializeState(state, NOW, 7);
    expect(JSON.parse(text)).toMatchObject({
      version: 18,
      savedAt: '2026-01-02 03:04',
      savedAtUtc: NOW.toISOString(),
      revision: 7,
      timeOfDayS: 0,
      room: 'shed',
      seasonTipShown: false,
      gardenRockFound: false,
      placed: [],
      nextPlacedId: 0,
    });
    const loaded = deserializeSave(text);
    expect(loaded).toEqual(state);
    expect(loaded.trees).not.toBe(state.trees);
    expect(loaded.trees[0]).not.toBe(state.trees[0]);
    expect(loaded.inventory).not.toBe(state.inventory);
    must(must(loaded.trees[0]).branches[0]).length = 999;
    expect(must(must(state.trees[0]).branches[0]).length).not.toBe(999);
  });

  it('round-trips through saveGame/loadGame', () => {
    const storage = new MemorySaveStorage();
    const state = createNewGameState();
    expect(loadGame(storage, 2)).toBeUndefined();
    saveGame(storage, state, 2, NOW);
    expect(loadGame(storage, 2)).toEqual(state);
    storage.remove(2);
    expect(loadGame(storage, 2)).toBeUndefined();
  });

  it('never writes paused and always loads unpaused', () => {
    const state = createNewGameState();
    expect(state.paused).toBe(false);
    state.paused = true;
    const text = serializeState(state, NOW);
    expect(JSON.parse(text)).not.toHaveProperty('paused');
    const loaded = deserializeSave(text);
    expect(loaded.paused).toBe(false);
    expect(loaded).toEqual({ ...state, paused: false });
  });

  it('tolerates a trailing NUL byte', () => {
    const state = createNewGameState();
    expect(deserializeSave(serializeState(state, NOW) + '\0')).toEqual(state);
  });

  it('keeps the time of day', () => {
    const state = createNewGameState();
    state.timeOfDayS = 712.25;
    const text = serializeState(state, NOW);
    expect(JSON.parse(text)).toMatchObject({ timeOfDayS: 712.25 });
    expect(deserializeSave(text)).toEqual(state);
  });

  it('keeps twigs on their parent branch, at their place along it', () => {
    const state = createNewGameState();
    const tree = must(state.trees[0]);
    addBranch(tree, 0, 1.75, 75, 1.4);
    const loaded = deserializeSave(serializeState(state, NOW));
    expect(loaded).toEqual(state);
    expect(must(loaded.trees[0]).branches.at(-1)).toMatchObject({
      parentId: 0,
      originY: 1.75,
      angle: 75,
    });
  });

  it('keeps the pinch records that time each branch cooldown', () => {
    const state = createNewGameState();
    const tree = must(state.trees[0]);
    tree.pinchesHistory.push({ branchId: 1, day: 4 });
    const loaded = deserializeSave(serializeState(state, NOW));
    expect(loaded).toEqual(state);
    expect(must(loaded.trees[0]).pinchesHistory).toEqual([{ branchId: 1, day: 4 }]);
  });

  it('loads a tree saved without pinch records with none, so every branch can be pinched', () => {
    const file = v12File(createNewGameState()) as {
      trees: Record<string, unknown>[];
    };
    for (const t of file.trees) delete t.pinchesHistory;
    const loaded = deserializeSave(JSON.stringify(file));
    expect(loaded.trees.map((t) => t.pinchesHistory)).toEqual(file.trees.map(() => []));
  });

  it('keeps seasonTipShown once the tip has fired', () => {
    const state = createNewGameState();
    state.seasonTipShown = true;
    expect(deserializeSave(serializeState(state, NOW)).seasonTipShown).toBe(true);
  });

  it('keeps the placed furniture and the next id', () => {
    const state = createNewGameState();
    state.placed = [
      { id: 0, kind: 'pedestal', room: 'greenhouse', x: 160, y: 80 },
      { id: 2, kind: 'floor_shelf', room: 'greenhouse', x: 192, y: 160 },
    ];
    state.nextPlacedId = 3;
    setLocation(state, must(state.trees[0]), 'displayed:placed_2_2');
    const loaded = deserializeSave(serializeState(state, NOW));
    expect(loaded).toEqual(state);
    expect(loaded.placed[0]).not.toBe(state.placed[0]);
  });

  it('coerces placed items and refuses an unknown kind', () => {
    const file = v12File(createNewGameState());
    const item = { id: 1.0, kind: 'pedestal', room: 'greenhouse', x: '176', y: 96.0 };
    const loaded = deserializeSave(JSON.stringify({ ...file, placed: [item], nextPlacedId: 2.0 }));
    expect(loaded.placed).toEqual([{ id: 1, kind: 'pedestal', room: 'greenhouse', x: 176, y: 96 }]);
    expect(loaded.nextPlacedId).toBe(2);
    const bad = JSON.stringify({ ...file, placed: [{ ...item, kind: 'throne' }] });
    expect(() => deserializeSave(bad)).toThrow(/throne/);
  });

  it('refuses a duplicate placed id and keeps nextPlacedId above every id', () => {
    const file = v12File(createNewGameState());
    const at = (id: number) => ({
      id,
      kind: 'pedestal',
      room: 'greenhouse',
      x: 160 + id * 16,
      y: 80,
    });
    const dup = JSON.stringify({ ...file, placed: [at(1), at(1)], nextPlacedId: 2 });
    expect(() => deserializeSave(dup)).toThrow('Save v12: duplicate placed id 1');
    const dupV6 = JSON.stringify({ ...file, version: 6, placed: [at(1), at(1)], nextPlacedId: 2 });
    expect(() => deserializeSave(dupV6)).toThrow('Save v6: duplicate placed id 1');
    const dupV5 = JSON.stringify({ ...file, version: 5, placed: [at(1), at(1)], nextPlacedId: 2 });
    expect(() => deserializeSave(dupV5)).toThrow('Save v5: duplicate placed id 1');
    const load = (nextPlacedId: number) =>
      deserializeSave(JSON.stringify({ ...file, placed: [at(0), at(4)], nextPlacedId }));
    expect(load(2).nextPlacedId).toBe(5);
    expect(load(9).nextPlacedId).toBe(9);
  });
});

describe('v5 -> v6 migration', () => {
  const V5 = fixture('save-v5-greenhouse-22x10.json');
  const raw = JSON.parse(V5) as { inventory: Record<string, number>; nextPlacedId: number };

  it('keeps the greenhouse items still on the 10x7 floor where they were', () => {
    const loaded = deserializeSave(V5);
    expect(loaded.placed).toEqual([
      { id: 0, kind: 'pedestal', room: 'greenhouse', x: 192, y: 96 },
      { id: 3, kind: 'floor_shelf', room: 'greenhouse', x: 224, y: 128 },
    ]);
    expect(loaded.nextPlacedId).toBe(raw.nextPlacedId);
  });

  it('returns the straddling shelf and the outside pedestal to stock', () => {
    const loaded = deserializeSave(V5);
    expect([raw.inventory.pedestal, raw.inventory.floor_shelf]).toEqual([0, 1]);
    expect([loaded.inventory.pedestal, loaded.inventory.floor_shelf]).toEqual([1, 2]);
  });

  it('puts the trees from the removed items down on the greenhouse floor, the rest as they were', () => {
    const loaded = deserializeSave(V5);
    expect(loaded.trees.map((t) => [t.id, potOf(loaded, t).location])).toEqual([
      [0, 'shed'],
      [1, 'greenhouse'],
      [2, 'greenhouse'],
      [3, 'displayed:placed_0'],
    ]);
  });

  it('writes version 18 and then round-trips unchanged', () => {
    const loaded = deserializeSave(V5);
    const text = serializeState(loaded, NOW);
    expect(JSON.parse(text)).toMatchObject({ version: 18 });
    expect(deserializeSave(text)).toEqual(loaded);
  });

  it('moves nothing in a version-6 save, however it is laid out', () => {
    const v6 = JSON.stringify({ ...(JSON.parse(V5) as object), version: 6 });
    const loaded = deserializeSave(v6);
    expect(loaded.placed.map((p) => p.id)).toEqual([0, 1, 2, 3]);
    expect(loaded.inventory.pedestal).toBe(0);
    expect(loaded.trees.map((t) => potOf(loaded, t).location)).toEqual([
      'shed',
      'displayed:placed_2',
      'displayed:placed_1_2',
      'displayed:placed_0',
    ]);
  });

  it("leaves another room's items and a v5 save with everything on the floor alone", () => {
    const state = createNewGameState();
    state.placed = [
      { id: 0, kind: 'pedestal', room: 'lounge', x: 400, y: 96 },
      { id: 1, kind: 'floor_shelf', room: 'greenhouse', x: 288, y: 176 },
    ];
    state.nextPlacedId = 2;
    setLocation(state, must(state.trees[0]), 'displayed:placed_0');
    const v5 = JSON.stringify({
      ...(v12File(state) as object),
      version: 5,
    });
    expect(deserializeSave(v5)).toEqual(state);
  });
});

/**
 * A save of `version` whose trees stand at `locations`, otherwise a new game's;
 * before 5, without the placed furniture or the furniture inventory keys.
 */
function savedWith(version: number, ...locations: string[]): string {
  const state = createNewGameState();
  const starter = must(state.trees[0]);
  state.trees = [];
  state.pots = [];
  locations.forEach((location, id) => {
    addTree(state, { ...structuredClone(starter), id }, location);
  });
  state.nextTreeId = locations.length;
  const file = v12File(state);
  if (version < 8) delete file.room;
  if (version < 7) delete file.timeOfDayS;
  if (version < 5) {
    delete file.placed;
    delete file.nextPlacedId;
    const inventory = file.inventory as Record<string, unknown>;
    delete inventory.pedestal;
    delete inventory.floor_shelf;
  }
  return JSON.stringify({ ...file, version });
}

describe('v4 -> v5 (and v6) migration', () => {
  it('loads a version-4 save with no placed furniture and no free pedestal', () => {
    const text = savedWith(4, 'shed', 'displayed:lounge_mantel');
    expect(JSON.parse(text)).not.toHaveProperty('placed');
    expect(JSON.parse(text)).not.toHaveProperty('inventory.pedestal');
    expect(createNewGameState().inventory.pedestal).toBe(1);
    const loaded = deserializeSave(text);
    expect(loaded.placed).toEqual([]);
    expect(loaded.nextPlacedId).toBe(0);
    expect([loaded.inventory.pedestal, loaded.inventory.floor_shelf]).toEqual([0, 0]);
    expect(locationsOf(loaded)).toEqual(['shed', 'displayed:lounge_mantel']);
  });

  it('loads every older version and the prototype saves with no placed furniture', () => {
    for (const text of [savedWith(2), savedWith(3), DAY14, DAY730]) {
      const loaded = deserializeSave(text);
      expect([loaded.placed, loaded.nextPlacedId]).toEqual([[], 0]);
      expect([loaded.inventory.pedestal, loaded.inventory.floor_shelf]).toEqual([0, 0]);
    }
  });
});

const locationsOf = (state: GameState): string[] =>
  state.trees.map((t) => potOf(state, t).location);

describe('v3 -> v4 migration', () => {
  it('moves the shed pedestals to the lounge and renames the house display keys', () => {
    const loaded = deserializeSave(
      savedWith(3, 'shed', 'displayed:shed_main', 'displayed:study_window', 'inventory'),
    );
    expect(locationsOf(loaded)).toEqual([
      'shed',
      'displayed:lounge_mantel',
      'displayed:study_bookshelf',
      'inventory',
    ]);
  });

  it('maps every old key through one table', () => {
    const old = ['lounge_main', 'lounge_window', 'study_main', 'study_window'];
    expect(locationsOf(deserializeSave(savedWith(3, ...old.map((k) => `displayed:${k}`))))).toEqual(
      [
        'displayed:lounge_mantel',
        'displayed:lounge_side_table',
        'displayed:study_desk',
        'displayed:study_bookshelf',
      ],
    );
    expect(
      locationsOf(deserializeSave(savedWith(3, 'displayed:shed_window', 'displayed:garden_1'))),
    ).toEqual(['displayed:lounge_side_table', 'displayed:garden_1']);
  });

  it("keeps a lounge tree on its spot and puts the shed's down on the shed floor", () => {
    const loaded = deserializeSave(
      savedWith(3, 'displayed:shed_main', 'displayed:lounge_main', 'displayed:shed_window'),
    );
    expect(locationsOf(loaded)).toEqual([
      'shed',
      'displayed:lounge_mantel',
      'displayed:lounge_side_table',
    ]);
  });

  it('migrates a version-2 save too', () => {
    expect(locationsOf(deserializeSave(savedWith(2, 'displayed:shed_main')))).toEqual([
      'displayed:lounge_mantel',
    ]);
  });

  it('round-trips a version-4 save with every final key as written', () => {
    const final = ['lounge_mantel', 'lounge_side_table', 'study_desk', 'study_bookshelf'];
    const text = savedWith(4, 'shed', ...final.map((k) => `displayed:${k}`));
    const loaded = deserializeSave(text);
    expect(locationsOf(loaded)).toEqual(['shed', ...final.map((k) => `displayed:${k}`)]);
    const file = JSON.parse(text) as Record<string, unknown>;
    expect(v12File(loaded)).toEqual({
      ...file,
      inventory: { ...(file.inventory as object), pedestal: 0, floor_shelf: 0 },
      version: 12,
      timeOfDayS: 0,
      room: 'shed',
      placed: [],
      nextPlacedId: 0,
    });
  });

  it('leaves the old keys alone in a version-4 save', () => {
    expect(locationsOf(deserializeSave(savedWith(4, 'displayed:shed_main')))).toEqual([
      'displayed:shed_main',
    ]);
  });
});

describe('v6 -> v7 migration', () => {
  it.each([2, 3, 4, 5, 6])('wakes a version-%d save at morning', (version) => {
    const text = savedWith(version, 'shed');
    expect(JSON.parse(text)).not.toHaveProperty('timeOfDayS');
    expect(deserializeSave(text).timeOfDayS).toBe(0);
    // A stray time of day in a save from before version 7 predates the field.
    const stray = { ...(JSON.parse(text) as object), timeOfDayS: 500 };
    expect(deserializeSave(JSON.stringify(stray)).timeOfDayS).toBe(0);
  });

  it('wakes imported prototype saves at morning', () => {
    expect(deserializeSave(DAY14).timeOfDayS).toBe(0);
    expect(deserializeSave(DAY730).timeOfDayS).toBe(0);
  });

  it('reads the edges of the day and a numeric string as written', () => {
    const file = v12File(createNewGameState());
    const load = (timeOfDayS: unknown) =>
      deserializeSave(JSON.stringify({ ...file, timeOfDayS })).timeOfDayS;
    expect(load(0)).toBe(0);
    expect(load(899.5)).toBe(899.5);
    expect(load('450')).toBe(450);
  });

  it.each([-1, -0.001, 900, 1e9, 'dusk', null, {}])(
    'loads a time of day of %j as morning',
    (timeOfDayS) => {
      const file = v12File(createNewGameState());
      const loaded = deserializeSave(JSON.stringify({ ...file, timeOfDayS }));
      expect(loaded.timeOfDayS).toBe(0);
    },
  );

  it('loads a version-7 save without the field at morning', () => {
    const rest = JSON.parse(savedWith(7, 'shed')) as Record<string, unknown>;
    delete rest.timeOfDayS;
    expect(deserializeSave(JSON.stringify(rest)).timeOfDayS).toBe(0);
  });
});

describe('v7 -> v8 migration', () => {
  it.each([2, 3, 4, 5, 6, 7])('loads a version-%d save in the shed', (version) => {
    const text = savedWith(version, 'shed');
    expect(JSON.parse(text)).not.toHaveProperty('room');
    expect(deserializeSave(text).room).toBe(START_ROOM);
    // A stray room in a save from before version 8 predates the field.
    const stray = { ...(JSON.parse(text) as object), room: 'bedroom' };
    expect(deserializeSave(JSON.stringify(stray)).room).toBe(START_ROOM);
  });

  it('loads imported prototype saves in the shed', () => {
    expect(START_ROOM).toBe('shed');
    expect(deserializeSave(DAY14).room).toBe(START_ROOM);
    expect(deserializeSave(DAY730).room).toBe(START_ROOM);
  });

  it('starts a new game in the shed', () => {
    expect(createNewGameState().room).toBe(START_ROOM);
  });

  it('keeps the bedroom through a round trip', () => {
    const state = createNewGameState();
    state.room = 'bedroom';
    const text = serializeState(state, NOW);
    expect(JSON.parse(text)).toMatchObject({ version: 18, room: 'bedroom' });
    expect(deserializeSave(text)).toEqual(state);
  });

  it('keeps a room key at the key cap', () => {
    const file = v12File(createNewGameState());
    const room = 'r'.repeat(MAX_SAVE_KEY_LENGTH);
    expect(deserializeSave(JSON.stringify({ ...file, room })).room).toBe(room);
  });

  it.each(['', 'r'.repeat(MAX_SAVE_KEY_LENGTH + 1), 7, null, true, {}, ['bedroom']])(
    'loads a room of %j in the shed',
    (room) => {
      const file = v12File(createNewGameState());
      expect(deserializeSave(JSON.stringify({ ...file, room })).room).toBe(START_ROOM);
    },
  );

  it('loads a version-8 save without the field in the shed', () => {
    const rest = v12File(createNewGameState());
    delete rest.room;
    expect(deserializeSave(JSON.stringify(rest)).room).toBe(START_ROOM);
  });
});

describe('v8 -> v9 migration', () => {
  /** A save of a tree in a slab pot, repotted once into it, at `version`. */
  function slabSave(version: number, potShape: unknown = 'slab'): string {
    const state = createNewGameState();
    const tree = must(state.trees[0]);
    ownPot(state, tree).shape = 'slab';
    tree.repotsHistory.push({ day: 5, toTier: 1, toShape: 'slab', soilTier: 0 });
    const file = v12File(state) as { trees: Record<string, unknown>[] };
    const saved = must(file.trees[0]);
    saved.potShape = potShape;
    saved.repotsHistory = [{ day: 5, toTier: 1, toShape: potShape, soilTier: 0 }];
    return JSON.stringify({ ...file, version });
  }
  const shapes = (state: GameState) =>
    state.trees.flatMap((t) => [potOf(state, t).shape, ...t.repotsHistory.map((r) => r.toShape)]);

  it('keeps every shape through a round trip', () => {
    for (const shape of ['round', 'oval', 'cascade', 'slab'] as const) {
      const loaded = deserializeSave(slabSave(9, shape));
      expect(shapes(loaded)).toEqual([shape, shape]);
      expect(deserializeSave(serializeState(loaded, NOW))).toEqual(loaded);
    }
  });

  it.each([2, 3, 4, 5, 6, 7, 8])('reads every pot of a version-%d save as round', (version) => {
    expect(shapes(deserializeSave(slabSave(version)))).toEqual(['round', 'round']);
  });

  it('imports prototype saves with round pots', () => {
    for (const save of [DAY14, DAY730]) {
      expect(new Set(shapes(deserializeSave(save)))).toEqual(new Set(['round']));
    }
  });

  it.each(['square', '', 7, null, {}, ['slab']])('reads a shape of %j as round', (shape) => {
    expect(shapes(deserializeSave(slabSave(9, shape)))).toEqual(['round', 'round']);
  });

  it('reads a version-9 tree or repot record without the field as round', () => {
    const file = JSON.parse(slabSave(9)) as { trees: Record<string, unknown>[] };
    const saved = must(file.trees[0]);
    delete saved.potShape;
    saved.repotsHistory = [{ day: 5, toTier: 1, soilTier: 0 }];
    expect(shapes(deserializeSave(JSON.stringify(file)))).toEqual(['round', 'round']);
  });
});

describe('v9 -> v10 migration', () => {
  /** A save of a tree planted at `lean` toward `heading`, at `version`. */
  function leanSave(version: number, lean: unknown = 30, heading: unknown = 135): string {
    const file = v12File(createNewGameState()) as {
      trees: { trunk: Record<string, unknown> }[];
    };
    const trunk = must(file.trees[0]).trunk;
    trunk.baseLeanDeg = lean;
    trunk.baseAngleDeg = heading;
    return JSON.stringify({ ...file, version });
  }
  const leanOf = (state: GameState) => {
    const { baseLeanDeg, baseAngleDeg } = must(state.trees[0]).trunk;
    return [baseLeanDeg, baseAngleDeg];
  };

  it('keeps the lean through a round trip', () => {
    const state = createNewGameState();
    Object.assign(must(state.trees[0]).trunk, { baseLeanDeg: 45, baseAngleDeg: 270 });
    const loaded = deserializeSave(serializeState(state, NOW));
    expect(leanOf(loaded)).toEqual([45, 270]);
    expect(loaded).toEqual(state);
    expect(leanOf(deserializeSave(leanSave(10)))).toEqual([30, 135]);
  });

  it.each([2, 3, 4, 5, 6, 7, 8, 9])('reads every trunk of a version-%d save as upright', (v) => {
    expect(leanOf(deserializeSave(leanSave(v)))).toEqual([0, 0]);
  });

  it('imports prototype saves upright', () => {
    for (const save of [DAY14, DAY730]) {
      for (const tree of deserializeSave(save).trees) {
        expect([tree.trunk.baseLeanDeg, tree.trunk.baseAngleDeg]).toEqual([0, 0]);
      }
    }
  });

  it.each([
    [null, null, 0, 0],
    ['abc', {}, 0, 0],
    [90, 720, 45, 0],
    [-15, -45, 0, 315],
    [15, 405, 15, 45],
  ])('reads a lean of %j toward %j as %j toward %j', (lean, heading, wantLean, wantHeading) => {
    expect(leanOf(deserializeSave(leanSave(10, lean, heading)))).toEqual([wantLean, wantHeading]);
  });

  it('reads a version-10 trunk without the fields as upright', () => {
    const file = JSON.parse(leanSave(10)) as { trees: { trunk: Record<string, unknown> }[] };
    const trunk = must(file.trees[0]).trunk;
    delete trunk.baseLeanDeg;
    delete trunk.baseAngleDeg;
    expect(leanOf(deserializeSave(JSON.stringify(file)))).toEqual([0, 0]);
  });
});

describe('v10 -> v11 migration', () => {
  /** A save whose first branch carries `dead`, at `version`. */
  function jinSave(version: number, dead: unknown = true): string {
    const file = v12File(createNewGameState()) as {
      trees: { branches: Record<string, unknown>[] }[];
    };
    must(must(file.trees[0]).branches[0]).dead = dead;
    return JSON.stringify({ ...file, version });
  }
  const deadOf = (state: GameState) => must(state.trees[0]).branches.map((b) => b.dead);

  it('keeps dead wood through a round trip', () => {
    const state = createNewGameState();
    must(must(state.trees[0]).branches[1]).dead = true;
    const text = serializeState(state, NOW);
    expect(JSON.parse(text)).toMatchObject({ version: 18 });
    const loaded = deserializeSave(text);
    expect(deadOf(loaded)).toEqual([false, true, false, false]);
    expect(loaded).toEqual(state);
    expect(deadOf(deserializeSave(jinSave(11)))).toEqual([true, false, false, false]);
  });

  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])('reads every branch of a version-%d save as live', (v) => {
    expect(deadOf(deserializeSave(jinSave(v)))).toEqual([false, false, false, false]);
  });

  it('imports prototype saves with every branch live', () => {
    for (const save of [DAY14, DAY730]) {
      for (const tree of deserializeSave(save).trees) {
        expect(tree.branches.every((b) => !b.dead)).toBe(true);
      }
    }
  });

  it.each([1, 'true', null, {}, [true]])('reads a dead of %j as live', (dead) => {
    expect(deadOf(deserializeSave(jinSave(11, dead)))).toEqual([false, false, false, false]);
  });

  it('reads a version-11 branch without the field as live', () => {
    const file = JSON.parse(jinSave(11)) as { trees: { branches: Record<string, unknown>[] }[] };
    delete must(must(file.trees[0]).branches[0]).dead;
    expect(deadOf(deserializeSave(JSON.stringify(file)))).toEqual([false, false, false, false]);
  });
});

describe('v11 -> v12 migration', () => {
  const SECOND: SecondaryTrunk = {
    heightCm: 12,
    girthMm: 8,
    taper: 0.6,
    movement: [{ y: 4, angleDeg: 45 }],
    originCm: 3,
    angleDeg: 200,
  };
  interface SavedTree {
    secondaryTrunks?: unknown;
    branches: Record<string, unknown>[];
  }
  /** A save of Granny's juniper with `secondaryTrunks` and the branches' `trunkId`s, at `version`. */
  function trunksSave(version: number, secondaryTrunks: unknown, trunkIds: unknown[]): string {
    const file = v12File(createNewGameState()) as { trees: SavedTree[] };
    const tree = must(file.trees[0]);
    tree.secondaryTrunks = secondaryTrunks;
    tree.branches.forEach((b, i) => (b.trunkId = trunkIds[i]));
    return JSON.stringify({ ...file, version });
  }
  const trunksOf = (state: GameState) => must(state.trees[0]).secondaryTrunks;
  const trunkIdsOf = (state: GameState) => must(state.trees[0]).branches.map((b) => b.trunkId);

  it('keeps the secondary trunks and the branches on them through a round trip', () => {
    const state = createNewGameState();
    const tree = must(state.trees[0]);
    tree.secondaryTrunks.push(SECOND, { ...SECOND, angleDeg: 20, movement: [] });
    must(tree.branches[2]).trunkId = 1;
    addBranch(tree, 2, 3, 90, 1.5);
    const text = serializeState(state, NOW);
    expect(JSON.parse(text)).toMatchObject({ version: 18 });
    const loaded = deserializeSave(text);
    expect(loaded).toEqual(state);
    expect(trunkIdsOf(loaded)).toEqual([-1, -1, 1, -1, 1]);
  });

  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10, 11])(
    'reads a version-%d save with the main trunk alone',
    (v) => {
      const loaded = deserializeSave(trunksSave(v, [SECOND], [0, 0, 0, 0]));
      expect(trunksOf(loaded)).toEqual([]);
      expect(trunkIdsOf(loaded)).toEqual([-1, -1, -1, -1]);
    },
  );

  it('imports prototype saves with the main trunk alone, whatever they carry', () => {
    for (const save of [DAY14, DAY730]) {
      const raw = JSON.parse(save) as { trees: Record<string, unknown>[] };
      for (const t of raw.trees) {
        t.secondary_trunks = [{ height_cm: 5 }];
        for (const b of t.branches as Record<string, unknown>[]) b.trunk_id = 0;
      }
      for (const tree of importPrototypeSave(raw).trees) {
        expect(tree.secondaryTrunks).toEqual([]);
        expect(tree.branches.every((b) => b.trunkId === -1)).toBe(true);
      }
      expect(deserializeSave(save).trees.every((t) => t.secondaryTrunks.length === 0)).toBe(true);
    }
  });

  it('coerces a secondary trunk as the main trunk is coerced', () => {
    const junk = {
      heightCm: 'tall',
      girthMm: null,
      taper: '0.4',
      movement: [{ y: '2', angleDeg: 'left' }],
      originCm: 999,
      angleDeg: -90,
    };
    const loaded = deserializeSave(trunksSave(12, [junk, { originCm: -5, angleDeg: 725 }], []));
    const fresh = createTree('juniper', 'seed', 0).trunk;
    expect(trunksOf(loaded)).toEqual([
      {
        heightCm: fresh.heightCm,
        girthMm: fresh.girthMm,
        taper: 0.4,
        movement: [{ y: 2, angleDeg: 0 }],
        originCm: 25,
        angleDeg: 270,
      },
      {
        heightCm: fresh.heightCm,
        girthMm: fresh.girthMm,
        taper: fresh.taper,
        movement: [],
        originCm: 0,
        angleDeg: 5,
      },
    ]);
  });

  it('reads a trunkId that names no trunk as the main trunk', () => {
    const loaded = deserializeSave(trunksSave(12, [SECOND], [0, 1, 'x', 0.5]));
    expect(trunkIdsOf(loaded)).toEqual([0, -1, -1, -1]);
  });

  it("gives a twig its parent's trunk, whatever it carries", () => {
    const state = createNewGameState();
    const tree = must(state.trees[0]);
    tree.secondaryTrunks.push(SECOND);
    addBranch(tree, 0, 3, 90, 1.5);
    addBranch(tree, 4, 1, 90, 1);
    const file = v12File(state) as { trees: SavedTree[] };
    const ids = [0, -1, -1, -1, -1, -1];
    must(file.trees[0]).branches.forEach((b, i) => (b.trunkId = ids[i]));
    expect(trunkIdsOf(deserializeSave(JSON.stringify(file)))).toEqual([0, -1, -1, -1, 0, 0]);
  });

  it('loads MAX_SECONDARY_TRUNKS secondaries and refuses one more', () => {
    const many = (n: number) => Array.from({ length: n }, () => SECOND);
    const loaded = deserializeSave(trunksSave(12, many(MAX_SECONDARY_TRUNKS), []));
    expect(trunksOf(loaded)).toHaveLength(MAX_SECONDARY_TRUNKS);
    expect(() => deserializeSave(trunksSave(12, many(MAX_SECONDARY_TRUNKS + 1), []))).toThrow(
      'Save v12 tree 0 secondaryTrunks: 5 entries exceed the cap of 4',
    );
    const bends = Array.from({ length: MAX_SAVE_TRUNK_MOVEMENTS + 1 }, () => ({ y: 1 }));
    expect(() => deserializeSave(trunksSave(12, [{ ...SECOND, movement: bends }], []))).toThrow(
      'Save v12 tree 0 secondary trunk movement: 257 entries exceed the cap of 256',
    );
  });
});

describe('v2 -> v3 migration', () => {
  it('reads a version-2 save as it was, with seasonTipShown false so the tip can still fire', () => {
    const state = createNewGameState();
    state.day = 40;
    state.tutorialStep = -1;
    const v5 = v12File(state);
    const { seasonTipShown, placed, nextPlacedId, ...rest } = v5;
    expect([placed, nextPlacedId]).toEqual([[], 0]);
    expect(seasonTipShown).toBe(false);
    const v2 = JSON.stringify({ ...rest, version: 2 });
    expect(deserializeSave(v2)).toEqual(state);
    // Even a v2 save carrying a stray `seasonTipShown: true` predates the field.
    expect(
      deserializeSave(JSON.stringify({ ...rest, version: 2, seasonTipShown: true })).seasonTipShown,
    ).toBe(false);
  });

  it('imports prototype saves with seasonTipShown false', () => {
    expect(deserializeSave(DAY14).seasonTipShown).toBe(false);
    expect(deserializeSave(DAY730).seasonTipShown).toBe(false);
  });
});

describe('deserializeSave version dispatch', () => {
  it('throws on an unknown version, naming it', () => {
    expect(() => deserializeSave('{"version":13,"trees":[]}')).toThrow(/13/);
    expect(() => deserializeSave('{"trees":[]}')).toThrow(/version/);
  });

  it('rejects malformed prototype saves descriptively', () => {
    expect(() => importPrototypeSave({ version: 1, trees: {} })).toThrow(/trees/);
    expect(() => importPrototypeSave({ version: 1, trees: [{ id: 0 }] })).toThrow(/species_key/);
    expect(() => importPrototypeSave(null)).toThrow();
  });
});

describe('prototype import: day 14', () => {
  const state = deserializeSave(DAY14 + '\0');

  it('reads the header', () => {
    expect(state.day).toBe(14);
    expect(state.money).toBe(132);
    expect(state.nextTreeId).toBe(10);
    expect(state.tutorialStep).toBe(-1);
    expect(state.inventory.soil_premium).toBe(0);
    expect(state.inventory.wire).toBe(3);
    expect(state.inventory.seed_pine).toBe(0);
    expect(state.trees).toHaveLength(2);
    expect(state.paused).toBe(false);
    expectIntegerIds(state);
  });

  it('migrates fields the early save lacks', () => {
    for (const t of state.trees) {
      expect(potOf(state, t)).toMatchObject({ soil: 0, lastRepotDay: 0 });
      expect(t.revision).toBe(0);
      for (const b of t.branches) expect(b.bendV).toBe(0);
    }
  });

  it('maps tree fields', () => {
    const [t0, t1] = state.trees;
    expect(t0?.trunk.movement).toHaveLength(7);
    expect(t0?.targetStyle).toBe('cascade');
    expect(t0?.name).toBe('Starter');
    expect(t0?.origin).toBe('seed');
    expect(t0?.vitality).toBe(85);
    expect(t0?.branches).toHaveLength(5);
    expect(t0?.branches[0]).toMatchObject({ id: 0, parentId: -1, angle: 30, originY: 8 });
    expect(potOf(state, must(t1)).tier).toBe(1);
    // One pot per tree, at its centre.
    expect([state.pots.map((p) => p.id), state.trees.map((t) => t.potId), state.nextPotId]).toEqual(
      [[0, 1], [0, 1], 2],
    );
    expect(state.trees.map((t) => t.potPosCm)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ]);
    expect(t1?.targetStyle).toBe('');
  });

  it("moves the tree on the prototype's shed_window to the lounge's side table", () => {
    expect(locationsOf(state)).toEqual(['shed', 'displayed:lounge_side_table']);
    const direct = importPrototypeSave(JSON.parse(DAY14) as unknown);
    expect(locationsOf(direct)).toEqual(['shed', 'displayed:lounge_side_table']);
  });
});

describe('prototype import: day 730', () => {
  const state = deserializeSave(DAY730);

  it('reads the mature save', () => {
    expect(state.day).toBe(730);
    expect(state.money).toBe(3768);
    expect(state.trees).toHaveLength(2);
    expect(state.trees.map((t) => t.branches.length)).toEqual([15, 15]);
    expect(state.trees.map((t) => t.wiresApplied.length)).toEqual([18, 17]);
    expect(state.pots.map((p) => p.soil)).toEqual([1, 1]);
    expect(state.inventory.soil_premium).toBe(3);
    expect(state.inventory.seed_pine).toBe(0);
    expect(state.paused).toBe(false);
    expectIntegerIds(state);
  });

  it('scores every imported tree as an integer in 0..100', () => {
    for (const t of state.trees) {
      const { total } = scoreTree(t, state);
      expect(Number.isInteger(total)).toBe(true);
      expect(total).toBeGreaterThanOrEqual(0);
      expect(total).toBeLessThanOrEqual(100);
    }
  });

  it("moves both trees off the prototype's shed pedestals to the lounge's", () => {
    expect(locationsOf(state)).toEqual(['displayed:lounge_side_table', 'displayed:lounge_mantel']);
  });

  it('survives a v6 round trip unchanged', () => {
    expect(deserializeSave(serializeState(state, NOW))).toEqual(state);
  });
});

describe('v12 -> v13 migration', () => {
  it('gives each tree of a version-12 save a pot of its own, at its centre, and plays as before', () => {
    const state = createNewGameState();
    addTree(state, createTree('pine', 'seed', 1), 'displayed:lounge_mantel');
    setPot(state, must(state.trees[1]), { tier: 1, shape: 'oval', soil: 1 });
    markRepotted(state, must(state.trees[1]), 40);
    const v12 = v12File(state);
    expect(must((v12.trees as Record<string, unknown>[])[1])).toMatchObject({
      potTier: 1,
      potShape: 'oval',
      soilTier: 1,
      lastRepotDay: 40,
      location: 'displayed:lounge_mantel',
    });
    const loaded = deserializeSave(JSON.stringify(v12));
    expect(loaded.pots).toEqual([
      { id: 0, tier: 0, shape: 'round', soil: 0, lastRepotDay: 0, location: 'shed' },
      {
        id: 1,
        tier: 1,
        shape: 'oval',
        soil: 1,
        lastRepotDay: 40,
        location: 'displayed:lounge_mantel',
      },
    ]);
    expect(loaded.nextPotId).toBe(2);
    expect(loaded.trees.map((t) => [t.potId, t.potPosCm])).toEqual([
      [0, { x: 0, y: 0 }],
      [1, { x: 0, y: 0 }],
    ]);
    expect(loaded).toEqual(state);
  });
});

describe('pots', () => {
  /** A new game's current-version file with a second tree sharing the starter's pot. */
  function sharedPotFile(): Record<string, unknown> & {
    pots: Record<string, unknown>[];
    trees: Record<string, unknown>[];
  } {
    const state = createNewGameState();
    const second = createTree('pine', 'seed', 1);
    second.potId = 0;
    second.potPosCm = { x: 3.5, y: -2 };
    state.trees.push(second);
    return JSON.parse(serializeState(state, NOW)) as ReturnType<typeof sharedPotFile>;
  }

  it('round-trips the pots, the next pot id and where each tree stands in its pot', () => {
    const state = deserializeSave(JSON.stringify(sharedPotFile()));
    expect(state.trees.map((t) => [t.potId, t.potPosCm])).toEqual([
      [0, { x: 0, y: 0 }],
      [0, { x: 3.5, y: -2 }],
    ]);
    setLocation(state, must(state.trees[1]), 'garden');
    expect(potOf(state, must(state.trees[0])).location).toBe('garden');
    expect(deserializeSave(serializeState(state, NOW))).toEqual(state);
  });

  it('raises nextPotId above every pot id', () => {
    const file = { ...sharedPotFile(), nextPotId: 0 };
    file.pots.push({ id: 9, tier: 0, shape: 'round', soil: 0, lastRepotDay: 0, location: 'shed' });
    expect(deserializeSave(JSON.stringify(file)).nextPotId).toBe(10);
  });

  it('refuses pots that are not a list, a duplicate or negative pot id and a tree in no pot', () => {
    const load = (patch: (file: ReturnType<typeof sharedPotFile>) => void) => () => {
      const file = sharedPotFile();
      patch(file);
      return deserializeSave(JSON.stringify(file));
    };
    expect(load((f) => Reflect.deleteProperty(f, 'pots'))).toThrow(
      'Save v18: pots is not an array',
    );
    expect(load((f) => f.pots.push({ ...f.pots[0] }))).toThrow('duplicate pot id 0');
    expect(load((f) => (must(f.pots[0]).id = -1))).toThrow('bad or duplicate pot id -1');
    expect(load((f) => (must(f.trees[1]).potId = 4))).toThrow(
      'Save v18 tree 1: potId 4 names no pot',
    );
    expect(load((f) => (f.pots = Array.from({ length: MAX_SAVE_POTS + 1 }, () => ({}))))).toThrow(
      `Save v18 pots: ${String(MAX_SAVE_POTS + 1)} entries exceed the cap`,
    );
  });

  it('coerces a pot read from untrusted text as a tree pot field is', () => {
    const file = sharedPotFile();
    file.pots[0] = { id: 0, tier: 7, shape: 'square', soil: 'x', lastRepotDay: 2.6 };
    expect(deserializeSave(JSON.stringify(file)).pots[0]).toEqual({
      id: 0,
      tier: 0,
      shape: 'round',
      soil: 0,
      lastRepotDay: 3,
      location: 'inventory',
    });
  });
});

describe('untrusted save text', () => {
  /** A new game's v6 save, its file and first tree patched by `patch`. */
  function v6With(patch: (file: Record<string, unknown>, tree: Record<string, unknown>) => void) {
    const file = v12File(createNewGameState());
    patch(file, must((file.trees as Record<string, unknown>[])[0]));
    return JSON.stringify(file);
  }

  it('rejects a tree whose only fields sit under a __proto__ key', () => {
    // JSON.parse, not an object literal: a literal `__proto__` sets the prototype instead.
    for (const text of [
      '{"version":6,"trees":[{"__proto__":{"speciesKey":"juniper"}}]}',
      '{"version":1,"trees":[{"__proto__":{"species_key":"juniper"}}]}',
    ]) {
      expect(() => deserializeSave(text)).toThrow(/lacks speciesKey/);
    }
  });

  it('loads a prototype save with an extra __proto__ key unchanged', () => {
    const raw = JSON.parse(DAY14) as { trees: Record<string, unknown>[] };
    const tree = must(raw.trees[0]);
    expect(tree).not.toHaveProperty('soil_tier');
    // An own `__proto__` key, as JSON.parse makes one (assignment would set the prototype).
    Object.defineProperty(tree, '__proto__', { value: { soil_tier: 1 }, enumerable: true });
    const text = JSON.stringify(raw);
    expect(text).toContain('"__proto__":{"soil_tier":1}');
    const loaded = deserializeSave(text);
    expect(loaded.pots.map((p) => p.soil)).toEqual([0, 0]);
    expect(loaded).toEqual(deserializeSave(DAY14));
  });

  it('camelizeKeys gives no prototype and never copies a __proto__ key', () => {
    const out = camelizeKeys(
      JSON.parse('{"__proto__": {"species_key": "juniper"}, "a_b": 1}'),
    ) as Record<string, unknown>;
    expect(Object.getPrototypeOf(out)).toBeNull();
    expect(Object.hasOwn(out, '_Proto__')).toBe(false);
    expect(Object.hasOwn(out, '__proto__')).toBe(false);
    expect(out.aB).toBe(1);
  });

  it('pins the caps', () => {
    expect([
      MAX_SAVE_TREES,
      MAX_SAVE_BRANCHES,
      MAX_SAVE_TRUNK_MOVEMENTS,
      MAX_SAVE_HISTORY,
      MAX_SAVE_PLACED,
      MAX_SAVE_STYLE_TAGS,
      MAX_SAVE_KEY_LENGTH,
      MAX_TREE_NAME_LENGTH,
    ]).toEqual([500, 1000, 256, 2000, 500, 32, 64, 20]);
  });

  /** `n` copies of `item`, as a save's array. */
  const many = (n: number, item: unknown): unknown[] => Array.from({ length: n }, () => item);

  type Saved = Record<string, unknown>;
  /** Each capped tree array: its name in the error, its cap, an entry, where it sits in the save and in the tree. */
  const treeArrays: [
    string,
    number,
    unknown,
    (t: Saved, a: unknown[]) => void,
    (t: BonsaiTree) => unknown[],
  ][] = [
    [
      'branches',
      MAX_SAVE_BRANCHES,
      {},
      (t, a) => {
        t.branches = a;
      },
      (t) => t.branches,
    ],
    [
      'trunk movement',
      MAX_SAVE_TRUNK_MOVEMENTS,
      { y: 1 },
      (t, a) => {
        (t.trunk as Saved).movement = a;
      },
      (t) => t.trunk.movement,
    ],
    [
      'wiresApplied',
      MAX_SAVE_HISTORY,
      {},
      (t, a) => {
        t.wiresApplied = a;
      },
      (t) => t.wiresApplied,
    ],
    [
      'clipsHistory',
      MAX_SAVE_HISTORY,
      {},
      (t, a) => {
        t.clipsHistory = a;
      },
      (t) => t.clipsHistory,
    ],
    [
      'prunesHistory',
      MAX_SAVE_HISTORY,
      {},
      (t, a) => {
        t.prunesHistory = a;
      },
      (t) => t.prunesHistory,
    ],
    [
      'pinchesHistory',
      MAX_SAVE_HISTORY,
      {},
      (t, a) => {
        t.pinchesHistory = a;
      },
      (t) => t.pinchesHistory,
    ],
    [
      'repotsHistory',
      MAX_SAVE_HISTORY,
      {},
      (t, a) => {
        t.repotsHistory = a;
      },
      (t) => t.repotsHistory,
    ],
    [
      'styleTags',
      MAX_SAVE_STYLE_TAGS,
      'x',
      (t, a) => {
        t.styleTags = a;
      },
      (t) => t.styleTags,
    ],
  ];

  it.each(treeArrays)(
    'loads %s at its cap of %i and refuses one more',
    (name, max, item, set, read) => {
      const filled = (n: number) =>
        v6With((_, t) => {
          set(t, many(n, item));
        });
      expect(read(must(deserializeSave(filled(max)).trees[0]))).toHaveLength(max);
      expect(() => deserializeSave(filled(max + 1))).toThrow(
        `Save v12 tree 0 ${name}: ${String(max + 1)} entries exceed the cap of ${String(max)}`,
      );
    },
  );

  it('loads the tree cap and refuses one more tree, in every version', () => {
    const trees = (n: number) => (file: Record<string, unknown>, t: Record<string, unknown>) => {
      file.trees = many(n, t);
    };
    expect(deserializeSave(v6With(trees(MAX_SAVE_TREES))).trees).toHaveLength(MAX_SAVE_TREES);
    expect(() => deserializeSave(v6With(trees(MAX_SAVE_TREES + 1)))).toThrow(
      'Save v12 trees: 501 entries exceed the cap of 500',
    );
    const v1 = { version: 1, trees: many(MAX_SAVE_TREES + 1, { species_key: 'pine' }) };
    expect(() => importPrototypeSave(v1)).toThrow('Prototype save trees: 501 entries exceed');
  });

  it('loads saves from before twigs grew twigs unchanged, with order-1 twigs at most', () => {
    const prototype = deserializeSave(DAY730);
    expect(prototype.trees.flatMap((t) => t.branches.map((b) => branchOrder(t, b)))).toEqual(
      prototype.trees.flatMap((t) => t.branches.map(() => 0)),
    );
    expect(deserializeSave(serializeState(prototype, NOW))).toEqual(prototype);
    const state = createNewGameState();
    const tree = must(state.trees[0]);
    tree.branches.forEach((b) => {
      for (let i = 0; i < MAX_TWIGS_PER_BRANCH; i++) spawnTwig(tree, b.id, () => 0.5);
    });
    const loaded = deserializeSave(serializeState(state, NOW));
    expect(loaded).toEqual(state);
    expect(Math.max(...must(loaded.trees[0]).branches.map((b) => branchOrder(tree, b)))).toBe(1);
  });

  it('loads a parent id naming the branch itself or a later one as a trunk branch', () => {
    const state = createNewGameState();
    const tree = must(state.trees[0]);
    addBranch(tree, 0, 1, 0, 1);
    const file = JSON.parse(serializeState(state, NOW)) as { trees: { branches: Branch[] }[] };
    const branches = must(file.trees[0]).branches;
    must(branches[0]).parentId = 0;
    must(branches[1]).parentId = branches.length - 1;
    const loaded = must(deserializeSave(JSON.stringify(file)).trees[0]).branches;
    expect([loaded[0]?.parentId, loaded[1]?.parentId, loaded.at(-1)?.parentId]).toEqual([
      -1, -1, 0,
    ]);
  });

  it('loads a tree at the worst-case branch bound, below the cap', () => {
    const state = createNewGameState();
    const tree = must(state.trees[0]);
    tree.branches = [];
    // Each raise turns a branch's twigs into trunk branches: one branch out, MAX_TWIGS_PER_BRANCH in.
    const liveTrunkBranches =
      MAX_NATURAL_BRANCHES + MAX_SECONDARY_TRUNKS * (MAX_TWIGS_PER_BRANCH - 1);
    expect(liveTrunkBranches).toBe(27);
    for (let i = 0; i < liveTrunkBranches + MAX_DEAD_BRANCHES; i++) {
      const id = addBranch(tree, -1, 1, 0, 5);
      const branch = must(tree.branches[id]);
      if (i >= liveTrunkBranches) {
        branch.dead = true;
        continue;
      }
      let tips = [id];
      for (let order = 1; order <= MAX_TWIG_ORDER; order++) {
        tips = tips.flatMap((p) =>
          Array.from({ length: must(TWIG_ORDER_RULES[order - 1]).maxTwigs }, () =>
            addBranch(tree, p, 0.5, 90, 1),
          ),
        );
      }
    }
    const worst = liveTrunkBranches * (1 + 4 + 8 + 16) + MAX_DEAD_BRANCHES;
    expect(worst).toBe(788);
    expect(tree.branches).toHaveLength(worst);
    expect(worst).toBeLessThanOrEqual(MAX_SAVE_BRANCHES);
    expect(deserializeSave(serializeState(state, NOW))).toEqual(state);
  });

  it('loads the placed cap and refuses one more item', () => {
    const placed = (n: number) => (file: Record<string, unknown>) => {
      file.placed = Array.from({ length: n }, (_, id) => ({
        id,
        kind: 'pedestal',
        room: 'lounge',
      }));
    };
    expect(deserializeSave(v6With(placed(MAX_SAVE_PLACED))).placed).toHaveLength(MAX_SAVE_PLACED);
    expect(() => deserializeSave(v6With(placed(MAX_SAVE_PLACED + 1)))).toThrow(
      'Save v12 placed: 501 entries exceed the cap of 500',
    );
  });

  it('truncates a long name to the rename cap', () => {
    const name = 'A'.repeat(40);
    const loaded = deserializeSave(v6With((_, t) => (t.name = name)));
    expect(must(loaded.trees[0]).name).toBe('A'.repeat(MAX_TREE_NAME_LENGTH));
  });

  it('loads a key at its cap and refuses a longer one rather than truncate it', () => {
    const at = (n: number) => 'g'.repeat(n);
    const loaded = deserializeSave(v6With((_, t) => (t.location = at(MAX_SAVE_KEY_LENGTH))));
    expect(potOf(loaded, must(loaded.trees[0])).location).toBe(at(MAX_SAVE_KEY_LENGTH));
    expect(() => deserializeSave(v6With((_, t) => (t.location = at(65))))).toThrow(
      'Save v12 tree 0 location: 65 characters exceed the cap of 64',
    );
    const room = (r: string) => (file: Record<string, unknown>) => {
      file.placed = [{ id: 0, kind: 'pedestal', room: r }];
    };
    expect(deserializeSave(v6With(room(at(64)))).placed[0]?.room).toBe(at(64));
    expect(() => deserializeSave(v6With(room(at(65))))).toThrow(
      'Save v12 placed 0 room: 65 characters exceed the cap of 64',
    );
  });
});

describe('slot metadata', () => {
  it('reads v1 and v6 headers', () => {
    const storage = new MemorySaveStorage();
    storage.write(1, DAY14 + '\0');
    saveGame(storage, createNewGameState(), 2, NOW);
    expect(saveSlotMetadata(storage, 1)).toEqual({
      slot: 1,
      day: 14,
      money: 132,
      savedAt: '2026-05-08 20:13',
      savedAtUtc: '',
      revision: 0,
      version: 1,
    });
    expect(saveSlotMetadata(storage, 2)).toEqual({
      slot: 2,
      day: 0,
      money: 100,
      savedAt: '2026-01-02 03:04',
      savedAtUtc: NOW.toISOString(),
      revision: 1,
      version: 18,
    });
    expect(saveSlotMetadata(storage, 3)).toBeUndefined();
  });

  it('gives an empty savedAt when the field is missing', () => {
    const storage = new MemorySaveStorage();
    storage.write(1, '{"version":1,"game_day":3,"money":5,"trees":[]}');
    expect(saveSlotMetadata(storage, 1)?.savedAt).toBe('');
  });
});

describe('mostRecentSaveSlot', () => {
  const at = (savedAt: string) =>
    `{"version":2,"day":1,"money":0,"trees":[],"savedAt":"${savedAt}"}`;

  it('is -1 with no saves', () => {
    expect(mostRecentSaveSlot(new MemorySaveStorage())).toBe(-1);
  });

  it('picks the latest timestamp', () => {
    const s = new MemorySaveStorage();
    s.write(1, at('2026-01-01 10:00'));
    s.write(2, at('2026-03-01 09:00'));
    s.write(3, at('2026-02-01 23:59'));
    expect(mostRecentSaveSlot(s)).toBe(2);
  });

  it('counts an empty-savedAt save when it is the only one, but a timestamp beats it', () => {
    const s = new MemorySaveStorage();
    s.write(2, at(''));
    expect(mostRecentSaveSlot(s)).toBe(2);
    s.write(3, at('2026-01-01 00:00'));
    expect(mostRecentSaveSlot(s)).toBe(3);
  });

  it('compares UTC times when both slots have one, whatever their local times say', () => {
    const utc = (savedAt: string, savedAtUtc: string) =>
      `{"version":16,"day":1,"money":0,"trees":[],"savedAt":"${savedAt}","savedAtUtc":"${savedAtUtc}"}`;
    const s = new MemorySaveStorage();
    // Slot 1 was saved in a time zone ahead of slot 2's: later local text, earlier instant.
    s.write(1, utc('2026-06-01 20:00', '2026-06-01T10:00:00.000Z'));
    s.write(2, utc('2026-06-01 12:00', '2026-06-01T11:00:00.000Z'));
    expect(mostRecentSaveSlot(s)).toBe(2);
    // Without a UTC time on both sides the local times decide.
    s.write(3, at('2026-06-01 11:00'));
    expect(mostRecentSaveSlot(s)).toBe(2);
    s.write(3, at('2026-06-01 13:00'));
    expect(mostRecentSaveSlot(s)).toBe(3);
  });

  it('keeps the first slot on a tie, including two empty timestamps', () => {
    const s = new MemorySaveStorage();
    s.write(1, at(''));
    s.write(3, at(''));
    expect(mostRecentSaveSlot(s)).toBe(1);
    const t = new MemorySaveStorage();
    t.write(2, at('2026-01-01 00:00'));
    t.write(3, at('2026-01-01 00:00'));
    expect(mostRecentSaveSlot(t)).toBe(2);
  });
});

describe('rock and roots', () => {
  const ROCK = { heightCm: 8, widthCm: 10, seed: 5 };

  /** A new game whose starter tree is planted over ROCK. */
  function onRock(): GameState {
    const state = createNewGameState();
    plantOverRock(must(state.trees[0]), ROCK, () => 0.5);
    return state;
  }

  /** `onRock`'s current-version file with the starter tree's fields patched. */
  function fileWith(patch: Record<string, unknown>): string {
    const file = JSON.parse(serializeState(onRock(), NOW)) as { trees: object[] };
    file.trees[0] = { ...must(file.trees[0]), ...patch };
    return JSON.stringify(file);
  }

  it('round-trips a tree on a rock with its roots', () => {
    const state = onRock();
    must(must(state.trees[0]).roots[0]).exposedCm = 0.5;
    const loaded = deserializeSave(serializeState(state, NOW));
    expect(must(loaded.trees[0]).rock).toEqual(ROCK);
    expect(must(loaded.trees[0]).roots).toHaveLength(4);
    expect(loaded).toEqual(state);
  });

  it('round-trips the root over rock target style', () => {
    const state = onRock();
    must(state.trees[0]).targetStyle = 'root_over_rock';
    const loaded = deserializeSave(serializeState(state, NOW));
    expect(must(loaded.trees[0]).targetStyle).toBe('root_over_rock');
    expect(loaded).toEqual(state);
  });

  it('loads a version-13 save, and a prototype save, with no rock and no roots', () => {
    const v13 = JSON.parse(serializeState(onRock(), NOW)) as Record<string, unknown>;
    v13.version = 13;
    const loaded = deserializeSave(JSON.stringify(v13));
    expect(must(loaded.trees[0]).rock).toBeNull();
    expect(must(loaded.trees[0]).roots).toEqual([]);
    for (const text of [DAY14, DAY730]) {
      for (const t of deserializeSave(text).trees) {
        expect(t.rock).toBeNull();
        expect(t.roots).toEqual([]);
      }
    }
  });

  it('drops the roots of a tree with no rock', () => {
    const loaded = deserializeSave(fileWith({ rock: null }));
    expect(must(loaded.trees[0]).roots).toEqual([]);
  });

  it('coerces a rock and its roots read from untrusted text', () => {
    const girth = must(createNewGameState().trees[0]).trunk.girthMm;
    const loaded = deserializeSave(
      fileWith({
        rock: { heightCm: -3, widthCm: 'x', seed: 2.6 },
        roots: [
          { angleDeg: -90, lengthCm: 4, girthMm: 999, exposedCm: 9 },
          { angleDeg: 'x', lengthCm: -1, girthMm: -2, exposedCm: -1 },
          'junk',
        ],
      }),
    );
    const tree = must(loaded.trees[0]);
    expect(tree.rock).toEqual({ heightCm: 0, widthCm: 0, seed: 3 });
    expect(tree.roots).toEqual([
      { angleDeg: 270, lengthCm: 4, girthMm: girth, exposedCm: 4 },
      { angleDeg: 0, lengthCm: 0, girthMm: 0, exposedCm: 0 },
      { angleDeg: 0, lengthCm: 0, girthMm: 0, exposedCm: 0 },
    ]);
  });

  it('refuses more than MAX_SAVE_ROOTS roots', () => {
    const roots = Array.from({ length: MAX_SAVE_ROOTS + 1 }, () => ({}));
    expect(() => deserializeSave(fileWith({ roots }))).toThrow(
      `Save v18 tree 0 roots: ${String(MAX_SAVE_ROOTS + 1)} entries exceed the cap`,
    );
  });
});

describe('the sync header', () => {
  /** A current-version file of a new game with `patch` applied. */
  function fileWith(patch: Record<string, unknown>): string {
    const file = JSON.parse(serializeState(createNewGameState(), NOW)) as Record<string, unknown>;
    return JSON.stringify({ ...file, ...patch });
  }

  it('counts writes to a slot, an empty slot counting as none', () => {
    const storage = new MemorySaveStorage();
    const state = createNewGameState();
    for (const revision of [1, 2, 3]) {
      saveGame(storage, state, 1, NOW);
      expect(saveSlotMetadata(storage, 1)?.revision).toBe(revision);
    }
    saveGame(storage, state, 2, NOW);
    expect(saveSlotMetadata(storage, 2)?.revision).toBe(1);
    expect(loadGame(storage, 1)).toEqual(state);
  });

  it('counts a corrupt or pre-version-16 slot as revision 0', () => {
    const storage = new MemorySaveStorage();
    storage.write(1, 'not json');
    saveGame(storage, createNewGameState(), 1, NOW);
    expect(saveSlotMetadata(storage, 1)?.revision).toBe(1);
    // A version-15 save had no revision, whatever stray value it carries.
    storage.write(2, fileWith({ version: 15, revision: 9 }));
    saveGame(storage, createNewGameState(), 2, NOW);
    expect(saveSlotMetadata(storage, 2)?.revision).toBe(1);
  });

  it('reads a version-15 save and a prototype save as no UTC time and revision 0', () => {
    const v15 = JSON.parse(fileWith({ version: 15 })) as Record<string, unknown>;
    delete v15.savedAtUtc;
    delete v15.revision;
    const storage = new MemorySaveStorage();
    storage.write(1, JSON.stringify(v15));
    storage.write(2, DAY14 + '\0');
    for (const slot of [1, 2]) {
      expect(saveSlotMetadata(storage, slot)).toMatchObject({ savedAtUtc: '', revision: 0 });
      expect(loadGame(storage, slot)).toBeDefined();
    }
    expect(loadGame(storage, 1)).toEqual(createNewGameState());
  });

  it('reads a revision that is not a non-negative safe integer as 0', () => {
    const storage = new MemorySaveStorage();
    for (const junk of [-1, 1.5, '3', null, true, {}, Number.MAX_SAFE_INTEGER + 1]) {
      storage.write(1, fileWith({ revision: junk }));
      expect(saveSlotMetadata(storage, 1)?.revision).toBe(0);
    }
    storage.write(1, fileWith({ revision: Number.MAX_SAFE_INTEGER }));
    expect(saveSlotMetadata(storage, 1)?.revision).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('reads a UTC time that is not a strict ISO 8601 UTC time as empty', () => {
    const storage = new MemorySaveStorage();
    for (const junk of [
      12,
      null,
      {},
      '',
      'yesterday',
      '2026-01-02',
      '2026-01-02T03:04:00Z',
      '2026-01-02T03:04:00.000+01:00',
      '2026-02-30T03:04:00.000Z',
      '2026-01-02T03:04:00.000Z' + ' '.repeat(MAX_SAVE_KEY_LENGTH),
    ]) {
      storage.write(1, fileWith({ savedAtUtc: junk }));
      expect(saveSlotMetadata(storage, 1)?.savedAtUtc).toBe('');
    }
  });
});

describe('the garden rock', () => {
  /** A current-version file of a new game, `gardenRockFound` set to `found` and the version to `version`. */
  function fileWith(found: unknown, version = SAVE_VERSION): string {
    const file = JSON.parse(serializeState(createNewGameState(), NOW)) as Record<string, unknown>;
    return JSON.stringify({ ...file, version, gardenRockFound: found });
  }

  it('keeps the rock found once it has been taken', () => {
    const state = createNewGameState();
    state.gardenRockFound = true;
    const text = serializeState(state, NOW);
    expect(JSON.parse(text)).toMatchObject({ gardenRockFound: true });
    expect(deserializeSave(text)).toEqual(state);
  });

  it('reads a value that is not true as not found', () => {
    for (const junk of [1, 'true', null, {}]) {
      expect(deserializeSave(fileWith(junk)).gardenRockFound).toBe(false);
    }
  });

  it('loads a version-14 save, an older save and a prototype save with the rock still to find', () => {
    expect(deserializeSave(fileWith(true, 14)).gardenRockFound).toBe(false);
    expect(deserializeSave(fileWith(true, 13)).gardenRockFound).toBe(false);
    for (const text of [DAY14, DAY730]) {
      expect(deserializeSave(text).gardenRockFound).toBe(false);
    }
  });
});

describe('v16 -> v17 migration', () => {
  /** A version-16 file of a new game: Granny's juniper at one tree-wide `density`, no pad foliage. */
  function v16File(density: number): string {
    const file = JSON.parse(serializeState(createNewGameState(), NOW)) as {
      trees: { trunk: Record<string, unknown>; branches: Record<string, unknown>[] }[];
    };
    for (const tree of file.trees) {
      Reflect.deleteProperty(tree.trunk, 'foliage');
      for (const branch of tree.branches) Reflect.deleteProperty(branch, 'foliage');
      Object.assign(tree, { foliageDensity: density });
    }
    return JSON.stringify({ ...file, version: 16 });
  }

  it("seeds every pad and the trunk tip from the tree's old density", () => {
    const tree = must(deserializeSave(v16File(0.37)).trees[0]);
    expect(tree.trunk.foliage).toBe(0.37);
    expect(tree.branches.map((b) => b.foliage)).toEqual([0.37, 0.37, 0.37, 0.37]);
    expect(foliageDensity(tree)).toBe(0.37);
  });

  it('seeds over any stray pad foliage an older save carries', () => {
    const file = JSON.parse(v16File(0.6)) as { trees: { branches: { foliage: number }[] }[] };
    for (const b of must(file.trees[0]).branches) b.foliage = 0.9;
    const tree = must(deserializeSave(JSON.stringify(file)).trees[0]);
    expect(tree.branches.map((b) => b.foliage)).toEqual([0.6, 0.6, 0.6, 0.6]);
  });

  it('loads a version-5 save and a prototype save at the density they were saved at', () => {
    const v5 = deserializeSave(fixture('save-v5-greenhouse-22x10.json'));
    expect(v5.trees.map(foliageDensity)).toEqual([0.52, 0.28, 0.12, 0.11]);
    const raw = JSON.parse(DAY730) as { trees: { foliage_density: number }[] };
    expect(deserializeSave(DAY730).trees.map(foliageDensity)).toEqual(
      raw.trees.map((t) => t.foliage_density),
    );
  });

  it('keeps unequal pads through a round trip, with no stored density', () => {
    const state = createNewGameState();
    must(state.trees[0]).branches.forEach((b, i) => (b.foliage = 0.2 * i));
    const text = serializeState(state, NOW);
    expect(JSON.parse(text)).not.toHaveProperty('trees.0.foliageDensity');
    expect(deserializeSave(text)).toEqual(state);
  });
});

describe('v17 -> v18 migration', () => {
  it('keeps the strips through a version-18 round trip', () => {
    const state = createNewGameState();
    must(state.trees[0]).stripsHistory = [
      { branchId: 1, day: 40 },
      { branchId: 3, day: 52 },
    ];
    const text = serializeState(state, NOW);
    expect(JSON.parse(text)).toMatchObject({
      version: 18,
      trees: [
        {
          stripsHistory: [
            { branchId: 1, day: 40 },
            { branchId: 3, day: 52 },
          ],
        },
      ],
    });
    expect(deserializeSave(text)).toEqual(state);
  });

  it('reads a version-17 save as no strips, whatever stray records it carries', () => {
    const state = createNewGameState();
    must(state.trees[0]).stripsHistory = [{ branchId: 1, day: 40 }];
    const file = JSON.parse(serializeState(state, NOW)) as Record<string, unknown>;
    const loaded = deserializeSave(JSON.stringify({ ...file, version: 17 }));
    expect(loaded.trees.map((t) => t.stripsHistory)).toEqual([[]]);
  });

  it('reads a version-5 save and a prototype save as no strips', () => {
    const v5 = deserializeSave(fixture('save-v5-greenhouse-22x10.json'));
    expect(v5.trees.every((t) => t.stripsHistory.length === 0)).toBe(true);
    const imported = deserializeSave(DAY730);
    expect(imported.trees.length).toBeGreaterThan(0);
    expect(imported.trees.every((t) => t.stripsHistory.length === 0)).toBe(true);
  });
});
