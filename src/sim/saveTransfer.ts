/**
 * Moving a save between devices by file. `exportSave` names and returns a slot's
 * text; `checkImport` decides in memory whether a file is a save the game can
 * read; `importSave` writes an accepted one to a slot as a current-version save
 * that keeps the time it was saved. A refused file never touches the slot.
 */
import {
  SAVE_SLOT_COUNT,
  deserializeSave,
  formatSaveTimestamp,
  serializeStateAt,
  type SaveStorage,
} from './save';
import type { GameState } from './types';

/** The longest save file text, in characters, an import reads. */
export const MAX_IMPORT_CHARS = 2 * 1024 * 1024;

export interface SaveExport {
  fileName: string;
  text: string;
}

export type ImportCheck =
  | { ok: true; day: number; money: number; savedAt: string; version: number }
  | { ok: false; reason: string };

type Refusal = Extract<ImportCheck, { ok: false }>;
type Acceptance = Extract<ImportCheck, { ok: true }>;

const SAVED_AT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** The slot's text and a file name for it; undefined for an empty or unreadable slot. */
export function exportSave(storage: SaveStorage, slot: number): SaveExport | undefined {
  const text = storage.read(slot);
  if (text === undefined) return undefined;
  let day: number;
  try {
    day = deserializeSave(text).day;
  } catch {
    return undefined;
  }
  return { fileName: `bonsai-slot${String(slot)}-day${String(day)}.txt`, text };
}

/** The file's version and its saved time ('' when it has none in the game's format). */
function readHeader(text: string): { savedAt: string; version: number } | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/\0+$/, ''));
  } catch {
    return undefined;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  const version = Number(record.version);
  const savedAt = record.savedAt ?? record.saved_at;
  return {
    version: Number.isFinite(version) ? version : 0,
    savedAt: typeof savedAt === 'string' && SAVED_AT.test(savedAt) ? savedAt : '',
  };
}

function inspect(text: string): { check: Acceptance; state: GameState } | Refusal {
  if (text.length > MAX_IMPORT_CHARS) {
    return { ok: false, reason: 'That file is too large to be a save.' };
  }
  const header = readHeader(text);
  if (header === undefined) {
    return { ok: false, reason: 'That file is not a Bonsai Greenhouse save.' };
  }
  let state: GameState;
  try {
    state = deserializeSave(text);
  } catch {
    return { ok: false, reason: 'That save is damaged or from a version this game cannot read.' };
  }
  return {
    check: { ok: true, day: state.day, money: state.money, ...header },
    state,
  };
}

/** Whether `text` is a save the game can read. Nothing is written. */
export function checkImport(text: string): ImportCheck {
  const result = inspect(text);
  return 'check' in result ? result.check : result;
}

/**
 * Checks `text` and, if accepted, writes it to `slot` as a current-version save
 * keeping its saved time (the time of `now` when it has none). Throws when the
 * write does; a refused file leaves the slot as it was.
 */
export function importSave(
  storage: SaveStorage,
  slot: number,
  text: string,
  now: Date = new Date(),
): ImportCheck {
  if (!Number.isInteger(slot) || slot < 1 || slot > SAVE_SLOT_COUNT) {
    return { ok: false, reason: 'That is not a save slot.' };
  }
  const result = inspect(text);
  if (!('check' in result)) return result;
  const savedAt = result.check.savedAt === '' ? formatSaveTimestamp(now) : result.check.savedAt;
  storage.write(slot, serializeStateAt(result.state, savedAt));
  return { ...result.check, savedAt };
}
