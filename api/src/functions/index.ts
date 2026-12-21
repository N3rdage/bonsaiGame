/**
 * Registers the save sync routes with the Azure Functions host (v4 Node
 * programming model). Glue only: every rule lives in `../handlers.ts` and
 * `../roles.ts`.
 */
import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions';
import { handleHealth, handleSaves, type ApiResponse } from '../handlers.js';
import { handleRoles } from '../roles.js';
import type { SaveStore } from '../saveStore.js';
import { TableSaveStore } from '../tableSaveStore.js';

const stores = new Map<string, SaveStore>();

function openStore(connection: string): SaveStore {
  let store = stores.get(connection);
  if (store === undefined) {
    store = new TableSaveStore(connection);
    stores.set(connection, store);
  }
  return store;
}

function toInit(res: ApiResponse): HttpResponseInit {
  return { status: res.status, jsonBody: res.body };
}

app.http('saves', {
  route: 'saves/{slot}',
  methods: ['GET', 'PUT'],
  authLevel: 'anonymous',
  handler: async (request: HttpRequest): Promise<HttpResponseInit> =>
    toInit(
      await handleSaves(
        {
          method: request.method,
          slot: request.params.slot,
          header: (name) => request.headers.get(name),
          bodyText: () => request.text(),
        },
        process.env,
        openStore,
      ),
    ),
});

app.http('roles', {
  route: 'roles',
  methods: ['POST'],
  authLevel: 'anonymous',
  handler: async (request: HttpRequest): Promise<HttpResponseInit> =>
    toInit(handleRoles(await request.text())),
});

app.http('health', {
  route: 'health',
  methods: ['GET'],
  authLevel: 'anonymous',
  handler: (): HttpResponseInit => toInit(handleHealth()),
});
