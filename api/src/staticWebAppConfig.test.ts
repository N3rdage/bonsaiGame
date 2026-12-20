/**
 * The host's route rules in `public/staticwebapp.config.json` that guard the
 * save sync routes ahead of the functions' own checks: saves need the syncer
 * role, health is open, sign-in is Microsoft only and `/api/*` never falls
 * back to the game page.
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

interface SwaConfig {
  navigationFallback: { exclude: string[] };
  routes: Route[];
}

const config = JSON.parse(
  readFileSync(path.join(import.meta.dirname, '../../public/staticwebapp.config.json'), 'utf8'),
) as SwaConfig;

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
});
