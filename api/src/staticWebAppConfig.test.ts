/**
 * The host's route rules in `public/staticwebapp.config.json` that guard the
 * save sync routes ahead of the functions' own checks: saves need the syncer
 * role, health is open, sign-in is Microsoft only (through the site's own
 * registration, with the roles function as the roles source) and `/api/*`
 * never falls back to the game page.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SYNCER_ROLE } from './config.js';

interface Route {
  route: string;
  allowedRoles?: string[];
  statusCode?: number;
}

interface Registration {
  openIdIssuer?: string;
  clientIdSettingName?: string;
  clientSecretSettingName?: string;
}

interface SwaConfig {
  navigationFallback: { exclude: string[] };
  auth?: {
    rolesSource?: string;
    identityProviders?: { azureActiveDirectory?: { registration?: Registration } };
  };
  routes: Route[];
}

const configText = readFileSync(
  path.join(import.meta.dirname, '../../public/staticwebapp.config.json'),
  'utf8',
);
const config = JSON.parse(configText) as SwaConfig;

function route(name: string): Route | undefined {
  return config.routes.find((r) => r.route === name);
}

describe('staticwebapp.config.json for save sync', () => {
  it('lets only the syncer role reach the saves routes', () => {
    expect(route('/api/saves/*')?.allowedRoles).toEqual([SYNCER_ROLE]);
  });

  it('leaves the health route anonymous', () => {
    expect(route('/api/health')?.allowedRoles).toEqual(['anonymous']);
  });

  it('answers 404 to the GitHub and X sign-in providers', () => {
    expect(route('/.auth/login/github')?.statusCode).toBe(404);
    expect(route('/.auth/login/twitter')?.statusCode).toBe(404);
  });

  it('keeps /api/* out of the navigation fallback', () => {
    expect(config.navigationFallback.exclude).toContain('/api/*');
  });

  it('asks the roles function for the roles after each sign-in', () => {
    expect(config.auth?.rolesSource).toBe('/api/roles');
  });

  it('signs in with Microsoft through the site’s own registration, issuer as a placeholder', () => {
    const registration = config.auth?.identityProviders?.azureActiveDirectory?.registration;
    expect(registration?.openIdIssuer).toBe('https://login.microsoftonline.com/TENANT_ID/v2.0');
    expect(registration?.clientIdSettingName).toBe('AAD_CLIENT_ID');
    expect(registration?.clientSecretSettingName).toBe('AAD_CLIENT_SECRET');
  });

  it('commits no tenant or client id', () => {
    expect(configText).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  });
});
