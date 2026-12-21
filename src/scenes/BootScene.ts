import fontUrl from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url';
import Phaser from 'phaser';
import { MUSIC_KEYS, SOUND_KEYS, audioUrl } from '../platform/audio';
import { LocalStorageSaveStorage } from '../platform/localStorageSaveStorage';
import { LocalStorageSettingsStorage } from '../platform/localStorageSettingsStorage';
import { FetchSaveSyncApi } from '../platform/saveSyncApi';
import { LocalStorageSyncRecordStore, SyncedSaveStorage } from '../platform/syncedSaveStorage';
import { loadSettings } from '../platform/settings';
import { scenarioFromLocation } from '../platform/scenarioParam';
import { MemorySaveStorage } from '../sim/save';
import { SCENARIOS } from '../sim/scenarios';
import { SEASONS } from '../sim/seasons';
import { VIEWER_FIXTURES, isViewerFixtureKey } from '../viewer/viewerFixtures';
import { parseTimeScale } from '../world/clock';
import type { TitleSceneData, WorldSceneData } from './sceneData';
import { FONT_KEY } from './textStyle';

/**
 * Entry scene: loads the sound effects and music, creates the one save storage the game
 * uses, loads the settings, reads the viewer's test parameters and hands them
 * to the title.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  /**
   * The UI font (src/scenes/textStyle.ts), so no text is drawn in the
   * fallback first, and the sound effects and music loops (src/platform/audio.ts), from
   * public/assets under the app's base path.
   */
  preload(): void {
    this.load.font(FONT_KEY, fontUrl, 'woff2');
    for (const key of [...SOUND_KEYS, ...MUSIC_KEYS]) {
      this.load.audio(key, audioUrl(import.meta.env.BASE_URL, key));
    }
  }

  create(): void {
    // `?tree=<fixture>` makes the viewer show a fixture tree instead of the
    // starter, for its screenshot tests; it stays until R4's interactables give
    // a real way to pick a tree.
    const params = new URLSearchParams(window.location.search);
    const fixtureKey = params.get('tree');
    // `?season=<spring|summer|autumn|winter>` overrides the game's season in
    // the viewer only, for the foliage screenshot tests; it stays like `?tree=`.
    const seasonParam = params.get('season');
    // `?timeScale=<n>` speeds the day clock up for the day-passing tests.
    const timeScale = parseTimeScale(params.get('timeScale'));

    // Loaded only: a stored fullscreen is not re-applied, browsers refuse it outside a tap.
    const settingsStorage = new LocalStorageSettingsStorage();
    // `?scenario=<key>` boots a seeded start (src/sim/scenarios.ts) from in-memory storage, so
    // no save path of it touches the player's real save; ignored on the production host.
    const scenario = scenarioFromLocation(window.location.search, window.location.hostname);
    const data: TitleSceneData = {
      scenario,
      // Local saves that can sync; the title syncs them only for a signed-in syncer.
      storage:
        scenario === undefined
          ? new SyncedSaveStorage(
              new LocalStorageSaveStorage(),
              new FetchSaveSyncApi(),
              new LocalStorageSyncRecordStore(),
            )
          : new MemorySaveStorage(),
      settings: loadSettings(settingsStorage),
      settingsStorage,
      overrides: {
        tree: isViewerFixtureKey(fixtureKey) ? VIEWER_FIXTURES[fixtureKey] : undefined,
        season: SEASONS.find((s) => s === seasonParam),
        timeScale,
      },
    };
    if (scenario === undefined) {
      this.scene.start('title', data);
    } else {
      const world: WorldSceneData = { ...data, state: SCENARIOS[scenario].build(), slot: 1 };
      this.scene.start('world', world);
    }
  }
}
