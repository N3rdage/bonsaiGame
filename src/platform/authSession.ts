/**
 * Who is signed in, from the Static Web App's own `/.auth/me` (same origin).
 * Microsoft sign-in is provider `aad`; save sync needs the custom role
 * `syncer` (public/staticwebapp.config.json), which only invited accounts hold.
 */

/** The session as the title uses it. `syncer` implies `signedIn`. */
export interface AuthSession {
  readonly signedIn: boolean;
  readonly syncer: boolean;
}

export const SIGNED_OUT: AuthSession = { signedIn: false, syncer: false };

/** Where the sign-in and sign-out buttons go; both come back to the title. */
export const SIGN_IN_URL = '/.auth/login/aad?post_login_redirect_uri=/';
export const SIGN_OUT_URL = '/.auth/logout?post_logout_redirect_uri=/';

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Reads the session. Any answer but `{ clientPrincipal: { userRoles } }` (a
 * 404, a dev server's HTML, a network failure) reads as signed out.
 */
export async function readAuthSession(
  fetchFn: FetchFn = globalThis.fetch.bind(globalThis),
): Promise<AuthSession> {
  try {
    const res = await fetchFn('/.auth/me', { credentials: 'same-origin' });
    if (res.status !== 200) return SIGNED_OUT;
    const body = (await res.json()) as unknown;
    if (typeof body !== 'object' || body === null) return SIGNED_OUT;
    const principal = (body as Record<string, unknown>).clientPrincipal;
    if (typeof principal !== 'object' || principal === null) return SIGNED_OUT;
    const roles = (principal as Record<string, unknown>).userRoles;
    if (!Array.isArray(roles)) return SIGNED_OUT;
    return { signedIn: true, syncer: roles.includes('syncer') };
  } catch {
    return SIGNED_OUT;
  }
}
