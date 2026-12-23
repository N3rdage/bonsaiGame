/**
 * Per-machine settings (scr_settings), separate from the save slots: the
 * prototype's settings.json becomes one stored JSON text behind
 * SettingsStorage. Pure: no Phaser or DOM; the localStorage adapter is
 * localStorageSettingsStorage.ts. The prototype's window `scale` is not
 * ported, a browser's canvas already fits its window.
 */

import { parseTimeSpeed, type TimeSpeed } from '../sim/timeOfDay';

/** The finish the tree viewer shades in: Inked is the toon ramp with ink hulls, Real is physically based shading. */
export type ViewerFinish = 'inked' | 'real';

/** A stored value as a finish, or undefined when it is not one. */
export function parseViewerFinish(value: unknown): ViewerFinish | undefined {
  return value === 'inked' || value === 'real' ? value : undefined;
}

export interface Settings {
  fullscreen: boolean;
  weather: boolean;
  /** Sound effects on or off; every play call goes through audioAllowed (audio.ts). */
  sound: boolean;
  /** Music on or off, gated the same way. */
  music: boolean;
  /** The day clock's speed (1x, 2x or 4x). Per machine: a save never carries it. */
  timeSpeed: TimeSpeed;
  /** The tree viewer's finish for junipers: Inked (toon, ink hulls) or Real (physically based shading). Per machine: a save never carries it. */
  viewerFinish: ViewerFinish;
}

/** init_settings: windowed, weather particles on; sound and music on (the prototype had no mixer). */
export const DEFAULT_SETTINGS: Readonly<Settings> = {
  fullscreen: false,
  weather: true,
  sound: true,
  music: true,
  timeSpeed: 1,
  viewerFinish: 'inked',
};

/** Where the settings text lives; read gives undefined when there is none or it cannot be read. */
export interface SettingsStorage {
  read(): string | undefined;
  write(text: string): void;
}

/**
 * load_settings: the defaults with each known boolean key from storage laid
 * over them. Unknown keys, values of the wrong type, malformed JSON or an
 * unreadable store leave the defaults.
 */
export function loadSettings(storage: SettingsStorage): Settings {
  const settings = { ...DEFAULT_SETTINGS };
  const text = storage.read();
  if (text === undefined) return settings;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return settings;
  }
  if (typeof data !== 'object' || data === null) return settings;
  const stored = data as Record<string, unknown>;
  for (const key of ['fullscreen', 'weather', 'sound', 'music'] as const) {
    const value = stored[key];
    if (typeof value === 'boolean') settings[key] = value;
  }
  settings.timeSpeed = parseTimeSpeed(stored.timeSpeed) ?? DEFAULT_SETTINGS.timeSpeed;
  settings.viewerFinish = parseViewerFinish(stored.viewerFinish) ?? DEFAULT_SETTINGS.viewerFinish;
  return settings;
}

/** save_settings. */
export function saveSettings(storage: SettingsStorage, settings: Settings): void {
  const { fullscreen, weather, sound, music, timeSpeed, viewerFinish } = settings;
  storage.write(JSON.stringify({ fullscreen, weather, sound, music, timeSpeed, viewerFinish }));
}
