import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_IMPORT_CHARS } from '../sim/saveTransfer';
import { readSaveFile, shareOrDownloadSave } from './saveFile';

const SAVE = { fileName: 'bonsai-slot1-day3.txt', text: '{"version":13}' };

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubDownload() {
  const link = { href: '', download: '', click: vi.fn() };
  vi.stubGlobal('document', { createElement: vi.fn(() => link) });
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:save'), revokeObjectURL });
  return { link, revokeObjectURL };
}

describe('readSaveFile', () => {
  it('refuses an oversized file without reading it', async () => {
    const text = vi.fn();
    const file = { size: MAX_IMPORT_CHARS + 1, text } as unknown as File;
    await expect(readSaveFile(file)).rejects.toThrow(/too large/);
    expect(text).not.toHaveBeenCalled();
  });

  it('reads the text of a file within the cap', async () => {
    expect(await readSaveFile(new File([SAVE.text], SAVE.fileName))).toBe(SAVE.text);
  });
});

describe('shareOrDownloadSave', () => {
  it('shares the file where the browser can', async () => {
    const share = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { canShare: () => true, share });
    expect(await shareOrDownloadSave(SAVE)).toBe('shared');
    expect(share).toHaveBeenCalledOnce();
  });

  it('reports a dismissed share sheet as cancelled and downloads nothing', async () => {
    const { link } = stubDownload();
    vi.stubGlobal('navigator', {
      canShare: () => true,
      share: () => Promise.reject(new DOMException('dismissed', 'AbortError')),
    });
    expect(await shareOrDownloadSave(SAVE)).toBe('cancelled');
    expect(link.click).not.toHaveBeenCalled();
  });

  it('downloads when sharing files is unsupported, freeing the URL only after the click', async () => {
    vi.useFakeTimers();
    try {
      const { link, revokeObjectURL } = stubDownload();
      vi.stubGlobal('navigator', {});
      expect(await shareOrDownloadSave(SAVE)).toBe('downloaded');
      expect(link).toMatchObject({ href: 'blob:save', download: SAVE.fileName });
      expect(link.click).toHaveBeenCalledOnce();
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:save');
    } finally {
      vi.useRealTimers();
    }
  });

  it('downloads when the share fails for another reason', async () => {
    const { link } = stubDownload();
    vi.stubGlobal('navigator', {
      canShare: () => true,
      share: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
    });
    expect(await shareOrDownloadSave(SAVE)).toBe('downloaded');
    expect(link.click).toHaveBeenCalledOnce();
  });
});
