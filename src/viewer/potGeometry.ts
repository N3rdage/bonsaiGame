/**
 * Pot mesh as flat triangle-list arrays, ready to feed a three.js
 * BufferGeometry. Pure: no three.js import, so it is unit-tested in Node.
 *
 * Ported from `_draw_pot`, `_pot_quad` and `_pot_box` in
 * archive/gamemaker/objects/obj_viewer_3d/Draw_0.gml. Z-up, soil surface at
 * z=0, base below. Drawn from both sides, so winding order does not matter;
 * every vertex carries its face's outward normal instead. Each shape's size
 * comes from `POT_DIMENSIONS` (src/sim/pots.ts), in cm, scaled here.
 */

import type { PotShape, PotTier, Vec3 } from '../sim/types';
import { DISPLAY_SCALE } from '../sim/geometry';
import { POT_DIMENSIONS } from '../sim/pots';
import { dcos, dsin } from '../sim/vec3';
import { TriangleList, unit, type MeshArrays } from './meshArrays';
import { SOIL_RGB, potPalette, realRim, type Rgb } from './potPalette';

/** A pot shape's dimensions in display units (cm to metres, times DISPLAY_SCALE); `aspect` is a ratio. */
export interface PotDisplayDims {
  rTop: number;
  rBot: number;
  depth: number;
  lip: number;
  lipH: number;
  soilZ: number;
  rSoil: number;
  footHalf: number;
  footH: number;
  aspect: number;
}

export function potDisplayDims(shape: PotShape): PotDisplayDims {
  const d = POT_DIMENSIONS[shape];
  const u = (cm: number): number => (cm / 100) * DISPLAY_SCALE;
  return {
    rTop: u(d.rTopCm),
    rBot: u(d.rBotCm),
    depth: u(d.depthCm),
    lip: u(d.lipCm),
    lipH: u(d.lipHCm),
    soilZ: -u(d.soilDropCm),
    rSoil: u(d.rTopCm - d.soilInsetCm),
    footHalf: u(d.footHalfCm),
    footH: u(d.footHCm),
    aspect: d.aspect,
  };
}

const ROUND = potDisplayDims('round');
export const POT_R_TOP = ROUND.rTop;
export const POT_R_BOT = ROUND.rBot;
export const POT_DEPTH = ROUND.depth;
export const POT_LIP = ROUND.lip;
export const POT_LIP_H = ROUND.lipH;
export const POT_SOIL_Z = ROUND.soilZ;
export const POT_R_SOIL = ROUND.rSoil;
export const POT_SEGMENTS = 28;
export const FOOT_HALF = ROUND.footHalf;
export const FOOT_H = ROUND.footH;

/** The Real pot's segments around: enough that the rim reads as a circle. */
export const REAL_POT_SEGMENTS = 72;
/** Quarter-turn steps the Real rim's rounded outer edge is cut into. */
export const REAL_RIM_BEVEL_STEPS = 3;
/** `realPot.png`'s side in texels. */
export const POT_ATLAS_PX = 256;

/** A rectangle of the Real pot texture, in uv (v up). */
export interface PotUvRegion {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/**
 * Where each surface of the Real pot sits in `realPot.png` (and
 * `realPotRoughness.png`, the same layout): the soil bottom left, the fired
 * clay of the unglazed pot bottom right and the glaze of the fancy pot top
 * left; the top right, which nothing maps, repeats the glaze. The wall, rim,
 * base and feet run u around the pot and v down it, so the grain wraps, and
 * every uv stays `POT_REGION_GUTTER_PX` inside its region.
 */
export const POT_UV_REGIONS: Readonly<Record<'soil' | 'clay' | 'glaze', PotUvRegion>> = {
  soil: { u0: 0, v0: 0, u1: 0.5, v1: 0.5 },
  clay: { u0: 0.5, v0: 0, u1: 1, v1: 0.5 },
  glaze: { u0: 0, v0: 0.5, u1: 0.5, v1: 1 },
};

/**
 * The gutter, in atlas texels, between a Real pot region's edge and the UVs
 * mapped into it. A mip level k sample reads half a level-k texel, 2^(k-1)
 * atlas texels, around its uv, so a 4-texel gutter keeps every sample inside
 * its own region down to level 3, where one texel spans 8 atlas texels and a
 * 128-texel region is 16 texels across: clay, glaze and soil never pick up a
 * neighbour's colour or roughness at the sizes the viewer draws a pot.
 */
export const POT_REGION_GUTTER_PX = 4;

/** The uv at fraction (lu, lv) across `region`, `POT_REGION_GUTTER_PX` in from its edges. */
export function regionUv(region: PotUvRegion, lu: number, lv: number): [number, number] {
  const inset = POT_REGION_GUTTER_PX / POT_ATLAS_PX;
  return [
    region.u0 + inset + lu * (region.u1 - region.u0 - 2 * inset),
    region.v0 + inset + lv * (region.v1 - region.v0 - 2 * inset),
  ];
}

/** Options for `buildPotGeometry`. */
export interface PotGeometryOptions {
  /** The Real finish: more segments, a rounded rim and UVs into the pot texture. */
  real?: boolean;
}

/** Body wall 2 + base cap 1 + rim annulus 2 + rim band 2 + soil 1. */
export const TRIANGLES_PER_SEGMENT = 8;
/** Four side quads and a base quad; the top face abuts the pot. */
export const TRIANGLES_PER_FOOT = 10;
export const FOOT_COUNT = 4;

/** A foot hanging from (cx, cy, topZ): four sides and a base (`_pot_box`). */
function box(
  list: TriangleList,
  cx: number,
  cy: number,
  topZ: number,
  half: number,
  h: number,
  side: Rgb,
  base: Rgb,
  region?: PotUvRegion,
): void {
  const z1 = topZ - h;
  const a = { x: cx - half, y: cy - half, z: topZ };
  const b = { x: cx + half, y: cy - half, z: topZ };
  const c = { x: cx + half, y: cy + half, z: topZ };
  const d = { x: cx - half, y: cy + half, z: topZ };
  const a2 = { ...a, z: z1 };
  const b2 = { ...b, z: z1 };
  const c2 = { ...c, z: z1 };
  const d2 = { ...d, z: z1 };
  const faces: [Vec3, Vec3, Vec3, Vec3, Rgb, Vec3][] = [
    [a, b, b2, a2, side, { x: 0, y: -1, z: 0 }],
    [b, c, c2, b2, side, { x: 1, y: 0, z: 0 }],
    [c, d, d2, c2, side, { x: 0, y: 1, z: 0 }],
    [d, a, a2, d2, side, { x: -1, y: 0, z: 0 }],
    [a2, b2, c2, d2, base, DOWN],
  ];
  for (const [p1, p2, p3, p4, colour, n] of faces) {
    if (!region) {
      list.quad(p1, p2, p3, p4, colour, n);
      continue;
    }
    // Each face shows the middle of the region.
    const uv1 = regionUv(region, 0.3, 0.7);
    const uv2 = regionUv(region, 0.7, 0.7);
    const uv3 = regionUv(region, 0.7, 0.3);
    const uv4 = regionUv(region, 0.3, 0.3);
    list.vertex(p1, colour, n, ...uv1);
    list.vertex(p2, colour, n, ...uv2);
    list.vertex(p3, colour, n, ...uv3);
    list.vertex(p1, colour, n, ...uv1);
    list.vertex(p3, colour, n, ...uv3);
    list.vertex(p4, colour, n, ...uv4);
  }
}

const UP: Vec3 = { x: 0, y: 0, z: 1 };
const DOWN: Vec3 = { x: 0, y: 0, z: -1 };

/**
 * The body wall's outward normal at angle (c, s): radial (across the ellipse
 * for an oval plan), tipped down because the wall narrows to the base.
 */
export function wallNormal(c: number, s: number, shape: PotShape = 'round'): Vec3 {
  const { rTop, rBot, depth, aspect } = potDisplayDims(shape);
  const hx = c * aspect;
  return unit({ x: hx * depth, y: s * depth, z: -(rTop - rBot) * Math.hypot(hx, s) });
}

/**
 * The Real glazed pot's inner wall normal along the unit `radial`: inward, and
 * tipped up because the inner wall narrows from the rim to the soil.
 */
export function innerWallNormal(
  radial: Vec3,
  { rTop, rSoil, soilZ }: { rTop: number; rSoil: number; soilZ: number },
): Vec3 {
  return unit({ x: radial.x * soilZ, y: radial.y * soilZ, z: rTop - rSoil });
}

/** The four feet of a fancy pot, hanging from its base. */
function addFeet(
  list: TriangleList,
  dims: PotDisplayDims,
  side: Rgb,
  base: Rgb,
  region?: PotUvRegion,
): void {
  const fr = dims.rBot * 0.62;
  for (let f = 0; f < FOOT_COUNT; f++) {
    const fa = 45 + f * 90;
    box(
      list,
      dcos(fa) * fr,
      dsin(fa) * fr * dims.aspect,
      -dims.depth,
      dims.footHalf,
      dims.footH,
      side,
      base,
      region,
    );
  }
}

type Vertex = [Vec3, Vec3, [number, number]];

/**
 * The Real pot: the same shape as the Inked one, cut finer, with the rim's
 * outer edge rounded off and every surface mapped into its region of the pot
 * texture. The wall's colours and normals are the Inked pot's; the rim is the
 * body colour lifted (`realRim`).
 */
function buildRealPotGeometry(tier: PotTier, shape: PotShape): MeshArrays {
  const pal = potPalette(tier);
  const rimColour = realRim(tier);
  const dims = potDisplayDims(shape);
  const { aspect } = dims;
  const ring = (c: number, s: number, r: number, z: number): Vec3 => ({
    x: c * r,
    y: s * r * aspect,
    z,
  });
  const list = new TriangleList();
  const rOuter = dims.rTop + dims.lip;
  const bevel = 0.6 * Math.min(dims.lip, dims.lipH);
  const surface = POT_UV_REGIONS[tier === 1 ? 'glaze' : 'clay'];
  const onPot = (lu: number, lv: number): [number, number] => regionUv(surface, lu, lv);
  const onSoil = (lu: number, lv: number): [number, number] =>
    regionUv(POT_UV_REGIONS.soil, lu, lv);
  const N = REAL_POT_SEGMENTS;

  // The rim's profile from where the top face starts to turn, over the rounded
  // edge and down the band: ring radius, height, the normal's outward and
  // upward parts, and the v.
  const profile: { r: number; z: number; out: number; up: number; lv: number }[] = [];
  for (let k = 0; k <= REAL_RIM_BEVEL_STEPS; k++) {
    const t = (k / REAL_RIM_BEVEL_STEPS) * (Math.PI / 2);
    profile.push({
      r: rOuter - bevel + bevel * Math.sin(t),
      z: -bevel + bevel * Math.cos(t),
      out: Math.sin(t),
      up: Math.cos(t),
      lv: 1 - 0.08 * (k / REAL_RIM_BEVEL_STEPS),
    });
  }
  profile.push({ r: rOuter, z: -dims.lipH, out: 1, up: 0, lv: 0.88 });

  const quad = (p1: Vertex, p2: Vertex, p3: Vertex, p4: Vertex): void => {
    for (const [p, n, [u, v]] of [p1, p2, p3, p1, p3, p4]) list.vertex(p, rimColour, n, u, v);
  };

  for (let i = 0; i < N; i++) {
    const a1 = (i / N) * 360;
    const a2 = ((i + 1) / N) * 360;
    const c1 = dcos(a1);
    const s1 = dsin(a1);
    const c2 = dcos(a2);
    const s2 = dsin(a2);
    const lu1 = i / N;
    const lu2 = (i + 1) / N;

    const wt1 = ring(c1, s1, dims.rTop, 0);
    const wt2 = ring(c2, s2, dims.rTop, 0);
    const wb1 = ring(c1, s1, dims.rBot, -dims.depth);
    const wb2 = ring(c2, s2, dims.rBot, -dims.depth);
    const n1 = wallNormal(c1, s1, shape);
    const n2 = wallNormal(c2, s2, shape);
    list.vertex(wt1, pal.body, n1, ...onPot(lu1, 0.85));
    list.vertex(wt2, pal.body, n2, ...onPot(lu2, 0.85));
    list.vertex(wb2, pal.bodyLine, n2, ...onPot(lu2, 0.25));
    list.vertex(wt1, pal.body, n1, ...onPot(lu1, 0.85));
    list.vertex(wb2, pal.bodyLine, n2, ...onPot(lu2, 0.25));
    list.vertex(wb1, pal.bodyLine, n1, ...onPot(lu1, 0.25));

    list.vertex({ x: 0, y: 0, z: -dims.depth }, pal.bodyLine, DOWN, ...onPot((lu1 + lu2) / 2, 0.1));
    list.vertex(wb1, pal.bodyLine, DOWN, ...onPot(lu1, 0.25));
    list.vertex(wb2, pal.bodyLine, DOWN, ...onPot(lu2, 0.25));

    // The rim: the top face out to where the edge starts to turn, then one
    // strip per profile step, the normal sweeping from up to outward.
    const radial1 = aspect === 1 ? { x: c1, y: s1, z: 0 } : unit({ x: c1 * aspect, y: s1, z: 0 });
    const radial2 = aspect === 1 ? { x: c2, y: s2, z: 0 } : unit({ x: c2 * aspect, y: s2, z: 0 });
    const on = (
      p: (typeof profile)[number],
      c: number,
      s: number,
      radial: Vec3,
      lu: number,
    ): Vertex => [
      ring(c, s, p.r, p.z),
      unit({ x: radial.x * p.out, y: radial.y * p.out, z: p.up }),
      onPot(lu, p.lv),
    ];
    const first = profile[0];
    if (first) {
      quad(
        [wt1, UP, onPot(lu1, 1)],
        on(first, c1, s1, radial1, lu1),
        on(first, c2, s2, radial2, lu2),
        [wt2, UP, onPot(lu2, 1)],
      );
    }
    for (let k = 1; k < profile.length; k++) {
      const lo = profile[k - 1];
      const hi = profile[k];
      if (!lo || !hi) continue;
      quad(
        on(lo, c1, s1, radial1, lu1),
        on(hi, c1, s1, radial1, lu1),
        on(hi, c2, s2, radial2, lu2),
        on(lo, c2, s2, radial2, lu2),
      );
    }

    if (tier === 1) {
      // The glaze's inner wall, from the rim down to the soil, facing in and up toward the sky, so it takes the shade colour to light to celadon.
      const it1 = ring(c1, s1, dims.rTop, 0);
      const it2 = ring(c2, s2, dims.rTop, 0);
      const ib1 = ring(c1, s1, dims.rSoil, dims.soilZ);
      const ib2 = ring(c2, s2, dims.rSoil, dims.soilZ);
      const m1 = innerWallNormal(radial1, dims);
      const m2 = innerWallNormal(radial2, dims);
      for (const [p, n, lu, lv] of [
        [it1, m1, lu1, 1],
        [ib2, m2, lu2, 0.9],
        [it2, m2, lu2, 1],
        [it1, m1, lu1, 1],
        [ib1, m1, lu1, 0.9],
        [ib2, m2, lu2, 0.9],
      ] as const) {
        list.vertex(p, pal.bodyLine, n, ...onPot(lu, lv));
      }
    }

    list.vertex({ x: 0, y: 0, z: dims.soilZ }, SOIL_RGB, UP, ...onSoil(0.5, 0.5));
    list.vertex(
      ring(c1, s1, dims.rSoil, dims.soilZ),
      SOIL_RGB,
      UP,
      ...onSoil(0.5 + 0.5 * c1, 0.5 + 0.5 * s1),
    );
    list.vertex(
      ring(c2, s2, dims.rSoil, dims.soilZ),
      SOIL_RGB,
      UP,
      ...onSoil(0.5 + 0.5 * c2, 0.5 + 0.5 * s2),
    );
  }

  if (tier === 1) addFeet(list, dims, pal.body, pal.bodyLine, surface);
  return list.build();
}

export function buildPotGeometry(
  tier: PotTier,
  shape: PotShape = 'round',
  { real = false }: PotGeometryOptions = {},
): MeshArrays {
  if (real) return buildRealPotGeometry(tier, shape);
  const pal = potPalette(tier);
  const dims = potDisplayDims(shape);
  const { aspect } = dims;
  const ring = (c: number, s: number, r: number, z: number): Vec3 => ({
    x: c * r,
    y: s * r * aspect,
    z,
  });
  const list = new TriangleList();
  const rOuter = dims.rTop + dims.lip;

  for (let i = 0; i < POT_SEGMENTS; i++) {
    const a1 = (i / POT_SEGMENTS) * 360;
    const a2 = ((i + 1) / POT_SEGMENTS) * 360;
    const c1 = dcos(a1);
    const s1 = dsin(a1);
    const c2 = dcos(a2);
    const s2 = dsin(a2);

    // Body wall, body colour at the top fading to the dark line colour at the base.
    const wt1 = ring(c1, s1, dims.rTop, 0);
    const wt2 = ring(c2, s2, dims.rTop, 0);
    const wb1 = ring(c1, s1, dims.rBot, -dims.depth);
    const wb2 = ring(c2, s2, dims.rBot, -dims.depth);
    const n1 = wallNormal(c1, s1, shape);
    const n2 = wallNormal(c2, s2, shape);
    list.vertex(wt1, pal.body, n1);
    list.vertex(wt2, pal.body, n2);
    list.vertex(wb2, pal.bodyLine, n2);
    list.vertex(wt1, pal.body, n1);
    list.vertex(wb2, pal.bodyLine, n2);
    list.vertex(wb1, pal.bodyLine, n1);

    list.vertex({ x: 0, y: 0, z: -dims.depth }, pal.bodyLine, DOWN);
    list.vertex(wb1, pal.bodyLine, DOWN);
    list.vertex(wb2, pal.bodyLine, DOWN);

    const ro1 = ring(c1, s1, rOuter, 0);
    const ro2 = ring(c2, s2, rOuter, 0);
    list.quad(wt1, ro1, ro2, wt2, pal.rim, UP);
    // The rim band, smooth around like the wall.
    const r1 = aspect === 1 ? { x: c1, y: s1, z: 0 } : unit({ x: c1 * aspect, y: s1, z: 0 });
    const r2 = aspect === 1 ? { x: c2, y: s2, z: 0 } : unit({ x: c2 * aspect, y: s2, z: 0 });
    const rb1 = ring(c1, s1, rOuter, -dims.lipH);
    const rb2 = ring(c2, s2, rOuter, -dims.lipH);
    list.vertex(ro1, pal.rim, r1);
    list.vertex(rb1, pal.rim, r1);
    list.vertex(rb2, pal.rim, r2);
    list.vertex(ro1, pal.rim, r1);
    list.vertex(rb2, pal.rim, r2);
    list.vertex(ro2, pal.rim, r2);

    list.vertex({ x: 0, y: 0, z: dims.soilZ }, SOIL_RGB, UP, 0.5, 0.5);
    list.vertex(ring(c1, s1, dims.rSoil, dims.soilZ), SOIL_RGB, UP, 0.5 + 0.5 * c1, 0.5 + 0.5 * s1);
    list.vertex(ring(c2, s2, dims.rSoil, dims.soilZ), SOIL_RGB, UP, 0.5 + 0.5 * c2, 0.5 + 0.5 * s2);
  }

  if (tier === 1) addFeet(list, dims, pal.body, pal.bodyLine);

  return list.build();
}
