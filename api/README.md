# api

The server side of save sync: Azure Static Web Apps managed functions in TypeScript (Azure Functions v4 Node programming model), with their own `package.json`. The game's client is `src/platform/saveSyncApi.ts`.

## Routes

- `GET /api/saves/{slot}`: 200 `{ text, revision }`, or 404 when the slot holds no save.
- `PUT /api/saves/{slot}` with JSON `{ text, baseRevision }`: stores the save as revision `baseRevision + 1` only when the stored revision equals `baseRevision` (0: no save stored) and answers 200 `{ revision }`; otherwise 409 `{ revision }` with the stored revision. The write itself is conditional, so of two racing puts at most one lands.
- `GET /api/health`: 200, anonymous, reads nothing, in every environment.

On the saves routes the slot is 1 to 3 (else 400), the save text is at most 2 MB, the game's import cap (else 413), and a body that is not that JSON is a 400. The player comes only from the host's `x-ms-client-principal` header: none or malformed is a 401, and without the `syncer` role a 403. Saves are stored by (user id, slot), so no player reads another's. `public/staticwebapp.config.json` also requires the `syncer` role on `/api/saves/*`.

## App settings

The saves routes run only where both are set, which is production alone; elsewhere they answer 503 and open no storage. The names live in `src/config.ts`.

- `SAVE_SYNC_ENABLED`: `true` to switch the saves routes on.
- `SAVE_SYNC_STORAGE`: the connection string of the storage account holding the `saves` table.

## Layout

- `src/handlers.ts`, `src/config.ts`, `src/principal.ts`, `src/saveStore.ts` and `src/saveRow.ts` hold every rule and import nothing from `@azure/*`; the root gates lint, type-check and test them with their `*.test.ts`.
- `src/functions/index.ts` registers the routes with the Functions host and `src/tableSaveStore.ts` is the Azure Table store. Only `npm run build` here checks them, after `npm ci` here.
