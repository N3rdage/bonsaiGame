import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../sim/scenarios';
import { PRODUCTION_HOST, scenarioFromLocation } from './scenarioParam';

describe('scenarioFromLocation', () => {
  const search = '?scenario=juniper-repot-cutting';

  it('reads the key on a preview, staging and localhost', () => {
    for (const host of ['localhost', 'x-1.azurestaticapps.net', 'staging.example.net']) {
      expect(scenarioFromLocation(search, host)).toBe('juniper-repot-cutting');
    }
  });

  it('ignores it on the production host', () => {
    expect(scenarioFromLocation(search, PRODUCTION_HOST)).toBeUndefined();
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
