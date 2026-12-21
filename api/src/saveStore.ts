/**
 * Where synced saves live, behind an interface so the handlers run against an
 * in-memory fake in tests and against Azure Table storage (`tableSaveStore.ts`)
 * when deployed. Every save is keyed by (user id, slot).
 */

/** A slot's stored save and its revision (1 or more; 0 means nothing stored). */
export interface StoredSave {
  text: string;
  revision: number;
}

/** A conditional write either lands or loses to another write since the caller read. */
export type WriteResult = 'written' | 'conflict' | 'too-large';

export interface SaveStore {
  read(userId: string, slot: number): Promise<StoredSave | undefined>;
  /**
   * Stores `save` only when the slot's stored revision is still
   * `expectedRevision` (0: nothing stored), atomically, so of two racing
   * writes from the same revision at most one lands.
   */
  write(
    userId: string,
    slot: number,
    save: StoredSave,
    expectedRevision: number,
  ): Promise<WriteResult>;
}
