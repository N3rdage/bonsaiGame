/**
 * Granny's notebook notes: what each score criterion means, what each style
 * looks for, and example trees (good and bad) built with the sim's own
 * functions, so a note can never describe a tree the scorer would judge
 * differently. Figures in the text come from the exports in scoring.ts.
 *
 * Pure data: the notebook draws it. Every tree is built fresh per call, so a
 * caller can mutate what it gets.
 */

import {
  FOREST_COMPOSITION_WEIGHT,
  FOREST_DOMINANT_RATIO,
  FOREST_TREE_BONUS,
  FOREST_TREE_WEIGHT,
} from './forestScore';
import { spawnTwig } from './growth';
import { inventoryAdd } from './inventory';
import {
  BASE_WEIGHT,
  BRANCH_COUNT_BAND,
  FOLIAGE_BAND,
  PROPORTION_BAND,
  STYLE_LABEL_PREFIX,
  STYLE_WEIGHT,
  TAPER_TARGET,
  VERTICAL_SPREAD_TARGET,
} from './scoring';
import { FOREST_MIN_GAP_CM } from './pots';
import { createNewGameState } from './state';
import {
  CLUMP_TRUNK_BAND,
  LITERATI_UPPER_FRACTION,
  ROOT_OVER_ROCK_GIRTH_BAND,
  ROOT_OVER_ROCK_ROOT_BAND,
  STYLE_KEYS,
  TWIN_TRUNK_HEIGHT_BAND,
  TWIN_TRUNK_SPLIT,
  WINDSWEPT_LEAN_BAND,
} from './styles';
import { applyWire, wireTrunk } from './training';
import { addBranch, createTree, setFoliage, trunkAttachFraction } from './tree';
import { rootPathLengthCm } from './rock';
import type { BonsaiTree, Rock, StyleKey } from './types';

/** The label `scoreTree` gives the style criterion's note; the real label also names the style. */
export const STYLE_NOTE_LABEL = 'Style';

export interface ScoringNote {
  /** The criterion's label as `scoreTree` emits it ('Style' stands for any 'Style: ...'). */
  label: string;
  text: string;
}

const heavier = `${String(STYLE_WEIGHT / BASE_WEIGHT)} times as much`;

/** The trunk height Granny's proportion note works its example from, in cm. */
export const PROPORTION_EXAMPLE_HEIGHT_CM = 30;
const thickCm = (ratio: number): string => String(PROPORTION_EXAMPLE_HEIGHT_CM / ratio);

/** One note per criterion `scoreTree` can produce. */
export function scoringNotes(): ScoringNote[] {
  return [
    {
      label: 'Trunk taper',
      text: `I always look at how the trunk thins as it climbs. It is best around ${String(TAPER_TARGET)}, which is a trunk that is clearly fatter at the foot than at the top, but not a carrot. It falls away either side. It counts the same as the other plain marks.`,
    },
    {
      label: 'Trunk proportion',
      text: `Height against thickness. A tree ${String(PROPORTION_EXAMPLE_HEIGHT_CM)} cm tall looks sturdy and right with a trunk between ${thickCm(PROPORTION_BAND.hi)} and ${thickCm(PROPORTION_BAND.lo)} cm thick, and a taller tree wants a thicker trunk to match. A spindle or a stump loses marks. It counts the same as the other plain marks.`,
    },
    {
      label: 'Branch count',
      text: `Too few branches looks bare and too many looks crowded. Between ${String(BRANCH_COUNT_BAND.lo)} and ${String(BRANCH_COUNT_BAND.hi)} is the sweet spot, counting only branches off the trunk, not their twigs. It counts the same as the other plain marks.`,
    },
    {
      label: 'Angular spread',
      text: `Look down from above. Branches pointing every which way, all round the trunk, score high; branches bunched on one side score low. It counts the same as the other plain marks, so a style that wants everything on one side will give up some of this.`,
    },
    {
      label: 'Vertical spread',
      text: `How the branches are spread up the trunk. Not all in a clump, and not one at the foot and one at the top either: a spread of about ${String(VERTICAL_SPREAD_TARGET)} of the trunk's height is best, and it falls away either side. One branch on its own earns only a little. It counts the same as the other plain marks.`,
    },
    {
      label: 'Foliage',
      text: `How full the green is. Between ${String(FOLIAGE_BAND.lo)} and ${String(FOLIAGE_BAND.hi)} is healthy. Thinner looks sparse, thicker looks smothered, and I like a crown that is full but airy. Clipping thins it, and so does pruning; only a pine clipped in spring thickens instead. In spring or summer I strip the leaves off a branch; it costs the tree a little vitality, so I look after it after. The leaves come back, so I strip again, and stripping the inner twigs keeps the green at the tips. For a few weeks after, a stripped branch sprouts finer twigs, which is how I build a fine crown. It counts the same as the other plain marks.`,
    },
    {
      label: STYLE_NOTE_LABEL,
      text: `This is how closely the tree follows the style you chose for it. It counts ${heavier} as any of the plain marks, so it is the biggest single thing in the score. Pick a style and shape toward it; the style notes show how.`,
    },
    {
      label: 'Vitality',
      text: `This one is not a mark but a multiplier. A tree at full health keeps all its points, and a tree at half health keeps half of them, however pretty. Keep its water right, neither dry nor soaking, and do not wire it past what it can bear.`,
    },
  ];
}

/** Granny's note on forests: several trees of one kind in one pot. */
export function forestNote(): ScoringNote {
  return {
    label: 'Forests',
    text: `A forest is judged as one picture. ${pct(FOREST_TREE_WEIGHT)} of its mark is the average of its trees' own marks, and ${pct(FOREST_COMPOSITION_WEIGHT)} is how well they stand together. I like an odd number of trunks, one clearly taller than the rest (at least ${String(FOREST_DOMINANT_RATIO)} times the next), a good spread of heights rather than a row of twins, and room between the trunks, at least ${String(FOREST_MIN_GAP_CM)} cm. A forest is paid once, not once per tree, with ${pct(FOREST_TREE_BONUS)} more for every tree after the first.`,
  };
}

export interface StyleExample {
  kind: 'good' | 'bad';
  label: string;
  /** Why it is good, or what is wrong with it. */
  note: string;
  /** The criterion the example is about when it is not the style criterion. */
  criterion?: string;
  /** A fresh tree for each read of the note. */
  tree: BonsaiTree;
}

export interface StyleNote {
  key: StyleKey;
  /** What the style is and what its score looks for. */
  note: string;
  examples: StyleExample[];
}

interface Build {
  /**
   * [originY cm, angle degrees, length cm, trunk id] of each branch; the length
   * is `DEFAULT_BRANCH_CM` and the trunk the main one (-1) when left out.
   */
  branches: readonly (readonly [number, number, number?, number?])[];
  /** [origin cm, heading degrees, height cm, girth mm] of each secondary trunk; none unless given. */
  trunks?: readonly (readonly [number, number, number, number])[];
  /** [trunk id, height cm, angle degrees] of each bend on a secondary trunk. */
  trunkBends?: readonly (readonly [number, number, number])[];
  /** [height cm, angle degrees] of each trunk bend. */
  bends?: readonly (readonly [number, number])[];
  /** Trunk height and girth, 30 cm and 40 mm unless given. */
  heightCm?: number;
  girthMm?: number;
  /** The rock the tree stands on and [heading degrees, exposed cm, girth mm] of each root over it; none unless given. */
  overRock?: {
    rock: Rock;
    roots: readonly (readonly [number, number, number])[];
  };
  /** Twigs sprouted on each branch, by the branch's index; none unless given. */
  twigs?: readonly number[];
  /** [lean degrees, heading degrees] the trunk was planted at; upright unless given. */
  lean?: readonly [number, number];
}

/** A fraction as a whole percentage: `20%`. */
const pct = (fraction: number): string => `${String(Math.round(fraction * 100))}%`;

/** Every example twig sprouts halfway through each of `spawnTwig`'s rolls: 40 degrees either side of its branch, 1.5 cm long. */
const twigRoll = (): number => 0.5;

/** The length of a branch an example gives no length for, in cm. */
const DEFAULT_BRANCH_CM = 8;

/** A well-proportioned juniper (taper, proportion and foliage all in the sweet spot) that targets `key`. */
function build(
  key: StyleKey,
  {
    branches,
    bends = [],
    heightCm = 30,
    girthMm = 40,
    twigs = [],
    lean = [0, 0],
    trunks = [],
    trunkBends = [],
    overRock,
  }: Build,
): BonsaiTree {
  const tree = createTree('juniper', 'seed', 0);
  tree.trunk.heightCm = heightCm;
  tree.trunk.girthMm = girthMm;
  tree.trunk.taper = TAPER_TARGET;
  setFoliage(tree, 0.5);
  tree.targetStyle = key;
  for (const [originCm, angleDeg, h, g] of trunks) {
    tree.secondaryTrunks.push({
      heightCm: h,
      girthMm: g,
      taper: TAPER_TARGET,
      movement: [],
      originCm,
      angleDeg,
    });
  }
  for (const [trunkId, y, angleDeg] of trunkBends) {
    tree.secondaryTrunks[trunkId]?.movement.push({ y, angleDeg });
  }
  for (const [y, angle, lengthCm = DEFAULT_BRANCH_CM, trunkId = -1] of branches) {
    addBranch(tree, -1, y, angle, lengthCm, trunkId);
  }
  for (const [y, angleDeg] of bends) tree.trunk.movement.push({ y, angleDeg });
  twigs.forEach((count, parentId) => {
    for (let i = 0; i < count; i++) spawnTwig(tree, parentId, twigRoll);
  });
  [tree.trunk.baseLeanDeg, tree.trunk.baseAngleDeg] = lean;
  if (overRock !== undefined) {
    tree.rock = { ...overRock.rock };
    tree.roots = overRock.roots.map(([angleDeg, exposedCm, girthMm]) => ({
      angleDeg,
      lengthCm: Math.max(exposedCm, rootPathLengthCm(overRock.rock)),
      girthMm,
      exposedCm,
    }));
  }
  return tree;
}

type Row = readonly [originYCm: number, lengthCm: number];

/** Six branches climbing the trunk, longer low and shorter high. */
const TIERS: readonly Row[] = [
  [4, 14],
  [9, 12],
  [14, 10],
  [19, 8],
  [24, 6],
  [28, 5],
];

/** Six branches packed into the top third of the trunk as a dome, longest at its skirt. */
const DOME: readonly Row[] = [
  [20, 11],
  [22, 10],
  [24, 9],
  [26, 8],
  [28, 7],
  [29, 5],
];

/** Four long branches low on the trunk, above where foliage starts, and two short ones in the top third. */
const LOW_GREEN: readonly Row[] = [
  [10, 11],
  [13, 10],
  [16, 9],
  [19, 8],
  [24, 4],
  [28, 3],
];

/** Ten branches up the trunk, longest at the foot. */
const CROWD: readonly Row[] = [
  [3, 14],
  [6, 13],
  [9, 12],
  [12, 11],
  [15, 10],
  [18, 9],
  [21, 8],
  [24, 7],
  [27, 6],
  [29, 5],
];

/** A literati trunk's girth: 22 mm under 30 cm of height, 13.6 mm of height to each mm of girth. */
const SLENDER_GIRTH_MM = 22;

/** Two twigs on each of six branches. */
const TWIGS: readonly number[] = [2, 2, 2, 2, 2, 2];

/** Six branch headings swept off to one side. */
const SWEPT: readonly number[] = [20, 35, 50, 40, 30, 45];

/**
 * The good cascade: 40 cm, because a 30 cm trunk cannot both clear the pot's
 * rim and the stand and drop far enough below the soil. Five bends near the
 * foot carry it out level over the rim, four more past the stand turn it down.
 */
const CASCADE_EXAMPLE: Build = {
  heightCm: 40,
  girthMm: 45,
  branches: [
    [5, 0, 12],
    [8, 180, 12],
    [12, 90, 10],
    [22, 270, 9],
    [26, 90, 6],
    [30, 270, 4],
  ],
  bends: [
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0],
    [5, 0],
    [17, 0],
    [20, 0],
    [23, 0],
    [26, 0],
  ],
};

/** Six branches for a twin trunk: four on the main trunk, two (trunk 0) on the twin, each side's pointing away from the other. */
const TWIN_BRANCHES: Build['branches'] = [
  [8, 270, 12],
  [10, 90, 11, 0],
  [14, 0, 10],
  [16, 180, 9, 0],
  [20, 180, 8],
  [24, 0, 6],
];

/** The good twin: it splits at 4 cm toward 90 degrees, 22 cm tall and 28 mm thick beside the 30 cm, 40 mm main trunk. */
const TWIN: readonly [number, number, number, number] = [4, 90, 22, 28];

/** Six branches for a clump: one on each of three secondary trunks, three high on the main trunk. */
const CLUMP_BRANCHES: Build['branches'] = [
  [6, 0, 12, 0],
  [8, 120, 11, 1],
  [10, 240, 10, 2],
  [14, 60, 9],
  [20, 180, 8],
  [25, 300, 6],
];

/** The rock the root-over-rock examples stand on: 8 cm high, 12 cm wide, so a root's path down its face is 14 cm. */
const EXAMPLE_ROCK: Rock = { heightCm: 8, widthCm: 12, seed: 1 };

/** Four roots round the example rock, each `exposedCm` bare and `girthMm` thick. */
const rootsAround = (exposedCm: number, girthMm: number) =>
  [0, 90, 180, 270].map((angle): readonly [number, number, number] => [angle, exposedCm, girthMm]);

/** Three secondary trunks from the foot, at `headings`, each `extraCm` taller than the good clump's. */
const clumpTrunks = (headings: readonly number[], extraCm = 0) =>
  headings.map((angle, i): readonly [number, number, number, number] => [
    2,
    angle,
    20 - 2 * i + extraCm,
    25 - 2 * i,
  ]);

function example(
  kind: 'good' | 'bad',
  label: string,
  note: string,
  tree: BonsaiTree,
  criterion?: string,
): StyleExample {
  return criterion === undefined
    ? { kind, label, note, tree }
    : { kind, label, note, criterion, tree };
}

/** Granny's note and fresh example trees for one style. */
export function styleNote(key: StyleKey): StyleNote {
  const b = (angles: readonly number[], rows: readonly Row[] = TIERS) =>
    angles.map((a, i): readonly [number, number, number] => {
      const [y, lengthCm] = rows[i] ?? [0, DEFAULT_BRANCH_CM];
      return [y, a, lengthCm];
    });
  switch (key) {
    case 'formal_upright':
      return {
        key,
        note: 'Formal upright is the stiff, proud tree: a straight trunk with branches taking turns. The score looks at neighbouring branches, going up the trunk, and likes each one to point the opposite way from the last. It also wants the crown to make a triangle, widest low and narrowing to the top.',
        examples: [
          example(
            'good',
            'Taking turns',
            'Left, right, left, right, all the way up, and the trunk is as straight as a rule. This is the look I love.',
            build(key, { branches: b([0, 180, 0, 180, 0, 180]) }),
          ),
          example(
            'bad',
            'All on one side',
            'Every branch points the same way, so no branch is balancing the one below it. Wire a few round to the other side.',
            build(key, { branches: b([0, 0, 0, 0, 0, 0]) }),
          ),
          example(
            'bad',
            'Almost, but not quite',
            'Each branch only turns a little from the last, so they march round the trunk in a lazy spiral instead of taking turns. Aim for opposites.',
            build(key, { branches: b([0, 40, 80, 120, 160, 200]) }),
          ),
        ],
      };
    case 'informal_upright':
      return {
        key,
        note: 'Informal upright is the natural tree, the way an old one grows in a field. The trunk wanders in a gentle S but the top comes back to straight up. The score wants a visible curve and a top that stands upright.',
        examples: [
          example(
            'good',
            'A gentle S',
            'It leans out, then comes back, and the top stands up straight: two bends, one each way.',
            build(key, {
              branches: b([180, 180, 180, 0, 0, 0]),
              bends: [
                [8, 0],
                [18, 180],
              ],
            }),
          ),
          example(
            'bad',
            'Straight as a post',
            'No curve at all, so this is a formal upright wearing the wrong label. Wire a bend into the trunk.',
            build(key, { branches: b([180, 180, 180, 0, 0, 0]) }),
          ),
          example(
            'bad',
            'Bent and never came back',
            'Too much lean and the top is leaning too, so it has stopped being upright. Wire the top back towards the sky.',
            build(key, {
              branches: b([180, 180, 180, 0, 0, 0]),
              bends: [
                [8, 0],
                [14, 0],
                [20, 0],
              ],
            }),
          ),
        ],
      };
    case 'slanting':
      return {
        key,
        note: 'Slanting is a tree that leans, as if it grew up leaning from the wind or from a neighbour. The score wants the top clearly leaning, and every bend of the trunk going the same way.',
        examples: [
          example(
            'good',
            'Leaning one way',
            'Two bends, both the same way, so the whole trunk slants and nothing fights it. Lovely.',
            build(key, {
              branches: b([180, 90, 180, 270, 0, 0]),
              bends: [
                [8, 0],
                [18, 0],
              ],
            }),
          ),
          example(
            'bad',
            'Not leaning at all',
            'Stood up straight, so there is nothing slanting about it. It needs a bend or two the same way.',
            build(key, { branches: b([180, 90, 180, 270, 0, 0]) }),
          ),
          example(
            'bad',
            'Bends fighting each other',
            'It leans one way then the other, which cancels out and ends upright again. That is an S, and it belongs to the informal upright.',
            build(key, {
              branches: b([180, 90, 180, 270, 0, 0]),
              bends: [
                [8, 0],
                [18, 180],
              ],
            }),
          ),
        ],
      };
    case 'cascade':
      return {
        key,
        note: 'Cascade is the tree growing down over a cliff edge. The score looks at where the top ends up compared to the foot of the trunk. It wants the tip to hang well below the base, about halfway down the trunk length. The trunk has to clear the rim of the pot on the way: a trunk that runs down through the pot loses marks, and wire will not bend it into the pot.',
        examples: [
          example(
            'good',
            'Hanging down',
            'A long trunk, bent all the same way: out over the rim first, then down past the pot and the stand until the top hangs well below. Just like a tree on a cliff.',
            build(key, CASCADE_EXAMPLE),
          ),
          example(
            'bad',
            'Standing tall',
            'The tip is far above the pot. A cascade has to go down, so it needs a lot of bends.',
            build(key, { branches: b([0, 180, 90, 270, 0, 180]) }),
          ),
          example(
            'bad',
            'Leaning, not falling',
            'It leans out a good way, but the tip is still above the base. That is a slanting tree. Keep bending until it drops.',
            build(key, {
              branches: b([0, 180, 90, 270, 0, 180]),
              bends: [
                [8, 0],
                [18, 0],
              ],
            }),
          ),
        ],
      };
    case 'broom':
      return {
        key,
        note: 'Broom is a straight trunk that opens at the top like a fan or a dome. The score wants the branches high up the trunk, in the top third, and pointing out all around. Then it wants a full crown: twigs on those top branches, and the green pads up there too, not down below.',
        examples: [
          example(
            'good',
            'A full dome up top',
            'Every branch comes out near the top, they point all four ways, and each one has twigs carrying green. It opens like an umbrella.',
            build(key, { branches: b([0, 120, 240, 60, 180, 300], DOME), twigs: TWIGS }),
          ),
          example(
            'bad',
            'High, but all one way',
            'These are up at the top, but they all point the same way, so it is a flag, not a dome. Spread them round.',
            build(key, { branches: b([0, 10, 20, 30, 40, 50], DOME), twigs: TWIGS }),
          ),
          example(
            'bad',
            'The green sits low',
            'Two branches reach the top, but they are bare little sticks, and all the twigs and green are on the low ones. A broom wears its leaves up in the crown. Let the top branches grow and clip the low ones.',
            build(key, {
              branches: b([0, 120, 240, 60, 180, 300], LOW_GREEN),
              twigs: [3, 3, 3, 3],
            }),
          ),
        ],
      };
    case 'literati': {
      const tall = build(key, {
        branches: b([0, 120, 240, 60, 180, 300]),
        girthMm: SLENDER_GIRTH_MM,
      });
      // Stripped: the branches below the top of the trunk are bare.
      for (const branch of tall.branches) {
        if (trunkAttachFraction(tall, branch) < LITERATI_UPPER_FRACTION) branch.foliage = 0;
      }
      return {
        key,
        note: "Literati is the scholar's tree: tall and thin, with a few branches and its leaves only up at the top, like a pine on a mountain after the storms. The score wants the green in the top part of the trunk, a slender trunk, and only a handful of branches. Strip the low branches or prune them off.",
        examples: [
          example(
            'good',
            'Tall and bare, green at the top',
            'The low branches are stripped, so all the green sits in the top of a thin trunk. It looks like a pine on a mountain.',
            tall,
          ),
          example(
            'bad',
            'Green all the way down',
            'The trunk is slender, but the leaves run down it from top to bottom, and most of the green is in the lower part. Strip the low branches or prune them off.',
            build(key, { branches: b([0, 120, 240, 60, 180, 300]), girthMm: SLENDER_GIRTH_MM }),
          ),
          example(
            'bad',
            'A crowd of branches',
            'Ten branches is far too many for a scholar. It looks busy, not lonely, and the green is spread through the whole trunk.',
            build(key, {
              branches: b([0, 120, 240, 60, 180, 300, 30, 150, 270, 90], CROWD),
              girthMm: SLENDER_GIRTH_MM,
            }),
          ),
        ],
      };
    }
    case 'windswept':
      return {
        key,
        note: `Windswept looks as if a gale has been blowing at it for years, with all its growth swept one way. The score wants the branches and their twigs to point in the same direction, and the trunk to lean that way too, somewhere between ${String(WINDSWEPT_LEAN_BAND.lo)} and ${String(WINDSWEPT_LEAN_BAND.hi)} degrees. Lean it at repotting, or wire it over.`,
        examples: [
          example(
            'good',
            'Leaning with the wind',
            'Every branch and twig streams off to the same side, and the trunk leans after them, as if from a gale. That is the look.',
            build(key, { branches: b(SWEPT), twigs: TWIGS, lean: [25, 35] }),
          ),
          example(
            'bad',
            'Standing up in a gale',
            'The branches are blown one way, but the trunk stands straight up, so the wind has not touched it. Lean it the way the branches go.',
            build(key, { branches: b(SWEPT), twigs: TWIGS }),
          ),
          example(
            'bad',
            'Branches all round',
            'The trunk leans, but the branches point every direction, so there is no wind here at all. Wire them round to the side it leans.',
            build(key, { branches: b([0, 60, 120, 180, 240, 300]), lean: [25, 35] }),
          ),
        ],
      };
    case 'twin_trunk':
      return {
        key,
        note: `Twin trunk is two trunks from one root, a parent and its child. Raise a low branch into a second trunk to start one. The score wants exactly one second trunk, splitting off in the lowest ${pct(TWIN_TRUNK_SPLIT.hi)} of the main trunk, between ${pct(TWIN_TRUNK_HEIGHT_BAND.lo)} and ${pct(TWIN_TRUNK_HEIGHT_BAND.hi)} of its height and thinner than it, with its top staying on its own side.`,
        examples: [
          example(
            'good',
            'Parent and child',
            'The second trunk leaves right at the foot, grows to about three quarters of the main one and stays slimmer, leaning gently away. Two trees that clearly belong together.',
            build(key, { branches: TWIN_BRANCHES, trunks: [TWIN] }),
          ),
          example(
            'bad',
            'Split too high',
            'The second trunk comes off halfway up, so it reads as a big branch, not a twin. A twin wants to split near the soil.',
            build(key, { branches: TWIN_BRANCHES, trunks: [[15, 90, 22, 28]] }),
          ),
          example(
            'bad',
            'Crossing over',
            'The second trunk was wired back across the main one, so the two cross. Bend it away to its own side.',
            build(key, {
              branches: TWIN_BRANCHES,
              trunks: [TWIN],
              trunkBends: [
                [0, 2, 270],
                [0, 4, 270],
                [0, 6, 270],
              ],
            }),
          ),
        ],
      };
    case 'clump':
      return {
        key,
        note: `Clump is a little thicket, several trunks rising from one root. The score wants ${String(CLUMP_TRUNK_BAND.lo)} to ${String(CLUMP_TRUNK_BAND.hi)} trunks beside the main one, every one of them shorter than it, with their tops spread all round it rather than leaning off to one side.`,
        examples: [
          example(
            'good',
            'A family round the parent',
            'Three smaller trunks rise from the foot, one each way round the tall main trunk, like a little grove.',
            build(key, { branches: CLUMP_BRANCHES, trunks: clumpTrunks([0, 120, 240]) }),
          ),
          example(
            'bad',
            'All to one side',
            'The trunks are the right size, but they all lean off the same way, so the main trunk stands at the edge of its own clump. Spread them round.',
            build(key, { branches: CLUMP_BRANCHES, trunks: clumpTrunks([80, 100, 120]) }),
          ),
          example(
            'bad',
            'Taller than the parent',
            'The side trunks have outgrown the main one, so there is no leader. Keep them shorter.',
            build(key, { branches: CLUMP_BRANCHES, trunks: clumpTrunks([0, 120, 240], 14) }),
          ),
        ],
      };
    case 'root_over_rock':
      return {
        key,
        note: `Root over rock is a tree standing on a rock with its roots clasping the stone on their way down to the soil. The score wants ${String(ROOT_OVER_ROCK_ROOT_BAND.lo)} to ${String(ROOT_OVER_ROCK_ROOT_BAND.hi)} roots, each bare down the rock's face to the soil, and each between ${pct(ROOT_OVER_ROCK_GIRTH_BAND.lo)} and ${pct(ROOT_OVER_ROCK_GIRTH_BAND.hi)} of the trunk's girth. To start one, plant the tree over a rock at a spring repot, then uncover the roots a step at a time at a spring repot as they grow. Uncovering sometimes shows a new root, and a spring repot can remove one, so the count is yours to shape.`,
        examples: [
          example(
            'good',
            'Clasping the rock',
            'Four roots run bare from the trunk down the whole face of the rock, each about half as thick as the trunk. That is the look.',
            build(key, {
              branches: b([0, 180, 0, 180, 0, 180]),
              overRock: {
                rock: EXAMPLE_ROCK,
                roots: rootsAround(rootPathLengthCm(EXAMPLE_ROCK), 20),
              },
            }),
          ),
          example(
            'bad',
            'Still buried',
            'The roots are there, but the soil still covers them, so the rock shows no roots at all. Uncover them at a spring repot.',
            build(key, {
              branches: b([0, 180, 0, 180, 0, 180]),
              overRock: { rock: EXAMPLE_ROCK, roots: rootsAround(0, 20) },
            }),
          ),
          example(
            'bad',
            'Thin as string',
            'The roots run bare down the rock, but they are hair-thin beside the trunk. Give them time to thicken.',
            build(key, {
              branches: b([0, 180, 0, 180, 0, 180]),
              overRock: {
                rock: EXAMPLE_ROCK,
                roots: rootsAround(rootPathLengthCm(EXAMPLE_ROCK), 1),
              },
            }),
          ),
        ],
      };
  }
}

/** Granny's note and example trees for every style, in `STYLE_KEYS` order. */
export function styleNotes(): StyleNote[] {
  return STYLE_KEYS.map(styleNote);
}

export interface WiringExample {
  kind: 'good' | 'bad';
  label: string;
  /** What the wire does and what to look for. */
  note: string;
  /** The criterion the note says the wire affects. */
  criterion: string;
  /** The tree before the wire goes on. */
  before: BonsaiTree;
  /** The same tree after it, carrying the wire record `training.ts` makes. */
  after: BonsaiTree;
}

export interface WiringNotes {
  trunk: WiringExample[];
  branch: WiringExample[];
}

/** A slanting-style tree with one bend already in the trunk. */
function leaningTree(): BonsaiTree {
  return build('slanting', {
    branches: [
      [5, 0],
      [12, 180],
      [20, 90],
      [27, 270],
    ],
    bends: [[8, 0]],
  });
}

/** Wire the trunk of a fresh `leaningTree` at 18 cm toward `angleDeg`. */
function wiredTrunk(angleDeg: number): BonsaiTree {
  const state = createNewGameState();
  inventoryAdd(state.inventory, 'wire', 1);
  const tree = leaningTree();
  wireTrunk(tree, state, 18, angleDeg);
  return tree;
}

/** The branch a wiring example wires: the third, at 20 cm, clear of the pot so its coil shows. */
const WIRED_BRANCH = 2;

/** A tree with four thin branches; when `bendDeg` is given, `WIRED_BRANCH` is wired to it. */
function branchTree(bendDeg?: number): BonsaiTree {
  const tree = build('formal_upright', {
    branches: [
      [5, 0],
      [12, 180],
      [20, 0],
      [27, 180],
    ],
  });
  if (bendDeg !== undefined) {
    const state = createNewGameState();
    inventoryAdd(state.inventory, 'wire', 1);
    applyWire(tree, state, WIRED_BRANCH, bendDeg);
  }
  return tree;
}

/** Granny's wiring examples, each with the tree before and after the wire. */
export function wiringNotes(): WiringNotes {
  const slanting = `${STYLE_LABEL_PREFIX}Slanting`;
  return {
    trunk: [
      {
        kind: 'good',
        label: 'Wire the trunk the same way',
        note: 'The trunk already leans a little. A wire at the same angle leans it further, so it slants properly and the Slanting mark goes up. Look for every bend pointing the same way.',
        criterion: slanting,
        before: leaningTree(),
        after: wiredTrunk(0),
      },
      {
        kind: 'bad',
        label: 'Wire the trunk back the other way',
        note: 'A wire against the lean pulls the trunk back upright, so the tree stops slanting and the Slanting mark drops. Wire with the lean, not against it.',
        criterion: slanting,
        before: leaningTree(),
        after: wiredTrunk(180),
      },
    ],
    branch: [
      {
        kind: 'good',
        label: 'A gentle bend on a thin branch',
        note: 'A thin young branch takes a small bend easily and it stays healthy, so Vitality holds. A wire changes how the branch sits and looks. The marks for spread are worked out from where the branches grow on the trunk, so wiring does not change them.',
        criterion: 'Vitality',
        before: branchTree(),
        after: branchTree(30),
      },
      {
        kind: 'bad',
        label: 'Bending it too far',
        note: 'Bend a branch past what it can bear and it is hurt: the tree loses health, and Vitality multiplies the whole score. Small bends on thin branches. Wiring does not change the spread marks either.',
        criterion: 'Vitality',
        before: branchTree(),
        after: branchTree(80),
      },
    ],
  };
}
