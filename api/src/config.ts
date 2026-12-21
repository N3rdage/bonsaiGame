/**
 * The save sync server's fixed names and limits in one place: the app settings
 * that switch the data routes on (production only), the table they use, and
 * the slot count and size cap, which mirror the game's `SAVE_SLOT_COUNT` and
 * `MAX_IMPORT_CHARS` (`config.test.ts` pins them equal).
 */

/** App setting that must be `true` for the data routes to run. Set only in production. */
export const SAVE_SYNC_ENABLED_SETTING = 'SAVE_SYNC_ENABLED';

/** App setting holding the storage account connection string. Set only in production. */
export const SAVE_SYNC_STORAGE_SETTING = 'SAVE_SYNC_STORAGE';

/** The Azure Table holding one row per (user id, slot). */
export const SAVE_TABLE_NAME = 'saves';

/** Save slots are numbered 1..SAVE_SLOT_COUNT. */
export const SAVE_SLOT_COUNT = 3;

/** The longest save text, in characters, a put accepts. */
export const MAX_SAVE_CHARS = 2 * 1024 * 1024;

/** The role the host gives a signed-in player allowed to sync. */
export const SYNCER_ROLE = 'syncer';

export type AppSettings = Readonly<Record<string, string | undefined>>;

/**
 * The storage connection string when this environment may sync, otherwise
 * undefined. Previews and staging carry neither setting, so they never reach storage.
 */
export function syncStorageConnection(settings: AppSettings): string | undefined {
  if (settings[SAVE_SYNC_ENABLED_SETTING] !== 'true') return undefined;
  const connection = settings[SAVE_SYNC_STORAGE_SETTING];
  return connection === undefined || connection === '' ? undefined : connection;
}
