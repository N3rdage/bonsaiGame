import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MAX_SAVE_BRANCHES,
  MAX_SAVE_TREES,
  MemorySaveStorage,
  SAVE_VERSION,
  loadGame,
  saveGame,
  saveSlotMetadata,
  type SaveStorage,
} from './save';
import { MAX_IMPORT_CHARS, checkImport, exportSave, importSave } from './saveTransfer';
import { createNewGameState } from './state';

const DAY14 = readFileSync(
  new URL('./__fixtures__/prototype-save-v1-day14.json', import.meta.url),
  'utf8',
);
const NOW = new Date(2026, 0, 2, 3, 4);

/** A storage that counts its writes. */
class SpyStorage extends MemorySaveStorage {
  writes = 0;
  override write(slot: number, text: string): void {
    this.writes++;
    super.write(slot, text);
  }
}

function savedStorage(): SpyStorage {
  const storage = new SpyStorage();
  const state = createNewGameState();
  state.day = 12;
  saveGame(storage, state, 1, NOW);
  storage.writes = 0;
  return storage;
}

/** A new game's current-version save text, patched by `patch`. */
function newGameFile(patch: (file: Record<string, unknown>) => void): string {
  const file = JSON.parse(JSON.stringify(createNewGameState())) as Record<string, unknown>;
  file.version = SAVE_VERSION;
  file.savedAt = '2026-01-02 03:04';
  patch(file);
  return JSON.stringify(file);
}

function expectRefused(text: string): void {
  const storage = savedStorage();
  storage.write(2, 'previous');
  storage.writes = 0;
  const before = [storage.read(1), storage.read(2), storage.read(3)];
  expect(importSave(storage, 2, text, NOW).ok).toBe(false);
  expect(checkImport(text).ok).toBe(false);
  expect(storage.writes).toBe(0);
  expect([storage.read(1), storage.read(2), storage.read(3)]).toEqual(before);
}

describe('exportSave', () => {
  it('names the file by slot and day and returns the stored text', () => {
    const storage = savedStorage();
    expect(exportSave(storage, 1)).toEqual({
      fileName: 'bonsai-slot1-day12.txt',
      text: storage.read(1),
    });
  });

  it('exports nothing for an empty slot or a corrupt one', () => {
    const storage = savedStorage();
    expect(exportSave(storage, 2)).toBeUndefined();
    storage.write(2, '{not json');
    expect(exportSave(storage, 2)).toBeUndefined();
    storage.write(3, JSON.stringify({ version: 999 }));
    expect(exportSave(storage, 3)).toBeUndefined();
  });
});

describe('importSave', () => {
  it('round-trips a slot into another', () => {
    const storage = savedStorage();
    const file = exportSave(storage, 1);
    expect(file).toBeDefined();
    const result = importSave(storage, 2, file?.text ?? '', new Date(2030, 5, 6, 7, 8));
    expect(result).toMatchObject({ ok: true, day: 12, savedAt: '2026-01-02 03:04' });
    expect(loadGame(storage, 2)).toEqual(loadGame(storage, 1));
  });

  it('imports a prototype save as a current-version save keeping its saved time', () => {
    const storage = new SpyStorage();
    expect(checkImport(DAY14)).toMatchObject({ ok: true, savedAt: '2026-05-08 20:13', version: 1 });
    expect(importSave(storage, 3, DAY14, NOW).ok).toBe(true);
    expect(JSON.parse(storage.read(3) ?? '')).toMatchObject({
      version: SAVE_VERSION,
      savedAt: '2026-05-08 20:13',
    });
    expect(loadGame(storage, 3)).toBeDefined();
  });

  it('stamps the time of now when the file has no valid saved time', () => {
    for (const savedAt of [undefined, '', 'yesterday', 7]) {
      const storage = new SpyStorage();
      const text = newGameFile((f) => {
        f.savedAt = savedAt;
      });
      expect(importSave(storage, 1, text, new Date(2031, 1, 3, 4, 5))).toMatchObject({
        ok: true,
        savedAt: '2031-02-03 04:05',
      });
      expect(JSON.parse(storage.read(1) ?? '')).toMatchObject({ savedAt: '2031-02-03 04:05' });
    }
  });

  it('writes the target slot next revision and keeps a valid UTC saved time', () => {
    const storage = savedStorage();
    saveGame(storage, createNewGameState(), 1, NOW);
    const text = newGameFile((f) => {
      f.savedAtUtc = '2025-12-31T23:00:00.000Z';
      f.revision = 40;
    });
    expect(importSave(storage, 1, text, NOW).ok).toBe(true);
    expect(saveSlotMetadata(storage, 1)).toMatchObject({
      savedAtUtc: '2025-12-31T23:00:00.000Z',
      revision: 3,
    });
    expect(importSave(storage, 3, text, NOW).ok).toBe(true);
    expect(saveSlotMetadata(storage, 3)?.revision).toBe(1);
  });

  it('stamps the UTC time of now when the file has no valid one', () => {
    for (const savedAtUtc of [undefined, '', 'yesterday', 7]) {
      const storage = new SpyStorage();
      storage.write(1, 'corrupt');
      const text = newGameFile((f) => {
        f.savedAtUtc = savedAtUtc;
      });
      expect(importSave(storage, 1, text, NOW).ok).toBe(true);
      expect(saveSlotMetadata(storage, 1)).toMatchObject({
        savedAt: '2026-01-02 03:04',
        savedAtUtc: NOW.toISOString(),
        revision: 1,
      });
    }
  });

  it('refuses malformed and non-object JSON', () => {
    for (const text of ['{not json', '', '[]', '"x"', 'null', '7']) expectRefused(text);
  });

  it('refuses text over the cap before parsing it', () => {
    expect(checkImport('x'.repeat(MAX_IMPORT_CHARS + 1))).toMatchObject({ ok: false });
    expectRefused(newGameFile(() => undefined) + ' '.repeat(MAX_IMPORT_CHARS));
  });

  it('refuses an unknown version', () => {
    expectRefused(
      newGameFile((f) => {
        f.version = 999;
      }),
    );
  });

  it('refuses hostile shapes', () => {
    expectRefused(
      newGameFile((f) => {
        f.trees = Array.from({ length: MAX_SAVE_TREES + 1 }, () => ({}));
      }),
    );
    expectRefused('{"version":6,"trees":[{"__proto__":{"speciesKey":"juniper"}}]}');
    const tree = (JSON.parse(DAY14) as { trees: Record<string, unknown>[] }).trees[0] ?? {};
    tree.branches = Array.from({ length: MAX_SAVE_BRANCHES + 1 }, () => ({}));
    expectRefused(JSON.stringify({ version: 1, trees: [tree] }));
  });

  it('never echoes file contents in a reason', () => {
    const result = checkImport('{"secret-marker": ');
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('secret-marker');
  });

  it('refuses a slot outside 1..3 or not an integer', () => {
    for (const slot of [0, 4, 1.5, -1, Number.NaN]) {
      const storage = new SpyStorage();
      expect(importSave(storage, slot, DAY14, NOW).ok).toBe(false);
      expect(storage.writes).toBe(0);
    }
  });

  it('lets a failing write throw', () => {
    const storage: SaveStorage = {
      read: () => undefined,
      write: () => {
        throw new Error('quota');
      },
      remove: () => undefined,
    };
    expect(() => importSave(storage, 1, DAY14, NOW)).toThrow('quota');
  });
});
