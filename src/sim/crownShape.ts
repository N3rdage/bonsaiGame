import { DISPLAY_SCALE, branchPoint, trunkFrameAt } from './geometry';
import { branchBearsPad, foliagePads } from './tree';
import type { BonsaiTree } from './types';

/** The crown is cut into this many equal height bands, from its lowest pad tip to its apex. */
export const CROWN_BANDS = 5;
/** The crown is cut into this many equal angular sectors round the trunk's base axis. */
export const CROWN_SECTORS = 8;
/** Fewer pad tips than this say nothing about the outline: no gaps are reported. */
export const CROWN_MIN_TIPS = 4;

/** A hole in the outline: a run of empty height bands (cm up) or empty sectors (degrees round). */
export interface CrownGap {
  kind: 'height' | 'angle';
  from: number;
  to: number;
}

export interface CrownShape {
  /** Height of the highest pad tip above the pot's soil, cm. */
  apexCm: number;
  /** The crown's widest reach, cm: twice the largest tip distance from the base axis in any band. */
  widthCm: number;
  /** Height of the middle of the widest band, cm. */
  widestAtCm: number;
  /** 0..1, how closely the silhouette follows the classic triangle: wide low, narrowing to the apex. */
  triangleFit: number;
  /** Holes in the outline; none for a tree with fewer than CROWN_MIN_TIPS pad tips. */
  gaps: CrownGap[];
}

const toCm = (display: number): number => (display / DISPLAY_SCALE) * 100;

/**
 * The crown's outline, derived from where the foliage pads sit and never
 * saved. Each pad tip is a point (height z, reach r from the trunk's base axis,
 * heading round it). The tips are cut into CROWN_BANDS height bands between
 * the lowest tip and the apex; a band's radius is its farthest tip. The ideal
 * triangle has the widest radius R at the bottom and narrows linearly to 0 at
 * the apex. `triangleFit` is 1 minus the mean gap between each band's radius
 * and that line, as a share of R: the line is read at the height of the tip
 * that sets the band's radius, so a tree whose tips sit exactly on the triangle
 * scores 1. An empty band has radius 0 and is read at its middle height. A
 * height gap is a run of empty bands between occupied ones; an angle gap a run of empty
 * CROWN_SECTORS sectors. A tree whose only pad is its trunk tip, or whose pads
 * all sit at one height, has no outline: only its apex.
 */
export function crownShape(tree: BonsaiTree): CrownShape {
  if (foliagePads(tree)[0] === tree.trunk) {
    return { ...noOutline(), apexCm: toCm(trunkFrameAt(tree, 1).pos.z) };
  }
  const base = trunkFrameAt(tree, 0).pos;
  const tips = tree.branches
    .filter((b) => branchBearsPad(tree, b))
    .map((b) => {
      const p = branchPoint(tree, b, 1);
      const dx = toCm(p.x - base.x);
      const dy = toCm(p.y - base.y);
      const degrees = (Math.atan2(dy, dx) * 180) / Math.PI;
      // A due-west tip with dy = -0 gives -180 here; the modulo folds it to 180.
      return {
        z: toCm(p.z),
        r: Math.hypot(dx, dy),
        heading: ((degrees % 360) + 360) % 360,
      };
    });
  const lowest = Math.min(...tips.map((t) => t.z));
  const apexCm = Math.max(...tips.map((t) => t.z));
  const span = apexCm - lowest;

  // Each occupied band keeps its farthest tip: that tip sets the band's radius and height.
  const farthest = new Array<{ r: number; z: number } | undefined>(CROWN_BANDS).fill(undefined);
  for (const t of tips) {
    const i = Math.min(CROWN_BANDS - 1, Math.floor(((t.z - lowest) / span) * CROWN_BANDS));
    if ((farthest[i]?.r ?? -1) < t.r) farthest[i] = { r: t.r, z: t.z };
  }
  const radii = farthest.map((band) => band?.r ?? 0);
  const occupied = farthest.map((band) => band !== undefined);
  const widest = Math.max(...radii);
  if (!(span > 0) || widest <= 0) return { ...noOutline(), apexCm };

  const bandHeight = span / CROWN_BANDS;
  const centre = (i: number): number => lowest + (i + 0.5) * bandHeight;
  let error = 0;
  farthest.forEach((band, i) => {
    const z = band?.z ?? centre(i);
    const ideal = (widest * (apexCm - z)) / span;
    error += Math.abs((band?.r ?? 0) - ideal) / widest;
  });
  const triangleFit = Math.max(0, 1 - error / CROWN_BANDS);

  const gaps: CrownGap[] = [];
  if (tips.length >= CROWN_MIN_TIPS) {
    const first = occupied.indexOf(true);
    const last = occupied.lastIndexOf(true);
    for (const [from, to] of emptyRuns(occupied.slice(first, last + 1))) {
      gaps.push({
        kind: 'height',
        from: lowest + (first + from) * bandHeight,
        to: lowest + (first + to + 1) * bandHeight,
      });
    }
    const sectorDeg = 360 / CROWN_SECTORS;
    const lit = new Array<boolean>(CROWN_SECTORS).fill(false);
    for (const t of tips)
      lit[Math.min(CROWN_SECTORS - 1, Math.floor(t.heading / sectorDeg))] = true;
    // Walk from an occupied sector so a run never straddles the seam.
    const start = lit.indexOf(true);
    const turned = lit.map((_, i) => lit[(start + i) % CROWN_SECTORS] ?? false);
    for (const [from, to] of emptyRuns(turned)) {
      gaps.push({
        kind: 'angle',
        from: ((start + from) % CROWN_SECTORS) * sectorDeg,
        to: (((start + to) % CROWN_SECTORS) + 1) * sectorDeg,
      });
    }
  }
  return {
    apexCm,
    widthCm: widest * 2,
    widestAtCm: centre(radii.indexOf(widest)),
    triangleFit,
    gaps,
  };
}

function noOutline(): CrownShape {
  return { apexCm: 0, widthCm: 0, widestAtCm: 0, triangleFit: 0, gaps: [] };
}

/** The [first, last] indices of each run of `false` in `flags`. */
function emptyRuns(flags: readonly boolean[]): [number, number][] {
  const runs: [number, number][] = [];
  let from = -1;
  flags.forEach((on, i) => {
    if (!on && from < 0) from = i;
    if (on && from >= 0) {
      runs.push([from, i - 1]);
      from = -1;
    }
  });
  if (from >= 0) runs.push([from, flags.length - 1]);
  return runs;
}
