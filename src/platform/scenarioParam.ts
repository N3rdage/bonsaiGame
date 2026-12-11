import { isScenarioKey, type ScenarioKey } from '../sim/scenarios';

/** The production host: one build serves staging and production, so the option is ignored here at runtime. */
export const PRODUCTION_HOST = 'bonsai.silly.ninja';

/** The scenario `?scenario=<key>` names, or undefined on the production host, with no param or an unknown key. */
export function scenarioFromLocation(search: string, hostname: string): ScenarioKey | undefined {
  if (hostname === PRODUCTION_HOST) return undefined;
  const key = new URLSearchParams(search).get('scenario');
  return isScenarioKey(key) ? key : undefined;
}
