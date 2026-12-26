import { isScenarioKey, type ScenarioKey } from '../sim/scenarios';

/** The production host: one build serves staging and production, so the option is ignored here at runtime. */
export const PRODUCTION_HOST = 'bonsai.silly.ninja';

/** A local server: `vite dev`, `vite preview` and the browser suite. */
const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * A Static Web App environment other than production, such as
 * `<app>-staging.<region>.<n>.azurestaticapps.net` or `<app>-611.<region>.<n>...`
 * for a pull request's preview. Production's own default address,
 * `<app>.<n>.azurestaticapps.net`, has no environment suffix or region, so it
 * does not match.
 */
const SWA_ENVIRONMENT_HOST = /^[a-z0-9-]+-[a-z0-9]+\.[a-z0-9]+\.\d+\.azurestaticapps\.net$/;

/** Whether `?scenario=` may load on `hostname`: a local server, staging or a preview, and nowhere else. */
export function scenarioHostAllowed(hostname: string): boolean {
  return LOCAL_HOSTS.has(hostname) || SWA_ENVIRONMENT_HOST.test(hostname);
}

/** The scenario `?scenario=<key>` names, or undefined off the allowed hosts, with no param or an unknown key. */
export function scenarioFromLocation(search: string, hostname: string): ScenarioKey | undefined {
  if (!scenarioHostAllowed(hostname)) return undefined;
  const key = new URLSearchParams(search).get('scenario');
  return isScenarioKey(key) ? key : undefined;
}
