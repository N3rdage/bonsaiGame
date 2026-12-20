/**
 * The rock a root-over-rock tree stands on, and the path its roots take over
 * it, as pure data. A rock is a craggy dome: the soil at z 0, its top at
 * `rock.heightCm` (where `trunkBaseZ` stands the trunk), widest at its foot
 * `rock.widthCm` across. Its smooth envelope is `z = h * (1 - (r / R)^P)`, a
 * concave dome, and every drawn vertex sits on or under it, so the flat facets
 * between vertices lie under it too and a root laid just outside the envelope
 * never meets the rock. The craggy look comes from the seed: each ring vertex
 * is pulled in and down by a seeded amount and each facet is lit by its own
 * normal and shade of grey. Real units (cm) in the model; display units here.
 */

import { rootPathLengthCm } from '../sim/rock';
import { DISPLAY_SCALE } from '../sim/geometry';
import type { BonsaiTree, Rock, Vec3 } from '../sim/types';
import { dcos, dsin } from '../sim/vec3';
import { TriangleList, unit, type MeshArrays } from './meshArrays';
import type { Rgb } from './potPalette';
import { seededRandom } from './seededRandom';

/** Steepness of the dome: the envelope's exponent. */
export const ROCK_DOME_POWER = 2.2;
/** Rings from the top to the foot, and vertices round each. */
export const ROCK_RINGS = 4;
export const ROCK_SEGMENTS = 9;
/** The most a vertex is pulled in toward the rock's axis, and down, as fractions of its envelope position. */
export const ROCK_PULL_IN = 0.14;
export const ROCK_PULL_DOWN = 0.1;
/** Fraction of a segment's angle a vertex may turn from its even place. */
export const ROCK_TURN = 0.25;
/** Rock grey, and how far each facet's shade may stray from it. */
export const ROCK_RGB: Rgb = { r: 122, g: 120, b: 116 };
export const ROCK_SHADE_RANGE = 14;
/** Samples along the envelope the roots follow. */
export const ROOT_PATH_SAMPLES = 48;
/** A root's radius never falls under this many display units. */
export const ROOT_MIN_RADIUS = 0.003;
/** A root's radius at its far end, as a fraction of its radius at the trunk. */
export const ROOT_TIP_FRACTION = 0.4;

/** The rock's top height and foot radius, display units. */
function rockSize(rock: Rock): { h: number; radius: number } {
  return {
    h: (rock.heightCm / 100) * DISPLAY_SCALE,
    radius: (rock.widthCm / 100 / 2) * DISPLAY_SCALE,
  };
}

/** The envelope's height at distance `r` from the axis, display units; 0 at and past the foot. */
export function rockEnvelopeZ(rock: Rock, r: number): number {
  const { h, radius } = rockSize(rock);
  if (radius <= 0 || r >= radius) return 0;
  return h * (1 - Math.pow(Math.max(r, 0) / radius, ROCK_DOME_POWER));
}

/** Seeded rock vertex: ring `i` (0 the apex), point `j` round it. */
function rockVertex(rock: Rock, i: number, j: number, rnd: () => number): Vec3 {
  const { h, radius } = rockSize(rock);
  if (i === 0) return { x: 0, y: 0, z: h };
  const pinned = i === ROCK_RINGS && j === 0;
  const turn = pinned ? 0 : (rnd() - 0.5) * 2 * ROCK_TURN;
  const pullIn = pinned ? 0 : rnd() * ROCK_PULL_IN;
  const pullDown = rnd() * ROCK_PULL_DOWN;
  const angle = ((j + turn) / ROCK_SEGMENTS) * 360;
  const r = (i / ROCK_RINGS) * radius * (1 - pullIn);
  const z = i === ROCK_RINGS ? 0 : rockEnvelopeZ(rock, (i / ROCK_RINGS) * radius) * (1 - pullDown);
  return { x: dcos(angle) * r, y: dsin(angle) * r, z };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/**
 * The rock as flat-shaded facets in grey: a fan from its top to the first
 * ring, then a band of two triangles per segment to each ring below, the last
 * at the soil. Its apex is at (0, 0, heightCm) and one foot vertex is exactly
 * widthCm / 2 from the axis; the same rock (height, width, seed) is always the
 * same triangles. Empty for a tree with no rock, or a rock with no height or width.
 */
export function buildRockMesh({ rock }: Pick<BonsaiTree, 'rock'>): MeshArrays {
  const list = new TriangleList();
  if (rock === null || rock.heightCm <= 0 || rock.widthCm <= 0) return list.build();
  const rnd = seededRandom(rock.seed);
  const rings: Vec3[][] = [];
  for (let i = 0; i <= ROCK_RINGS; i++) {
    const count = i === 0 ? 1 : ROCK_SEGMENTS;
    rings.push(Array.from({ length: count }, (_, j) => rockVertex(rock, i, j, () => rnd.next())));
  }
  const { h } = rockSize(rock);
  const facet = (a: Vec3, b: Vec3, c: Vec3): void => {
    const u = sub(b, a);
    const v = sub(c, a);
    let n = unit({ x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x });
    const mid = {
      x: (a.x + b.x + c.x) / 3,
      y: (a.y + b.y + c.y) / 3,
      z: (a.z + b.z + c.z) / 3 - h / 3,
    };
    if (n.x * mid.x + n.y * mid.y + n.z * mid.z < 0) n = { x: -n.x, y: -n.y, z: -n.z };
    const shade = Math.round((rnd.next() - 0.5) * 2 * ROCK_SHADE_RANGE);
    const colour = { r: ROCK_RGB.r + shade, g: ROCK_RGB.g + shade, b: ROCK_RGB.b + shade };
    list.vertex(a, colour, n);
    list.vertex(b, colour, n);
    list.vertex(c, colour, n);
  };
  const [apex, ...below] = rings;
  const first = below[0];
  if (!apex?.[0] || !first) return list.build();
  for (let j = 0; j < ROCK_SEGMENTS; j++) {
    const a = first[j];
    const b = first[(j + 1) % ROCK_SEGMENTS];
    if (a && b) facet(apex[0], a, b);
  }
  for (let i = 1; i < below.length; i++) {
    const upper = below[i - 1];
    const lower = below[i];
    for (let j = 0; j < ROCK_SEGMENTS; j++) {
      const k = (j + 1) % ROCK_SEGMENTS;
      const a = upper?.[j];
      const b = upper?.[k];
      const c = lower?.[j];
      const d = lower?.[k];
      if (!a || !b || !c || !d) continue;
      facet(a, c, b);
      facet(b, c, d);
    }
  }
  return list.build();
}

/** A point on a root's centre line, and the unit direction it runs. */
export interface RootSample {
  readonly centre: Vec3;
  readonly tangent: Vec3;
  /** The root's radius there, display units. */
  readonly radius: number;
}

/**
 * The centre line of a root heading `angleDeg` round +z from the trunk base,
 * over the rock's envelope, for the first `drawnCm` cm of its path (clamped to
 * the path: `rootPathLengthCm`, from the rock's top to its foot). The path's
 * cm are spread over the envelope's real arc, so a root `rootPathLengthCm` long
 * reaches the foot exactly. The line runs one root radius outside the envelope,
 * so the tube lies on the rock without entering it; the radius is `girthMm` / 2
 * at the trunk, tapering to `ROOT_TIP_FRACTION` of that at the far end. Empty
 * for no rock, or nothing to draw.
 */
export function rootPath(
  rock: Rock | null,
  angleDeg: number,
  girthMm: number,
  drawnCm: number,
): RootSample[] {
  if (rock === null || rock.heightCm <= 0 || rock.widthCm <= 0) return [];
  const pathCm = rootPathLengthCm(rock);
  const fraction = Math.min(Math.max(drawnCm, 0), pathCm) / pathCm;
  if (fraction <= 0) return [];
  const { radius: foot } = rockSize(rock);
  const profile: { r: number; z: number; arc: number }[] = [];
  let arc = 0;
  for (let k = 0; k <= ROOT_PATH_SAMPLES; k++) {
    const r = (k / ROOT_PATH_SAMPLES) * foot;
    const z = rockEnvelopeZ(rock, r);
    const last = profile[k - 1];
    if (last) arc += Math.hypot(r - last.r, z - last.z);
    profile.push({ r, z, arc });
  }
  const wanted = fraction * arc;
  const count = Math.max(2, Math.ceil(fraction * ROOT_PATH_SAMPLES) + 1);
  const baseRadius = Math.max(((girthMm / 1000) * DISPLAY_SCALE) / 2, ROOT_MIN_RADIUS);
  const heading = { x: dcos(angleDeg), y: dsin(angleDeg) };
  const samples: RootSample[] = [];
  let seg = 1;
  for (let n = 0; n < count; n++) {
    const u = n / (count - 1);
    const at = u * wanted;
    while (seg < ROOT_PATH_SAMPLES && (profile[seg]?.arc ?? Infinity) < at) seg++;
    const a = profile[seg - 1];
    const b = profile[seg];
    if (!a || !b) continue;
    const span = b.arc - a.arc;
    const f = span > 0 ? Math.min(Math.max((at - a.arc) / span, 0), 1) : 0;
    const r = a.r + (b.r - a.r) * f;
    const z = a.z + (b.z - a.z) * f;
    const along = Math.hypot(b.r - a.r, b.z - a.z) || 1;
    const dr = (b.r - a.r) / along;
    const dz = (b.z - a.z) / along;
    const rootRadius = Math.max(baseRadius * (1 - (1 - ROOT_TIP_FRACTION) * u), ROOT_MIN_RADIUS);
    // Outward normal of the descending envelope: (-dz, dr) in (r, z).
    const out = r - dz * rootRadius;
    const centre = { x: heading.x * out, y: heading.y * out, z: z + dr * rootRadius };
    samples.push({ centre, tangent: { x: 0, y: 0, z: 0 }, radius: rootRadius });
  }
  return samples.map((s, i) => {
    const from = samples[Math.max(i - 1, 0)]?.centre ?? s.centre;
    const to = samples[Math.min(i + 1, samples.length - 1)]?.centre ?? s.centre;
    return { ...s, tangent: unit(sub(to, from)) };
  });
}
