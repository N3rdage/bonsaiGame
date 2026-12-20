/**
 * Trees for the viewer's screenshot tests, each grown only through the
 * simulation's own actions so the pictures show reachable morphology.
 */

import { repotTree, spawnTwig } from '../sim/growth';
import { plantOverRock } from '../sim/rock';
import { potOf, type PotView } from '../sim/pots';
import { DAYS_PER_SEASON, SEASONS } from '../sim/seasons';
import { SHOP_CATALOGUE, shopBuy } from '../sim/shop';
import { createNewGameState } from '../sim/state';
import { applyWire, wireTrunk } from '../sim/training';
import { addBranch, createTree, markDirty } from '../sim/tree';
import type { BonsaiTree, GameState, Rock } from '../sim/types';
import { seededRandom } from './seededRandom';

export type ViewerFixtureKey =
  | 'cutting'
  | 'bent'
  | 'cascade'
  | 'maple'
  | 'twigs'
  | 'pine'
  | 'wired'
  | 'fancy'
  | 'twin'
  | 'forest'
  | 'rock';

/** Screen-right at the default yaw of 45 (world (-1,-1,0)), as the prototype's trunk wiring UI used. */
export const SCREEN_RIGHT_ANGLE = -135;
export const BENT_EVENT_HEIGHTS_CM = [5, 12];
/**
 * Nine 20-degree bends every 2.5 cm sweep the trunk through 180 degrees on a
 * tight curve (radius about 0.29 units), so it turns over within about 0.57
 * units of the pot centre and the last 10 cm hang straight down. A wider
 * spacing swings the trunk out of the portrait phone frame.
 */
export const CASCADE_HEIGHT_CM = 30;
/** One bend every this many cm from the soil line. */
export const CASCADE_EVENT_SPACING_CM = 2.5;
export const CASCADE_EVENTS = 9;
/**
 * A young maple: height, girth and foliage density set the way the new-game
 * bootstrap sets the starter's (state.ts), then three branches added with the
 * sim's `addBranch`, all above the 0.3 foliage gate.
 */
export const MAPLE_HEIGHT_CM = 20;
export const MAPLE_GIRTH_MM = 12;
export const MAPLE_FOLIAGE_DENSITY = 0.5;
/** [originY cm, angle deg, length cm] per branch. */
export const MAPLE_BRANCHES: readonly (readonly [number, number, number])[] = [
  [9, 45, 9],
  [13, 200, 8],
  [17, 120, 6],
];
/**
 * The twigs fixture: the maple with this many twigs sprouted on each branch,
 * mid-range (rng 0.5), then grown to TWIG_GROWN_CM, which a twig reaches in
 * about a month of full summer growth (0.1 cm a day at growth 1, from 1.5 cm).
 * The maple's height is set the same way.
 */
export const TWIGS_PER_BRANCH = 3;
export const TWIG_GROWN_CM = 4.5;
/** A young pine, set up the same way as the maple. */
export const PINE_HEIGHT_CM = 18;
export const PINE_GIRTH_MM = 10;
export const PINE_FOLIAGE_DENSITY = 0.5;
/** [originY cm, angle deg, length cm] per branch. */
export const PINE_BRANCHES: readonly (readonly [number, number, number])[] = [
  [8, 300, 8],
  [12, 150, 7],
  [15, 30, 5],
];

/**
 * The starter's 210-degree branch (14 cm up, 11 cm long) lies in the screen-right
 * half at yaw 45; a +40 degree wire sweeps its tip round to 250 degrees, toward
 * the camera, so both the coil and the trunk anchor face the default view.
 */
export const WIRED_BRANCH_ID = 1;
export const WIRED_BEND_DEG = 40;
/**
 * Repotting is spring-only and the starter was last repotted on day 0, so the
 * first day it can go into a fancy pot is the first day of the second spring.
 */
export const FANCY_REPOT_DAY = DAYS_PER_SEASON * SEASONS.length + 1;

/**
 * The twin fixture: a juniper whose main trunk is TWIN_MAIN_HEIGHT_CM tall and
 * whose second trunk leaves it TWIN_ORIGIN_CM up, TWIN_SECONDARY_FRACTION of
 * the main height tall and thinner, heading TWIN_ANGLE_DEG with one bend.
 */
export const TWIN_MAIN_HEIGHT_CM = 20;
export const TWIN_MAIN_GIRTH_MM = 12;
export const TWIN_FOLIAGE_DENSITY = 0.5;
export const TWIN_ORIGIN_CM = 3;
export const TWIN_SECONDARY_FRACTION = 0.7;
export const TWIN_GIRTH_FRACTION = 0.7;
export const TWIN_ANGLE_DEG = 90;
export const TWIN_BEND_CM = 7;
/** [trunkId, originY cm, angle deg, length cm] per branch. */
export const TWIN_BRANCHES: readonly (readonly [number, number, number, number])[] = [
  [-1, 12, 270, 7],
  [0, 8, 90, 6],
  [0, 11, 200, 5],
];

/**
 * The rock fixture: a juniper planted over a rock that fits the round pot (20
 * cm across at its rim) with four roots, each grown to a ROCK_ROOT_GROWN_CM
 * [lengthCm, exposedCm] pair, ROCK_ROOT_GIRTH_MM thick, over half of each
 * showing.
 */
export const ROCK_FIXTURE_ROCK: Rock = { heightCm: 8, widthCm: 15, seed: 5 };
export const ROCK_ROOT_GROWN_CM: readonly (readonly [number, number])[] = [
  [14, 10],
  [15.5, 12],
  [13, 8],
  [15.5, 7],
];
export const ROCK_ROOT_GIRTH_MM = 5;
export const ROCK_TREE_HEIGHT_CM = 20;
export const ROCK_TREE_GIRTH_MM = 12;
export const ROCK_FOLIAGE_DENSITY = 0.5;
/** [originY cm, angle deg, length cm] per branch. */
export const ROCK_BRANCHES: readonly (readonly [number, number, number])[] = [
  [8, 40, 8],
  [12, 200, 7],
  [16, 120, 5],
];

/** The forest fixture's pot id: its five trees share it. */
export const FOREST_POT_ID = 1;
/**
 * [heightCm, potPosCm x, potPosCm y] per tree, tallest first. The oval pot is
 * about 26 cm across and 17 cm front to back inside its rim: the tallest
 * stands a third of the way across (x -4.5), the rest spread inside the rim,
 * every pair of trunks at least 3 cm apart.
 */
export const FOREST_TREES: readonly (readonly [number, number, number])[] = [
  [22, -4.5, 0],
  [16, 6, -3.5],
  [13, 9, 3.5],
  [11, -9, 4],
  [9, 1, 5],
];

function starter(): { state: GameState; tree: BonsaiTree } {
  const state = createNewGameState();
  const tree = state.trees[0];
  if (!tree) throw new Error('new game has no starter tree');
  return { state, tree };
}

/** A fixture: its tree and the pot it stands in, which the viewer draws instead of reading the game's. */
export interface ViewerFixture {
  readonly tree: BonsaiTree;
  readonly pot: PotView;
  /** The other trees standing in the same pot, each at its `potPosCm`; none for a tree alone. */
  readonly mates?: readonly BonsaiTree[];
}

/** A tree no game owns stands in a plain round pot. */
function unpotted(tree: BonsaiTree): ViewerFixture {
  return { tree, pot: potOf(createNewGameState(), tree) };
}

export const VIEWER_FIXTURES: Record<ViewerFixtureKey, () => ViewerFixture> = {
  cutting: () => unpotted(createTree('juniper', 'cutting', 1)),

  bent: () => {
    const { state, tree } = starter();
    for (const y of BENT_EVENT_HEIGHTS_CM) wireTrunk(tree, state, y, SCREEN_RIGHT_ANGLE);
    return { tree, pot: potOf(state, tree) };
  },

  cascade: () => {
    const { state, tree } = starter();
    tree.trunk.heightCm = CASCADE_HEIGHT_CM;
    markDirty(tree);
    for (let i = 0; i < CASCADE_EVENTS; i++) {
      wireTrunk(tree, state, i * CASCADE_EVENT_SPACING_CM, SCREEN_RIGHT_ANGLE);
    }
    return { tree, pot: potOf(state, tree) };
  },

  maple: () => {
    const tree = createTree('maple', 'seed', 1);
    tree.trunk.heightCm = MAPLE_HEIGHT_CM;
    tree.trunk.girthMm = MAPLE_GIRTH_MM;
    tree.foliageDensity = MAPLE_FOLIAGE_DENSITY;
    markDirty(tree);
    for (const [y, angle, length] of MAPLE_BRANCHES) addBranch(tree, -1, y, angle, length);
    return unpotted(tree);
  },

  twigs: () => {
    const { tree } = VIEWER_FIXTURES.maple();
    for (const branch of [...tree.branches]) {
      for (let i = 0; i < TWIGS_PER_BRANCH; i++) spawnTwig(tree, branch.id, () => 0.5);
    }
    for (const twig of tree.branches) if (twig.parentId >= 0) twig.length = TWIG_GROWN_CM;
    markDirty(tree);
    return unpotted(tree);
  },

  pine: () => {
    const tree = createTree('pine', 'seed', 1);
    tree.trunk.heightCm = PINE_HEIGHT_CM;
    tree.trunk.girthMm = PINE_GIRTH_MM;
    tree.foliageDensity = PINE_FOLIAGE_DENSITY;
    markDirty(tree);
    for (const [y, angle, length] of PINE_BRANCHES) addBranch(tree, -1, y, angle, length);
    return unpotted(tree);
  },

  wired: () => {
    const { state, tree } = starter();
    if (!applyWire(tree, state, WIRED_BRANCH_ID, WIRED_BEND_DEG)) {
      throw new Error('wired fixture: applyWire refused');
    }
    return { tree, pot: potOf(state, tree) };
  },

  /**
   * Built by pushing a `SecondaryTrunk` straight onto the tree, since no sim
   * action makes one yet; its branches come from `addBranch` with the trunk set.
   */
  twin: () => {
    const tree = createTree('juniper', 'cutting', 1);
    tree.trunk.heightCm = TWIN_MAIN_HEIGHT_CM;
    tree.trunk.girthMm = TWIN_MAIN_GIRTH_MM;
    tree.foliageDensity = TWIN_FOLIAGE_DENSITY;
    tree.secondaryTrunks.push({
      heightCm: TWIN_MAIN_HEIGHT_CM * TWIN_SECONDARY_FRACTION,
      girthMm: tree.trunk.girthMm * TWIN_GIRTH_FRACTION,
      taper: tree.trunk.taper,
      movement: [{ y: TWIN_BEND_CM, angleDeg: TWIN_ANGLE_DEG }],
      originCm: TWIN_ORIGIN_CM,
      angleDeg: TWIN_ANGLE_DEG,
    });
    markDirty(tree);
    for (const [trunkId, y, angle, length] of TWIN_BRANCHES) {
      const id = addBranch(tree, -1, y, angle, length);
      const branch = tree.branches[id];
      if (branch) branch.trunkId = trunkId;
    }
    markDirty(tree);
    return unpotted(tree);
  },

  /**
   * Five junipers in one oval pot, built straight onto the state's shape (no
   * sim action plants a group yet): the tallest is the fixture's tree, the
   * others its mates, all sharing `FOREST_POT_ID`.
   */
  forest: () => {
    const trees = FOREST_TREES.map(([heightCm, x, y], i) => {
      const tree = createTree('juniper', 'seed', i + 1);
      tree.trunk.heightCm = heightCm;
      tree.trunk.girthMm = heightCm * 0.6;
      tree.foliageDensity = 0.5;
      tree.potId = FOREST_POT_ID;
      tree.potPosCm = { x, y };
      markDirty(tree);
      addBranch(tree, -1, heightCm * 0.5, 40 + i * 70, heightCm * 0.4);
      addBranch(tree, -1, heightCm * 0.75, 220 + i * 70, heightCm * 0.3);
      return tree;
    });
    const [tree, ...mates] = trees;
    if (!tree) throw new Error('forest fixture: no trees');
    return { tree, mates, pot: { ...potOf(createNewGameState(), tree), shape: 'oval' } };
  },

  /**
   * Planted with the sim's `plantOverRock` on a seeded rng that deals four
   * roots, then each root grown by hand to a length and exposure.
   */
  rock: () => {
    const tree = createTree('juniper', 'cutting', 1);
    tree.trunk.heightCm = ROCK_TREE_HEIGHT_CM;
    tree.trunk.girthMm = ROCK_TREE_GIRTH_MM;
    tree.foliageDensity = ROCK_FOLIAGE_DENSITY;
    markDirty(tree);
    for (const [y, angle, length] of ROCK_BRANCHES) addBranch(tree, -1, y, angle, length);
    const rnd = seededRandom(ROCK_FIXTURE_ROCK.seed);
    plantOverRock(tree, ROCK_FIXTURE_ROCK, () => 0.5 + (rnd.next() - 0.5) / 4);
    tree.roots.forEach((root, i) => {
      const [lengthCm, exposedCm] = ROCK_ROOT_GROWN_CM[i] ?? [root.lengthCm, 0];
      root.lengthCm = lengthCm;
      root.exposedCm = exposedCm;
      root.girthMm = ROCK_ROOT_GIRTH_MM;
    });
    markDirty(tree);
    return unpotted(tree);
  },

  fancy: () => {
    const { state, tree } = starter();
    state.day = FANCY_REPOT_DAY;
    const price = SHOP_CATALOGUE.find((item) => item.key === 'fancy_pot')?.price ?? Infinity;
    if (!shopBuy(state, 'fancy_pot', 1, price) || !repotTree(tree, state, 1)) {
      throw new Error('fancy fixture: could not buy a fancy pot and repot');
    }
    return { tree, pot: potOf(state, tree) };
  },
};

export function isViewerFixtureKey(key: string | null): key is ViewerFixtureKey {
  return key !== null && Object.hasOwn(VIEWER_FIXTURES, key);
}
