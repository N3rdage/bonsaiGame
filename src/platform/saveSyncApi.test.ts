import { describe, expect, it, vi } from 'vitest';
import { FetchSaveSyncApi } from './saveSyncApi';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

function apiWith(res: Response | Error) {
  const fetchFn = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(() =>
    res instanceof Error ? Promise.reject(res) : Promise.resolve(res),
  );
  return { api: new FetchSaveSyncApi(fetchFn), fetchFn };
}

describe('FetchSaveSyncApi.get', () => {
  it('reads the same-origin slot URL with same-origin credentials', async () => {
    const { api, fetchFn } = apiWith(json(200, { text: 'abc', revision: 4 }));
    expect(await api.get(2)).toEqual({ text: 'abc', revision: 4 });
    expect(fetchFn).toHaveBeenCalledWith('/api/saves/2', { credentials: 'same-origin' });
  });

  it('reads 404 as no cloud save', async () => {
    expect(await apiWith(new Response(null, { status: 404 })).api.get(1)).toBeUndefined();
  });

  it('throws on other statuses and network errors', async () => {
    await expect(apiWith(json(500, {})).api.get(1)).rejects.toThrow('500');
    await expect(apiWith(new TypeError('offline')).api.get(1)).rejects.toThrow('offline');
  });

  it('throws on a wrong-shaped body', async () => {
    for (const body of [
      { text: 5, revision: 1 },
      { text: 'a', revision: -1 },
      { text: 'a', revision: 1.5 },
      { text: 'a', revision: Number.MAX_SAFE_INTEGER + 1 },
      { text: 'a' },
      [],
      null,
    ]) {
      await expect(apiWith(json(200, body)).api.get(1)).rejects.toThrow();
    }
  });

  it('refuses a slot outside 1..3', async () => {
    const { api, fetchFn } = apiWith(json(200, { text: 'a', revision: 1 }));
    for (const slot of [0, 4, 1.5, Number.NaN]) {
      await expect(api.get(slot)).rejects.toThrow(RangeError);
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('FetchSaveSyncApi.put', () => {
  it('sends the text and base revision and returns the new revision', async () => {
    const { api, fetchFn } = apiWith(json(200, { revision: 7 }));
    expect(await api.put(3, 'text', 6)).toEqual({ ok: true, revision: 7 });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/api/saves/3');
    expect(init?.method).toBe('PUT');
    expect(init?.credentials).toBe('same-origin');
    expect(JSON.parse(init?.body as string)).toEqual({ text: 'text', baseRevision: 6 });
  });

  it('reads 409 as a conflict', async () => {
    expect(await apiWith(json(409, {})).api.put(1, 't', 0)).toEqual({ ok: false, conflict: true });
  });

  it('throws on other statuses, network errors and a wrong-shaped body', async () => {
    await expect(apiWith(json(500, {})).api.put(1, 't', 0)).rejects.toThrow('500');
    await expect(apiWith(new TypeError('offline')).api.put(1, 't', 0)).rejects.toThrow('offline');
    await expect(apiWith(json(200, { revision: 'x' })).api.put(1, 't', 0)).rejects.toThrow();
  });

  it('refuses a slot outside 1..3', async () => {
    await expect(apiWith(json(200, { revision: 1 })).api.put(0, 't', 0)).rejects.toThrow(
      RangeError,
    );
  });
});
