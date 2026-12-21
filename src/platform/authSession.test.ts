import { describe, expect, it } from 'vitest';
import { SIGNED_OUT, readAuthSession } from './authSession';

function answer(body: string, status = 200) {
  const calls: { input: string; init: RequestInit | undefined }[] = [];
  const fetchFn = (input: string, init?: RequestInit): Promise<Response> => {
    calls.push({ input, init });
    return Promise.resolve(new Response(body, { status }));
  };
  return { calls, fetchFn };
}

describe('readAuthSession', () => {
  it('asks the same origin for /.auth/me with its cookies', async () => {
    const { calls, fetchFn } = answer('{"clientPrincipal":null}');
    await readAuthSession(fetchFn);
    expect(calls).toEqual([{ input: '/.auth/me', init: { credentials: 'same-origin' } }]);
  });

  it('reads a syncer', async () => {
    const { fetchFn } = answer(
      JSON.stringify({
        clientPrincipal: { userRoles: ['anonymous', 'authenticated', 'syncer'], userDetails: 'a' },
      }),
    );
    expect(await readAuthSession(fetchFn)).toEqual({ signedIn: true, syncer: true });
  });

  it('reads a signed-in stranger without the syncer role', async () => {
    const { fetchFn } = answer(
      JSON.stringify({ clientPrincipal: { userRoles: ['anonymous', 'authenticated'] } }),
    );
    expect(await readAuthSession(fetchFn)).toEqual({ signedIn: true, syncer: false });
  });

  it.each([
    ['no principal', '{"clientPrincipal":null}', 200],
    ['no roles', '{"clientPrincipal":{"userDetails":"a"}}', 200],
    ['a 404', 'Not found', 404],
    ["a dev server's HTML", '<!doctype html><html></html>', 200],
    ['a JSON array', '[]', 200],
  ])('reads %s as signed out', async (_what, body, status) => {
    const { fetchFn } = answer(body, status);
    expect(await readAuthSession(fetchFn)).toEqual(SIGNED_OUT);
  });

  it('reads a network failure as signed out', async () => {
    const fetchFn = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));
    expect(await readAuthSession(fetchFn)).toEqual(SIGNED_OUT);
  });
});
