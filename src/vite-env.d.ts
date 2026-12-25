/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Injected at build time (vite.config.ts, src/buildVersion.ts): `yyyy.mm.dd.build`, the commit's UTC date and the CI run number. */
declare const __APP_VERSION__: string;
/** Injected at build time: the full SHA of the commit built, or 'unknown'. */
declare const __APP_COMMIT__: string;
/** Injected at build time: the GitHub page of `__APP_COMMIT__`. */
declare const __APP_COMMIT_URL__: string;

/**
 * Test hook. The game publishes a small read-only snapshot of its state here so
 * browser tests (and the autonomous dev agent) can assert on what the canvas is
 * showing without scraping pixels. Keep it minimal and additive.
 */
interface BonsaiTestHook {
  readonly ready: boolean;
  /** The build version, `yyyy.mm.dd.build` (see src/buildVersion.ts). */
  readonly version: string;
  /** Title only: the short SHA of the commit built (or 'unknown'), as the version line shows it. */
  readonly commit?: string;
  /** Title only: the version line's text and centre in logical px; tapping it opens the commit's GitHub page in a new tab. */
  readonly versionLink?: { readonly text: string; readonly x: number; readonly y: number };
  /** Both scenes: whether the UI font (src/scenes/textStyle.ts) was loaded and registered before the scene drew its text. */
  readonly fontLoaded: boolean;
  readonly scene: string;
  /** World: the season of the game day at the last publish. Title: ''. */
  readonly season: string;
  /** Both scenes: the seeded start's key (`?scenario=`), '' for a normal game. */
  readonly scenario: string;
  /** World: the game day at the last publish (the day clock moves it). Title: -1. */
  readonly day: number;
  readonly trees: number;
  /** Score of the first tree in the state played, or -1 if there is none (always on the title). */
  readonly starterScore: number;
  /** Trunk height of the starter tree in cm, or -1 if there is none. */
  readonly starterHeightCm: number;
  /** The game state's own `paused` flag at the last publish: true only while the 3D viewer is open. */
  readonly paused: boolean;
  /** The 3D tree viewer, once the scene has created it. */
  readonly viewer?: BonsaiViewerHook;
  /** Key of the room the world is showing, 'shed', 'garden', 'frontGarden', 'lounge', 'hallway', 'study', 'bedroom' or 'greenhouse'; '' on the title. */
  readonly room: string;
  /** World only: the 2D player's position in the room, room px (the game state's own, not the drawn body's). */
  readonly playerRoomPx?: { readonly x: number; readonly y: number };
  /** World only: the half of a sleep's fade under way, 'out' (going to black) or 'in' (coming back); null when no fade is under way or it has finished. */
  readonly fade?: 'out' | 'in' | null;
  /** World only: the 3D world: `on` once Babylon is drawing, its `room` (null while off), the scene's mesh count and the player's feet in plan metres (x east, y south, z up). */
  readonly world3d?: {
    readonly on: boolean;
    readonly room:
      | 'shed'
      | 'garden'
      | 'frontGarden'
      | 'lounge'
      | 'hallway'
      | 'study'
      | 'bedroom'
      | 'greenhouse'
      | null;
    readonly meshes: number;
    /** The trees standing in the room (each a pot, a trunk and, in season, foliage meshes), as many as the 2D world draws there; 0 while off. */
    readonly trees: number;
    /** The mats marking the room's empty display spots (a stone stand on each spot with no tree); 0 while off. */
    readonly spotMats: number;
    /** True while the back garden's rock lies in its lawn (drawn until it is found); false in any other room and while off. */
    readonly gardenRock: boolean;
    /** The placement ghost drawn on the floor (footprint top-left and size in room px, and whether the item can go there); undefined while not placing, under a modal panel and while off. */
    readonly ghost?:
      | {
          readonly x: number;
          readonly y: number;
          readonly w: number;
          readonly h: number;
          readonly ok: boolean;
        }
      | undefined;
    /** The room's furniture drawn with thin instances: each model kind ('pedestal', 'floor_shelf', 'shelf', 'tools', 'watering_can', 'storage', 'lawnmower') and how many pieces of it stand; a kind with none is absent, and the record is empty while off. */
    readonly instances: Readonly<Record<string, number>>;
    /** The furniture kinds drawn from a pack model ('side_table', 'desk', 'low_bookcase') whose file has loaded, sorted; a kind not yet loaded is drawn as a plain box. */
    readonly packed: readonly string[];
    readonly player: { readonly x: number; readonly y: number; readonly z: number } | null;
    /** The camera's heading (alpha, radians; -pi/2 is south of the player), pitch from vertical (beta) and distance (radius, metres), eased toward what the player asked for; the session's own values while the renderer is not up. */
    readonly camera: { readonly alpha: number; readonly beta: number; readonly radius: number };
    /** The names of the room's pieces cut away to the skirting for the camera's heading, sorted; empty while off. */
    readonly cut: readonly string[];
    /** The way the player faces in the plan, radians (0 east, pi/2 south), from its last step; 0 while off. */
    readonly facing: number;
    /** The model standing for the player ('character': the loaded, skinned KayKit Rogue), null while off. */
    readonly playerModel: 'character' | null;
    /** True once the player's body (its model and clips) has loaded and stands in the room; false before and while off. */
    readonly bodyLoaded: boolean;
    /** How much of each locomotion clip the player's pose is made of now, 0 to 1 and summing to 1 (idle at rest, walk walking, run at full speed, between while they cross-fade); all 0 while off. */
    readonly clips: { readonly idle: number; readonly walk: number; readonly run: number };
    /** How much of the player's upper body is the carry clip (Holding_A), 0 to 1: 1 while a tree is carried, 0 while off. */
    readonly carry: number;
    /** The player's clip name of the one-shot under way ('interact', 'pickUp', 'lieDown', 'lieIdle', 'lieStandUp', 'sitDown', 'sitIdle' or 'sitStandUp'), null between them and while off. */
    readonly shot: string | null;
    /** The lounge seat the player's body is at, from the start of its sit to the end of its stand-up; null otherwise and while off. */
    readonly seated: 'sofa' | 'armchair' | null;
    /** True while something casts a shadow onto the floor (the player always does); false while off. */
    readonly shadows: boolean;
    /** The sun's shadow map: `fixed` while its frustum is the one fitted to the room (not refitted to the casters, so it cannot change as the camera or the player moves), its texel `size`, `bias` and `normalBias`, and the frustum's `window` (left, right, bottom, top, minZ, maxZ in metres); zeros while off. */
    readonly shadowMap: {
      readonly fixed: boolean;
      readonly size: number;
      readonly bias: number;
      readonly normalBias: number;
      readonly window: readonly [number, number, number, number, number, number];
    };
    /** The polygon offset the Inked floor and wall art draws with over the boxes it dresses (negative: toward the camera); 0 before the floor's art has loaded and while off. */
    readonly artDepthOffset: number;
    /** True while the lit meshes are lit through the look's soft ramp and hemisphere fill and inked; false while off. */
    readonly inked: boolean;
    /** The key of the sheet the 3D floor's Inked tiles are cut from ('spr_floor_garden' in the garden), or of the painted surface it wears ('paint.wood' in the shed), null until its texture has loaded and while off. */
    readonly floorSheet: string | null;
    /** The keys of the sheets the 3D walls, caps and fences are cut from that have loaded, and 'paint.wallpaper' where the walls are papered, sorted ('paint.wallpaper', 'spr_shed_cap', 'spr_shed_cap_v' in the shed); empty until then and while off. */
    readonly wallSheets: readonly string[];
    /** How many surfaces the 3D world's paint cache has painted (wallpaper, wood, tiles) since the renderer started: all of them at start, so a room's first visit adds none; 0 while off. */
    readonly painted: number;
    /** How long painting them took at start-up, ms; 0 while off. */
    readonly paintMs: number;
    /** How many modelled details the room has of each kind (the shed's `{ door: 2, window: 1 }`, the garden's `{ door: 1, planting: 3 }`); empty while off. */
    readonly details: Readonly<Record<string, number>>;
    /** The kind of weather drawn ('petals', 'fireflies', 'leaves' or 'snow': the season's, outdoors, with the weather setting on), null indoors, with the setting off, or while off. */
    readonly weather: string | null;
    /** The id of the last prop a tap or click picked (the same id the 2D world's interactables carry), null before any. */
    readonly picked: string | null;
    /** Each prop's hotspot id, the screen point of its middle and the size (w, h) of the rectangle its box covers, in game px (480 x 270); a tap in the box picks it, and so does a touch tap within the UI's tap target (`ui.hit`) of the middle; empty while off. */
    readonly hotspots: readonly {
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
    }[];
    /** The keys of the room sets the renderer keeps, shown and hidden, sorted: the room shown, those built ahead behind its doors and those visited before; empty while off. */
    readonly built: readonly string[];
    /** The last 20 changes of room the renderer drew, oldest first: the room, `first` (true when the change built the room's meshes, its first visit or one after the room's own data changed; false when it showed the set kept from an earlier visit), `ms` from the start of the change's frame to the end of its render, and for a built room `dressedMs`, the same clock when its floor and wall sheets had all been laid (absent until then); empty while off. */
    readonly roomChanges: readonly {
      readonly room: string;
      readonly first: boolean;
      readonly ms: number;
      readonly dressedMs?: number;
    }[];
    /** The latest 20 rooms built hidden ahead behind the shown room's doors, oldest first, each with the ms its build took; the renderer builds one only once the player has stood still for 200 ms, and the log is empty while off. */
    readonly aheadBuilds: readonly { readonly room: string; readonly ms: number }[];
    /** How many rooms behind the shown room's doors are still queued to be built ahead (one a frame, once the player has stood still for 200 ms); 0 while off. */
    readonly aheadPending: number;
    /** The benchmark (Menu, Benchmark): `running` from the tap until the result is in (2 s warm-up, 12 s of frames), then `result`: frames drawn, fps, median, 95th percentile and worst frame ms, draw calls a frame (mean and max), the canvas's render size, the device pixel ratio, the user agent and the room; `result` is null before a run and while off. */
    readonly bench: {
      readonly running: boolean;
      readonly result: {
        readonly frames: number;
        readonly fps: number;
        readonly medianMs: number;
        readonly p95Ms: number;
        readonly worstMs: number;
        readonly drawCalls: number;
        readonly drawCallsMax: number;
        readonly width: number;
        readonly height: number;
        readonly dpr: number;
        readonly userAgent: string;
        readonly room: string;
      } | null;
    };
    /** The greenhouse's glass view: `on`, always true, and `meshes`, how many meshes (the stand-in of the garden and the stencil masks) it draws in the room shown, 0 outside the greenhouse. */
    readonly glassView: { readonly on: boolean; readonly meshes: number };
    /** The bedroom window's view of the side yard (src/world3d/sideYard.ts), always on: `meshes`, how many meshes (its stencil mask and its stand-in) the room shown draws, 0 in any other room. */
    readonly windowStandIn: { readonly meshes: number };
    /** The outdoor tint laid on the stand-ins seen through glass (src/world3d/outdoorTint.ts), quantised: the sky's 0xRRGGBB and the light level; null before the first frame. */
    readonly outdoorTint: { readonly sky: number; readonly light: number } | null;
    /** The light the world is lit by (src/world3d/roomLight.ts), as last applied: the unit vector toward the sun in Babylon's frame, the sun's colour with its power folded in, and the shadows' darkness (0 black, 1 none), and the lit lamps (their count and the strongest colour channel of the brightest glow, 0 by day); null until the renderer exists. */
    readonly roomLight: {
      readonly toLight: { readonly x: number; readonly y: number; readonly z: number };
      readonly sun: readonly [number, number, number];
      readonly shadowDarkness: number;
      readonly lamps: { readonly count: number; readonly strength: number };
    } | null;
    /** The room and the neighbour drawn through its linked window or door this frame (src/world3d/windowLinks.ts); null while none is, as when the camera's cut takes the window's wall. */
    readonly throughWindow: { readonly room: string; readonly neighbour: string } | null;
    /** How many furniture instances (the neighbours' own pieces and the player's placed ones) the drawn windows and doors show, summed over the views; 0 while none is drawn. */
    readonly throughFurniture: number;
    /** How many of the player's trees standing in the neighbours the drawn windows and doors show, summed over the views; 0 while none is drawn. */
    readonly throughTrees: number;
    /** How many of the drawn windows and doors show the garden's rock in the lawn beyond; 0 while none is drawn or once the rock is taken. */
    readonly throughRocks: number;
    /** The greenhouse's inside seen through its glass from the back garden (src/world3d/greenhouseView.ts): whether it is drawn this frame, and how many of the player's trees stand in it. */
    readonly greenhouseInside: { readonly drawn: boolean; readonly trees: number };
    /** Every linked window and door drawn this frame, in the room's link order; empty while none is. */
    readonly throughWindows: readonly {
      readonly room: string;
      readonly neighbour: string;
      readonly opening: string;
    }[];
  };
  /** World only: the current room's `bounds`, the outer edge of its wall ring (top-left and size, logical px); the floor is the band's 16 px inside it. */
  readonly roomBounds?: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
  /** World only: the current room's doors in a wall (the side gate's sides too), each its key, centre in logical px and wall, 'N', 'S', 'E' or 'W'. */
  readonly doors?: readonly {
    readonly key: string;
    readonly x: number;
    readonly y: number;
    readonly wall: string;
  }[];
  /** World only: the key of the door in the current room the player was set down beside on entering it (one of `doors`), or '' in the room the world started in. */
  readonly arrivedBeside?: string;
  /** World only: the furniture placed in the current room, its footprint (top-left, logical px) and its display spot keys. */
  readonly placed?: readonly {
    readonly id: number;
    readonly kind: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly spots: readonly string[];
  }[];
  /**
   * World only: placement mode (P) while on, undefined otherwise: the kind being put down,
   * its ghost's footprint (top-left, logical px) on the tile the player faces, and the
   * placement check there ('ok', 'not here', 'off the floor', 'in the way', 'blocks the door'
   * or 'too close').
   */
  readonly placing?:
    | {
        readonly kind: string;
        readonly x: number;
        readonly y: number;
        readonly w: number;
        readonly h: number;
        readonly check: string;
      }
    | undefined;
  /** World only: whether the placement ghost is drawn, false under a modal panel or the viewer; false while not placing. */
  readonly placingVisible?: boolean;
  /** The world HUD badge text (it is drawn only while the viewer is closed). */
  readonly hud: string;
  /** World only: the small time-of-day line under the HUD badge ('Dusk', or 'Dusk  2x' above 1x speed). */
  readonly timeLine?: string;
  /** World only: how far through the day it is, in [0, 1); 0 is morning. */
  readonly timeOfDay?: number;
  /** World only: the phase of the day, 'dawn', 'day', 'dusk' or 'night'. */
  readonly phase?: string;
  /** World only: the Settings panel's time speed (1, 2 or 4), the multiplier on the day clock. */
  readonly timeSpeed?: number;
  /** Fixed 60 Hz world steps run so far; the world does not step while the viewer is open. */
  readonly frames: number;
  /** Save slot the world saves to (F5) and loads from (F9); 0 on the title. */
  readonly activeSlot: number;
  /** Readable saves (empty and corrupt slots left out), read when the title shows and after each save. */
  readonly slots: readonly {
    readonly slot: number;
    readonly day: number;
    readonly money: number;
    readonly savedAt: string;
  }[];
  /** World: the save toast (e.g. 'Saved to slot 1') while shown. Title: its message line. '' when none. */
  readonly toast: string;
  /** Title only: the open panel, 'new' or 'load' (slot picker), 'confirm' (overwrite), 'import' (the slot pick for an accepted import file) or 'import-confirm'; '' otherwise. */
  readonly picker: string;
  /**
   * Title only: save sync. `signedIn` and `syncer` as `/.auth/me` read (both false until it answers),
   * each slot's sync status ('' with sync off) and whether the conflict screen is up.
   */
  readonly sync?: {
    readonly signedIn: boolean;
    readonly syncer: boolean;
    readonly slots: readonly ('synced' | 'waiting' | 'offline' | 'conflict' | '')[];
    readonly conflict: boolean;
  };
  /** World: the open panel, 'menu' (HUD menu), 'slots' (load picker), 'tree:<id>' (a tree's inspector), its sub-panels 'repot:<id>', 'rename:<id>', 'style:<id>' and 'sell:<id>', 'pedestal:<pedestalKey>' (an empty pedestal), 'shop', 'plant' (the planting table's Plant), 'notebook', 'inventory', 'tutorial-skip' (the Skip confirmation) or 'settings'; '' otherwise. Title: 'settings' while its Settings panel is up, else ''. */
  readonly panel: string;
  /** World only: the text of the open modal panel's close control (its `panel-close` button), '' when no panel with one is open. It follows the fullscreen state: Q in fullscreen without the Escape lock. */
  readonly closeLabel?: string;
  /** Both scenes: the stored settings, the Sound and Music switches included (the Fullscreen row itself shows the live state, which can differ). */
  readonly settings: {
    readonly fullscreen: boolean;
    readonly weather: boolean;
    readonly sound: boolean;
    readonly music: boolean;
    readonly timeSpeed: number;
  };
  /** Both scenes: the last sound effect key the scene's SoundPlayer asked Phaser to play after the Sound gate, or ''. It does not prove audio came out (the e2e suite has no audio device). */
  readonly lastSound: string;
  /** World only: the last 16 sound effect keys played after the Sound gate, footsteps left out, oldest first; it lets a test see a sound a later footstep has overwritten in `lastSound`. */
  readonly recentSounds?: readonly string[];
  /** World only: the ambient loop the world's MusicPlayer is playing after the Music gate ('shed', 'garden', 'house' for the lounge, hallway, study and bedroom, 'viewer' while the 3D viewer is open), or '' with Music off; absent on the title, which plays no music. Like `lastSound`, it does not prove audio came out. */
  readonly track?: string;
  /** World only: whether the world's MusicPlayer holds its loops paused (the game paused under the rotate prompt, or the page hidden); absent on the title. */
  readonly musicPaused?: boolean;
  /** World only: key of the prop within interact range of the player, 'tree:<id>' for a tree on the floor, or '' (always on the title). */
  readonly near: string;
  /** World only: the prompt shown over the player for `near` ('E: Take Seeds' at a source plant in autumn), or ''. */
  readonly prompt?: string;
  /** World only: label (name, or species display name) of the tree carried (location 'inventory'), or '' (always on the title). */
  readonly carrying: string;
  /** World only: every tree in the state, in order, with its label and `location` ('shed', 'garden', 'inventory', 'sold', 'displayed:<pedestalKey>') and the id of the pot it stands in (trees of one forest share it); empty on the title. */
  readonly treeLocations: readonly {
    readonly id: number;
    readonly name: string;
    readonly location: string;
    readonly potId: number;
  }[];
  /** World: `scoreTree(t).total` for every tree in the state, in `treeLocations` order, derived at each publish. Title: empty. */
  readonly treeScores: readonly number[];
  /** World: the game state's inventory counts by InventoryKey ('fertilizer', 'wire', ...). Title: every count 0. */
  readonly inventory: Readonly<Record<string, number>>;
  /** World: `state.tutorialStep` (0 Water, 1 Skip a week, ..., -1 done). Title: -1. */
  readonly tutorialStep: number;
  /** World only: the label the tutorial corner panel shows (the step's, or the season tip's first sentence while the tip is held), '' while it is not shown (tutorial done and no tip, or under the viewer). */
  readonly tutorialLabel?: string;
  /** World only: the first-dormancy season tip the corner panel holds ('Winter: Japanese Maple is dormant. ...'), '' when none. */
  readonly seasonTip?: string;
  /** World only: the open notebook page's indicator ('Page 1 / 13', or '13 pages' on the contents page), title, badge ('done', 'in progress', 'not yet', '' off the tutorial's step pages) and section ('tutorial', 'seasons', 'numbers', 'care', 'scoring', 'styles', 'wiring' or 'contents'), and on a Styles page its `style` key, on a Wiring page its `wiring` part ('trunk' or 'branch') and, on an example page, the `example` index and, while its 3D tree is drawn, the tree's `preview` camera (`yaw` and `pitch` in degrees, `distance`, and `renders`, the viewer's frame count); undefined while the notebook is closed. */
  readonly notebook?:
    | {
        readonly indicator: string;
        readonly title: string;
        readonly badge: string;
        readonly section:
          | 'tutorial'
          | 'seasons'
          | 'numbers'
          | 'care'
          | 'scoring'
          | 'styles'
          | 'wiring'
          | 'contents';
        readonly style?: string;
        readonly wiring?: 'trunk' | 'branch';
        readonly example?: number;
        readonly preview?: {
          readonly yaw: number;
          readonly pitch: number;
          readonly distance: number;
          readonly targetX: number;
          readonly targetY: number;
          readonly targetZ: number;
          readonly renders: number;
        };
      }
    | undefined;
  /** World only: the open Inventory panel's sections ('Resources', 'Seeds', 'Cuttings') with the labels and counts they list (zeros hidden); undefined while it is closed. */
  readonly inventorySections?:
    | readonly {
        readonly title: string;
        readonly entries: readonly { readonly label: string; readonly count: number }[];
      }[]
    | undefined;
  /** World only: what the open inspector's left column shows in its compact layout ('stats' or 'score'; 'stats' in the other layouts), or undefined while no inspector is open. */
  readonly inspectorView?: 'stats' | 'score' | undefined;
  /** World only: the tree whose inspector (panel 'tree:<id>') is open, or undefined. */
  readonly inspected:
    | {
        readonly id: number;
        readonly waterLevel: number;
        readonly fertilizedUntilDay: number;
        readonly ageDays: number;
        readonly vitality: number;
        readonly vigor: number;
        readonly heightCm: number;
        readonly revision: number;
        /** `tree.name` ('' when unnamed). */
        readonly name: string;
        /** The style key the score measures against, or ''. */
        readonly targetStyle: string;
        readonly potTier: number;
        readonly potShape: string;
        /** `tree.trunk.baseLeanDeg`, the lean it was planted at. */
        readonly baseLeanDeg: number;
        /** `tree.trunk.baseAngleDeg`, the heading of that lean. */
        readonly baseAngleDeg: number;
        readonly soilTier: number;
        /** `scoreTree(tree).total`, derived at publish. */
        readonly score: number;
      }
    | undefined;
  /** World: `state.money`. Title: 0. */
  readonly money: number;
  /**
   * Every tappable Phaser control on screen, by id, with its centre in logical px (480x270); empty under the viewer.
   * Includes the tree inspector's enabled buttons 'panel-water', 'panel-fertilise', 'panel-skip', 'panel-pickup'
   * and 'panel-view', and its second row's 'panel-rename', 'panel-style', 'panel-sell' and 'panel-repot' (a greyed one is
   * not listed); the sub-panels' 'panel-soil', 'panel-pot-shape', 'panel-base-lean', 'panel-base-heading', 'panel-repot-uncover' (a tree on a rock with roots left to bare), 'panel-repot-remove-root' (a tree on a rock with more than one root), 'panel-repot-standard', 'panel-repot-fancy' (each only with a pot in stock),
   * 'panel-rename-save', 'panel-style-<key>', 'panel-style-none' and 'panel-sell'; 'panel-place' (an empty pedestal's
   * panel while carrying) and 'menu-putdown' (the HUD menu while carrying); 'interact' (the round Use button, while something is in reach), 'menu' (the Menu button) and
   * 'tutorial-skip' (the tutorial corner panel's Skip, with no modal open) or, while it holds the season tip,
   * 'tip-dismiss' (its Got it) in Skip's place, and its 'tutorial-more' (More / Less) while the panel is the compact form and the HUD menu is closed (an open menu keeps the box folded, so the toggle is hidden); the notebook's 'panel-prev', 'panel-next', 'panel-contents' (on every page but the contents) 'notebook-section-<key>' (a contents row) and, on an example page of a style or a wiring part, 'notebook-example-<i>' (a chip for each other example of the same style or part)
   * (enabled ones) and the Skip confirmation's 'panel-cancel' and 'panel-skip'; Plant's
   * 'panel-select-<species>' (unselected cuttings), 'panel-select-seed-<species>' (unselected seeds), 'panel-fancy' and 'panel-soil' (while shown) and 'panel-plant' (while enabled);
   * 'menu-settings' (the HUD menu's Settings row), 'menu-inventory' (its Inventory (I) row), 'menu-notebook' (its Notebook (J) row), 'menu-sleep' and 'menu-sleep-week' (its Sleep (Z) and Sleep a week rows), and the Settings panel's 'panel-fullscreen' (only where the browser offers
   * fullscreen), 'panel-weather', 'panel-sound', 'panel-music', 'panel-timespeed' and 'panel-close', in the world and on the title (whose menu button is 'settings').
   * `hit` is the control's tap target (the rect the scene gave Phaser's setInteractive) in logical px, top-left and
   * size: its text box (the Use button's circle: its bounding square) grown to the UI metrics' `hit` (src/world/uiScale.ts) and kept inside the canvas.
   */
  readonly controls: readonly {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly hit: {
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
    };
  }[];
  /** Added on read by src/main.ts: true while the phone-portrait rotate prompt covers the game and the Phaser loop is paused under it. */
  readonly rotatePrompt?: boolean;
}

/** Snapshot of the 3D viewer: camera pose, pot and tree mesh shown, and frames drawn so far. */
interface BonsaiViewerHook {
  readonly open: boolean;
  readonly yaw: number;
  readonly pitch: number;
  readonly distance: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly potTier: number;
  readonly potShape: string;
  /** The look the tree and foliage meshes are drawn in: 'new' (the tree as it is) or 'old' (one foliage value, no twigs on twigs; view mode only). */
  readonly look: 'new' | 'old';
  /** The finish the meshes are drawn in: 'real' only for a juniper while the setting asks for it, else 'inked'. */
  readonly finish: 'inked' | 'real';
  readonly renders: number;
  /** `tree.revision` the current tree mesh was built from, or -1 when closed. */
  readonly revision: number;
  /** Vertex count of the tree (trunk and branch) mesh, or 0 when closed. */
  readonly meshVertices: number;
  /** Trees drawn in the one pot: the shown tree and the others sharing its pot; 0 while nothing is shown. */
  readonly treesDrawn: number;
  /** Id of the tree shown (the forest chooser changes it), or -1 while nothing is shown. */
  readonly treeId: number;
  /** Season the foliage is drawn for (passed in by the caller), or '' when closed. */
  readonly season: string;
  /** Vertex count of the foliage mesh, or 0 when closed or the species is bare this season. */
  readonly foliageVertices: number;
  /** True once the foliage and bark textures (generated by `art/inked/`) have both loaded and are bound to their materials. */
  readonly foliageReady: boolean;
  /** Interaction mode: 'view', 'wire', 'clip', 'pinch' or 'prune'. Reset to 'view' on open. */
  readonly mode: string;
  /** What a wire-mode click does: 'bend' or 'remove'. */
  readonly wireAction: string;
  /** What a prune-mode click does: 'remove' or 'jin'. */
  readonly pruneAction: string;
  /** What a clip-mode click does: 'clip' or 'strip'. */
  readonly clipAction: string;
  /** Screen-relative bend direction: 'up', 'left', 'down' or 'right'. */
  readonly bendDir: string;
  /** Wire + bend: hotspots shown on branches that already carry wire. */
  readonly showWired: boolean;
  /** Wire + bend: hotspots shown on branches without wire. */
  readonly showUnwired: boolean;
  /** Hotspots on screen after the last frame, one per `.hotspot` button; empty when closed. */
  readonly hotspots: readonly BonsaiViewerHotspot[];
  /** `inventory.wire` of the game state the viewer was opened with, or 0 when closed. */
  readonly wireStock: number;
  /** `day` of the game state the viewer was opened with, or -1 when closed (day 0 is a real day). */
  readonly day: number;
  /** Branch the wire-removal confirmation (`#viewer-modal`) is open for, or -1 when none. */
  readonly modal: number;
  /** `paused` of the game state the viewer was opened with (true while open), or false when closed. */
  readonly paused: boolean;
  /** Branches on the tree shown, or 0 when closed. */
  readonly branchCount: number;
  /** Each branch's length in cm, by index; empty when closed. */
  readonly lengths: readonly number[];
  /** Each branch's horizontal and vertical bend in degrees and whether it carries wire, by index; empty when closed. */
  readonly bends: readonly {
    readonly bend: number;
    readonly bendV: number;
    readonly wired: boolean;
  }[];
  /** Whether each branch is jin (dead wood), by index; empty when closed. */
  readonly dead: readonly boolean[];
  /** Trunk bend events (`tree.trunk.movement.length`), or 0 when closed. */
  readonly trunkEvents: number;
  /** Trunks beside the main one (`tree.secondaryTrunks.length`), or 0 when closed. */
  readonly secondaryTrunks: number;
  /** The tree's vitality, or 0 when closed. */
  readonly vitality: number;
}

/** One on-screen hotspot, positioned in CSS px from the viewport's top left. */
interface BonsaiViewerHotspot {
  readonly kind: 'branch' | 'trunk';
  /** Branch index, or the trunk slot 0..3 from the base up. */
  readonly id: number;
  /** Text drawn on it: the branch index, or the trunk height in whole cm. */
  readonly label: string;
  readonly x: number;
  readonly y: number;
  /** Wire mode, wired branch: the wire's age, e.g. '0d (early)'; '' otherwise. */
  readonly caption: string;
}

interface Window {
  __bonsai?: BonsaiTestHook;
}
