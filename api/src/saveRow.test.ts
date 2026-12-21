/** A save survives the trip through one table row's parts, and a save too big for a row is refused. */
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MAX_SAVE_CHARS } from './config.js';
import { MAX_PARTS, PART_BYTES, decodeSaveText, encodeSaveRow } from './saveRow.js';

describe('save row', () => {
  it('round-trips a save and its revision', () => {
    const text = JSON.stringify({ version: 16, day: 14, note: 'é 盆栽' });
    const row = encodeSaveRow(text, 4);
    expect(row?.revision).toBe(4);
    expect(row?.parts).toBe(1);
    expect(row && decodeSaveText(row)).toBe(text);
  });

  it('fits a full-size save of game-like text in one row', () => {
    const text = JSON.stringify({ trees: 'x'.repeat(MAX_SAVE_CHARS - 20) });
    const row = encodeSaveRow(text, 1);
    expect(row).toBeDefined();
    expect(row && decodeSaveText(row)).toBe(text);
  });

  it('splits into parts no bigger than a table property', () => {
    const text = randomBytes(200_000).toString('base64');
    const row = encodeSaveRow(text, 1);
    expect(row).toBeDefined();
    expect(row?.parts).toBeGreaterThan(1);
    for (let i = 0; i < (row?.parts ?? 0); i++) {
      expect((row?.[`p${String(i)}`] as Uint8Array).length).toBeLessThanOrEqual(PART_BYTES);
    }
    expect(row && decodeSaveText(row)).toBe(text);
  });

  it('refuses text that will not compress into one row', () => {
    const text = randomBytes(Math.ceil(MAX_PARTS * PART_BYTES * 1.1)).toString('base64');
    expect(text.length).toBeLessThan(MAX_SAVE_CHARS);
    expect(encodeSaveRow(text, 1)).toBeUndefined();
  });

  it('throws on a damaged row', () => {
    expect(() => decodeSaveText({ revision: 1 })).toThrow();
    expect(() => decodeSaveText({ revision: 1, parts: 2, p0: new Uint8Array(1) })).toThrow();
  });
});
