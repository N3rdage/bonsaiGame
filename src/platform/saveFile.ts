/**
 * The browser side of moving a save by file: offering an exported save to the
 * share sheet or downloading it, and reading a chosen file's text.
 */
import { MAX_IMPORT_CHARS, type SaveExport } from '../sim/saveTransfer';

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled';

/** How long the file's object URL outlives the click; revoked at once, some browsers drop the download. */
const REVOKE_DELAY_MS = 60_000;

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOKE_DELAY_MS);
}

/** Shares the save as a file where the browser can, otherwise downloads it. */
export async function shareOrDownloadSave({ fileName, text }: SaveExport): Promise<ShareOutcome> {
  const file = new File([text], fileName, { type: 'text/plain' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  download(file);
  return 'downloaded';
}

/** The text of a chosen file; throws a player-readable error for one too big to be a save. */
export async function readSaveFile(file: File): Promise<string> {
  if (file.size > MAX_IMPORT_CHARS) throw new Error('That file is too large to be a save.');
  return file.text();
}
