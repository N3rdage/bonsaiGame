import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../sim/scenarios';
import { PRODUCTION_HOST, scenarioFromLocation, scenarioHostAllowed } from './scenarioParam';

describe('scenarioFromLocation', () => {
  const search = '?scenario=juniper-repot-cutting';
  const STAGING = 'zealous-field-0dc915500-staging.eastasia.3.azurestaticapps.net';
  const PREVIEW = 'zealous-field-0dc915500-611.eastasia.3.azurestaticapps.net';
  const PRODUCTION_DEFAULT = 'zealous-field-0dc915500.3.azurestaticapps.net';

  it('reads the key on a preview, staging and a local server', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]', STAGING, PREVIEW]) {
      expect(scenarioFromLocation(search, host), host).toBe('juniper-repot-cutting');
    }
  });

  it("ignores it on the production host and production's own Static Web App address", () => {
    expect(scenarioFromLocation(search, PRODUCTION_HOST)).toBeUndefined();
    expect(scenarioFromLocation(search, PRODUCTION_DEFAULT)).toBeUndefined();
  });

  it('ignores it on any other host', () => {
    for (const host of [
      'staging.example.net',
      'example.com',
      'azurestaticapps.net',
      `${PREVIEW}.example.com`,
      'evil-1.eastasia.3.azurestaticapps.net.example.com',
      '192.168.1.10',
    ]) {
      expect(scenarioHostAllowed(host), host).toBe(false);
      expect(scenarioFromLocation(search, host), host).toBeUndefined();
    }
  });

  it.each(Object.keys(SCENARIOS))('reads %s off production only', (key) => {
    expect(scenarioFromLocation(`?scenario=${key}`, 'localhost')).toBe(key);
    expect(scenarioFromLocation(`?scenario=${key}`, PRODUCTION_HOST)).toBeUndefined();
  });

  it('ignores a missing or unknown key', () => {
    expect(scenarioFromLocation('', 'localhost')).toBeUndefined();
    expect(scenarioFromLocation('?scenario=nope', 'localhost')).toBeUndefined();
  });
});
