/**
 * The signed-in player as the Static Web Apps host reports it: the
 * `x-ms-client-principal` header, base64 JSON with `userId` and `userRoles`.
 * This header is the only source of a user id; the host strips any copy a
 * client sends.
 */

export const CLIENT_PRINCIPAL_HEADER = 'x-ms-client-principal';

export interface ClientPrincipal {
  userId: string;
  userRoles: string[];
}

// The host's user ids are hex; this also keeps them safe as table keys.
const USER_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** The principal in `header`, or undefined when it is missing or malformed. */
export function parseClientPrincipal(
  header: string | null | undefined,
): ClientPrincipal | undefined {
  if (header === null || header === undefined || header === '') return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const { userId, userRoles } = parsed as Record<string, unknown>;
  if (typeof userId !== 'string' || !USER_ID.test(userId)) return undefined;
  if (!Array.isArray(userRoles) || !userRoles.every((r) => typeof r === 'string')) {
    return undefined;
  }
  return { userId, userRoles };
}
