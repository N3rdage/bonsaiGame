import Phaser from 'phaser';
import { shortCommit } from '../buildVersion';
import { closeKeyState } from '../platform/fullscreen';
import { currentViewport, isPhone } from '../platform/orientation';
import {
  SIGNED_OUT,
  SIGN_IN_URL,
  SIGN_OUT_URL,
  readAuthSession,
  type AuthSession,
} from '../platform/authSession';
import { readSaveFile, shareOrDownloadSave } from '../platform/saveFile';
import { SyncedSaveStorage, type SyncOutcome, type SyncSide } from '../platform/syncedSaveStorage';
import { loadGame, mostRecentSaveSlot } from '../sim/save';
import { checkImport, exportSave, importSave, type ImportCheck } from '../sim/saveTransfer';
import { createNewGameState } from '../sim/state';
import type { GameState } from '../sim/types';
import { closeKeyName, withCloseKey } from '../world/closeKey';
import { keyLabel } from '../world/keyHints';
import { currentInputMode } from '../platform/inputMode';
import { onKeyDown } from '../world/keys';
import {
  canPickSlot,
  corruptSlotsMessage,
  importFileText,
  importResultMessage,
  occupiedSlots,
  readSlotRows,
  slotRowText,
  type PickerMode,
  type SlotRow,
} from '../world/saveSlots';
import { GAME_HEIGHT, GAME_WIDTH } from '../world/resolution';
import {
  conflictSideText,
  slotSyncStatus,
  syncButtonLabel,
  syncBlocksSlot,
  syncOutcomeEffect,
  syncRowSuffix,
  withSlotSync,
  type SlotSync,
} from './syncSlots';
import {
  PANEL,
  panelCloseLabel,
  PANEL_INSET,
  PANEL_TITLE_H,
  fitRows,
  panelClose,
  panelTitleY,
} from '../world/panels';
import { SETTINGS_KEY, settingsPanel } from '../world/settingsPanel';
import { controlPitch, type UiMetrics } from '../world/uiScale';
import { SoundPlayer } from './audio';
import { crispText, fitCamera, hitArea, sceneUi, setHitArea } from './crisp';
import { fullscreenState, onFullscreenChange, toggleSetting } from './settings';
import { IDLE_HOOK, type TitleSceneData, type WorldSceneData } from './sceneData';
import { drawPanel, underline } from './inkPanel';
import { PANEL_STYLE, bodyStyle, fontLoaded } from './textStyle';

const CENTER_X = 240;
/** The title page: the whole canvas, one paper panel on the surround. */
const PAGE = { x: 0, y: 0, w: GAME_WIDTH, h: GAME_HEIGHT } as const;
/** The slot picker's and the overwrite confirmation's box, centred. */
const PICKER_BOX = { x: CENTER_X - 200, y: 75, w: 400, h: 150 } as const;
/** The title's size, and the menu buttons' (never under the copy's). */
const TITLE_PX = 20;
const TITLE_BUTTON_PX = 12;
/** The menu buttons: the first's centre and the pitch, widened to the tap target where that is taller. */
const MENU_TOP = 110;
const MENU_PITCH = 26;
/** The slot picker's rows: the first's centre and the pitch (likewise widened), and Cancel's lowest centre. */
const PICKER_TOP = 112;
const PICKER_PITCH = 24;
const PICKER_CANCEL_Y = 200;
/** The slot picker's text inset from its box, Cancel's and Import's offset from the centre, and the room under the lowest button. */
const PICKER_INSET = 12;
const PICKER_BUTTON_DX = 60;
/** The Load picker's bottom row, Cancel, Import and the sign-in button: their centres' offsets from the centre. */
const LOAD_BUTTONS_DX = [-130, -40, 90] as const;
/** The conflict screen's two copies: their columns' offset from the centre, and the rows of copy and buttons. */
const CONFLICT_DX = 95;
const CONFLICT_ROWS = { heading: 92, who: 120, side: 138, choose: 168, cancel: 202 } as const;
const PICKER_BOTTOM_PAD = 16;
/** The file chooser's types: what an export writes, and JSON saves. */
const IMPORT_ACCEPT = '.txt,text/plain,application/json';
/** The text of a thrown value. */
function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** The short SHA the version line shows. */
const COMMIT = shortCommit(__APP_COMMIT__);

/** Whether a title tap has already asked for fullscreen this page load (see TitleScene.phoneFullscreen). */
let phoneFullscreenAsked = false;

/** The sign-in session, read from `/.auth/me` once per page load (signing in or out reloads the page). */
let authSession: Promise<AuthSession> | undefined;

/** A save file the import accepted, held until a slot is picked. */
interface ImportFile {
  readonly text: string;
  readonly check: Extract<ImportCheck, { ok: true }>;
}

/**
 * Which panel is up: the menu, the slot picker, the overwrite confirmation for
 * a slot, the import's slot pick and its confirmation, a sync conflict, or Settings.
 */
type View =
  | { kind: 'menu' }
  | { kind: 'picker'; mode: PickerMode }
  | { kind: 'confirm'; slot: number }
  | { kind: 'import'; file: ImportFile }
  | { kind: 'import-confirm'; file: ImportFile; slot: number }
  | { kind: 'conflict'; slot: number; local: SyncSide; cloud: SyncSide }
  | { kind: 'settings' };

/**
 * Title (obj_title): New Game, Continue and Load Game over src/sim/save.ts,
 * with the slot picker of obj_ui_save_slots, and Settings
 * (src/world/settingsPanel.ts). An ink-and-paper page (PANEL_STYLE) like the world's panels; the
 * prototype's 3D hero tree is not ported yet and its Quit is not ported (a web
 * page has no quit). Every button also has a key (Enter, C, L, S; 1-3 in the
 * picker; Y/N to confirm; Escape or Q to back out) so tests drive it without canvas
 * coordinates. The version line in the corner opens the commit the build came
 * from (src/buildVersion.ts).
 */
export class TitleScene extends Phaser.Scene {
  private ctx!: TitleSceneData;
  private rows: SlotRow[] = [];
  private view: View = { kind: 'menu' };
  private message = '';
  private layer!: Phaser.GameObjects.Container;
  /** The enabled buttons of the current view, by id, for the test hook. */
  private buttons: { id: string; text: Phaser.GameObjects.Text }[] = [];
  /** The version line, a link to the commit the build came from. */
  private versionLink!: Phaser.GameObjects.Text;
  /** The UI metrics (src/world/uiScale.ts), read at create; a resize updates only `hit`. */
  private ui!: UiMetrics;
  /** The buttons' `click` (src/scenes/audio.ts), behind the Sound switch. */
  private sfx!: SoundPlayer;
  /** Set once a button has started the world, so the title no longer publishes the hook. */
  private leaving = false;
  /** The session `/.auth/me` gave, signed out until it answers. */
  private auth: AuthSession = SIGNED_OUT;
  /** Each slot's sync status, '' with sync off. */
  private syncStatuses: SlotSync[] = [];
  /** Slots whose last sync was a conflict, with both copies; such a row opens the conflict screen. */
  private conflicts = new Map<number, { local: SyncSide; cloud: SyncSide }>();
  /** Counts the scene's starts, so a sync answering after a restart is dropped. */
  private generation = 0;

  constructor() {
    super('title');
  }

  create(data: TitleSceneData): void {
    this.ctx = data;
    this.rows = readSlotRows(data.storage);
    this.message = corruptSlotsMessage(this.rows);
    this.view = { kind: 'menu' };
    this.sfx = new SoundPlayer(this.sound, () => this.ctx.settings);
    this.leaving = false;
    this.auth = SIGNED_OUT;
    this.syncStatuses = this.rows.map(() => '');
    this.conflicts = new Map();
    const generation = ++this.generation;
    authSession ??= readAuthSession();
    // Every slot syncs once per title start, so a save made last session is pushed now.
    void authSession.then((auth) => {
      if (generation !== this.generation || this.leaving) return;
      this.auth = auth;
      this.syncAll();
      this.draw();
    });
    this.layer = this.add.container(0, 0);
    this.ui = sceneUi(this);
    // A resize gives the buttons the new tap target size; the layout and text sizes stay until the next view or restart.
    fitCamera(this, () => {
      this.ui = { ...this.ui, hit: sceneUi(this).hit, gap: sceneUi(this).gap };
      for (const { text } of this.buttons) setHitArea(text, this.ui.hit);
      setHitArea(this.versionLink, this.ui.hit);
      this.publishHook();
    });

    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('TitleScene needs the keyboard plugin');
    // Through onKeyDown, which ignores Phaser's replays of an already handled event.
    onKeyDown(keyboard, 'ENTER', () => {
      if (this.view.kind === 'menu') this.newGame();
    });
    onKeyDown(keyboard, 'C', () => {
      if (this.view.kind === 'menu') this.continueGame();
    });
    onKeyDown(keyboard, 'L', () => {
      if (this.view.kind === 'menu') this.openPicker('load');
    });
    onKeyDown(keyboard, 'S', () => {
      if (this.view.kind === 'menu') this.show({ kind: 'settings' });
    });
    (['ONE', 'TWO', 'THREE'] as const).forEach((name, i) => {
      onKeyDown(keyboard, name, () => {
        if (this.view.kind === 'picker') this.pickSlot(this.view.mode, i + 1);
        else if (this.view.kind === 'import') this.pickImportSlot(this.view.file, i + 1);
      });
    });
    onKeyDown(keyboard, 'Y', () => {
      if (this.view.kind === 'confirm') this.startGame(this.view.slot, createNewGameState());
      else if (this.view.kind === 'import-confirm') this.finishImport(this.view);
    });
    onKeyDown(keyboard, 'D', () => {
      if (this.view.kind === 'conflict') this.settleConflict(this.view.slot, 'local');
    });
    onKeyDown(keyboard, 'K', () => {
      if (this.view.kind === 'conflict') this.settleConflict(this.view.slot, 'cloud');
    });
    onKeyDown(keyboard, 'N', () => {
      if (this.view.kind === 'confirm' || this.view.kind === 'import-confirm') this.back();
    });
    onKeyDown(keyboard, 'ESC', () => {
      this.back();
    });
    onKeyDown(keyboard, 'Q', () => {
      this.back();
    });
    onFullscreenChange(this, () => {
      if (this.view.kind === 'settings') this.draw();
    });

    this.draw();
  }

  /** One step back: a confirmation to its picker, a picker to the menu (the import's to the Load picker). */
  private back(): void {
    const view = this.view;
    if (view.kind === 'picker') this.leavePicker();
    else if (view.kind === 'settings') this.show({ kind: 'menu' });
    else if (view.kind === 'confirm') this.show({ kind: 'picker', mode: 'new' });
    else if (view.kind === 'import' || view.kind === 'conflict') {
      this.show({ kind: 'picker', mode: 'load' });
    } else if (view.kind === 'import-confirm') this.show({ kind: 'import', file: view.file });
  }

  private get continueSlot(): number {
    return mostRecentSaveSlot(this.ctx.storage);
  }

  private newGame(): void {
    if (this.rows.every((r) => r.status === 'empty')) {
      this.startGame(1, createNewGameState());
    } else {
      this.openPicker('new');
    }
  }

  private continueGame(): void {
    const slot = this.continueSlot;
    if (slot > 0) this.loadSlot(slot);
  }

  private openPicker(mode: PickerMode): void {
    if (mode === 'load') this.syncAll();
    this.show({ kind: 'picker', mode });
  }

  /** The storage to sync: only for a signed-in syncer, never for a seeded start. */
  private get syncStorage(): SyncedSaveStorage | undefined {
    const { storage, scenario } = this.ctx;
    const on = this.auth.syncer && scenario === undefined && storage instanceof SyncedSaveStorage;
    return on ? storage : undefined;
  }

  /** Syncs every slot not already syncing, in the background. */
  private syncAll(): void {
    this.rows.forEach(({ slot }) => {
      if (!this.syncStorage?.busy(slot)) this.runSync(slot, (s) => s.sync(slot));
    });
  }

  /**
   * True, with the reason shown, when a sync under way may still write `slot`
   * (src/scenes/syncSlots.ts); the slot is then not played, written or settled.
   */
  private blockedBySync(slot: number): boolean {
    const reason = syncBlocksSlot(this.ctx.storage, slot);
    if (reason === '') return false;
    this.message = reason;
    this.draw();
    return true;
  }

  /** Runs one sync of `slot`: it waits, then its outcome lands on the rows if the title is still up. */
  private runSync(slot: number, run: (storage: SyncedSaveStorage) => Promise<SyncOutcome>): void {
    const storage = this.syncStorage;
    if (!storage) return;
    const { generation } = this;
    this.syncStatuses = withSlotSync(this.syncStatuses, slot, 'waiting');
    void run(storage)
      // A local write that fails throws; it is shown like a refusal.
      .catch((err: unknown): SyncOutcome => ({ kind: 'refused', reason: errorText(err) }))
      .then((outcome) => {
        // A busy slot's own sync is still to answer, and that answer sets its status.
        if (outcome.kind === 'busy') return;
        if (generation !== this.generation || this.leaving) return;
        this.syncStatuses = withSlotSync(this.syncStatuses, slot, slotSyncStatus(outcome));
        if (outcome.kind === 'conflict') this.conflicts.set(slot, outcome);
        else this.conflicts.delete(slot);
        const { reread, message } = syncOutcomeEffect(outcome);
        if (reread) this.rows = readSlotRows(this.ctx.storage);
        if (message) this.message = message;
        this.draw();
      });
  }

  /** Settles a conflict with one copy, overwriting the other, and goes back to the Load picker. */
  private settleConflict(slot: number, keep: 'local' | 'cloud'): void {
    if (this.blockedBySync(slot)) return;
    this.conflicts.delete(slot);
    this.runSync(slot, (s) => (keep === 'local' ? s.keepLocal(slot) : s.takeCloud(slot)));
    this.show({ kind: 'picker', mode: 'load' });
  }

  /** Signs in or out: the host's pages, which come back to the title. */
  private toggleSignIn(): void {
    window.location.assign(this.auth.signedIn ? SIGN_OUT_URL : SIGN_IN_URL);
  }

  /**
   * Back to the menu from a picker. An export or import result belongs to the
   * picker it happened in, so it goes; an unreadable slot's warning stays.
   */
  private leavePicker(): void {
    this.message = corruptSlotsMessage(this.rows);
    this.show({ kind: 'menu' });
  }

  private pickSlot(mode: PickerMode, slot: number): void {
    const row = this.rows[slot - 1];
    if (!row || !canPickSlot(mode, row) || this.blockedBySync(slot)) return;
    const conflict = mode === 'load' ? this.conflicts.get(slot) : undefined;
    if (conflict) {
      this.show({ kind: 'conflict', slot, ...conflict });
      return;
    }
    if (mode === 'load') this.loadSlot(slot);
    else if (row.status === 'empty') this.startGame(slot, createNewGameState());
    else this.show({ kind: 'confirm', slot });
  }

  /** Offers slot `slot`'s text to the share sheet or a download; the outcome or a failure shows as the title's message. */
  private async exportSlot(slot: number): Promise<void> {
    const picker = this.view;
    let message: string;
    try {
      const file = exportSave(this.ctx.storage, slot);
      if (!file) {
        message = `Slot ${String(slot)} cannot be exported`;
      } else {
        const outcome = await shareOrDownloadSave(file);
        message = outcome === 'cancelled' ? '' : `Exported slot ${String(slot)}`;
      }
    } catch (err) {
      message = `Could not export slot ${String(slot)}: ${errorText(err)}`;
    }
    // The share sheet can stay open while the player backs out of this picker
    // or starts a game; a result arriving then belongs to no screen, so it is dropped.
    if (this.view !== picker || this.leaving) return;
    this.message = message;
    this.draw();
  }

  /**
   * Opens the file chooser. The input is made and clicked inside the button's
   * tap, so the browser counts it as the player's own action.
   */
  private chooseImportFile(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = IMPORT_ACCEPT;
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) void this.readImport(file);
    });
    input.click();
  }

  private async readImport(file: File): Promise<void> {
    let text: string;
    try {
      text = await readSaveFile(file);
    } catch (err) {
      this.refuseImport(errorText(err));
      return;
    }
    const check = checkImport(text);
    if (check.ok) {
      this.message = '';
      this.show({ kind: 'import', file: { text, check } });
    } else {
      this.refuseImport(check.reason);
    }
  }

  /** A refused file changes nothing: its reason shows over the Load picker. */
  private refuseImport(reason: string): void {
    this.message = reason;
    this.show({ kind: 'picker', mode: 'load' });
  }

  private pickImportSlot(file: ImportFile, slot: number): void {
    if (slot < 1 || slot > this.rows.length) return;
    this.show({ kind: 'import-confirm', file, slot });
  }

  private finishImport({ file, slot }: { file: ImportFile; slot: number }): void {
    if (this.blockedBySync(slot)) return;
    let message: string;
    try {
      message = importResultMessage(slot, importSave(this.ctx.storage, slot, file.text));
    } catch (err) {
      message = `Could not import into slot ${String(slot)}: ${errorText(err)}`;
    }
    this.rows = readSlotRows(this.ctx.storage);
    this.message = message;
    this.show({ kind: 'picker', mode: 'load' });
  }

  private loadSlot(slot: number): void {
    let state: GameState | undefined;
    try {
      state = loadGame(this.ctx.storage, slot);
    } catch (err) {
      this.message = `Could not load slot ${String(slot)}: ${errorText(err)}`;
      this.show({ kind: 'menu' });
      return;
    }
    if (state) this.startGame(slot, state);
  }

  private startGame(slot: number, state: GameState): void {
    if (this.blockedBySync(slot)) return;
    const data: WorldSceneData = { ...this.ctx, state, slot };
    this.leaving = true;
    this.scene.start('world', data);
  }

  /**
   * On a phone, the first tap on New Game, Continue or Load asks for
   * fullscreen (main.ts then locks landscape), inside the tap as browsers
   * require. Once per page; a refusal or no fullscreen (iOS Safari) plays on.
   */
  private phoneFullscreen(): void {
    if (phoneFullscreenAsked || !isPhone(currentViewport())) return;
    phoneFullscreenAsked = true;
    this.scale.startFullscreen();
  }

  private show(view: View): void {
    this.view = view;
    this.draw();
  }

  /**
   * A button of `size` px anchored by its origin, tappable over `hitRect` of
   * its bounds while enabled, else grey and not a control.
   */
  private button(
    id: string,
    x: number,
    y: number,
    label: string,
    enabled: boolean,
    onClick: () => void,
    { size = this.buttonPx(), originX = 0.5 }: { size?: number; originX?: number } = {},
  ): Phaser.GameObjects.Text {
    const text = this.text(x, y, keyLabel(label, currentInputMode()), {
      ...this.style(),
      fontSize: `${String(size)}px`,
      color: enabled ? PANEL_STYLE.text : PANEL_STYLE.disabled,
    }).setOrigin(originX, 0.5);
    this.layer.add(text);
    if (enabled) {
      setHitArea(text, this.ui.hit).on('pointerup', () => {
        this.sfx.tap(onClick);
        if (!this.leaving) this.publishHook();
      });
      this.buttons.push({ id, text });
      this.layer.add(underline(this, text));
    }
    return text;
  }

  /** A paper panel over `box` with its frame (drawPanel), its title band `titleH` px tall; the title has no joystick for it to shield. */
  private panel(box: { x: number; y: number; w: number; h: number }, titleH = 0): void {
    const [paper, frame] = drawPanel(this, box, titleH);
    this.layer.add([paper.removeInteractive(), frame]);
  }

  /** The title's copy style, from the UI metrics. */
  private style() {
    return bodyStyle(this.ui);
  }

  /** The title menu's buttons are a step larger than the copy. */
  private buttonPx(): number {
    return Math.max(TITLE_BUTTON_PX, this.ui.body);
  }

  private text(
    x: number,
    y: number,
    text: string,
    style: Phaser.Types.GameObjects.Text.TextStyle,
  ): Phaser.GameObjects.Text {
    return crispText(this, x, y, text, style);
  }

  private label(x: number, y: number, text: string, color: string = PANEL_STYLE.text): void {
    this.layer.add(this.text(x, y, text, { ...this.style(), color }).setOrigin(0.5));
  }

  private draw(): void {
    this.layer.removeAll(true);
    this.buttons = [];
    this.panel(PAGE);
    this.layer.add(
      this.text(CENTER_X, 34, 'Bonsai Greenhouse', {
        ...this.style(),
        fontSize: `${String(TITLE_PX)}px`,
        color: PANEL_STYLE.heading,
      }).setOrigin(0.5),
    );
    this.label(CENTER_X, 56, 'A cozy bonsai-growing sim', PANEL_STYLE.soft);
    this.versionLink = this.text(474, 264, `v${__APP_VERSION__} (${COMMIT})`, {
      ...this.style(),
      color: PANEL_STYLE.disabled,
    }).setOrigin(1, 1);
    setHitArea(this.versionLink, this.ui.hit).on('pointerup', () => {
      window.open(__APP_COMMIT_URL__, '_blank', 'noopener');
    });
    this.layer.add(this.versionLink);

    const view = this.view;
    // Rows a tap target and its gap apart where that is more than the layout's own pitch.
    const pitch = (base: number): number => Math.max(base, controlPitch(this.ui));
    if (view.kind === 'menu') {
      const y = (i: number): number => MENU_TOP + i * pitch(MENU_PITCH);
      this.button('new', CENTER_X, y(0), 'New Game (Enter)', true, () => {
        this.phoneFullscreen();
        this.newGame();
      });
      this.button('continue', CENTER_X, y(1), 'Continue (C)', this.continueSlot > 0, () => {
        this.phoneFullscreen();
        this.continueGame();
      });
      this.button('load', CENTER_X, y(2), 'Load Game (L)', true, () => {
        this.phoneFullscreen();
        this.openPicker('load');
      });
      this.button('settings', CENTER_X, y(3), 'Settings (S)', true, () => {
        this.show({ kind: 'settings' });
      });
    } else if (view.kind === 'settings') {
      this.drawSettings();
    } else if (view.kind === 'picker') {
      this.drawPicker(view.mode, pitch);
    } else if (view.kind === 'import') {
      this.drawImportPick(view.file, pitch);
    } else if (view.kind === 'import-confirm') {
      this.drawImportConfirm(view);
    } else if (view.kind === 'conflict') {
      this.drawConflict(view);
    } else {
      const row = this.rows[view.slot - 1];
      this.panel(PICKER_BOX);
      this.label(CENTER_X, 96, `Slot ${String(view.slot)} already has a save:`);
      if (row) this.label(CENTER_X, 116, slotRowText(row), PANEL_STYLE.note);
      this.label(
        CENTER_X,
        140,
        'Overwriting starts a new game and erases this save.',
        PANEL_STYLE.warn,
      );
      this.button('confirm-no', CENTER_X - 60, 190, 'Cancel (N)', true, () => {
        this.show({ kind: 'picker', mode: 'new' });
      });
      this.button('confirm-yes', CENTER_X + 60, 190, 'Overwrite (Y)', true, () => {
        this.startGame(view.slot, createNewGameState());
      });
    }
    // A picker grows past this line on a phone, so it shows the message in its own title band.
    const inPicker = view.kind === 'picker' || view.kind === 'import';
    if (this.message && !inPicker) this.label(CENTER_X, 240, this.message, PANEL_STYLE.warn);
    this.publishHook();
  }

  /** The picker's box and its lowest button's centre, tall enough for a row per slot at `pitch`. */
  private pickerBox(pitch: (base: number) => number): {
    box: { x: number; y: number; w: number; h: number };
    rowY: (i: number) => number;
    bottomY: number;
  } {
    const rowY = (i: number): number => PICKER_TOP + i * pitch(PICKER_PITCH);
    const bottomY = Math.max(PICKER_CANCEL_Y, rowY(this.rows.length));
    const box = { ...PICKER_BOX, h: bottomY + PICKER_BOTTOM_PAD - PICKER_BOX.y };
    return { box, rowY, bottomY };
  }

  /** A picker's title band: the title's message (an import refused, an export done) when there is one, else `title`. */
  private pickerTitle(title: string): void {
    if (this.message) this.label(CENTER_X, 88, this.message, PANEL_STYLE.warn);
    else this.label(CENTER_X, 88, title);
  }

  /**
   * The slot picker: a row per slot with its text, and in Load mode an Export
   * button at the right of a readable save's row and Import beside Cancel.
   */
  private drawPicker(mode: PickerMode, pitch: (base: number) => number): void {
    const { box, rowY, bottomY } = this.pickerBox(pitch);
    this.panel(box, PANEL_TITLE_H);
    const inviteOnly = this.auth.signedIn && !this.auth.syncer ? ' · Sync is invite-only' : '';
    this.pickerTitle(mode === 'new' ? 'New Game - Pick a Slot' : `Load Game${inviteOnly}`);
    this.rows.forEach((row, i) => {
      const action =
        mode === 'new'
          ? row.status === 'empty'
            ? '  [Use]'
            : '  [Overwrite]'
          : syncRowSuffix(this.slotSync(row.slot));
      this.button(
        `slot-${String(row.slot)}`,
        box.x + PICKER_INSET,
        rowY(i),
        `${String(row.slot)}: ${slotRowText(row)}${action}`,
        canPickSlot(mode, row),
        () => {
          this.pickSlot(mode, row.slot);
        },
        { size: this.ui.body, originX: 0 },
      );
      if (mode === 'load' && row.status === 'occupied') {
        this.button(
          `export-${String(row.slot)}`,
          box.x + box.w - PICKER_INSET,
          rowY(i),
          'Export',
          true,
          () => {
            void this.exportSlot(row.slot);
          },
          { size: this.ui.body, originX: 1 },
        );
      }
    });
    const cancel = withCloseKey('Cancel', closeKeyName(closeKeyState()));
    const close = (): void => {
      this.leavePicker();
    };
    if (mode === 'load') {
      const [cancelDx, importDx, signDx] = LOAD_BUTTONS_DX;
      this.button('cancel', CENTER_X + cancelDx, bottomY, cancel, true, close);
      this.button('import', CENTER_X + importDx, bottomY, 'Import', true, () => {
        this.chooseImportFile();
      });
      // A seeded start never syncs, so it offers no sign-in.
      if (this.ctx.scenario === undefined) {
        this.button('sync', CENTER_X + signDx, bottomY, syncButtonLabel(this.auth), true, () => {
          this.toggleSignIn();
        });
      }
    } else {
      this.button('cancel', CENTER_X, bottomY, cancel, true, close);
    }
  }

  /** Slot `slot`'s sync status as shown: '' unless sync is on. */
  private slotSync(slot: number): SlotSync {
    return this.syncStorage ? (this.syncStatuses[slot - 1] ?? '') : '';
  }

  /** Both copies of a conflicted slot side by side; keeping one overwrites the other. */
  private drawConflict(view: Extract<View, { kind: 'conflict' }>): void {
    this.panel(PICKER_BOX);
    this.label(
      CENTER_X,
      CONFLICT_ROWS.heading,
      `Slot ${String(view.slot)} changed here and in the cloud`,
    );
    const sides = [
      { dx: -CONFLICT_DX, who: 'This device:', side: view.local },
      { dx: CONFLICT_DX, who: 'Cloud:', side: view.cloud },
    ];
    for (const { dx, who, side } of sides) {
      this.label(CENTER_X + dx, CONFLICT_ROWS.who, who);
      this.label(CENTER_X + dx, CONFLICT_ROWS.side, conflictSideText(side), PANEL_STYLE.note);
    }
    this.button(
      'keep-local',
      CENTER_X - CONFLICT_DX,
      CONFLICT_ROWS.choose,
      "Keep this device's (D)",
      true,
      () => {
        this.settleConflict(view.slot, 'local');
      },
    );
    this.button(
      'keep-cloud',
      CENTER_X + CONFLICT_DX,
      CONFLICT_ROWS.choose,
      "Keep the cloud's (K)",
      true,
      () => {
        this.settleConflict(view.slot, 'cloud');
      },
    );
    const cancel = withCloseKey('Cancel', closeKeyName(closeKeyState()));
    this.button('cancel', CENTER_X, CONFLICT_ROWS.cancel, cancel, true, () => {
      this.back();
    });
  }

  /** Which slot an accepted import file goes into: every slot, empty or not. */
  private drawImportPick(file: ImportFile, pitch: (base: number) => number): void {
    const { box, rowY, bottomY } = this.pickerBox(pitch);
    this.panel(box, PANEL_TITLE_H);
    this.pickerTitle('Import - Pick a Slot');
    this.rows.forEach((row, i) => {
      this.button(
        `slot-${String(row.slot)}`,
        box.x + PICKER_INSET,
        rowY(i),
        `${String(row.slot)}: ${slotRowText(row)}`,
        true,
        () => {
          this.pickImportSlot(file, row.slot);
        },
        { size: this.ui.body, originX: 0 },
      );
    });
    this.button(
      'cancel',
      CENTER_X,
      bottomY,
      withCloseKey('Cancel', closeKeyName(closeKeyState())),
      true,
      () => {
        this.back();
      },
    );
  }

  /** The file beside the slot it would replace. */
  private drawImportConfirm(view: { file: ImportFile; slot: number }): void {
    const row = this.rows[view.slot - 1];
    this.panel(PICKER_BOX);
    this.label(CENTER_X, 92, 'Import this save:');
    this.label(CENTER_X, 108, importFileText(view.file.check), PANEL_STYLE.note);
    this.label(CENTER_X, 130, `into slot ${String(view.slot)}, replacing:`);
    if (row) this.label(CENTER_X, 146, slotRowText(row), PANEL_STYLE.note);
    this.button('confirm-no', CENTER_X - PICKER_BUTTON_DX, 190, 'Cancel (N)', true, () => {
      this.back();
    });
    this.button('confirm-yes', CENTER_X + PICKER_BUTTON_DX, 190, 'Import (Y)', true, () => {
      this.finishImport(view);
    });
  }

  /** The Settings panel model in its box, fitted as the world fits it; a toggle applies, saves and redraws it. */
  private drawSettings(): void {
    const model = fitRows(settingsPanel(this.ctx.settings, fullscreenState(this)), this.ui);
    const box = model.box ?? PANEL;
    this.panel(box, PANEL_TITLE_H);
    const left = box.x + PANEL_INSET;
    this.layer.add(this.text(left, panelTitleY(box), model.title, this.style()).setOrigin(0, 0.5));
    const size = this.ui.body;
    for (const row of model.rows) {
      this.button(
        row.id,
        left,
        row.y,
        row.text,
        row.enabled !== false,
        () => {
          toggleSetting(this, this.ctx, row.id);
          this.draw();
        },
        { size, originX: 0 },
      );
    }
    const close = panelClose(box);
    this.button(
      'panel-close',
      close.x,
      close.y,
      panelCloseLabel(closeKeyName(closeKeyState())),
      true,
      () => {
        this.show({ kind: 'menu' });
      },
      { size },
    );
  }

  private publishHook(): void {
    const link = this.versionLink.getCenter();
    window.__bonsai = {
      ...IDLE_HOOK,
      scenario: this.ctx.scenario ?? '',
      version: __APP_VERSION__,
      commit: COMMIT,
      versionLink: { text: this.versionLink.text, x: link.x, y: link.y },
      fontLoaded: fontLoaded(),
      ready: true,
      scene: this.scene.key,
      activeSlot: 0,
      slots: occupiedSlots(this.rows),
      toast: this.message,
      controls: this.buttons.map(({ id, text }) => {
        const c = text.getCenter();
        return { id, x: c.x, y: c.y, hit: hitArea(text) };
      }),
      picker: this.pickerHook(),
      panel: this.view.kind === 'settings' ? SETTINGS_KEY : '',
      settings: { ...this.ctx.settings },
      lastSound: this.sfx.lastSound,
      sync: {
        signedIn: this.auth.signedIn,
        syncer: this.auth.syncer,
        slots: this.rows.map(({ slot }) => this.slotSync(slot)),
        conflict: this.view.kind === 'conflict',
      },
    };
  }

  private pickerHook(): string {
    switch (this.view.kind) {
      case 'picker':
        return this.view.mode;
      case 'confirm':
        return 'confirm';
      case 'import':
        return 'import';
      case 'import-confirm':
        return 'import-confirm';
      default:
        return '';
    }
  }
}
