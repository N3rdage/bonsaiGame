/**
 * The server side of save sync as the client sees it: one save text per slot
 * with a server-owned revision counter. `FetchSaveSyncApi` talks to
 * same-origin `/api/saves/{slot}` with a relative URL, so the content policy
 * stays `connect-src 'self'`.
 */

import { SAVE_SLOT_COUNT } from '../sim/save';

/** A save held by the server. `revision` is the server's counter for the slot (0 = none). */
export interface CloudSave {
  text: string;
  revision: number;
}

/** A put either lands and returns the new revision, or loses to a newer cloud copy. */
export type PutResult = { ok: true; revision: number } | { ok: false; conflict: true };

export interface SaveSyncApi {
  /** The slot's cloud save, undefined when there is none. Throws when the server cannot be reached or answers badly. */
  get(slot: number): Promise<CloudSave | undefined>;
  /** Stores `text` only when the server's revision for the slot equals `baseRevision`. Throws like `get`. */
  put(slot: number, text: string, baseRevision: number): Promise<PutResult>;
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

function checkSlot(slot: number): void {
  if (!Number.isInteger(slot) || slot < 1 || slot > SAVE_SLOT_COUNT) {
    throw new RangeError(`Save slot ${String(slot)} is out of range`);
  }
}

function isRevision(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

async function jsonBody(res: Response): Promise<Record<string, unknown>> {
  const body = (await res.json()) as unknown;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new Error('Save sync answered with an unexpected body');
  }
  return body as Record<string, unknown>;
}

function url(slot: number): string {
  return `/api/saves/${String(slot)}`;
}

/** SaveSyncApi over `fetch`. Every failure, including a wrong-shaped answer, throws. */
export class FetchSaveSyncApi implements SaveSyncApi {
  private readonly fetchFn: FetchFn;

  constructor(fetchFn: FetchFn = globalThis.fetch.bind(globalThis)) {
    this.fetchFn = fetchFn;
  }

  async get(slot: number): Promise<CloudSave | undefined> {
    checkSlot(slot);
    const res = await this.fetchFn(url(slot), { credentials: 'same-origin' });
    if (res.status === 404) return undefined;
    if (res.status !== 200) {
      throw new Error(`Save sync GET failed with status ${String(res.status)}`);
    }
    const body = await jsonBody(res);
    if (typeof body.text !== 'string' || !isRevision(body.revision)) {
      throw new Error('Save sync answered with an unexpected body');
    }
    return { text: body.text, revision: body.revision };
  }

  async put(slot: number, text: string, baseRevision: number): Promise<PutResult> {
    checkSlot(slot);
    const res = await this.fetchFn(url(slot), {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, baseRevision }),
    });
    if (res.status === 409) return { ok: false, conflict: true };
    if (res.status !== 200) {
      throw new Error(`Save sync PUT failed with status ${String(res.status)}`);
    }
    const body = await jsonBody(res);
    if (!isRevision(body.revision)) throw new Error('Save sync answered with an unexpected body');
    return { ok: true, revision: body.revision };
  }
}
