import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLAYER_HALF } from '../world/doors';
import {
  AVATAR_SCALE,
  BODY_HALF_WIDTH,
  BODY_HALF_WIDTH_MODEL,
  BODY_SCALE,
  PLAYER_CLIPS,
  sampleTrack,
} from './character';
import { readClips, readGlb, type Clip, type Glb } from './glb';
import { BODY_HALF } from './move';

/** The skinned body measured from the files: the Rogue posed by a clip, as the renderer's skeleton poses it. */

interface Node {
  readonly name?: string;
  readonly children?: readonly number[];
  readonly translation?: readonly number[];
  readonly rotation?: readonly number[];
  readonly scale?: readonly number[];
}
interface Accessor {
  readonly count: number;
  readonly bufferView: number;
  readonly byteOffset?: number;
}
interface Json {
  readonly nodes: readonly Node[];
  readonly skins: readonly {
    readonly joints: readonly number[];
    readonly inverseBindMatrices: number;
  }[];
  readonly accessors: readonly Accessor[];
  readonly bufferViews: readonly { readonly byteOffset?: number; readonly byteStride?: number }[];
  readonly meshes: readonly {
    readonly primitives: readonly { readonly attributes: Readonly<Record<string, number>> }[];
  }[];
}

function glbFile(path: string): Glb {
  const bytes = readFileSync(new URL(`./player/${path}`, import.meta.url));
  return readGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

type Mat = readonly number[];

/** Column-major 4x4 product `a * b`. */
function mul(a: Mat, b: Mat): number[] {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) {
        out[c * 4 + r] = (out[c * 4 + r] ?? 0) + (a[k * 4 + r] ?? 0) * (b[c * 4 + k] ?? 0);
      }
    }
  }
  return out;
}

/** The matrix of a node's translation, rotation (a quaternion) and scale. */
function compose(t: readonly number[], q: readonly number[], s: readonly number[]): number[] {
  const [x = 0, y = 0, z = 0, w = 1] = q;
  const [sx = 1, sy = 1, sz = 1] = s;
  return [
    (1 - 2 * (y * y + z * z)) * sx,
    2 * (x * y + z * w) * sx,
    2 * (x * z - y * w) * sx,
    0,
    2 * (x * y - z * w) * sy,
    (1 - 2 * (x * x + z * z)) * sy,
    2 * (y * z + x * w) * sy,
    0,
    2 * (x * z + y * w) * sz,
    2 * (y * z - x * w) * sz,
    (1 - 2 * (x * x + y * y)) * sz,
    0,
    t[0] ?? 0,
    t[1] ?? 0,
    t[2] ?? 0,
    1,
  ];
}

const body = glbFile('rogue.glb');
const json = body.json as unknown as Json;
const clips = readClips(glbFile('animations.glb'));
const skin = json.skins[0];
const primitive = json.meshes[0]?.primitives[0];

/** Reads `count` elements of `width` floats or bytes from an accessor of the body's one interleaved buffer. */
function attribute(name: string, width: number, bytes: 1 | 4): number[] {
  const accessor = json.accessors[primitive?.attributes[name] ?? -1];
  const view = json.bufferViews[accessor?.bufferView ?? -1];
  const start = (view?.byteOffset ?? 0) + (accessor?.byteOffset ?? 0);
  const stride = view?.byteStride ?? width * bytes;
  const out: number[] = [];
  for (let i = 0; i < (accessor?.count ?? 0); i++) {
    for (let k = 0; k < width; k++) {
      const at = start + i * stride + k * bytes;
      out.push(bytes === 1 ? body.bin.getUint8(at) : body.bin.getFloat32(at, true));
    }
  }
  return out;
}

const positions = attribute('POSITION', 3, 4);
const joints = attribute('JOINTS_0', 4, 1);
const weights = attribute('WEIGHTS_0', 4, 4);
const inverseBind = (() => {
  const accessor = json.accessors[skin?.inverseBindMatrices ?? -1];
  const view = json.bufferViews[accessor?.bufferView ?? -1];
  const start = (view?.byteOffset ?? 0) + (accessor?.byteOffset ?? 0);
  return Array.from({ length: (accessor?.count ?? 0) * 16 }, (_, i) =>
    body.bin.getFloat32(start + i * 4, true),
  );
})();

const parents = new Map<number, number>();
json.nodes.forEach((node, i) => node.children?.forEach((child) => parents.set(child, i)));

/** The body's vertices, [x, y, z] in the model's units, posed by `clip` at `time` (the bind pose when there is none). */
function posed(clip: Clip | undefined, time: number): number[][] {
  const local = json.nodes.map((node) => {
    const tracks = node.name === undefined ? undefined : clip?.nodes.get(node.name);
    const q = tracks?.rotation
      ? sampleTrack(tracks.rotation, 4, time, clip?.duration ?? 1)
      : (node.rotation ?? [0, 0, 0, 1]);
    const t = tracks?.translation
      ? sampleTrack(tracks.translation, 3, time, clip?.duration ?? 1)
      : (node.translation ?? [0, 0, 0]);
    return compose(t, q, node.scale ?? [1, 1, 1]);
  });
  const world = (i: number): number[] => {
    const parent = parents.get(i);
    return parent === undefined ? (local[i] ?? []) : mul(world(parent), local[i] ?? []);
  };
  const skinMatrices = (skin?.joints ?? []).map((joint, k) =>
    mul(world(joint), inverseBind.slice(k * 16, k * 16 + 16)),
  );
  const out: number[][] = [];
  for (let i = 0; i < positions.length / 3; i++) {
    const [px = 0, py = 0, pz = 0] = positions.slice(i * 3, i * 3 + 3);
    const v = [0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const weight = weights[i * 4 + k] ?? 0;
      const m = skinMatrices[joints[i * 4 + k] ?? 0] ?? [];
      for (let a = 0; a < 3; a++) {
        v[a] =
          (v[a] ?? 0) +
          weight *
            ((m[a] ?? 0) * px + (m[4 + a] ?? 0) * py + (m[8 + a] ?? 0) * pz + (m[12 + a] ?? 0));
      }
    }
    out.push(v);
  }
  return out;
}

/** The widest the body reaches to either side of its middle (x), over a clip's cycle, in model units. */
function halfWidth(clipName: string | undefined): number {
  const clip = clipName === undefined ? undefined : clips.get(clipName);
  const times =
    clip === undefined ? [0] : Array.from({ length: 21 }, (_, i) => (i / 20) * clip.duration);
  return times.reduce(
    (most, t) => posed(clip, t).reduce((m, v) => Math.max(m, Math.abs(v[0] ?? 0)), most),
    0,
  );
}

describe('the body the player collides as', () => {
  it('poses as the bind pose does with no clip: arms out, 0.97 each side', () => {
    expect(halfWidth(undefined)).toBeCloseTo(0.972, 2);
  });

  it('reaches 0.61 model units to a side in Idle_A, shoulders and arms: BODY_HALF_WIDTH_MODEL', () => {
    expect(halfWidth(PLAYER_CLIPS.idle)).toBeCloseTo(BODY_HALF_WIDTH_MODEL, 2);
  });

  it('grazes by a few cm in the arms of a walk or run, which the box does not follow', () => {
    for (const gait of [PLAYER_CLIPS.walk, PLAYER_CLIPS.run]) {
      const over = (halfWidth(gait) - BODY_HALF_WIDTH_MODEL) * BODY_SCALE * AVATAR_SCALE;
      expect(over).toBeGreaterThan(0);
      expect(over).toBeLessThan(0.06);
    }
  });

  it('is 0.339 m drawn and 10.86 px in the room, inside the 12 px a door landing clears', () => {
    expect(BODY_HALF_WIDTH).toBeCloseTo(0.339, 3);
    expect(BODY_HALF).toBeCloseTo(10.86, 2);
    expect(BODY_HALF).toBeLessThanOrEqual(PLAYER_HALF);
  });
});
