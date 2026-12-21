import { describe, expect, it } from 'vitest';
import type { SaveSyncApi } from '../platform/saveSyncApi';
import { SyncedSaveStorage, type SyncOutcome, type SyncSide } from '../platform/syncedSaveStorage';
import { MemorySaveStorage, saveGame } from '../sim/save';
import { createNewGameState } from '../sim/state';
import {
  conflictSideText,
  loadSlotForPlay,
  slotSyncStatus,
  syncBlocksSlot,
  syncButtonLabel,
  syncOutcomeEffect,
  syncRowSuffix,
  withSlotSync,
} from './syncSlots';

const SIDE: SyncSide = { day: 3, savedAt: '2026-12-21 09:30', savedAtUtc: '', revision: 4 };

describe('slotSyncStatus', () => {
  it.each<[SyncOutcome, string]>([
    [{ kind: 'in-sync' }, 'synced'],
    [{ kind: 'pushed' }, 'synced'],
    [{ kind: 'pulled' }, 'synced'],
    [{ kind: 'conflict', local: SIDE, cloud: SIDE }, 'conflict'],
    [{ kind: 'offline' }, 'offline'],
    [{ kind: 'refused', reason: 'bad' }, ''],
    [{ kind: 'busy' }, 'waiting'],
  ])('%o reads %s', (outcome, status) => {
    expect(slotSyncStatus(outcome)).toBe(status);
  });
});

describe('syncBlocksSlot', () => {
  /** A synced storage whose cloud never answers, so a started sync stays under way. */
  function hangingStorage(): SyncedSaveStorage {
    const api: SaveSyncApi = {
      get: () => new Promise<never>(() => undefined),
      put: () => new Promise<never>(() => undefined),
    };
    return new SyncedSaveStorage(new MemorySaveStorage(), api, {
      read: () => undefined,
      write: () => undefined,
      remove: () => undefined,
    });
  }

  it('blocks only a slot whose sync is under way, so it is not played or written', () => {
    const storage = hangingStorage();
    expect(syncBlocksSlot(storage, 1)).toBe('');
    void storage.sync(1);
    expect(syncBlocksSlot(storage, 1)).toBe('Slot 1 is still syncing; try again in a moment');
    expect(syncBlocksSlot(storage, 2)).toBe('');
  });

  it('never blocks storage that does not sync', () => {
    expect(syncBlocksSlot(new MemorySaveStorage(), 1)).toBe('');
  });
});

describe('loadSlotForPlay', () => {
  function storageWithSlot2(get: SaveSyncApi['get']): SyncedSaveStorage {
    const local = new MemorySaveStorage();
    saveGame(local, createNewGameState(), 2, new Date(2026, 0, 1, 9, 0));
    const api: SaveSyncApi = { get, put: () => new Promise<never>(() => undefined) };
    return new SyncedSaveStorage(local, api, {
      read: () => undefined,
      write: () => undefined,
      remove: () => undefined,
    });
  }

  it('loads a saved slot that is not syncing', () => {
    const loaded = loadSlotForPlay(
      storageWithSlot2(() => new Promise<never>(() => undefined)),
      2,
    );
    expect('state' in loaded).toBe(true);
  });

  it('refuses a slot whose sync is under way, before reading it', () => {
    const storage = storageWithSlot2(() => new Promise<never>(() => undefined));
    void storage.sync(2);
    expect(loadSlotForPlay(storage, 2)).toEqual({
      message: 'Slot 2 is still syncing; try again in a moment',
    });
  });

  it('says it could not load an empty slot', () => {
    expect(loadSlotForPlay(new MemorySaveStorage(), 3)).toEqual({
      message: 'Could not load slot 3',
    });
  });
});

describe('withSlotSync', () => {
  it('sets only the 1-based slot and leaves the input alone', () => {
    const before = ['waiting', 'waiting', 'waiting'] as const;
    expect(withSlotSync(before, 2, 'synced')).toEqual(['waiting', 'synced', 'waiting']);
    expect(before).toEqual(['waiting', 'waiting', 'waiting']);
  });
});

describe('syncOutcomeEffect', () => {
  it('rereads the rows after a pull', () => {
    expect(syncOutcomeEffect({ kind: 'pulled' })).toEqual({ reread: true, message: '' });
  });

  it("shows a refusal's reason", () => {
    expect(syncOutcomeEffect({ kind: 'refused', reason: 'Not a save' })).toEqual({
      reread: false,
      message: 'Not a save',
    });
  });

  it('asks nothing of a push', () => {
    expect(syncOutcomeEffect({ kind: 'pushed' })).toEqual({ reread: false, message: '' });
  });
});

describe('row and button text', () => {
  it('suffixes a status, nothing for none', () => {
    expect(syncRowSuffix('conflict')).toBe(' · conflict');
    expect(syncRowSuffix('')).toBe('');
  });

  it('labels the sign-in button by session', () => {
    expect(syncButtonLabel({ signedIn: false, syncer: false })).toBe('Sign in to sync');
    expect(syncButtonLabel({ signedIn: true, syncer: false })).toBe('Signed in · Sign out');
  });

  it('describes a side of a conflict', () => {
    expect(conflictSideText(SIDE)).toBe('day 3, saved 2026-12-21 09:30');
    expect(conflictSideText({ ...SIDE, savedAt: '' })).toBe('day 3, saved time unknown');
  });
});
