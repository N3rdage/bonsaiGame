/**
 * The save sync routes as plain functions over a request-like input and a
 * `SaveStore`, so every rule is unit-tested without the Functions host:
 * the environment gate, the signed-in player and role check, slot and body
 * validation, the size cap and the revision rule (a put lands only on the
 * revision it was based on). `functions/index.ts` registers them with the host.
 */
import {
  MAX_SAVE_CHARS,
  SAVE_SLOT_COUNT,
  SYNCER_ROLE,
  syncStorageConnection,
  type AppSettings,
} from './config.js';
import { CLIENT_PRINCIPAL_HEADER, parseClientPrincipal } from './principal.js';
import type { SaveStore } from './saveStore.js';

export interface SaveRequest {
  method: string;
  /** The `{slot}` route parameter as the host passed it. */
  slot: string | undefined;
  header(name: string): string | null;
  bodyText(): Promise<string>;
}

export interface ApiResponse {
  status: number;
  body: Record<string, unknown>;
}

/** Opens the store for a connection string; called only once a request passes the environment gate. */
export type OpenStore = (connection: string) => SaveStore;

// JSON escaping can at most double a save's text; anything longer is over the cap before parsing.
const MAX_BODY_CHARS = 2 * MAX_SAVE_CHARS + 1024;

function error(status: number, message: string): ApiResponse {
  return { status, body: { error: message } };
}

function parseSlot(raw: string | undefined): number | undefined {
  if (raw === undefined || !/^[0-9]+$/.test(raw)) return undefined;
  const slot = Number(raw);
  return slot >= 1 && slot <= SAVE_SLOT_COUNT ? slot : undefined;
}

function isRevision(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

type PutBody = { text: string; baseRevision: number } | ApiResponse;

function parsePutBody(raw: string): PutBody {
  if (raw.length > MAX_BODY_CHARS) return error(413, 'Save is too large');
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return error(400, 'Body is not JSON');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return error(400, 'Body is not an object');
  }
  const { text, baseRevision } = body as Record<string, unknown>;
  if (typeof text !== 'string' || !isRevision(baseRevision)) {
    return error(400, 'Body needs text and baseRevision');
  }
  if (text.length > MAX_SAVE_CHARS) return error(413, 'Save is too large');
  return { text, baseRevision };
}

async function getSave(store: SaveStore, userId: string, slot: number): Promise<ApiResponse> {
  const save = await store.read(userId, slot);
  if (save === undefined) return error(404, 'No save in this slot');
  return { status: 200, body: { text: save.text, revision: save.revision } };
}

async function putSave(
  store: SaveStore,
  userId: string,
  slot: number,
  req: SaveRequest,
): Promise<ApiResponse> {
  const body = parsePutBody(await req.bodyText());
  if ('status' in body) return body;
  const stored = (await store.read(userId, slot))?.revision ?? 0;
  if (stored !== body.baseRevision) return { status: 409, body: { revision: stored } };
  const revision = body.baseRevision + 1;
  const result = await store.write(userId, slot, { text: body.text, revision }, body.baseRevision);
  if (result === 'written') return { status: 200, body: { revision } };
  if (result === 'too-large') return error(413, 'Save is too large');
  // Another put landed between the read and the write: report the revision it left.
  const winner = (await store.read(userId, slot))?.revision ?? 0;
  return { status: 409, body: { revision: winner } };
}

/** `GET` and `PUT /api/saves/{slot}`. */
export async function handleSaves(
  req: SaveRequest,
  settings: AppSettings,
  openStore: OpenStore,
): Promise<ApiResponse> {
  const connection = syncStorageConnection(settings);
  if (connection === undefined) return error(503, 'Save sync is not available here');
  const principal = parseClientPrincipal(req.header(CLIENT_PRINCIPAL_HEADER));
  if (principal === undefined) return error(401, 'Sign in to sync saves');
  if (!principal.userRoles.includes(SYNCER_ROLE))
    return error(403, 'This account may not sync saves');
  const slot = parseSlot(req.slot);
  if (slot === undefined) return error(400, 'Slot must be 1 to 3');
  const store = openStore(connection);
  if (req.method === 'GET') return getSave(store, principal.userId, slot);
  if (req.method === 'PUT') return putSave(store, principal.userId, slot, req);
  return error(405, 'Method not allowed');
}

/** `GET /api/health`: answers in every environment and reads nothing. */
export function handleHealth(): ApiResponse {
  return { status: 200, body: { ok: true } };
}
