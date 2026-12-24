import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { branchPoint, trunkFrameAt, trunkRadiusAt } from '../sim/geometry';
import { styleNote } from '../sim/grannyNotes';
import { createTree } from '../sim/tree';
import type { BonsaiTree, Vec3 } from '../sim/types';
import {
  DEFAULT_DISTANCE,
  DEFAULT_PITCH,
  DEFAULT_YAW,
  FOV_DEGREES,
  ZOOM_MAX,
  cameraEye,
  targetZForTree,
  type OrbitCamera,
} from './camera';
import {
  BACKDROP_CSS_PX_PER_TEXEL,
  BACKDROP_MEAN_RGB,
  BACKDROP_TEXTURE_PX,
  GROUND_DISC_PX,
  GROUND_GAP,
  GROUND_HALF,
  GROUND_RADIUS,
  GROUND_TEXTURE_SIZE,
  POT_RIM_RADIUS,
  backdropTint,
  groundShadowPx,
  groundTexturePx,
  groundZ,
  potShadow,
  shadowOffset,
} from './ground';
import {
  FOOT_H,
  POT_ATLAS_PX,
  POT_DEPTH,
  POT_R_TOP,
  POT_UV_REGIONS,
  type PotUvRegion,
} from './potGeometry';
import { LIGHT_DIRECTION, SURROUND_RGB } from './toon';

const here = (file: string): string => new URL(file, import.meta.url).pathname;

/** A bare, straight juniper trunk `heightCm` tall. */
function straight(heightCm: number): BonsaiTree {
  const tree = createTree('juniper', 'seed', 0);
  tree.trunk.heightCm = heightCm;
  return tree;
}

/** Points along the trunk's centre line with its radius there, then along each branch with none. */
function treePoints(tree: BonsaiTree): { p: Vec3; radius: number }[] {
  const points = Array.from({ length: 401 }, (_, i) => ({
    p: trunkFrameAt(tree, i / 400).pos,
    radius: trunkRadiusAt(tree.trunk, i / 400),
  }));
  for (const branch of tree.branches) {
    for (let i = 0; i <= 40; i++) points.push({ p: branchPoint(tree, branch, i / 40), radius: 0 });
  }
  return points;
}

/** An 8-bit RGB or RGBA, non-interlaced PNG's pixels, as `art/inked/canvas.mjs` writes them. */
function readPng(file: string): {
  width: number;
  height: number;
  channels: number;
  data: Uint8Array;
} {
  const bytes = readFileSync(file);
  let offset = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Buffer[] = [];
  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const body = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[12] !== 0) throw new Error('only 8-bit, non-interlaced PNGs');
      channels = body[9] === 6 ? 4 : body[9] === 2 ? 3 : 0;
      if (channels === 0) throw new Error('only RGB or RGBA PNGs');
    } else if (type === 'IDAT') idat.push(body);
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const data = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x] ?? 0;
      const a = x >= channels ? (data[y * stride + x - channels] ?? 0) : 0;
      const b = y > 0 ? (data[(y - 1) * stride + x] ?? 0) : 0;
      const c = x >= channels && y > 0 ? (data[(y - 1) * stride + x - channels] ?? 0) : 0;
      let predicted = 0;
      if (filter === 1) predicted = a;
      else if (filter === 2) predicted = b;
      else if (filter === 3) predicted = Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      data[y * stride + x] = (v + predicted) & 0xff;
    }
  }
  return { width, height, channels, data };
}

describe('the ground', () => {
  it('is comfortably wider than the pot', () => {
    expect(POT_RIM_RADIUS).toBeCloseTo(0.456, 12);
    expect(GROUND_RADIUS).toBeCloseTo(1.6 * POT_RIM_RADIUS, 12);
  });

  it('lies just under the pot base, the footed pot standing taller', () => {
    expect(groundZ(0)).toBeCloseTo(-POT_DEPTH - GROUND_GAP, 12);
    expect(groundZ(1)).toBeCloseTo(-POT_DEPTH - FOOT_H - GROUND_GAP, 12);
    expect(groundZ(0, 'round')).toBe(groundZ(0));
    // A cascade pot of 16 cm and a slab of 2 cm, at DISPLAY_SCALE 4.
    expect(groundZ(0, 'cascade')).toBeCloseTo(-0.64 - GROUND_GAP, 12);
    expect(groundZ(1, 'slab')).toBeCloseTo(-(0.08 + 0.048) - GROUND_GAP, 12);
    expect(GROUND_GAP).toBeGreaterThan(0);
    expect(GROUND_GAP).toBeLessThan(0.01);
  });

  it('lays its texture so the drawn disc lands at the ground radius', () => {
    expect(GROUND_TEXTURE_SIZE).toBe(64);
    expect(GROUND_DISC_PX).toBe(29);
    expect(groundTexturePx(0, 0)).toEqual({ px: 32, py: 32 });
    expect(groundTexturePx(GROUND_RADIUS, 0).px).toBeCloseTo(32 + GROUND_DISC_PX, 9);
    expect(groundTexturePx(0, GROUND_RADIUS).py).toBeCloseTo(32 - GROUND_DISC_PX, 9);
    expect(groundTexturePx(GROUND_HALF, -GROUND_HALF)).toEqual({ px: 64, py: 64 });
  });

  it('is a 256 art px, power-of-two, cut-out texture', () => {
    const png = readPng(here('./ground.png'));
    expect(png.width).toBe(GROUND_TEXTURE_SIZE * 4);
    expect(png.height).toBe(GROUND_TEXTURE_SIZE * 4);
    expect(png.channels).toBe(4);
    // The corners are cut away, the centre is opaque.
    expect(png.data[3]).toBe(0);
    const centre = ((png.height / 2) * png.width + png.width / 2) * 4 + 3;
    expect(png.data[centre]).toBe(255);
  });
});

describe('the pot shadow', () => {
  it('falls away from the light, further for a higher point', () => {
    const low = shadowOffset(0.1);
    const high = shadowOffset(0.2);
    expect(low.x * LIGHT_DIRECTION.x + low.y * LIGHT_DIRECTION.y).toBeLessThan(0);
    expect(high.x).toBeCloseTo(2 * low.x, 12);
    expect(high.y).toBeCloseTo(2 * low.y, 12);
    expect(low.z).toBe(0);
    expect(shadowOffset(0)).toEqual({ x: -0, y: -0, z: 0 });
  });

  it('follows the slope of the light', () => {
    const offset = shadowOffset(1.6, { x: 1, y: 0.4, z: 1.6 });
    expect(offset.x).toBeCloseTo(-1, 12);
    expect(offset.y).toBeCloseTo(-0.4, 12);
    expect(() => shadowOffset(1, { x: 1, y: 0, z: 0 })).toThrow();
  });

  it('pools round the pot, centred where its mid-height falls', () => {
    const pool = potShadow();
    const offset = shadowOffset(POT_DEPTH / 2);
    expect(pool.x).toBeCloseTo(offset.x, 12);
    expect(pool.y).toBeCloseTo(offset.y, 12);
    expect(pool.radius).toBeGreaterThan(POT_RIM_RADIUS);
    expect(Math.hypot(pool.x, pool.y) + pool.radius).toBeLessThan(GROUND_RADIUS);
  });

  it('pins the pool art/inked/viewer.mjs draws', () => {
    expect(groundShadowPx()).toEqual({ cx: 31.66, cy: 34.36, r: 20.51 });
    const generator = readFileSync(here('../../art/inked/viewer.mjs'), 'utf8');
    expect(generator).toContain('shadow: { cx: 31.66, cy: 34.36, r: 20.51 }');
    expect(generator).toContain(`size: ${String(GROUND_TEXTURE_SIZE)},`);
    expect(generator).toContain(`disc: ${String(GROUND_DISC_PX)},`);
  });
});

describe('the backdrop', () => {
  it('is one grain period, shown a texel to a CSS pixel', () => {
    expect(BACKDROP_TEXTURE_PX).toBe(256);
    expect(BACKDROP_CSS_PX_PER_TEXEL).toBe(1);
  });

  it('pins the mean of the texture as drawn', () => {
    const png = readPng(here('./backdrop.png'));
    expect(png.width).toBe(BACKDROP_TEXTURE_PX);
    expect(png.height).toBe(BACKDROP_TEXTURE_PX);
    const sum = [0, 0, 0];
    for (let i = 0; i < png.data.length; i += png.channels) {
      for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (png.data[i + c] ?? 0);
    }
    const n = png.width * png.height;
    const [r, g, b] = sum.map((s) => Math.round(s / n));
    expect({ r, g, b }).toEqual(BACKDROP_MEAN_RGB);
  });

  it('is tinted so its mean lands on the surround', () => {
    const tint = backdropTint();
    expect(BACKDROP_MEAN_RGB.r * tint.r).toBeCloseTo(SURROUND_RGB.r, 9);
    expect(BACKDROP_MEAN_RGB.g * tint.g).toBeCloseTo(SURROUND_RGB.g, 9);
    expect(BACKDROP_MEAN_RGB.b * tint.b).toBeCloseTo(SURROUND_RGB.b, 9);
    for (const k of [tint.r, tint.g, tint.b]) {
      expect(k).toBeGreaterThan(0);
      expect(k).toBeLessThan(1);
    }
    expect(() => backdropTint({ r: 0, g: 1, b: 1 })).toThrow();
  });
});

describe('the Real finish textures', () => {
  /** The mean of channel `c` over the texels, 0 to 1. */
  function meanOf(png: ReturnType<typeof readPng>, c: number): number {
    let sum = 0;
    for (let i = 0; i < png.data.length; i += png.channels) sum += png.data[i + c] ?? 0;
    return sum / (png.width * png.height) / 255;
  }

  /** The column where the slab's cut-out disc ends along the middle row. */
  function slabEdge(png: ReturnType<typeof readPng>): number {
    let x = png.width / 2;
    while ((png.data[((png.height / 2) * png.width + x) * 4 + 3] ?? 0) > 0) x += 1;
    return x;
  }

  /** The mean absolute difference, per channel in 0 to 1, between two lines of texels given as offsets of their first texel and their step. */
  function lineGap(
    png: ReturnType<typeof readPng>,
    a: { start: number; step: number },
    b: { start: number; step: number },
    count: number,
  ): number {
    let sum = 0;
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < png.channels; c++) {
        const p = (a.start + i * a.step) * png.channels + c;
        const q = (b.start + i * b.step) * png.channels + c;
        sum += Math.abs((png.data[p] ?? 0) - (png.data[q] ?? 0));
      }
    }
    return sum / (count * png.channels) / 255;
  }

  it.each(['./realBark.png', './realBarkNormal.png'])(
    'tiles %s: its opposite edges meet as neighbours do',
    (file) => {
      const png = readPng(here(file));
      const { width, height } = png;
      const columns = (x: number) => ({ start: x, step: width });
      const rows = (y: number) => ({ start: y * width, step: 1 });
      // Plain RepeatWrapping puts the last column beside the first, the bottom row beside the top.
      const seamX = lineGap(png, columns(0), columns(width - 1), height);
      const seamY = lineGap(png, rows(0), rows(height - 1), width);
      const insideX = lineGap(png, columns(width / 2), columns(width / 2 + 1), height);
      const insideY = lineGap(png, rows(height / 2), rows(height / 2 + 1), width);
      expect(seamX).toBeLessThanOrEqual(Math.max(insideX * 1.5, 0.02));
      expect(seamY).toBeLessThanOrEqual(Math.max(insideY * 1.5, 0.02));
    },
  );

  it('lays the slab out as the Inked one, cut out the same way', () => {
    const inked = readPng(here('./ground.png'));
    const real = readPng(here('./realGround.png'));
    expect([real.width, real.height, real.channels]).toEqual([inked.width, inked.height, 4]);
    expect(real.data[3]).toBe(0);
    const centre = ((real.height / 2) * real.width + real.width / 2) * 4 + 3;
    expect(real.data[centre]).toBe(255);
    // The Inked disc wobbles a few art px; the Real one is a true circle.
    expect(Math.abs(slabEdge(real) - slabEdge(inked))).toBeLessThanOrEqual(4);
  });

  it('lands its backdrop on the Inked one mean, at the same size', () => {
    const png = readPng(here('./realBackdrop.png'));
    expect([png.width, png.height]).toEqual([BACKDROP_TEXTURE_PX, BACKDROP_TEXTURE_PX]);
    const [r, g, b] = [0, 1, 2].map((c) => Math.round(meanOf(png, c) * 255));
    expect({ r, g, b }).toEqual(BACKDROP_MEAN_RGB);
  });

  it('keeps the bark bright and the leaf cards a darker half, both near neutral, for the vertex tint', () => {
    for (const [file, lo, hi] of [
      ['./realBark.png', 0.7, 1],
      ['./realLeafCards.png', 0.42, 0.58],
    ] as const) {
      const png = readPng(here(file));
      const means = [0, 1, 2].map((c) => meanOf(png, c));
      expect(Math.min(...means)).toBeGreaterThan(lo);
      expect(Math.max(...means)).toBeLessThan(hi);
      expect(Math.max(...means) - Math.min(...means)).toBeLessThan(0.1);
    }
  });

  it('breaks the leaf spray up: a third or more of the card is open', () => {
    const cards = readPng(here('./realLeafCards.png'));
    let open = 0;
    for (let i = 3; i < cards.data.length; i += 4) if ((cards.data[i] ?? 0) < 128) open += 1;
    expect(open / (cards.width * cards.height)).toBeGreaterThan(0.33);
  });

  /** The mean of channel `c` over the pot atlas region `r` (uv, v up), 0 to 1, and its spread (standard deviation). */
  function regionStats(
    png: ReturnType<typeof readPng>,
    r: PotUvRegion,
    c: number,
  ): { mean: number; spread: number } {
    const values: number[] = [];
    for (
      let y = Math.round((1 - r.v1) * png.height);
      y < Math.round((1 - r.v0) * png.height);
      y++
    ) {
      for (let x = Math.round(r.u0 * png.width); x < Math.round(r.u1 * png.width); x++) {
        values.push((png.data[(y * png.width + x) * png.channels + c] ?? 0) / 255);
      }
    }
    const mean = values.reduce((a, v) => a + v, 0) / values.length;
    const spread = Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length);
    return { mean, spread };
  }

  it('makes the pot soil an earthy brown, white outside its circle', () => {
    const atlas = readPng(here('./realPot.png'));
    const [r = 0, g = 0, b = 0] = [0, 1, 2].map(
      (c) => regionStats(atlas, POT_UV_REGIONS.soil, c).mean,
    );
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(r).toBeLessThan(0.8);
    // The soil's bottom left corner, outside its circle.
    const i = (atlas.height - 1) * atlas.width * atlas.channels;
    expect([atlas.data[i], atlas.data[i + 1], atlas.data[i + 2]]).toEqual([255, 255, 255]);
  });

  it('keeps the pot atlas near white and neutral where the clay and glaze are, so vertex colours give the hue', () => {
    const atlas = readPng(here('./realPot.png'));
    expect([atlas.width, atlas.height]).toEqual([POT_ATLAS_PX, POT_ATLAS_PX]);
    for (const [region, lo, hi, spreadLo, spreadHi] of [
      [POT_UV_REGIONS.clay, 0.9, 0.96, 0.025, 0.06],
      [POT_UV_REGIONS.glaze, 0.95, 1, 0.002, 0.02],
    ] as const) {
      const stats = [0, 1, 2].map((c) => regionStats(atlas, region, c));
      for (const { mean, spread } of stats) {
        expect(mean).toBeGreaterThan(lo);
        expect(mean).toBeLessThan(hi);
        expect(spread).toBeGreaterThan(spreadLo);
        expect(spread).toBeLessThan(spreadHi);
      }
      expect(stats[0]?.mean).toBeCloseTo(stats[2]?.mean ?? 0, 9);
    }
  });

  it('makes the clay rough, the soil rougher and the glaze smooth', () => {
    const rough = readPng(here('./realPotRoughness.png'));
    const clay = regionStats(rough, POT_UV_REGIONS.clay, 1);
    const glaze = regionStats(rough, POT_UV_REGIONS.glaze, 1);
    const soil = regionStats(rough, POT_UV_REGIONS.soil, 1);
    expect(clay.mean).toBeGreaterThan(0.87);
    expect(clay.mean).toBeLessThan(0.93);
    expect(glaze.mean).toBeGreaterThan(0.22);
    expect(glaze.mean).toBeLessThan(0.3);
    expect(soil.mean).toBe(1);
    expect(clay.spread).toBeGreaterThan(0);
  });

  it('draws the leaf atlas as large as the Inked one and the normal map as the bark', () => {
    const atlas = readPng(here('./leafCards.png'));
    const cards = readPng(here('./realLeafCards.png'));
    expect([cards.width, cards.height]).toEqual([atlas.width, atlas.height]);
    const bark = readPng(here('./realBark.png'));
    const normal = readPng(here('./realBarkNormal.png'));
    expect([normal.width, normal.height]).toEqual([bark.width, bark.height]);
    // A tangent-space normal points mostly out of the surface.
    expect(meanOf(normal, 2)).toBeGreaterThan(0.9);
  });
});

/** Whether world point `p` (tree space; the mirror does not change what fits) lies inside the view of `cam` at `aspect`. */
function inView(cam: OrbitCamera, aspect: number, p: Vec3): boolean {
  const eye = cameraEye(cam);
  const f = { x: cam.target.x - eye.x, y: cam.target.y - eye.y, z: cam.target.z - eye.z };
  const fl = Math.hypot(f.x, f.y, f.z);
  const fw = { x: f.x / fl, y: f.y / fl, z: f.z / fl };
  const right = { x: fw.y, y: -fw.x, z: 0 };
  const rl = Math.hypot(right.x, right.y);
  const rt = { x: right.x / rl, y: right.y / rl, z: 0 };
  const up = {
    x: rt.y * fw.z - rt.z * fw.y,
    y: rt.z * fw.x - rt.x * fw.z,
    z: rt.x * fw.y - rt.y * fw.x,
  };
  const d = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
  const depth = d.x * fw.x + d.y * fw.y + d.z * fw.z;
  const sx = d.x * rt.x + d.y * rt.y + d.z * rt.z;
  const sy = d.x * up.x + d.y * up.y + d.z * up.z;
  const t = Math.tan(((FOV_DEGREES / 2) * Math.PI) / 180);
  return depth > 0 && Math.abs(sy / depth) <= t && Math.abs(sx / depth) <= t * aspect;
}

describe('the ground in frame', () => {
  // The desktop project's 16:9 and the S22 landscape's 824 x 384.
  const aspects = [1280 / 720, 824 / 384];
  const rim = Array.from({ length: 72 }, (_, i) => (i / 72) * 2 * Math.PI);

  it('fits whole at the default and the farthest zoom, a 25 cm tree in either pot', () => {
    for (const distance of [DEFAULT_DISTANCE, ZOOM_MAX]) {
      for (const tier of [0, 1] as const) {
        const cam: OrbitCamera = {
          yaw: DEFAULT_YAW,
          pitch: DEFAULT_PITCH,
          distance,
          target: { x: 0, y: 0, z: targetZForTree(straight(25)) },
        };
        for (const aspect of aspects) {
          for (const a of rim) {
            const p = {
              x: Math.cos(a) * GROUND_RADIUS,
              y: Math.sin(a) * GROUND_RADIUS,
              z: groundZ(tier),
            };
            expect(inView(cam, aspect, p)).toBe(true);
          }
        }
      }
    }
  });
});

describe('a cascade over the edge', () => {
  const cascade = (): BonsaiTree => {
    const good = styleNote('cascade').examples.find((e) => e.kind === 'good');
    if (good === undefined) throw new Error('no good cascade example');
    return good.tree;
  };

  it("hangs the notebook's good cascade over the rim and down outside the pot and the stand", () => {
    const tree = cascade();
    for (const tier of [0, 1] as const) {
      for (const { p, radius } of treePoints(tree)) {
        const r = Math.hypot(p.x, p.y);
        if (r - radius < POT_RIM_RADIUS) {
          // Inside the rim it stands on the soil; over the rim it passes above it.
          expect(r + radius <= POT_R_TOP ? p.z : p.z - radius).toBeGreaterThanOrEqual(0);
        } else if (r - radius < GROUND_RADIUS) {
          expect(p.z - radius).toBeGreaterThan(groundZ(tier));
        }
      }
    }
    const tip = trunkFrameAt(tree, 1).pos;
    expect(tip.z).toBeLessThan(groundZ(1));
    expect(Math.hypot(tip.x, tip.y)).toBeGreaterThan(GROUND_RADIUS);
  });

  it('frames the whole cascade and its stand at the default camera, from every side the spin buttons reach', () => {
    const tree = cascade();
    const points = [
      ...treePoints(tree).map(({ p }) => p),
      ...Array.from({ length: 72 }, (_, i) => {
        const a = (i / 72) * 2 * Math.PI;
        return { x: Math.cos(a) * GROUND_RADIUS, y: Math.sin(a) * GROUND_RADIUS, z: groundZ(1) };
      }),
    ];
    // The notebook's preview is about as wide as it is tall; the full viewer is landscape.
    for (const aspect of [0.8, 1, 824 / 384]) {
      for (let yaw = DEFAULT_YAW; yaw < DEFAULT_YAW + 360; yaw += 20) {
        const cam: OrbitCamera = {
          yaw,
          pitch: DEFAULT_PITCH,
          distance: DEFAULT_DISTANCE,
          target: { x: 0, y: 0, z: targetZForTree(tree) },
        };
        for (const p of points) {
          expect(inView(cam, aspect, p), `aspect ${String(aspect)}, yaw ${String(yaw)}`).toBe(true);
        }
      }
    }
  });
});
