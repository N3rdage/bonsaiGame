/**
 * The game is 3D and needs WebGL (Phaser's renderer and the Babylon world both
 * use it). Where a browser has it turned off or lacks it, a plain HTML message
 * stands in for the game: before Phaser boots, or over the room when the 3D
 * renderer fails to load.
 */

export const WEBGL_MESSAGE =
  'Bonsai Greenhouse needs WebGL, which this browser has turned off or does not support.';

/** The message element's id; index.html styles it. */
export const WEBGL_MESSAGE_ID = 'webgl-message';

/** Whether `doc` can make a WebGL context: a context on a throwaway canvas. */
export function webglAvailable(doc: Document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    return canvas.getContext('webgl2') !== null || canvas.getContext('webgl') !== null;
  } catch {
    return false;
  }
}

/** Covers the page with the WebGL message; a second call adds nothing. */
export function showWebglMessage(doc: Document): void {
  if (doc.getElementById(WEBGL_MESSAGE_ID)) return;
  const el = doc.createElement('div');
  el.id = WEBGL_MESSAGE_ID;
  el.setAttribute('role', 'alert');
  el.textContent = WEBGL_MESSAGE;
  doc.body.append(el);
}
