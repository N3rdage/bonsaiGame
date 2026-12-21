/** The server's limits match the game's, and the environment gate needs both production settings. */
import { describe, expect, it } from 'vitest';
import { SAVE_SLOT_COUNT as GAME_SLOT_COUNT } from '../../src/sim/save.js';
import { MAX_IMPORT_CHARS } from '../../src/sim/saveTransfer.js';
import {
  MAX_SAVE_CHARS,
  SAVE_SLOT_COUNT,
  SAVE_SYNC_ENABLED_SETTING,
  SAVE_SYNC_STORAGE_SETTING,
  syncStorageConnection,
} from './config.js';

describe('config', () => {
  it('mirrors the game slot count and save size cap', () => {
    expect(SAVE_SLOT_COUNT).toBe(GAME_SLOT_COUNT);
    expect(MAX_SAVE_CHARS).toBe(MAX_IMPORT_CHARS);
  });

  it('gives the connection only when sync is enabled and storage is set', () => {
    const both = { [SAVE_SYNC_ENABLED_SETTING]: 'true', [SAVE_SYNC_STORAGE_SETTING]: 'conn' };
    expect(syncStorageConnection(both)).toBe('conn');
    expect(syncStorageConnection({})).toBeUndefined();
    expect(syncStorageConnection({ [SAVE_SYNC_STORAGE_SETTING]: 'conn' })).toBeUndefined();
    expect(syncStorageConnection({ ...both, [SAVE_SYNC_ENABLED_SETTING]: 'TRUE' })).toBeUndefined();
    expect(syncStorageConnection({ [SAVE_SYNC_ENABLED_SETTING]: 'true' })).toBeUndefined();
    expect(syncStorageConnection({ ...both, [SAVE_SYNC_STORAGE_SETTING]: '' })).toBeUndefined();
  });
});
