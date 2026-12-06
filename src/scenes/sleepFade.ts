/**
 * The screen's fade to black and back round a sleep: how long each half takes. Pure; the world
 * scene draws it as a black rectangle and runs the halves as tweens.
 */

/** Milliseconds the screen takes to go black while the body lies down. */
export const FADE_OUT_MS = 500;
/** Milliseconds the screen takes to come back from black in the bedroom. */
export const FADE_IN_MS = 600;
/** The longest a fade is under reduced motion: none, a cut. */
export const REDUCED_FADE_MS = 0;

/** Which half of the fade is under way: going to black (`out`) or coming back (`in`). */
export type FadePhase = 'out' | 'in';

/** How long `phase` takes: its full time, or none when the browser asks for reduced motion. */
export function fadeMs(phase: FadePhase, reducedMotion: boolean): number {
  if (reducedMotion) return REDUCED_FADE_MS;
  return phase === 'out' ? FADE_OUT_MS : FADE_IN_MS;
}

/** The black's opacity `elapsedMs` into `phase`, 0 to 1: rising through `out`, falling through `in`; a zero-length phase is already at its end. */
export function fadeAlpha(phase: FadePhase, elapsedMs: number, reducedMotion: boolean): number {
  const total = fadeMs(phase, reducedMotion);
  const t = total === 0 ? 1 : Math.min(1, Math.max(0, elapsedMs / total));
  return phase === 'out' ? t : 1 - t;
}
