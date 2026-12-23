import Phaser from 'phaser';
import { trackFor } from '../platform/audio';
import { closeKeyState } from '../platform/fullscreen';
import { currentInputMode } from '../platform/inputMode';
import { registerSaveBeforeReload } from '../platform/swUpdate';
import { saveGame } from '../sim/save';
import { loadSlotForPlay, syncBlocksSlot } from './syncSlots';
import { seasonForDay, type Season } from '../sim/seasons';
import { scoreTree } from '../sim/scoring';
import { joinForest, liftOut, repotTree } from '../sim/growth';
import { UNCOVER_MAX_STEPS } from '../sim/rock';
import {
  inForest,
  nextBaseHeading,
  nextBaseLean,
  nextForestShape,
  nextPotShape,
  potOf,
  type PotView,
} from '../sim/pots';
import { inventoryCount, inventoryHas } from '../sim/inventory';
import { sellTree, shopBuy } from '../sim/shop';
import { takeGardenRock } from '../sim/gardenRock';
import { STYLE_KEYS, getStyle } from '../sim/styles';
import { SPECIES_KEYS, getSpecies } from '../sim/species';
import {
  MAX_TREE_NAME_LENGTH,
  carriedTree,
  pickUpTree,
  placeTree,
  putDownTree,
  renameTree,
  setTargetStyle,
  treeOnPedestal,
} from '../sim/tree';
import type { BonsaiTree, GameState, PlaceableKind } from '../sim/types';
import { styleNote, wiringNotes } from '../sim/grannyNotes';
import type { TreeMeshOptions } from '../viewer/treeMesh';
import { TreeViewer } from '../viewer/TreeViewer';
import { closeKeyName, escapeReachesPage } from '../world/closeKey';
import { keyLabel } from '../world/keyHints';
import { timeOfDay } from '../sim/timeOfDay';
import { hudText, timeText } from '../world/hud';
import { nearestInteractable, promptFor } from '../world/interactables';
import { carryLine, ghostShown, placementGhost, type PlacementGhost } from '../world/sceneLogic';
import {
  CARRY_TEXT,
  HUD_BADGE,
  TIME_TEXT,
  MENU_BUTTON,
  MENU_HOLD_MS,
  USE_CAPTION_GAP,
  useCircle,
  TOAST_X,
  menuItems,
  menuPanel,
} from '../world/menu';
import {
  PANEL,
  panelCloseLabel,
  PANEL_INSET,
  PANEL_TITLE_H,
  fitRows,
  loadSlotsPanel,
  panelClose,
  panelTitleY,
  pedestalPanel,
  type PanelModel,
} from '../world/panels';
import { SEED_KEYS, makePot, plantCutting, plantSeed, sowForest } from '../sim/planting';
import {
  NO_SELECTION,
  PLANTING_TABLE_KEY,
  nextSeedCount,
  WORKBENCH_KEY,
  plantPanel,
  plantSelection,
  selectId,
  type PlantSelection,
} from '../world/plantPanel';
import { clamp } from '../sim/vec3';
import {
  DISABLED_COLOR,
  FOOTER_COLOR,
  INSPECTOR_CLOSE,
  inspectorCloseLabel,
  INSPECTOR_INSET,
  INSPECTOR_PANEL,
  INSPECTOR_TITLE_H,
  NOTE_COLOR,
  inspectorAction,
  inspectorPanel,
  type InspectorButtonId,
  type InspectorView,
  type InspectorText,
} from '../world/inspector';
import { STEP_MS, fixedSteps, frameMs, joystickInput, keyboardInput } from '../world/input';
import { onKeyDown } from '../world/keys';
import {
  createPlayer,
  footstepDue,
  stepPlayer,
  type MoveInput,
  type PlayerState,
} from '../world/player';
import { occupiedSlots, readSlotRows } from '../world/saveSlots';
import {
  createSourcePlant,
  sourcePlantAction,
  sourcePlantPrompt,
  takeCutting,
  takeSeeds,
  type SourcePlantState,
} from '../sim/sourcePlant';
import type { SpeciesKey } from '../sim/types';
import { effectiveTimeScale, tickClock } from '../world/clock';
import { SLEEP_WEEK_DAYS, sleep } from '../world/sleep';
import { GARDEN_ROCK, GARDEN_ROOM, ROOMS } from '../world/gardenRoom';
import { landing, wallDoor } from '../world/doors';
import {
  PICK_UP_PROMPT,
  PLACEABLES,
  PLACEABLE_ROOMS,
  ghostFootprint,
  pickUpItem,
  placeItem,
  placedFurniture,
  placedProps,
  placedSpots,
  type PlacementRefusal,
} from '../world/placement';
import { SHED_ROOM, type DoorTarget, type Prop, type Room } from '../world/shedRoom';
import { treeSprites, treeTargets, treeLabel, type TreeTarget } from '../world/treeSprites';
import {
  JOIN_HELP,
  LIFT_OUT_HELP,
  renameCounter,
  renameInput,
  renamePanel,
  plantWithPanel,
  repotPanel,
  repotUncoverSteps,
  sellPanel,
  stylePanel,
} from '../world/treePanels';
import { SHOP_VEHICLE_KEY } from '../world/frontGardenRoom';
import { shopItemFor, shopPanel } from '../world/shopPanel';
import { INVENTORY_KEY, inventoryPanel, inventorySections } from '../world/inventoryPanel';
import {
  NOTEBOOK_KEY,
  NOTEBOOK_PANEL,
  notebookAction,
  notebookHeader,
  notebookOpeningPage,
  notebookPanel,
  notebookPreviewBox,
} from '../world/notebook';
import {
  seasonTipParts,
  skipConfirmPanel,
  tutorialPanel,
  type TutorialPanelModel,
} from '../world/tutorialPanel';
import { tutorialSkip, tutorialStepLabel } from '../sim/tutorial';
import { seasonTipFor } from '../sim/seasonTip';
import { SETTINGS_KEY, settingsPanel } from '../world/settingsPanel';
import {
  createParticles,
  isIndoor,
  stepParticles,
  weatherArea,
  weatherProfile,
  type Particle,
  type WeatherArea,
  type WeatherProfile,
} from '../world/weather';
import { GAME_HEIGHT, GAME_WIDTH, logicalToCss, type CssRect } from '../world/resolution';
import type { UiMetrics } from '../world/uiScale';
import { crispText, fitCamera, hitArea, sceneUi, setHitArea } from './crisp';
import { saveSettings } from '../platform/settings';
import { fullscreenState, onFullscreenChange, toggleSetting } from './settings';
import { CameraGesture, WHEEL_ZOOM_PER_UNIT, cameraRig, pressRoute } from '../world3d/camera';
import { DOOR_RULES, doorWalkedInto } from '../world3d/doorWalk';
import { BODY_HALF, cameraRelative } from '../world3d/move';
import { seatOf, seatTargets } from '../world3d/seats';
import { BED_PROP, BEDROOM_ROOM, WAKE_SPOT, bedTargets } from '../world/bedroomRoom';
import { fadeAlpha, fadeMs, type FadePhase } from './sleepFade';
import type { Facing } from '../world/player';
import { TapTracker, routeInput, standingSpot } from '../world3d/tap';
import { bodyRoom, bodyTargets } from '../world3d/solids';
import { spotMats, treeStands, viewStands } from '../world3d/trees';
import { World3d, setSurround } from '../world3d/world3d';
import { MusicPlayer, SoundPlayer } from './audio';
import type { TitleSceneData, WorldSceneData } from './sceneData';
import { PlateEdges, drawPanel, underline } from './inkPanel';
import {
  FONT_FAMILY,
  PANEL_STYLE,
  bodyStyle,
  cssColour,
  fontLoaded,
  hudStyle,
  labelStyle,
  worldLabelStyle,
} from './textStyle';

/** The plan heading the sleeper wakes facing (east, out into the room): the wake spot's facing as the 3D body turns. */
const WAKE_HEADING = 0;
const TOAST_MS = 2000;
const HUD_DEPTH = 10_000;
/** Modal panels and their dimmer sit above the HUD, so a press on the HUD under them hits the dimmer. */
const MODAL_DEPTH = 10_001;
/** A placement refusal as the prompt and toast say it: `In the way`. */
function refusalText(reason: PlacementRefusal | 'none left'): string {
  return reason.charAt(0).toUpperCase() + reason.slice(1);
}

/** The particle field of the room shown, built for one season (obj_weather's instance). */
interface WeatherField {
  readonly season: Season;
  readonly profile: WeatherProfile;
  readonly area: WeatherArea;
  readonly parts: Particle[];
}

type MoveKeys = Record<
  'left' | 'right' | 'up' | 'down' | 'a' | 'd' | 'w' | 's',
  Phaser.Input.Keyboard.Key
>;

/** The open panel: the HUD menu, or a modal one; `key` is the hook's `panel`. */
interface OpenPanel {
  readonly key: string;
  readonly modal: boolean;
  readonly parts: Phaser.GameObjects.GameObject[];
  readonly buttons: { id: string; text: Phaser.GameObjects.Text }[];
  /** The tree an open inspector shows, and its view (the compact layout's toggle). */
  readonly tree?: BonsaiTree;
  readonly view?: InspectorView;
  /** Removes what the panel put outside Phaser (the rename input). */
  readonly dispose?: () => void;
}

type HudPart = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible;

/** ui_bar's height in logical px. */
const BAR_H = 6;

/**
 * The world's logic and its HUD: the room's data, the player, what E can
 * reach, the panels and the day clock. The 3D world (src/world3d/) draws the
 * room, its trees, the player and the weather; this scene draws the HUD and
 * panels over it. A new or loaded game starts in the shed; a door puts the
 * player in its target room (`ROOMS` in src/world/gardenRoom.ts) at its target
 * spot. Room data, movement and the HUD text come from the pure modules in
 * src/world/; this scene only reads input, draws the HUD and publishes the
 * test hook.
 *
 * The 3D viewer is a DOM canvas over this one. While it is open the world
 * ignores its own keys and pointers and does not step.
 *
 * The Menu button (top-left) opens a panel with Save, Load, Settings and
 * Title; F5, F9 and Escape are the shortcuts of Save, Load and Title: save to
 * the active slot, reload it, go back to the title without saving (all through
 * src/sim/save.ts and the storage from boot). Settings opens the Settings
 * panel (src/world/settingsPanel.ts) as a modal.
 *
 * Within range of a prop the player shows its prompt and a round Use button
 * (E); interacting opens a modal panel (obj_ui_panel) over the dimmed room.
 * While a modal is open the player does not move and the room's keys, Menu and
 * the V key do nothing; Escape, Q or Close closes it (Q is a letter in the rename box). F9 on an empty or
 * unreadable slot opens the Load Game slot picker as such a panel.
 *
 * Trees are drawn from their `location` (src/world/treeSprites.ts): on the
 * floor grid, where they are interactables, or on a pedestal. A tree opens the
 * inspector (src/world/inspector.ts): Water, Fertilise and Skip go through its
 * pure dispatch and redraw it in place, Pick up and View in 3D are this
 * scene's, and Rename, Set Style, Sell and Repot open their sub-panels
 * (src/world/treePanels.ts), which act through src/sim/. Pedestal panels place the carried tree and the menu puts it down,
 * all through the location helpers in src/sim/tree.ts.
 *
 * The day clock (src/world/clock.ts) runs from the frame loop while the viewer
 * is closed, moving the state's time of day; `?timeScale=` speeds it up. Sleep
 * (Z) and Sleep a week, from the menu, advance it to the next morning or the
 * seventh at once (src/world/sleep.ts).
 *
 * While the tutorial runs, its corner panel (src/world/tutorialPanel.ts) sits
 * in the HUD under the badge, redrawn on any publish after the step or the
 * modal state changed it; its Skip opens a confirmation. J, the menu's `Notebook (J)` or a long press on Menu
 * opens Granny's notebook (src/world/notebook.ts), whose Prev and Next reopen
 * it on the new page. I or the menu's `Inventory (I)` opens the read-only
 * Inventory panel (src/world/inventoryPanel.ts).
 *
 * Ambient weather (src/world/weather.ts) falls over the room: the season's in
 * the garden, dust motes in the shed. Its field steps with the player, rebuilds
 * on room entry and when a day changes the season, and is off with the setting.
 *
 * The one camera draws the HUD, menu, toast, panels, dimmers and the tutorial
 * box on the unzoomed logical canvas.
 */
export class WorldScene extends Phaser.Scene {
  private ctx!: WorldSceneData;
  private viewTree: BonsaiTree | undefined;
  /** The `?tree=` fixture's own pot; undefined for the first tree, which stands in the game's pot. */
  private viewPot: PotView | undefined;
  /** The `?tree=` fixture's other trees in its pot, if it has any. */
  private viewMates: readonly BonsaiTree[] | undefined;
  /** Hook fields read once from the state the world was started with (new or loaded). */
  private base!: Pick<
    BonsaiTestHook,
    'version' | 'fontLoaded' | 'trees' | 'starterScore' | 'starterHeightCm'
  >;
  /** The room shown, and what its floor, walls and props were drawn as. */
  private room: Room = SHED_ROOM;
  /** The key of the door in `room` the player was set down beside on entering it, '' in the room the world started in. */
  private arrivedBeside = '';
  /** The Babylon room under the game's canvas while the 3D world setting is on (src/world3d/world3d.ts). */
  private world3d!: World3d;
  /** The pointers turning and zooming the 3D world's camera. */
  private readonly cameraGesture = new CameraGesture(cameraRig);
  /** The camera's presses followed down to up, to tell a tap from a drag. */
  private readonly taps = new TapTracker();
  /** The walk a tap in the 3D world set going, in the room's px: where to, and the prop to use there; ended by any key or stick, a panel, a new room or a wall. */
  private goal: { room: Room['key']; x: number; y: number; key?: string } | undefined;
  /** Whether the canvas has been cleared transparent so the 3D world shows through (setSurround). */
  private surrounded = false;
  /** obj_source_plant's counters, per plant key for this visit to the room. */
  private readonly plants = new Map<string, SourcePlantState>();
  /** The weather of the room shown, undefined while the setting is off; the 3D world draws it. */
  private weather: WeatherField | undefined;
  private viewer!: TreeViewer;
  private slots: BonsaiTestHook['slots'] = [];
  private toast!: Phaser.GameObjects.Text;
  private toastTimer: Phaser.Time.TimerEvent | undefined;
  /** The black over the room while a sleep fades out and in; under the HUD and the toast, so the day's toast reads throughout. */
  private fadeRect!: Phaser.GameObjects.Rectangle;
  /** The half of the sleep's fade under way, null when none is: the room's input is not live meanwhile. */
  private fade: FadePhase | null = null;
  private fadeTween: Phaser.Tweens.Tween | undefined;
  /** performance.now() of the last viewer close, so the Escape that closed it never leaves the room. */
  private viewerClosedAt = -1;
  private keys!: MoveKeys;
  private player!: PlayerState;
  private hud!: Phaser.GameObjects.Text;
  /** The tutorial corner panel's parts, the model they show (JSON, '' for none) and its button (Skip or Got it) while enabled. */
  private tutorialParts: HudPart[] = [];
  private tutorialDrawn = '';
  private tutorialButton: { id: string; text: Phaser.GameObjects.Text } | undefined;
  /** The compact corner panel's More / Less button while drawn, and the step (or tip) whose full text it has opened out; scene state, so a new step starts compact. */
  private tutorialToggle: { id: string; text: Phaser.GameObjects.Text } | undefined;
  private tutorialExpandedFor: string | undefined;
  /** The first-dormancy tip while the corner panel holds it; scene state, cleared by Got it or the notebook. */
  private seasonTip: string | undefined;
  /** The notebook page shown while it is open; scene state, never saved. */
  private notebookPage = 0;
  private menuButton!: Phaser.GameObjects.Text;
  /** The small `hold: Notebook` line under the Menu button, by touch only. */
  private menuHint!: Phaser.GameObjects.Text;
  /** The Use button's circle and label, and its caption: what Use will do. */
  private useDisc!: Phaser.GameObjects.Arc;
  private useLabel!: Phaser.GameObjects.Text;
  private hudPrompt!: Phaser.GameObjects.Text;
  private carryText!: Phaser.GameObjects.Text;
  private timeLine!: Phaser.GameObjects.Text;
  /** Props and floor trees, what E can reach. */
  private targets: readonly (Prop | TreeTarget)[] = [];
  /** The prop or floor tree in interact range of the player, if any. */
  private near: Prop | TreeTarget | undefined;
  private panel: OpenPanel | undefined;
  /** Placement mode (P): the kind being put down; scene state, never saved. */
  private placing: { kind: PlaceableKind } | undefined;
  /** While placing: the ghost's footprint and its placement check. */
  private ghost: PlacementGhost | undefined;
  /**
   * The UI metrics of the HUD and panels (src/world/uiScale.ts), read at
   * create; a resize updates only `hit`, so text sizes stay until a restart.
   */
  private ui!: UiMetrics;
  private accumulatorMs = 0;
  private frames = 0;
  private joystick: { id: number; x: number; y: number; input: MoveInput } | undefined;
  /** Every sound effect the world plays, behind the Sound switch (src/scenes/audio.ts). */
  private sfx!: SoundPlayer;
  /** The place's ambient loop, behind the Music switch (src/scenes/audio.ts). */
  private music!: MusicPlayer;
  /** The ink rules round the plated texts (the HUD rows and the world labels). */
  private plates!: PlateEdges;

  constructor() {
    super('world');
  }

  create(data: WorldSceneData): void {
    this.ctx = data;
    // Reads the settings live, so the Settings panel's Sound switch acts at once.
    this.sfx = new SoundPlayer(this.sound, () => this.ctx.settings);
    this.music = new MusicPlayer(this.sound, () => this.ctx.settings);
    const fixture = data.overrides.tree?.();
    this.viewTree = fixture?.tree ?? data.state.trees[0];
    this.viewPot = fixture?.pot;
    this.viewMates = fixture?.mates;
    const first = data.state.trees[0];
    this.base = {
      version: __APP_VERSION__,
      fontLoaded: fontLoaded(),
      trees: data.state.trees.length,
      starterScore: first ? scoreTree(first, data.state).total : -1,
      starterHeightCm: first ? first.trunk.heightCm : -1,
    };
    this.slots = occupiedSlots(readSlotRows(data.storage));
    this.toastTimer = undefined;
    this.fade = null;
    this.fadeTween = undefined;
    this.viewerClosedAt = -1;
    this.accumulatorMs = 0;
    this.frames = 0;
    this.joystick = undefined;
    this.cameraGesture.clear();
    this.panel = undefined;
    this.placing = undefined;
    this.ghost = undefined;
    // A save made in the bedroom loads there, standing at the wake spot; any
    // other room loads in the shed, as a new game starts. Other rooms have no
    // arrival spot but their door landings, and arriving at one would look as
    // if the player had just walked in; the bedroom has a natural one.
    const resume = data.state.room === BEDROOM_ROOM.key;
    this.room = resume ? BEDROOM_ROOM : SHED_ROOM;
    data.state.room = this.room.key;
    this.arrivedBeside = '';
    this.surrounded = false;
    this.plants.clear();
    this.tutorialParts = [];
    this.tutorialDrawn = '';
    this.tutorialButton = undefined;
    this.tutorialToggle = undefined;
    this.tutorialExpandedFor = undefined;
    this.seasonTip = undefined;
    this.player = resume
      ? { ...createPlayer(BEDROOM_ROOM), ...WAKE_SPOT }
      : createPlayer(SHED_ROOM);
    this.world3d = new World3d(this.game.canvas);
    this.plates = new PlateEdges(this);
    this.ui = sceneUi(this);
    fitCamera(this, this.onResize);

    this.buildWeather();

    this.fadeRect = this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000)
      .setOrigin(0)
      .setDepth(HUD_DEPTH - 1)
      .setAlpha(0)
      .setVisible(false);

    const hud = hudStyle(this.ui);
    this.hud = this.text(HUD_BADGE.right, HUD_BADGE.top, hudText(data.state), hud)
      .setOrigin(1, 0)
      .setDepth(HUD_DEPTH);
    this.carryText = this.text(CARRY_TEXT.right, CARRY_TEXT.top, '', hud)
      .setOrigin(1, 0)
      .setDepth(HUD_DEPTH);
    this.timeLine = this.text(
      TIME_TEXT.right,
      TIME_TEXT.top,
      timeText(data.state.timeOfDayS, data.settings.timeSpeed),
      hud,
    )
      .setOrigin(1, 0)
      .setDepth(HUD_DEPTH);
    this.refreshTargets();
    this.refreshNear();
    this.menuButton = this.createMenuButton(hud);
    this.createUseButton();
    this.toast = this.text(TOAST_X, 2, '', hud).setDepth(HUD_DEPTH);
    if (data.scenario !== undefined) {
      // Bottom centre, clear of the HUD's buttons.
      this.text(
        GAME_WIDTH / 2,
        GAME_HEIGHT - 2,
        `Scenario: ${data.scenario} · not saved`,
        worldLabelStyle(this.ui),
      )
        .setOrigin(0.5, 1)
        .setDepth(HUD_DEPTH);
    }

    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('WorldScene needs the keyboard plugin');
    const K = Phaser.Input.Keyboard.KeyCodes;
    // No capture: the viewer listens to the same keys on window while open.
    const key = (code: number): Phaser.Input.Keyboard.Key => keyboard.addKey(code, false);
    this.keys = {
      left: key(K.LEFT),
      right: key(K.RIGHT),
      up: key(K.UP),
      down: key(K.DOWN),
      a: key(K.A),
      d: key(K.D),
      w: key(K.W),
      s: key(K.S),
    };
    // Keydown events, not polled keys: a quick tap can go down and up within
    // one frame. While the viewer is open V is its View mode, so it is ignored here.
    // Through onKeyDown, which ignores Phaser's replays of an already handled event.
    onKeyDown(keyboard, 'V', () => {
      this.openViewer();
    });
    onKeyDown(keyboard, 'E', (event) => {
      // With nothing in reach E has no other use, so in the 3D world it turns the camera,
      // unless the press is the one that closed the viewer.
      if (this.cameraKeysLive() && !this.near) {
        if (event.timeStamp > this.viewerClosedAt) cameraRig.step(1);
      } else this.interact();
    });
    onKeyDown(keyboard, 'J', () => {
      this.toggleNotebook();
    });
    onKeyDown(keyboard, 'I', () => {
      this.toggleInventory();
    });
    onKeyDown(keyboard, 'Z', () => {
      this.goToSleep(1);
    });
    onKeyDown(keyboard, 'P', () => {
      this.togglePlacing();
    });
    (['ONE', 'TWO', 'THREE'] as const).forEach((name, i) => {
      onKeyDown(keyboard, name, () => {
        if (this.panel?.buttons.some((b) => b.id === `panel-slot-${String(i + 1)}`)) {
          this.pickPanelSlot(i + 1);
        }
      });
    });
    // Captured so the browser's own F5 (reload) never fires in the room.
    keyboard.addCapture([K.F5, K.F9]);
    onKeyDown(keyboard, 'F5', () => {
      if (this.roomKeysLive()) this.save();
    });
    onKeyDown(keyboard, 'F9', () => {
      if (this.roomKeysLive()) this.reload();
    });
    // Keyboard events reach Phaser after the viewer's own window listener, so
    // the Escape that closed the viewer is seen here with the viewer already
    // closed; its timestamp tells them apart.
    const closeOrLeave = (event: KeyboardEvent, leaveRoom: boolean): void => {
      if (this.viewer.isOpen || event.timeStamp <= this.viewerClosedAt) return;
      if (this.panel) this.closePanel();
      else if (this.placing) this.stopPlacing();
      else if (leaveRoom) this.toTitle();
    };
    onKeyDown(keyboard, 'ESC', (event) => {
      closeOrLeave(event, true);
    });
    // Q closes what Esc closes but never leaves the room, and is a letter in the rename box.
    onKeyDown(keyboard, 'Q', (event) => {
      if (document.activeElement instanceof HTMLInputElement) return;
      if (this.cameraKeysLive()) {
        // The press that closed the viewer is spent: it does not also turn the camera.
        if (event.timeStamp > this.viewerClosedAt) cameraRig.step(-1);
      } else closeOrLeave(event, false);
    });

    this.input.on(
      'pointerdown',
      (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        // A modal panel ignores presses outside it (its dimmer takes them).
        if (this.viewer.isOpen || this.panel?.modal) return;
        if (this.panel) {
          // A press outside the menu and its button closes it and starts no joystick.
          const inside: Phaser.GameObjects.GameObject[] = [
            this.menuButton,
            ...this.panel.parts,
            ...this.panel.buttons.map((b) => b.text),
          ];
          if (!over.some((o) => inside.includes(o))) this.closePanel();
          return;
        }
        const button = over.length > 0;
        // In the 3D world a press on a HUD button is held by the gesture, so a second finger anywhere,
        // on a button or not, makes both a pinch that only zooms and presses nothing as they lift.
        // A press on bare ground is the stick's only as a touch on the left half of the screen,
        // else it turns the camera.
        const role = button
          ? 'button'
          : pressRoute({
              world3d: true,
              touch: pointer.wasTouch,
              left: pointer.x < this.scale.width / 2,
            });
        const down = this.cameraGesture.down(pointer.id, pointer.x, pointer.y, role);
        if (down === 'stick') this.startStick(pointer);
        else if (down === 'drag')
          this.taps.down(pointer.id, pointer.x, pointer.y, performance.now());
        else if (down === 'pinch') this.joystick = undefined;
      },
    );
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.cameraGesture.move(pointer.id, pointer.x, pointer.y);
      this.taps.move(pointer.id, pointer.x, pointer.y);
      if (pointer.id !== this.joystick?.id) return;
      const { x, y } = this.screenPoint(pointer);
      this.joystick.input = joystickInput(x - this.joystick.x, y - this.joystick.y);
    });
    const release = (pointer: Phaser.Input.Pointer): boolean => {
      const kind = this.cameraGesture.up(pointer.id);
      if (pointer.id === this.joystick?.id) this.joystick = undefined;
      return this.taps.up(pointer.id, performance.now()) && kind === 'drag';
    };
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (release(pointer) && this.cameraKeysLive()) this.tapWorld(pointer);
    });
    this.input.on('pointerupoutside', (pointer: Phaser.Input.Pointer) => {
      release(pointer);
    });
    this.input.on(
      'wheel',
      (_pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
        if (this.world3d.active && this.roomKeysLive() && !this.panel) {
          cameraRig.zoom(Math.exp(dy * WHEEL_ZOOM_PER_UNIT));
        }
      },
    );

    this.viewer = new TreeViewer(document.body);
    this.viewer.onRender = this.publishHook;
    this.viewer.readFinish = () => this.ctx.settings.viewerFinish;
    this.viewer.onFinish = (finish) => {
      this.ctx.settings.viewerFinish = finish;
      saveSettings(this.ctx.settingsStorage, this.ctx.settings);
    };
    this.viewer.onSound = (key) => {
      this.sfx.play(key);
    };
    this.viewer.onClose = () => {
      this.viewerClosedAt = performance.now();
      this.music.play(trackFor(this.room.key));
      this.publishHook();
    };
    onFullscreenChange(this, () => {
      if (this.panel?.key === SETTINGS_KEY) this.openSettings();
    });
    // Phaser's sound manager pauses on blur but not on game.pause() (the rotate prompt, src/main.ts).
    // Both publish, as the paused game publishes nothing else. RESUME also comes
    // from the page being shown again, which leaves game.isPaused set, so the
    // rotate prompt's pause holds until game.resume() clears it.
    const pauseMusic = (): void => {
      this.music.pause();
      this.publishHook();
    };
    const resumeMusic = (): void => {
      if (this.game.isPaused) return;
      this.music.resume();
      this.publishHook();
    };
    this.game.events.on(Phaser.Core.Events.PAUSE, pauseMusic);
    this.game.events.on(Phaser.Core.Events.RESUME, resumeMusic);
    const unregisterSave = registerSaveBeforeReload(() => {
      this.save();
    });
    this.events.once('shutdown', () => {
      this.fadeTween?.remove();
      this.fadeTween = undefined;
      this.fade = null;
      unregisterSave();
      this.game.events.off(Phaser.Core.Events.PAUSE, pauseMusic);
      this.game.events.off(Phaser.Core.Events.RESUME, resumeMusic);
      this.panel?.dispose?.();
      this.viewer.destroy();
      this.world3d.dispose();
      setSurround(this.game, false);
      this.music.stop();
      keyboard.removeCapture([K.F5, K.F9]);
    });
    this.music.play(trackFor(this.room.key));
    this.publishHook();
  }

  private text(
    x: number,
    y: number,
    text: string,
    style: Phaser.Types.GameObjects.Text.TextStyle,
  ): Phaser.GameObjects.Text {
    const t = crispText(this, x, y, text, style);
    // A text on the plate (hudStyle, worldLabelStyle) gets the plate's ink rule.
    if (style.backgroundColor) this.plates.add(t);
    return t;
  }

  /** Starts the stick at the press `pointer` made. */
  private startStick(pointer: Phaser.Input.Pointer): void {
    const { x, y } = this.screenPoint(pointer);
    this.joystick = { id: pointer.id, x, y, input: { x: 0, y: 0 } };
  }

  /** A pointer in logical screen px through the HUD camera, so the joystick's dead zone and radius ignore the world zoom. */
  private screenPoint(pointer: Phaser.Input.Pointer): Phaser.Math.Vector2 {
    return this.cameras.main.getWorldPoint(pointer.x, pointer.y);
  }

  /**
   * A text button in `style` (the body style; the HUD's own buttons over the
   * room pass `hudStyle`), anchored at (`x`, `y`) by its origin, tappable over
   * `hitRect` of its bounds (setHitArea) at least `ui.hit` square. A tap
   * clicks unless its action played its own sound (SoundPlayer.tap).
   */
  private hudButton(
    x: number,
    y: number,
    label: string,
    onTap: () => void,
    originX = 0,
    originY = originX,
    style: Phaser.Types.GameObjects.Text.TextStyle = bodyStyle(this.ui),
  ): Phaser.GameObjects.Text {
    const button = this.text(x, y, keyLabel(label, currentInputMode()), style)
      .setOrigin(originX, originY)
      .setDepth(HUD_DEPTH);
    setHitArea(button, this.ui.hit).on('pointerup', () => {
      // Phaser emits this before the scene's pointerup, so a finger lifting over the button in a pinch lands here.
      if (this.cameraGesture.pinching) return;
      this.sfx.tap(onTap);
    });
    return button;
  }

  /**
   * The `Menu` button: a tap opens or closes the menu, a press held for MENU_HOLD_MS
   * opens the Notebook instead (and its release does nothing). By touch a small
   * line under it says so. A pinch does neither.
   */
  private createMenuButton(
    style: Phaser.Types.GameObjects.Text.TextStyle,
  ): Phaser.GameObjects.Text {
    const button = this.text(MENU_BUTTON.left, MENU_BUTTON.top, 'Menu', style)
      .setOrigin(0, 0)
      .setDepth(HUD_DEPTH);
    this.menuHint = this.text(
      MENU_BUTTON.left,
      MENU_BUTTON.top + button.displayHeight,
      'hold: Notebook',
      worldLabelStyle(this.ui),
    )
      .setOrigin(0, 0)
      .setDepth(HUD_DEPTH)
      .setVisible(false);
    let held = false;
    let timer: Phaser.Time.TimerEvent | undefined;
    const cancel = (): void => {
      timer?.remove();
      timer = undefined;
    };
    setHitArea(button, this.ui.hit)
      .on('pointerdown', () => {
        held = false;
        cancel();
        timer = this.time.delayedCall(MENU_HOLD_MS, () => {
          timer = undefined;
          if (this.cameraGesture.pinching) return;
          held = true;
          this.sfx.tap(() => {
            this.toggleNotebook();
          });
        });
      })
      .on('pointerout', cancel)
      .on('pointerupoutside', cancel)
      .on('pointerup', () => {
        cancel();
        if (held) {
          held = false;
          return;
        }
        if (this.cameraGesture.pinching) return;
        this.sfx.tap(() => {
          if (this.panel?.modal) return;
          if (this.panel) this.closePanel();
          else this.openMenu();
        });
      });
    return button;
  }

  /**
   * The round Use button (src/world/menu.ts `useCircle`), its "Use" label and, above it, the
   * caption saying what it will do; update() shows them while something is in reach.
   */
  private createUseButton(): void {
    const c = useCircle(this.ui);
    this.useDisc = this.add
      .circle(c.x, c.y, c.r, PANEL_STYLE.paper)
      .setStrokeStyle(2, PANEL_STYLE.ink)
      .setDepth(HUD_DEPTH)
      .setInteractive(
        new Phaser.Geom.Circle(c.r, c.r, c.r),
        (area: Phaser.Geom.Circle, x: number, y: number) => Phaser.Geom.Circle.Contains(area, x, y),
      )
      .on('pointerup', () => {
        // Phaser emits this before the scene's pointerup, so a finger lifting over the button in a pinch lands here.
        if (this.cameraGesture.pinching) return;
        this.sfx.tap(() => {
          this.interact();
        });
      });
    this.useLabel = this.text(c.x, c.y, 'Use', bodyStyle(this.ui))
      .setOrigin(0.5)
      .setDepth(HUD_DEPTH);
    this.hudPrompt = this.text(c.x + c.r, c.y - c.r - USE_CAPTION_GAP, '', hudStyle(this.ui))
      .setOrigin(1, 1)
      .setDepth(HUD_DEPTH);
  }

  /** The Use button's circle, centre and tap target, for the test hook. */
  private useControl(): {
    id: string;
    x: number;
    y: number;
    hit: { x: number; y: number; w: number; h: number };
  } {
    const c = useCircle(this.ui);
    return {
      id: 'interact',
      x: c.x,
      y: c.y,
      hit: { x: c.x - c.r, y: c.y - c.r, w: 2 * c.r, h: 2 * c.r },
    };
  }

  /** On a resize, after the cameras are refitted: the new tap target size on the HUD's buttons and the Use button's new size, then a publish. */
  private readonly onResize = (): void => {
    this.ui = { ...this.ui, hit: sceneUi(this).hit, gap: sceneUi(this).gap };
    for (const button of [this.menuButton, this.tutorialButton?.text, this.tutorialToggle?.text]) {
      if (button) setHitArea(button, this.ui.hit);
    }
    const c = useCircle(this.ui);
    this.useDisc.setPosition(c.x, c.y).setRadius(c.r);
    if (this.useDisc.input) this.useDisc.input.hitArea = new Phaser.Geom.Circle(c.r, c.r, c.r);
    this.useLabel.setPosition(c.x, c.y);
    this.publishHook();
  };

  /** No viewer, no modal panel and no sleep's fade under way: the room's own keys and buttons act. */
  private roomKeysLive(): boolean {
    return !this.viewer.isOpen && !this.panel?.modal && this.fade === null;
  }

  /**
   * A tap in the 3D world (a press the camera took and let go without a drag):
   * a prop picked by Babylon sets the player walking to it and using it, bare
   * floor sets the player walking there. The ids are the room data's, the same
   * the 2D world's interactables carry. A touch tap reaches a prop whose middle
   * is within one tap target (`ui.hit`) of it, the nearest first; a click must
   * hit the prop.
   */
  private tapWorld(pointer: Phaser.Input.Pointer): void {
    const hit = this.world3d.pick(
      pointer.x / this.scale.width,
      pointer.y / this.scale.height,
      pointer.wasTouch ? this.ui.hit : 0,
    );
    const room = this.room.key;
    if (!hit) return;
    if ('floor' in hit) {
      this.goal = { room, ...standingSpot(this.bodyRoom(), hit.floor, this.bodyHalf()) };
      return;
    }
    const prop = this.targets.find((t) => t.key === hit.hotspot);
    if (prop) this.goal = { room, x: prop.x, y: prop.y, key: prop.key };
  }

  /**
   * One step of a tap's walk, as the player's input in place of the keys:
   * undefined with no walk. The walk ends on arrival, when the target prop is
   * in reach (the same `nearestInteractable` the prompt uses; the prop is then
   * used), and when a panel opens or the room changes.
   */
  private walkStep(): MoveInput | undefined {
    const goal = this.goal;
    if (!goal) return undefined;
    if (this.panel || goal.room !== this.room.key) {
      this.goal = undefined;
      return undefined;
    }
    if (goal.key !== undefined) {
      const near = nearestInteractable(this.player, this.reachable(this.targets), this.bodyHalf());
      if (near?.key === goal.key) {
        this.goal = undefined;
        this.near = near;
        this.interact();
        return undefined;
      }
    }
    const route = routeInput(this.player, goal);
    if (route.arrived) this.goal = undefined;
    return route.input;
  }

  /** The body's half-extent in px: 0 for the 2D game's point, the drawn body's in the 3D world (stepPlayer's `half`, and how far past `INTERACT_RANGE` a prop is still in reach). */
  private bodyHalf(): number {
    return this.world3d.active ? BODY_HALF : 0;
  }

  /** The room the body collides with: the 2D game's walls, and in the 3D world the model props' footprints too (solids.ts). */
  private bodyRoom(): Room {
    return this.world3d.active ? bodyRoom(this.room) : this.room;
  }

  /** `targets` as the player reaches them: as they are in the 2D game, and in the 3D world with each model prop reached from its footprint (solids.ts `bodyTargets`). */
  private reachable(targets: readonly (Prop | TreeTarget)[]): readonly (Prop | TreeTarget)[] {
    return this.world3d.active ? bodyTargets(this.room, targets) : targets;
  }

  /** Whether Q and E turn the 3D world's camera: the room has the keys and nothing (a panel, a ghost being placed) has a use for them. */
  private cameraKeysLive(): boolean {
    return this.world3d.active && this.roomKeysLive() && !this.panel && !this.placing;
  }

  /** A panel's paper and frame (drawPanel), its title band `titleH` px tall; the paper is interactive, so a press on it reaches nothing beneath. */
  private panelBox(box: { x: number; y: number; w: number; h: number }, depth: number, titleH = 0) {
    const parts = drawPanel(this, box, titleH);
    for (const part of parts) part.setDepth(depth);
    return parts;
  }

  /** The modal dimmer over the room; interactive, so it takes the presses outside the panel. */
  private dimmer(): Phaser.GameObjects.Rectangle {
    const { colour, alpha } = PANEL_STYLE.dim;
    return this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, colour, alpha)
      .setOrigin(0)
      .setDepth(MODAL_DEPTH)
      .setInteractive();
  }

  private openMenu(): void {
    const placing = this.placing?.kind;
    const next = placing === undefined ? undefined : this.nextStockedKind(placing);
    const options = {
      carrying: carriedTree(this.ctx.state) !== undefined,
      placeable: this.placeable(),
      placing: placing !== undefined,
      escapeReaches: escapeReachesPage(closeKeyState()),
      nextKind: next !== undefined && next !== placing ? PLACEABLES[next].label : undefined,
    };
    const bg = this.panelBox(menuPanel(options, this.ui), HUD_DEPTH);
    const parts: Phaser.GameObjects.GameObject[] = [...bg];
    const actions = {
      inventory: () => {
        this.toggleInventory();
      },
      notebook: () => {
        this.toggleNotebook();
      },
      sleep: () => {
        this.goToSleep(1);
      },
      'sleep-week': () => {
        this.goToSleep(SLEEP_WEEK_DAYS);
      },
      save: () => {
        this.save();
        this.closePanel();
      },
      load: () => {
        this.closePanel();
        this.reload();
      },
      settings: () => {
        this.openSettings();
      },
      bench: () => {
        this.closePanel();
        this.world3d.startBench();
      },
      times: () => {
        this.closePanel();
        this.world3d.showTimes();
      },
      title: () => {
        this.toTitle();
      },
      putdown: () => {
        const tree = carriedTree(this.ctx.state);
        if (tree) putDownTree(this.ctx.state, tree, this.room.key);
        this.closePanel();
        this.relocated();
      },
      place: () => {
        this.closePanel();
        if (this.placing) this.stopPlacing();
        else this.togglePlacing();
      },
      'place-next': () => {
        this.closePanel();
        this.togglePlacing();
      },
    };
    const buttons = menuItems(options, this.ui).map((item) => {
      const text = this.hudButton(item.x, item.y, item.label, actions[item.id], 0, 0.5);
      parts.push(underline(this, text));
      return { id: `menu-${item.id}`, text };
    });
    this.panel = { key: 'menu', modal: false, parts, buttons };
    this.publishHook();
  }

  /**
   * A modal panel over the dimmed room (obj_ui_panel): title, rows and Close,
   * laid out by `fitRows` for the screen's tap targets. A row with an id is a
   * button and `onRow` gets its index.
   */
  private openPanel(
    unfitted: PanelModel,
    onRow: (index: number) => void = () => undefined,
  ): Phaser.GameObjects.Text[] {
    this.closePanel();
    this.joystick = undefined;
    const model = fitRows(unfitted, this.ui);
    const box = model.box ?? PANEL;
    const left = box.x + PANEL_INSET;
    const style = bodyStyle(this.ui);
    const text = (y: number, label: string, color: string, x = left) =>
      this.text(x, y, label, { ...style, color })
        .setOrigin(0, 0.5)
        .setDepth(MODAL_DEPTH);
    const parts: Phaser.GameObjects.GameObject[] = [
      this.dimmer(),
      ...this.panelBox(box, MODAL_DEPTH, PANEL_TITLE_H),
      text(panelTitleY(box), model.title, PANEL_STYLE.text),
    ];
    const buttons: OpenPanel['buttons'] = [];
    // A greyed row is plain text, not a control.
    const texts = model.rows.map((row, i) => {
      if (!row.id || row.enabled === false) {
        const color = row.enabled === false ? PANEL_STYLE.disabled : PANEL_STYLE.text;
        const t = text(row.y, row.text, row.color ?? color, row.x);
        if (row.align === 'right') t.setOrigin(1, 0.5);
        parts.push(t);
        return t;
      }
      const button = this.hudButton(
        row.x ?? left,
        row.y,
        row.text,
        () => {
          onRow(i);
        },
        0,
        0.5,
      );
      buttons.push({ id: row.id, text: button.setColor(row.color ?? PANEL_STYLE.text) });
      return button;
    });
    const at = panelClose(box);
    const close = this.hudButton(
      at.x,
      at.y,
      panelCloseLabel(closeKeyName(closeKeyState(), model.textEntry)),
      () => {
        this.closePanel();
      },
      0.5,
    );
    buttons.push({ id: 'panel-close', text: close });
    for (const b of buttons) parts.push(underline(this, b.text.setDepth(MODAL_DEPTH)));
    this.panel = { key: model.key, modal: true, parts, buttons };
    this.publishHook();
    return texts;
  }

  /** obj_ui_settings from the HUD menu; a toggle applies and saves, then reopens it in place. */
  private openSettings(): void {
    const model = settingsPanel(this.ctx.settings, fullscreenState(this));
    this.openPanel(model, (i) => {
      const id = model.rows[i]?.id ?? '';
      toggleSetting(this, this.ctx, id);
      if (id === 'panel-weather') this.buildWeather();
      if (id === 'panel-music') this.music.refresh();
      this.openSettings();
    });
  }

  /**
   * obj_ui_tree_repot_confirm; the soil toggle and the shape, lean and heading
   * controls reopen it with the flag flipped or the next shape, lean or heading.
   */
  private openRepot(
    tree: BonsaiTree,
    premiumSoil = false,
    shape = potOf(this.ctx.state, tree).shape,
    lean = tree.trunk.baseLeanDeg,
    heading = tree.trunk.baseAngleDeg,
    cutting = false,
    overRock = false,
    uncoverSteps = 0,
    removeRoot = false,
  ): void {
    const { state } = this.ctx;
    const model = repotPanel(
      tree,
      state,
      premiumSoil,
      this.ui,
      shape,
      lean,
      heading,
      cutting,
      overRock,
      uncoverSteps,
      removeRoot,
    );
    this.openPanel(model, (i) => {
      const id = model.rows[i]?.id;
      if (id === 'panel-soil') {
        this.openRepot(
          tree,
          !premiumSoil,
          shape,
          lean,
          heading,
          cutting,
          overRock,
          uncoverSteps,
          removeRoot,
        );
        return;
      }
      if (id === 'panel-pot-shape') {
        const next = inForest(state, tree) ? nextForestShape(shape) : nextPotShape(shape);
        this.openRepot(
          tree,
          premiumSoil,
          next,
          lean,
          heading,
          cutting,
          overRock,
          uncoverSteps,
          removeRoot,
        );
        return;
      }
      if (id === 'panel-plant-with') {
        this.openPlantWith(tree);
        return;
      }
      if (id === 'panel-lift-out') {
        const status = liftOut(tree, state);
        this.closePanel();
        if (status === 'ok') this.relocated();
        this.showToast(
          status === 'ok'
            ? `Lifted ${treeLabel(tree)} out into a pot of its own`
            : `Could not lift out: ${LIFT_OUT_HELP[status]}`,
        );
        return;
      }
      if (id === 'panel-base-lean') {
        this.openRepot(
          tree,
          premiumSoil,
          shape,
          nextBaseLean(lean),
          heading,
          cutting,
          overRock,
          uncoverSteps,
          removeRoot,
        );
        return;
      }
      if (id === 'panel-base-heading') {
        this.openRepot(
          tree,
          premiumSoil,
          shape,
          lean,
          nextBaseHeading(heading),
          cutting,
          overRock,
          uncoverSteps,
          removeRoot,
        );
        return;
      }
      if (id === 'panel-repot-cutting') {
        this.openRepot(
          tree,
          premiumSoil,
          shape,
          lean,
          heading,
          !cutting,
          overRock,
          uncoverSteps,
          removeRoot,
        );
        return;
      }
      if (id === 'panel-repot-rock') {
        this.openRepot(
          tree,
          premiumSoil,
          shape,
          lean,
          heading,
          cutting,
          !overRock,
          uncoverSteps,
          removeRoot,
        );
        return;
      }
      if (id === 'panel-repot-uncover') {
        const next = (uncoverSteps + 1) % (UNCOVER_MAX_STEPS + 1);
        this.openRepot(
          tree,
          premiumSoil,
          shape,
          lean,
          heading,
          cutting,
          overRock,
          next,
          removeRoot,
        );
        return;
      }
      if (id === 'panel-repot-remove-root') {
        this.openRepot(
          tree,
          premiumSoil,
          shape,
          lean,
          heading,
          cutting,
          overRock,
          uncoverSteps,
          !removeRoot,
        );
        return;
      }
      const tier = id === 'panel-repot-fancy' ? 1 : 0;
      const soil = premiumSoil && inventoryHas(state.inventory, 'soil_premium', 1) ? 1 : 0;
      const trunks = tree.secondaryTrunks.length;
      const hadRock = tree.rock !== null;
      const roots = tree.roots.length;
      const steps = repotUncoverSteps(tree, uncoverSteps, removeRoot);
      const done = repotTree(
        tree,
        state,
        tier,
        soil,
        shape,
        lean,
        heading,
        cutting,
        overRock,
        steps,
        removeRoot,
      );
      const revealed = done && hadRock ? tree.roots.length - roots + (removeRoot ? 1 : 0) : 0;
      this.closePanel();
      this.relocated();
      this.showToast(
        done
          ? `Repotted into a ${tier === 1 ? 'fancy' : 'standard'} ${shape} pot` +
              (tree.trunk.baseLeanDeg > 0 ? `, leaning ${String(tree.trunk.baseLeanDeg)}°` : '') +
              (tree.secondaryTrunks.length > trunks
                ? ', with a cutting planted as a new trunk'
                : '') +
              (!hadRock && tree.rock !== null ? ', planted over a rock' : '') +
              (steps > 0 ? ', roots uncovered' : '') +
              (removeRoot ? ', a root removed' : '') +
              (revealed === 1
                ? ', a new root showed'
                : revealed > 1
                  ? `, ${String(revealed)} new roots showed`
                  : '')
          : 'Could not repot',
      );
    });
  }

  /** The Plant with... chooser: the tree tapped joins `tree`'s pot as a forest. */
  private openPlantWith(tree: BonsaiTree): void {
    const { state } = this.ctx;
    const model = plantWithPanel(tree, state);
    this.openPanel(model, (i) => {
      const id = model.rows[i]?.id ?? '';
      const chosen = state.trees.find((t) => `panel-join-${String(t.id)}` === id);
      if (!chosen) return;
      const status = joinForest(chosen, tree, state);
      this.closePanel();
      if (status === 'ok') this.relocated();
      this.showToast(
        status === 'ok'
          ? `Planted ${treeLabel(chosen)} with ${treeLabel(tree)}`
          : `Could not plant together: ${JOIN_HELP[status]}`,
      );
    });
  }

  /** obj_ui_tree_sell_confirm: the tree leaves the room for good. */
  private openSell(tree: BonsaiTree): void {
    this.openPanel(sellPanel(tree, this.ctx.state), () => {
      const price = sellTree(this.ctx.state, tree);
      this.closePanel();
      this.relocated();
      if (price !== undefined) {
        this.sfx.play('coin');
        this.showToast(`Sold ${treeLabel(tree)} for ${String(price)} coins`);
      }
    });
  }

  /** obj_ui_shop: a Buy buys one, then the HUD and the reopened shop show the new money and count. */
  private openShop(): void {
    const { state } = this.ctx;
    const model = shopPanel(state, this.ui);
    this.openPanel(model, (i) => {
      const item = shopItemFor(model.rows[i]?.id ?? '');
      if (item) shopBuy(state, item.key, 1, item.price);
      this.hud.setText(hudText(state));
      this.openShop();
    });
  }

  /** obj_game_controller Step_0's J: closes the notebook if open, else opens it unless another modal is up. */
  private toggleNotebook(): void {
    if (this.panel?.key === NOTEBOOK_KEY) this.closePanel();
    else if (this.roomKeysLive()) this.openNotebook();
  }

  /** obj_game_controller Step_0's I: closes the inventory if open, else opens it unless another modal is up. */
  private toggleInventory(): void {
    if (this.panel?.key === INVENTORY_KEY) this.closePanel();
    else if (this.roomKeysLive()) this.openPanel(inventoryPanel(this.ctx.state.inventory));
  }

  /**
   * obj_ui_notebook on `page`, the active step's by default; Prev, Next,
   * Contents and the contents rows reopen it on their page. Opening it puts a held season tip away.
   */
  private openNotebook(page = notebookOpeningPage(this.ctx.state.tutorialStep)): void {
    this.seasonTip = undefined;
    const model = notebookPanel(this.ctx.state, page, currentInputMode());
    this.notebookPage = page;
    this.openPanel(model, (i) => {
      const next = notebookAction(this.ctx.state, page, model.rows[i]?.id ?? '');
      if (next !== undefined) this.openNotebook(next);
    });
    const { style, wiring, example } = notebookHeader(this.ctx.state, page);
    if (example === undefined) return;
    if (style !== undefined) {
      this.showExampleTree(styleNote(style).examples[example]?.tree, model);
    } else if (wiring !== undefined) {
      const tree = wiringNotes()[wiring][example]?.after;
      this.showExampleTree(tree, model, { trunkWire: wiring === 'trunk' });
    }
  }

  /**
   * The viewer's preview of Granny's example tree in the notebook's preview
   * box (as `fitRows` laid the page out), kept on the box through a resize and
   * closed with the panel by whatever route.
   */
  private showExampleTree(
    tree: BonsaiTree | undefined,
    model: PanelModel,
    options: TreeMeshOptions = {},
  ): void {
    if (!tree || !this.panel) return;
    const box = notebookPreviewBox(fitRows(model, this.ui).box ?? NOTEBOOK_PANEL, this.ui.hit);
    const rect = (): CssRect => logicalToCss(box, this.game.canvas.getBoundingClientRect());
    const { state } = this.ctx;
    if (
      !this.viewer.openPreview(tree, potOf(state, tree), seasonForDay(state.day), rect(), options)
    ) {
      return;
    }
    const place = (): void => {
      this.viewer.setPreviewRect(rect());
    };
    this.scale.on('resize', place);
    this.panel = {
      ...this.panel,
      dispose: () => {
        this.scale.off('resize', place);
        this.viewer.closePreview();
      },
    };
  }

  /** The hook's `notebook`: the page's header, and the preview's camera while the example tree is drawn. */
  private notebookHook(state: GameState): BonsaiTestHook['notebook'] {
    if (this.panel?.key !== NOTEBOOK_KEY) return undefined;
    const preview = this.viewer.previewSnapshot();
    return { ...notebookHeader(state, this.notebookPage), ...(preview ? { preview } : {}) };
  }

  /** obj_ui_tutorial_skip_confirm: Skip ends the tutorial, Cancel keeps it; both close. */
  private openSkipConfirm(): void {
    const model = skipConfirmPanel(currentInputMode());
    this.openPanel(model, (i) => {
      if (model.rows[i]?.id === 'panel-skip') tutorialSkip(this.ctx.state);
      this.closePanel();
    });
  }

  /**
   * The corner panel for the held season tip, else the current step, and the
   * modal state, redrawn only when its model changed (gone once the tutorial
   * is done and no tip is held); hidden under the viewer.
   */
  private drawTutorial(): void {
    const model = tutorialPanel(
      this.ctx.state.tutorialStep,
      this.panel?.modal === true,
      this.ui,
      this.seasonTip,
      {
        mode: currentInputMode(),
        expanded: this.tutorialExpandedFor === this.tutorialKey(),
        menuOpen: this.panel?.key === 'menu',
      },
    );
    const drawn = model ? JSON.stringify(model) : '';
    if (drawn !== this.tutorialDrawn) {
      for (const part of this.tutorialParts) part.destroy();
      this.tutorialButton = undefined;
      this.tutorialToggle = undefined;
      this.tutorialParts = model ? this.tutorialPartsFor(model) : [];
      this.tutorialDrawn = drawn;
    }
    for (const part of this.tutorialParts) part.setVisible(!this.viewer.isOpen);
  }

  /** What the corner panel shows now: the held season tip, else the step. */
  private tutorialKey(): string {
    return this.seasonTip ?? String(this.ctx.state.tutorialStep);
  }

  /** More / Less: opens the compact corner panel out to the step's full text, or folds it back. */
  private toggleTutorialExpanded(): void {
    const key = this.tutorialKey();
    this.tutorialExpandedFor = this.tutorialExpandedFor === key ? undefined : key;
    this.publishHook();
  }

  /**
   * The box (interactive, so a press on it starts no joystick), the texts and
   * the button, greyed while disabled: Skip asks to confirm, Got it puts the
   * season tip away.
   */
  private tutorialPartsFor(m: TutorialPanelModel): HudPart[] {
    const bg = drawPanel(this, m.box);
    const texts = m.texts.map((t) =>
      this.text(t.x, t.y, t.text, { ...labelStyle(this.ui), color: t.color }),
    );
    const { x: bx, y: by, label, id, enabled } = m.button;
    const button = enabled
      ? this.hudButton(
          bx,
          by,
          label,
          () => {
            if (id === 'tip-dismiss') this.dismissSeasonTip();
            else this.openSkipConfirm();
          },
          1,
          0,
        )
      : this.text(bx, by, label, {
          ...bodyStyle(this.ui),
          color: PANEL_STYLE.disabled,
        }).setOrigin(1, 0);
    if (enabled) this.tutorialButton = { id, text: button };
    const parts = [...bg, ...texts, button];
    const more = m.toggle
      ? this.hudButton(
          m.toggle.x,
          m.toggle.y,
          m.toggle.label,
          () => {
            this.toggleTutorialExpanded();
          },
          0,
          0,
        )
      : undefined;
    if (more && m.toggle) {
      this.tutorialToggle = { id: m.toggle.id, text: more };
      parts.push(more);
    }
    for (const part of parts) part.setDepth(HUD_DEPTH);
    // After the depth, which the underline takes from its button.
    if (enabled) parts.push(underline(this, button));
    if (more) parts.push(underline(this, more));
    return parts;
  }

  /** Got it: the corner panel goes back to the tutorial step, or away once the tutorial is done. */
  private dismissSeasonTip(): void {
    this.seasonTip = undefined;
    this.publishHook();
  }

  /** obj_ui_tree_style_picker, one tap per pick. */
  private openStyle(tree: BonsaiTree): void {
    const model = stylePanel(tree);
    this.openPanel(model, (i) => {
      const key = model.rows[i]?.id.replace('panel-style-', '') ?? '';
      const style = STYLE_KEYS.find((k) => k === key);
      setTargetStyle(tree, style ?? '');
      this.closePanel();
      this.showToast(style ? `Style: ${getStyle(style).displayName}` : 'Style cleared');
    });
  }

  /**
   * obj_ui_tree_rename with a DOM input over the canvas where the panel's
   * input box is. Enter in it saves; Escape reaches the scene's handler,
   * which closes the panel (and the input with it). The room's keys are dead
   * under the modal, so typing reaches nothing else.
   */
  private openRename(tree: BonsaiTree): void {
    const input = document.createElement('input');
    input.id = 'rename-input';
    input.maxLength = MAX_TREE_NAME_LENGTH;
    input.value = tree.name;
    input.style.position = 'fixed';
    input.style.boxSizing = 'border-box';
    input.style.background = cssColour(PANEL_STYLE.paper);
    input.style.color = PANEL_STYLE.text;
    input.style.border = `1px solid ${cssColour(PANEL_STYLE.ink)}`;
    input.style.fontFamily = FONT_FAMILY;
    const model = renamePanel(tree, input.value, escapeReachesPage(closeKeyState()));
    // Where openPanel draws the New name row: the model as fitted to the screen's tap targets.
    const box = renameInput(fitRows(model, this.ui));
    const place = (): void => {
      const r = this.game.canvas.getBoundingClientRect();
      const sx = r.width / GAME_WIDTH;
      const sy = r.height / GAME_HEIGHT;
      input.style.left = `${String(r.left + box.x * sx)}px`;
      input.style.top = `${String(r.top + (box.y - box.h / 2) * sy)}px`;
      input.style.width = `${String(box.w * sx)}px`;
      input.style.height = `${String(box.h * sy)}px`;
      input.style.fontSize = `${String(this.ui.body * sy)}px`;
    };
    const save = (): void => {
      const name = renameTree(tree, input.value);
      this.closePanel();
      this.relocated();
      this.showToast(`Renamed to ${name}`);
    };
    const texts = this.openPanel(model, save);
    input.addEventListener('input', () => {
      texts[2]?.setText(renameCounter(input.value, escapeReachesPage(closeKeyState())));
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') save();
    });
    place();
    this.scale.on('resize', place);
    document.body.appendChild(input);
    input.focus();
    if (this.panel) {
      this.panel = {
        ...this.panel,
        dispose: () => {
          this.scale.off('resize', place);
          input.remove();
        },
      };
    }
  }

  /**
   * obj_ui_tree_inspector over the dimmed room. Water, Fertilise and Skip
   * rebuild it in place: the new parts are drawn before the old ones go, so
   * the hook's `panel` stays `tree:<id>` throughout. Greyed buttons are plain
   * text, not controls.
   */
  private openInspector(tree: BonsaiTree, view: InspectorView = 'stats'): void {
    const { state } = this.ctx;
    const m = inspectorPanel(tree, state, this.ui, view);
    const box = INSPECTOR_PANEL;
    const line = (l: InspectorText, color: string = PANEL_STYLE.text) =>
      this.text(l.x, l.y, l.text, { ...labelStyle(this.ui), color }).setOrigin(0, 0.5);
    const big = bodyStyle(this.ui);
    const track = PANEL_STYLE.barTrack;
    const parts: (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth)[] = [
      this.dimmer(),
      ...this.panelBox(box, MODAL_DEPTH, INSPECTOR_TITLE_H),
      this.text(box.x + INSPECTOR_INSET, box.y + INSPECTOR_TITLE_H / 2, m.title, big).setOrigin(
        0,
        0.5,
      ),
      ...m.stats.map((l) => line(l)),
      ...m.notes.map((l) => line(l, NOTE_COLOR)),
      line(m.score),
      ...m.breakdown.flatMap((c) => [line(c.label), line(c.value)]),
      ...m.bars.flatMap((b) => [
        line({ text: b.label, x: b.x, y: b.y }),
        this.add
          .rectangle(b.trackX, b.y, b.trackW, BAR_H, track.colour, track.alpha)
          .setOrigin(0, 0.5),
        this.add
          .rectangle(b.trackX, b.y, b.trackW * clamp(b.value / b.max, 0, 1), BAR_H, b.color)
          .setOrigin(0, 0.5),
        this.add
          .rectangle(b.trackX, b.y, b.trackW, BAR_H)
          .setOrigin(0, 0.5)
          .setStrokeStyle(PANEL_STYLE.rule, PANEL_STYLE.ink),
        ...b.marks.map((mark) =>
          this.add.rectangle(
            b.trackX + (b.trackW * mark) / b.max,
            b.y,
            2,
            BAR_H + 4,
            PANEL_STYLE.ink,
          ),
        ),
        line({ text: b.text, x: b.textX, y: b.y }),
      ]),
      line(m.footer, FOOTER_COLOR),
    ];
    const actions: Record<InspectorButtonId, () => void> = {
      water: () => {
        this.care(tree, 'water');
      },
      fertilise: () => {
        this.care(tree, 'fertilise');
      },
      skip: () => {
        this.care(tree, 'skip');
      },
      pickup: () => {
        this.pickUp(tree);
      },
      view: () => {
        this.closePanel();
        this.openViewer(tree);
      },
      breakdown: () => {
        this.openInspector(tree, view === 'stats' ? 'score' : 'stats');
      },
      rename: () => {
        this.openRename(tree);
      },
      style: () => {
        this.openStyle(tree);
      },
      sell: () => {
        this.openSell(tree);
      },
      repot: () => {
        this.openRepot(tree);
      },
    };
    const buttons: OpenPanel['buttons'] = [];
    for (const b of m.toggle ? [m.toggle, ...m.buttons] : m.buttons) {
      if (b.enabled) {
        const text = this.hudButton(b.x, b.y, b.label, actions[b.id], 0, 0.5);
        buttons.push({ id: `panel-${b.id}`, text });
        parts.push(underline(this, text));
      } else {
        parts.push(
          this.text(b.x, b.y, b.label, { ...big, color: DISABLED_COLOR }).setOrigin(0, 0.5),
        );
      }
    }
    const close = this.hudButton(
      INSPECTOR_CLOSE.x,
      INSPECTOR_CLOSE.y,
      inspectorCloseLabel(closeKeyName(closeKeyState())),
      () => {
        this.closePanel();
      },
      1,
      0.5,
    );
    buttons.push({ id: 'panel-close', text: close.setColor(PANEL_STYLE.soft) });
    parts.push(underline(this, close));
    for (const part of parts) part.setDepth(MODAL_DEPTH);
    for (const b of buttons) b.text.setDepth(MODAL_DEPTH);
    this.destroyPanel();
    this.joystick = undefined;
    this.panel = { key: m.key, modal: true, parts, buttons, tree, view };
    this.publishHook();
  }

  /**
   * An inspector care button: the pure dispatch (and `water` when the watering
   * happened), then the tree sprite and the inspector redrawn.
   */
  private care(tree: BonsaiTree, id: 'water' | 'fertilise' | 'skip'): void {
    if (inspectorAction(this.ctx.state, tree, id) && id === 'water') this.sfx.play('water');
    this.refreshTargets();
    this.refreshNear();
    this.openInspector(tree, this.panel?.view);
  }

  private closePanel(): void {
    if (!this.panel) return;
    this.destroyPanel();
    this.publishHook();
  }

  private destroyPanel(): void {
    this.panel?.dispose?.();
    for (const part of this.panel?.parts ?? []) part.destroy();
    for (const button of this.panel?.buttons ?? []) button.text.destroy();
    this.panel = undefined;
  }

  /**
   * E or the Use button: while placing, the ghost's kind goes down.
   * Otherwise a floor tree or an occupied pedestal opens the tree's
   * inspector, an empty pedestal the Display Pedestal panel, a door
   * leads to its room, a source plant gives a cutting, the bicycle opens the
   * shop, the workbench makes a pot and the planting table opens Plant.
   */
  private interact(): void {
    if (!this.roomKeysLive()) return;
    if (this.world3d.seated) {
      this.world3d.standUp();
      return;
    }
    if (this.placing) {
      this.placeHere(this.placing.kind);
      return;
    }
    const near = this.near;
    if (!near) return;
    const { state } = this.ctx;
    if ('tree' in near) {
      this.world3d.play('interact');
      this.openInspector(near.tree);
      return;
    }
    const seat = seatOf(near.key);
    if (seat) {
      this.world3d.sit(seat);
      return;
    }
    if (near.key === BED_PROP.key) {
      this.goToSleep(1);
      return;
    }
    const { pedestalKey, target, speciesKey, placedId } = near;
    if (placedId !== undefined && near.prompt === PICK_UP_PROMPT) {
      this.pickUpPlaced(placedId, near.label);
      return;
    }
    // A door is walked through, not used: the body reaches for everything else.
    if (!target) this.world3d.play('interact');
    const tree = pedestalKey === undefined ? undefined : treeOnPedestal(state, pedestalKey);
    if (tree) {
      this.openInspector(tree);
    } else if (pedestalKey !== undefined) {
      const carried = carriedTree(state);
      this.openPanel(pedestalPanel(pedestalKey, carried), () => {
        if (carried) placeTree(state, carried, pedestalKey);
        this.closePanel();
        this.relocated();
      });
    } else if (target) {
      this.enterRoom(target);
    } else if (speciesKey) {
      this.takeFromPlant(near.key, speciesKey);
    } else if (near.key === SHOP_VEHICLE_KEY) {
      this.openShop();
    } else if (near.key === WORKBENCH_KEY) {
      this.showToast(makePot(state));
    } else if (near.key === PLANTING_TABLE_KEY) {
      this.openPlant(NO_SELECTION);
    } else if (near.key === GARDEN_ROCK.key) {
      // Taken, the rock leaves the live room: the targets and the 3D lawn follow.
      this.showToast(takeGardenRock(state));
      this.relocated();
    }
  }

  /**
   * obj_ui_plant_cutting: Select and the toggles reopen it with the new
   * selection; Plant plants the cutting or the seed through
   * src/sim/planting.ts and closes it.
   */
  private openPlant(selection: PlantSelection): void {
    const { state } = this.ctx;
    const sel = plantSelection(state, selection);
    const model = plantPanel(state, sel, this.ui);
    this.openPanel(model, (i) => {
      const id = model.rows[i]?.id;
      const choice = (['cutting', 'seed'] as const)
        .flatMap((kind) => SPECIES_KEYS.map((species) => ({ kind, species })))
        .find((c) => selectId(c.species, c.kind) === id);
      if (choice) this.openPlant({ ...sel, ...choice });
      else if (id === 'panel-fancy') this.openPlant({ ...sel, useFancyPot: !sel.useFancyPot });
      else if (id === 'panel-soil') this.openPlant({ ...sel, usePremiumSoil: !sel.usePremiumSoil });
      else if (id === 'panel-forest-count' && sel.species) {
        const seeds = inventoryCount(state.inventory, SEED_KEYS[sel.species]);
        this.openPlant({ ...sel, seedCount: nextSeedCount(sel.seedCount, seeds) });
      } else if (id === 'panel-forest-shape') {
        this.openPlant({ ...sel, forestShape: nextForestShape(sel.forestShape) });
      } else if (id === 'panel-plant' && sel.species && sel.seedCount > 1) {
        const trees = sowForest(
          state,
          sel.species,
          sel.seedCount,
          sel.forestShape,
          sel.useFancyPot,
          sel.usePremiumSoil,
        );
        this.closePanel();
        this.hud.setText(hudText(state));
        this.relocated();
        if (trees) {
          const name = getSpecies(sel.species).displayName;
          this.showToast(`Sowed a forest of ${String(trees.length)} ${name} seeds.`);
        }
      } else if (id === 'panel-plant' && sel.species) {
        const seed = sel.kind === 'seed';
        const plant = seed ? plantSeed : plantCutting;
        const tree = plant(state, sel.species, sel.useFancyPot, sel.usePremiumSoil);
        this.closePanel();
        this.hud.setText(hudText(state));
        this.relocated();
        if (tree) {
          const name = getSpecies(tree.speciesKey).displayName;
          this.showToast(seed ? `Planted a ${name} seed.` : `Planted a ${name}.`);
        }
      }
    });
  }

  /**
   * obj_door: the player lands beside the far door in the target room, facing
   * into it (doors.ts `landing`), and the room's floor, walls, props and trees
   * are drawn afresh. The source plants start a new visit, as the prototype's
   * room instances were recreated on entry.
   */
  private enterRoom(target: DoorTarget): void {
    this.stopPlacing();
    this.sfx.play('door');
    const room = ROOMS[target.room];
    this.moveToRoom(room, target.door, landing(room, wallDoor(room, target.door)));
  }

  /** The player in `room` at `spot`, `beside` the door it came through (none when it did not come by one): the room, its music and weather drawn afresh, the plants and any tap's walk started over. */
  private moveToRoom(
    room: Room,
    beside: string,
    { x, y, facing }: { readonly x: number; readonly y: number; readonly facing: Facing },
  ): void {
    this.room = room;
    this.ctx.state.room = room.key;
    this.arrivedBeside = beside;
    this.goal = undefined;
    this.music.play(trackFor(this.room.key));
    this.plants.clear();
    this.joystick = undefined;
    this.buildWeather();
    this.player = { ...this.player, x, y, facing };
    this.relocated();
  }

  /**
   * obj_weather's Create: a fresh field for the room shown and the season of
   * the day, or none (and nothing drawn) while the weather setting is off.
   */
  private buildWeather(): void {
    if (!this.ctx.settings.weather) {
      this.weather = undefined;
      return;
    }
    const season = seasonForDay(this.ctx.state.day);
    const profile = weatherProfile(season, isIndoor(this.room));
    const area = weatherArea(this.room);
    this.weather = { season, profile, area, parts: createParticles(profile, area) };
  }

  /** obj_source_plant: the season's cutting or seed rule in src/sim/sourcePlant.ts, its message as a toast. */
  private takeFromPlant(plantKey: string, speciesKey: SpeciesKey): void {
    const { state } = this.ctx;
    const plant = this.plants.get(plantKey) ?? createSourcePlant();
    this.plants.set(plantKey, plant);
    const take = sourcePlantAction(state.day) === 'seed' ? takeSeeds : takeCutting;
    this.showToast(take(state, plant, speciesKey));
  }

  /** The near target's prompt; a source plant's follows the season (Take Seeds in autumn). */
  private nearPrompt(near: Prop | TreeTarget): string {
    const seasonal = !('tree' in near) && near.speciesKey !== undefined;
    return promptFor(seasonal ? { ...near, prompt: sourcePlantPrompt(this.ctx.state.day) } : near);
  }

  /** The inspector's Pick up: refused with a toast while another tree is carried. */
  private pickUp(tree: BonsaiTree): void {
    const carried = carriedTree(this.ctx.state);
    this.closePanel();
    if (pickUpTree(this.ctx.state, tree)) {
      this.world3d.play('pickUp');
      this.relocated();
    } else if (carried) this.showToast(`Already carrying ${treeLabel(carried)}`);
  }

  /**
   * The room shown with the furniture placed in it: its display spots as props
   * (`Pick up` at an empty one while nothing is carried) and its pieces as
   * sorted furniture. Read wherever the props and sorted pieces are drawn or
   * targeted, so it follows the state on every redraw.
   */
  private liveRoom(): Room {
    return this.liveRoomOf(this.room);
  }

  /** `room` with the furniture placed in it, as `liveRoom` gives the room shown; the 3D world builds the rooms behind the doors from these. */
  private liveRoomOf(room: Room): Room {
    const { state } = this.ctx;
    const carrying = carriedTree(state) !== undefined;
    const rock = room.key === GARDEN_ROOM.key && !state.gardenRockFound ? [GARDEN_ROCK] : [];
    return {
      ...room,
      props: [...room.props, ...rock, ...placedProps(state, room, carrying)],
      furniture: [...room.furniture, ...placedFurniture(state, room)],
    };
  }

  /** Interact on an empty placed spot, empty-handed: the item back into the inventory, or refused while a tree is on it. */
  private pickUpPlaced(id: number, label: string): void {
    const result = pickUpItem(this.ctx.state, id);
    if (result === 'ok') {
      this.world3d.play('pickUp');
      this.relocated();
      this.showToast(`Picked up ${label}`);
    } else if (result === 'a tree is on it') {
      this.showToast('A tree is on it');
    }
  }

  /** The placeable kinds in stock, in PLACEABLES order. */
  private stockedKinds(): PlaceableKind[] {
    const kinds = Object.keys(PLACEABLES) as PlaceableKind[];
    return kinds.filter((k) => inventoryHas(this.ctx.state.inventory, k));
  }

  /** The stocked kind after `kind`, wrapping (`kind` itself when it is the only one); undefined with none. */
  private nextStockedKind(kind: PlaceableKind): PlaceableKind | undefined {
    const order = Object.keys(PLACEABLES);
    const stocked = this.stockedKinds();
    return stocked.find((k) => order.indexOf(k) > order.indexOf(kind)) ?? stocked[0];
  }

  /** The room takes furniture and some is in stock: placement mode can start. */
  private placeable(): boolean {
    return PLACEABLE_ROOMS.includes(this.room.key) && this.stockedKinds().length > 0;
  }

  /** P, and the menu's Place item and Next: start placing the first stocked kind, or switch to the next. */
  private togglePlacing(): void {
    if (!this.roomKeysLive()) return;
    if (this.placing) {
      const next = this.nextStockedKind(this.placing.kind);
      if (next) this.placing = { kind: next };
    } else if (this.placeable()) {
      const [first] = this.stockedKinds();
      if (first) this.placing = { kind: first };
    }
    this.refreshNear();
    this.publishHook();
  }

  /** Leaves placement mode, the ghost with it; the props and trees answer E again. */
  private stopPlacing(): void {
    if (!this.placing) return;
    this.placing = undefined;
    this.ghost = undefined;
    this.refreshNear();
    this.publishHook();
  }

  /** E while placing: `kind` down at the ghost, then the next stocked kind once it runs out; or the refusal as a toast. */
  private placeHere(kind: PlaceableKind): void {
    const { x, y } = ghostFootprint(kind, this.player);
    const result = placeItem(this.ctx.state, this.room, kind, x, y, this.player);
    if (typeof result === 'string') {
      this.showToast(refusalText(result));
      return;
    }
    if (!inventoryHas(this.ctx.state.inventory, kind)) {
      const next = this.nextStockedKind(kind);
      if (next) this.placing = { kind: next };
      else this.stopPlacing();
    }
    this.relocated();
    this.showToast(`Placed ${PLACEABLES[kind].label}`);
  }

  /** The Use button's caption: the prompt, without its `E: ` key hint by touch. */
  private captionText(): string {
    const text = this.prompt();
    return currentInputMode() === 'touch' ? text.replace(/^E: /, '') : text;
  }

  /** The prompt over the player: the placement's (Place <label>, or why not) while placing, else the near target's. */
  private prompt(): string {
    if (this.placing && this.ghost) {
      const { kind } = this.placing;
      const { rect, check } = this.ghost;
      return check === 'ok'
        ? promptFor({ ...rect, key: kind, prompt: `Place ${PLACEABLES[kind].label}` })
        : refusalText(check);
    }
    if (this.world3d.seated) {
      return this.world3d.standable ? promptFor({ key: 'stand', prompt: 'Stand', x: 0, y: 0 }) : '';
    }
    return this.near ? this.nearPrompt(this.near) : '';
  }

  /** After a location change: refresh the targets, the carry line and what is near, publish. */
  private relocated(): void {
    this.refreshTargets();
    this.refreshNear();
    this.publishHook();
  }

  /** What E can reach in the room (its props and floor trees) and the carry line, from the game state. */
  private refreshTargets(): void {
    const { state } = this.ctx;
    const room = this.liveRoom();
    this.targets = [...room.props, ...treeTargets(treeSprites(state, room))];
    this.carryText.setText(carryLine(state));
  }

  /** obj_ui_save_slots in load mode over the room; Close keeps the unsaved game. */
  private openLoadPicker(): void {
    this.openPanel(loadSlotsPanel(readSlotRows(this.ctx.storage)), (i) => {
      this.pickPanelSlot(i + 1);
    });
  }

  /** Loads a slot picked in the panel and makes it the active slot. */
  private pickPanelSlot(slot: number): void {
    const loaded = loadSlotForPlay(this.ctx.storage, slot);
    if ('state' in loaded) {
      this.scene.restart({ ...this.ctx, state: loaded.state, slot });
    } else {
      this.closePanel();
      this.showToast(loaded.message);
    }
  }

  private toTitle(): void {
    this.stopPlacing();
    const { storage, overrides, settings, settingsStorage, scenario } = this.ctx;
    const data: TitleSceneData = { storage, overrides, settings, settingsStorage, scenario };
    this.scene.start('title', data);
  }

  private save(): void {
    const { storage, state, slot } = this.ctx;
    try {
      saveGame(storage, state, slot);
      this.slots = occupiedSlots(readSlotRows(storage));
      this.showToast(`Saved to slot ${String(slot)}`);
    } catch {
      this.showToast(`Could not save to slot ${String(slot)}`);
    }
  }

  /**
   * F9: the active slot as last saved. On an empty or unreadable slot the Load
   * Game picker opens over the room instead, as the prototype's controller did
   * (obj_game_controller/Step_0.gml lines 31-41), and Close keeps the unsaved game.
   */
  private reload(): void {
    this.stopPlacing();
    const { storage, slot } = this.ctx;
    const blocked = syncBlocksSlot(storage, slot);
    if (blocked !== '') {
      this.showToast(blocked);
      return;
    }
    const loaded = loadSlotForPlay(storage, slot);
    if ('state' in loaded) this.scene.restart({ ...this.ctx, state: loaded.state });
    else this.openLoadPicker();
  }

  private showToast(text: string): void {
    this.toast.setText(text);
    this.toastTimer?.remove();
    this.toastTimer = this.time.delayedCall(TOAST_MS, () => {
      this.toast.setText('');
      this.publishHook();
    });
    this.publishHook();
  }

  override update(_time: number, delta: number): void {
    this.music.update(delta);
    const viewerOpen = this.viewer.isOpen;
    // A sleep's fade holds the room as a modal panel does: nothing moves or acts until it is over.
    const modal = this.panel?.modal === true || this.fade !== null;
    // A panel or the menu opening gets the body up.
    if (this.panel) this.world3d.standUp();
    const showInteract =
      (this.near !== undefined || this.placing !== undefined) && !viewerOpen && !modal;
    this.hud.setVisible(!viewerOpen);
    this.timeLine.setVisible(!viewerOpen);
    // An empty line would still draw its plate.
    this.carryText.setVisible(!viewerOpen && this.carryText.text !== '');
    this.toast.setVisible(this.toast.text !== '');
    this.menuButton.setVisible(!viewerOpen && !modal);
    // The hold hint shows by touch, while the menu is shut.
    this.menuHint.setVisible(
      !viewerOpen && !modal && !this.panel && currentInputMode() === 'touch',
    );
    this.useDisc.setVisible(showInteract);
    this.useLabel.setVisible(showInteract);
    const caption = showInteract && this.world3d.active ? this.captionText() : '';
    this.hudPrompt.setText(caption).setVisible(caption !== '');
    if (viewerOpen) {
      this.joystick = undefined;
      this.accumulatorMs = 0;
      return;
    }

    // The world sleeps through the fade: the wake is at time of day 0.
    if (this.fade === null) this.runClock(delta);
    const { steps, accumulatorMs } = fixedSteps(
      this.accumulatorMs,
      frameMs(delta, this.game.loop.rawDelta),
    );
    this.accumulatorMs = accumulatorMs;
    if (steps === 0) return;
    // A seated body gets up on the first move or tap-walk, and holds still until it has.
    const seated = this.world3d.seated !== null;
    const raw = this.joystick?.input ?? this.keyboardMove();
    if (seated && (raw.x !== 0 || raw.y !== 0 || this.goal)) this.world3d.standUp();
    const input = this.world3d.active ? cameraRelative(raw, cameraRig.alpha) : raw;
    // A key or the stick takes the player back from a tap's walk.
    if (raw.x !== 0 || raw.y !== 0) this.goal = undefined;
    for (let i = 0; i < steps; i += 1) {
      // obj_player_2d/Step_0: no movement while a UI panel is open.
      if (!modal && !seated) {
        const prev = this.player.walkAnim;
        const before = this.player;
        const walk = this.walkStep();
        this.player = stepPlayer(this.player, walk ?? input, this.bodyRoom(), this.bodyHalf());
        // A walk that went nowhere (a wall in the way) is given up.
        if (walk && this.player.x === before.x && this.player.y === before.y) this.goal = undefined;
        if (footstepDue(prev, this.player.walkAnim)) this.sfx.play('footstep');
        // The 3D world's doors are walked through: into the doorway, no Interact.
        const through =
          DOOR_RULES.walkThrough && !this.placing
            ? doorWalkedInto(this.player, walk ?? input, this.room)
            : undefined;
        if (through) {
          this.goal = undefined;
          this.enterRoom(through);
          break;
        }
      }
      // The weather keeps moving under panels, as the prototype's did.
      if (this.weather) stepParticles(this.weather.parts, this.weather.profile, this.weather.area);
      this.frames += 1;
    }
    this.refreshNear();
    this.hud.setText(hudText(this.ctx.state));
    this.draw3d(steps);
    this.publishHook();
  }

  /**
   * The 3D world (src/world3d/world3d.ts): while Babylon draws the
   * room under the canvas, the canvas's clear colour steps aside so it shows
   * through, and the HUD and panels draw over it.
   * The body animates on the game time this frame's `steps` covered.
   */
  private draw3d(steps = 0): void {
    const { state } = this.ctx;
    const season = seasonForDay(state.day);
    const room = this.liveRoom();
    const trees = treeStands(state, room, season);
    const mats = spotMats(state, room);
    // The 3D world draws the outdoor weather only.
    const weather = isIndoor(this.room) ? undefined : this.weather;
    const gameSeconds = (steps * STEP_MS) / 1000;
    this.world3d.setTimeOfDay(state.timeOfDayS);
    this.world3d.sync(
      room,
      this.player,
      trees,
      mats,
      season,
      weather,
      (key) => this.liveRoomOf(ROOMS[key]),
      gameSeconds,
      carriedTree(state) !== undefined,
      this.ghost && ghostShown(this.ghost, this.viewer.isOpen, this.panel?.modal === true)
        ? { ...this.ghost.rect, ok: this.ghost.check === 'ok' }
        : undefined,
      (key) => viewStands(state, room.key, key, (k) => this.liveRoomOf(ROOMS[k]), season),
    );
    const on = this.world3d.active;
    if (this.surrounded === on) return;
    this.surrounded = on;
    setSurround(this.game, on);
  }

  /**
   * The day clock (obj_game_controller Step_0), run while the viewer is closed,
   * modal panels or not; a passing day toasts the display revenue it paid.
   */
  private runClock(deltaMs: number): void {
    const { state, overrides, settings } = this.ctx;
    const timeScale = effectiveTimeScale(overrides.timeScale, settings.timeSpeed);
    const tick = tickClock(state, deltaMs / 1000, timeScale);
    this.daysPassed(tick.days, tick.revenue, false);
    const line = timeText(state.timeOfDayS, settings.timeSpeed);
    if (this.timeLine.text !== line) this.timeLine.setText(line);
  }

  /**
   * Sleep, Sleep a week and the bed (src/world/sleep.ts), from the room only: the world advances
   * `days` at once and toasts the new day; then the screen fades to black while the body lies down
   * where it stands, the player wakes in the bedroom beside the bed at the fade's black, and the
   * screen fades back in on the body lying in the bed. A sleep refused (the game is paused) does
   * nothing. A carried tree stays carried and comes along: it is game state, not the room's.
   */
  private goToSleep(days: number): void {
    if (!this.roomKeysLive()) return;
    this.closePanel();
    const slept = sleep(this.ctx.state, days);
    if (slept.days === 0) return;
    this.stopPlacing();
    this.joystick = undefined;
    this.goal = undefined;
    // Replaces a sit, so a seated body is standing again where it lies down.
    this.world3d.play('sleep');
    this.daysPassed(slept.days, slept.revenue, true);
    this.fadeTo('out', () => {
      this.wakeInBedroom();
      this.fadeTo('in', () => undefined);
    });
  }

  /** One half of the sleep's fade: the black rectangle's opacity tweened over `fadeMs`, then `done`; the phase is `this.fade` until then, and none after the last. */
  private fadeTo(phase: FadePhase, done: () => void): void {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ms = fadeMs(phase, reduced);
    const finish = (): void => {
      this.fadeTween = undefined;
      this.fadeRect.setAlpha(fadeAlpha(phase, ms, reduced)).setVisible(phase === 'out');
      done();
      if (phase === 'in') this.fade = null;
      this.publishHook();
    };
    this.fadeTween?.remove();
    this.fade = phase;
    this.fadeRect.setAlpha(fadeAlpha(phase, 0, reduced)).setVisible(true);
    if (ms === 0) {
      finish();
      return;
    }
    this.fadeTween = this.tweens.add({
      targets: this.fadeRect,
      alpha: fadeAlpha(phase, ms, reduced),
      duration: ms,
      onComplete: finish,
    });
    this.publishHook();
  }

  /** The sleeper's waking, at the fade's black: in the bedroom at its wake spot at morning, the body lying in the bed. */
  private wakeInBedroom(): void {
    this.moveToRoom(BEDROOM_ROOM, '', WAKE_SPOT);
    this.world3d.wakeInBed(WAKE_HEADING);
  }

  /**
   * After the clock or a sleep moved the world `days` days: the season tip,
   * the sprites regrown, the weather and wash on a new season, an open
   * inspector and the HUD refreshed, and a toast of the revenue paid (led by
   * the new day after a sleep).
   */
  private daysPassed(days: number, revenue: number, slept: boolean): void {
    const { state } = this.ctx;
    if (days === 0) return;
    const tip = seasonTipFor(state, state.day - days);
    if (tip !== undefined) {
      state.seasonTipShown = true;
      this.seasonTip = tip;
    }
    this.refreshTargets();
    this.refreshNear();
    // obj_weather's season recheck: the season only changes with the day.
    if (this.weather && this.weather.season !== seasonForDay(state.day)) this.buildWeather();
    if (this.panel?.tree) this.openInspector(this.panel.tree, this.panel.view);
    this.hud.setText(hudText(state));
    const paid = revenue > 0 ? `Display revenue: +$${String(revenue)}` : '';
    if (revenue > 0) this.sfx.play('coin');
    const toast = slept ? [`Day ${String(state.day)}`, paid].filter(Boolean).join('  |  ') : paid;
    if (toast) this.showToast(toast);
    else this.publishHook();
  }

  private keyboardMove(): MoveInput {
    const k = this.keys;
    return keyboardInput({
      left: k.left.isDown || k.a.isDown,
      right: k.right.isDown || k.d.isDown,
      up: k.up.isDown || k.w.isDown,
      down: k.down.isDown || k.s.isDown,
    });
  }

  /**
   * What the player is near: the interactable in reach (none while placing),
   * the placement ghost while placing, and the prompt over the player.
   */
  private refreshNear(): void {
    // Placing suppresses the props and trees: E puts the ghost's kind down instead.
    this.near = this.placing
      ? undefined
      : nearestInteractable(
          this.player,
          this.reachable([
            ...this.targets,
            ...seatTargets(this.room.key, this.world3d.active && this.world3d.bodyLoaded),
            ...bedTargets(this.room.key),
          ]),
          this.bodyHalf(),
        );
    this.ghost = this.placing
      ? placementGhost(this.placing.kind, this.room, this.ctx.state, this.player)
      : undefined;
  }

  /**
   * The 3D viewer on `viewTree`: the inspector's View in 3D passes its tree;
   * the V key shows the first tree, or the `?tree=` fixture.
   */
  private openViewer(viewTree = this.viewTree): void {
    const { overrides, state } = this.ctx;
    if (!viewTree || !this.roomKeysLive()) return;
    this.joystick = undefined;
    this.closePanel();
    this.stopPlacing();
    const pot = viewTree === this.viewTree ? this.viewPot : undefined;
    const mates = viewTree === this.viewTree ? this.viewMates : undefined;
    this.viewer.open(viewTree, overrides.season ?? seasonForDay(state.day), state, pot, mates);
    this.music.play(trackFor('viewer'));
    this.hud.setVisible(false);
    this.carryText.setVisible(false);
    this.timeLine.setVisible(false);
    this.menuButton.setVisible(false);
    this.menuHint.setVisible(false);
    this.useDisc.setVisible(false);
    this.useLabel.setVisible(false);
    this.hudPrompt.setVisible(false);
    this.publishHook();
  }

  /** Centres and tap targets of the tappable controls on screen, for the test hook; none under the viewer, only the panel's under a modal. */
  private controls(): BonsaiTestHook['controls'] {
    if (this.viewer.isOpen) return [];
    const at = (id: string, text: Phaser.GameObjects.Text) => {
      const c = text.getCenter();
      return { id, x: c.x, y: c.y, hit: hitArea(text) };
    };
    const rows = this.panel?.buttons.map((b) => at(b.id, b.text)) ?? [];
    if (this.panel?.modal) return rows;
    const interact = this.near || this.placing ? [this.useControl()] : [];
    const tutorial = this.tutorialButton
      ? [at(this.tutorialButton.id, this.tutorialButton.text)]
      : [];
    const toggle = this.tutorialToggle
      ? [at(this.tutorialToggle.id, this.tutorialToggle.text)]
      : [];
    return [at('menu', this.menuButton), ...interact, ...tutorial, ...toggle, ...rows];
  }

  private readonly publishHook = (): void => {
    const { state, slot } = this.ctx;
    const carried = carriedTree(state);
    const inspected = this.panel?.tree;
    const pot = inspected && potOf(state, inspected);
    this.drawTutorial();
    window.__bonsai = {
      ...this.base,
      season: seasonForDay(state.day),
      scenario: this.ctx.scenario ?? '',
      day: state.day,
      inventory: { ...state.inventory },
      tutorialStep: state.tutorialStep,
      tutorialLabel:
        this.tutorialParts.length > 0 && !this.viewer.isOpen
          ? this.seasonTip !== undefined
            ? seasonTipParts(this.seasonTip).label
            : tutorialStepLabel(state.tutorialStep)
          : '',
      seasonTip: this.seasonTip ?? '',
      notebook: this.notebookHook(state),
      inventorySections:
        this.panel?.key === INVENTORY_KEY ? inventorySections(state.inventory) : undefined,
      inspectorView: inspected && this.panel?.view,
      inspected: inspected &&
        pot && {
          id: inspected.id,
          waterLevel: inspected.waterLevel,
          fertilizedUntilDay: inspected.fertilizedUntilDay,
          ageDays: inspected.ageDays,
          vitality: inspected.vitality,
          vigor: inspected.vigor,
          heightCm: inspected.trunk.heightCm,
          revision: inspected.revision,
          name: inspected.name,
          targetStyle: inspected.targetStyle,
          potTier: pot.tier,
          potShape: pot.shape,
          baseLeanDeg: inspected.trunk.baseLeanDeg,
          baseAngleDeg: inspected.trunk.baseAngleDeg,
          soilTier: pot.soil,
          score: scoreTree(inspected, state).total,
        },
      money: state.money,
      activeSlot: slot,
      slots: this.slots,
      toast: this.toast.text,
      picker: '',
      panel: this.panel?.key ?? '',
      closeLabel: this.panel?.buttons.find((b) => b.id === 'panel-close')?.text.text ?? '',
      settings: { ...this.ctx.settings },
      lastSound: this.sfx.lastSound,
      recentSounds: [...this.sfx.recent],
      track: this.music.track,
      musicPaused: this.music.paused,
      near: this.near?.key ?? '',
      prompt: this.prompt(),
      carrying: carried ? treeLabel(carried) : '',
      treeLocations: state.trees.map((t) => ({
        id: t.id,
        name: treeLabel(t),
        location: potOf(state, t).location,
        potId: t.potId,
      })),
      treeScores: state.trees.map((t) => scoreTree(t, state).total),
      controls: this.controls(),
      ready: true,
      scene: this.scene.key,
      // The game state's own flag, not the viewer's, so a test sees what the
      // simulation would see after the viewer has let go.
      paused: state.paused,
      viewer: this.viewer.snapshot(),
      room: this.room.key,
      playerRoomPx: { x: this.player.x, y: this.player.y },
      fade: this.fade,
      world3d: this.world3d.snapshot(),
      roomBounds: { ...this.room.bounds },
      doors: this.room.props.flatMap(({ key, x, y, wall }) =>
        wall === undefined ? [] : [{ key, x, y, wall }],
      ),
      arrivedBeside: this.arrivedBeside,
      placed: state.placed
        .filter((p) => p.room === this.room.key)
        .map((p) => ({
          id: p.id,
          kind: p.kind,
          x: p.x,
          y: p.y,
          w: PLACEABLES[p.kind].w,
          h: PLACEABLES[p.kind].h,
          spots: placedSpots(p).map((s) => s.key),
        })),
      placing:
        this.placing && this.ghost
          ? { kind: this.placing.kind, ...this.ghost.rect, check: this.ghost.check }
          : undefined,
      placingVisible: ghostShown(this.ghost, this.viewer.isOpen, this.panel?.modal === true),
      hud: hudText(state),
      timeLine: this.timeLine.text,
      timeOfDay: timeOfDay(state.timeOfDayS).fraction,
      phase: timeOfDay(state.timeOfDayS).phase,
      timeSpeed: this.ctx.settings.timeSpeed,
      frames: this.frames,
    };
  };
}
