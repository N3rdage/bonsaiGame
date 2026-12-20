/**
 * The save sync routes against an in-memory store: the environment gate, the
 * player and role check, slot and body validation, the size cap, keeping each
 * player's saves apart and the revision rule, racing puts included.
 */
import { describe, expect, it, vi } from 'vitest';
import { MAX_SAVE_CHARS, SAVE_SYNC_ENABLED_SETTING, SAVE_SYNC_STORAGE_SETTING } from './config.js';
import { handleHealth, handleSaves, type SaveRequest } from './handlers.js';
import { CLIENT_PRINCIPAL_HEADER } from './principal.js';
import type { SaveStore, StoredSave, WriteResult } from './saveStore.js';

/** A store in a map whose write checks and sets in one step, as the table's conditional write does. */
class MemorySaveStore implements SaveStore {
  readonly rows = new Map<string, StoredSave>();

  read(userId: string, slot: number): Promise<StoredSave | undefined> {
    return Promise.resolve(this.rows.get(`${userId}|${String(slot)}`));
  }

  write(
    userId: string,
    slot: number,
    save: StoredSave,
    expectedRevision: number,
  ): Promise<WriteResult> {
    const key = `${userId}|${String(slot)}`;
    if ((this.rows.get(key)?.revision ?? 0) !== expectedRevision)
      return Promise.resolve('conflict');
    this.rows.set(key, save);
    return Promise.resolve('written');
  }
}

const PROD = {
  [SAVE_SYNC_ENABLED_SETTING]: 'true',
  [SAVE_SYNC_STORAGE_SETTING]: 'UseDevelopmentStorage=true',
};

function principal(
  userId: string,
  roles: string[] = ['anonymous', 'authenticated', 'syncer'],
): string {
  return Buffer.from(JSON.stringify({ userId, userRoles: roles }), 'utf8').toString('base64');
}

function request(
  method: string,
  slot: string | undefined,
  options: { auth?: string | null; body?: string } = {},
): SaveRequest {
  const auth = options.auth === undefined ? principal('alice') : options.auth;
  return {
    method,
    slot,
    header: (name) => (name === CLIENT_PRINCIPAL_HEADER ? auth : null),
    bodyText: () => Promise.resolve(options.body ?? ''),
  };
}

function put(slot: string, text: string, baseRevision: number, auth?: string): SaveRequest {
  return request('PUT', slot, {
    body: JSON.stringify({ text, baseRevision }),
    ...(auth === undefined ? {} : { auth }),
  });
}

function setup(): {
  store: MemorySaveStore;
  open: ReturnType<typeof vi.fn<(c: string) => SaveStore>>;
} {
  const store = new MemorySaveStore();
  return { store, open: vi.fn<(c: string) => SaveStore>(() => store) };
}

describe('handleSaves environment gate', () => {
  it('refuses without the production settings and never opens storage', async () => {
    const { store, open } = setup();
    for (const settings of [
      {},
      { [SAVE_SYNC_STORAGE_SETTING]: 'conn' },
      { [SAVE_SYNC_ENABLED_SETTING]: 'true' },
    ]) {
      expect((await handleSaves(request('GET', '1'), settings, open)).status).toBe(503);
      expect((await handleSaves(put('1', 'save', 0), settings, open)).status).toBe(503);
    }
    expect(open).not.toHaveBeenCalled();
    expect(store.rows.size).toBe(0);
  });

  it('opens storage with the configured connection', async () => {
    const { open } = setup();
    await handleSaves(request('GET', '1'), PROD, open);
    expect(open).toHaveBeenCalledWith('UseDevelopmentStorage=true');
  });
});

describe('handleSaves sign-in and role', () => {
  it('answers 401 with no principal header', async () => {
    const { open } = setup();
    expect((await handleSaves(request('GET', '1', { auth: null }), PROD, open)).status).toBe(401);
    expect(open).not.toHaveBeenCalled();
  });

  it('answers 401 with a malformed principal header', async () => {
    const { open } = setup();
    expect((await handleSaves(request('GET', '1', { auth: '%%%' }), PROD, open)).status).toBe(401);
    const noUser = Buffer.from('{"userRoles":["syncer"]}').toString('base64');
    expect((await handleSaves(request('GET', '1', { auth: noUser }), PROD, open)).status).toBe(401);
    expect(open).not.toHaveBeenCalled();
  });

  it('answers 403 without the syncer role', async () => {
    const { open } = setup();
    const auth = principal('alice', ['anonymous', 'authenticated']);
    expect((await handleSaves(request('GET', '1', { auth }), PROD, open)).status).toBe(403);
    expect((await handleSaves(put('1', 'save', 0, auth), PROD, open)).status).toBe(403);
    expect(open).not.toHaveBeenCalled();
  });
});

describe('handleSaves requests', () => {
  it('accepts slots 1 to 3 only', async () => {
    const { open } = setup();
    for (const slot of ['0', '4', '-1', '1.5', 'one', '01x', '', undefined]) {
      expect((await handleSaves(request('GET', slot), PROD, open)).status).toBe(400);
    }
    for (const slot of ['1', '2', '3']) {
      expect((await handleSaves(request('GET', slot), PROD, open)).status).toBe(404);
    }
  });

  it('answers 400 to a malformed put body', async () => {
    const { store, open } = setup();
    const bodies = [
      '',
      'not json',
      '[]',
      'null',
      '{"text":"save"}',
      '{"baseRevision":0}',
      '{"text":1,"baseRevision":0}',
      '{"text":"save","baseRevision":-1}',
      '{"text":"save","baseRevision":1.5}',
      '{"text":"save","baseRevision":"0"}',
    ];
    for (const body of bodies) {
      expect((await handleSaves(request('PUT', '1', { body }), PROD, open)).status).toBe(400);
    }
    expect(store.rows.size).toBe(0);
  });

  it('answers 413 to a save over the size cap', async () => {
    const { store, open } = setup();
    expect(
      (await handleSaves(put('1', 'x'.repeat(MAX_SAVE_CHARS + 1), 0), PROD, open)).status,
    ).toBe(413);
    const huge = request('PUT', '1', { body: 'x'.repeat(2 * MAX_SAVE_CHARS + 2048) });
    expect((await handleSaves(huge, PROD, open)).status).toBe(413);
    expect(store.rows.size).toBe(0);
    expect((await handleSaves(put('1', 'x'.repeat(MAX_SAVE_CHARS), 0), PROD, open)).status).toBe(
      200,
    );
  });

  it('answers 413 when the store cannot fit the save', async () => {
    const store: SaveStore = {
      read: () => Promise.resolve(undefined),
      write: () => Promise.resolve('too-large'),
    };
    expect((await handleSaves(put('1', 'save', 0), PROD, () => store)).status).toBe(413);
  });

  it('answers 405 to another method', async () => {
    const { open } = setup();
    expect((await handleSaves(request('DELETE', '1'), PROD, open)).status).toBe(405);
  });
});

describe('handleSaves revisions', () => {
  it('writes a first save from revision 0 and serves it back', async () => {
    const { open } = setup();
    expect(await handleSaves(put('2', 'first', 0), PROD, open)).toEqual({
      status: 200,
      body: { revision: 1 },
    });
    expect(await handleSaves(request('GET', '2'), PROD, open)).toEqual({
      status: 200,
      body: { text: 'first', revision: 1 },
    });
  });

  it('writes when the base revision matches the stored one', async () => {
    const { store, open } = setup();
    await handleSaves(put('1', 'one', 0), PROD, open);
    expect(await handleSaves(put('1', 'two', 1), PROD, open)).toEqual({
      status: 200,
      body: { revision: 2 },
    });
    expect(store.rows.get('alice|1')).toEqual({ text: 'two', revision: 2 });
  });

  it('answers 409 with the stored revision on a mismatch and keeps the stored save', async () => {
    const { store, open } = setup();
    await handleSaves(put('1', 'one', 0), PROD, open);
    await handleSaves(put('1', 'two', 1), PROD, open);
    expect(await handleSaves(put('1', 'stale', 1), PROD, open)).toEqual({
      status: 409,
      body: { revision: 2 },
    });
    expect(await handleSaves(put('1', 'ahead', 5), PROD, open)).toEqual({
      status: 409,
      body: { revision: 2 },
    });
    expect(await handleSaves(put('1', 'fresh', 0), PROD, open)).toEqual({
      status: 409,
      body: { revision: 2 },
    });
    expect(store.rows.get('alice|1')).toEqual({ text: 'two', revision: 2 });
  });

  it('lets only one of two racing puts from the same revision land', async () => {
    const { store, open } = setup();
    const results = await Promise.all([
      handleSaves(put('1', 'phone', 0), PROD, open),
      handleSaves(put('1', 'laptop', 0), PROD, open),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)?.body).toEqual({ revision: 1 });
    const winner = results[0].status === 200 ? 'phone' : 'laptop';
    expect(store.rows.get('alice|1')).toEqual({ text: winner, revision: 1 });
  });
});

describe('handleSaves keeps players apart', () => {
  it('never serves one player another player’s save', async () => {
    const { open } = setup();
    const alice = principal('alice');
    const bob = principal('bob');
    await handleSaves(put('1', 'alice save', 0, alice), PROD, open);
    expect((await handleSaves(request('GET', '1', { auth: bob }), PROD, open)).status).toBe(404);
    expect(await handleSaves(put('1', 'bob save', 0, bob), PROD, open)).toEqual({
      status: 200,
      body: { revision: 1 },
    });
    expect((await handleSaves(request('GET', '1', { auth: alice }), PROD, open)).body).toEqual({
      text: 'alice save',
      revision: 1,
    });
    expect((await handleSaves(request('GET', '1', { auth: bob }), PROD, open)).body).toEqual({
      text: 'bob save',
      revision: 1,
    });
  });
});

describe('handleHealth', () => {
  it('answers 200 without settings or storage', () => {
    expect(handleHealth().status).toBe(200);
  });
});
