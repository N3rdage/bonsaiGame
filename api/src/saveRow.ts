/**
 * A save as the properties of one Azure Table row. A table property holds at
 * most 64 KiB and a row at most 1 MiB, while a save may run to 2 MB of text,
 * so the text is gzipped and split into binary parts `p0`, `p1`, ... A save
 * whose compressed text still cannot fit the row is refused as too large.
 */
import { gunzipSync, gzipSync } from 'node:zlib';

/** Bytes per binary property, under the 64 KiB property cap. */
export const PART_BYTES = 64_000;

/** Parts per row: 15 x 64 000 bytes leaves room under the 1 MiB row cap for keys and the rest. */
export const MAX_PARTS = 15;

export type SaveRowProperties = Record<string, number | Uint8Array> & {
  revision: number;
  parts: number;
};

/** The row properties for `text` at `revision`, or undefined when it cannot fit one row. */
export function encodeSaveRow(text: string, revision: number): SaveRowProperties | undefined {
  const packed = gzipSync(Buffer.from(text, 'utf8'));
  const parts = Math.ceil(packed.length / PART_BYTES);
  if (parts > MAX_PARTS) return undefined;
  const row: SaveRowProperties = { revision, parts };
  for (let i = 0; i < parts; i++) {
    row[`p${String(i)}`] = new Uint8Array(packed.subarray(i * PART_BYTES, (i + 1) * PART_BYTES));
  }
  return row;
}

/** The save text in a row written by `encodeSaveRow`. Throws on a damaged row. */
export function decodeSaveText(row: Readonly<Record<string, unknown>>): string {
  const { parts } = row;
  if (typeof parts !== 'number' || !Number.isInteger(parts) || parts < 1 || parts > MAX_PARTS) {
    throw new Error('Save row has no valid part count');
  }
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < parts; i++) {
    const part = row[`p${String(i)}`];
    if (!(part instanceof Uint8Array)) throw new Error(`Save row is missing part ${String(i)}`);
    chunks.push(part);
  }
  return gunzipSync(Buffer.concat(chunks)).toString('utf8');
}
