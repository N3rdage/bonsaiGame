import { describe, expect, it } from 'vitest';
import { MAX_ROLES_BODY_BYTES, handleRoles } from './roles.js';

const SHORT_TYP = 'roles';
const LONG_TYP = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';

function signIn(claims: unknown, identityProvider: unknown = 'aad'): string {
  return JSON.stringify({
    identityProvider,
    userId: 'abc123',
    userDetails: 'player@example.com',
    claims,
    accessToken: 'token',
  });
}

function rolesFor(bodyText: string): unknown {
  const res = handleRoles(bodyText);
  expect(res.status).toBe(200);
  return res.body.roles;
}

describe('handleRoles', () => {
  it('grants syncer for the Entra app role under the short claim type', () => {
    expect(rolesFor(signIn([{ typ: SHORT_TYP, val: 'syncer' }]))).toEqual(['syncer']);
  });

  it('grants syncer for the Entra app role under the long claim type', () => {
    expect(rolesFor(signIn([{ typ: LONG_TYP, val: 'syncer' }]))).toEqual(['syncer']);
  });

  it('grants syncer among other claims and roles, echoing none of them', () => {
    const claims = [
      { typ: 'name', val: 'Player' },
      { typ: SHORT_TYP, val: 'admin' },
      { typ: LONG_TYP, val: 'syncer' },
    ];
    expect(rolesFor(signIn(claims))).toEqual(['syncer']);
  });

  it('grants no roles when the app role is absent', () => {
    expect(rolesFor(signIn([{ typ: 'name', val: 'Player' }]))).toEqual([]);
    expect(rolesFor(signIn([]))).toEqual([]);
  });

  it('grants no roles when the sign-in carries only other roles', () => {
    const claims = [
      { typ: SHORT_TYP, val: 'admin' },
      { typ: LONG_TYP, val: 'reader' },
    ];
    expect(rolesFor(signIn(claims))).toEqual([]);
  });

  it('grants no roles when syncer comes under another claim type', () => {
    expect(rolesFor(signIn([{ typ: 'groups', val: 'syncer' }]))).toEqual([]);
    expect(rolesFor(signIn([{ typ: 'role', val: 'syncer' }]))).toEqual([]);
  });

  it('grants no roles for another provider or none', () => {
    const claims = [{ typ: SHORT_TYP, val: 'syncer' }];
    expect(rolesFor(signIn(claims, 'github'))).toEqual([]);
    expect(rolesFor(signIn(claims, 'AAD'))).toEqual([]);
    expect(rolesFor(JSON.stringify({ claims }))).toEqual([]);
  });

  it('grants no roles for a body that is not a JSON object', () => {
    expect(rolesFor('not json')).toEqual([]);
    expect(rolesFor('[]')).toEqual([]);
    expect(rolesFor('null')).toEqual([]);
    expect(rolesFor('"syncer"')).toEqual([]);
  });

  it('grants no roles when claims is missing or not an array', () => {
    expect(rolesFor(JSON.stringify({ identityProvider: 'aad' }))).toEqual([]);
    expect(rolesFor(signIn({ typ: SHORT_TYP, val: 'syncer' }))).toEqual([]);
    expect(rolesFor(signIn('syncer'))).toEqual([]);
  });

  it('skips malformed claim entries and still reads a valid one', () => {
    const malformed = [null, 'syncer', ['roles', 'syncer'], { typ: SHORT_TYP }, { val: 'syncer' }];
    expect(rolesFor(signIn(malformed))).toEqual([]);
    expect(rolesFor(signIn([...malformed, { typ: SHORT_TYP, val: 'syncer' }]))).toEqual(['syncer']);
    expect(rolesFor(signIn([{ typ: SHORT_TYP, val: ['syncer'] }]))).toEqual([]);
  });

  it('matches the role value exactly, without case folding or trimming', () => {
    for (const val of ['Syncer', 'SYNCER', 'syncer ', ' syncer', 'syncers']) {
      expect(rolesFor(signIn([{ typ: SHORT_TYP, val }]))).toEqual([]);
    }
  });

  it('grants no roles for a body over the size cap without parsing it', () => {
    const padding = 'x'.repeat(MAX_ROLES_BODY_BYTES);
    const body = signIn([
      { typ: 'padding', val: padding },
      { typ: SHORT_TYP, val: 'syncer' },
    ]);
    expect(rolesFor(body)).toEqual([]);
  });

  it('grants no roles to a request that is not the host’s', () => {
    expect(rolesFor('')).toEqual([]);
    expect(rolesFor(JSON.stringify({ roles: ['syncer'] }))).toEqual([]);
    expect(rolesFor(JSON.stringify({ identityProvider: 'aad', roles: ['syncer'] }))).toEqual([]);
    const principal = { userId: 'abc123', userRoles: ['authenticated', 'syncer'] };
    expect(rolesFor(JSON.stringify({ 'x-ms-client-principal': principal }))).toEqual([]);
    expect(rolesFor(JSON.stringify({ identityProvider: 'aad', ...principal }))).toEqual([]);
  });
});
