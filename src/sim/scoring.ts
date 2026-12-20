/**
 * Aesthetic scoring for a BonsaiTree. Returns a 0..100 total plus a
 * per-criterion breakdown so the inspector can show what helped and hurt.
 * Scoring is derived from morphology and never persisted: recompute on demand.
 *
 * Ported from archive/gamemaker/scripts/scr_scoring/scr_scoring.gml.
 * The prototype skipped the style criterion for styles without a `score`
 * function; every ported style has one, so only an unset target is skipped.
 */

import { findStyle } from './styles';
import { foliageDensity, trunkBranches, trunkShapeOf } from './tree';
import type { BonsaiTree, GameState, ScoreCriterion, TreeScore } from './types';
import { degToRad } from './vec3';

/** Gaussian falloff: 1.0 at target, decays with distance. */
export function scoreGauss(value: number, target: number, sigma: number): number {
  const d = value - target;
  return Math.exp(-(d * d) / (2 * sigma * sigma));
}

/** Band score: 1.0 inside [lo, hi], linear falloff to 0 over `falloff` units. */
export function scoreBand(value: number, lo: number, hi: number, falloff: number): number {
  if (value >= lo && value <= hi) return 1.0;
  if (value < lo) return Math.max(0, 1 - (lo - value) / falloff);
  return Math.max(0, 1 - (value - hi) / falloff);
}

/** Trunk taper scores best at this value; it falls away either side. */
export const TAPER_TARGET = 0.6;
/** How quickly the taper score falls away from `TAPER_TARGET`. */
export const TAPER_SIGMA = 0.2;

/** Trunk proportion (height in cm times ten, over girth in mm) scores full marks inside this band. */
export const PROPORTION_BAND = { lo: 6, hi: 10, falloff: 5 } as const;

/** Branch count scores full marks inside this band. */
export const BRANCH_COUNT_BAND = { lo: 3, hi: 7, falloff: 4 } as const;

/** Vertical spread (spread of branch heights, as a fraction of trunk height) scores best at this value. */
export const VERTICAL_SPREAD_TARGET = 0.3;
/** How quickly the vertical spread score falls away from `VERTICAL_SPREAD_TARGET`. */
export const VERTICAL_SPREAD_SIGMA = 0.15;

/** Foliage density scores full marks inside this band. */
export const FOLIAGE_BAND = { lo: 0.3, hi: 0.7, falloff: 0.3 } as const;

/** Weight of each of the six base criteria. */
export const BASE_WEIGHT = 1.0;
/** Weight of the style criterion, half again a base criterion's. */
export const STYLE_WEIGHT = 1.5;

/** The style criterion's label is this prefix and the style's short name. */
export const STYLE_LABEL_PREFIX = 'Style: ';

interface RawCriterion {
  label: string;
  value: number;
  weight: number;
}

export function scoreTree(tree: BonsaiTree, state: GameState): TreeScore {
  const crits: RawCriterion[] = [];
  const branches = trunkBranches(tree);
  const n = branches.length;

  // 1. Trunk taper: classical bonsai taper sits around 0.6.
  crits.push({
    label: 'Trunk taper',
    value: scoreGauss(tree.trunk.taper, TAPER_TARGET, TAPER_SIGMA),
    weight: BASE_WEIGHT,
  });

  // 2. Trunk proportion: height (cm) * 10 / girth (mm) should be 6-10.
  const ratio = tree.trunk.girthMm > 0 ? (tree.trunk.heightCm * 10) / tree.trunk.girthMm : 999;
  crits.push({
    label: 'Trunk proportion',
    value: scoreBand(ratio, PROPORTION_BAND.lo, PROPORTION_BAND.hi, PROPORTION_BAND.falloff),
    weight: BASE_WEIGHT,
  });

  // Taper and proportion read the main trunk; the branch criteria read the
  // live trunk branches of every trunk, secondaries included.

  // 3. Branch count: sweet spot 3-7.
  crits.push({
    label: 'Branch count',
    value: scoreBand(n, BRANCH_COUNT_BAND.lo, BRANCH_COUNT_BAND.hi, BRANCH_COUNT_BAND.falloff),
    weight: BASE_WEIGHT,
  });

  // 4. Angular spread: 1 - mean resultant length of the angle unit vectors.
  let vAng = 0;
  if (n > 0) {
    let sx = 0;
    let sy = 0;
    for (const b of branches) {
      const a = degToRad(b.angle);
      sx += Math.cos(a);
      sy += Math.sin(a);
    }
    vAng = 1 - Math.sqrt(sx * sx + sy * sy) / n;
  }
  crits.push({ label: 'Angular spread', value: vAng, weight: BASE_WEIGHT });

  // 5. Vertical spread: std dev of each branch's originY over the height of
  //    the trunk it grows on, sweet spot ~0.3.
  let vVert = 0;
  if (n >= 2 && tree.trunk.heightCm > 0) {
    const heights = branches.map((b) => {
      const h = trunkShapeOf(tree, b.trunkId).heightCm;
      return h > 0 ? b.originY / h : 0;
    });
    let mean = 0;
    for (const t of heights) mean += t;
    mean /= n;
    let variance = 0;
    for (const t of heights) {
      const d = t - mean;
      variance += d * d;
    }
    vVert = scoreGauss(Math.sqrt(variance / n), VERTICAL_SPREAD_TARGET, VERTICAL_SPREAD_SIGMA);
  } else if (n === 1) {
    vVert = 0.3;
  }
  crits.push({ label: 'Vertical spread', value: vVert, weight: BASE_WEIGHT });

  // 6. Foliage band: healthy density 0.3-0.7.
  crits.push({
    label: 'Foliage',
    value: scoreBand(foliageDensity(tree), FOLIAGE_BAND.lo, FOLIAGE_BAND.hi, FOLIAGE_BAND.falloff),
    weight: BASE_WEIGHT,
  });

  // 7. Style conformance, only when a target style is set. The label drops the
  //    parenthetical Japanese name so it fits the breakdown column.
  //    An unknown key (stale save) is skipped, as the prototype skipped a style
  //    without a scorer, rather than crashing the whole score.
  const style = tree.targetStyle === '' ? undefined : findStyle(tree.targetStyle);
  if (style !== undefined) {
    const paren = style.displayName.indexOf(' (');
    const short = paren >= 0 ? style.displayName.slice(0, paren) : style.displayName;
    crits.push({
      label: STYLE_LABEL_PREFIX + short,
      value: style.score(tree, state),
      weight: STYLE_WEIGHT,
    });
  }

  let sum = 0;
  let wsum = 0;
  for (const c of crits) {
    sum += c.value * c.weight;
    wsum += c.weight;
  }
  const base = wsum > 0 ? sum / wsum : 0;

  // Vitality multiplier: a sickly tree caps the score.
  const vitMult = tree.vitality / 100;
  const total = base * vitMult * 100;

  const breakdown: ScoreCriterion[] = crits.map((c) => ({
    label: c.label,
    value: c.value,
    weight: c.weight,
    points: ((c.value * c.weight) / wsum) * 100 * vitMult,
    isMultiplier: false,
  }));
  breakdown.push({ label: 'Vitality', value: vitMult, weight: 0, points: 0, isMultiplier: true });

  return { total: Math.floor(total), breakdown };
}
