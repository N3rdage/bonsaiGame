/** Reading the host's client principal header, and refusing anything malformed. */
import { describe, expect, it } from 'vitest';
import { parseClientPrincipal } from './principal.js';

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

describe('parseClientPrincipal', () => {
  it('reads the user id and roles', () => {
    const header = encode({
      userId: 'abc123',
      userRoles: ['anonymous', 'authenticated', 'syncer'],
    });
    expect(parseClientPrincipal(header)).toEqual({
      userId: 'abc123',
      userRoles: ['anonymous', 'authenticated', 'syncer'],
    });
  });

  it('refuses a missing header', () => {
    expect(parseClientPrincipal(null)).toBeUndefined();
    expect(parseClientPrincipal(undefined)).toBeUndefined();
    expect(parseClientPrincipal('')).toBeUndefined();
  });

  it('refuses a header that is not base64 JSON', () => {
    expect(parseClientPrincipal('not base64 json')).toBeUndefined();
    expect(parseClientPrincipal(encode('a string'))).toBeUndefined();
    expect(parseClientPrincipal(encode(null))).toBeUndefined();
  });

  it('refuses a principal without a usable user id or roles', () => {
    expect(parseClientPrincipal(encode({ userRoles: ['syncer'] }))).toBeUndefined();
    expect(parseClientPrincipal(encode({ userId: '', userRoles: ['syncer'] }))).toBeUndefined();
    expect(parseClientPrincipal(encode({ userId: 'a/b', userRoles: ['syncer'] }))).toBeUndefined();
    expect(parseClientPrincipal(encode({ userId: 'abc' }))).toBeUndefined();
    expect(parseClientPrincipal(encode({ userId: 'abc', userRoles: [1] }))).toBeUndefined();
  });
});
