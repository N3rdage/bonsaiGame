import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  parseViewerFinish,
  saveSettings,
  type Settings,
  type SettingsStorage,
} from './settings';

class MemorySettingsStorage implements SettingsStorage {
  constructor(public text?: string) {}
  read(): string | undefined {
    return this.text;
  }
  write(text: string): void {
    this.text = text;
  }
}

describe('settings', () => {
  it('defaults to windowed with weather, sound and music on', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      fullscreen: false,
      weather: true,
      sound: true,
      music: true,
      timeSpeed: 1,
      viewerFinish: 'inked',
    });
    expect(loadSettings(new MemorySettingsStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips every key through save and load', () => {
    const storage = new MemorySettingsStorage();
    const settings: Settings = {
      fullscreen: true,
      weather: false,
      sound: false,
      music: true,
      timeSpeed: 4,
      viewerFinish: 'real',
    };
    saveSettings(storage, settings);
    expect(JSON.parse(storage.text ?? '')).toEqual(settings);
    expect(loadSettings(storage)).toEqual(settings);
    const quiet: Settings = {
      fullscreen: false,
      weather: true,
      sound: true,
      music: false,
      timeSpeed: 1,
      viewerFinish: 'inked',
    };
    saveSettings(storage, quiet);
    expect(loadSettings(storage)).toEqual(quiet);
  });

  it('loads settings saved before the audio switch with the defaults', () => {
    expect(loadSettings(new MemorySettingsStorage('{"fullscreen":false,"weather":true}'))).toEqual({
      fullscreen: false,
      weather: true,
      sound: true,
      music: true,
      timeSpeed: 1,
      viewerFinish: 'inked',
    });
  });

  it('lays known keys over the defaults and ignores unknown ones and wrong types', () => {
    expect(loadSettings(new MemorySettingsStorage('{"weather":false}'))).toEqual({
      ...DEFAULT_SETTINGS,
      weather: false,
    });
    const odd = new MemorySettingsStorage(
      '{"scale":3,"fullscreen":"yes","weather":0,"sound":"yes","music":null,"world3d":1,"timeSpeed":3,"x":true}',
    );
    const loaded = loadSettings(odd);
    expect(loaded).toEqual(DEFAULT_SETTINGS);
    expect(Object.keys(loaded).sort()).toEqual([
      'fullscreen',
      'music',
      'sound',
      'timeSpeed',
      'viewerFinish',
      'weather',
    ]);
  });

  it('loads a blob that still carries world3d, keeping its other settings and dropping it on save', () => {
    for (const world3d of [false, true]) {
      const storage = new MemorySettingsStorage(
        JSON.stringify({ fullscreen: true, weather: false, music: false, timeSpeed: 4, world3d }),
      );
      const loaded = loadSettings(storage);
      expect(loaded).toEqual({
        fullscreen: true,
        weather: false,
        sound: true,
        music: false,
        timeSpeed: 4,
        viewerFinish: 'inked',
      });
      saveSettings(storage, loaded);
      expect(JSON.parse(storage.text ?? '')).toEqual(loaded);
    }
  });

  it('gives the defaults for malformed or non-object text', () => {
    for (const text of ['{', 'null', '[]', '42', '"on"', '']) {
      expect(loadSettings(new MemorySettingsStorage(text))).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('returns a fresh object each load, never the shared defaults', () => {
    const settings = loadSettings(new MemorySettingsStorage());
    settings.weather = false;
    expect(DEFAULT_SETTINGS.weather).toBe(true);
  });

  it('saves and loads the viewer finish and rejects anything else', () => {
    for (const viewerFinish of ['inked', 'real'] as const) {
      const storage = new MemorySettingsStorage();
      saveSettings(storage, { ...DEFAULT_SETTINGS, viewerFinish });
      expect(loadSettings(storage).viewerFinish).toBe(viewerFinish);
    }
    for (const bad of ['Real', 'toon', 1, true, null]) {
      const text = JSON.stringify({ viewerFinish: bad });
      expect(loadSettings(new MemorySettingsStorage(text)).viewerFinish).toBe('inked');
    }
  });

  it('saves and loads the time speeds 1, 2 and 4 and rejects anything else', () => {
    for (const timeSpeed of [1, 2, 4] as const) {
      const storage = new MemorySettingsStorage();
      saveSettings(storage, { ...DEFAULT_SETTINGS, timeSpeed });
      expect(loadSettings(storage).timeSpeed).toBe(timeSpeed);
    }
    for (const bad of ['2', 3, 0, 8, null]) {
      const text = JSON.stringify({ timeSpeed: bad });
      expect(loadSettings(new MemorySettingsStorage(text)).timeSpeed).toBe(1);
    }
  });

  it('ignores an avatarScale stored by an older version and does not write one', () => {
    const stored = new MemorySettingsStorage(JSON.stringify({ weather: false, avatarScale: 0.9 }));
    const loaded = loadSettings(stored);
    expect(loaded).toEqual({ ...DEFAULT_SETTINGS, weather: false });
    expect(loaded).not.toHaveProperty('avatarScale');
    saveSettings(stored, loaded);
    expect(JSON.parse(stored.text ?? '')).not.toHaveProperty('avatarScale');
  });
});

describe('parseViewerFinish', () => {
  it('parses only the two finishes', () => {
    expect(parseViewerFinish('real')).toBe('real');
    expect(parseViewerFinish('inked')).toBe('inked');
    for (const bad of ['Real', 1, null, undefined, true]) {
      expect(parseViewerFinish(bad)).toBeUndefined();
    }
  });
});
