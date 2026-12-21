import type { AuthSession } from '../platform/authSession';
import { SyncedSaveStorage, type SyncOutcome, type SyncSide } from '../platform/syncedSaveStorage';
import { loadGame, type SaveStorage } from '../sim/save';
import type { GameState } from '../sim/types';

/**
 * Save sync on the title as plain data: each slot's sync status, the text a
 * row and the conflict screen show, and the sign-in button's label.
 * '' is no status: sync is off, or the last sync was refused.
 */
export type SlotSync = 'synced' | 'waiting' | 'offline' | 'conflict' | '';

/** The status a sync's outcome leaves its slot at. */
export function slotSyncStatus(outcome: SyncOutcome): SlotSync {
  switch (outcome.kind) {
    case 'in-sync':
    case 'pushed':
    case 'pulled':
      return 'synced';
    case 'conflict':
      return 'conflict';
    case 'offline':
      return 'offline';
    case 'refused':
      return '';
    case 'busy':
      return 'waiting';
  }
}

/**
 * Why slot `slot` cannot be loaded, started, overwritten, imported into or
 * settled now, '' when it can: a sync still under way may yet write it, and
 * would replace what the player chose with a copy they never saw.
 */
export function syncBlocksSlot(storage: SaveStorage, slot: number): string {
  return storage instanceof SyncedSaveStorage && storage.busy(slot)
    ? `Slot ${String(slot)} is still syncing; try again in a moment`
    : '';
}

/**
 * The game in slot `slot`, read for the in-game Load picker, or the message
 * to show instead: a slot still syncing is refused before it is read, as on
 * the title, so the world never runs a copy a sync is about to replace.
 */
export function loadSlotForPlay(
  storage: SaveStorage,
  slot: number,
): { state: GameState } | { message: string } {
  const blocked = syncBlocksSlot(storage, slot);
  if (blocked !== '') return { message: blocked };
  let state: GameState | undefined;
  try {
    state = loadGame(storage, slot);
  } catch {
    state = undefined;
  }
  return state ? { state } : { message: `Could not load slot ${String(slot)}` };
}

/** `statuses` with slot `slot` (1-based) at `status`. */
export function withSlotSync(
  statuses: readonly SlotSync[],
  slot: number,
  status: SlotSync,
): SlotSync[] {
  return statuses.map((s, i) => (i === slot - 1 ? status : s));
}

/** What a sync outcome asks of the title beyond the status: reread the rows, show a message. */
export function syncOutcomeEffect(outcome: SyncOutcome): { reread: boolean; message: string } {
  return {
    reread: outcome.kind === 'pulled',
    message: outcome.kind === 'refused' ? outcome.reason : '',
  };
}

/** The tail a slot row gets for its status, '' for none. */
export function syncRowSuffix(status: SlotSync): string {
  return status === '' ? '' : ` · ${status}`;
}

/** The Load picker's sign-in button. */
export function syncButtonLabel(auth: AuthSession): string {
  return auth.signedIn ? 'Signed in · Sign out' : 'Sign in to sync';
}

/** One side of the conflict screen: "day 3, saved 2026-12-21 09:30". */
export function conflictSideText(side: SyncSide): string {
  const saved = side.savedAt === '' ? 'time unknown' : side.savedAt;
  return `day ${String(side.day)}, saved ${saved}`;
}
