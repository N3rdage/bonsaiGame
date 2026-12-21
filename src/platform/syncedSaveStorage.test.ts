import { describe, expect, it } from 'vitest';
import { MemorySaveStorage, saveGame, slotRevision } from '../sim/save';
import { MAX_IMPORT_CHARS } from '../sim/saveTransfer';
import { createNewGameState } from '../sim/state';
import type { CloudSave, PutResult, SaveSyncApi } from './saveSyncApi';
import {
  LocalStorageSyncRecordStore,
  SyncedSaveStorage,
  type SyncRecord,
  type SyncRecordStore,
} from './syncedSaveStorage';

class FakeServer implements SaveSyncApi {
  readonly saves = new Map<number, CloudSave>();
  down = false;
  /** Runs once inside the next put, before the revision check: another device pushing. */
  beforePut: (() => void) | undefined;

  get(slot: number): Promise<CloudSave | undefined> {
    if (this.down) return Promise.reject(new Error('offline'));
    return Promise.resolve(this.saves.get(slot));
  }

  put(slot: number, text: string, baseRevision: number): Promise<PutResult> {
    if (this.down) return Promise.reject(new Error('offline'));
    this.beforePut?.();
    this.beforePut = undefined;
    const current = this.saves.get(slot)?.revision ?? 0;
    if (current !== baseRevision) return Promise.resolve({ ok: false, conflict: true });
    this.saves.set(slot, { text, revision: current + 1 });
    return Promise.resolve({ ok: true, revision: current + 1 });
  }
}

class MemoryRecords implements SyncRecordStore {
  readonly records = new Map<number, SyncRecord>();
  read(slot: number): SyncRecord | undefined {
    return this.records.get(slot);
  }
  write(slot: number, record: SyncRecord): void {
    this.records.set(slot, record);
  }
  remove(slot: number): void {
    this.records.delete(slot);
  }
}

function setup() {
  const local = new MemorySaveStorage();
  const server = new FakeServer();
  const records = new MemoryRecords();
  return { local, server, records, synced: new SyncedSaveStorage(local, server, records) };
}

function saveAt(storage: MemorySaveStorage, day: number, slot = 1): string {
  const state = createNewGameState();
  state.day = day;
  saveGame(storage, state, slot, new Date(Date.UTC(2026, 0, day)));
  return storage.read(slot) ?? '';
}

/** A cloud text from another device, at `day`. */
function otherDevice(day: number): string {
  return saveAt(new MemorySaveStorage(), day);
}

describe('SyncedSaveStorage local passthrough', () => {
  it('reads, writes and removes locally even when the server is down', () => {
    const { local, server, synced } = setup();
    server.down = true;
    synced.write(1, 'x');
    expect(synced.read(1)).toBe('x');
    expect(local.read(1)).toBe('x');
    synced.remove(1);
    expect(local.read(1)).toBeUndefined();
  });

  it('remove clears the slot record, so the next sync takes the cloud copy back', async () => {
    const { local, server, records, synced } = setup();
    saveAt(local, 3);
    await synced.sync(1);
    expect(records.read(1)).toBeDefined();
    synced.remove(1);
    expect(records.read(1)).toBeUndefined();
    expect(await synced.sync(1)).toEqual({ kind: 'pulled' });
    expect(local.read(1)).toBe(server.saves.get(1)?.text);
  });
});

describe('SyncedSaveStorage.sync', () => {
  it('pushes the first local save', async () => {
    const { local, server, records, synced } = setup();
    const text = saveAt(local, 3);
    expect(await synced.sync(1)).toEqual({ kind: 'pushed' });
    expect(server.saves.get(1)).toEqual({ text, revision: 1 });
    expect(records.read(1)).toEqual({ localRevision: 1, cloudRevision: 1 });
  });

  it('is in sync when neither side moved, and with nothing anywhere', async () => {
    const { local, synced } = setup();
    expect(await synced.sync(1)).toEqual({ kind: 'in-sync' });
    saveAt(local, 3);
    await synced.sync(1);
    expect(await synced.sync(1)).toEqual({ kind: 'in-sync' });
  });

  it('pushes when only local moved', async () => {
    const { local, server, records, synced } = setup();
    saveAt(local, 3);
    await synced.sync(1);
    const text = saveAt(local, 4);
    expect(await synced.sync(1)).toEqual({ kind: 'pushed' });
    expect(server.saves.get(1)).toEqual({ text, revision: 2 });
    expect(records.read(1)).toEqual({ localRevision: 2, cloudRevision: 2 });
  });

  it('pulls when only the cloud moved', async () => {
    const { local, server, records, synced } = setup();
    saveAt(local, 3);
    await synced.sync(1);
    const text = otherDevice(9);
    server.saves.set(1, { text, revision: 2 });
    expect(await synced.sync(1)).toEqual({ kind: 'pulled' });
    expect(local.read(1)).toBe(text);
    expect(records.read(1)).toEqual({
      localRevision: slotRevision(local, 1),
      cloudRevision: 2,
    });
  });

  it('reports both sides and writes nothing when both moved', async () => {
    const { local, server, records, synced } = setup();
    saveAt(local, 3);
    await synced.sync(1);
    const localText = saveAt(local, 4);
    const cloudText = otherDevice(9);
    server.saves.set(1, { text: cloudText, revision: 2 });
    const recordBefore = records.read(1);
    const outcome = await synced.sync(1);
    expect(outcome).toEqual({
      kind: 'conflict',
      local: {
        day: 4,
        savedAt: expect.any(String) as string,
        savedAtUtc: '2026-01-04T00:00:00.000Z',
        revision: 2,
      },
      cloud: {
        day: 9,
        savedAt: expect.any(String) as string,
        savedAtUtc: '2026-01-09T00:00:00.000Z',
        revision: 2,
      },
    });
    expect(local.read(1)).toBe(localText);
    expect(server.saves.get(1)?.text).toBe(cloudText);
    expect(records.read(1)).toEqual(recordBefore);
  });

  it('is a conflict on first sync when both sides hold different saves', async () => {
    const { local, server, synced } = setup();
    saveAt(local, 3);
    server.saves.set(1, { text: otherDevice(9), revision: 5 });
    expect((await synced.sync(1)).kind).toBe('conflict');
  });

  it('is offline when the API throws, leaving local and the record alone', async () => {
    const { local, server, records, synced } = setup();
    const text = saveAt(local, 3);
    server.down = true;
    expect(await synced.sync(1)).toEqual({ kind: 'offline' });
    expect(local.read(1)).toBe(text);
    expect(records.read(1)).toBeUndefined();
  });

  it('refuses a hostile cloud copy and keeps the local save', async () => {
    const hostile = [
      'not json at all',
      '"just a string"',
      'x'.repeat(MAX_IMPORT_CHARS + 1),
      JSON.stringify({ version: 999 }),
    ];
    for (const text of hostile) {
      const { local, server, records, synced } = setup();
      const mine = saveAt(local, 3);
      server.saves.set(1, { text, revision: 1 });
      expect((await synced.sync(1)).kind).toBe('refused');
      expect(local.read(1)).toBe(mine);
      expect(records.read(1)).toBeUndefined();
    }
  });

  it('refuses a hostile cloud copy when both moved instead of reporting a conflict', async () => {
    const { local, server, synced } = setup();
    saveAt(local, 3);
    await synced.sync(1);
    saveAt(local, 4);
    server.saves.set(1, { text: 'garbage', revision: 2 });
    expect((await synced.sync(1)).kind).toBe('refused');
  });

  it('refuses a hostile cloud copy with no local save and writes nothing', async () => {
    const { local, server, synced } = setup();
    server.saves.set(1, { text: 'garbage', revision: 1 });
    expect((await synced.sync(1)).kind).toBe('refused');
    expect(local.read(1)).toBeUndefined();
  });

  it('does not push a damaged local save', async () => {
    const { local, server, synced } = setup();
    local.write(1, 'garbage');
    expect((await synced.sync(1)).kind).toBe('refused');
    expect(server.saves.size).toBe(0);
  });

  it('refuses a damaged local save when both moved, writing nothing', async () => {
    const { local, server, records, synced } = setup();
    saveAt(local, 3);
    await synced.sync(1);
    local.write(1, 'garbage');
    server.saves.set(1, { text: otherDevice(9), revision: 2 });
    const recordBefore = records.read(1);
    expect((await synced.sync(1)).kind).toBe('refused');
    expect(local.read(1)).toBe('garbage');
    expect(server.saves.get(1)?.revision).toBe(2);
    expect(records.read(1)).toEqual(recordBefore);
  });

  it('still counts a save made while a push is in flight as moved', async () => {
    const { local, server, records, synced } = setup();
    saveAt(local, 3);
    server.beforePut = () => {
      saveAt(local, 4);
    };
    expect(await synced.sync(1)).toEqual({ kind: 'pushed' });
    expect(records.read(1)).toEqual({ localRevision: 1, cloudRevision: 1 });
    const newer = local.read(1);
    expect(await synced.sync(1)).toEqual({ kind: 'pushed' });
    expect(server.saves.get(1)).toEqual({ text: newer, revision: 2 });
  });

  it('pushes again when the cloud copy is gone, whether or not local moved', async () => {
    for (const moved of [false, true]) {
      const { local, server, records, synced } = setup();
      saveAt(local, 3);
      await synced.sync(1);
      server.saves.clear();
      if (moved) saveAt(local, 4);
      expect(await synced.sync(1)).toEqual({ kind: 'pushed' });
      expect(server.saves.get(1)).toEqual({ text: local.read(1), revision: 1 });
      expect(records.read(1)).toEqual({ localRevision: slotRevision(local, 1), cloudRevision: 1 });
    }
  });

  it('pushes on revision 0 when a put loses and the cloud copy is then gone', async () => {
    const { local, server, records, synced } = setup();
    saveAt(local, 3);
    await synced.sync(1);
    const text = saveAt(local, 4);
    server.beforePut = () => {
      server.saves.set(1, { text: otherDevice(9), revision: 7 });
    };
    const get = server.get.bind(server);
    let gets = 0;
    server.get = (slot) => {
      gets += 1;
      if (gets === 2) server.saves.delete(slot);
      return get(slot);
    };
    expect(await synced.sync(1)).toEqual({ kind: 'pushed' });
    expect(server.saves.get(1)).toEqual({ text, revision: 1 });
    expect(records.read(1)).toEqual({ localRevision: 2, cloudRevision: 1 });
  });

  it('is in sync, not a conflict, when both sides hold the same text', async () => {
    const { local, server, records, synced } = setup();
    const text = saveAt(local, 3);
    server.saves.set(1, { text, revision: 4 });
    expect(await synced.sync(1)).toEqual({ kind: 'in-sync' });
    expect(records.read(1)).toEqual({ localRevision: 1, cloudRevision: 4 });
    expect(await synced.sync(1)).toEqual({ kind: 'in-sync' });
  });

  it('turns a put conflict into a conflict outcome after one more get', async () => {
    const { local, server, records, synced } = setup();
    saveAt(local, 3);
    await synced.sync(1);
    saveAt(local, 4);
    server.beforePut = () => {
      server.saves.set(1, { text: otherDevice(9), revision: 2 });
    };
    const outcome = await synced.sync(1);
    expect(outcome).toMatchObject({ kind: 'conflict', cloud: { day: 9, revision: 2 } });
    expect(records.read(1)).toEqual({ localRevision: 1, cloudRevision: 1 });
  });
});

describe('SyncedSaveStorage resolution', () => {
  it('keepLocal overwrites the cloud copy and records both revisions', async () => {
    const { local, server, records, synced } = setup();
    const text = saveAt(local, 4);
    server.saves.set(1, { text: otherDevice(9), revision: 5 });
    expect(await synced.keepLocal(1)).toEqual({ kind: 'pushed' });
    expect(server.saves.get(1)).toEqual({ text, revision: 6 });
    expect(records.read(1)).toEqual({ localRevision: 1, cloudRevision: 6 });
    expect(await synced.sync(1)).toEqual({ kind: 'in-sync' });
  });

  it('keepLocal is refused with no local save and offline when the server is down', async () => {
    const { local, server, synced } = setup();
    expect((await synced.keepLocal(1)).kind).toBe('refused');
    saveAt(local, 4);
    server.down = true;
    expect(await synced.keepLocal(1)).toEqual({ kind: 'offline' });
  });

  it('takeCloud overwrites the local save and records both revisions', async () => {
    const { local, server, records, synced } = setup();
    saveAt(local, 4);
    const text = otherDevice(9);
    server.saves.set(1, { text, revision: 5 });
    expect(await synced.takeCloud(1)).toEqual({ kind: 'pulled' });
    expect(local.read(1)).toBe(text);
    expect(records.read(1)).toEqual({ localRevision: slotRevision(local, 1), cloudRevision: 5 });
    expect(await synced.sync(1)).toEqual({ kind: 'in-sync' });
  });

  it('takeCloud refuses a missing or hostile cloud copy and keeps local', async () => {
    const { local, server, synced } = setup();
    const mine = saveAt(local, 4);
    expect((await synced.takeCloud(1)).kind).toBe('refused');
    server.saves.set(1, { text: 'garbage', revision: 1 });
    expect((await synced.takeCloud(1)).kind).toBe('refused');
    expect(local.read(1)).toBe(mine);
  });
});

describe('SyncedSaveStorage one operation per slot', () => {
  /** A server whose gets wait until `release` is called. */
  function heldSetup() {
    const s = setup();
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const get = s.server.get.bind(s.server);
    s.server.get = async (slot) => {
      await held;
      return get(slot);
    };
    return { ...s, release };
  }

  it('is busy while a sync is under way, and answers busy to a second call without writing', async () => {
    const { local, server, synced, release } = heldSetup();
    const mine = saveAt(local, 4);
    server.saves.set(1, { text: otherDevice(9), revision: 3 });
    const first = synced.sync(1);
    expect(synced.busy(1)).toBe(true);
    expect(synced.busy(2)).toBe(false);
    expect(await synced.takeCloud(1)).toEqual({ kind: 'busy' });
    expect(await synced.keepLocal(1)).toEqual({ kind: 'busy' });
    expect(await synced.sync(1)).toEqual({ kind: 'busy' });
    expect(local.read(1)).toBe(mine);
    release();
    expect((await first).kind).toBe('conflict');
    expect(synced.busy(1)).toBe(false);
  });

  it('is no longer busy after an operation that fails', async () => {
    const { server, synced } = setup();
    server.down = true;
    expect((await synced.sync(1)).kind).toBe('offline');
    expect(synced.busy(1)).toBe(false);
  });
});

describe('LocalStorageSyncRecordStore', () => {
  it('reads a malformed record as none', () => {
    const data = new Map<string, string>();
    const fake = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true });
    try {
      const store = new LocalStorageSyncRecordStore();
      store.write(1, { localRevision: 2, cloudRevision: 3 });
      expect(data.get('bonsai.sync.1')).toBe('{"localRevision":2,"cloudRevision":3}');
      expect(store.read(1)).toEqual({ localRevision: 2, cloudRevision: 3 });
      for (const bad of [
        'nope',
        'null',
        '[]',
        '{"localRevision":-1,"cloudRevision":1}',
        '{"localRevision":1}',
      ]) {
        data.set('bonsai.sync.1', bad);
        expect(store.read(1)).toBeUndefined();
      }
      store.remove(1);
      expect(data.has('bonsai.sync.1')).toBe(false);
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });
});
