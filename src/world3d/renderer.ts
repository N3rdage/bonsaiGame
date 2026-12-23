/**
 * The Babylon side of the 3D world: an engine on its own canvas laid under the
 * game's, a scene of boxes from `meshDraws` and a loaded, skinned character for the player. The
 * only module that imports Babylon, and only world3d.ts reaches it, through a
 * dynamic import, so a player with the setting off downloads none of it. The
 * game stays the 2D game's Phaser scene: this draws what it is told.
 */

import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import '@babylonjs/core/Culling/ray';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Rendering/outlineRenderer';
import type { Material } from '@babylonjs/core/Materials/material';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Frustum } from '@babylonjs/core/Maths/math.frustum';
import { Plane } from '@babylonjs/core/Maths/math.plane';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
// The glTF 2.0 loader alone (it registers the .glb plugin), not the package's other formats or extensions.
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { Scene } from '@babylonjs/core/scene';
import { Bench, type BenchResult } from './bench';
import { dressAtlas } from './bodyAtlas';
import { BODY_FILES } from './bodyFiles';
import type { Season } from '../sim/seasons';
import { PALETTE } from '../world/palette';
import { sheetUrl, type Sheet } from '../world/assets';
import { ROOMS } from '../world/gardenRoom';
import { floorTiles } from '../world/roomArt';
import { GAME_HEIGHT, GAME_WIDTH } from '../world/resolution';
import type { Room, RoomKey } from '../world/shedRoom';
import { RADIUS_DEFAULT, cameraRig, cutNames, cutSpan, cuttable, ease } from './camera';
import { countDetails, roomDetails, type Detail } from './details';
import { floorLayout, floorMeshData, type QuadMeshData } from './floorTiles';
import { furnitureByKind, type FurniturePiece } from './furniture';
import { colourRgb, ghostQuad, type GhostRect } from './ghost';
import {
  FURNITURE_MODELS,
  type FurnitureKind,
  type FurniturePart,
  type ModelPart,
} from './furnitureModels';
import { FURNITURE_FILES } from './furnitureFiles';
import { PACK_MODELS, isPackKind, packGeometry, type PackAtlas, type PackKind } from './packModels';
import { PaintCache } from './paint/cache';
import {
  RASTER_V_UP,
  SURFACE_SPECS,
  inkedWallSheets,
  paintedFloor,
  paintedFloorQuad,
  paintedWalls,
  type Surface,
} from './paintedSurfaces';
import { ball, cone, cylinder, roundedBox, torus, type ShapeData } from './shapes';
import { lightKey, roomLight, sameDirection, type LampGlow, type RoomLight } from './roomLight';
import {
  logChange,
  neighbourKeys,
  roomSignature,
  type AheadBuild,
  type RoomChange,
} from './roomCache';
import { DepthOffsets } from './depthOffsets';
import { shadowFrustum } from './shadowFrustum';
import {
  boxOnScreen,
  outsidePlanes,
  portalOnScreen,
  portalPlanes,
  viewDepthOffset,
  viewsFrom,
  wallCut,
  type WindowView,
} from './windowLinks';
import {
  AVATAR_SCALE,
  BODY_SCALE,
  AT_REST,
  CLIP_NAMES,
  parseLieSeconds,
  PLAYER_CLIPS,
  type ClipWeights,
  type Motion,
  type OneShotKind,
  type PlayerClips,
  advance,
  layersOf,
  poseOf,
  release,
  released,
  seatBlend,
  shotAt,
  startOver,
  startShot,
  bedBlend,
  FADE_SECONDS,
} from './character';
import { bedPlace } from './bed';
import { bodyPlace, type BodyPlace, type Seat, type SeatKey } from './seats';
import { readClips, readGlb } from './glb';
import { facingOf } from './move';
import {
  PLAYER_HEIGHT,
  type MeshDraw,
  type Vec3,
  drawnBoxes,
  hotspotSpecs,
  meshDraws,
  playerFeet,
  roomPx,
  surfaceOwners,
  toBabylon,
} from './meshes';
import { inFront, nearestSpot, type Picked, type ScreenSpot } from './tap';
import {
  isGreenhousePiece,
  roomPlan3d,
  type Opening,
  type Roof,
  type RoomPlan3d,
  type WashKey,
} from './plan';
import { roofMesh } from './roofMeshes';
import { barMesh, greenhouseGlazing, type Bar } from './glazingBars';
import { greenhouseInside, type GreenhouseInside } from './greenhouseView';
import { outdoorTint } from './outdoorTint';
import { isSideYardWindow, sideYardStandIn } from './sideYard';
import { nearSidePlane, openingHost, standIn, type StandIn } from './standIn';
import { LOOK, OBJECTS, outlineWidthMetres, unitRgb } from './look';
import { lookLit, type LightState } from './lookPlugin';
import { treeMeshData, type WorldMeshData } from './treeMeshes';
import type { SpotMat, TreeStand } from './trees';
import { gardenRockAt, gardenRockMeshData } from './gardenRock';
import {
  massLayout,
  paintedFaces,
  paintedMassFaces,
  onRing,
  onDrawnPieces,
  paperedMasses,
  wallLayout,
  wallMeshData,
  wallPieces,
  type PieceQuads,
  type WallQuad,
} from './wallTiles';
import { weatherKind, weatherSprites, type WeatherField } from './weather';

/** The page's surround colour (SURROUND in src/scenes/textStyle.ts), behind the room. */
const SURROUND = Color3.FromHexString('#3e3632');

/** The plan's origin, where a model's parts and a room's standing details are placed. */
const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * The mat on an empty display spot: a low stone stand, `MAT_DIAMETER` m across
 * and `MAT_HEIGHT` m tall, on the furniture's top, drawn in `MAT_TESSELLATION`
 * sides and inked. The furniture under it is inked too, and its outline shell
 * (a few cm deep) is drawn over whatever stands inside it, so the stand rises
 * clear of it.
 */
const MAT_DIAMETER = 0.3;
const MAT_HEIGHT = 0.08;
const MAT_TESSELLATION = 16;

/** What the scene reports to the test hook. */
export interface RendererSnapshot {
  readonly room: Room['key'];
  readonly meshes: number;
  /** The trees standing in the room, each a pot, a trunk and, in season, foliage. */
  readonly trees: number;
  /** The mats marking the room's empty display spots. */
  readonly spotMats: number;
  /** True while the garden's rock lies in the lawn shown. */
  readonly gardenRock: boolean;
  /** The furniture standing in the room, as instances of each kind's one model. */
  readonly instances: Readonly<Record<string, number>>;
  /** The pack furniture kinds whose model file has loaded, sorted. */
  readonly packed: readonly string[];
  /** Where the camera is now, eased toward the rig. */
  readonly camera: { readonly alpha: number; readonly beta: number; readonly radius: number };
  /** The names of the pieces cut away to the skirting, sorted. */
  readonly cut: readonly string[];
  /** The way the player faces: its last step's heading in the plan, radians (0 east, pi/2 south). */
  readonly facing: number;
  /** The kind of model standing for the player. */
  readonly model: 'character';
  /** True once the body's model and clips have loaded; before, the player's place is empty. */
  readonly bodyLoaded: boolean;
  /** How much of each locomotion clip the player's pose is made of now, summing to 1. */
  readonly clips: ClipWeights;
  /** How much of the upper body is the carry's clip, 0 to 1. */
  readonly carry: number;
  /** The player's clip name of the one-shot under way (interact, pickUp, lieDown, lieIdle, lieStandUp, sitDown, sitIdle or sitStandUp), null between them. */
  readonly shot: string | null;
  /** The seat the body sits at, from the start of its sit to the end of its stand-up. */
  readonly seated: SeatKey | null;
  /** True while something casts a shadow onto the floor. */
  readonly shadows: boolean;
  /** The sun's shadow map: its bias settings and its fixed window, the room's. */
  readonly shadowMap: ShadowMapState;
  /** The polygon offset the Inked art's materials draw with over the boxes they lie on. */
  readonly artDepthOffset: number;
  /** True while the lit meshes take the look light and ink. */
  readonly inked: boolean;
  /** The key of the sheet the floor's tiles are cut from, or of the painted surface it wears (`paint.wood`), null until it has loaded. */
  readonly floorSheet: string | null;
  /** The keys of the sheets the walls' art is cut from that have loaded, and `paint.wallpaper` where they are papered, sorted. */
  readonly wallSheets: readonly string[];
  /** How many surfaces the paint cache has painted since the renderer started. */
  readonly painted: number;
  /** How long painting them took at start-up, ms. */
  readonly paintMs: number;
  /** How many modelled details the room has of each kind ('door', 'window', 'hedge', 'planting'). */
  readonly details: Readonly<Record<string, number>>;
  /** The kind of weather drawn (petals, fireflies, leaves, snow), null where none is. */
  readonly weather: string | null;
  /** Each prop's hotspot id, the screen point of its middle and the size of the rectangle its box covers, in game px (480 x 270), where a tap picks it. */
  readonly hotspots: readonly {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  }[];
  /** The keys of the room sets kept, shown and hidden, sorted. */
  readonly built: readonly string[];
  /** The latest changes of room, oldest first, with the time each took to draw. */
  readonly roomChanges: readonly RoomChange[];
  /** The latest rooms built ahead, hidden, oldest first, with the time each build took. */
  readonly aheadBuilds: readonly AheadBuild[];
  /** How many rooms behind the shown room's doors are still queued to be built ahead. */
  readonly aheadPending: number;
  /** The benchmark run: on now, and its result once in. */
  readonly bench: { readonly running: boolean; readonly result: BenchResult | null };
  /** The greenhouse's glass view: always on, and how many meshes it draws in the room shown. */
  readonly glassView: { readonly on: true; readonly meshes: number };
  /** The bedroom window's side-yard view: how many meshes (its mask and its stand-in) the room shown draws, 0 elsewhere. */
  readonly windowStandIn: { readonly meshes: number };
  /** The neighbour drawn through the room's linked window this frame (windowLinks.ts), null while none is. */
  readonly throughWindow: { readonly room: string; readonly neighbour: string } | null;
  /** How many furniture instances the drawn windows' neighbours stand, summed over the views. */
  readonly throughFurniture: number;
  /** How many of the player's trees the drawn windows' neighbours stand, summed over the views. */
  readonly throughTrees: number;
  /** How many of the drawn windows' neighbours have the garden's rock laid in the lawn. */
  readonly throughRocks: number;
  /** The greenhouse's inside seen from the back garden: whether it is drawn this frame, and how many of the player's trees stand in it. */
  readonly greenhouseInside: { readonly drawn: boolean; readonly trees: number };
  /** Every linked window drawn this frame, in the room's link order. */
  readonly throughWindows: readonly {
    readonly room: string;
    readonly neighbour: string;
    readonly opening: string;
  }[];
}

/** What the test hook reads of the shadow map. */
export interface ShadowMapState {
  /** True while the frustum is the one fitted to the room, not refitted to the casters each frame. */
  readonly fixed: boolean;
  readonly size: number;
  readonly bias: number;
  readonly normalBias: number;
  /** The orthographic window and depth range now in use: left, right, bottom, top, minZ, maxZ, metres. */
  readonly window: readonly [number, number, number, number, number, number];
}

const SHADOW_MAP_SIZE = 2048;
/** Babylon's depth bias and the metres a receiver's lookup moves along its normal: enough that a lit floor is not its own shadow, too little to lift a shadow off its caster's foot. */
const SHADOW_BIAS = 0.0005;
const SHADOW_NORMAL_BIAS = 0.02;
/** The frustum always reaches this high, metres, so a tree taller than the room's walls still casts. */
const SHADOW_CEILING = 4;
/** Anisotropic samples for the art on walls and floor, which the camera sees at a grazing angle. */
const ANISOTROPY = 4;
/** Polygon offset of the Inked art's materials, negative toward the camera. */
const ART_DEPTH_OFFSET = -2;
/** Polygon offset of a flat pack model's material (a rug): twice the art's, so it wins over the floor's Inked tiles it lies on. */
const FLAT_PACK_DEPTH_OFFSET = 2 * ART_DEPTH_OFFSET;
/** A pack material's key: an atlas's own material, or the depth-offset one its flat models share. */
type PackMaterialName = PackAtlas | `${PackAtlas}Flat`;

/** How long the player's feet must have stayed put before a room is built ahead, ms: a walk's frames are not all steps, so one frame at rest does not say the player stopped. */
const STILL_BEFORE_AHEAD_MS = 200;

/** A standing tree: the node at its feet, the meshes parented to it and the key they were built for (`treeKey`). */
interface Planted {
  readonly root: TransformNode;
  parts: Mesh[];
  key: string;
}

/** The adapter from the viewer's mesh arrays to Babylon: a mesh of `data` under `parent`. */
function meshOf(
  name: string,
  data: WorldMeshData,
  parent: TransformNode,
  material: StandardMaterial,
): Mesh {
  const mesh = new Mesh(name, parent.getScene());
  const vertices = new VertexData();
  vertices.positions = data.positions;
  vertices.normals = data.normals;
  vertices.colors = data.colors;
  vertices.indices = data.indices;
  vertices.applyToMesh(mesh);
  mesh.material = material;
  mesh.parent = parent;
  mesh.isPickable = false;
  return mesh;
}

/** The floor's tile mesh with the texture and material only it uses, disposed together. */
interface FloorArt {
  readonly mesh: Mesh;
  readonly material: StandardMaterial;
  readonly sheet: string;
}

/** One sheet's wall meshes, one per wall piece, and the material and texture they share. */
interface WallArt {
  readonly meshes: readonly Mesh[];
  readonly material: StandardMaterial;
}

/** A room's set waiting on a sheet's texture: what to do when it has loaded, and when it has failed. */
interface Waiter {
  readonly laid: (texture: Texture) => void;
  readonly failed: () => void;
}

/** A sheet's texture, shared by every room that wears it, and the sets waiting for it to load. */
interface SheetTexture {
  readonly texture: Texture;
  loaded: boolean;
  readonly waiting: Waiter[];
}

/**
 * One room's built meshes, parented to `root` so hiding the root hides them
 * all: the boxes of its plan, its details, floor tiles and wall art (which
 * lie in once their sheets have loaded), and the materials only they use.
 */
interface RoomSet {
  /** What the room was built from (`roomSignature`); a room that no longer matches is built again. */
  readonly signature: string;
  readonly root: TransformNode;
  readonly plan: RoomPlan3d;
  readonly pieces: Map<string, Piece>;
  /** The meshes that cast a shadow, which come off the shadow map's list with the set: the details standing on the floor. */
  readonly casters: Mesh[];
  detailCounts: Readonly<Record<string, number>>;
  /** The room's modelled pieces by kind (`furnitureByKind`), as the set was built. */
  readonly stock: ReadonlyMap<FurnitureKind, readonly FurniturePiece[]>;
  /**
   * One mesh per kind in `stock`, a copy of the kind's model geometry on its material, thin-instanced
   * at the room's pieces, so a window onto the room shows its furniture. They are hidden while the
   * set is the room shown, whose furniture `furnish` stands.
   */
  furniture: { readonly mesh: Mesh; readonly matrices: Float32Array }[];
  floorArt: FloorArt | undefined;
  /** The walls' textured meshes and material, by sheet key. */
  readonly wallArt: Map<string, WallArt>;
  /** The greenhouse's glass view: the pane masks and the stand-in of the garden; undefined in any other room. */
  glass: GlassParts | undefined;
  /** The bedroom's window view: a mask on the window's opening and the side yard's stand-in (sideYard.ts); undefined in any other room. Always on. */
  yard: GlassParts | undefined;
  /** True once the set was disposed, so a texture that loads after it is not laid on it. */
  disposed: boolean;
  /** Sheets whose art is yet to be laid (or to fail); the set is dressed at 0. */
  pending: number;
  /** When the frame that built the set began, ms, and the change that frame logged. */
  readonly started: number;
  change: RoomChange | undefined;
  laidAt: number | undefined;
}

/** One linked window drawing a neighbour: the view, the neighbour's set, the node that places it, the root drawn (the set's own, or a copy of it) and the planes that clip it. */
interface Through {
  readonly view: WindowView;
  readonly set: RoomSet;
  readonly node: TransformNode;
  readonly root: TransformNode;
  /** True when `root` is a copy of the set's, made when the set had `meshes` meshes. */
  readonly copy: boolean;
  readonly meshes: number;
  readonly planes: Plane[];
  /** Where the neighbour's trees stand, in the neighbour's frame at the view's offset, apart from the set's root. */
  readonly holder: TransformNode;
  readonly trees: Map<number, Planted>;
  /** The garden's rock in `holder`, while the neighbour seen is the garden with its rock still in the lawn. */
  rock: Planted | undefined;
}

/** The greenhouse's set drawn inside the back garden's greenhouse glass (greenhouseView.ts): the set's own root under a node at the view's offset, clipped to the view's box. */
interface Inside {
  readonly shape: GreenhouseInside;
  readonly set: RoomSet;
  readonly node: TransformNode;
  readonly planes: Plane[];
  /** Where the greenhouse's trees stand, apart from the set's root. */
  readonly holder: TransformNode;
  readonly trees: Map<number, Planted>;
}

/** A stand-in mesh's colours before the outdoor light: its vertex colours as built, the range of them that is sky slabs, and the tint (quantised) laid on it now. */
interface StandInColours {
  readonly base: Float32Array;
  readonly skyFrom: number;
  readonly skyTo: number;
  tint: string;
}

/** The meshes of the greenhouse's glass view: one mask per wall piece, hung from it, and the garden's stand-in. */
interface GlassParts {
  readonly masks: readonly Mesh[];
  readonly standIn: Mesh;
}

/**
 * The rendering groups of the glass view, drawn in this order, none clearing the depth or the stencil of
 * the one before: group 0 is the room (the glass walls leave it), `MASK_GROUP` writes the stencil where
 * the glass is in front of what the room drew, `STAND_IN_GROUP` draws the garden where the stencil is
 * set, and `PANE_GROUP` draws the glass walls, translucent, over it.
 */
const MASK_GROUP = 1;
const STAND_IN_GROUP = 2;
const PANE_GROUP = 3;
/** The stencil value the glass writes and the stand-in tests for. */
const GLASS_STENCIL = 1;

/** Stands every piece of `set` at full height with the details hung from it, undoing the camera's cut. */
function standAll(set: RoomSet): void {
  for (const piece of set.pieces.values()) {
    piece.mesh.setEnabled(true);
    piece.mesh.scaling.y = 1;
    piece.mesh.position.y = (piece.z0 + piece.z1) / 2;
    for (const child of piece.mesh.getChildMeshes(true)) {
      if (child.name.startsWith('details.')) child.setEnabled(true);
    }
  }
}

/**
 * Draws `mesh`, a clone, once at each of `matrices` (16 floats an instance), its bounds taken from
 * where they put it. Babylon keeps a mesh's thin-instance buffers on its geometry, which a clone
 * shares with its source, so the clone is given a geometry of its own first: otherwise its
 * instances would replace the source's, and the source's furniture would stand where the clone's does.
 */
function placeInstances(mesh: Mesh, matrices: Float32Array): void {
  mesh.makeGeometryUnique();
  mesh.thinInstanceSetBuffer('matrix', matrices, 16, true);
  mesh.thinInstanceRefreshBoundingInfo(true);
}

/** A furniture kind's model, one mesh drawn once per piece standing: the pieces' keys it was last set for, and how many. */
interface Instanced {
  /** The kind's source mesh: its plain box until a pack kind's model has loaded, then the model. */
  mesh: Mesh;
  key: string;
  count: number;
  /** The pieces' matrices as last set, so the model that replaces a box takes them over. */
  matrices: Float32Array;
}

/** The Babylon colour of a 0xRRGGBB number. */
function washHex(hex: number): Color3 {
  return Color3.FromHexString(`#${hex.toString(16).padStart(6, '0')}`);
}

/** A pane of glass: its light blue-green tint and how opaque it is. */
const GLASS_TINT = 0xbcdcd8;
const GLASS_ALPHA = 0.4;

/** The furniture kinds that are lamps, each on a material of its own whose emissive lights its shade, and how much of the lamp's glow colour that emissive takes. */
const LAMP_KINDS: ReadonlySet<FurnitureKind> = new Set(['floor_lamp', 'reading_lamp']);
const SHADE_EMISSIVE = 0.6;

/** The Babylon colour of a palette wash. */
function washColour(wash: WashKey): Color3 {
  return washHex(PALETTE[wash]);
}

/** The Babylon colour of a model part: an object-palette colour for furniture, a wash for details. */
function partColour(part: ModelPart | FurniturePart): Color3 {
  return 'object' in part ? washHex(OBJECTS[part.object]) : washColour(part.wash);
}

/**
 * The matrix that stands a piece's model on its footprint: the model's nominal
 * size scaled to the piece's (Babylon's x, y and z are the plan's east-west,
 * up and north-south), turned about the vertical, its feet at the floor.
 */
function instanceMatrix(piece: FurniturePiece): Matrix {
  const { size } = FURNITURE_MODELS[piece.kind];
  const feet = toBabylon({ x: piece.x, y: piece.y, z: 0 });
  return Matrix.Compose(
    new Vector3(piece.w / size.w, piece.h / size.h, piece.d / size.d),
    Quaternion.RotationAxis(Vector3.Up(), piece.rotation),
    new Vector3(feet.x, feet.y, feet.z),
  );
}

/** A room piece's mesh and the heights its full box spans, in Babylon's y. */
interface Piece {
  readonly mesh: Mesh;
  readonly z0: number;
  readonly z1: number;
}

/** The middle of a piece's full box in the plan's frame: what art and details hung from it are positioned against, whether or not the camera's cut has lowered it. */
function centreOf(piece: Piece): Vec3 {
  const { x, z } = piece.mesh.position;
  return { x, y: -z, z: (piece.z0 + piece.z1) / 2 };
}

/** Decodes the body's atlas image to RGBA bytes (same-origin, so no blob: or data: URL is made). */
async function readAtlas(url: string): Promise<ImageData> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${String(response.status)}`);
  const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' });
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no 2D canvas to decode the body atlas');
  context.drawImage(image, 0, 0);
  image.close();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly shadows: ShadowGenerator;
  private readonly sun: DirectionalLight;
  /** The node at the player's feet, turned to its facing; the body hangs from it once loaded. */
  private readonly player: TransformNode;
  /** The loaded body: its meshes, its bones' nodes by name and the player's clips. */
  private body:
    | {
        readonly meshes: readonly AbstractMesh[];
        readonly nodes: ReadonlyMap<string, TransformNode>;
        readonly clips: PlayerClips;
        /** The body root and the scaling the glTF loader gave it to turn the file's frame; `sizeBody` multiplies that by `bodyScale`, which holds `AVATAR_SCALE`. */
        readonly root: AbstractMesh;
        readonly rootScaling: Vector3;
      }
    | undefined;
  /** True once `dispose` ran, so a body that loads after it is let go. */
  private disposed = false;
  /** The plan heading the player faces; a new session faces away from the default camera, north. */
  private facing = -Math.PI / 2;
  /** Where the player stood last frame, plan metres. */
  private lastFeet: { x: number; y: number } | undefined;
  /** What the pose carries from frame to frame: speed, gait blend, carry, clocks and the one-shot (character.ts). */
  private motion: Motion = AT_REST;
  /** True while the player carries a tree, which the scene sets each frame. */
  private carrying = false;
  /** The seat the last sit was at: the body is drawn there while the motion's one-shot is a sit. */
  private seat: Seat | undefined;
  /** True when the browser asks for reduced motion: the idle and carry clips then hold their first pose, so a player at rest is still. */
  private readonly stillIdle = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Seconds the sleep lies still; a `?lieSeconds=` in the page's address stretches it, so a test can capture the pose. */
  private readonly lieSeconds = parseLieSeconds(window.location.search);
  private room: Room['key'] | undefined;
  private roomChanges: RoomChange[] = [];
  private aheadBuilds: AheadBuild[] = [];
  /** Each room's built set, kept for the renderer's life; only `shown`'s is enabled. */
  private readonly sets = new Map<Room['key'], RoomSet>();
  private shown: RoomSet | undefined;
  /** The rooms behind the shown room's doors still to be built ahead, in the order of its props; one is built a frame once the shown room is dressed and the player has stood still a moment. */
  private ahead: RoomKey[] = [];
  /** Every sheet's texture, by URL: loaded once and shared by the rooms that use it. */
  private readonly sheets = new Map<string, SheetTexture>();
  /** The session's one cache of painted rasters, and the texture each became (once, by paint key). */
  private readonly paints = new PaintCache();
  private readonly painting = new Map<string, RawTexture>();
  private paintMs = 0;
  /** The invisible boxes taps pick props by, each under its prop's key. */
  private hotspots = new Map<AbstractMesh, string>();
  /** The prop keys the hotspots were made for, so a placed item's spots add or drop theirs. */
  private hotspotKey = '';
  /** Each furniture kind's one source mesh, made when a room first needs it and kept; hidden while the room shown has none. */
  private readonly models = new Map<FurnitureKind, Mesh>();
  /** The pack kinds whose model has replaced their box, each pack atlas's one decoded image (once asked for) and its one material (once a model has arrived). */
  private readonly packed = new Set<PackKind>();
  private readonly packAtlases = new Map<PackAtlas, Promise<ImageData>>();
  private readonly packMaterials = new Map<PackMaterialName, StandardMaterial>();
  /** The lamp kinds' own materials (`LAMP_KINDS`), made with the kind's first model. */
  private readonly shadeMaterials = new Map<FurnitureKind, StandardMaterial>();
  /** The furniture models in use in the room shown, by kind. */
  private readonly instanced = new Map<FurnitureKind, Instanced>();
  private cut: string[] = [];
  /**
   * The shown room's linked windows (windowLinks.ts), and the neighbours drawn
   * through them (`through`, one per window once its neighbour is built). Each
   * is placed under its own node by its link's offset and clipped by its own
   * planes. The first window to a neighbour draws the neighbour's real set; each
   * further window draws a copy of it that shares its geometry and materials.
   * Each of those meshes sets the scene's clip planes just for its own draw, so
   * the shared materials of the room shown stay unclipped.
   */
  private views: WindowView[] = [];
  private readonly through = new Map<WindowView, Through>();
  private readonly clipped = new WeakMap<AbstractMesh, Through | Inside>();
  /** The polygon offsets laid on materials for a view's draws (`clip`), each lifted after its draw and all once a frame. */
  private readonly depthOffsets = new DepthOffsets();
  /**
   * The greenhouse's inside, up while the garden is shown and the greenhouse's set is built: the set's real
   * root is drawn in the garden's greenhouse, clipped to its box, with the set's own glass walls left out (the
   * garden's glass is the one drawn). The set's garden stand-in is hidden while it
   * is up (the real glass is the garden's own); its standing details stay shown and cast into the garden's
   * shadow map, as in a window's view. `unlinkInside` puts the stand-in back.
   */
  private inside: Inside | undefined;
  /** The camera's view-projection and frustum planes, rewritten each frame to test whether a linked window is on screen. */
  private readonly viewProjection = new Matrix();
  private readonly frustumPlanes = Frustum.GetPlanes(Matrix.Identity());
  /** The weather's one plane, its particles' matrices and colours, and the particle array they were sized for. */
  private weatherMesh: Mesh | undefined;
  private weatherMatrices = new Float32Array(0);
  private weatherColours = new Float32Array(0);
  private weatherParts: readonly unknown[] | undefined;
  private weatherKind: string | null = null;
  /** The trees standing in the room, by tree id. */
  private readonly trees = new Map<number, Planted>();
  /** The mats on the room's empty display spots, by spot key. */
  private readonly mats = new Map<string, Mesh>();
  /** The garden's rock lying in the lawn, while the room shown has it. */
  private rock: Planted | undefined;
  /** The placement ghost's one quad and its material, made when first wanted and only moved, scaled and tinted after. */
  private ghostMesh: Mesh | undefined;
  private ghostMaterial: StandardMaterial | undefined;
  private ghostShown: GhostRect | undefined;
  /** The one material of every tree part and furniture model: white, so the vertex colours the builders give are what shows. */
  private readonly colourMaterial: StandardMaterial;
  /** The material of every pane of glass: a light blue-green, translucent. */
  private readonly glassMaterial: StandardMaterial;
  /** The glazing bars' material: the ink of the silhouettes, unlit, drawn from both sides. */
  private readonly barMaterial: StandardMaterial;
  /** Writes the stencil and nothing else, on the glass walls' shape. */
  private readonly maskMaterial: StandardMaterial;
  /** Draws the garden's stand-in only where the glass has written the stencil. */
  private readonly standInMaterial: StandardMaterial;
  /** The stand-ins' colours: each mesh's base vertex colours and which of its vertices are sky. */
  private readonly standInColours = new WeakMap<Mesh, StandInColours>();
  /** The day clock's seconds and the season, which the stand-ins' outdoor tint follows. */
  private timeOfDayS = 300;
  private season: Season = 'spring';
  /** The outdoor tint last laid on the stand-ins, quantised, as the test hook reads it. */
  private tintShown: { readonly sky: number; readonly light: number } | undefined;
  /** The light every look material reads, changed in place by `applyLight`; `toLight` is toward the sun in Babylon's frame, the direction the ramp reads N.L against. */
  private readonly lightState: LightState;
  /** The light last applied and its quantised key, which the test hook reads. */
  private lightApplied: { readonly key: string; readonly light: RoomLight };
  /** The ink outline's width in metres: the look's outline width in px at the default camera radius on the canvas as it is sized. */
  private outlineWidth = 0;
  /** What the camera looks at, eased toward the player's middle. */
  private readonly focus = Vector3.Zero();
  private materials = new Map<WashKey, StandardMaterial>();
  private size = '';
  /** When the last frame was drawn, ms; the scene is rendered by hand, so the engine keeps no delta of its own. */
  private lastFrame = performance.now();
  /** When the player's feet last moved, or the room last changed, ms. */
  private movedAt = performance.now();
  /** The benchmark run in progress or last finished, and the draw-call counter it reads while it runs. */
  private bench: Bench | undefined;
  private instrumentation: SceneInstrumentation | undefined;

  /** Lays a canvas for the engine under `host`, the game's own, which it then rides above; outside `#game`, whose canvas the tests find. If the engine or the scene throws, the canvas is taken down again before the error goes on. */
  constructor(private readonly host: HTMLCanvasElement) {
    this.canvas = document.createElement('canvas');
    Object.assign(this.canvas.style, { position: 'fixed', zIndex: '0', pointerEvents: 'none' });
    document.body.prepend(this.canvas);
    Object.assign(host.style, { position: 'relative', zIndex: '1' });

    try {
      this.engine = new Engine(this.canvas, true, { adaptToDeviceRatio: true, stencil: true });
      this.scene = new Scene(this.engine);
      this.scene.clearColor = Color4.FromColor3(SURROUND, 1);
      const processing = this.scene.imageProcessingConfiguration;
      processing.isEnabled = true;
      processing.contrast = LOOK.contrast;
      // `applyLight` keeps the sun, the shadows' darkness, the exposure and the look's uniforms to the
      // room shown; the first light is the indoor one, the look's own.
      const light = roomLight('shed', 0, 'spring');
      processing.exposure = light.exposure;
      this.lightApplied = { key: lightKey(light), light };
      this.lightState = {
        toLight: light.toLight,
        sun: light.sun,
        sky: light.sky,
        ground: light.ground,
        lamps: light.lamps,
      };
      const sun = new DirectionalLight(
        'sun',
        new Vector3(-light.toLight.x, -light.toLight.y, -light.toLight.z),
        this.scene,
      );
      this.sun = sun;
      // One room at a time is a few metres across and the camera always sees all of it, so a single
      // shadow map covers it at a fine texel size; cascades would only split that map for no gain.
      // The frustum is fitted to the room once (`fitShadows`), not to the casters each frame, so the
      // map's texels never slide as the player moves; the biases keep a lit floor from shadowing itself.
      sun.autoUpdateExtends = false;
      sun.shadowOrthoScale = 0;
      this.shadows = new ShadowGenerator(SHADOW_MAP_SIZE, sun);
      this.shadows.usePercentageCloserFiltering = true;
      this.shadows.bias = SHADOW_BIAS;
      this.shadows.normalBias = SHADOW_NORMAL_BIAS;
      this.shadows.darkness = light.shadowDarkness;
      this.camera = new ArcRotateCamera(
        'camera',
        cameraRig.alpha,
        cameraRig.beta,
        cameraRig.radius,
        Vector3.Zero(),
        this.scene,
      );
      this.colourMaterial = new StandardMaterial('colours', this.scene);
      this.colourMaterial.specularColor = Color3.Black();
      lookLit(this.colourMaterial, this.lightState);
      this.glassMaterial = new StandardMaterial('glass', this.scene);
      this.glassMaterial.diffuseColor = washHex(GLASS_TINT);
      this.glassMaterial.specularColor = Color3.Black();
      this.glassMaterial.alpha = GLASS_ALPHA;
      // Glass never hides what lies behind it from the depth test: the stand-in is drawn after the room.
      this.glassMaterial.disableDepthWrite = true;
      lookLit(this.glassMaterial, this.lightState);
      this.barMaterial = new StandardMaterial('glazing.bars', this.scene);
      this.barMaterial.disableLighting = true;
      this.barMaterial.emissiveColor = new Color3(...unitRgb(LOOK.ink));
      this.barMaterial.backFaceCulling = false;
      this.maskMaterial = new StandardMaterial('glass.mask', this.scene);
      this.maskMaterial.disableColorWrite = true;
      this.maskMaterial.disableDepthWrite = true;
      this.maskMaterial.backFaceCulling = false;
      this.maskMaterial.stencil.enabled = true;
      this.maskMaterial.stencil.func = Constants.ALWAYS;
      this.maskMaterial.stencil.funcRef = GLASS_STENCIL;
      this.maskMaterial.stencil.opStencilDepthPass = Constants.REPLACE;
      this.standInMaterial = new StandardMaterial('glass.standIn', this.scene);
      this.standInMaterial.specularColor = Color3.Black();
      lookLit(this.standInMaterial, this.lightState);
      this.standInMaterial.stencil.enabled = true;
      this.standInMaterial.stencil.func = Constants.EQUAL;
      this.standInMaterial.stencil.funcRef = GLASS_STENCIL;
      for (const group of [MASK_GROUP, STAND_IN_GROUP, PANE_GROUP]) {
        this.scene.setRenderingAutoClearDepthStencil(group, false, false, false);
      }
      this.player = new TransformNode('player', this.scene);
      this.loadBody().catch((error: unknown) => {
        console.error('The player body did not load', error);
      });
      for (const room of Object.values(ROOMS)) {
        const floor = paintedFloor(room);
        if (floor) this.surfaceTexture(floor);
        else this.sheetTexture(floorTiles(room).sheet);
        if (paintedWalls(room)) this.surfaceTexture('wallpaper');
        for (const sheet of inkedWallSheets(room)) this.sheetTexture(sheet);
      }
    } catch (error) {
      this.canvas.remove();
      throw error;
    }
  }

  /**
   * Loads the player's body (`BODY_FILES`, bodyFiles.ts) and hangs it from
   * the player's node, scaled to `CHARACTER_HEIGHT`; until it arrives the
   * player's place is empty and the world draws on. The glTF loader turns the
   * file's right-handed frame under its `__root__`, which keeps the model's
   * front on +z. The clips are read from their file as plain keys
   * (`readClips`), never played by Babylon, so they run on the game's clock.
   */
  private async loadBody(): Promise<void> {
    const [container, clips, atlas] = await Promise.all([
      LoadAssetContainerAsync(BODY_FILES.body, this.scene, {
        pluginOptions: { gltf: { skipMaterials: true } },
      }),
      fetch(BODY_FILES.clips).then(async (response) => {
        if (!response.ok) throw new Error(`${BODY_FILES.clips}: ${String(response.status)}`);
        return readClips(readGlb(await response.arrayBuffer()));
      }),
      readAtlas(BODY_FILES.texture),
    ]);
    const played = CLIP_NAMES.map((name) => [name, clips.get(PLAYER_CLIPS[name])] as const);
    const root = container.meshes.find((mesh) => mesh.name === '__root__');
    if (this.disposed || played.some(([, clip]) => !clip) || !root) {
      container.dispose();
      if (this.disposed) return;
      throw new Error('the player body file has no root or its clips are missing');
    }
    container.addAllToScene();
    root.parent = this.player;
    const rootScaling = root.scaling.clone();
    dressAtlas(atlas.data, atlas.width, atlas.height);
    const material = this.atlasMaterial('player', atlas);
    const meshes = container.meshes.filter((mesh) => mesh.getTotalVertices() > 0);
    for (const mesh of meshes) {
      mesh.material = material;
      mesh.isPickable = false;
      // The bounds are the bind pose's; a swinging limb must not be culled with them.
      mesh.alwaysSelectAsActiveMesh = true;
      this.shadows.addShadowCaster(mesh);
    }
    const nodes = new Map(container.transformNodes.map((node) => [node.name, node]));
    this.body = {
      meshes,
      nodes,
      clips: Object.fromEntries(played) as PlayerClips,
      root,
      rootScaling,
    };
    this.sizeBody();
  }

  /** Whether the player carries a tree: the body's upper body holds it from the next frame on. */
  setCarrying(carrying: boolean): void {
    this.carrying = carrying;
  }

  /**
   * Starts a one-shot (an Interact, a pick-up, a sleep) on the body's game
   * clock, from now; it replaces one under way. Nothing before the body loads.
   */
  play(kind: OneShotKind): void {
    if (!this.body) return;
    this.motion = { ...this.motion, shot: startOver(this.motion.shot, kind, this.lieSeconds) };
  }

  /** Sits the body at `seat` from now, on the game clock; it replaces a one-shot under way. Nothing before the body loads. */
  sit(seat: Seat): void {
    if (!this.body) return;
    this.seat = seat;
    this.play('sit');
  }

  /**
   * Wakes the body in the bed from now: it lies on the mattress holding `Lie_Idle`, then stands up
   * to the floor beside it, `facing` the way it stands (a plan heading). It replaces a one-shot under
   * way and starts past the pose's fade-in, so it is lying from its first frame. Nothing before the
   * body loads.
   */
  wakeInBed(facing: number): void {
    if (!this.body) return;
    this.facing = facing;
    this.seat = undefined;
    this.motion = {
      ...this.motion,
      shot: { ...startShot('wake', this.lieSeconds), elapsed: FADE_SECONDS },
    };
  }

  /** Ends a sit under way: the body stands up from the seat once its sit-down has finished. */
  standUp(): void {
    if (this.motion.shot) this.motion = { ...this.motion, shot: release(this.motion.shot) };
  }

  /** The seat the body is at, from the start of its sit to the end of its stand-up; null otherwise. */
  seated(): SeatKey | null {
    return this.motion.shot?.kind === 'sit' ? (this.seat?.key ?? null) : null;
  }

  /** True once the player's body has loaded. */
  hasBody(): boolean {
    return this.body !== undefined;
  }

  /** True while the body is sat and has not been told to stand: the sit's release (`standUp`) is still to come. */
  standable(): boolean {
    return this.seated() !== null && !released(this.motion.shot);
  }

  /** The clip of the one-shot under way, if any. */
  private shotClip(): string | null {
    const shot = this.body && this.motion.shot && shotAt(this.motion.shot, this.body.clips);
    return shot ? shot.clip : null;
  }

  /** The metres a unit of the body's model is drawn as: its full-size scale times `AVATAR_SCALE`. */
  private bodyScale(): number {
    return BODY_SCALE * AVATAR_SCALE;
  }

  /** Scales the body and its ink outline to `AVATAR_SCALE`, the outline staying the same width on screen. */
  private sizeBody(): void {
    if (!this.body) return;
    const scale = this.bodyScale();
    this.body.root.scaling.copyFrom(this.body.rootScaling).scaleInPlace(scale);
    for (const mesh of this.body.meshes) this.ink(mesh, scale);
  }

  /** Starts a benchmark run in the room shown (src/world3d/bench.ts), dropping any earlier one. */
  startBench(): void {
    this.instrumentation?.dispose();
    this.instrumentation = new SceneInstrumentation(this.scene);
    this.bench = new Bench();
  }

  /** Shows the placement ghost on the floor at `rect` (room px; green when `ok`, else red), or hides it when undefined. */
  setGhost(rect: GhostRect | undefined): void {
    const shown = this.ghostShown;
    if (
      shown === rect ||
      (rect !== undefined &&
        shown?.x === rect.x &&
        shown.y === rect.y &&
        shown.w === rect.w &&
        shown.h === rect.h &&
        shown.ok === rect.ok)
    ) {
      return;
    }
    this.ghostShown = rect;
    if (!rect) {
      this.ghostMesh?.setEnabled(false);
      return;
    }
    if (!this.ghostMesh || !this.ghostMaterial) {
      const material = new StandardMaterial('ghost', this.scene);
      material.disableLighting = true;
      material.specularColor = Color3.Black();
      const mesh = CreateGround('ghost', { width: 1, height: 1 }, this.scene);
      mesh.material = material;
      mesh.isPickable = false;
      this.ghostMaterial = material;
      this.ghostMesh = mesh;
    }
    const quad = ghostQuad(rect);
    this.ghostMaterial.emissiveColor = new Color3(...colourRgb(quad.colour));
    this.ghostMaterial.alpha = quad.alpha;
    const at = toBabylon(quad);
    this.ghostMesh.position.set(at.x, at.y, at.z);
    this.ghostMesh.scaling.set(quad.w, 1, quad.d);
    this.ghostMesh.setEnabled(true);
  }

  /** The ghost drawn now, or undefined. */
  ghost(): GhostRect | undefined {
    return this.ghostShown;
  }

  /** The benchmark's state for the test hook: running now, and its result once in. */
  benchState(): { running: boolean; result: BenchResult | null } {
    return { running: this.bench?.running ?? false, result: this.bench?.result ?? null };
  }

  /** The room shown and every enabled mesh in the scene: the room's own, the player's and the standing furniture's, not those of the rooms kept hidden. */
  snapshot(): RendererSnapshot | undefined {
    if (this.room === undefined) return undefined;
    const { alpha, beta, radius } = this.camera;
    const drawn = this.views
      .filter((view) => this.through.get(view)?.root.isEnabled(false) === true)
      .map(({ room, neighbour, opening }) => ({ room, neighbour, opening }));
    const throughTrees = [...this.through.values()]
      .filter(({ holder }) => holder.isEnabled(false))
      .reduce((sum, { trees }) => sum + trees.size, 0);
    const throughRocks = [...this.through.values()].filter(
      ({ holder, rock }) => holder.isEnabled(false) && rock !== undefined,
    ).length;
    const throughFurniture = [...this.through.values()]
      .filter(({ root }) => root.isEnabled(false))
      .flatMap(({ root }) => root.getChildMeshes(false))
      .reduce((sum, mesh) => sum + (mesh instanceof Mesh ? mesh.thinInstanceCount : 0), 0);
    const { inside } = this;
    const greenhouse = {
      drawn: inside?.set.root.isEnabled(false) === true,
      trees: inside?.holder.isEnabled(false) === true ? inside.trees.size : 0,
    };
    return {
      room: this.room,
      meshes: this.scene.meshes.filter((mesh) => mesh.isEnabled()).length,
      trees: this.trees.size,
      spotMats: this.mats.size,
      gardenRock: this.rock !== undefined,
      instances: Object.fromEntries([...this.instanced].map(([kind, { count }]) => [kind, count])),
      packed: [...this.packed].sort(),
      camera: { alpha, beta, radius },
      cut: this.cut,
      facing: this.facing,
      model: 'character',
      bodyLoaded: this.body !== undefined,
      clips: this.motion.weights,
      carry: this.motion.carry,
      shot: this.shotClip(),
      seated: this.seated(),
      shadows: (this.shadows.getShadowMap()?.renderList?.length ?? 0) > 0,
      shadowMap: this.shadowMapState(),
      artDepthOffset: this.shown?.floorArt?.material.zOffset ?? 0,
      inked: true,
      floorSheet: this.shown?.floorArt?.sheet ?? null,
      wallSheets: [...(this.shown?.wallArt.keys() ?? [])].sort(),
      painted: this.paints.painted,
      paintMs: this.paintMs,
      details: this.shown?.detailCounts ?? {},
      weather: this.weatherKind,
      hotspots: this.hotspotPoints()
        .filter(inFront)
        .map(({ id, x, y, w, h }) => ({ id, x, y, w, h })),
      built: [...this.sets.keys()].sort(),
      roomChanges: this.roomChanges,
      aheadBuilds: this.aheadBuilds,
      aheadPending: this.ahead.length,
      bench: this.benchState(),
      glassView: this.glassViewState(),
      windowStandIn: this.windowStandInState(),
      throughWindow: drawn[0] ? { room: drawn[0].room, neighbour: drawn[0].neighbour } : null,
      throughWindows: drawn,
      throughFurniture,
      throughTrees,
      throughRocks,
      greenhouseInside: greenhouse,
    };
  }

  private shadowMapState(): ShadowMapState {
    const { sun } = this;
    return {
      fixed: !sun.autoUpdateExtends,
      size: SHADOW_MAP_SIZE,
      bias: this.shadows.bias,
      normalBias: this.shadows.normalBias,
      window: [
        sun.orthoLeft,
        sun.orthoRight,
        sun.orthoBottom,
        sun.orthoTop,
        sun.shadowMinZ,
        sun.shadowMaxZ,
      ],
    };
  }

  /** Fits the sun's frustum to `plan`'s boxes, and to a tree's height, once, as the room is built. */
  private fitShadows(plan: RoomPlan3d): void {
    const boxes = [...plan.floor, ...plan.walls, ...plan.furniture];
    const frustum = shadowFrustum(
      {
        min: {
          x: Math.min(...boxes.map((b) => b.x0)),
          y: Math.min(...boxes.map((b) => b.z0)),
          z: -Math.max(...boxes.map((b) => b.y1)),
        },
        max: {
          x: Math.max(...boxes.map((b) => b.x1)),
          y: Math.max(SHADOW_CEILING, ...boxes.map((b) => b.z1)),
          z: -Math.min(...boxes.map((b) => b.y0)),
        },
      },
      {
        x: -this.lightState.toLight.x,
        y: -this.lightState.toLight.y,
        z: -this.lightState.toLight.z,
      },
    );
    const { sun } = this;
    sun.position.set(frustum.position.x, frustum.position.y, frustum.position.z);
    sun.orthoLeft = frustum.left;
    sun.orthoRight = frustum.right;
    sun.orthoBottom = frustum.bottom;
    sun.orthoTop = frustum.top;
    sun.shadowMinZ = frustum.minZ;
    sun.shadowMaxZ = frustum.maxZ;
    sun.forceProjectionMatrixCompute();
  }

  /** The screen point of each hotspot's middle and the size of the rectangle its box covers, in game px. */
  private hotspotPoints(): (ScreenSpot & { readonly w: number; readonly h: number })[] {
    const width = this.engine.getRenderWidth();
    const height = this.engine.getRenderHeight();
    const view = this.camera.viewport.toGlobal(width, height);
    const transform = this.scene.getTransformMatrix();
    return [...this.hotspots].map(([mesh, id]) => {
      const to = (point: Vector3): Vector3 =>
        Vector3.Project(point, Matrix.IdentityReadOnly, transform, view);
      const at = to(mesh.position);
      const corners = mesh.getBoundingInfo().boundingBox.vectorsWorld.map(to);
      const xs = corners.map((c) => c.x);
      const ys = corners.map((c) => c.y);
      return {
        id,
        x: (at.x / width) * GAME_WIDTH,
        y: (at.y / height) * GAME_HEIGHT,
        z: at.z,
        w: ((Math.max(...xs) - Math.min(...xs)) / width) * GAME_WIDTH,
        h: ((Math.max(...ys) - Math.min(...ys)) / height) * GAME_HEIGHT,
      };
    });
  }

  /**
   * What a tap at (`u`, `v`), fractions of the game canvas, lands on: a prop
   * (the one whose hotspot box the tap hits, or the nearest whose middle is
   * within `radius` game px of it), else the floor. `scene.pick` takes CSS px
   * of the canvas, which lies exactly over the game's.
   */
  pick(u: number, v: number, radius = 0): Picked | undefined {
    const x = u * this.canvas.clientWidth;
    const y = v * this.canvas.clientHeight;
    const prop = this.scene.pick(x, y, (mesh) => this.hotspots.has(mesh));
    const direct = prop.pickedMesh ? this.hotspots.get(prop.pickedMesh) : undefined;
    const hotspot = nearestSpot(
      { x: u * GAME_WIDTH, y: v * GAME_HEIGHT },
      this.hotspotPoints(),
      radius,
      direct,
    );
    if (hotspot !== undefined) return { hotspot };
    const floor = this.shown?.pieces.get('floor')?.mesh;
    const ground = this.scene.pick(x, y, (mesh) => mesh === floor);
    return ground.pickedPoint ? { floor: roomPx(ground.pickedPoint) } : undefined;
  }

  /** Where the player's feet are, in plan metres. */
  playerAt(): { x: number; y: number; z: number } {
    const { x, y, z } = this.player.position;
    return { x, y: -z, z: y };
  }

  /**
   * Draws one frame of `room` with the player at `px` (room px) and `trees`
   * standing, showing the room's kept meshes (built the first time, or when
   * the room's data changed) if the room changed and rebuilding a tree's only
   * when its key did. A change of room is logged with the time it took, and
   * queues the rooms behind its doors, which later frames build hidden, one a
   * frame, from `roomOf`'s live data, only once the player's feet have stood
   * still for `STILL_BEFORE_AHEAD_MS` and the room shown is dressed, so a
   * build never hitches a walk.
   */
  frame(
    room: Room,
    px: { readonly x: number; readonly y: number },
    trees: readonly TreeStand[],
    mats: readonly SpotMat[],
    season: Season,
    weather: WeatherField | undefined,
    roomOf: (key: RoomKey) => Room,
    gameSeconds = 0,
    treesOf: (key: RoomKey) => readonly TreeStand[] = () => [],
  ): void {
    const started = performance.now();
    const fresh = this.room !== room.key;
    if (fresh) {
      this.unlinkViews();
      this.unlinkInside();
      this.views = viewsFrom(room.key, roomOf);
    }
    const built = fresh && this.enter(room, started);
    this.furnish(room);
    this.plant(trees, season, this.trees, undefined, true);
    this.lay(mats);
    this.rock = this.layRock(room, this.rock, undefined, true);
    this.sky(weather);
    this.season = season;
    if (this.applyLight() && this.shown) this.fitShadows(this.shown.plan);
    this.tintStandIns();
    const plan = playerFeet(px);
    const now = performance.now();
    const elapsed = now - this.lastFrame;
    this.lastFrame = now;
    let moved = 0;
    if (this.lastFeet && !fresh) {
      const dx = plan.x - this.lastFeet.x;
      const dy = plan.y - this.lastFeet.y;
      this.facing = facingOf(dx, dy, this.facing);
      moved = Math.hypot(dx, dy);
    }
    this.lastFeet = { x: plan.x, y: plan.y };
    if (fresh || moved > 0) this.movedAt = now;
    // A seat is left behind with its room.
    if (fresh && this.seated()) this.motion = { ...this.motion, shot: undefined };
    this.animate(moved, fresh ? 0 : gameSeconds);
    const place = this.placeBody(plan);
    // The body faces its local +z, which a turn of theta about y points along (sin, cos) in x and z.
    this.player.rotation.y = place.heading + Math.PI / 2;
    const feet = toBabylon(place);
    this.player.position.set(feet.x, feet.y, feet.z);
    this.follow(
      { x: feet.x, y: feet.y + (PLAYER_HEIGHT * AVATAR_SCALE) / 2, z: feet.z },
      fresh,
      elapsed,
    );
    this.cutAway(plan);
    this.lookThrough(treesOf, season, roomOf);
    this.fit();
    // A view's draw that Babylon started but did not finish leaves its offset and clip planes behind for this frame only.
    this.depthOffsets.liftAll();
    this.clipScene([]);
    this.scene.render();
    this.recordBench(now, elapsed, room.key);
    if (fresh) {
      const change: RoomChange = { room: room.key, first: built, ms: performance.now() - started };
      this.roomChanges = logChange(this.roomChanges, change);
      const set = this.shown;
      if (built && set) {
        set.change = change;
        if (set.laidAt !== undefined) change.dressedMs = set.laidAt - started;
      }
      // The room seen through the window is built ahead first.
      const behind = this.views.map((view) => view.neighbour);
      this.ahead = [...new Set([...behind, ...neighbourKeys(room)])];
    } else if (
      moved === 0 &&
      now - this.movedAt >= STILL_BEFORE_AHEAD_MS &&
      this.shown?.laidAt !== undefined
    ) {
      this.buildAhead(roomOf);
    }
  }

  /**
   * Builds the next queued room hidden, one a frame, and logs the time the
   * build took (the caller asks only once the player has stood
   * still, since a build is one blocking step): a room whose kept set
   * still matches its live data is passed over without spending the frame, and
   * a stale one is released and built again. Nothing of the room shown is
   * touched: not its shadow fit, hotspots or log.
   */
  private buildAhead(roomOf: (key: RoomKey) => Room): void {
    for (let key = this.ahead.shift(); key !== undefined; key = this.ahead.shift()) {
      const room = roomOf(key);
      const signature = roomSignature(room);
      const kept = this.sets.get(key);
      if (kept?.signature === signature) continue;
      if (kept) this.release(kept);
      const started = performance.now();
      const set = this.build(room, signature, started);
      set.root.setEnabled(false);
      this.aheadBuilds = logChange(this.aheadBuilds, {
        room: key,
        ms: performance.now() - started,
      });
      this.sets.set(key, set);
      return;
    }
  }

  /** Counts the frame just drawn into the benchmark run, if one is on, and lets go of the counter when it ends. */
  private recordBench(now: number, ms: number, room: Room['key']): void {
    const calls = this.instrumentation?.drawCallsCounter.current ?? 0;
    const finished = this.bench?.record(now, ms, calls, {
      width: this.engine.getRenderWidth(),
      height: this.engine.getRenderHeight(),
      dpr: window.devicePixelRatio,
      userAgent: navigator.userAgent,
      room,
    });
    if (!finished) return;
    this.instrumentation?.dispose();
    this.instrumentation = undefined;
  }

  /** Where the body is drawn and the way it faces: at `plan`, the player's feet, except while a sit carries it to the seat and back. */
  private placeBody(plan: Vec3): BodyPlace {
    const { seat, body } = this;
    const shot = this.motion.shot;
    const standing = { x: plan.x, y: plan.y, heading: this.facing };
    const lying = body && shot ? bedBlend(shot, body.clips) : 0;
    if (lying > 0) return bedPlace(standing, lying, this.bodyScale());
    const blend = seat && body && shot ? seatBlend(shot, body.clips) : 0;
    return seat && blend > 0
      ? bodyPlace(standing, seat, blend, this.bodyScale())
      : { ...standing, z: plan.z };
  }

  /**
   * Moves the player's pose on by `dt` seconds of game time, the time the frame's
   * fixed steps covered (a slow frame on the wall clock does not stretch it):
   * its speed over the ground (the metres its feet moved in that time,
   * smoothed) sets the clip weights and the walk clip's rate, and, once the
   * body has loaded, its bones' nodes take the blended pose.
   */
  private animate(moved: number, dt: number): void {
    this.motion = advance(
      this.motion,
      {
        moved,
        dt,
        carrying: this.carrying,
        avatarScale: AVATAR_SCALE,
        still: this.stillIdle,
      },
      this.body?.clips,
    );
    if (!this.body) return;
    const layers = layersOf(this.motion, this.body.clips, this.stillIdle);
    for (const [name, { rotation, translation }] of poseOf(this.body.clips, layers)) {
      const node = this.body.nodes.get(name);
      if (!node) continue;
      if (rotation) (node.rotationQuaternion ??= new Quaternion()).set(...rotation);
      if (translation) node.position.set(...translation);
    }
  }

  /** Eases the camera toward the player and the session's rig; a new room snaps the look-at point to the player. */
  private follow(goal: { x: number; y: number; z: number }, snap: boolean, elapsed: number): void {
    const dt = snap ? Infinity : elapsed;
    this.focus.set(
      ease(this.focus.x, goal.x, dt),
      ease(this.focus.y, goal.y, dt),
      ease(this.focus.z, goal.z, dt),
    );
    this.camera.setTarget(this.focus, false, false, true);
    const path = this.bench?.camera(performance.now());
    if (path) {
      this.camera.alpha = path.alpha;
      this.camera.beta = path.beta;
      this.camera.radius = path.radius;
      return;
    }
    this.camera.alpha = ease(this.camera.alpha, cameraRig.alpha, dt);
    this.camera.beta = ease(this.camera.beta, cameraRig.beta, dt);
    this.camera.radius = ease(this.camera.radius, cameraRig.radius, dt);
  }

  /** Lowers the pieces the camera's heading puts in the way (cutNames) to the skirting, and stands the rest, when the set changed. */
  private cutAway(player: { x: number; y: number; z: number }): void {
    if (!this.shown) return;
    const { plan, pieces } = this.shown;
    const { alpha, beta, radius } = this.camera;
    const names = cutNames(plan, { alpha, beta, radius }, player, PLAYER_HEIGHT * AVATAR_SCALE)
      .filter((name) => pieces.has(name))
      .sort();
    if (names.join() === this.cut.join()) return;
    this.cut = names;
    const cut = new Set(names);
    for (const [name, piece] of pieces) {
      const span = cut.has(name) ? cutSpan(piece.z0, piece.z1) : piece;
      piece.mesh.setEnabled(span !== undefined);
      if (!span) continue;
      piece.mesh.scaling.y = (span.z1 - span.z0) / (piece.z1 - piece.z0);
      piece.mesh.position.y = (span.z0 + span.z1) / 2;
    }
    // A lowered piece squashes the details hung from it into a sliver (a face's window is a
    // frame outline over the skirting), so they go with the height they stood at.
    for (const [name, piece] of pieces) {
      for (const child of piece.mesh.getChildMeshes(true)) {
        if (child.name.startsWith('details.')) child.setEnabled(!cut.has(name));
      }
    }
  }

  /**
   * Draws the neighbour seen through each of the shown room's linked windows:
   * its set, once built ahead (the set's own for the first window, a copy for
   * each other), stood whole under its window's node at the link's offset, each
   * of its meshes clipped to what the camera sees through that window (so none
   * of it shows over or beside the room's walls). A view is hidden while its
   * window is outside the camera's frustum, while the camera's cut takes its
   * window's wall, since the window goes with it, and while the camera is
   * beyond that wall, so it costs nothing while off screen; hidden, it casts
   * no shadow either. It is lit by the shown room's lights
   * and sun, and the set's own standing details still cast into the shown
   * room's shadow map.
   */
  private lookThrough(
    treesOf: (key: RoomKey) => readonly TreeStand[],
    season: Season,
    roomOf: (key: RoomKey) => Room,
  ): void {
    const { shown } = this;
    if (!shown) return;
    this.linkViews(shown);
    this.linkInside(shown);
    // The camera's eye where this frame's render puts it, from its target and angles.
    const { alpha, beta, radius, target } = this.camera;
    const eye = {
      x: target.x + radius * Math.cos(alpha) * Math.sin(beta),
      y: target.y + radius * Math.cos(beta),
      z: target.z + radius * Math.sin(alpha) * Math.sin(beta),
    };
    // The camera's frustum for this frame, the same way round.
    const viewProjection = this.camera
      .getViewMatrix(true)
      .multiplyToRef(this.camera.getProjectionMatrix(true), this.viewProjection);
    Frustum.GetPlanesToRef(viewProjection, this.frustumPlanes);
    const frustum = this.frustumPlanes.map(
      ({ normal, d }) => [normal.x, normal.y, normal.z, d] as const,
    );
    for (const through of this.through.values()) {
      const { view, root, planes, holder } = through;
      const hidden = wallCut(this.cut, view.pieceKey) || !portalOnScreen(view.portal, frustum);
      const kept = hidden ? undefined : portalPlanes(view.portal, eye);
      root.setEnabled(kept !== undefined);
      holder.setEnabled(kept !== undefined);
      if (!kept) continue;
      // The neighbour's trees stand as the shown room's do (rebuilt when their key changes), clipped to the window like the rest of the view and casting no shadow.
      this.plant(treesOf(view.neighbour), season, through.trees, holder, false);
      through.rock = this.layRock(roomOf(view.neighbour), through.rock, holder, false);
      kept.forEach(([a, b, c, d], i) => {
        const plane = (planes[i] ??= new Plane(0, 0, 0, 0));
        plane.normal.set(a, b, c);
        plane.d = d;
      });
      // A mesh wholly outside the window's view is not drawn at all, so the view costs draw calls only for what shows.
      for (const mesh of root.getChildMeshes(false)) {
        if (!(mesh instanceof Mesh)) continue;
        this.clip(mesh, through);
        const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
        mesh.isVisible = !outsidePlanes(kept, lo, hi);
      }
      for (const mesh of holder.getChildMeshes(false)) {
        if (!(mesh instanceof Mesh)) continue;
        this.clip(mesh, through);
        const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
        mesh.isVisible = !outsidePlanes(kept, lo, hi);
      }
    }
    this.lookInside(treesOf, season, frustum);
  }

  /**
   * Makes the shown room's views match the neighbours built so far: a view
   * whose neighbour was rebuilt, or whose copy was made before the set's
   * meshes were all there, is taken down, and a view with a built neighbour
   * that has none yet is set up.
   */
  private linkViews(shown: RoomSet): void {
    for (const through of [...this.through.values()]) {
      const { set, copy, meshes } = through;
      const grown = copy && set.root.getChildMeshes(false).length !== meshes;
      if (this.sets.get(through.view.neighbour) !== set || grown) this.unlink(through);
    }
    for (const view of this.views) {
      const set = this.sets.get(view.neighbour);
      if (!set || set === shown || this.through.has(view)) continue;
      standAll(set);
      const node = new TransformNode(`throughWindow.${view.opening}`, this.scene);
      const at = toBabylon(view.offset);
      node.position.set(at.x, at.y, at.z);
      // The set's own root serves the first window onto it; the others draw a copy, whose meshes share the set's geometry and materials. A copy casts no shadow into the room shown: only the set's own standing details do.
      const real = ![...this.through.values()].some((t) => t.set === set && !t.copy);
      const root = real ? set.root : set.root.clone(`${set.root.name}.copy`, null, false);
      if (!root) {
        node.dispose();
        continue;
      }
      root.parent = node;
      // A copy shares the set's geometry but not its thin instances: its furniture meshes (named under the copy's root) are given the same, each on a geometry of its own.
      if (!real) {
        const copies = root.getChildMeshes(false);
        for (const { mesh, matrices } of set.furniture) {
          const copy = copies.find((other) => other.name === `${root.name}.${mesh.name}`);
          if (copy instanceof Mesh) placeInstances(copy, matrices);
        }
      }
      const meshes = set.root.getChildMeshes(false).length;
      const holder = new TransformNode(`throughTrees.${view.opening}`, this.scene);
      holder.parent = node;
      this.through.set(view, {
        view,
        set,
        node,
        root,
        copy: !real,
        meshes,
        planes: [],
        holder,
        trees: new Map(),
        rock: undefined,
      });
      // Bring the world matrices, and so the bounding boxes the culling reads, to the new parent and offset now, not a frame late.
      node.computeWorldMatrix(true);
      for (const mesh of root.getChildMeshes(false)) mesh.computeWorldMatrix(true);
    }
  }

  /**
   * Stands the greenhouse's set in the back garden's greenhouse once the set is built: its root under a node
   * at the view's offset, its garden stand-in hidden. Its standing details
   * (the one merged floor mesh in `casters`) stay shown, and as in a window's view still cast into the
   * garden's shadow map. Taken down when the set is rebuilt.
   */
  private linkInside(shown: RoomSet): void {
    const set = this.sets.get('greenhouse');
    if (this.inside && this.inside.set !== set) this.unlinkInside();
    if (this.inside || shown.plan.key !== 'garden' || !set || set === shown) return;
    const shape = greenhouseInside(shown.plan);
    if (!shape) return;
    standAll(set);
    const node = new TransformNode('greenhouseInside', this.scene);
    const at = toBabylon(shape.offset);
    node.position.set(at.x, at.y, at.z);
    set.root.parent = node;
    const holder = new TransformNode('greenhouseInside.trees', this.scene);
    holder.parent = node;
    set.glass?.standIn.setEnabled(false);
    this.inside = { shape, set, node, planes: [], holder, trees: new Map() };
    // Bring the world matrices, and so the bounding boxes the culling reads, to the new parent and offset now, not a frame late.
    node.computeWorldMatrix(true);
    for (const mesh of set.root.getChildMeshes(false)) mesh.computeWorldMatrix(true);
  }

  /** Draws or hides the greenhouse's inside this frame: hidden while its box is off screen, else every mesh clipped to the box and the trees planted, not casting. */
  private lookInside(
    treesOf: (key: RoomKey) => readonly TreeStand[],
    season: Season,
    frustum: readonly (readonly [number, number, number, number])[],
  ): void {
    const { inside } = this;
    if (!inside) return;
    const { shape, set, holder, planes } = inside;
    const on = boxOnScreen(shape.box, frustum);
    set.root.setEnabled(on);
    holder.setEnabled(on);
    if (!on) return;
    this.plant(treesOf('greenhouse'), season, inside.trees, holder, false);
    shape.planes.forEach(([a, b, c, d], i) => {
      const plane = (planes[i] ??= new Plane(0, 0, 0, 0));
      plane.normal.set(a, b, c);
      plane.d = d;
    });
    // The room's own glass walls lie just inside the garden's glass faces: the garden's glass is the only one drawn.
    const walls: AbstractMesh[] = [];
    for (const wall of set.plan.walls) {
      const piece = set.pieces.get(wall.name);
      if (piece) walls.push(piece.mesh);
    }
    for (const root of [set.root, holder]) {
      for (const mesh of root.getChildMeshes(false)) {
        if (!(mesh instanceof Mesh)) continue;
        this.clip(mesh, inside);
        if (walls.some((wall) => mesh === wall || mesh.isDescendantOf(wall))) {
          mesh.isVisible = false;
          continue;
        }
        const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
        mesh.isVisible = !outsidePlanes(shape.planes, lo, hi);
      }
    }
  }

  /** Takes the greenhouse's inside down: the set's root goes back to its own frame, hidden, with everything hidden in it shown again. */
  private unlinkInside(): void {
    const { inside } = this;
    if (!inside) return;
    this.inside = undefined;
    const { set, node } = inside;
    inside.trees.clear();
    set.root.setEnabled(false);
    set.root.parent = null;
    for (const mesh of set.root.getChildMeshes(false)) mesh.isVisible = true;
    set.glass?.standIn.setEnabled(true);
    node.dispose();
  }

  /**
   * Has `mesh` of `through`, a window's view or the greenhouse's inside, draw with its clip planes and
   * its `viewDepthOffset` added to its material's polygon offset while that view is up, and the scene
   * without them, the material as it was, after. The material may be shared with the room shown, so the
   * offset lasts only for this mesh's draw.
   */
  private clip(mesh: Mesh, through: Through | Inside): void {
    const known = this.clipped.has(mesh);
    this.clipped.set(mesh, through);
    if (known) return;
    const offset = viewDepthOffset(mesh.name);
    let laid: Material | undefined;
    mesh.onBeforeRenderObservable.add(() => {
      const owner = this.clipped.get(mesh);
      if (!owner) return;
      const up = 'shape' in owner ? this.inside === owner : this.through.get(owner.view) === owner;
      if (!up) return;
      this.clipScene(owner.planes);
      laid = mesh.material ?? undefined;
      if (laid) this.depthOffsets.lay(laid, offset);
    });
    mesh.onAfterRenderObservable.add(() => {
      this.clipScene([]);
      if (laid) this.depthOffsets.lift(laid);
      laid = undefined;
    });
  }

  private clipScene(planes: readonly Plane[]): void {
    const { scene } = this;
    scene.clipPlane = planes[0] ?? null;
    scene.clipPlane2 = planes[1] ?? null;
    scene.clipPlane3 = planes[2] ?? null;
    scene.clipPlane4 = planes[3] ?? null;
    scene.clipPlane5 = planes[4] ?? null;
  }

  /** Takes down every neighbour seen through a window. */
  private unlinkViews(): void {
    for (const through of [...this.through.values()]) this.unlink(through);
  }

  /** Takes down one view: the set's own root goes back to its own frame, hidden; a copy is disposed with its meshes (the geometry and materials it shared stay). */
  private unlink(through: Through): void {
    this.through.delete(through.view);
    const { root, node, copy } = through;
    through.trees.clear();
    if (copy) {
      root.dispose();
    } else {
      root.setEnabled(false);
      root.parent = null;
      for (const mesh of root.getChildMeshes(false)) mesh.isVisible = true;
    }
    node.dispose();
  }

  /** Stands `stands`' trees in `planted`, under `parent`: one whose key changed gets new meshes, one that left is disposed, a new one is built. Only the room shown (`casting`) has them cast shadows. Under a `parent`, the world matrices of `parent` and of each tree built, rebuilt or moved are brought up to date before this returns, so the bounding boxes the caller culls with are not a frame late; a tree that stayed put costs nothing. */
  private plant(
    stands: readonly TreeStand[],
    season: Season,
    planted: Map<number, Planted>,
    parent: TransformNode | undefined,
    casting: boolean,
  ): void {
    const ids = new Set(stands.map((stand) => stand.tree.id));
    for (const [id, gone] of planted) {
      if (ids.has(id)) continue;
      this.discardTree(gone);
      planted.delete(id);
    }
    const changed: Planted[] = [];
    for (const { tree, pot, mates, key, x, y, z } of stands) {
      let standing = planted.get(tree.id);
      if (!standing) {
        const root = new TransformNode(`tree.${String(tree.id)}`, this.scene);
        if (parent) root.parent = parent;
        standing = { root, parts: [], key: '' };
        planted.set(tree.id, standing);
      }
      const feet = toBabylon({ x, y, z });
      const { position } = standing.root;
      const moved = position.x !== feet.x || position.y !== feet.y || position.z !== feet.z;
      position.set(feet.x, feet.y, feet.z);
      if (moved || standing.key !== key) changed.push(standing);
      if (standing.key === key) continue;
      for (const part of standing.parts) this.discard(part);
      const root = standing.root;
      standing.parts = treeMeshData(tree, pot, season, mates).map(({ part, data }) => {
        const mesh = meshOf(`tree.${String(tree.id)}.${part}`, data, root, this.colourMaterial);
        if (casting) this.shadows.addShadowCaster(mesh);
        this.ink(mesh);
        return mesh;
      });
      standing.key = key;
    }
    if (!parent || changed.length === 0) return;
    parent.computeWorldMatrix(true);
    for (const { root, parts } of changed) {
      root.computeWorldMatrix(true);
      for (const part of parts) part.computeWorldMatrix(true);
    }
  }

  /**
   * Lays the garden's rock where `room` has it (gardenRock.ts), under `parent` when given: `rock` is the one laid before, made when the rock first appears and disposed once the room has none. Returns the rock now laid. Only the room shown (`casting`) has it cast a shadow. Under a `parent`, the world matrices are brought up to date before this returns, when the rock is new or moved, so the bounding boxes the caller culls with are not a frame late.
   */
  private layRock(
    room: Room,
    rock: Planted | undefined,
    parent: TransformNode | undefined,
    casting: boolean,
  ): Planted | undefined {
    const at = gardenRockAt(room);
    if (at === undefined) {
      if (rock) this.discardTree(rock);
      return undefined;
    }
    let laid = rock;
    if (!laid) {
      const root = new TransformNode('gardenRock', this.scene);
      if (parent) root.parent = parent;
      const mesh = meshOf('gardenRock.mesh', gardenRockMeshData(), root, this.colourMaterial);
      if (casting) this.shadows.addShadowCaster(mesh);
      this.ink(mesh);
      laid = { root, parts: [mesh], key: 'gardenRock' };
    }
    const feet = toBabylon(at);
    const { position } = laid.root;
    const moved = position.x !== feet.x || position.y !== feet.y || position.z !== feet.z;
    position.set(feet.x, feet.y, feet.z);
    if (parent && (moved || laid !== rock)) {
      parent.computeWorldMatrix(true);
      laid.root.computeWorldMatrix(true);
      for (const part of laid.parts) part.computeWorldMatrix(true);
    }
    return laid;
  }

  /** Lays `mats`: a new spot gets a mat, one that left has its mat disposed, and each stays on its spot. */
  private lay(mats: readonly SpotMat[]): void {
    const keys = new Set(mats.map((mat) => mat.key));
    for (const [key, mesh] of this.mats) {
      if (keys.has(key)) continue;
      this.discard(mesh);
      this.mats.delete(key);
    }
    for (const { key, x, y, z } of mats) {
      let mesh = this.mats.get(key);
      if (!mesh) {
        mesh = CreateCylinder(
          `mat.${key}`,
          { diameter: MAT_DIAMETER, height: MAT_HEIGHT, tessellation: MAT_TESSELLATION },
          this.scene,
        );
        mesh.material = this.material('stone');
        mesh.isPickable = false;
        this.ink(mesh);
        this.mats.set(key, mesh);
      }
      const at = toBabylon({ x, y, z: z + MAT_HEIGHT / 2 });
      mesh.position.set(at.x, at.y, at.z);
    }
  }

  /** Removes the canvas and everything on the GPU, and gives the game's canvas back its style. */
  dispose(): void {
    this.disposed = true;
    for (const set of this.sets.values()) this.release(set);
    this.sets.clear();
    this.shown = undefined;
    for (const { texture } of this.sheets.values()) texture.dispose();
    this.sheets.clear();
    for (const texture of this.painting.values()) texture.dispose();
    this.painting.clear();
    this.paints.clear();
    this.scene.dispose();
    this.engine.dispose();
    this.canvas.remove();
    Object.assign(this.host.style, { position: '', zIndex: '' });
  }

  private material(wash: WashKey): StandardMaterial {
    const known = this.materials.get(wash);
    if (known) return known;
    const material = new StandardMaterial(`wash.${wash}`, this.scene);
    material.diffuseColor = washColour(wash);
    material.specularColor = Color3.Black();
    lookLit(material, this.lightState);
    this.materials.set(wash, material);
    return material;
  }

  /**
   * Shows `room`: hides the set of the room shown, then shows `room`'s kept
   * set (every piece standing at full height again, the shadow frustum
   * refitted) or, if it has none or it was built from other data, builds it.
   * Returns true when it built. The furniture models and trees of the room
   * left are let go; the models stay for the next room that has them.
   */
  private enter(room: Room, started: number): boolean {
    if (this.shown) {
      this.shown.root.setEnabled(false);
      for (const { mesh } of this.shown.furniture) mesh.setEnabled(true);
    }
    for (const { mesh } of this.instanced.values()) mesh.setEnabled(false);
    this.instanced.clear();
    for (const planted of this.trees.values()) this.discardTree(planted);
    this.trees.clear();
    for (const mesh of this.mats.values()) this.discard(mesh);
    this.mats.clear();
    this.cut = [];
    const signature = roomSignature(room);
    let set = this.sets.get(room.key);
    if (set && set.signature !== signature) {
      this.release(set);
      set = undefined;
    }
    const built = set === undefined;
    if (!set) {
      set = this.build(room, signature, started);
      this.sets.set(room.key, set);
    } else {
      standAll(set);
      set.root.setEnabled(true);
    }
    this.shown = set;
    for (const { mesh } of set.furniture) mesh.setEnabled(false);
    this.room = room.key;
    this.applyLight();
    this.fitShadows(set.plan);
    this.setHotspots(room, set.plan);
    return built;
  }

  /** Builds `room`'s set: its boxes, details and, once their sheets have loaded, its floor and wall art. */
  private build(room: Room, signature: string, started: number): RoomSet {
    const plan = roomPlan3d(room);
    const set: RoomSet = {
      signature,
      root: new TransformNode(`room.${room.key}`, this.scene),
      plan,
      pieces: new Map(),
      casters: [],
      detailCounts: {},
      stock: furnitureByKind(room),
      furniture: [],
      floorArt: undefined,
      wallArt: new Map(),
      glass: undefined,
      yard: undefined,
      disposed: false,
      pending: (paintedFloor(room) ? 0 : 1) + inkedWallSheets(room).length,
      started,
      change: undefined,
      laidAt: undefined,
    };
    // A building's wall box is inked as the furniture is: it stands where an inked face once did.
    const buildings = new Set(plan.walls.filter((w) => !onRing(room, w)).map((w) => w.name));
    for (const spec of meshDraws(plan)) {
      const mesh = this.drawnBox(spec);
      mesh.parent = set.root;
      mesh.position.set(spec.center.x, spec.center.y, spec.center.z);
      mesh.material = this.material(spec.wash);
      mesh.receiveShadows = spec.name === 'floor';
      if (spec.name.startsWith('furniture.') || buildings.has(spec.name)) this.ink(mesh);
      set.pieces.set(spec.name, {
        mesh,
        z0: spec.center.y - spec.height / 2,
        z1: spec.center.y + spec.height / 2,
      });
    }
    for (const roof of plan.roofs) this.roof(set, roof);
    this.furnishDetails(set, roomDetails(room, plan));
    this.standFurniture(set);
    this.tile(set, room);
    this.clothe(set, room);
    if (room.key === 'greenhouse') this.glaze(set);
    if (room.key === 'garden') this.glazeOutside(set);
    this.overlook(set, room.key);
    return set;
  }

  /** How many side-yard view meshes the room shown draws (the mask and the stand-in), 0 outside the bedroom. */
  windowStandInState(): { meshes: number } {
    const yard = this.shown?.yard;
    return { meshes: yard ? yard.masks.length + 1 : 0 };
  }

  /**
   * Gives the bedroom's west window its view of the side yard: a stencil mask filling the window's
   * opening, hung from the wall piece its detail hangs from (so the camera's cut takes the view with
   * it), and the stand-in drawn only where the mask wrote the stencil. A clip plane at the wall's
   * outer face drops whatever lies on the room's side of it.
   */
  private overlook(set: RoomSet, room: RoomKey): void {
    const opening = set.plan.openings.find((o) => isSideYardWindow(room, o.name));
    if (!opening) return;
    const piece = set.pieces.get(
      set.plan.walls.find((w) => w.name.endsWith(`.lintel.${opening.name}`))?.name ??
        set.plan.walls.find((w) => w.name.endsWith(`.sill.${opening.name}`))?.name ??
        '',
    );
    if (!piece) return;
    const mask = this.openingMask(`window.mask.${opening.name}`, opening, piece);
    const yard = this.standInMesh(sideYardStandIn(opening), 'window.standIn');
    yard.parent = set.root;
    // Nothing on the room's side of the wall's outer face draws: clip slot 6, which the greenhouse's own near-side plane shares, since the two are never in one room.
    const outer = new Plane(1, 0, 0, -opening.x0);
    yard.onBeforeRenderObservable.add(() => {
      this.scene.clipPlane6 = outer;
    });
    yard.onAfterRenderObservable.add(() => {
      this.scene.clipPlane6 = null;
    });
    set.yard = { masks: [mask], standIn: yard };
    // The window's pane is glass over the view, so it draws after the stand-in, as the greenhouse's panes do.
    for (const pane of piece.mesh.getChildMeshes(
      false,
      (m) => m.name.startsWith('details.') && m.name.endsWith('.glass'),
    )) {
      pane.renderingGroupId = PANE_GROUP;
    }
  }

  /** A stencil mask filling `opening`, hung from `piece` so the camera's cut of the piece takes it along. */
  private openingMask(name: string, opening: Opening, piece: Piece): Mesh {
    const mask = CreateBox(
      name,
      {
        width: opening.x1 - opening.x0,
        height: opening.z1 - opening.z0,
        depth: opening.y1 - opening.y0,
      },
      this.scene,
    );
    const at = toBabylon({
      x: (opening.x0 + opening.x1) / 2,
      y: (opening.y0 + opening.y1) / 2,
      z: (opening.z0 + opening.z1) / 2,
    });
    mask.parent = piece.mesh;
    mask.position.set(
      at.x - piece.mesh.position.x,
      at.y - piece.mesh.position.y,
      at.z - piece.mesh.position.z,
    );
    mask.material = this.maskMaterial;
    mask.renderingGroupId = MASK_GROUP;
    mask.isPickable = false;
    return mask;
  }

  /** The glass view as the test hook reads it: always on, and how many of its meshes the room shown draws. */
  glassViewState(): { on: true; meshes: number } {
    const glass = this.shown?.glass;
    return { on: true, meshes: glass ? glass.masks.length + 1 : 0 };
  }

  /** Gives the greenhouse `set` its glass view: a stencil mask hung from each wall piece, so the camera's cut takes it along, and the stand-in of the garden. */
  private glaze(set: RoomSet): void {
    const masks = set.plan.walls.flatMap((wall) => {
      const piece = set.pieces.get(wall.name);
      if (!piece) return [];
      const { center, extendSize } = piece.mesh.getBoundingInfo().boundingBox;
      const mask = CreateBox(
        `glass.mask.${wall.name}`,
        { width: extendSize.x * 2, height: extendSize.y * 2, depth: extendSize.z * 2 },
        this.scene,
      );
      mask.parent = piece.mesh;
      mask.position.copyFrom(center);
      mask.material = this.maskMaterial;
      mask.renderingGroupId = MASK_GROUP;
      mask.isPickable = false;
      return [mask];
    });
    // The door's opening: a hole in the wall pieces, so the stencil is written there too.
    for (const opening of set.plan.openings) {
      const piece = set.pieces.get(openingHost(set.plan.walls, opening.name) ?? '');
      if (piece) masks.push(this.openingMask(`glass.mask.${opening.name}`, opening, piece));
    }
    const garden = this.standInMesh(standIn(), 'glass.standIn');
    this.nearSide(garden);
    garden.parent = set.root;
    set.glass = { masks, standIn: garden };
    this.applyGlass(set);
  }

  /**
   * Draws the garden's greenhouse as glass in a frame: its body, face and roof on the glass material, none writing depth, so
   * the lawn and what lies behind show through, and the glazing bars over them. Each group of bars is one mesh hung from the
   * piece it frames, so the camera's cut of that piece takes them along.
   */
  private glazeOutside(set: RoomSet): void {
    for (const [name, piece] of set.pieces) {
      if (isGreenhousePiece(name)) piece.mesh.material = this.glassMaterial;
    }
    const glazing = greenhouseGlazing(set.plan);
    if (!glazing) return;
    const { bodyName, faceName, roofName, bars } = glazing;
    this.hangBars(set, bodyName, bars.body);
    this.hangBars(set, faceName, [...bars.face, ...bars.door]);
    this.hangBars(set, roofName, bars.roof);
  }

  /** One merged mesh of `bars`, hung from the piece `name` with the positions it stands at. */
  private hangBars(set: RoomSet, name: string, bars: readonly Bar[]): void {
    const piece = set.pieces.get(name);
    if (!piece) return;
    const { positions, normals, indices } = barMesh(bars, piece.mesh.position);
    const mesh = new Mesh(`glazing.${name}`, this.scene);
    const vertices = new VertexData();
    vertices.positions = positions;
    vertices.normals = normals;
    vertices.indices = indices;
    vertices.applyToMesh(mesh);
    mesh.parent = piece.mesh;
    mesh.material = this.barMaterial;
    mesh.isPickable = false;
  }

  /** Puts the greenhouse's walls and their art in the glass group with the glass material, over the masks and the stand-in. */
  private applyGlass(set: RoomSet): void {
    if (!set.glass) return;
    for (const wall of set.plan.walls) {
      const piece = set.pieces.get(wall.name);
      if (!piece) continue;
      piece.mesh.material = this.glassMaterial;
      piece.mesh.renderingGroupId = PANE_GROUP;
    }
    // The wall art is opaque Inked paint; over the stand-in it is drawn translucent, like the glass.
    for (const { meshes, material } of set.wallArt.values()) {
      for (const mesh of meshes) mesh.renderingGroupId = PANE_GROUP;
      material.alpha = GLASS_ALPHA;
      material.disableDepthWrite = true;
    }
    // A glazed door's pane (a child of its details mesh) is glass over the view too.
    for (const piece of set.pieces.values()) {
      for (const child of piece.mesh.getChildMeshes(
        false,
        (m) => m.name.startsWith('details.') && m.name.endsWith('.glass'),
      )) {
        child.renderingGroupId = PANE_GROUP;
      }
    }
  }

  /** The garden's stand-in (standIn.ts) as one vertex-coloured mesh in the greenhouse room's frame: boxes for the lawn, buildings and fences, a cylinder and a cone or ball for each plant. */
  private standInMesh(data: StandIn, name: string): Mesh {
    const { ground, slabs, sky, plants } = data;
    const coloured = (mesh: Mesh, hex: number): Mesh => {
      mesh.bakeCurrentTransformIntoVertices();
      const [r, g, b] = unitRgb(hex);
      const rgba = [r, g, b, 1];
      mesh.setVerticesData(
        VertexBuffer.ColorKind,
        Float32Array.from({ length: mesh.getTotalVertices() * 4 }, (_, i) => rgba[i % 4] ?? 1),
      );
      return mesh;
    };
    const counts: number[] = [];
    const parts = [ground, ...slabs, ...sky].map((s) => {
      const at = toBabylon({ x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2, z: (s.z0 + s.z1) / 2 });
      const box = CreateBox(
        s.name,
        { width: s.x1 - s.x0, height: s.z1 - s.z0, depth: s.y1 - s.y0 },
        this.scene,
      );
      box.position.set(at.x, at.y, at.z);
      counts.push(box.getTotalVertices());
      return coloured(box, s.colour);
    });
    const skyFrom = counts.slice(0, 1 + slabs.length).reduce((a, n) => a + n, 0);
    const skyTo = counts.reduce((a, n) => a + n, 0);
    for (const p of plants) {
      const foot = toBabylon({ x: p.x, y: p.y, z: 0 });
      const trunk = CreateCylinder(
        `${p.name}.trunk`,
        { height: p.trunk, diameter: 0.12 },
        this.scene,
      );
      trunk.position.set(foot.x, p.trunk / 2, foot.z);
      parts.push(coloured(trunk, p.trunkColour));
      const crown =
        p.crown === 'cone'
          ? CreateCylinder(
              `${p.name}.crown`,
              { height: p.height, diameterTop: 0, diameterBottom: p.radius * 2 },
              this.scene,
            )
          : CreateSphere(`${p.name}.crown`, { diameter: p.radius * 2 }, this.scene);
      crown.position.set(foot.x, p.trunk + p.height / 2, foot.z);
      parts.push(coloured(crown, p.crownColour));
    }
    const mesh = Mesh.MergeMeshes(parts, true);
    if (!mesh) throw new Error('the glass view has no stand-in');
    const base = mesh.getVerticesData(VertexBuffer.ColorKind);
    if (!base) throw new Error('the glass view has no stand-in colours');
    // Updatable, so the outdoor tint can rewrite it; the parts merge in order, so the sky's vertices are one range.
    mesh.setVerticesData(VertexBuffer.ColorKind, Float32Array.from(base), true);
    this.standInColours.set(mesh, {
      base: Float32Array.from(base),
      skyFrom: skyFrom * 4,
      skyTo: skyTo * 4,
      tint: '',
    });
    mesh.name = name;
    mesh.material = this.standInMaterial;
    mesh.renderingGroupId = STAND_IN_GROUP;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    return mesh;
  }

  /** Sets the day clock's seconds, which the stand-ins' sky and light follow (outdoorTint.ts). */
  setTimeOfDay(seconds: number): void {
    this.timeOfDayS = seconds;
  }

  /** The light in use, as the test hook reads it. */
  roomLightHook(): {
    toLight: Vec3;
    sun: [number, number, number];
    shadowDarkness: number;
    lamps: { count: number; strength: number };
  } {
    const { toLight, sun, shadowDarkness, lamps } = this.lightApplied.light;
    const strength = Math.max(0, ...lamps.map((lamp) => Math.max(...lamp.colour)));
    return {
      toLight: { ...toLight },
      sun: [sun[0], sun[1], sun[2]],
      shadowDarkness,
      lamps: { count: lamps.length, strength },
    };
  }

  /** Lights the lamp models' shades: their emissive follows the brightest lamp's glow (`SHADE_EMISSIVE` of its colour), changed only when the light's key does. */
  private glowShades(lamps: readonly LampGlow[]): void {
    const lead = lamps[0]?.colour ?? [0, 0, 0];
    for (const material of this.shadeMaterials.values()) {
      material.emissiveColor.set(
        lead[0] * SHADE_EMISSIVE,
        lead[1] * SHADE_EMISSIVE,
        lead[2] * SHADE_EMISSIVE,
      );
    }
  }

  /**
   * Sets the world's one light to the shown room's (roomLight.ts) for the clock and the season. The
   * light is quantised (`lightKey`), so the look's state, the sun, the shadows and the exposure are
   * touched only when a step of it changes. Returns true when the sun's direction moved, so the caller
   * refits the shadow frustum, which is built from it.
   */
  private applyLight(): boolean {
    const light = roomLight(this.room ?? 'shed', this.timeOfDayS, this.season);
    const key = lightKey(light);
    if (key === this.lightApplied.key) return false;
    const turned = !sameDirection(this.lightState.toLight, light.toLight);
    this.lightApplied = { key, light };
    Object.assign(this.lightState, {
      toLight: light.toLight,
      sun: light.sun,
      sky: light.sky,
      ground: light.ground,
      lamps: light.lamps,
    });
    this.glowShades(light.lamps);
    this.sun.direction.set(-light.toLight.x, -light.toLight.y, -light.toLight.z);
    this.shadows.darkness = light.shadowDarkness;
    this.scene.imageProcessingConfiguration.exposure = light.exposure;
    return turned;
  }

  /** The outdoor tint last laid on the stand-ins (sky hex and light), undefined before the first frame. */
  outdoorTintState(): { sky: number; light: number } | undefined {
    return this.tintShown ? { ...this.tintShown } : undefined;
  }

  /**
   * Lays the outdoor tint (outdoorTint.ts) on the shown room's stand-ins by rewriting their vertex
   * colours: the sky slabs take the sky colour, everything else its base colour times the light. The
   * tint is quantised, so a mesh's colours are uploaded only when a step of it changes.
   */
  private tintStandIns(): void {
    const tint = outdoorTint(this.timeOfDayS, this.season);
    const light = Math.round(tint.light * 32) / 32;
    const sky = tint.sky & 0xfcfcfc;
    this.tintShown = { sky, light };
    const key = `${String(sky)}:${String(light)}`;
    const [r, g, b] = unitRgb(sky);
    for (const mesh of [this.shown?.glass?.standIn, this.shown?.yard?.standIn]) {
      const colours = mesh ? this.standInColours.get(mesh) : undefined;
      if (!mesh || !colours || colours.tint === key) continue;
      colours.tint = key;
      const out = Float32Array.from(colours.base);
      for (let i = 0; i < out.length; i += 4) {
        if (i >= colours.skyFrom && i < colours.skyTo) {
          out[i] = r;
          out[i + 1] = g;
          out[i + 2] = b;
        } else {
          out[i] = (out[i] ?? 0) * light;
          out[i + 1] = (out[i + 1] ?? 0) * light;
          out[i + 2] = (out[i + 2] ?? 0) * light;
        }
      }
      mesh.updateVerticesData(VertexBuffer.ColorKind, out);
    }
  }

  /** Has the greenhouse's stand-in `mesh` draw only what lies beyond the room from the camera (standIn.ts `nearSidePlane`); the window views' clip slots 1 to 5 are left alone. */
  private nearSide(mesh: Mesh): void {
    const near = new Plane(0, 0, 0, 0);
    mesh.onBeforeRenderObservable.add(() => {
      const { alpha, beta, radius, target } = this.camera;
      const [a, b, c, d] = nearSidePlane({
        x: target.x + radius * Math.cos(alpha) * Math.sin(beta),
        y: target.y + radius * Math.cos(beta),
        z: target.z + radius * Math.sin(alpha) * Math.sin(beta),
      });
      near.normal.set(a, b, c);
      near.d = d;
      this.scene.clipPlane6 = near;
    });
    mesh.onAfterRenderObservable.add(() => {
      this.scene.clipPlane6 = null;
    });
  }

  /** The mesh of `draw`, centred on its centre: a box, or its parts merged into one so a building face is one surface with one outline. */
  private drawnBox(draw: MeshDraw): Mesh {
    const [only, ...rest] = draw.parts;
    if (only !== undefined && rest.length === 0) {
      return CreateBox(
        draw.name,
        { width: only.width, height: only.height, depth: only.depth },
        this.scene,
      );
    }
    const boxes = draw.parts.map((part, n) => {
      const box = CreateBox(
        `${draw.name}.${String(n)}`,
        { width: part.width, height: part.height, depth: part.depth },
        this.scene,
      );
      box.position.set(
        part.center.x - draw.center.x,
        part.center.y - draw.center.y,
        part.center.z - draw.center.z,
      );
      return box;
    });
    const mesh = Mesh.MergeMeshes(boxes, true);
    if (!mesh) throw new Error(`${draw.name} has no parts`);
    mesh.name = draw.name;
    return mesh;
  }

  /** Stands `roof` over its building: one inked prism, cut away with the other pieces. */
  private roof(set: RoomSet, roof: Roof): void {
    const { center, positions, normals, indices } = roofMesh(roof);
    const mesh = new Mesh(roof.name, this.scene);
    const vertices = new VertexData();
    vertices.positions = positions;
    vertices.normals = normals;
    vertices.indices = indices;
    vertices.applyToMesh(mesh);
    mesh.parent = set.root;
    mesh.position.set(center.x, center.y, center.z);
    mesh.material = this.material(roof.wash);
    mesh.isPickable = false;
    this.ink(mesh);
    set.pieces.set(roof.name, { mesh, z0: roof.low, z1: roof.high });
  }

  /** Disposes a set's meshes, taking its casters off the shadow map's list, and the materials only it uses; the shared textures stay. */
  private release(set: RoomSet): void {
    for (const through of [...this.through.values()]) if (through.set === set) this.unlink(through);
    if (this.inside?.set === set) this.unlinkInside();
    set.disposed = true;
    for (const mesh of set.casters) this.shadows.removeShadowCaster(mesh);
    set.root.dispose();
    set.floorArt?.material.dispose(false, false);
    for (const { material } of set.wallArt.values()) material.dispose(false, false);
  }

  /** Notes that one of `set`'s sheets has been laid, or failed; when the last has, the set is dressed. */
  private settle(set: RoomSet): void {
    set.pending -= 1;
    if (set.pending > 0) return;
    set.laidAt = performance.now();
    if (set.change) set.change.dressedMs = set.laidAt - set.started;
  }

  /**
   * Lays `room`'s floor just over the floor box's top: its painted surface
   * (one quad, laid at once, the texture being made at start) or, where the
   * floor keeps its Inked tiles, those once the sheet's PNG (the one Phaser
   * loads) has loaded as one merged quad mesh. Mipmapped, look lit and
   * shadowed like the floor under it.
   */
  private tile(set: RoomSet, room: Room): void {
    const surface = paintedFloor(room);
    if (surface) {
      const material = this.sheetMaterial(`floor.${surface}`, this.surfaceTexture(surface), false);
      const data = floorMeshData([paintedFloorQuad(surface, room)]);
      const mesh = this.texturedMesh(`floor.${surface}`, data, material);
      mesh.parent = set.root;
      mesh.receiveShadows = true;
      set.floorArt = { mesh, material, sheet: `paint.${surface}` };
      return;
    }
    const sheet = floorTiles(room).sheet;
    this.loadSheet(set, sheet, (texture) => {
      const { width, height } = texture.getSize();
      const material = this.sheetMaterial('floor.tiles', texture, false);
      const mesh = this.texturedMesh(
        'floor.tiles',
        floorMeshData(floorLayout(room, width, height).quads),
        material,
      );
      mesh.parent = set.root;
      mesh.receiveShadows = true;
      set.floorArt = { mesh, material, sheet: sheet.key };
    });
  }

  /**
   * Dresses `plan`'s walls: with wallpaper (`paintedWalls`) on the faces that
   * look into the room, laid at once from the texture made at start, and in
   * the Inked art of the 2D room's runs (the caps, and all of an outdoor
   * room's), once each sheet's PNG has loaded. A piece the camera can cut away
   * (`cuttable`) gets one mesh per surface parented to its box, so the cut,
   * which scales and lowers the box, takes its art with it (one mesh over
   * several pieces could not follow their separate cuts); the pieces that
   * stand for good, a garden's fences and a room's papered masses, share one
   * merged mesh per surface. A surface's meshes share one material,
   * mipmapped, look lit, with no outline and no shadows, as the boxes are.
   */
  private clothe(set: RoomSet, room: Room): void {
    const { plan } = set;
    const pieces = wallPieces(plan.walls).filter((piece) => set.pieces.has(piece.name));
    const wallNames = new Set(plan.walls.map((wall) => wall.name));
    const drawn = [...drawnBoxes(plan).values()].filter(
      (box) => wallNames.has(box.name) && set.pieces.has(box.name),
    );
    const movable = new Set(drawn.filter((box) => cuttable(plan, box)).map((box) => box.name));
    if (paintedWalls(room)) {
      const { metres } = SURFACE_SPECS.wallpaper;
      const material = this.sheetMaterial('wall.paper', this.surfaceTexture('wallpaper'), true);
      this.layWalls(
        set,
        'paint.wallpaper',
        material,
        onDrawnPieces(paintedFaces(pieces, metres), drawn),
        paperedMasses(room).flatMap((mass) => paintedMassFaces(mass, metres)),
        movable,
      );
    }
    for (const sheet of inkedWallSheets(room)) {
      this.loadSheet(set, sheet, (texture) => {
        const { width, height } = texture.getSize();
        const material = this.sheetMaterial(`wall.${sheet.key}`, texture, true);
        this.layWalls(
          set,
          sheet.key,
          material,
          onDrawnPieces(wallLayout(room, pieces, sheet, width, height), drawn),
          paperedMasses(room).flatMap((mass) => massLayout(room, mass, sheet, width, height)),
          movable,
        );
      });
    }
  }

  /**
   * Lays `layout`'s quads on the wall pieces as one mesh per movable piece,
   * parented to the piece's box, and `masses` with the pieces that stand for
   * good as one mesh on the set's root; `key` names them in `set.wallArt`.
   */
  private layWalls(
    set: RoomSet,
    key: string,
    material: StandardMaterial,
    layout: readonly PieceQuads[],
    masses: readonly WallQuad[],
    movable: ReadonlySet<string>,
  ): void {
    const meshes = layout
      .filter(({ piece }) => movable.has(piece))
      .flatMap(({ piece, quads }) => {
        const hung = set.pieces.get(piece);
        if (!hung) return [];
        const mesh = this.texturedMesh(
          `${piece}.${key}`,
          wallMeshData(quads, centreOf(hung)),
          material,
        );
        mesh.parent = hung.mesh;
        return [mesh];
      });
    const fixed = [
      ...layout.filter(({ piece }) => !movable.has(piece)).flatMap(({ quads }) => quads),
      ...masses,
    ];
    if (fixed.length > 0) {
      const whole = this.texturedMesh(
        `walls.${key}`,
        wallMeshData(fixed, { x: 0, y: 0, z: 0 }),
        material,
      );
      whole.parent = set.root;
      meshes.push(whole);
    }
    if (meshes.length === 0) material.dispose(false, false);
    else set.wallArt.set(key, { meshes, material });
    this.applyGlass(set);
  }

  /** The texture of a painted surface: its raster painted once by the cache, then made a texture once, repeating, mipmapped and trilinear. */
  private surfaceTexture(surface: Surface): RawTexture {
    const { key, paint } = SURFACE_SPECS[surface];
    const known = this.painting.get(key);
    if (known) return known;
    const started = performance.now();
    const { width, height, data } = this.paints.get(key, paint);
    const texture = new RawTexture(
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      width,
      height,
      Constants.TEXTUREFORMAT_RGBA,
      this.scene,
      true,
      RASTER_V_UP,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.WRAP_ADDRESSMODE;
    texture.anisotropicFilteringLevel = ANISOTROPY;
    this.painting.set(key, texture);
    this.paintMs += performance.now() - started;
    return texture;
  }

  /**
   * Hands `sheet`'s texture to `ready` once it has loaded, for `set`: the
   * texture, the PNG Phaser loads, is made once as a mipmapped, anisotropic,
   * clamped texture and shared by every room that wears the sheet, so a room
   * seen again loads nothing. A texture sampled nearest with no mipmaps shows
   * a different texel of the art in each pixel it is shrunk to, which crawls
   * as the camera moves; the mipmaps average them. A pixel-art sheet still
   * magnifies nearest, crisp. A texture that arrives after `set` was disposed
   * is not laid on it, and one that fails to load is disposed and tried again
   * by the next room that wants it.
   */
  private loadSheet(set: RoomSet, sheet: Sheet, ready: (texture: Texture) => void): void {
    this.sheetTexture(sheet, {
      laid: (texture) => {
        if (!set.disposed) ready(texture);
        this.settle(set);
      },
      failed: () => {
        this.settle(set);
      },
    });
  }

  /** Starts `sheet`'s texture loading if no room has yet, so a room built later finds it; `waiter`, if given, is told when it has loaded or failed. */
  private sheetTexture(sheet: Sheet, waiter?: Waiter): void {
    const url = sheetUrl(import.meta.env.BASE_URL, sheet);
    const known = this.sheets.get(url);
    if (known?.loaded) {
      waiter?.laid(known.texture);
      return;
    }
    if (known) {
      if (waiter) known.waiting.push(waiter);
      return;
    }
    const texture = new Texture(url, this.scene, {
      samplingMode:
        sheet.art === 'pixel' ? Texture.NEAREST_LINEAR_MIPLINEAR : Texture.TRILINEAR_SAMPLINGMODE,
      onLoad: () => {
        entry.loaded = true;
        for (const { laid } of entry.waiting.splice(0)) laid(texture);
      },
      onError: () => {
        texture.dispose();
        this.sheets.delete(url);
        for (const { failed } of entry.waiting.splice(0)) failed();
      },
    });
    texture.wrapU = Texture.CLAMP_ADDRESSMODE;
    texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    texture.anisotropicFilteringLevel = ANISOTROPY;
    const entry: SheetTexture = { texture, loaded: false, waiting: waiter ? [waiter] : [] };
    this.sheets.set(url, entry);
  }

  /** A look-lit material showing `texture`; with `oneSided`, only on the side its quads' normals face. */
  private sheetMaterial(name: string, texture: Texture, oneSided: boolean): StandardMaterial {
    const material = new StandardMaterial(name, this.scene);
    material.diffuseTexture = texture;
    material.specularColor = Color3.Black();
    material.backFaceCulling = oneSided;
    // The art lies a few millimetres off the box face it dresses, which a phone's 16-bit depth
    // buffer cannot always tell from the face; a polygon offset pulls it toward the camera at any
    // depth precision and any angle.
    material.zOffset = ART_DEPTH_OFFSET;
    material.zOffsetUnits = ART_DEPTH_OFFSET;
    lookLit(material, this.lightState);
    return material;
  }

  /** An unpickable mesh of `data` (positions, normals, UVs, indices) with `material`. */
  private texturedMesh(name: string, data: QuadMeshData, material: StandardMaterial): Mesh {
    const mesh = new Mesh(name, this.scene);
    const vertices = new VertexData();
    vertices.positions = data.positions;
    vertices.normals = data.normals;
    vertices.uvs = data.uvs;
    vertices.indices = data.indices;
    vertices.applyToMesh(mesh);
    mesh.material = material;
    mesh.isPickable = false;
    return mesh;
  }

  /** Makes the invisible box of each prop of `room`, in place of the last set. */
  private setHotspots(room: Room, plan: RoomPlan3d): void {
    for (const mesh of this.hotspots.keys()) mesh.dispose();
    this.hotspots.clear();
    this.hotspotKey = room.props.map((prop) => prop.key).join();
    for (const spec of hotspotSpecs(plan)) {
      const mesh = CreateBox(
        `hotspot.${spec.key}`,
        { width: spec.width, height: spec.height, depth: spec.depth },
        this.scene,
      );
      mesh.position.set(spec.center.x, spec.center.y, spec.center.z);
      mesh.isVisible = false;
      this.hotspots.set(mesh, spec.key);
    }
  }

  /**
   * Stands `room`'s modelled furniture, which the live room changes as items
   * are placed and picked up: a kind whose pieces' keys changed gets its
   * instances reset, a kind with none left is hidden (its source mesh is kept
   * for the next room that has it), and the hotspots are made again when the
   * props changed. The room's boxes are not touched.
   */
  private furnish(room: Room): void {
    if (room.props.map((prop) => prop.key).join() !== this.hotspotKey) {
      this.setHotspots(room, roomPlan3d(room));
    }
    const byKind = furnitureByKind(room);
    for (const [kind, known] of this.instanced) {
      if (byKind.has(kind)) continue;
      known.mesh.setEnabled(false);
      this.instanced.delete(kind);
    }
    for (const [kind, pieces] of byKind) {
      const key = pieces.map((piece) => piece.key).join(';');
      const known = this.instanced.get(kind) ?? {
        mesh: this.modelMesh(kind),
        key: '',
        count: 0,
        matrices: new Float32Array(0),
      };
      known.mesh.setEnabled(true);
      this.instanced.set(kind, known);
      if (known.key === key) continue;
      known.key = key;
      known.count = pieces.length;
      known.matrices = new Float32Array(pieces.length * 16);
      pieces.forEach((piece, n) => {
        instanceMatrix(piece).copyToArray(known.matrices, n * 16);
      });
      known.mesh.thinInstanceSetBuffer('matrix', known.matrices, 16, true);
    }
  }

  /**
   * Gives `set` its furniture, as it stands in the models now: per kind in its stock a mesh on a copy of
   * the kind's source geometry (`placeInstances`) and on its material, parented to the set's root and thin-instanced at the
   * room's pieces, so the set's placement, clip planes, the view's own visibility test and copies
   * carry it (the camera's frustum check is skipped, since the view decides what shows). It casts no
   * shadow into the room shown, and is hidden while `set` is that room. A set that had furniture
   * has it replaced.
   */
  private standFurniture(set: RoomSet): void {
    for (const { mesh } of set.furniture) mesh.dispose();
    set.furniture = [...set.stock].map(([kind, pieces]) => {
      const mesh = this.modelMesh(kind).clone(`furniture.${set.root.name}.${kind}`, set.root);
      const matrices = new Float32Array(pieces.length * 16);
      pieces.forEach((piece, n) => {
        instanceMatrix(piece).copyToArray(matrices, n * 16);
      });
      placeInstances(mesh, matrices);
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.setEnabled(set !== this.shown);
      this.ink(mesh);
      return { mesh, matrices };
    });
  }

  /** Gives every set that stands a `kind` the model that has just arrived, and has the views that drew a copy of such a set made again. */
  private refurnish(kind: FurnitureKind): void {
    for (const set of this.sets.values()) {
      if (!set.stock.has(kind)) continue;
      this.standFurniture(set);
      for (const through of [...this.through.values()]) {
        if (through.set === set && through.copy) this.unlink(through);
      }
    }
  }

  /**
   * The one source mesh of `kind`, made the first time a room needs it: its parts' boxes,
   * vertex-coloured from the object palette, merged into one at the origin. A pack kind's
   * model is fetched at the same time and takes the box's place when it arrives.
   */
  private modelMesh(kind: FurnitureKind): Mesh {
    const known = this.models.get(kind);
    if (known) return known;
    const mesh = this.partsMesh(`model.${kind}`, FURNITURE_MODELS[kind].parts, ORIGIN);
    if (LAMP_KINDS.has(kind)) mesh.material = this.shadeMaterial(kind);
    this.shadows.addShadowCaster(mesh);
    this.ink(mesh);
    // Off until a room shown stands it (`furnish`): with no instances of its own a source mesh draws once, at the origin.
    mesh.setEnabled(false);
    this.models.set(kind, mesh);
    if (isPackKind(kind)) {
      this.loadPack(kind).catch((error: unknown) => {
        console.error(`The ${kind} model did not load`, error);
      });
    }
    return mesh;
  }

  /** The lit material of a lamp kind, made once: its emissive is `glowShades`'s to set, from the light now applied. */
  private shadeMaterial(kind: FurnitureKind): StandardMaterial {
    const known = this.shadeMaterials.get(kind);
    if (known) return known;
    const material = new StandardMaterial(`shade.${kind}`, this.scene);
    material.specularColor = Color3.Black();
    lookLit(material, this.lightState);
    this.shadeMaterials.set(kind, material);
    this.glowShades(this.lightState.lamps);
    return material;
  }

  /**
   * Fetches a pack kind's model (`PACK_MODELS`), every file of it, and swaps it for the box
   * drawn meanwhile, on the instances the box stands at. It is one mesh on its pack's one atlas
   * (the material is made on the first model of the pack to arrive), lit, cast as a shadow and
   * inked as the code-made models are. The files are read as plain accessors (`packGeometry`),
   * so no glTF loader is needed and the precached files serve them offline.
   */
  private async loadPack(kind: PackKind): Promise<void> {
    const model = PACK_MODELS[kind];
    const atlasName = model.atlas;
    const reading =
      this.packAtlases.get(atlasName) ?? readAtlas(FURNITURE_FILES.textures[atlasName]);
    this.packAtlases.set(atlasName, reading);
    // A failed atlas read is dropped, so a kind that loads after it reads the atlas again. A kind
    // whose own load failed keeps its box and is not asked for again until the page is reloaded.
    reading.catch(() => {
      this.packAtlases.delete(atlasName);
    });
    const files = [...new Set(model.parts.map((part) => part.file))];
    const [glbs, atlas] = await Promise.all([
      Promise.all(
        files.map(async (file) => {
          const url = FURNITURE_FILES.models[file];
          if (url === undefined) throw new Error(`no file ${file} for ${kind}`);
          const response = await fetch(url);
          if (!response.ok) throw new Error(`${url}: ${String(response.status)}`);
          return [file, readGlb(await response.arrayBuffer())] as const;
        }),
      ),
      reading,
    ]);
    const geometry = packGeometry(model, Object.fromEntries(glbs));
    if (this.disposed) return;
    const materialName: PackMaterialName = model.flat === true ? `${atlasName}Flat` : atlasName;
    let material = this.packMaterials.get(materialName);
    if (!material) {
      material = this.atlasMaterial(`${materialName}Pack`, atlas);
      if (model.flat === true) {
        material.zOffset = FLAT_PACK_DEPTH_OFFSET;
        material.zOffsetUnits = FLAT_PACK_DEPTH_OFFSET;
      }
      this.packMaterials.set(materialName, material);
    }
    const mesh = new Mesh(`model.${kind}.pack`, this.scene);
    const vertices = new VertexData();
    vertices.positions = geometry.positions;
    vertices.normals = geometry.normals;
    vertices.uvs = geometry.uvs;
    vertices.indices = geometry.indices;
    vertices.applyToMesh(mesh);
    if (LAMP_KINDS.has(kind)) {
      const shade = this.shadeMaterial(kind);
      shade.diffuseTexture = material.diffuseTexture;
      mesh.material = shade;
    } else {
      mesh.material = material;
    }
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    this.shadows.addShadowCaster(mesh);
    this.ink(mesh);
    const box = this.models.get(kind);
    this.models.set(kind, mesh);
    const standing = this.instanced.get(kind);
    if (standing) {
      mesh.thinInstanceSetBuffer('matrix', standing.matrices, 16, true);
      standing.mesh = mesh;
    } else {
      mesh.setEnabled(false);
    }
    this.refurnish(kind);
    if (box) this.discard(box);
    this.packed.add(kind);
  }

  /** A lit material that shows `atlas`, a decoded texture image, unflipped as glTF's coordinates are. */
  private atlasMaterial(name: string, atlas: ImageData): StandardMaterial {
    const material = new StandardMaterial(name, this.scene);
    material.diffuseTexture = new RawTexture(
      new Uint8Array(atlas.data.buffer),
      atlas.width,
      atlas.height,
      Constants.TEXTUREFORMAT_RGBA,
      this.scene,
      true,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    material.specularColor = Color3.Black();
    lookLit(material, this.lightState);
    return material;
  }

  /**
   * Stands the room's modelled doors, windows, hedges and plantings. Those
   * hung from a wall piece (a door, a window) are one merged mesh parented to
   * that piece's box (a wall, or the building face a window or the roller door is set in), so the camera's cut takes them away with it, lit like
   * the walls and not outlined (a face detail is inked, as its face is); the rest (a hedge, a planting) are one merged
   * mesh on the floor, which casts a shadow and is inked as furniture is.
   */
  private furnishDetails(set: RoomSet, details: readonly Detail[]): void {
    const { plan } = set;
    set.detailCounts = countDetails(details);
    // A detail hung on a box that is not drawn (a face inside its building's wall) hangs from the box that is.
    const owners = surfaceOwners(plan);
    const hostOf = (detail: Detail): string | undefined =>
      detail.host === undefined ? undefined : (owners.get(detail.host) ?? detail.host);
    const hung = (host: string | undefined): host is string =>
      host !== undefined && set.pieces.has(host);
    const hosts = new Set(details.map(hostOf).filter(hung));
    for (const host of hosts) {
      const piece = set.pieces.get(host);
      if (!piece) continue;
      const parent = piece.mesh;
      const parts = details.filter((d) => hostOf(d) === host).flatMap((d) => d.parts);
      const mesh = this.partsMesh(`details.${host}`, parts, centreOf(piece));
      mesh.parent = parent;
      // A building face is inked, and its outline shell is drawn over any pixel that is not
      // the face's own or an inked mesh's, so a detail standing on it must be inked as well.
      if (parent.renderOutline) this.ink(mesh);
    }
    const standing = details.filter((d) => !hung(hostOf(d))).flatMap((d) => d.parts);
    if (standing.length === 0) return;
    const mesh = this.partsMesh('details.standing', standing, ORIGIN);
    mesh.parent = set.root;
    this.shadows.addShadowCaster(mesh);
    this.ink(mesh);
    set.casters.push(mesh);
  }

  /**
   * One mesh of `parts` (boxes in plan metres), each vertex-coloured by its
   * wash and positioned relative to `origin` so it can ride a box centred
   * there. Solid parts go on the shared colour material; glass parts
   * (`ModelPart.glass`) go into a child mesh on the translucent glass material.
   * With no solid parts (the greenhouse door's lone pane) the mesh is an empty
   * parent of the glass.
   */
  private partsMesh(
    name: string,
    parts: readonly (ModelPart | FurniturePart)[],
    origin: Vec3,
  ): Mesh {
    const solids = parts.filter((part) => part.glass !== true);
    const solid =
      solids.length > 0 ? this.mergedParts(name, solids, origin) : new Mesh(name, this.scene);
    solid.material = this.colourMaterial;
    const panes = parts.filter((part) => part.glass === true);
    if (panes.length > 0) {
      const glass = this.mergedParts(`${name}.glass`, panes, origin);
      glass.material = this.glassMaterial;
      glass.parent = solid;
    }
    return solid;
  }

  /**
   * The shape of `part` at the origin: a cylinder, cone, ball, tube or ring in its box when it has a
   * `shape`, else the box, sharp from `CreateBox` or rounded from `roundedBox` when it has a radius.
   */
  private partBox(name: string, part: ModelPart | FurniturePart): Mesh {
    const width = part.x1 - part.x0;
    const height = part.z1 - part.z0;
    const depth = part.y1 - part.y0;
    let shape: ShapeData;
    if (part.shape === 'cylinder') shape = cylinder(width, height, depth);
    else if (part.shape === 'cone') shape = cone(width, height, depth, undefined, part.taper);
    else if (part.shape === 'ball') shape = ball(width, height, depth);
    else if (part.shape === 'ring') shape = torus(width, depth);
    else if (part.shape === 'tube') shape = cylinder(depth, Math.hypot(width, height), depth);
    else if (part.radius === undefined)
      return CreateBox(name, { width, height, depth }, this.scene);
    else shape = roundedBox(width, height, depth, part.radius);
    const vertices = new VertexData();
    vertices.positions = shape.positions;
    vertices.normals = shape.normals;
    vertices.uvs = shape.uvs;
    vertices.indices = shape.indices;
    const mesh = new Mesh(name, this.scene);
    vertices.applyToMesh(mesh);
    if (part.shape === 'tube') {
      // The cylinder stands along Babylon's y; lean it onto the corner-to-corner axis in the x-y plane.
      mesh.rotation.z = Math.atan2(-width, part.rise === false ? -height : height);
      mesh.bakeCurrentTransformIntoVertices();
    }
    return mesh;
  }

  /** One mesh of `parts`, vertex-coloured by wash (details) or object colour (furniture) and positioned relative to `origin`; the caller gives it a material. */
  private mergedParts(
    name: string,
    parts: readonly (ModelPart | FurniturePart)[],
    origin: Vec3,
  ): Mesh {
    const boxes = parts.map((part, n) => {
      const box = this.partBox(`${name}.${String(n)}`, part);
      const centre = toBabylon({
        x: (part.x0 + part.x1) / 2 - origin.x,
        y: (part.y0 + part.y1) / 2 - origin.y,
        z: (part.z0 + part.z1) / 2 - origin.z,
      });
      box.position.set(centre.x, centre.y, centre.z);
      box.bakeCurrentTransformIntoVertices();
      const { r, g, b } = partColour(part);
      const rgba = [r, g, b, 1];
      box.setVerticesData(
        VertexBuffer.ColorKind,
        Float32Array.from({ length: box.getTotalVertices() * 4 }, (_, i) => rgba[i % 4] ?? 1),
      );
      return box;
    });
    const mesh = Mesh.MergeMeshes(boxes, true);
    if (!mesh) throw new Error(`${name} has no parts`);
    mesh.name = name;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    return mesh;
  }

  /**
   * Draws `mesh` with the ink outline (`LOOK.ink`) in the width the canvas's size gives; Babylon
   * outlines thin instances in the same one draw. The outline grows in the mesh's own units, so a
   * mesh drawn at `scale` metres a unit gets a width of `1 / scale` of them.
   */
  private ink(mesh: AbstractMesh, scale = 1): void {
    mesh.renderOutline = true;
    mesh.outlineColor = new Color3(...unitRgb(LOOK.ink));
    mesh.outlineWidth = this.outlineWidth / scale;
  }

  /** Disposes a mesh that may cast a shadow, taking it off the shadow map's list first. */
  private discard(mesh: Mesh): void {
    this.shadows.removeShadowCaster(mesh);
    mesh.dispose();
  }

  /** Disposes a standing tree and its parts. */
  private discardTree(planted: Planted): void {
    for (const part of planted.parts) this.shadows.removeShadowCaster(part);
    planted.root.dispose();
  }

  /**
   * Draws the weather field the 2D world steps, or none: one small unlit quad
   * per particle, thin-instanced from one plane, turned to face the camera's
   * heading and tinted (alpha included) by the instance colour. The field is
   * the only model; this reads its particles each frame and keeps no physics.
   */
  private sky(field: WeatherField | undefined): void {
    this.weatherKind = weatherKind(field);
    if (!field) {
      this.weatherMesh?.dispose(false, true);
      this.weatherMesh = undefined;
      this.weatherParts = undefined;
      return;
    }
    const sprites = weatherSprites(field);
    this.weatherMesh ??= this.weatherQuad();
    const mesh = this.weatherMesh;
    if (this.weatherParts !== field.parts) {
      this.weatherParts = field.parts;
      this.weatherMatrices = new Float32Array(sprites.length * 16);
      this.weatherColours = new Float32Array(sprites.length * 4);
      mesh.thinInstanceSetBuffer('matrix', this.weatherMatrices, 16, false);
      mesh.thinInstanceSetBuffer('color', this.weatherColours, 4, false);
    }
    // A plane faces -z; turning it about the vertical by this puts that face toward the camera.
    const yaw = Math.atan2(-Math.cos(this.camera.alpha), -Math.sin(this.camera.alpha));
    sprites.forEach((sprite, n) => {
      const at = toBabylon(sprite);
      Matrix.Compose(
        new Vector3(sprite.size, sprite.size, 1),
        Quaternion.RotationYawPitchRoll(yaw, 0, sprite.roll),
        new Vector3(at.x, at.y, at.z),
      ).copyToArray(this.weatherMatrices, n * 16);
      const { r, g, b } = washHex(sprite.colour);
      this.weatherColours.set([r, g, b, sprite.alpha], n * 4);
    });
    mesh.thinInstanceBufferUpdated('matrix');
    mesh.thinInstanceBufferUpdated('color');
  }

  /** The unit plane the weather's particles are instances of: unlit, white, blended by the instance colour's alpha, never a shadow caster. */
  private weatherQuad(): Mesh {
    const mesh = CreatePlane('weather', { size: 1 }, this.scene);
    const material = new StandardMaterial('weather', this.scene);
    material.disableLighting = true;
    material.emissiveColor = Color3.White();
    material.backFaceCulling = false;
    mesh.material = material;
    mesh.hasVertexAlpha = true;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    return mesh;
  }

  /** Lays the canvas over the game's and resizes the backing when the game's canvas moved or changed size. */
  private fit(): void {
    const rect = this.host.getBoundingClientRect();
    const size = `${String(rect.left)} ${String(rect.top)} ${String(rect.width)} ${String(rect.height)}`;
    if (size === this.size) return;
    this.size = size;
    Object.assign(this.canvas.style, {
      left: `${String(rect.left)}px`,
      top: `${String(rect.top)}px`,
      width: `${String(rect.width)}px`,
      height: `${String(rect.height)}px`,
    });
    this.engine.resize();
    this.outlineWidth = outlineWidthMetres(RADIUS_DEFAULT, this.camera.fov, rect.height);
    for (const mesh of this.scene.meshes) {
      if (mesh.renderOutline) mesh.outlineWidth = this.outlineWidth;
    }
    for (const mesh of this.body?.meshes ?? []) this.ink(mesh, this.bodyScale());
  }
}
