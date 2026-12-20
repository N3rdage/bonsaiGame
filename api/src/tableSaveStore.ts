/**
 * `SaveStore` over one Azure Table: partition key the user id, row key the
 * slot. Writes are conditional: the first save is a create that fails if the
 * row exists, later ones replace only the row read at the expected revision
 * (its ETag), so two racing writes cannot both land.
 */
import { RestError, TableClient } from '@azure/data-tables';
import { SAVE_TABLE_NAME } from './config.js';
import { decodeSaveText, encodeSaveRow } from './saveRow.js';
import type { SaveStore, StoredSave, WriteResult } from './saveStore.js';

function isStatus(e: unknown, ...statuses: number[]): boolean {
  return e instanceof RestError && e.statusCode !== undefined && statuses.includes(e.statusCode);
}

export class TableSaveStore implements SaveStore {
  private readonly client: TableClient;
  private tableReady: Promise<void> | undefined;

  constructor(connection: string) {
    this.client = TableClient.fromConnectionString(connection, SAVE_TABLE_NAME);
  }

  private ensureTable(): Promise<void> {
    // createTable succeeds when the table already exists; a failure is retried on the next call.
    this.tableReady ??= this.client.createTable().catch((e: unknown) => {
      this.tableReady = undefined;
      throw e;
    });
    return this.tableReady;
  }

  private async readRow(
    userId: string,
    slot: number,
  ): Promise<Record<string, unknown> | undefined> {
    await this.ensureTable();
    try {
      return await this.client.getEntity(userId, String(slot));
    } catch (e) {
      if (isStatus(e, 404)) return undefined;
      throw e;
    }
  }

  async read(userId: string, slot: number): Promise<StoredSave | undefined> {
    const row = await this.readRow(userId, slot);
    if (row === undefined) return undefined;
    const { revision } = row;
    if (typeof revision !== 'number') throw new Error('Save row has no revision');
    return { text: decodeSaveText(row), revision };
  }

  async write(
    userId: string,
    slot: number,
    save: StoredSave,
    expectedRevision: number,
  ): Promise<WriteResult> {
    const properties = encodeSaveRow(save.text, save.revision);
    if (properties === undefined) return 'too-large';
    const entity = { partitionKey: userId, rowKey: String(slot), ...properties };
    if (expectedRevision === 0) {
      await this.ensureTable();
      try {
        await this.client.createEntity(entity);
        return 'written';
      } catch (e) {
        if (isStatus(e, 409)) return 'conflict';
        throw e;
      }
    }
    const current = await this.readRow(userId, slot);
    if (current?.revision !== expectedRevision || typeof current.etag !== 'string') {
      return 'conflict';
    }
    try {
      await this.client.updateEntity(entity, 'Replace', { etag: current.etag });
      return 'written';
    } catch (e) {
      if (isStatus(e, 404, 412)) return 'conflict';
      throw e;
    }
  }
}
