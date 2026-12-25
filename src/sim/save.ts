/**
 * Save/load: versioned JSON save files behind a pluggable SaveStorage.
 *
 * Ported from archive/gamemaker/scripts/scr_save_load/scr_save_load.gml.
 * Version 1 is the GameMaker prototype's snake_case shape (every number written
 * as a float, plus a trailing NUL byte); `importPrototypeSave` converts it to
 * the TS model. Version 2 is this port's camelCase shape; version 3 adds
 * `seasonTipShown`, read as false from older saves; version 4 (`SaveFileV4`)
 * is version 3 with the display spots' final keys (`PRE_V4_DISPLAY_KEYS`);
 * version 5 (`SaveFileV5`) adds the placed furniture (`placed`, `nextPlacedId`),
 * read as none from older saves; a duplicate placed id is refused and
 * `nextPlacedId` is raised above every placed id. Version 6 (`SaveFileV6`)
 * has version 5's shape; the greenhouse shrank to 5 x 3.5 m between them, so
 * a version-5 save passes through `migrateGreenhouseGrid`. Version 7
 * (`SaveFileV7`) adds the time of day (`timeOfDayS`), read as morning (0)
 * from older saves and from a value outside the day. Version 8
 * (`SaveFileV8`) adds the room the player is in (`room`), read as the shed
 * (`START_ROOM`) from older saves and from a value that is not a room key.
 * Version 9 (`SaveFileV9`) adds each tree's pot shape (`potShape`, and
 * `toShape` on its repot records), read as `round` from older saves and
 * prototype saves (`migratePotShapes`) and from a value that is not a shape.
 * Version 10 (`SaveFileV10`) adds the lean each tree was planted at
 * (`trunk.baseLeanDeg` and `trunk.baseAngleDeg`), read as upright (0, 0) from
 * older saves (`migrateBaseLean`); in a version-10 save a value that is not a
 * finite number reads as 0, the lean is clamped to MAX_BASE_LEAN_DEG and the
 * heading is normalised to [0, 360). Version 11 (`SaveFileV11`) adds whether
 * each branch is jin (`dead`), read as live from older saves and prototype
 * saves (`migrateDeadWood`) and from a value that is not `true`. Version 12
 * (`SaveFileV12`) adds each tree's trunks beside the main one
 * (`secondaryTrunks`) and the trunk each branch grows from (`trunkId`), read as
 * none and the main trunk (-1) from older saves and prototype saves
 * (`migrateSecondaryTrunks`); in a version-12 save more than
 * MAX_SECONDARY_TRUNKS is refused, a secondary's numbers are coerced as the main
 * trunk's, its origin clamped to the main trunk's height and its heading
 * normalised to [0, 360), and a `trunkId` that names no trunk reads as -1, a
 * twig's as its parent's. Version 13 (`SaveFileV13`) moves each tree's pot,
 * soil, last repot day and location into the pots (`pots`, `nextPotId`), which
 * the trees name by `potId`, standing at `potPosCm` in them; older saves and
 * prototype saves give each tree a pot of its own, at the pot's centre
 * (`legacyTrees`). In a version-13 save a duplicate pot id, and a tree whose
 * `potId` names no pot, are refused, and `nextPotId` is raised above every pot id.
 * Version 14 (`SaveFileV14`) adds the rock each tree is planted over (`rock`)
 * and its exposed roots (`roots`), read as no rock and no roots from older
 * saves and prototype saves (`migrateRockRoots`); in a version-14 save more
 * than MAX_SAVE_ROOTS roots are refused, a tree with no rock has no roots, a
 * rock's size and a root's length that are not finite or are negative read
 * as 0, a root's heading is normalised to [0, 360), its girth clamped to
 * [0, the main trunk's girth] and its exposed length to [0, its length].
 * Version 15 (`SaveFileV15`) adds whether the back garden's rock has been
 * taken (`gardenRockFound`), read as not found from older saves and prototype
 * saves (`migrateGardenRock`) and from a value that is not `true`.
 * Version 16 (`SaveFileV16`) adds two fields about the file rather than the
 * game: the UTC time it was written (`savedAtUtc`), which orders saves made
 * on different devices, and how many times its slot has been written
 * (`revision`). A game reads the same from version 15 and version 16;
 * `saveHeader` reads the new fields as '' and 0 from older saves and from a
 * value that is not one.
 * Version 17 (`SaveFileV17`) gives each branch its pad's `foliage` and the
 * trunk its tip's, in place of the tree's one `foliageDensity`; an older
 * save's or a prototype save's density seeds every one of them
 * (`migratePadFoliage`), so the tree loads at the density it was saved at.
 * Version 18 (`SaveFileV18`) adds the strips each tree remembers for its twig
 * boost (`stripsHistory`), read as none from older saves and prototype saves
 * (`migrateStrips`).
 * Storage is injected (MemorySaveStorage here, localStorage in src/platform)
 * so this module stays free of DOM APIs.
 */

import { onGreenhouseFloor } from './greenhouseFloor';
import { createInventory, inventoryAdd } from './inventory';
import { baseHeading, baseLean, potShape } from './pots';
import { SPECIES_KEYS } from './species';
import { STYLE_KEYS } from './styles';
import { START_ROOM } from './state';
import { SECONDS_PER_DAY } from './timeOfDay';
import { DISPLAYED_PREFIX, MAX_TREE_NAME_LENGTH, createTree, setFoliage } from './tree';
import { MAX_SECONDARY_TRUNKS } from './training';
import { tutorialStepFromSave } from './tutorial';
import { clamp } from './vec3';
import type {
  BonsaiTree,
  Branch,
  ClipRecord,
  GameState,
  Inventory,
  InventoryKey,
  Origin,
  PlaceableKind,
  PinchRecord,
  PlacedItem,
  Pot,
  PruneRecord,
  RepotRecord,
  Root,
  SecondaryTrunk,
  SpeciesKey,
  StripRecord,
  StyleKey,
  TrunkMovement,
  WireRecord,
} from './types';

export const SAVE_VERSION = 18;
export const SAVE_SLOT_COUNT = 3;

// Size caps on untrusted save text. A save over a count cap or the key cap is
// refused as corrupt; each cap sits far above anything the game can write, so
// only a hand-edited or damaged save meets one.

/** Trees in a save. The game has no limit (seed packets are unlimited), so 500 is past any collection tended by hand. */
export const MAX_SAVE_TREES = 500;
/** Pots in a save. Every pot came with a tree planted in it, so there are never more than trees. */
export const MAX_SAVE_POTS = MAX_SAVE_TREES;
/**
 * Branches per tree. Growth stops adding trunk branches at
 * MAX_NATURAL_BRANCHES (15), and each of the 4 raises a tree allows
 * (MAX_SECONDARY_TRUNKS) turns a branch's up to 4 twigs into trunk branches,
 * 3 more each, so a tree holds at most 27 live trunk branches. Each carries at
 * most 4 twigs, each twig at most 2 more, to 3 orders (29 branches with its
 * own), so 1000 is past the 788 a fully ramified tree with its 5 jins reaches.
 */
export const MAX_SAVE_BRANCHES = 1000;
/** Trunk bend events per tree. The game has no limit (one wire each), so a generous 256. */
export const MAX_SAVE_TRUNK_MOVEMENTS = 256;
/** Roots per tree. Planting over a rock gives at most ROCK_ROOTS_MAX (5) and nothing adds more, so 64 is far past any. */
export const MAX_SAVE_ROOTS = 64;
/** Records in each training history. The clip, prune and repot logs keep at most TRAINING_LOG_KEEP, wires hold one record per branch, pinches only those inside the cooldown and strips only those inside the twig boost, so a played game stays far below this. */
export const MAX_SAVE_HISTORY = 2000;
/** Placed furniture. Items cannot overlap and each covers floor tiles, so the rooms' floors bound them far below this. */
export const MAX_SAVE_PLACED = 500;
/** Style tags per tree. Neither the prototype nor this port ever adds one; saves carry an empty list. */
export const MAX_SAVE_STYLE_TAGS = 32;
/** Location and room keys (`displayed:placed_12_3`, `greenhouse`). Longer is not a key, and truncating would corrupt one. */
export const MAX_SAVE_KEY_LENGTH = 64;

/** A save file's fields about the file itself rather than the game. */
export interface SaveFileHeader {
  /** Local time, "YYYY-MM-DD HH:MM", shown in the slot picker. */
  savedAt: string;
  /** UTC time, ISO 8601 as `Date.toISOString` writes it, ordering saves across devices. */
  savedAtUtc: string;
  /** How many times the slot has been written, this write included. */
  revision: number;
}

/**
 * The shape `serializeState` writes. Version 17 was this shape without the
 * trees' `stripsHistory`; version 16 was version 17 with the
 * trees' `foliageDensity` in place of the branches' and trunks' `foliage`;
 * version 15 was version 16 without `savedAtUtc` and `revision`; version 14 was version 15 without
 * `gardenRockFound`; version 13 was version 14 without the trees' `rock` and
 * `roots`; version 12 was version 13 without `pots`
 * and `nextPotId`, each tree carrying its pot's fields itself (`potTier`,
 * `potShape`, `soilTier`, `lastRepotDay`, `location`) in place of `potId` and
 * `potPosCm`; version 11 was version 12 without the
 * trees' `secondaryTrunks` and the branches' `trunkId`; version 10 was version
 * 11 without the branches' `dead`; version 9 was version 10 without the
 * trunks' `baseLeanDeg` and `baseAngleDeg`; version 8 was version 9 without the
 * trees' `potShape` and their repot records' `toShape`; version 7 was version 8 without
 * `room`; version 6 was version 7 without `timeOfDayS`; version 5 was version 6 with its greenhouse items laid out on
 * the old 22x10 floor; version 4 was version 5 without `placed` and
 * `nextPlacedId`; version 3 was version 4 with the old display keys; version 2
 * was version 3 without `seasonTipShown`.
 */
export interface SaveFileV18 extends SaveFileHeader {
  version: 18;
  day: number;
  /** Game seconds into the day, in [0, SECONDS_PER_DAY). */
  timeOfDayS: number;
  /** The key of the room the player is in. */
  room: string;
  money: number;
  inventory: Inventory;
  trees: BonsaiTree[];
  nextTreeId: number;
  pots: Pot[];
  nextPotId: number;
  tutorialStep: number;
  seasonTipShown: boolean;
  gardenRockFound: boolean;
  placed: PlacedItem[];
  nextPlacedId: number;
}

export interface SaveStorage {
  /** The stored text, or undefined when the slot is empty or storage is unavailable. */
  read(slot: number): string | undefined;
  /** Throws when the write cannot be completed; callers surface that to the player. */
  write(slot: number, text: string): void;
  remove(slot: number): void;
}

/** In-memory storage for tests and headless runs. */
export class MemorySaveStorage implements SaveStorage {
  private readonly slots = new Map<number, string>();

  read(slot: number): string | undefined {
    return this.slots.get(slot);
  }

  write(slot: number, text: string): void {
    this.slots.set(slot, text);
  }

  remove(slot: number): void {
    this.slots.delete(slot);
  }
}

export interface SaveSlotMetadata {
  slot: number;
  day: number;
  money: number;
  savedAt: string;
  /** '' when the save has none or it is not an ISO 8601 UTC time. */
  savedAtUtc: string;
  /** 0 when the save has none or it is not a non-negative safe integer. */
  revision: number;
  version: number;
}

// ---------------------------------------------------------------------------
// Serialisation

function pad2(n: number): string {
  return n < 10 ? `0${String(n)}` : String(n);
}

/** "YYYY-MM-DD HH:MM" in local time, so lexicographic order is chronological. */
export function formatSaveTimestamp(date: Date): string {
  return (
    `${String(date.getFullYear())}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    ` ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  );
}

/**
 * Writes a version-18 save made at `now` as its slot's `revision`th write.
 * `state.paused` is transient and never written; loads start unpaused.
 */
export function serializeState(state: GameState, now: Date, revision = 0): string {
  return serializeStateAt(state, {
    savedAt: formatSaveTimestamp(now),
    savedAtUtc: now.toISOString(),
    revision,
  });
}

/** `serializeState` with the header given whole, for a save that keeps the time it was written. */
export function serializeStateAt(state: GameState, header: SaveFileHeader): string {
  const file: SaveFileV18 = {
    version: SAVE_VERSION,
    savedAt: header.savedAt,
    savedAtUtc: header.savedAtUtc,
    revision: header.revision,
    day: state.day,
    timeOfDayS: state.timeOfDayS,
    room: state.room,
    money: state.money,
    inventory: state.inventory,
    trees: state.trees,
    nextTreeId: state.nextTreeId,
    pots: state.pots,
    nextPotId: state.nextPotId,
    tutorialStep: state.tutorialStep,
    seasonTipShown: state.seasonTipShown,
    gardenRockFound: state.gardenRockFound,
    placed: state.placed,
    nextPlacedId: state.nextPlacedId,
  };
  // The JSON text is the deep copy: nothing read back from it aliases `state`.
  return JSON.stringify(file);
}

/** Strip the trailing NUL byte(s) the prototype's fixed-size buffer wrote. */
function stripNul(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 0) end--;
  return text.slice(0, end);
}

function parseSaveText(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(stripNul(text));
  if (!isRecord(parsed)) throw new Error('Save file is not a JSON object');
  return parsed;
}

export function deserializeSave(text: string): GameState {
  const raw = parseSaveText(text);
  // GameMaker writes the prototype's version as 1.0; Number() compares it as 1.
  const version = Number(raw.version);
  if (version === 18) return readGardenRockSave(raw, 'Save v18');
  return migrateStrips(readBeforeV18(raw, version));
}

function readBeforeV18(raw: Record<string, unknown>, version: number): GameState {
  if (version === 17) return readGardenRockSave(raw, 'Save v17');
  return migratePadFoliage(readBeforeV17(raw, version));
}

function readBeforeV17(raw: Record<string, unknown>, version: number): GameState {
  if (version === 16) return readGardenRockSave(raw, 'Save v16');
  return readBeforeV16(raw, version);
}

function readBeforeV16(raw: Record<string, unknown>, version: number): GameState {
  if (version === 15) return readGardenRockSave(raw, 'Save v15');
  return migrateGardenRock(readBeforeV15(raw, version));
}

/**
 * A version-15 to version-18 save: version 14 plus `gardenRockFound`. Version
 * 16's to 18's `savedAtUtc` and `revision` describe the file, not the game, and are
 * read only by `saveHeader`.
 */
function readGardenRockSave(raw: Record<string, unknown>, where: string): GameState {
  return { ...readPotsSave(raw, where), gardenRockFound: raw.gardenRockFound === true };
}

function readBeforeV15(raw: Record<string, unknown>, version: number): GameState {
  if (version === 14) return readPotsSave(raw, 'Save v14');
  return migrateRockRoots(readBeforeV14(raw, version));
}

function readBeforeV14(raw: Record<string, unknown>, version: number): GameState {
  if (version === 13) return readPotsSave(raw, 'Save v13');
  return readBeforeV13(raw, version);
}

function readBeforeV13(raw: Record<string, unknown>, version: number): GameState {
  if (version === 12) return readV8Save(raw, 'Save v12');
  return migrateSecondaryTrunks(readBeforeV12(raw, version));
}

function readBeforeV12(raw: Record<string, unknown>, version: number): GameState {
  if (version === 11) return readV8Save(raw, 'Save v11');
  if (version === 10) return migrateDeadWood(readV8Save(raw, 'Save v10'));
  if (version === 9) return migrateDeadWood(migrateBaseLean(readV8Save(raw, 'Save v9')));
  return migrateDeadWood(migrateBaseLean(migratePotShapes(readBeforeV9(raw, version))));
}

function readBeforeV9(raw: Record<string, unknown>, version: number): GameState {
  if (version === 1) return importPrototypeSave(raw);
  if (version === 2) return migrateDisplayKeys(readV2Save(raw));
  if (version === 3) return migrateDisplayKeys(readV3Save(raw));
  if (version === 4) return readV4Save(raw);
  if (version === 5) return migrateGreenhouseGrid(readPlacedSave(raw, 'Save v5'));
  if (version === 6) return readPlacedSave(raw, 'Save v6');
  if (version === 7) return readV7Save(raw);
  if (version === 8) return readV8Save(raw, 'Save v8');
  throw new Error(`Unsupported save version: ${String(raw.version)}`);
}

/**
 * Every save from before version 9 passes through here: no pot had a shape
 * yet, so every pot and every repot record is round, whatever stray value the
 * save carries.
 */
function migratePotShapes(state: GameState): GameState {
  for (const pot of state.pots) pot.shape = 'round';
  for (const tree of state.trees) {
    for (const record of tree.repotsHistory) record.toShape = 'round';
  }
  return state;
}

/**
 * Every save from before version 10 passes through here: no tree was planted
 * at an angle yet, so every trunk stands upright, whatever stray value the
 * save carries.
 */
function migrateBaseLean(state: GameState): GameState {
  for (const tree of state.trees) {
    tree.trunk.baseLeanDeg = 0;
    tree.trunk.baseAngleDeg = 0;
  }
  return state;
}

/**
 * Every save from before version 11 passes through here: no branch had been
 * made jin yet, so every branch is live, whatever stray value the save carries.
 */
function migrateDeadWood(state: GameState): GameState {
  for (const tree of state.trees) {
    for (const branch of tree.branches) branch.dead = false;
  }
  return state;
}

/**
 * Every save from before version 12, and every prototype save, passes through
 * here: no tree had a second trunk yet, so each has only its main trunk and
 * every branch grows from it, whatever stray value the save carries.
 */
function migrateSecondaryTrunks(state: GameState): GameState {
  for (const tree of state.trees) {
    tree.secondaryTrunks = [];
    for (const branch of tree.branches) branch.trunkId = -1;
  }
  return state;
}

/**
 * Every save from before version 14, and every prototype save, passes through
 * here: no tree had been planted over a rock yet, so none has a rock or roots,
 * whatever stray value the save carries.
 */
function migrateRockRoots(state: GameState): GameState {
  for (const tree of state.trees) {
    tree.rock = null;
    tree.roots = [];
  }
  return state;
}

/**
 * Every save from before version 15, and every prototype save, passes through
 * here: the garden's rock had not been taken yet, whatever stray value the
 * save carries.
 */
function migrateGardenRock(state: GameState): GameState {
  state.gardenRockFound = false;
  return state;
}

/**
 * Every save from before version 17, and every prototype save, passes through
 * here: the tree had one foliage density, which `coerceTree` reads as its
 * trunk tip's foliage, so every branch's pad starts from it, whatever stray
 * value the save carries.
 */
function migratePadFoliage(state: GameState): GameState {
  for (const tree of state.trees) setFoliage(tree, tree.trunk.foliage);
  return state;
}

/**
 * Every save from before version 18, and every prototype save, passes through
 * here: no branch had been stripped, whatever stray records the save carries.
 */
function migrateStrips(state: GameState): GameState {
  for (const tree of state.trees) tree.stripsHistory = [];
  return state;
}

// ---------------------------------------------------------------------------
// Coercion helpers

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asRecord(v: unknown): Record<string, unknown> {
  return isRecord(v) ? v : {};
}

/** Number(v), or `fallback` when missing or not numeric. */
function num(v: unknown, fallback: number): number {
  if (v === undefined || v === null) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** Integer coercion for ids, counts and days (GameMaker writes them as floats). */
function int(v: unknown, fallback: number): number {
  return Math.round(num(v, fallback));
}

function str(v: unknown, fallback: string): string {
  return typeof v === 'string' ? v : fallback;
}

function bool(v: unknown): boolean {
  return v === true || (typeof v === 'number' && v !== 0);
}

function tier(v: unknown, fallback: 0 | 1 = 0): 0 | 1 {
  return int(v, fallback) === 1 ? 1 : 0;
}

/** `v` unchanged; throws when it has more than `max` entries. */
function capped(v: unknown[], max: number, where: string): unknown[] {
  if (v.length > max) {
    throw new Error(`${where}: ${String(v.length)} entries exceed the cap of ${String(max)}`);
  }
  return v;
}

/** A key string; throws when it is longer than MAX_SAVE_KEY_LENGTH. */
function key(v: unknown, fallback: string, where: string): string {
  const s = str(v, fallback);
  if (s.length > MAX_SAVE_KEY_LENGTH) {
    throw new Error(
      `${where}: ${String(s.length)} characters exceed the cap of ${String(MAX_SAVE_KEY_LENGTH)}`,
    );
  }
  return s;
}

/** Map an array field of at most `max` entries if present; otherwise keep the existing value. */
function mapArray<T>(
  v: unknown,
  existing: T[],
  max: number,
  where: string,
  fn: (r: Record<string, unknown>) => T,
): T[] {
  return Array.isArray(v) ? capped(v, max, where).map((item) => fn(asRecord(item))) : existing;
}

function speciesKey(v: unknown, where: string): SpeciesKey {
  const key = SPECIES_KEYS.find((k) => k === v);
  if (key === undefined) throw new Error(`${where}: unknown species_key ${String(v)}`);
  return key;
}

function origin(v: unknown): Origin {
  return v === 'seed' ? 'seed' : 'cutting';
}

function styleKey(v: unknown): StyleKey | '' {
  return STYLE_KEYS.find((k) => k === v) ?? '';
}

/** A branch's `trunkId`: an index below `secondaryCount`, else -1 for the main trunk. */
function trunkId(v: unknown, secondaryCount: number): number {
  const id = num(v, -1);
  return Number.isInteger(id) && id >= 0 && id < secondaryCount ? id : -1;
}

/**
 * The trunk branch a twig grows from, following parent ids; the branch itself
 * for a trunk branch. A dangling or cyclic parent chain stops at the last
 * branch reached.
 */
function rootBranch(branches: readonly Branch[], branch: Branch): Branch {
  let root = branch;
  for (let steps = 0; root.parentId >= 0 && steps < branches.length; steps++) {
    const parent = branches[root.parentId];
    if (parent === undefined) break;
    root = parent;
  }
  return root;
}

/**
 * Saved counts over an all-zero inventory. The prototype replaced the whole
 * inventory struct on load and read absent keys as 0, so a key an old save
 * lacks (e.g. `soil_premium` before premium soil existed) must be 0, never
 * the new-game starting stock.
 */
function mergeInventory(v: unknown): Inventory {
  const inv = createInventory();
  const src = asRecord(v);
  for (const k of Object.keys(inv) as InventoryKey[]) {
    inv[k] = int(src[k], 0);
  }
  return inv;
}

// ---------------------------------------------------------------------------
// Tree coercion, shared by every save version

/**
 * snake_case -> camelCase, applied recursively to keys (values untouched).
 * Exported for the test only.
 */
export function camelizeKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(camelizeKeys);
  if (!isRecord(v)) return v;
  const out = Object.create(null) as Record<string, unknown>;
  for (const [k, val] of Object.entries(v)) {
    // Defence in depth: the renaming below already turns `__proto__` into `_Proto__`, so it
    // never reaches `out` as `__proto__`. The null prototype and this skip make sure no future
    // change to the renaming can hand a prototype to `coerceTree`'s `in` checks.
    if (k === '__proto__') continue;
    out[k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())] = camelizeKeys(val);
  }
  return out;
}

/**
 * Build a tree from a camelCase record, starting from `createTree`'s defaults
 * and overwriting only the fields the record carries (the GML load loop's
 * field copy, made strict). Every save version goes through here, so a field
 * added to BonsaiTree later needs no per-version migration: older saves simply
 * keep the constructor default. Unknown species throw; unknown styles become ''.
 */
function coerceTree(data: unknown, where: string): BonsaiTree {
  if (!isRecord(data)) throw new Error(`${where} is not an object`);
  if (!('speciesKey' in data)) throw new Error(`${where} lacks speciesKey (species_key)`);
  const t = createTree(speciesKey(data.speciesKey, where), origin(data.origin), int(data.id, 0));

  t.name = str(data.name, t.name).slice(0, MAX_TREE_NAME_LENGTH);
  t.ageDays = int(data.ageDays, t.ageDays);
  t.vitality = num(data.vitality, t.vitality);
  t.vigor = num(data.vigor, t.vigor);
  t.waterLevel = num(data.waterLevel, t.waterLevel);
  t.lastWateredDay = int(data.lastWateredDay, t.lastWateredDay);
  t.lastFedDay = int(data.lastFedDay, t.lastFedDay);
  t.fertilizedUntilDay = int(data.fertilizedUntilDay, t.fertilizedUntilDay);
  t.potId = int(data.potId, t.potId);
  const pos = asRecord(data.potPosCm);
  t.potPosCm = { x: num(pos.x, 0), y: num(pos.y, 0) };
  t.timeAccel = num(data.timeAccel, t.timeAccel);
  // A save from before version 17 holds the tree's one density here.
  t.trunk.foliage = num(data.foliageDensity, t.trunk.foliage);
  if ('targetStyle' in data) t.targetStyle = styleKey(data.targetStyle);
  if (Array.isArray(data.styleTags)) {
    t.styleTags = capped(data.styleTags, MAX_SAVE_STYLE_TAGS, `${where} styleTags`).map(String);
  }

  const fresh = { ...t.trunk };
  if (isRecord(data.trunk)) {
    const tr = data.trunk;
    t.trunk.heightCm = num(tr.heightCm, t.trunk.heightCm);
    t.trunk.girthMm = num(tr.girthMm, t.trunk.girthMm);
    t.trunk.taper = num(tr.taper, t.trunk.taper);
    t.trunk.baseLeanDeg = baseLean(tr.baseLeanDeg);
    t.trunk.baseAngleDeg = baseHeading(tr.baseAngleDeg);
    t.trunk.foliage = num(tr.foliage, t.trunk.foliage);
    t.trunk.movement = mapArray(
      tr.movement,
      t.trunk.movement,
      MAX_SAVE_TRUNK_MOVEMENTS,
      `${where} trunk movement`,
      (r): TrunkMovement => ({
        y: num(r.y, 0),
        angleDeg: num(r.angleDeg, 0),
      }),
    );
  }
  // A secondary's numbers fall back to a new tree's main trunk, as the main trunk's do.
  t.secondaryTrunks = mapArray(
    data.secondaryTrunks,
    t.secondaryTrunks,
    MAX_SECONDARY_TRUNKS,
    `${where} secondaryTrunks`,
    (r): SecondaryTrunk => ({
      heightCm: num(r.heightCm, fresh.heightCm),
      girthMm: num(r.girthMm, fresh.girthMm),
      taper: num(r.taper, fresh.taper),
      movement: mapArray(
        r.movement,
        [],
        MAX_SAVE_TRUNK_MOVEMENTS,
        `${where} secondary trunk movement`,
        (m): TrunkMovement => ({
          y: num(m.y, 0),
          angleDeg: num(m.angleDeg, 0),
        }),
      ),
      originCm: clamp(num(r.originCm, 0), 0, t.trunk.heightCm),
      angleDeg: baseHeading(r.angleDeg),
    }),
  );

  t.branches = mapArray(
    data.branches,
    t.branches,
    MAX_SAVE_BRANCHES,
    `${where} branches`,
    (r): Branch => ({
      id: int(r.id, 0),
      parentId: int(r.parentId, -1),
      trunkId: trunkId(r.trunkId, t.secondaryTrunks.length),
      originY: num(r.originY, 0),
      angle: num(r.angle, 0),
      length: num(r.length, 0),
      girth: num(r.girth, 0),
      wired: bool(r.wired),
      bend: num(r.bend, 0),
      bendV: num(r.bendV, 0), // pre-bend_v prototype saves migrate to 0
      dead: r.dead === true,
      foliage: num(r.foliage, t.trunk.foliage),
    }),
  );
  // A twig always follows the branch it grows from, so a parent id naming
  // itself or a later branch (a damaged save, which could loop the twig
  // chain) loads as a trunk branch.
  t.branches.forEach((branch, i) => {
    if (branch.parentId >= i) branch.parentId = -1;
  });
  for (const branch of t.branches) branch.trunkId = rootBranch(t.branches, branch).trunkId;
  t.rock = isRecord(data.rock)
    ? {
        heightCm: Math.max(0, num(data.rock.heightCm, 0)),
        widthCm: Math.max(0, num(data.rock.widthCm, 0)),
        seed: int(data.rock.seed, 0),
      }
    : null;
  const roots = mapArray(data.roots, t.roots, MAX_SAVE_ROOTS, `${where} roots`, (r): Root => {
    const lengthCm = Math.max(0, num(r.lengthCm, 0));
    return {
      angleDeg: baseHeading(r.angleDeg),
      lengthCm,
      girthMm: clamp(num(r.girthMm, 0), 0, t.trunk.girthMm),
      exposedCm: clamp(num(r.exposedCm, 0), 0, lengthCm),
    };
  });
  // Roots run down a rock; a tree with none has none.
  t.roots = t.rock === null ? [] : roots;
  t.wiresApplied = mapArray(
    data.wiresApplied,
    t.wiresApplied,
    MAX_SAVE_HISTORY,
    `${where} wiresApplied`,
    (r): WireRecord => ({
      branchId: int(r.branchId, 0),
      appliedDay: int(r.appliedDay, 0),
      removedDay: int(r.removedDay, -1),
      bendTarget: num(r.bendTarget, 0),
      bendTargetV: num(r.bendTargetV, 0),
    }),
  );
  t.clipsHistory = mapArray(
    data.clipsHistory,
    t.clipsHistory,
    MAX_SAVE_HISTORY,
    `${where} clipsHistory`,
    (r): ClipRecord => ({
      branchId: int(r.branchId, 0),
      day: int(r.day, 0),
      amount: num(r.amount, 0),
    }),
  );
  t.prunesHistory = mapArray(
    data.prunesHistory,
    t.prunesHistory,
    MAX_SAVE_HISTORY,
    `${where} prunesHistory`,
    (r): PruneRecord => ({
      branchId: int(r.branchId, 0),
      day: int(r.day, 0),
    }),
  );
  t.pinchesHistory = mapArray(
    data.pinchesHistory,
    t.pinchesHistory,
    MAX_SAVE_HISTORY,
    `${where} pinchesHistory`,
    (r): PinchRecord => ({
      branchId: int(r.branchId, 0),
      day: int(r.day, 0),
    }),
  );
  t.stripsHistory = mapArray(
    data.stripsHistory,
    t.stripsHistory,
    MAX_SAVE_HISTORY,
    `${where} stripsHistory`,
    (r): StripRecord => ({
      branchId: int(r.branchId, 0),
      day: int(r.day, 0),
    }),
  );
  t.repotsHistory = mapArray(
    data.repotsHistory,
    t.repotsHistory,
    MAX_SAVE_HISTORY,
    `${where} repotsHistory`,
    (r): RepotRecord => ({
      day: int(r.day, 0),
      toTier: tier(r.toTier),
      toShape: potShape(r.toShape),
      soilTier: tier(r.soilTier),
    }),
  );

  // Render-cache counter; carried through so a round trip is exact, 0 for prototype saves.
  t.revision = int(data.revision, 0);
  return t;
}

function treeRecords(trees: unknown, where: string): unknown[] {
  if (!Array.isArray(trees)) throw new Error(`${where}: trees is not an array`);
  return capped(trees, MAX_SAVE_TREES, `${where} trees`);
}

function coerceTrees(trees: unknown, where: string): BonsaiTree[] {
  return treeRecords(trees, where).map((d, i) => coerceTree(d, `${where} tree ${String(i)}`));
}

/** A pot from a camelCase record with Pot's field names; `where` names it in errors. */
function coercePot(r: Record<string, unknown>, id: number, where: string): Pot {
  return {
    id,
    tier: tier(r.tier),
    shape: potShape(r.shape),
    soil: tier(r.soil),
    lastRepotDay: int(r.lastRepotDay, 0),
    location: key(r.location, 'inventory', `${where} location`),
  };
}

/**
 * The trees of a save from before version 13, or of a prototype save: each
 * carries its pot's fields itself (`potTier`, `potShape`, `soilTier`,
 * `lastRepotDay`, `location`), so each gets a pot of its own made from them,
 * with the tree's index as its id, and stands at the pot's centre.
 */
function legacyTrees(
  data: unknown,
  where: string,
): Pick<GameState, 'trees' | 'pots' | 'nextPotId'> {
  const records = treeRecords(data, where);
  const trees = records.map((d, i) => coerceTree(d, `${where} tree ${String(i)}`));
  const pots = records.map((d, i) => {
    const r = asRecord(d);
    const fields = {
      tier: r.potTier,
      shape: r.potShape,
      soil: r.soilTier,
      lastRepotDay: r.lastRepotDay,
      location: r.location,
    };
    return coercePot(fields, i, `${where} tree ${String(i)}`);
  });
  trees.forEach((t, i) => {
    t.potId = i;
    t.potPosCm = { x: 0, y: 0 };
  });
  return { trees, pots, nextPotId: pots.length };
}

// ---------------------------------------------------------------------------
// Version 1: the GameMaker prototype (snake_case; camelized, then coerced)

/** Convert a parsed prototype (version 1) save into the TS model. */
export function importPrototypeSave(raw: unknown): GameState {
  if (!isRecord(raw)) throw new Error('Prototype save is not an object');
  const trees = legacyTrees(camelizeKeys(raw.trees), 'Prototype save');
  const state = migrateDisplayKeys({
    day: int(raw.game_day, 0),
    // The prototype's clock accumulator was never saved; the game wakes at morning.
    timeOfDayS: 0,
    // The prototype had one room to be in.
    room: START_ROOM,
    money: num(raw.money, 0),
    inventory: mergeInventory(raw.inventory),
    ...trees,
    nextTreeId: int(raw.next_tree_id, 0),
    tutorialStep: tutorialStepFromSave(
      raw.tutorial_step === undefined ? undefined : int(raw.tutorial_step, -1),
    ),
    // The prototype had no season tip, so it can still fire once.
    seasonTipShown: false,
    // The prototype had no rock in the garden, so it can still be found.
    gardenRockFound: false,
    placed: [],
    nextPlacedId: 0,
    paused: false,
  });
  return migrateStrips(
    migratePadFoliage(migrateGardenRock(migrateRockRoots(migrateSecondaryTrunks(state)))),
  );
}

// ---------------------------------------------------------------------------
// Versions 2 to 9: this port's shape

/**
 * A version-2 save: version 3's fields without `seasonTipShown`, which
 * migrates as false so the tip can still fire once. No version before 5 had
 * placed furniture, so they all load with none; no version before 7 had the
 * time of day, so they all wake at morning; no version before 8 had the room,
 * so they all load in the shed; no version before 15 had the garden's rock,
 * so in all of them it is still to be found.
 */
function readV2Save(raw: Record<string, unknown>, where = 'Save v2'): GameState {
  return {
    day: int(raw.day, 0),
    timeOfDayS: 0,
    room: START_ROOM,
    money: num(raw.money, 0),
    inventory: mergeInventory(raw.inventory),
    ...legacyTrees(raw.trees, where),
    nextTreeId: int(raw.nextTreeId, 0),
    tutorialStep: tutorialStepFromSave(
      typeof raw.tutorialStep === 'number' ? raw.tutorialStep : undefined,
    ),
    seasonTipShown: false,
    gardenRockFound: false,
    placed: [],
    nextPlacedId: 0,
    paused: false,
  };
}

/** A version-3 save: version 2 plus `seasonTipShown`. */
function readV3Save(raw: Record<string, unknown>, where = 'Save v3'): GameState {
  return { ...readV2Save(raw, where), seasonTipShown: raw.seasonTipShown === true };
}

/** A version-4 save: version 3's shape, its display keys already final. */
function readV4Save(raw: Record<string, unknown>, where = 'Save v4'): GameState {
  return readV3Save(raw, where);
}

function placeableKind(v: unknown, where: string): PlaceableKind {
  if (v === 'pedestal' || v === 'floor_shelf') return v;
  throw new Error(`${where}: unknown placed kind ${String(v)}`);
}

/** A version-5 to version-8 save's fields bar the time of day and the room: version 4 plus the placed furniture. */
function readPlacedSave(raw: Record<string, unknown>, where: string): GameState {
  const rawPlaced = Array.isArray(raw.placed)
    ? capped(raw.placed, MAX_SAVE_PLACED, `${where} placed`)
    : [];
  const placed = rawPlaced.map((item, i): PlacedItem => {
    const r = asRecord(item);
    return {
      id: int(r.id, 0),
      kind: placeableKind(r.kind, `${where} placed ${String(i)}`),
      room: key(r.room, '', `${where} placed ${String(i)} room`),
      x: int(r.x, 0),
      y: int(r.y, 0),
    };
  });
  const ids = new Set<number>();
  for (const { id } of placed) {
    if (ids.has(id)) throw new Error(`${where}: duplicate placed id ${String(id)}`);
    ids.add(id);
  }
  const maxId = Math.max(-1, ...ids);
  return {
    ...readV4Save(raw, where),
    placed,
    nextPlacedId: Math.max(int(raw.nextPlacedId, 0), maxId + 1),
  };
}

/**
 * A version-7 save: version 6 plus `timeOfDayS`. A time of day that is not a
 * number or lies outside [0, SECONDS_PER_DAY) loads as morning (0).
 */
function readV7Save(raw: Record<string, unknown>, where = 'Save v7'): GameState {
  const s = num(raw.timeOfDayS, 0);
  return {
    ...readPlacedSave(raw, where),
    timeOfDayS: s >= 0 && s < SECONDS_PER_DAY ? s : 0,
  };
}

/**
 * A version-8 save: version 7 plus `room`. A room that is not a string, is
 * empty or is longer than MAX_SAVE_KEY_LENGTH loads as the shed. The sim does
 * not know the world's rooms, so any other string is kept as written;
 * WorldScene resumes only the bedroom and loads every other key in the shed.
 * Version-9 to version-11 saves are read here too: their additions, the pot
 * shape, the base lean and dead wood, are coerced per tree by `coerceTree`, which reads
 * anything not a shape as `round`, junk lean values as upright and a `dead`
 * that is not `true` as live.
 */
function readV8Save(raw: Record<string, unknown>, where: string): GameState {
  const room = raw.room;
  return {
    ...readV7Save(raw, where),
    room:
      typeof room === 'string' && room.length > 0 && room.length <= MAX_SAVE_KEY_LENGTH
        ? room
        : START_ROOM,
  };
}

/**
 * A version-13 to version-16 save: version 12's other fields, read as version
 * 8's, plus the pots the trees name. A negative or duplicate pot id, and a
 * tree whose `potId` names no pot, are refused; `nextPotId` is raised above
 * every pot id. Version 14's rock and roots are coerced per tree by `coerceTree`.
 */
function readPotsSave(raw: Record<string, unknown>, where: string): GameState {
  if (!Array.isArray(raw.pots)) throw new Error(`${where}: pots is not an array`);
  const pots = capped(raw.pots, MAX_SAVE_POTS, `${where} pots`).map((item, i) => {
    const r = asRecord(item);
    return coercePot(r, int(r.id, 0), `${where} pot ${String(i)}`);
  });
  const ids = new Set<number>();
  for (const { id } of pots) {
    if (id < 0 || ids.has(id)) throw new Error(`${where}: bad or duplicate pot id ${String(id)}`);
    ids.add(id);
  }
  const trees = coerceTrees(raw.trees, where);
  trees.forEach((t, i) => {
    if (!ids.has(t.potId)) {
      throw new Error(`${where} tree ${String(i)}: potId ${String(t.potId)} names no pot`);
    }
  });
  return {
    ...readV8Save({ ...raw, trees: [] }, where),
    trees,
    pots,
    nextPotId: Math.max(int(raw.nextPotId, 0), Math.max(-1, ...ids) + 1),
  };
}

/**
 * Every version-5 save passes through here: its greenhouse was 22x10 tiles,
 * version 6's is 10x7 (`GREENHOUSE_FLOOR`). A greenhouse item that still lies
 * wholly on the floor keeps its x, y; any other goes back into the inventory,
 * and a tree displayed on one of its spots is put down on the greenhouse floor.
 * `nextPlacedId` is left alone, so no id is reused.
 */
function migrateGreenhouseGrid(state: GameState): GameState {
  const removed = state.placed.filter(
    (p) => p.room === 'greenhouse' && !onGreenhouseFloor(p.kind, p.x, p.y),
  );
  const ids = new Set(removed.map((p) => p.id));
  const placedSpot = new RegExp(`^${DISPLAYED_PREFIX}placed_(\\d+)(?:_\\d+)?$`);
  for (const item of removed) inventoryAdd(state.inventory, item.kind);
  for (const pot of state.pots) {
    const id = placedSpot.exec(pot.location)?.[1];
    if (id !== undefined && ids.has(Number(id))) pot.location = 'greenhouse';
  }
  state.placed = state.placed.filter((p) => !ids.has(p.id));
  return state;
}

/**
 * The display keys version 4 renamed, old pedestal key to new, in priority
 * order. The shed's pedestals (the prototype's too) moved to the lounge, and the
 * lounge's and study's spots took the furniture names they keep from then on.
 * The plain renames come first, so a lounge tree keeps its spot over a shed tree.
 */
const PRE_V4_DISPLAY_KEYS: readonly (readonly [string, string])[] = [
  ['lounge_main', 'lounge_mantel'],
  ['lounge_window', 'lounge_side_table'],
  ['study_main', 'study_desk'],
  ['study_window', 'study_bookshelf'],
  ['shed_main', 'lounge_mantel'],
  ['shed_window', 'lounge_side_table'],
];

/**
 * Every save from before version 4 passes through here: each displayed tree
 * moves to its key's new name. A shed tree whose lounge spot is already taken
 * (a version-3 save with trees on both) is put down on the shed floor instead.
 */
function migrateDisplayKeys(state: GameState): GameState {
  const renamed = new Set(PRE_V4_DISPLAY_KEYS.map(([from]) => DISPLAYED_PREFIX + from));
  const taken = new Set(state.pots.map((p) => p.location).filter((l) => !renamed.has(l)));
  for (const [from, to] of PRE_V4_DISPLAY_KEYS) {
    for (const pot of state.pots) {
      if (pot.location !== DISPLAYED_PREFIX + from) continue;
      pot.location = taken.has(DISPLAYED_PREFIX + to) ? 'shed' : DISPLAYED_PREFIX + to;
      taken.add(pot.location);
    }
  }
  return state;
}

// ---------------------------------------------------------------------------
// Slots

export function saveGame(
  storage: SaveStorage,
  state: GameState,
  slot = 1,
  now: Date = new Date(),
): void {
  storage.write(slot, serializeState(state, now, slotRevision(storage, slot) + 1));
}

/** The revision of the save in `slot`: 0 when the slot is empty or corrupt or its save has none. */
export function slotRevision(storage: SaveStorage, slot: number): number {
  try {
    return saveSlotMetadata(storage, slot)?.revision ?? 0;
  } catch {
    return 0;
  }
}

/** Undefined when the slot is empty. Throws on a corrupt or unknown-version save. */
export function loadGame(storage: SaveStorage, slot = 1): GameState | undefined {
  const text = storage.read(slot);
  if (text === undefined) return undefined;
  return deserializeSave(text);
}

/** Header fields only, for the slot picker. Works for every save version. Throws on a corrupt slot. */
export function saveSlotMetadata(storage: SaveStorage, slot: number): SaveSlotMetadata | undefined {
  const text = storage.read(slot);
  if (text === undefined) return undefined;
  return { slot, ...saveHeader(text) };
}

/** A save text's header fields, for every save version. Throws when the text is not a JSON object. */
export function saveHeader(text: string): Omit<SaveSlotMetadata, 'slot'> {
  const raw = parseSaveText(text);
  const version = num(raw.version, 0);
  const v1 = version === 1;
  // Saves from before version 16 had neither field, whatever stray value they carry.
  const sync = version >= 16;
  return {
    day: int(v1 ? raw.game_day : raw.day, 0),
    money: num(raw.money, 0),
    savedAt: str(v1 ? raw.saved_at : raw.savedAt, ''),
    savedAtUtc: sync ? utcTime(raw.savedAtUtc) : '',
    revision: sync ? saveRevision(raw.revision) : 0,
    version,
  };
}

/** "YYYY-MM-DDTHH:MM:SS.sssZ", the shape `Date.toISOString` writes for years 0 to 9999. */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** `v` when it is an ISO 8601 UTC time naming a real instant, else ''. */
function utcTime(v: unknown): string {
  if (typeof v !== 'string' || v.length > MAX_SAVE_KEY_LENGTH || !ISO_UTC.test(v)) return '';
  const ms = Date.parse(v);
  // A round trip refuses a date the pattern allows but the calendar has not (2026-02-30).
  return Number.isFinite(ms) && new Date(ms).toISOString() === v ? v : '';
}

/** `v` when it is a non-negative safe integer, else 0. */
function saveRevision(v: unknown): number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;
}

/**
 * Whether `a` was saved strictly after `b`: by `savedAtUtc` when both have
 * one, otherwise by the local `savedAt`, which sorts as text.
 */
function savedAfter(a: SaveSlotMetadata, b: SaveSlotMetadata): boolean {
  if (a.savedAtUtc !== '' && b.savedAtUtc !== '') {
    return Date.parse(a.savedAtUtc) > Date.parse(b.savedAtUtc);
  }
  return a.savedAt > b.savedAt;
}

/**
 * The slot saved most recently (`savedAfter`), or -1 if none. The first
 * existing slot always counts (so a save with an empty savedAt is still found);
 * a later slot wins only when saved strictly after it.
 */
export function mostRecentSaveSlot(storage: SaveStorage): number {
  let best: SaveSlotMetadata | undefined;
  for (let i = 1; i <= SAVE_SLOT_COUNT; i++) {
    let meta: SaveSlotMetadata | undefined;
    try {
      meta = saveSlotMetadata(storage, i);
    } catch {
      continue; // one corrupt slot must not hide the intact ones
    }
    if (meta === undefined) continue;
    if (best === undefined || savedAfter(meta, best)) best = meta;
  }
  return best?.slot ?? -1;
}
