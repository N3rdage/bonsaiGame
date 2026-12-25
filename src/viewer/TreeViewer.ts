import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Box3,
  CircleGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  MirroredRepeatWrapping,
  NearestFilter,
  NoColorSpace,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SoundKey } from '../platform/audio';
import { trunkShapeOf } from '../sim/tree';
import { potOf, trunkBendRefusal, type PotView, type WireRefusal } from '../sim/pots';
import type { Season } from '../sim/seasons';
import {
  applyWire,
  clipBranch,
  jinBranch,
  pinchBranch,
  pruneBranch,
  raiseAsTrunk,
  removeWire,
  stripBranch,
  wireTrunk,
  type PinchStatus,
  type RaiseStatus,
  type StripStatus,
} from '../sim/training';
import type { BonsaiTree, GameState, SpeciesKey, Vec3 } from '../sim/types';
import {
  FAR,
  FOV_DEGREES,
  NEAR,
  createOrbitCamera,
  pinchZoom,
  clampTarget,
  panBoundsForTree,
  panCamera,
  resetCamera,
  rotateCamera,
  spinCamera,
  targetZForTree,
  zoomCamera,
  type Bounds,
  type OrbitCamera,
} from './camera';
import backdropUrl from './backdrop.png';
import barkUrl from './bark.png';
import leafCardsUrl from './leafCards.png';
import realBackdropUrl from './realBackdrop.png';
import realBarkUrl from './realBark.png';
import realBarkNormalUrl from './realBarkNormal.png';
import realGroundUrl from './realGround.png';
import realLeafCardsUrl from './realLeafCards.png';
import realMapleBarkUrl from './realMapleBark.png';
import realMapleBarkNormalUrl from './realMapleBarkNormal.png';
import realPineBarkUrl from './realPineBark.png';
import realPineBarkNormalUrl from './realPineBarkNormal.png';
import realPotUrl from './realPot.png';
import realPotRoughnessUrl from './realPotRoughness.png';
import { classicTree, looksDiffer, type ViewerLook } from './classicLook';
import type { ViewerFinish } from '../platform/settings';
import { finishDrawn, offersFinishToggle } from './finish';
import {
  buildRealFoliageMesh,
  buildRealTwigMesh,
  realLeafPlacements,
  type LeafPlacement,
} from './realLeaves';
import { buildFoliageMesh } from './foliageMesh';
import { forestMesh, matesOf, offsetFrom } from './forest';
import {
  BACKDROP_CSS_PX_PER_TEXEL,
  BACKDROP_TEXTURE_PX,
  GROUND_HALF,
  GROUND_RADIUS,
  backdropTint,
  groundZ,
} from './ground';
import groundUrl from './ground.png';
import { SHADOW_LIFT, SHADOW_MAP_SIZE, SHADOW_OPACITY, shadowFit } from './shadow';
import {
  HOTSPOT_ALPHA,
  HOTSPOT_ALPHA_HOVER,
  HOTSPOT_HIT_RADIUS,
  HOTSPOT_RADIUS,
  HOTSPOT_RADIUS_HOVER,
  bendAxis,
  branchBendSign,
  branchBendTarget,
  createViewerUiState,
  frameTopInset,
  hotspotWorldPoints,
  nearestHotspot,
  trunkBendWorldAngle,
  uiStripHeight,
  type BendDir,
  type ClipAction,
  type PruneAction,
  type ScreenPoint,
  type ViewerMode,
  type ViewerUiState,
  type WireAction,
  type WorldHotspot,
} from './hotspots';
import type { MeshArrays } from './meshArrays';
import { wireRemovalModel } from './modal';
import { buildPotGeometry } from './potGeometry';
import { buildRockMesh } from './rockMesh';
import type { Rgb } from './potPalette';
import { projectToScreen } from './projection';
import {
  CAPTION_GAP,
  PREVIEW_BUTTONS_STRIP,
  buildToolbarModel,
  chooserLabel,
  cycleIndex,
  type PreviewCameraAction,
  type ToolbarModel,
  type ToolbarToggle,
} from './toolbar';
import {
  buildDeadWoodMesh,
  buildTreeMesh,
  realSpeciesBark,
  type TreeMeshOptions,
} from './treeMesh';
import { frameViewport, placeCamera } from './threeCamera';
import {
  INK_RGB,
  LIGHT_DIRECTION,
  OUTLINE_DEPTH,
  OUTLINE_WIDTH_PX,
  SURROUND_RGB,
  TOON_RAMP,
  bothWindings,
  toonRampBytes,
} from './toon';
import { isCloseKey } from '../world/closeKey';
import type { CssRect } from '../world/resolution';
import { PreviewCamera } from './PreviewCamera';
import { ViewerModal } from './ViewerModal';
import { ViewerToolbar } from './ViewerToolbar';

/** A triangle list as geometry indexed in both windings (`bothWindings`), so it draws from both sides with its normals as built. */
function toGeometry({ positions, normals, colors, uvs }: MeshArrays): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(new BufferAttribute(bothWindings(positions.length / 3), 1));
  return geometry;
}

/**
 * The lights' intensities in the Real finish. A physically based diffuse term
 * is albedo / pi, so pi times a factor is that factor of the palette colour.
 * The viewer writes its colours to the screen untouched (no sRGB encoding,
 * see `ensureRenderer`), so a face lit at half strength shows at half its
 * bytes, which reads as near black; the toon ramp never drops below 150 / 255
 * of the palette (`TOON_RAMP`). So the sky fill carries most of the light,
 * bringing a face turned from the sun to about the ramp's middle band, and the
 * sun adds the modelling on top.
 */
const REAL_SUN_INTENSITY = 0.55 * Math.PI;
const REAL_SKY_INTENSITY = 0.95 * Math.PI;
/** The sky fill's colours: a cool sky above, a warm light ground below, so the underside of a pad is not black. */
const REAL_SKY_COLOR = 0xe6eeff;
const REAL_GROUND_COLOR = 0xcdbfa8;
/** How strong the Real glaze's clear coat is, 0 to 1: half, so it shines without darkening the glaze it covers where it is seen edge on. */
const REAL_GLAZE_COAT = 0.5;
/** The roughness of the Real glaze's clear coat: near glassy, so it shows crisp reflections of the studio room. */
const REAL_GLAZE_COAT_ROUGHNESS = 0.1;
/** How strongly the studio room lights and reflects in the Real glaze, kept low so the pot's colour stays its palette colour. */
const REAL_GLAZE_ENV_INTENSITY = 0.3;
/** The blur the studio room is prefiltered with, in radians: soft-edged windows on the glaze, as a studio's diffusers give. */
const REAL_GLAZE_ROOM_BLUR = 0.04;

/** A palette colour whose bytes reach the screen untouched (see `ensureRenderer`). */
function rawColor({ r, g, b }: Rgb): Color {
  return new Color().setRGB(r / 255, g / 255, b / 255, LinearSRGBColorSpace);
}

/** The stepped light ramp as a gradient map: nearest-sampled, so the bands stay hard. */
function toonGradient(): DataTexture {
  const texture = new DataTexture(toonRampBytes(), TOON_RAMP.length, 1, RedFormat);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

// The ink hull: each vertex pushed OUTLINE_DEPTH away from the camera, then
// out along its normal's screen direction by a fixed width in pixels, so the
// hull hides behind its form except for a rim past the silhouette.
const OUTLINE_VERTEX = /* glsl */ `
uniform vec2 uWidth;
uniform float uDepth;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  view.xyz += normalize(view.xyz) * uDepth;
  vec4 clip = projectionMatrix * view;
  vec2 dir = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy;
  float len = length(dir);
  if (len > 1e-6) clip.xy += dir / len * uWidth * clip.w;
  gl_Position = clip;
}
`;
const OUTLINE_FRAGMENT = /* glsl */ `
uniform vec3 uInk;
void main() {
  gl_FragColor = vec4(uInk, 1.0);
}
`;

// The backdrop: a quad over the whole viewport, drawn first without depth, the surround
// texture tiled across it in screen pixels (`uPeriod` device px per tile), so
// it holds still under orbit and zoom and its grain lands a texel to a CSS
// pixel. `uTint` brings the page's mean to the surround (`backdropTint`).
const BACKDROP_VERTEX = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;
const BACKDROP_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uTint;
uniform float uPeriod;
void main() {
  gl_FragColor = vec4(texture2D(uMap, gl_FragCoord.xy / uPeriod).rgb * uTint, 1.0);
}
`;

function rgba({ r, g, b }: Rgb, alpha: number): string {
  return `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(alpha)})`;
}

/** The prototype's mode shortcuts (Step_0). */
const MODE_KEYS: Partial<Record<string, ViewerMode>> = {
  v: 'view',
  w: 'wire',
  c: 'clip',
  n: 'pinch',
  p: 'prune',
};

/**
 * The 3D tree viewer: a WebGL canvas fixed over the Phaser canvas, shown only
 * while open. It owns rendering and input; camera maths and meshes come from
 * the pure modules beside it. Renders on demand (one frame per change), never
 * in a loop, so a still view is a stable image.
 *
 * Hotspots are DOM buttons in an overlay above the canvas, laid out after
 * every frame from the pure `hotspots.ts` and `projectToScreen`. Clicking one
 * clips, pinches, prunes, wires or bends through `src/sim/training.ts`, or opens the
 * wire-removal confirmation (`ViewerModal`). The toolbar, wire sub-row and
 * help lines are DOM too (`ViewerToolbar`), drawn after every frame from the
 * pure `toolbar.ts`.
 *
 * The viewer's only write to the game state passed to `open` is
 * `state.paused`: true while open, false again on close, so the simulation
 * stands still while the player trains (the prototype's `global.game_paused`).
 * Everything else, tree included, is written by the training functions (they
 * consume wire and bump `tree.revision`).
 *
 * The preview mode (`openPreview`) draws a tree into the same canvas, placed
 * and sized to a rectangle of the page: pot, tree, foliage and ground, orbited
 * by a drag, a pinch, the wheel or the `PreviewCamera` buttons, and panned by
 * two fingers moving together or a right or middle button drag. It has no
 * toolbar, hotspots, training, keys or game state, so it never pauses the game
 * and never calls `onClose`; `isOpen` stays false. The full viewer and the
 * preview exclude each other: opening one ends the other.
 */
export class TreeViewer {
  onClose?: () => void;
  /** Called after every frame is drawn. */
  onRender?: () => void;
  /** Called when a training action changed the tree: `snip` for a clip, pinch or prune, `wire` for wiring on or off. */
  onSound?: (key: SoundKey) => void;
  /** The saved finish setting, read each time a tree is shown. */
  readFinish?: () => ViewerFinish;
  /** Called when the finish toggle chose a finish: the caller saves it. */
  onFinish?: (finish: ViewerFinish) => void;

  private readonly canvas: HTMLCanvasElement;
  private readonly hotspotLayer: HTMLDivElement;
  private readonly toolbar: ViewerToolbar;
  private readonly modal: ViewerModal;
  /** Branch the wire-removal confirmation is open for, -1 when none. */
  private pendingWireRemoval = -1;
  private state: GameState | undefined;
  private renderer: WebGLRenderer | undefined;
  private rendererFailed = false;
  private readonly scene = new Scene();
  /** Every mesh lives here; y is mirrored to match the prototype (see `toViewerSpace`). */
  private readonly world = new Group();
  private readonly camera = new PerspectiveCamera(FOV_DEGREES, 1, NEAR, FAR);
  private readonly gradient = toonGradient();
  // Toon-lit vertex colours (`toon.ts`); every geometry is indexed in both
  // windings, so faces draw from both sides, as the prototype's did, with
  // the materials' default back-face culling (`FrontSide`) only skipping the
  // copy that faces away.
  private readonly potMaterial = new MeshToonMaterial({
    vertexColors: true,
    gradientMap: this.gradient,
  });
  // The bark texture's ink grain under the species' bark colour; the map is
  // assigned once the textures have loaded.
  private readonly barkMaterial = new MeshToonMaterial({
    vertexColors: true,
    gradientMap: this.gradient,
  });
  // Jin (dead wood) and the rock: the vertex colour alone, no bark grain.
  private readonly bareMaterial = new MeshToonMaterial({
    vertexColors: true,
    gradientMap: this.gradient,
  });
  // The prototype's foliage pass, toon-lit: alpha test at 128 of 255 and the
  // vertex colour tinting the neutral leaf cards into each species' seasonal
  // colour. The map is assigned once the textures have loaded.
  private readonly foliageMaterial = new MeshToonMaterial({
    vertexColors: true,
    gradientMap: this.gradient,
    alphaTest: 0.5,
  });
  // The Real finish: the same vertex colours and textures, physically based
  // shading, and no ink hulls. Roughness and metalness stand for a pot (its
  // roughness map sets clay against glaze), the glazed pot, bark, dead wood
  // and rock, and leaf cards.
  private readonly realPotMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });
  // The glazed (tier 1) pot alone: the same maps under a clear glassy coat,
  // reflecting a soft studio room (`ensureRenderer`), so it reads as glazed
  // from any side, not only where the sun's highlight falls.
  private readonly realGlazeMaterial = new MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    clearcoat: REAL_GLAZE_COAT,
    clearcoatRoughness: REAL_GLAZE_COAT_ROUGHNESS,
    envMapIntensity: REAL_GLAZE_ENV_INTENSITY,
  });
  private readonly realBarkMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
  });
  // The maple's own smooth grey bark: a Real pot is one species (`potOffersReal`), so it picks one bark.
  private readonly realMapleBarkMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
  });
  // The pine's plated, craggy bark, picked the same way.
  private readonly realPineBarkMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
  });
  private readonly realBareMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
  });
  private readonly realFoliageMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
    alphaTest: 0.5,
  });
  /** The sky fill Real adds to the sun; hidden while Inked is drawn, whose toon materials it would also light. */
  private readonly skyLight = new HemisphereLight(
    REAL_SKY_COLOR,
    REAL_GROUND_COLOR,
    REAL_SKY_INTENSITY,
  );
  private readonly sunLight = new DirectionalLight(0xffffff, Math.PI);
  /** The ink hull's width in clip units, x and y; set on every resize. */
  private readonly outlineWidth = new Vector2();
  private readonly outlineMaterial = new ShaderMaterial({
    uniforms: {
      uWidth: { value: this.outlineWidth },
      uDepth: { value: OUTLINE_DEPTH },
      uInk: { value: rawColor(INK_RGB) },
    },
    vertexShader: OUTLINE_VERTEX,
    fragmentShader: OUTLINE_FRAGMENT,
  });
  // The ground slab (`ground.ts`): its texture carries its ink and the pot's
  // shadow, and it lies flat facing the light, so it is drawn unlit, as the
  // toon ramp's lit band would draw it. Drawn before everything that stands on
  // it and never writing depth, so it hides nothing, not even the pot's ink
  // hull where that dips below it; seen from below it is culled.
  private readonly groundMaterial = new MeshBasicMaterial({ alphaTest: 0.5, depthWrite: false });
  private readonly backdropMap: { value: Texture | null } = { value: null };
  /** Device px per backdrop tile; set on every resize. */
  private readonly backdropPeriod = { value: BACKDROP_TEXTURE_PX };
  private readonly backdropMaterial = (() => {
    const tint = backdropTint();
    return new ShaderMaterial({
      uniforms: {
        uMap: this.backdropMap,
        uTint: { value: new Vector3(tint.r, tint.g, tint.b) },
        uPeriod: this.backdropPeriod,
      },
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: BACKDROP_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
  })();
  private ground: Mesh | undefined;
  /** The Real finish's shadow receiver: a clear disc on the slab that shows only what the sun's shadow map darkens. */
  private shadowCatcher: Mesh | undefined;
  private readonly shadowCatcherMaterial = new ShadowMaterial({
    opacity: SHADOW_OPACITY,
    transparent: true,
    depthWrite: false,
  });
  /** True while the shadow map is out of date: a mesh was rebuilt or moved, or Real was just chosen. */
  private shadowStale = true;
  private backdrop: Mesh | undefined;
  /** True once the leaf cards, the bark, the ground and the backdrop textures are all bound. */
  private texturesReady = false;
  /** The slab and backdrop textures of each finish, once loaded; `surfaceFinish` is the one bound. */
  private surfaceTextures: Record<ViewerFinish, { ground: Texture; backdrop: Texture }> | undefined;
  private surfaceFinish: ViewerFinish = 'inked';
  private readonly textures: Texture[] = [];
  private pot: Mesh | undefined;
  private tree: BonsaiTree | undefined;
  /** The other trees in the shown tree's pot, drawn with it at their `potPosCm`; not editable. */
  private mates: readonly BonsaiTree[] = [];
  /** Where the shown tree's pot, with its ground, stands: off the origin when the tree is off the pot's centre. */
  private potAt = { x: 0, y: 0 };
  private treeMesh: Mesh | undefined;
  private deadWoodMesh: Mesh | undefined;
  private rockMesh: Mesh | undefined;
  private foliageMesh: Mesh | undefined;
  /** The Real finish's fine twigs (`fineTwigs.ts`), built with the foliage, as they show only while the tree is bare. */
  private twigMesh: Mesh | undefined;
  /** `tree.revision` the current tree mesh was built from, -1 when none. */
  private builtRevision = -1;
  /** The id and revision of every tree drawn, the shown tree and its mates, the meshes were built from; '' when none. */
  private builtKey = '';
  /** Every tree in the shown tree's pot in a stable order, for the chooser; empty for a tree alone. */
  private forestTrees: readonly BonsaiTree[] = [];
  /** Season shown: an input from the caller, never derived from the tree or a day counter. */
  private season: Season | undefined;
  /** `tree.revision` and season the current foliage mesh was built from. */
  private foliageBuilt: { key: string; season: Season } | undefined;
  private cam: OrbitCamera = createOrbitCamera();
  private ui: ViewerUiState = createViewerUiState();
  /** Which look the meshes are drawn in: the tree as it is, or its old look. View-only: the toggle is offered in view mode alone, and tools never see the old copy. */
  private look: ViewerLook = 'new';
  /** The finish the setting asks for; Real is drawn only for a tree that has one (`finishDrawn`). Kept across tool modes, read from the setting on every show. */
  private finishSetting: ViewerFinish = 'inked';
  /** The finish the pot mesh was built in. */
  private potFinish: ViewerFinish = 'inked';
  /** How the last pinch went, for the help line; cleared on a mode change and on open. */
  private lastPinch: PinchStatus | undefined;
  /** How the last strip went, for the help line; cleared on a mode or clip action change and on open. */
  private lastStrip: StripStatus | undefined;
  /** Why the last trunk bend was refused, for the help line; cleared by the next hotspot click, a mode change and open. */
  private wireRefusal: WireRefusal | undefined;
  /** How the last raise went, for the help line; cleared on a mode or wire action change and on open. */
  private lastRaise: RaiseStatus | undefined;
  /** Hotspots on screen now, in CSS px, matching the overlay's buttons. */
  private hotspots: BonsaiViewerHotspot[] = [];
  private potShown: Pick<PotView, 'tier' | 'shape'> = { tier: 0, shape: 'round' };
  private renders = 0;
  private frame: number | undefined;
  private wheelHandled = false;
  /** Pointers taking part in the gesture under way, by id: their last client position. */
  private readonly pointers = new Map<number, ScreenPoint>();
  /**
   * One pointer drags (orbits, or pans for a right or middle mouse button); two
   * pinch (zoom and pan from the camera as it was when the second landed).
   */
  private gesture:
    | { kind: 'drag'; pointerId: number; pan: boolean }
    | {
        kind: 'pinch';
        ids: readonly [number, number];
        startPx: number;
        startMid: ScreenPoint;
        cam: OrbitCamera;
      }
    | undefined;
  /** The orbit target the reset button restores: the tree's mid-height on its axis. */
  private home: Vec3 = { x: 0, y: 0, z: 0 };
  /** Where the orbit target may be panned to; undefined while no tree is shown. */
  private panBounds: Bounds | undefined;
  private opened = false;
  /** Preview mode: drawn into `previewRect`, with no game state. Never true while `opened`. */
  private previewing = false;
  /** Mesh options for the tree shown; only a preview sets any. */
  private meshOptions: TreeMeshOptions = {};
  private previewRect: CssRect = { left: 0, top: 0, width: 1, height: 1 };
  private readonly previewCamera: PreviewCamera;
  private destroyed = false;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'viewer';
    this.hotspotLayer = document.createElement('div');
    this.hotspotLayer.id = 'viewer-hotspots';
    this.hotspotLayer.style.setProperty('--hotspot-size', `${String(2 * HOTSPOT_RADIUS)}px`);
    this.hotspotLayer.style.setProperty(
      '--hotspot-size-hover',
      `${String(2 * HOTSPOT_RADIUS_HOVER)}px`,
    );
    this.hotspotLayer.style.setProperty(
      '--hotspot-hit-size',
      `${String(2 * HOTSPOT_HIT_RADIUS)}px`,
    );
    this.hotspotLayer.style.setProperty('--hotspot-caption-gap', `${String(CAPTION_GAP)}px`);
    parent.append(this.canvas, this.hotspotLayer);
    this.toolbar = new ViewerToolbar(parent);
    this.toolbar.onMode = (mode) => {
      this.setMode(mode);
    };
    this.toolbar.onToggle = this.onToggle;
    this.toolbar.onLook = (look) => {
      this.setLook(look);
    };
    this.toolbar.onFinish = (finish) => {
      this.setFinish(finish);
    };
    this.toolbar.onExit = () => {
      this.close();
    };
    this.toolbar.onCamera = (action) => {
      if (action === 'reset') this.setCamera(resetCamera(this.cam, this.home));
      else this.setCamera(zoomCamera(this.cam, action === 'in' ? -1 : 1));
    };
    this.toolbar.onChoose = (delta) => {
      this.chooseTree(delta);
    };
    this.modal = new ViewerModal(parent);
    this.modal.onCancel = () => {
      this.setPendingWireRemoval(-1);
    };
    this.modal.onRemove = (branchId) => {
      if (this.tree && this.state) {
        const wired = this.tree.branches[branchId]?.wired === true;
        removeWire(this.tree, this.state, branchId);
        if (wired) this.onSound?.('wire');
      }
      this.setPendingWireRemoval(-1);
    };

    this.previewCamera = new PreviewCamera(parent);
    this.previewCamera.onAction = this.onPreviewCamera;

    this.camera.up.set(0, 0, 1);
    this.world.scale.set(1, -1, 1);
    this.scene.add(this.world);
    // In the mirrored group, so LIGHT_DIRECTION is in the tree's own space.
    // Intensity pi cancels the toon BRDF's 1/pi: the lit band is the palette colour.
    this.sunLight.position.set(LIGHT_DIRECTION.x, LIGHT_DIRECTION.y, LIGHT_DIRECTION.z);
    this.world.add(this.sunLight);
    this.world.add(this.sunLight.target);
    this.sunLight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    // A hemisphere light's sky is toward its position; the scene is z-up.
    this.skyLight.position.set(0, 0, 1);
    this.skyLight.visible = false;
    this.scene.add(this.skyLight);

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('resize', this.onResize);

    const loader = new TextureLoader();
    Promise.all([
      loader.loadAsync(leafCardsUrl),
      loader.loadAsync(barkUrl),
      loader.loadAsync(groundUrl),
      loader.loadAsync(backdropUrl),
      loader.loadAsync(realLeafCardsUrl),
      loader.loadAsync(realBarkUrl),
      loader.loadAsync(realBarkNormalUrl),
      loader.loadAsync(realGroundUrl),
      loader.loadAsync(realBackdropUrl),
      loader.loadAsync(realPotUrl),
      loader.loadAsync(realPotRoughnessUrl),
      loader.loadAsync(realMapleBarkUrl),
      loader.loadAsync(realMapleBarkNormalUrl),
      loader.loadAsync(realPineBarkUrl),
      loader.loadAsync(realPineBarkNormalUrl),
    ]).then(this.onTexturesLoaded, (err: unknown) => {
      console.warn('3D viewer: could not load its textures.', err);
    });
  }

  get isOpen(): boolean {
    return this.opened;
  }

  /** Whether a frame is wanted: the full viewer or the preview is showing. */
  private get drawn(): boolean {
    return this.opened || this.previewing;
  }

  /**
   * Shows the tree with its foliage as it looks in `season`, reading the wire
   * stock and day from `state` and pausing it (`state.paused = true`, the
   * viewer's only write to it) until `close`. Returns false, stays hidden and
   * leaves the state unpaused if WebGL is unavailable. The tree stands in
   * `pot` when given (a fixture's own), else in the pot `state` has for it.
   */
  open(
    tree: BonsaiTree,
    season: Season,
    state: GameState,
    pot?: Pick<PotView, 'tier' | 'shape'>,
    mates: readonly BonsaiTree[] = pot ? [] : matesOf(state, tree),
  ): boolean {
    if (!this.ensureRenderer()) return false;
    this.mates = mates;
    this.forestTrees = mates.length > 0 ? [tree, ...mates] : [];
    pot ??= potOf(state, tree);
    this.closePreview();
    this.opened = true;
    if (this.state) this.state.paused = false;
    this.state = state;
    state.paused = true;
    this.show(tree, pot, season);
    this.canvas.classList.add('open');
    this.hotspotLayer.classList.add('open');
    this.resize();
    this.requestRender();
    return true;
  }

  /** Whether the preview is drawn; `isOpen` is false meanwhile. */
  get previewOpen(): boolean {
    return this.previewing;
  }

  /**
   * Draws `tree` in `season` into `rect` (CSS px) at the default camera, with
   * the camera buttons along the rect's bottom. Returns false and shows
   * nothing while the full viewer is open or if WebGL is unavailable. Writes
   * no game state.
   */
  openPreview(
    tree: BonsaiTree,
    pot: Pick<PotView, 'tier' | 'shape'>,
    season: Season,
    rect: CssRect,
    options: TreeMeshOptions = {},
  ): boolean {
    if (this.opened || !this.ensureRenderer()) return false;
    this.endGesture();
    this.mates = [];
    this.forestTrees = [];
    this.previewing = true;
    this.previewRect = rect;
    this.show(tree, pot, season, options);
    this.canvas.classList.add('preview');
    this.applyPreviewRect();
    this.requestRender();
    return true;
  }

  /** Moves and resizes the preview to `rect`; nothing while it is closed. */
  setPreviewRect(rect: CssRect): void {
    if (!this.previewing) return;
    this.previewRect = rect;
    this.applyPreviewRect();
    this.requestRender();
  }

  /** Hides the preview and its buttons and lets go of its meshes; nothing while it is closed. */
  closePreview(): void {
    if (!this.previewing) return;
    this.previewing = false;
    this.endGesture();
    this.canvas.classList.remove('preview');
    for (const edge of ['left', 'top', 'width', 'height']) this.canvas.style.removeProperty(edge);
    this.previewCamera.hide();
    this.disposeMeshes();
  }

  /** The preview's camera and frame count for the test hook; undefined while it is closed. */
  previewSnapshot():
    | {
        yaw: number;
        pitch: number;
        distance: number;
        targetX: number;
        targetY: number;
        targetZ: number;
        renders: number;
      }
    | undefined {
    if (!this.previewing) return undefined;
    const { yaw, pitch, distance, target } = this.cam;
    return {
      yaw,
      pitch,
      distance,
      targetX: target.x,
      targetY: target.y,
      targetZ: target.z,
      renders: this.renders,
    };
  }

  /**
   * Shows the tree `delta` places on in the forest, wrapping round: its
   * hotspots and the wire, prune, pinch and raise actions are the chosen
   * tree's, the rest of the pot is drawn round it. The view resets as it does
   * on open. Nothing for a tree alone.
   */
  private chooseTree(delta: -1 | 1): void {
    const { tree, season } = this;
    if (!tree || !season || this.pendingWireRemoval >= 0) return;
    const at = this.forestTrees.indexOf(tree);
    if (at < 0) return;
    const next = this.forestTrees[cycleIndex(at, delta, this.forestTrees.length)];
    if (!next || next === tree) return;
    this.mates = this.forestTrees.filter((t) => t !== next);
    this.clearHotspots();
    this.endGesture();
    this.show(next, this.potShown, season, this.meshOptions);
    this.requestRender();
  }

  /** The pot, tree and foliage of `tree` in `season` at the default camera, in place of any shown. */
  private show(
    tree: BonsaiTree,
    pot: Pick<PotView, 'tier' | 'shape'>,
    season: Season,
    options: TreeMeshOptions = {},
  ): void {
    this.meshOptions = options;
    this.potShown = pot;
    // The shown tree stays at the origin (its hotspots and camera assume it);
    // the pot, its ground and shadow, and the other trees in it move instead.
    this.potAt = offsetFrom(tree);
    const slabZ = groundZ(pot.tier, pot.shape);
    this.ground?.position.set(this.potAt.x, this.potAt.y, slabZ);
    this.shadowCatcher?.position.set(this.potAt.x, this.potAt.y, slabZ + SHADOW_LIFT);
    this.shadowStale = true;
    this.home = { x: 0, y: 0, z: targetZForTree(tree) };
    this.panBounds = panBoundsForTree(
      tree,
      pot,
      this.potAt,
      this.mates.map((m) => ({ tree: m, at: offsetFrom(tree, m) })),
    );
    this.cam = { ...createOrbitCamera(), target: { ...this.home } };
    this.ui = createViewerUiState();
    this.look = 'new';
    this.lastPinch = undefined;
    this.lastStrip = undefined;
    this.wireRefusal = undefined;
    this.lastRaise = undefined;
    this.pendingWireRemoval = -1;
    this.disposeMeshes();
    // A notebook preview is always Inked: it has no toggle to undo the setting.
    this.finishSetting = this.previewing ? 'inked' : (this.readFinish?.() ?? 'inked');
    this.rebuildPotMesh(tree);
    this.tree = tree;
    this.season = season;
    this.rebuildTreeMesh(tree);
    this.rebuildFoliageMesh(tree, season);
  }

  /** The preview canvas's CSS height: its rect less the buttons' strip, at least 1 px however short the page. */
  private get previewCanvasHeight(): number {
    return Math.max(1, this.previewRect.height - PREVIEW_BUTTONS_STRIP);
  }

  private applyPreviewRect(): void {
    const { left, top, width } = this.previewRect;
    const { style } = this.canvas;
    style.left = `${String(left)}px`;
    style.top = `${String(top)}px`;
    style.width = `${String(width)}px`;
    style.height = `${String(this.previewCanvasHeight)}px`;
    this.previewCamera.place(this.previewRect);
    this.resize();
  }

  /** Changes the season shown; while open, the foliage is rebuilt before the next frame. */
  setSeason(season: Season): void {
    if (!this.drawn || season === this.season) return;
    this.season = season;
    this.requestRender();
  }

  setMode(mode: ViewerMode): void {
    if (mode !== this.ui.mode) {
      this.lastPinch = undefined;
      this.lastStrip = undefined;
      this.wireRefusal = undefined;
      this.lastRaise = undefined;
    }
    if (mode !== 'view') this.look = 'new';
    this.updateUi({ mode });
  }

  /** Draws the tree in `look`; the toolbar offers it in view mode only. */
  setLook(look: ViewerLook): void {
    if (look === this.look || this.ui.mode !== 'view') return;
    this.look = look;
    this.requestRender();
  }

  /** Draws the pot in `finish` and reports it to be saved; the toolbar offers it in view mode alone. */
  setFinish(finish: ViewerFinish): void {
    if (finish === this.finishSetting || this.ui.mode !== 'view') return;
    this.finishSetting = finish;
    this.onFinish?.(finish);
    this.requestRender();
  }

  setWireAction(wireAction: WireAction): void {
    if (wireAction !== this.ui.wireAction) this.lastRaise = undefined;
    this.updateUi({ wireAction });
  }

  setClipAction(clipAction: ClipAction): void {
    if (clipAction !== this.ui.clipAction) this.lastStrip = undefined;
    this.updateUi({ clipAction });
  }

  setPruneAction(pruneAction: PruneAction): void {
    this.updateUi({ pruneAction });
  }

  setBendDir(bendDir: BendDir): void {
    this.updateUi({ bendDir });
  }

  setShowWired(showWired: boolean): void {
    this.updateUi({ showWired });
  }

  setShowUnwired(showUnwired: boolean): void {
    this.updateUi({ showUnwired });
  }

  /** Hides the viewer and unpauses the state it was opened with. */
  close(): void {
    if (!this.opened) return;
    this.opened = false;
    if (this.state) this.state.paused = false;
    this.state = undefined;
    this.endGesture();
    this.pendingWireRemoval = -1;
    this.clearHotspots();
    this.canvas.classList.remove('open');
    this.hotspotLayer.classList.remove('open');
    this.toolbar.hide();
    this.modal.render(undefined);
    this.disposeMeshes();
    this.onClose?.();
  }

  destroy(): void {
    this.close();
    this.closePreview();
    this.destroyed = true;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('resize', this.onResize);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.renderer?.dispose();
    this.potMaterial.dispose();
    this.bareMaterial.dispose();
    this.barkMaterial.dispose();
    this.foliageMaterial.dispose();
    this.realPotMaterial.dispose();
    this.realGlazeMaterial.dispose();
    this.realGlazeMaterial.envMap?.dispose();
    this.realBarkMaterial.dispose();
    this.realMapleBarkMaterial.dispose();
    this.realPineBarkMaterial.dispose();
    this.realBareMaterial.dispose();
    this.realFoliageMaterial.dispose();
    this.skyLight.dispose();
    this.sunLight.dispose();
    this.outlineMaterial.dispose();
    this.groundMaterial.dispose();
    this.backdropMaterial.dispose();
    this.ground?.geometry.dispose();
    this.shadowCatcher?.geometry.dispose();
    this.shadowCatcherMaterial.dispose();
    this.backdrop?.geometry.dispose();
    this.gradient.dispose();
    for (const texture of this.textures) texture.dispose();
    this.canvas.remove();
    this.hotspotLayer.remove();
    this.toolbar.destroy();
    this.previewCamera.destroy();
    this.modal.destroy();
  }

  snapshot(): BonsaiViewerHook {
    const branches = this.tree?.branches ?? [];
    return {
      open: this.opened,
      yaw: this.cam.yaw,
      pitch: this.cam.pitch,
      distance: this.cam.distance,
      targetX: this.cam.target.x,
      targetY: this.cam.target.y,
      targetZ: this.cam.target.z,
      potTier: this.potShown.tier,
      potShape: this.potShown.shape,
      renders: this.renders,
      revision: this.builtRevision,
      treesDrawn: this.tree ? 1 + this.mates.length : 0,
      treeId: this.tree?.id ?? -1,
      meshVertices: this.treeMesh ? this.treeMesh.geometry.getAttribute('position').count : 0,
      season: this.season ?? '',
      foliageVertices: this.foliageMesh
        ? this.foliageMesh.geometry.getAttribute('position').count
        : 0,
      foliageReady: this.texturesReady,
      mode: this.ui.mode,
      look: this.look,
      finish: this.drawnFinish(this.tree),
      wireAction: this.ui.wireAction,
      pruneAction: this.ui.pruneAction,
      clipAction: this.ui.clipAction,
      bendDir: this.ui.bendDir,
      showWired: this.ui.showWired,
      showUnwired: this.ui.showUnwired,
      hotspots: this.hotspots,
      wireStock: this.state?.inventory.wire ?? 0,
      day: this.state?.day ?? -1,
      modal: this.pendingWireRemoval,
      paused: this.state?.paused ?? false,
      branchCount: branches.length,
      lengths: branches.map((b) => b.length),
      bends: branches.map(({ bend, bendV, wired }) => ({ bend, bendV, wired })),
      dead: branches.map((b) => b.dead),
      trunkEvents: this.tree?.trunk.movement.length ?? 0,
      secondaryTrunks: this.tree?.secondaryTrunks.length ?? 0,
      vitality: this.tree?.vitality ?? 0,
    };
  }

  private ensureRenderer(): boolean {
    if (this.renderer) return true;
    if (this.rendererFailed) return false;
    try {
      // No MSAA: the prototype drew without it, and it is the main cross-machine pixel variation.
      this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: false });
      // The map is drawn only while Real is, and only when a mesh changed: the sun is fixed in the tree's space.
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
    } catch (err) {
      this.rendererFailed = true;
      console.warn('3D viewer unavailable: could not create a WebGL renderer.', err);
      return false;
    }
    // Palette values are already display sRGB; pass them through untouched.
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    // The prototype's viewer room (rm_viewer_3d) cleared to black; Inked's
    // dark surround keeps the toolbar's light labels legible over it.
    this.renderer.setClearColor(rawColor(SURROUND_RGB));
    // The studio room the Real glaze reflects, prefiltered once; no other material reads it.
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.realGlazeMaterial.envMap = pmrem.fromScene(room, REAL_GLAZE_ROOM_BLUR).texture;
    room.dispose();
    pmrem.dispose();
    return true;
  }

  /** The finish drawn for `tree` and its mates: the setting, where every tree in the pot has that finish. */
  private drawnFinish(tree: BonsaiTree | undefined): ViewerFinish {
    return tree ? finishDrawn(this.finishSetting, this.potSpecies(tree)) : 'inked';
  }

  /** The species of `tree` and of every mate drawn with it. */
  private potSpecies(tree: BonsaiTree): SpeciesKey[] {
    return [tree, ...this.mates].map((t) => t.speciesKey);
  }

  /** A toon mesh with its ink hull as a child, sharing its geometry; in Real, the plain `real` mesh with no hull. */
  private inked(
    geometry: BufferGeometry,
    material: MeshToonMaterial,
    real: MeshStandardMaterial,
    finish: ViewerFinish,
  ): Mesh {
    if (finish === 'real') return new Mesh(geometry, real);
    const mesh = new Mesh(geometry, material);
    mesh.add(new Mesh(geometry, this.outlineMaterial));
    return mesh;
  }

  /** Replaces the pot mesh with one built in the finish drawn for `tree`. */
  private rebuildPotMesh(tree: BonsaiTree): void {
    this.disposeMesh(this.pot);
    const { tier, shape } = this.potShown;
    this.potFinish = this.drawnFinish(tree);
    this.pot = this.inked(
      toGeometry(buildPotGeometry(tier, shape, { real: this.potFinish === 'real' })),
      this.potMaterial,
      tier === 1 ? this.realGlazeMaterial : this.realPotMaterial,
      this.potFinish,
    );
    this.pot.position.set(this.potAt.x, this.potAt.y, 0);
    this.world.add(this.pot);
  }

  private disposeMesh(mesh: Mesh | undefined): void {
    if (!mesh) return;
    this.world.remove(mesh);
    mesh.geometry.dispose();
  }

  private disposeMeshes(): void {
    this.disposeMesh(this.pot);
    this.disposeMesh(this.treeMesh);
    this.disposeMesh(this.deadWoodMesh);
    this.disposeMesh(this.rockMesh);
    this.disposeMesh(this.foliageMesh);
    this.disposeMesh(this.twigMesh);
    this.pot = undefined;
    this.treeMesh = undefined;
    this.deadWoodMesh = undefined;
    this.rockMesh = undefined;
    this.foliageMesh = undefined;
    this.twigMesh = undefined;
    this.tree = undefined;
    this.season = undefined;
    this.builtRevision = -1;
    this.builtKey = '';
    this.foliageBuilt = undefined;
  }

  /** Replaces the tree mesh with one built from the tree as it is now. */
  private rebuildTreeMesh(tree: BonsaiTree): void {
    const finish = this.drawnFinish(tree);
    this.disposeMesh(this.treeMesh);
    this.treeMesh = this.inked(
      toGeometry(
        forestMesh(
          tree,
          this.mates,
          (t) =>
            buildTreeMesh(this.drawnAs(t), {
              ...this.meshOptions,
              crossSectionBranches: finish === 'real',
              ...(finish === 'real' ? { bark: realSpeciesBark(t.speciesKey) } : {}),
            }),
          tree,
        ),
      ),
      this.barkMaterial,
      this.realBarkFor(tree.speciesKey),
      finish,
    );
    this.treeMesh.castShadow = true;
    this.world.add(this.treeMesh);
    // Dead wood is bare: toon-lit vertex colour with no bark texture.
    this.disposeMesh(this.deadWoodMesh);
    this.deadWoodMesh = this.inked(
      toGeometry(
        forestMesh(
          tree,
          this.mates,
          (t) => buildDeadWoodMesh(this.drawnAs(t), finish === 'real'),
          tree,
        ),
      ),
      this.bareMaterial,
      this.realBareMaterial,
      finish,
    );
    this.deadWoodMesh.castShadow = true;
    this.world.add(this.deadWoodMesh);
    // The rock under each tree planted over one, bare grey like dead wood.
    this.disposeMesh(this.rockMesh);
    this.rockMesh = this.inked(
      toGeometry(forestMesh(tree, this.mates, buildRockMesh, tree)),
      this.bareMaterial,
      this.realBareMaterial,
      finish,
    );
    this.rockMesh.castShadow = true;
    this.world.add(this.rockMesh);
    this.builtRevision = tree.revision;
    this.builtKey = this.drawnKey(tree);
    this.shadowStale = true;
  }

  /** Each drawn tree's id and revision, with the look and finish drawn: an edit to any tree in the pot, or a change of either, changes it. */
  private drawnKey(tree: BonsaiTree): string {
    const finish = this.drawnFinish(tree);
    return [tree, ...this.mates]
      .map((t) => `${String(t.id)}:${String(t.revision)}:${this.look}:${finish}`)
      .join(',');
  }

  /** The Real bark material of a pot of `species`: the maple and the pine have their own, the rest take the juniper's. */
  private realBarkFor(species: SpeciesKey): MeshStandardMaterial {
    if (species === 'maple') return this.realMapleBarkMaterial;
    if (species === 'pine') return this.realPineBarkMaterial;
    return this.realBarkMaterial;
  }

  /** `tree` as the meshes draw it in the current look. */
  private drawnAs(tree: BonsaiTree): BonsaiTree {
    return this.look === 'old' ? classicTree(tree) : tree;
  }

  /** Replaces the foliage mesh with one built from the tree as it is now, in `season`. */
  private rebuildFoliageMesh(tree: BonsaiTree, season: Season): void {
    this.disposeMesh(this.foliageMesh);
    const real = this.drawnFinish(tree) === 'real';
    // Each tree's leaves are placed once, for both its foliage and its twigs.
    const placed = new Map<BonsaiTree, LeafPlacement[]>();
    const leavesOf = (t: BonsaiTree): LeafPlacement[] => {
      const known = placed.get(t);
      if (known) return known;
      const made = realLeafPlacements(this.drawnAs(t), season);
      placed.set(t, made);
      return made;
    };
    this.foliageMesh = new Mesh(
      toGeometry(
        forestMesh(
          tree,
          this.mates,
          (t) =>
            real
              ? buildRealFoliageMesh(this.drawnAs(t), season, leavesOf(t))
              : buildFoliageMesh(this.drawnAs(t), season),
          tree,
        ),
      ),
      real ? this.realFoliageMaterial : this.foliageMaterial,
    );
    this.foliageMesh.castShadow = true;
    this.world.add(this.foliageMesh);
    this.disposeMesh(this.twigMesh);
    this.twigMesh = undefined;
    if (real) {
      this.twigMesh = new Mesh(
        toGeometry(
          forestMesh(
            tree,
            this.mates,
            (t) => buildRealTwigMesh(this.drawnAs(t), season, leavesOf(t)),
            tree,
          ),
        ),
        this.realBarkFor(tree.speciesKey),
      );
      this.twigMesh.castShadow = true;
      this.world.add(this.twigMesh);
    }
    this.shadowStale = true;
    this.foliageBuilt = { key: this.drawnKey(tree), season };
  }

  private readonly onTexturesLoaded = (
    loaded: [
      foliage: Texture,
      bark: Texture,
      ground: Texture,
      backdrop: Texture,
      realFoliage: Texture,
      realBark: Texture,
      realBarkNormal: Texture,
      realGround: Texture,
      realBackdrop: Texture,
      realPot: Texture,
      realPotRoughness: Texture,
      realMapleBark: Texture,
      realMapleBarkNormal: Texture,
      realPineBark: Texture,
      realPineBarkNormal: Texture,
    ],
  ): void => {
    if (this.destroyed) {
      for (const texture of loaded) texture.dispose();
      return;
    }
    const [
      foliage,
      bark,
      ground,
      backdrop,
      realFoliage,
      realBark,
      realBarkNormal,
      realGround,
      realBackdrop,
      realPot,
      realPotRoughness,
      realMapleBark,
      realMapleBarkNormal,
      realPineBark,
      realPineBarkNormal,
    ] = loaded;
    // Texture bytes pass through untouched, like the palette colours, and
    // scale smoothly, as Inked art always does, through mipmaps, so the ink
    // does not sparkle at the size the viewer shows it. The Inked bark repeats
    // mirrored, so it tiles without a seam (`ringU`). The Real bark is drawn
    // from periodic noise, so it repeats plainly: a mirrored tile would flip the
    // normal map's slopes and light its ridges as grooves.
    for (const texture of loaded) {
      texture.colorSpace = NoColorSpace;
      texture.magFilter = LinearFilter;
      texture.minFilter = LinearMipmapLinearFilter;
    }
    bark.wrapS = MirroredRepeatWrapping;
    bark.wrapT = MirroredRepeatWrapping;
    for (const texture of [
      realBark,
      realBarkNormal,
      realMapleBark,
      realMapleBarkNormal,
      realPineBark,
      realPineBarkNormal,
    ]) {
      texture.wrapS = RepeatWrapping;
      texture.wrapT = RepeatWrapping;
    }
    // The backdrop is one grain period, so it repeats without a seam; it is
    // shown a texel to a pixel, so it needs no mipmaps.
    for (const texture of [backdrop, realBackdrop]) {
      texture.wrapS = RepeatWrapping;
      texture.wrapT = RepeatWrapping;
      texture.minFilter = LinearFilter;
      texture.generateMipmaps = false;
    }
    this.textures.push(...loaded);
    this.foliageMaterial.map = foliage;
    this.barkMaterial.map = bark;
    // The Real bark's normal map comes from the same height field as its
    // albedo; three.js derives the tangent frame in the shader from the
    // tubes' UVs, so the geometry carries no tangents.
    this.realFoliageMaterial.map = realFoliage;
    this.realBarkMaterial.map = realBark;
    this.realBarkMaterial.normalMap = realBarkNormal;
    this.realMapleBarkMaterial.map = realMapleBark;
    this.realMapleBarkMaterial.normalMap = realMapleBarkNormal;
    this.realPineBarkMaterial.map = realPineBark;
    this.realPineBarkMaterial.normalMap = realPineBarkNormal;
    // The pot's atlas holds the soil, the fired clay and the glaze, each pot
    // vertex carrying UVs into its own region (`potGeometry.ts`); the albedo is
    // near white, so the vertex colours still give the pot its hue. The roughness
    // map has the same layout, rough clay and smooth glaze.
    for (const material of [this.realPotMaterial, this.realGlazeMaterial]) {
      material.map = realPot;
      material.roughnessMap = realPotRoughness;
    }
    for (const material of [
      this.foliageMaterial,
      this.barkMaterial,
      this.realFoliageMaterial,
      this.realBarkMaterial,
      this.realMapleBarkMaterial,
      this.realPineBarkMaterial,
      this.realPotMaterial,
      this.realGlazeMaterial,
    ]) {
      material.needsUpdate = true;
    }
    this.surfaceTextures = {
      inked: { ground, backdrop },
      real: { ground: realGround, backdrop: realBackdrop },
    };
    this.applySurfaceTextures('inked');
    this.groundMaterial.needsUpdate = true;
    // The slab is a square the texture's cut-out disc is drawn on, in the
    // mirrored world like the pot, so `ground.ts` maps it in the tree's own space.
    this.ground = new Mesh(
      new PlaneGeometry(2 * GROUND_HALF, 2 * GROUND_HALF),
      this.groundMaterial,
    );
    this.ground.renderOrder = -1;
    this.ground.position.set(
      this.potAt.x,
      this.potAt.y,
      groundZ(this.potShown.tier, this.potShown.shape),
    );
    this.world.add(this.ground);
    this.shadowCatcher = new Mesh(
      new CircleGeometry(GROUND_RADIUS, 48),
      this.shadowCatcherMaterial,
    );
    this.shadowCatcher.receiveShadow = true;
    this.shadowCatcher.renderOrder = -1;
    this.shadowCatcher.visible = false;
    this.shadowCatcher.position.set(
      this.potAt.x,
      this.potAt.y,
      groundZ(this.potShown.tier, this.potShown.shape) + SHADOW_LIFT,
    );
    this.world.add(this.shadowCatcher);
    // Without the texture the renderer's clear colour, the surround itself, stands in.
    this.backdrop = new Mesh(new PlaneGeometry(2, 2), this.backdropMaterial);
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -2;
    this.scene.add(this.backdrop);
    this.texturesReady = true;
    if (this.drawn) this.requestRender();
  };

  /** Points the sun's shadow camera at the tree and the slab and asks for the map to be drawn again. */
  private fitSunShadow(): void {
    const slab = this.shadowCatcher;
    if (!slab || !this.renderer) return;
    const { x, y, z } = slab.position;
    const box = new Box3(
      new Vector3(x - GROUND_RADIUS, y - GROUND_RADIUS, z),
      new Vector3(x + GROUND_RADIUS, y + GROUND_RADIUS, z),
    );
    for (const mesh of [
      this.treeMesh,
      this.deadWoodMesh,
      this.rockMesh,
      this.foliageMesh,
      this.twigMesh,
    ]) {
      mesh?.geometry.computeBoundingBox();
      if (mesh?.geometry.boundingBox) box.union(mesh.geometry.boundingBox);
    }
    const fit = shadowFit(box.min, box.max);
    this.sunLight.position.set(fit.position.x, fit.position.y, fit.position.z);
    this.sunLight.target.position.set(fit.target.x, fit.target.y, fit.target.z);
    const camera = this.sunLight.shadow.camera;
    camera.left = -fit.half;
    camera.right = fit.half;
    camera.top = fit.half;
    camera.bottom = -fit.half;
    camera.near = fit.near;
    camera.far = fit.far;
    camera.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
    this.shadowStale = false;
  }

  /** The slab and the surround's textures for `finish`: the Inked art or the Real finish's own. */
  private applySurfaceTextures(finish: ViewerFinish): void {
    const textures = this.surfaceTextures?.[finish];
    if (!textures) return;
    this.groundMaterial.map = textures.ground;
    this.backdropMap.value = textures.backdrop;
    this.surfaceFinish = finish;
  }

  private updateUi(change: Partial<ViewerUiState>): void {
    const next = { ...this.ui, ...change };
    const keys = Object.keys(next) as (keyof ViewerUiState)[];
    if (keys.every((key) => next[key] === this.ui[key])) return;
    this.ui = next;
    this.requestRender();
  }

  private clearHotspots(): void {
    this.hotspots = [];
    this.hotspotLayer.replaceChildren();
  }

  /** Rebuilds the overlay for the camera as just placed and rendered. */
  private layoutHotspots(tree: BonsaiTree, model: ToolbarModel): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const hotspots: BonsaiViewerHotspot[] = [];
    const buttons: HTMLButtonElement[] = [];
    const laidOut: (ScreenPoint & { hotspot: WorldHotspot })[] = [];
    for (const hotspot of hotspotWorldPoints(tree, this.ui)) {
      const { kind, id, label, world, color } = hotspot;
      const screen = projectToScreen(this.camera, world, width, height);
      if (!screen) continue;
      const caption = kind === 'branch' ? (model.branchCaptions[id] ?? '') : '';
      hotspots.push({ kind, id, label, x: screen.x, y: screen.y, caption });
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hotspot';
      laidOut.push({ x: screen.x, y: screen.y, hotspot });
      button.addEventListener('click', (event) => {
        // A pointer tap goes to the nearest centre in reach; a key press acts on the focused button.
        if (event.detail > 0) {
          const origin = this.hotspotLayer.getBoundingClientRect();
          const tap = { x: event.clientX - origin.left, y: event.clientY - origin.top };
          this.onHotspot(nearestHotspot(laidOut, tap)?.hotspot ?? hotspot);
        } else {
          this.onHotspot(hotspot);
        }
      });
      button.dataset.kind = kind;
      button.dataset.id = String(id);
      button.textContent = label;
      if (caption !== '') {
        const span = document.createElement('span');
        span.className = 'caption';
        span.textContent = caption;
        button.append(span);
      }
      button.style.left = `${String(screen.x)}px`;
      button.style.top = `${String(screen.y)}px`;
      button.style.setProperty('--hotspot-fill', rgba(color, HOTSPOT_ALPHA));
      button.style.setProperty('--hotspot-fill-hover', rgba(color, HOTSPOT_ALPHA_HOVER));
      buttons.push(button);
    }
    this.hotspots = hotspots;
    this.hotspotLayer.replaceChildren(...buttons);
  }

  private setCamera(cam: OrbitCamera): void {
    this.cam = cam;
    this.requestRender();
  }

  private requestRender(): void {
    if (this.frame !== undefined) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      this.wheelHandled = false;
      if (!this.drawn || !this.renderer) return;
      if (this.tree && this.drawnFinish(this.tree) !== this.potFinish)
        this.rebuildPotMesh(this.tree);
      if (this.tree && this.drawnKey(this.tree) !== this.builtKey) this.rebuildTreeMesh(this.tree);
      const real = this.drawnFinish(this.tree) === 'real';
      if (real !== (this.surfaceFinish === 'real')) {
        this.applySurfaceTextures(real ? 'real' : 'inked');
      }
      this.skyLight.visible = real;
      if (this.sunLight.castShadow !== real) this.shadowStale = true;
      this.sunLight.castShadow = real;
      if (this.shadowCatcher) this.shadowCatcher.visible = real;
      this.sunLight.intensity = real ? REAL_SUN_INTENSITY : Math.PI;
      const built = this.foliageBuilt;
      if (
        this.tree &&
        this.season &&
        (this.drawnKey(this.tree) !== built?.key || this.season !== built.season)
      ) {
        this.rebuildFoliageMesh(this.tree, this.season);
      }
      if (real && this.shadowStale) this.fitSunShadow();
      this.frameCamera();
      placeCamera(this.camera, this.cam);
      this.renderer.render(this.scene, this.camera);
      this.renders += 1;
      if (this.tree && this.state) {
        const model = buildToolbarModel(
          this.tree,
          this.ui,
          this.state.inventory.wire,
          this.state.day,
          this.lastPinch,
          this.wireRefusal,
          this.lastRaise,
          this.lastStrip,
        );
        this.layoutHotspots(this.tree, model);
        this.toolbar.render(model, window.innerWidth);
        const at = this.forestTrees.indexOf(this.tree);
        this.toolbar.renderChooser(
          at < 0 ? undefined : chooserLabel(this.tree, at, this.forestTrees.length),
          model.height,
        );
        this.toolbar.renderFinish(
          offersFinishToggle(this.ui.mode, this.potSpecies(this.tree))
            ? this.finishSetting
            : undefined,
        );
        this.toolbar.renderLook(
          this.ui.mode === 'view' && looksDiffer(this.tree) ? this.look : undefined,
        );
        const modalOpen = this.pendingWireRemoval >= 0;
        this.hotspotLayer.inert = modalOpen;
        this.toolbar.setInert(modalOpen);
        this.modal.render(
          modalOpen
            ? wireRemovalModel(this.tree, this.pendingWireRemoval, this.state.day)
            : undefined,
        );
      }
      this.onRender?.();
    });
  }

  private resize(): void {
    if (!this.renderer) return;
    const width = this.previewing ? this.previewRect.width : window.innerWidth;
    const height = this.previewing ? this.previewCanvasHeight : window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    // The ink width in clip units: 2 per viewport, so OUTLINE_WIDTH_PX CSS px whatever the pixel ratio.
    this.outlineWidth.set((2 * OUTLINE_WIDTH_PX) / width, (2 * OUTLINE_WIDTH_PX) / height);
    this.backdropPeriod.value =
      BACKDROP_TEXTURE_PX * BACKDROP_CSS_PX_PER_TEXEL * this.renderer.getPixelRatio();
    this.frameCamera();
  }

  /** Frames the camera in the canvas area below the toolbar strip of the current mode. */
  private frameCamera(): void {
    if (this.previewing) {
      frameViewport(this.camera, this.previewRect.width, this.previewCanvasHeight, 0);
    } else {
      frameViewport(
        this.camera,
        window.innerWidth,
        window.innerHeight,
        frameTopInset(this.ui.mode),
      );
    }
  }

  private readonly onResize = (): void => {
    if (!this.drawn) return;
    this.resize();
    this.requestRender();
  };

  private endGesture(): void {
    this.gesture = undefined;
    this.pointers.clear();
  }

  private pinchDistance([a, b]: readonly [number, number]): number {
    const p = this.pointers.get(a);
    const q = this.pointers.get(b);
    return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0;
  }

  private pinchMidpoint([a, b]: readonly [number, number]): ScreenPoint {
    const p = this.pointers.get(a);
    const q = this.pointers.get(b);
    return p && q ? { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } : { x: 0, y: 0 };
  }

  /** The pan scale's viewport height: the canvas's CSS height. */
  private get viewportHeight(): number {
    return this.previewing
      ? this.previewCanvasHeight
      : window.innerHeight - frameTopInset(this.ui.mode);
  }

  /** `cam`, its target kept inside the pan limits. */
  private limitPan(cam: OrbitCamera): OrbitCamera {
    return this.panBounds ? clampTarget(cam, this.panBounds) : cam;
  }

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    const mouse = e.pointerType === 'mouse';
    if (mouse && e.button > 2) return;
    const { gesture } = this;
    if (gesture?.kind === 'pinch') return;
    const point = { x: e.clientX, y: e.clientY };
    if (gesture?.kind === 'drag') {
      // A second finger turns the drag into a pinch; a second mouse button does nothing.
      if (mouse) return;
      this.canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, point);
      const ids = [gesture.pointerId, e.pointerId] as const;
      this.gesture = {
        kind: 'pinch',
        ids,
        startPx: this.pinchDistance(ids),
        startMid: this.pinchMidpoint(ids),
        cam: this.cam,
      };
      return;
    }
    // The top strip is the toolbar's: a press there never starts a drag (Step_0).
    if (!this.previewing && e.clientY <= uiStripHeight(this.ui.mode)) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, point);
    this.gesture = { kind: 'drag', pointerId: e.pointerId, pan: mouse && e.button !== 0 };
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const last = this.pointers.get(e.pointerId);
    const { gesture } = this;
    if (!last || !gesture) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture.kind === 'drag') {
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      this.setCamera(
        gesture.pan
          ? this.limitPan(panCamera(this.cam, dx, dy, this.viewportHeight))
          : rotateCamera(this.cam, dx, dy),
      );
    } else {
      const zoomed = pinchZoom(gesture.cam, gesture.startPx, this.pinchDistance(gesture.ids));
      const mid = this.pinchMidpoint(gesture.ids);
      this.setCamera(
        this.limitPan(
          panCamera(
            zoomed,
            mid.x - gesture.startMid.x,
            mid.y - gesture.startMid.y,
            this.viewportHeight,
          ),
        ),
      );
    }
  };

  // Lifting either pinch finger ends the pinch; the one left down needs a new press to drag.
  private readonly onPointerUp = (e: PointerEvent): void => {
    if (this.pointers.has(e.pointerId)) this.endGesture();
  };

  // The prototype applied at most one zoom step per frame; so does this.
  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (e.deltaY === 0 || this.wheelHandled) return;
    this.wheelHandled = true;
    this.setCamera(zoomCamera(this.cam, e.deltaY > 0 ? 1 : -1));
  };

  private readonly onPreviewCamera = (action: PreviewCameraAction): void => {
    if (action === 'reset') this.setCamera(resetCamera(this.cam, this.home));
    else if (action === 'in' || action === 'out') {
      this.setCamera(zoomCamera(this.cam, action === 'in' ? -1 : 1));
    } else this.setCamera(spinCamera(this.cam, action === 'left' ? -1 : 1));
  };

  private readonly onToggle = (toggle: ToolbarToggle): void => {
    switch (toggle.kind) {
      case 'action':
        this.setWireAction(toggle.value);
        break;
      case 'clipcut':
        this.setClipAction(toggle.value);
        break;
      case 'cut':
        this.setPruneAction(toggle.value);
        break;
      case 'dir':
        this.setBendDir(toggle.value);
        break;
      case 'show':
        if (toggle.value === 'wired') this.setShowWired(!this.ui.showWired);
        else this.setShowUnwired(!this.ui.showUnwired);
        break;
    }
  };

  private setPendingWireRemoval(branchId: number): void {
    // A drag or pinch cannot outlive the modal opening (Step_0).
    this.endGesture();
    this.pendingWireRemoval = branchId;
    this.requestRender();
  }

  /** The screen projection the hotspots were laid out with, for `branchBendSign`. */
  private readonly project = (p: Vec3): ScreenPoint | undefined =>
    projectToScreen(this.camera, p, window.innerWidth, window.innerHeight);

  /**
   * A hotspot click (Draw_64 `_draw_branch_hotspots`, `_draw_trunk_hotspots`).
   * The training functions refuse without wire, and `pruneBranch` outside
   * winter (the help line says why); a successful one bumps
   * `tree.revision`, so the next frame rebuilds the mesh and the toolbar.
   */
  private onHotspot({ kind, id, trunkId, t }: WorldHotspot): void {
    const { tree, state, ui } = this;
    if (!tree || !state || this.pendingWireRemoval >= 0) return;
    // A pending frame means the buttons may be stale (a prune renumbers branches): wait for it.
    if (this.frame !== undefined) return;
    this.wireRefusal = undefined;
    if (ui.mode === 'wire' && ui.wireAction === 'raise') {
      // Raise mode shows no trunk hotspots; only a branch can be raised.
      if (kind === 'trunk') return;
      this.lastRaise = raiseAsTrunk(tree, state, id);
      if (this.lastRaise === 'ok') this.onSound?.('wire');
    } else if (kind === 'trunk') {
      const angle = trunkBendWorldAngle(ui.bendDir, this.cam.yaw);
      const heightCm = t * trunkShapeOf(tree, trunkId).heightCm;
      this.wireRefusal = trunkBendRefusal(tree, state, heightCm, angle, trunkId) ?? undefined;
      if (wireTrunk(tree, state, heightCm, angle, trunkId)) this.onSound?.('wire');
    } else if (ui.mode === 'clip' && ui.clipAction === 'strip') {
      this.lastStrip = stripBranch(tree, state, id);
      if (this.lastStrip === 'ok') this.onSound?.('snip');
    } else if (ui.mode === 'clip') {
      if (clipBranch(tree, state, id, 1)) this.onSound?.('snip');
    } else if (ui.mode === 'pinch') {
      this.lastPinch = pinchBranch(tree, state, id);
      if (this.lastPinch === 'ok' || this.lastPinch === 'twig') this.onSound?.('snip');
    } else if (ui.mode === 'prune') {
      const cut = ui.pruneAction === 'jin' ? jinBranch : pruneBranch;
      if (cut(tree, state, id)) this.onSound?.('snip');
    } else if (ui.mode === 'wire') {
      const branch = tree.branches[id];
      if (!branch) return;
      if (ui.wireAction === 'remove') {
        if (branch.wired) this.setPendingWireRemoval(id);
        return;
      }
      if (branch.dead) {
        this.wireRefusal = 'dead-wood';
        this.requestRender();
        return;
      }
      const sign = branchBendSign(tree, branch, ui.bendDir, bendAxis(ui.bendDir), this.project);
      const { bend, bendV } = branchBendTarget(branch, ui.bendDir, sign);
      if (applyWire(tree, state, id, bend, bendV)) this.onSound?.('wire');
    }
    this.requestRender();
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.opened) return;
    // Escape and Q close; Q because the browser takes the Escape that leaves fullscreen.
    const closes =
      e.key === 'Escape' || (isCloseKey(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey);
    // The confirmation takes the keyboard: the close keys back out of it, nothing else acts (Step_0).
    if (this.pendingWireRemoval >= 0) {
      if (closes) this.setPendingWireRemoval(-1);
      return;
    }
    if (closes) {
      this.close();
      return;
    }
    // Leave browser and OS shortcuts (Ctrl+R, Cmd+W, ...) alone.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    const mode = MODE_KEYS[key];
    if (mode) this.setMode(mode);
    else if (key === 'r') this.setCamera(resetCamera(this.cam, this.home));
  };
}
