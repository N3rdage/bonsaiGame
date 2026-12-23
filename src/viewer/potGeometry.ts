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
import { SOIL_RGB, potPalette, type Rgb } from './potPalette';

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
  list.quad(a, b, b2, a2, side, { x: 0, y: -1, z: 0 });
  list.quad(b, c, c2, b2, side, { x: 1, y: 0, z: 0 });
  list.quad(c, d, d2, c2, side, { x: 0, y: 1, z: 0 });
  list.quad(d, a, a2, d2, side, { x: -1, y: 0, z: 0 });
  list.quad(a2, b2, c2, d2, base, DOWN);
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

export function buildPotGeometry(tier: PotTier, shape: PotShape = 'round'): MeshArrays {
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

  if (tier === 1) {
    const fr = dims.rBot * 0.62;
    for (let f = 0; f < FOOT_COUNT; f++) {
      const fa = 45 + f * 90;
      box(
        list,
        dcos(fa) * fr,
        dsin(fa) * fr * aspect,
        -dims.depth,
        dims.footHalf,
        dims.footH,
        pal.body,
        pal.bodyLine,
      );
    }
  }

  return list.build();
}
