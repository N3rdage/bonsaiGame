/**
 * A SaveStorage that mirrors its slots to the cloud. Reads, writes and removes
 * go straight to the local storage and never wait on the network; `sync`
 * reconciles one slot with the cloud afterwards. A side has "moved" when its
 * revision differs from the one recorded at the last sync. When only one side
 * moved, the other follows. When both moved, the player chooses; trees are
 * never merged. A removed slot loses its record but not its cloud copy, so
 * the next sync takes it back from the cloud.
 */

import { saveHeader, slotRevision, type SaveStorage } from '../sim/save';
import { checkImport } from '../sim/saveTransfer';
import type { CloudSave, SaveSyncApi } from './saveSyncApi';

/** What the last sync of a slot left both sides at. */
export interface SyncRecord {
  localRevision: number;
  cloudRevision: number;
}

export interface SyncRecordStore {
  /** The slot's record, undefined when there is none or it is malformed. */
  read(slot: number): SyncRecord | undefined;
  write(slot: number, record: SyncRecord): void;
  remove(slot: number): void;
}

function isRevision(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

function key(slot: number): string {
  return `bonsai.sync.${String(slot)}`;
}

/** Sync records in localStorage, one key per slot (`bonsai.sync.<slot>`). Failures read as no record. */
export class LocalStorageSyncRecordStore implements SyncRecordStore {
  read(slot: number): SyncRecord | undefined {
    try {
      const raw = localStorage.getItem(key(slot));
      if (raw === null) return undefined;
      const v = JSON.parse(raw) as unknown;
      if (typeof v !== 'object' || v === null) return undefined;
      const { localRevision, cloudRevision } = v as Record<string, unknown>;
      if (!isRevision(localRevision) || !isRevision(cloudRevision)) return undefined;
      return { localRevision, cloudRevision };
    } catch {
      return undefined;
    }
  }

  write(slot: number, record: SyncRecord): void {
    try {
      localStorage.setItem(key(slot), JSON.stringify(record));
    } catch {
      // Without a record the next sync sees both sides as moved; nothing is lost.
    }
  }

  remove(slot: number): void {
    try {
      localStorage.removeItem(key(slot));
    } catch {
      // Treated as already gone.
    }
  }
}

/** One copy of a slot, as the conflict screen shows it. */
export interface SyncSide {
  day: number;
  /** Local time text, '' when the save has none. */
  savedAt: string;
  /** ISO 8601 UTC, '' when the save has none. */
  savedAtUtc: string;
  revision: number;
}

export type SyncOutcome =
  | { kind: 'in-sync' }
  | { kind: 'pushed' }
  | { kind: 'pulled' }
  | { kind: 'conflict'; local: SyncSide; cloud: SyncSide }
  | { kind: 'refused'; reason: string }
  | { kind: 'offline' }
  | { kind: 'busy' };

function side(text: string, revision: number): SyncSide {
  const { day, savedAt, savedAtUtc } = saveHeader(text);
  return { day, savedAt, savedAtUtc, revision };
}

/**
 * Local storage plus cloud sync. Everything but `sync`, `keepLocal`,
 * `takeCloud` and `busy` is the local storage. A slot runs one of those three
 * at a time; a call while one is under way is `busy` and changes nothing.
 */
export class SyncedSaveStorage implements SaveStorage {
  /** Slots with a sync, keepLocal or takeCloud under way. */
  private readonly running = new Set<number>();

  constructor(
    private readonly local: SaveStorage,
    private readonly api: SaveSyncApi,
    private readonly records: SyncRecordStore,
  ) {}

  read(slot: number): string | undefined {
    return this.local.read(slot);
  }

  write(slot: number, text: string): void {
    this.local.write(slot, text);
  }

  remove(slot: number): void {
    this.local.remove(slot);
    this.records.remove(slot);
  }

  /** Whether `slot` has a sync, keepLocal or takeCloud under way, which may still write it. */
  busy(slot: number): boolean {
    return this.running.has(slot);
  }

  /**
   * Reconciles `slot` with the cloud. Network failures give `offline` and
   * change nothing; a failed local write throws.
   */
  sync(slot: number): Promise<SyncOutcome> {
    return this.exclusive(slot, () => this.reconcile(slot));
  }

  /** Replaces the cloud copy with the local save, after the cloud's current revision is read. */
  keepLocal(slot: number): Promise<SyncOutcome> {
    return this.exclusive(slot, () => this.replaceCloud(slot));
  }

  /** Replaces the local save with the cloud copy, when that copy is a readable save. */
  takeCloud(slot: number): Promise<SyncOutcome> {
    return this.exclusive(slot, () => this.replaceLocal(slot));
  }

  /** Runs `run` as the slot's only operation, or answers `busy` when one is under way. */
  private async exclusive(slot: number, run: () => Promise<SyncOutcome>): Promise<SyncOutcome> {
    if (this.running.has(slot)) return { kind: 'busy' };
    this.running.add(slot);
    try {
      return await run();
    } finally {
      this.running.delete(slot);
    }
  }

  private async reconcile(slot: number): Promise<SyncOutcome> {
    let cloud: CloudSave | undefined;
    try {
      cloud = await this.api.get(slot);
    } catch {
      return { kind: 'offline' };
    }
    const record = this.records.read(slot);
    const localText = this.local.read(slot);
    const localMoved =
      localText !== undefined && slotRevision(this.local, slot) !== record?.localRevision;
    const cloudMoved =
      record === undefined ? cloud !== undefined : (cloud?.revision ?? 0) !== record.cloudRevision;

    // No cloud copy (never pushed, or gone since: a reset or another account):
    // the local save seeds it, whatever the record says.
    if (localText !== undefined && cloud === undefined) return this.push(slot, localText, 0);
    if (localMoved && cloudMoved && cloud !== undefined) {
      return this.conflict(slot, localText, cloud);
    }
    if (localMoved) return this.push(slot, localText, record?.cloudRevision ?? 0);
    if (cloudMoved && cloud !== undefined) return this.pull(slot, cloud);
    return { kind: 'in-sync' };
  }

  private async replaceCloud(slot: number): Promise<SyncOutcome> {
    const localText = this.local.read(slot);
    if (localText === undefined) return { kind: 'refused', reason: 'There is no local save.' };
    let cloud: CloudSave | undefined;
    try {
      cloud = await this.api.get(slot);
    } catch {
      return { kind: 'offline' };
    }
    return this.push(slot, localText, cloud?.revision ?? 0);
  }

  private async replaceLocal(slot: number): Promise<SyncOutcome> {
    let cloud: CloudSave | undefined;
    try {
      cloud = await this.api.get(slot);
    } catch {
      return { kind: 'offline' };
    }
    if (cloud === undefined) return { kind: 'refused', reason: 'There is no cloud save.' };
    return this.pull(slot, cloud);
  }

  /**
   * Puts `text` on `baseRevision`. A put that loses (409) is followed by one
   * more get: a cloud copy there is a conflict; none at all gets one last put on
   * revision 0 (`retry`), and losing that too is `offline`.
   */
  private async push(
    slot: number,
    text: string,
    baseRevision: number,
    retry = true,
  ): Promise<SyncOutcome> {
    // A damaged local save must never overwrite the cloud copy.
    const check = checkImport(text);
    if (!check.ok) return { kind: 'refused', reason: check.reason };
    // The pushed text's own revision: a save made while the put is in flight
    // has a newer one and still counts as moved at the next sync.
    const localRevision = saveHeader(text).revision;
    try {
      const result = await this.api.put(slot, text, baseRevision);
      if (result.ok) {
        this.records.write(slot, { localRevision, cloudRevision: result.revision });
        return { kind: 'pushed' };
      }
      // Someone pushed in between: look once more and let the player choose.
      const cloud = await this.api.get(slot);
      if (cloud !== undefined) return this.conflict(slot, text, cloud);
      return retry ? await this.push(slot, text, 0, false) : { kind: 'offline' };
    } catch {
      return { kind: 'offline' };
    }
  }

  private pull(slot: number, cloud: CloudSave): SyncOutcome {
    const check = checkImport(cloud.text);
    if (!check.ok) return { kind: 'refused', reason: check.reason };
    this.local.write(slot, cloud.text);
    this.records.write(slot, {
      localRevision: slotRevision(this.local, slot),
      cloudRevision: cloud.revision,
    });
    return { kind: 'pulled' };
  }

  /** Both sides moved: the player chooses, unless they hold the same text. */
  private conflict(slot: number, localText: string, cloud: CloudSave): SyncOutcome {
    // Either side damaged: nothing to choose between, and nothing is written.
    for (const text of [localText, cloud.text]) {
      const check = checkImport(text);
      if (!check.ok) return { kind: 'refused', reason: check.reason };
    }
    if (localText === cloud.text) {
      this.records.write(slot, {
        localRevision: saveHeader(localText).revision,
        cloudRevision: cloud.revision,
      });
      return { kind: 'in-sync' };
    }
    return {
      kind: 'conflict',
      local: side(localText, saveHeader(localText).revision),
      cloud: side(cloud.text, cloud.revision),
    };
  }
}
