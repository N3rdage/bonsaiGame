import { describe, expect, it } from 'vitest';
import type { SyncOutcome, SyncSide } from '../platform/syncedSaveStorage';
import {
  conflictSideText,
  slotSyncStatus,
  syncButtonLabel,
  syncOutcomeEffect,
  syncRowSuffix,
  withSlotSync,
} from './syncSlots';

const SIDE: SyncSide = { day: 3, savedAt: '2026-12-21 09:30', savedAtUtc: '', revision: 4 };

describe('slotSyncStatus', () => {
  it.each<[SyncOutcome, string]>([
    [{ kind: 'in-sync' }, 'synced'],
    [{ kind: 'pushed' }, 'synced'],
    [{ kind: 'pulled' }, 'synced'],
    [{ kind: 'conflict', local: SIDE, cloud: SIDE }, 'conflict'],
    [{ kind: 'offline' }, 'offline'],
    [{ kind: 'refused', reason: 'bad' }, ''],
  ])('%o reads %s', (outcome, status) => {
    expect(slotSyncStatus(outcome)).toBe(status);
  });
});

describe('withSlotSync', () => {
  it('sets only the 1-based slot and leaves the input alone', () => {
    const before = ['waiting', 'waiting', 'waiting'] as const;
    expect(withSlotSync(before, 2, 'synced')).toEqual(['waiting', 'synced', 'waiting']);
    expect(before).toEqual(['waiting', 'waiting', 'waiting']);
  });
});

describe('syncOutcomeEffect', () => {
  it('rereads the rows after a pull', () => {
    expect(syncOutcomeEffect({ kind: 'pulled' })).toEqual({ reread: true, message: '' });
  });

  it("shows a refusal's reason", () => {
    expect(syncOutcomeEffect({ kind: 'refused', reason: 'Not a save' })).toEqual({
      reread: false,
      message: 'Not a save',
    });
  });

  it('asks nothing of a push', () => {
    expect(syncOutcomeEffect({ kind: 'pushed' })).toEqual({ reread: false, message: '' });
  });
});

describe('row and button text', () => {
  it('suffixes a status, nothing for none', () => {
    expect(syncRowSuffix('conflict')).toBe(' · conflict');
    expect(syncRowSuffix('')).toBe('');
  });

  it('labels the sign-in button by session', () => {
    expect(syncButtonLabel({ signedIn: false, syncer: false })).toBe('Sign in to sync');
    expect(syncButtonLabel({ signedIn: true, syncer: false })).toBe('Signed in · Sign out');
  });

  it('describes a side of a conflict', () => {
    expect(conflictSideText(SIDE)).toBe('day 3, saved 2026-12-21 09:30');
    expect(conflictSideText({ ...SIDE, savedAt: '' })).toBe('day 3, saved time unknown');
  });
});
