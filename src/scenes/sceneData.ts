import type { Settings, SettingsStorage } from '../platform/settings';
import type { SaveStorage } from '../sim/save';
import type { ScenarioKey } from '../sim/scenarios';
import type { Season } from '../sim/seasons';
import type { GameState } from '../sim/types';
import type { ViewerFixture } from '../viewer/viewerFixtures';

/** The test parameters (`?tree=`, `?season=`, `?timeScale=`), read once by the boot scene. */
export interface ViewerOverrides {
  /** Builds the fixture tree, and the pot it stands in, the viewer shows instead of the first tree. */
  readonly tree: (() => ViewerFixture) | undefined;
  /** Season the viewer draws instead of the game's. */
  readonly season: Season | undefined;
  /** The day clock's `base_time_scale` instead of 1, so a test sees a day pass in seconds. */
  readonly timeScale: number | undefined;
}

/** What every scene after boot carries: the one save storage, the settings and the viewer overrides. */
export interface SharedSceneData {
  readonly storage: SaveStorage;
  readonly overrides: ViewerOverrides;
  /** Loaded once at boot; the one object every scene reads and the Settings panel mutates. */
  readonly settings: Settings;
  readonly settingsStorage: SettingsStorage;
  /** The seeded start the game was opened with (`?scenario=`), played from in-memory storage; undefined for a normal game. */
  readonly scenario: ScenarioKey | undefined;
}

export type TitleSceneData = SharedSceneData;

export interface WorldSceneData extends SharedSceneData {
  /** The state the world plays: a new game or the one loaded from `slot`. */
  readonly state: GameState;
  /** Slot F5 saves to and F9 loads from (1..SAVE_SLOT_COUNT). */
  readonly slot: number;
}

/** Hook fields the title publishes with nothing loaded. */
export const IDLE_HOOK = {
  season: '',
  day: -1,
  trees: 0,
  starterScore: -1,
  starterHeightCm: -1,
  paused: false,
  room: '',
  hud: '',
  frames: 0,
  panel: '',
  near: '',
  carrying: '',
  treeLocations: [],
  treeScores: [],
  inventory: {
    clay: 0,
    pot: 0,
    fancy_pot: 0,
    soil_premium: 0,
    wire: 0,
    fertilizer: 0,
    seed_juniper: 0,
    seed_maple: 0,
    seed_pine: 0,
    cutting_juniper: 0,
    cutting_maple: 0,
  },
  tutorialStep: -1,
  inspected: undefined,
  money: 0,
  weather: undefined,
  scenario: '',
} as const;
