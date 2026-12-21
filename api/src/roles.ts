/**
 * The roles function the Static Web Apps host calls after each Microsoft
 * sign-in (`auth.rolesSource` in `public/staticwebapp.config.json`). The host
 * posts `{ identityProvider, userId, userDetails, claims: [{ typ, val }],
 * accessToken }` and assigns the custom roles in the 200 answer's `roles`
 * (Microsoft's "Manage roles > Function" documentation for custom
 * authentication). Once `rolesSource` names the route, the host makes it
 * unreachable by browsers, so its only input is the host's body.
 *
 * The answer is the `syncer` role only when the Entra sign-in carries the app
 * role `syncer`; anything else, malformed or not, answers no roles.
 */
import { SYNCER_ROLE } from './config.js';
import type { ApiResponse } from './handlers.js';

/** The longest body, in UTF-8 bytes, that is parsed; a longer one answers no roles. */
export const MAX_ROLES_BODY_BYTES = 64 * 1024;

/** The claim types Entra uses for an app role: the v2 short name and the long form. */
const ROLE_CLAIM_TYPES: ReadonlySet<string> = new Set([
  'roles',
  'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isSyncerClaim(claim: unknown): boolean {
  if (!isRecord(claim)) return false;
  const { typ, val } = claim;
  return typeof typ === 'string' && ROLE_CLAIM_TYPES.has(typ) && val === SYNCER_ROLE;
}

function grantsSyncer(bodyText: string): boolean {
  if (Buffer.byteLength(bodyText, 'utf8') > MAX_ROLES_BODY_BYTES) return false;
  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return false;
  }
  if (!isRecord(body) || body.identityProvider !== 'aad') return false;
  const { claims } = body;
  return Array.isArray(claims) && claims.some(isSyncerClaim);
}

/** The custom roles for the sign-in in `bodyText`: always 200, never another role. */
export function handleRoles(bodyText: string): ApiResponse {
  return { status: 200, body: { roles: grantsSyncer(bodyText) ? [SYNCER_ROLE] : [] } };
}
