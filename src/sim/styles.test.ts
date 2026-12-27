import { describe, expect, it } from 'vitest';
import type { BonsaiTree, Branch, SecondaryTrunk, StyleKey, TrunkMovement } from './types';
import { crownShape } from './crownShape';
import { potFouling } from './pots';
import {
  BROOM_BRANCH_SHARE,
  BROOM_UPPER_FRACTION,
  CLUMP_TRUNK_BAND,
  FORMAL_UPRIGHT_CROWN_SHARE,
  LITERATI_BASE_SHARE,
  LITERATI_BRANCH_BAND,
  LITERATI_FEW_SHARE,
  LITERATI_SLENDER_BAND,
  LITERATI_SLENDER_SHARE,
  LITERATI_UPPER_FRACTION,
  ROOT_OVER_ROCK_GIRTH_BAND,
  ROOT_OVER_ROCK_ROOT_BAND,
  STYLES,
  SECONDARY_UPRIGHT_DEG,
  STYLE_KEYS,
  TWIN_TRUNK_HEIGHT_BAND,
  TWIN_TRUNK_SPLIT,
  WINDSWEPT_BRANCH_SHARE,
  WINDSWEPT_LEAN_BAND,
  broomCrown,
  literatiGreenAtTop,
  getStyle,
  secondaryTopOffset,
  windsweptLeanBand,
} from './styles';
import { SCENARIOS, type ScenarioKey } from './scenarios';
import { createNewGameState } from './state';

const testState = createNewGameState();

function makeTree(
  opts: {
    heightCm?: number;
    movement?: TrunkMovement[];
    branches?: Partial<Branch>[];
    baseLeanDeg?: number;
    baseAngleDeg?: number;
  } = {},
): BonsaiTree {
  const branches: Branch[] = (opts.branches ?? []).map((b, i) => ({
    id: i,
    parentId: -1,
    trunkId: -1,
    originY: 10,
    angle: 0,
    length: 8,
    girth: 3,
    wired: false,
    bend: 0,
    bendV: 0,
    dead: false,
    foliage: 0.5,
    ...b,
  }));
  return {
    id: 0,
    speciesKey: 'juniper',
    origin: 'cutting',
    name: 'Test',
    ageDays: 0,
    vitality: 100,
    vigor: 50,
    waterLevel: 100,
    lastWateredDay: 1,
    lastFedDay: 1,
    fertilizedUntilDay: 0,
    potId: -1,
    potPosCm: { x: 0, y: 0 },
    timeAccel: 1,
    trunk: {
      heightCm: opts.heightCm ?? 30,
      girthMm: 10,
      taper: 0.5,
      movement: opts.movement ?? [],
      baseLeanDeg: opts.baseLeanDeg ?? 0,
      baseAngleDeg: opts.baseAngleDeg ?? 0,
      foliage: 0.5,
    },
    secondaryTrunks: [],
    branches,
    rock: null,
    roots: [],
    wiresApplied: [],
    clipsHistory: [],
    prunesHistory: [],
    pinchesHistory: [],
    stripsHistory: [],
    repotsHistory: [],
    styleTags: [],
    targetStyle: '',
    revision: 0,
  };
}

const score = (key: StyleKey, tree: BonsaiTree) => getStyle(key).score(tree, testState);

describe('style table', () => {
  it('lists the six prototype styles in order, then the multi-trunk ones', () => {
    expect(STYLE_KEYS).toEqual([
      'formal_upright',
      'informal_upright',
      'slanting',
      'cascade',
      'broom',
      'windswept',
      'twin_trunk',
      'clump',
      'root_over_rock',
      'literati',
    ]);
    for (const key of STYLE_KEYS) {
      expect(STYLES[key].key).toBe(key);
      expect(getStyle(key)).toBe(STYLES[key]);
    }
  });

  it('keeps the prototype display names and descriptions', () => {
    expect(STYLES.formal_upright.displayName).toBe('Formal Upright (Chokkan)');
    expect(STYLES.informal_upright.displayName).toBe('Informal Upright (Moyogi)');
    expect(STYLES.slanting.displayName).toBe('Slanting (Shakan)');
    expect(STYLES.cascade.displayName).toBe('Cascade (Kengai)');
    expect(STYLES.broom.displayName).toBe('Broom (Hokidachi)');
    expect(STYLES.windswept.displayName).toBe('Windswept (Fukinagashi)');
    expect(STYLES.cascade.description).toBe("Main growth descends below the pot's rim.");
  });
});

describe('formal_upright', () => {
  /** The score for a given alternation part: the crown's share is the tree's own triangle fit. */
  function blended(tree: BonsaiTree, alternation: number): number {
    return (
      (1 - FORMAL_UPRIGHT_CROWN_SHARE) * alternation +
      FORMAL_UPRIGHT_CROWN_SHARE * crownShape(tree).triangleFit
    );
  }

  it('shares a quarter of the score with the crown', () => {
    expect(FORMAL_UPRIGHT_CROWN_SHARE).toBe(0.25);
  });

  it('returns 0.5 with fewer than 2 branches', () => {
    expect(score('formal_upright', makeTree())).toBe(0.5);
    expect(score('formal_upright', makeTree({ branches: [{}] }))).toBe(0.5);
  });

  it('scores alternating 0/180 angles as a full alternation part plus the crown share', () => {
    // Moves because formal upright now reads the crown (#1184).
    const tree = makeTree({
      branches: [
        { originY: 5, angle: 0 },
        { originY: 10, angle: 180 },
        { originY: 15, angle: 0 },
        { originY: 20, angle: 180 },
      ],
    });
    expect(score('formal_upright', tree)).toBeCloseTo(blended(tree, 1), 12);
  });

  it('scores identical angles as only the crown share', () => {
    // Moves because formal upright now reads the crown (#1184).
    const tree = makeTree({
      branches: [
        { originY: 5, angle: 90 },
        { originY: 10, angle: 90 },
        { originY: 15, angle: 90 },
      ],
    });
    expect(score('formal_upright', tree)).toBeCloseTo(blended(tree, 0), 12);
  });

  it('sorts by height and uses the shortest arc', () => {
    // Unsorted input; by height: 0 (y=5), 350 (y=10) -> arc 10 -> 10/180.
    // Moves because formal upright now reads the crown (#1184).
    const tree = makeTree({
      branches: [
        { originY: 10, angle: 350 },
        { originY: 5, angle: 0 },
      ],
    });
    expect(score('formal_upright', tree)).toBeCloseTo(blended(tree, 10 / 180), 12);
  });

  it('scores a triangle crown above an inverted one by the share of the fit difference', () => {
    // The same alternating angles and tiers; only the lengths differ: long low and short
    // high (a triangle), or short low and long high (inverted).
    const tiers = [
      { originY: 10, angle: 0 },
      { originY: 14, angle: 180 },
      { originY: 18, angle: 0 },
      { originY: 22, angle: 180 },
      { originY: 26, angle: 0 },
    ];
    const lengths = [14, 11, 8, 5, 2];
    const withLengths = (ls: number[]): BonsaiTree =>
      makeTree({
        heightCm: 30,
        branches: tiers.map((t, i) => ({ ...t, length: ls[i] ?? 0 })),
      });
    const triangle = withLengths(lengths);
    const inverted = withLengths([...lengths].reverse());
    const fitGap = crownShape(triangle).triangleFit - crownShape(inverted).triangleFit;
    expect(fitGap).toBeGreaterThan(0.3);
    expect(score('formal_upright', triangle) - score('formal_upright', inverted)).toBeCloseTo(
      FORMAL_UPRIGHT_CROWN_SHARE * fitGap,
      12,
    );
  });
});

describe('informal_upright', () => {
  it('scores a straight trunk 0 (max lean 0 -> curve score 0)', () => {
    expect(score('informal_upright', makeTree())).toBe(0);
  });

  it('rewards a bend that returns to vertical', () => {
    // +20 then -20: max lean 20, apex lean 0 -> (1 - 5/25) * 1 = 0.8
    const tree = makeTree({
      movement: [
        { y: 5, angleDeg: 0 },
        { y: 15, angleDeg: 180 },
      ],
    });
    expect(score('informal_upright', tree)).toBeCloseTo(0.8, 9);
  });

  it('penalises an apex left leaning', () => {
    // One 20 degree event: curve 0.8, upright 1 - 20/30.
    const tree = makeTree({ movement: [{ y: 5, angleDeg: 0 }] });
    expect(score('informal_upright', tree)).toBeCloseTo(0.8 * (1 - 20 / 30), 9);
  });
});

describe('slanting', () => {
  it('scores a straight trunk 0', () => {
    expect(score('slanting', makeTree())).toBe(0);
  });

  it('scores two same-direction events (40 degree lean) as 1', () => {
    const tree = makeTree({
      movement: [
        { y: 5, angleDeg: 45 },
        { y: 10, angleDeg: 45 },
      ],
    });
    expect(score('slanting', tree)).toBeCloseTo(1, 9);
  });

  it('falls off outside the 25..45 plateau', () => {
    // 20 degree lean: 1 - (15 - 10)/30
    const tree = makeTree({ movement: [{ y: 5, angleDeg: 0 }] });
    expect(score('slanting', tree)).toBeCloseTo(1 - 5 / 30, 9);
  });
});

describe('cascade', () => {
  it('scores a straight trunk 0', () => {
    expect(score('cascade', makeTree())).toBe(0);
  });

  it('scores > 0 once many same-direction events carry the tip below the base', () => {
    const movement: TrunkMovement[] = [];
    for (let i = 0; i < 9; i++) movement.push({ y: 0, angleDeg: 0 });
    // 180 degrees at the base: trunk points straight down, drop = full arc -> clamped 1,
    // but every below-soil sample is inside the pot's rim, so nothing clears it.
    expect(score('cascade', makeTree({ movement }))).toBe(0);

    const spread: TrunkMovement[] = [];
    for (let y = 0; y <= 20; y += 2.5) spread.push({ y, angleDeg: 90 });
    const s = score('cascade', makeTree({ heightCm: 30, movement: spread }));
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThanOrEqual(1);
  });

  it('wants the trunk to clear the pot: the same drop scores 1 out past the rim and 0 through it', () => {
    const through: TrunkMovement[] = [];
    for (let i = 0; i < 9; i++) through.push({ y: 0, angleDeg: 0 });
    // Four bends at the base send it out at 80 degrees; five more at 12 cm turn it straight down.
    const clear: TrunkMovement[] = [];
    for (let i = 0; i < 4; i++) clear.push({ y: 0, angleDeg: 0 });
    for (let i = 0; i < 5; i++) clear.push({ y: 12, angleDeg: 0 });
    expect(score('cascade', makeTree({ movement: clear }))).toBeCloseTo(1, 9);
    expect(score('cascade', makeTree({ movement: through }))).toBe(0);
  });

  it('scales the drop by the share of below-soil samples that clear the rim', () => {
    // Out at 80 degrees to 5 cm, then 20 degrees off straight down: it starts inside the rim and
    // ends outside it, so only some of its descent is in the pot.
    const movement: TrunkMovement[] = [];
    for (let i = 0; i < 4; i++) movement.push({ y: 0, angleDeg: 0 });
    for (let i = 0; i < 4; i++) movement.push({ y: 5, angleDeg: 0 });
    const tree = makeTree({ movement });
    const { fouled, below } = potFouling(tree, testState);
    expect(fouled).toBeGreaterThan(0);
    expect(fouled).toBeLessThan(below);
    expect(score('cascade', tree)).toBeCloseTo(1 - fouled / below, 9);
  });

  it('counts a secondary trunk running down through the pot against the clearance', () => {
    const clear: TrunkMovement[] = [];
    for (let i = 0; i < 4; i++) clear.push({ y: 0, angleDeg: 0 });
    for (let i = 0; i < 5; i++) clear.push({ y: 12, angleDeg: 0 });
    const tree = makeTree({ movement: clear });
    tree.secondaryTrunks.push({
      heightCm: 30,
      girthMm: 4,
      taper: 0.3,
      movement: Array.from({ length: 8 }, () => ({ y: 0, angleDeg: 180 })),
      originCm: 0,
      angleDeg: 180,
    });
    const { fouled, below } = potFouling(tree, testState);
    expect(fouled).toBeGreaterThan(0);
    expect(score('cascade', tree)).toBeCloseTo(1 - fouled / below, 9);
    expect(score('cascade', tree)).toBeLessThan(1);
  });
});

describe('broom', () => {
  it('scores 0 with no branches', () => {
    expect(score('broom', makeTree())).toBe(0);
  });

  it('pins its constants', () => {
    expect([BROOM_UPPER_FRACTION, BROOM_BRANCH_SHARE]).toEqual([0.66, 0.5]);
  });

  /** Four branches spread round the top third of a 30 cm trunk. */
  const dome = (): Partial<Branch>[] =>
    [0, 90, 180, 270].map((angle, i) => ({ originY: 22 + i, angle }));

  it('gives a spread top-third dome with no twigs its branch share plus half its crown', () => {
    // No twigs (twig share 0), every pad up top (pad cover 1): crown 0.5.
    const tree = makeTree({ heightCm: 30, branches: dome() });
    expect(broomCrown(tree)).toBe(0.5);
    expect(score('broom', tree)).toBeCloseTo(
      BROOM_BRANCH_SHARE + (1 - BROOM_BRANCH_SHARE) * 0.5,
      9,
    );
  });

  it('scores 1 for the same dome with a twig on every branch', () => {
    const twigs = [0, 1, 2, 3].map((parentId) => ({ parentId, originY: 4, length: 1.5 }));
    const tree = makeTree({ heightCm: 30, branches: [...dome(), ...twigs] });
    expect(broomCrown(tree)).toBe(1);
    expect(score('broom', tree)).toBeCloseTo(1, 9);
  });

  it('uses 0.66 as the upper-third threshold', () => {
    const tree = makeTree({
      heightCm: 100,
      branches: [
        { originY: 66, angle: 0 },
        { originY: 65, angle: 180 },
      ],
    });
    // Branch part 0.5; no twigs, half the pad length up top: crown 0.25.
    expect(broomCrown(tree)).toBe(0.25);
    expect(score('broom', tree)).toBeCloseTo(0.5 * (0.5 + 0.5 * 0.25), 9);
  });

  it('weights pad cover by length, counting a twig at the height its branch leaves the trunk', () => {
    const bare = makeTree({
      heightCm: 30,
      branches: [
        { originY: 25, angle: 0, length: 4 },
        { originY: 15, angle: 180, length: 12 },
      ],
    });
    expect(broomCrown(bare)).toBeCloseTo((0 + 4 / 16) / 2, 12);

    // A twig on the high branch takes its pad: twig share 1, its 1.5 cm pad up top.
    const twigged = makeTree({
      heightCm: 30,
      branches: [...bare.branches, { parentId: 0, originY: 2, length: 1.5 }],
    });
    expect(broomCrown(twigged)).toBeCloseTo((1 + 1.5 / 13.5) / 2, 12);
  });

  it('counts a low live branch in pad cover, and leaves jin out of it', () => {
    const tree = makeTree({
      heightCm: 30,
      branches: [
        { originY: 25, angle: 0 },
        { originY: 5, angle: 180, length: 20 },
      ],
    });
    expect(broomCrown(tree)).toBeCloseTo(8 / 28 / 2, 12);
    const low = tree.branches[1];
    if (!low) throw new Error('no branch');
    low.dead = true;
    expect(broomCrown(tree)).toBe(0.5);
  });
});

describe('windswept', () => {
  it('pins its constants', () => {
    expect(WINDSWEPT_BRANCH_SHARE).toBe(0.4);
    expect(WINDSWEPT_LEAN_BAND).toEqual({ lo: 15, hi: 45, falloff: 15 });
  });

  it('scores a lean 1 inside 15..45 degrees, falling to 0 at 15 degrees either side', () => {
    expect([0, 7.5, 15, 30, 45, 52.5, 60, 90].map(windsweptLeanBand)).toEqual([
      0, 0.5, 1, 1, 1, 0.5, 0, 0,
    ]);
  });

  it('returns 0.5 with fewer than 2 trunk branches, whatever its twigs', () => {
    expect(score('windswept', makeTree({ branches: [{}] }))).toBe(0.5);
    const twigs = [{}, { parentId: 0 }, { parentId: 0 }];
    expect(score('windswept', makeTree({ branches: twigs }))).toBe(0.5);
  });

  const swept = (): Partial<Branch>[] => [{ angle: 45 }, { angle: 45 }, { angle: 45 }];

  it('gives identical angles on an upright trunk only the branch share', () => {
    expect(score('windswept', makeTree({ branches: swept() }))).toBeCloseTo(
      WINDSWEPT_BRANCH_SHARE,
      12,
    );
  });

  it('scores identical angles 1 with the trunk leaning their way inside the band', () => {
    const tree = makeTree({ branches: swept(), baseLeanDeg: 30, baseAngleDeg: 45 });
    expect(score('windswept', tree)).toBeCloseTo(1, 12);
  });

  it('scales the lean by how well its heading agrees with the sweep', () => {
    const across = makeTree({ branches: swept(), baseLeanDeg: 30, baseAngleDeg: 105 });
    expect(score('windswept', across)).toBeCloseTo(0.4 + 0.6 * 0.5, 9);
    const against = makeTree({ branches: swept(), baseLeanDeg: 30, baseAngleDeg: 225 });
    expect(score('windswept', against)).toBeCloseTo(WINDSWEPT_BRANCH_SHARE, 9);
  });

  it('reads the lean at the top, so a wired bend counts as well as a lean at the roots', () => {
    const movement: TrunkMovement[] = [{ y: 5, angleDeg: 45 }];
    expect(score('windswept', makeTree({ branches: swept(), movement }))).toBeCloseTo(1, 9);
  });

  it('scores opposite angles as 0, however the trunk leans', () => {
    const branches = [{ angle: 0 }, { angle: 180 }];
    expect(score('windswept', makeTree({ branches }))).toBeCloseTo(0, 12);
    expect(score('windswept', makeTree({ branches, baseLeanDeg: 30 }))).toBeCloseTo(0, 12);
  });

  it('sweeps twigs with the branches', () => {
    const branches = [{ angle: 0 }, { angle: 0 }];
    const back = makeTree({
      branches: [...branches, { parentId: 0, angle: 180 }, { parentId: 1, angle: 180 }],
    });
    expect(score('windswept', back)).toBeCloseTo(0, 12);
    const side = makeTree({
      branches: [...branches, { parentId: 0, angle: 90 }, { parentId: 1, angle: 90 }],
    });
    expect(score('windswept', side)).toBeCloseTo(WINDSWEPT_BRANCH_SHARE * (Math.SQRT2 / 2), 12);
  });
});

describe('a lean at the roots', () => {
  it('gives formal upright no lean term: only the crown it reads moves', () => {
    // Moves because formal upright now reads the crown (#1184); the alternation part is still 1.
    const branches = [{ angle: 0 }, { angle: 180, originY: 15 }];
    const leaned = makeTree({ branches, baseLeanDeg: 45 });
    expect(score('formal_upright', leaned)).toBeCloseTo(
      1 - FORMAL_UPRIGHT_CROWN_SHARE + FORMAL_UPRIGHT_CROWN_SHARE * crownShape(leaned).triangleFit,
      12,
    );
  });

  it('costs informal upright its upright apex', () => {
    // An unbent trunk at 25 degrees: curve 1, upright 1 - 25/30.
    expect(score('informal_upright', makeTree({ baseLeanDeg: 25 }))).toBeCloseTo(1 - 25 / 30, 9);
  });

  it('carries a slanting trunk into its plateau, given a bend event to score', () => {
    const movement: TrunkMovement[] = [{ y: 5, angleDeg: 0 }];
    // A 15 degree lean plus one 20 degree bend the same way: 35, the plateau's middle.
    expect(score('slanting', makeTree({ movement, baseLeanDeg: 15 }))).toBeCloseTo(1, 9);
    // Lean the other way and the apex is 5 degrees off vertical: 1 - 20/30.
    const against = makeTree({ movement, baseLeanDeg: 15, baseAngleDeg: 180 });
    expect(score('slanting', against)).toBeCloseTo(1 - 20 / 30, 9);
    // The formula reads the bend events' direction, so a lean alone scores 0.
    expect(score('slanting', makeTree({ baseLeanDeg: 35 }))).toBe(0);
  });

  it('lets fewer bends carry a cascade below the base and out past the rim', () => {
    const movement: TrunkMovement[] = [2, 4, 6].map((y) => ({ y, angleDeg: 0 }));
    expect(score('cascade', makeTree({ movement }))).toBe(0);
    const leaning = makeTree({ movement, baseLeanDeg: 45 });
    expect(score('cascade', leaning)).toBeGreaterThan(0);
    expect(potFouling(leaning, testState).fouled).toBe(0);
  });
});

/** A secondary trunk for a `makeTree` tree (30 cm main trunk, 10 mm thick): low, thinner, 0.7 of its height. */
function secondary(over: Partial<SecondaryTrunk> = {}): SecondaryTrunk {
  return { heightCm: 21, girthMm: 6, taper: 0.5, movement: [], originCm: 3, angleDeg: 90, ...over };
}

function withTrunks(...trunks: SecondaryTrunk[]): BonsaiTree {
  const tree = makeTree();
  tree.secondaryTrunks.push(...trunks);
  return tree;
}

const rounded = (values: number[]) => values.map((v) => Number(v.toFixed(9)));

describe('twin_trunk', () => {
  it('pins its constants', () => {
    expect(TWIN_TRUNK_SPLIT).toEqual({ hi: 0.2, falloff: 0.2 });
    expect(TWIN_TRUNK_HEIGHT_BAND).toEqual({ lo: 0.6, hi: 0.85, falloff: 0.25 });
  });

  it('scores 1 for one low, thinner secondary at 0.7 of the height, its top on its own side', () => {
    expect(score('twin_trunk', withTrunks(secondary()))).toBe(1);
  });

  it('wants exactly one secondary trunk', () => {
    expect(score('twin_trunk', withTrunks())).toBe(0);
    expect(score('twin_trunk', withTrunks(secondary(), secondary({ angleDeg: 270 })))).toBe(0);
  });

  it('wants the split in the lowest fifth, falling to 0 at two fifths', () => {
    const at = (fraction: number) =>
      score('twin_trunk', withTrunks(secondary({ originCm: 30 * fraction })));
    expect(rounded([0, 0.2, 0.3, 0.4, 0.5].map(at))).toEqual([1, 1, 0.5, 0, 0]);
  });

  it('wants 0.6 to 0.85 of the main trunk height, falling off 0.25 either side', () => {
    const at = (ratio: number) =>
      score('twin_trunk', withTrunks(secondary({ heightCm: 30 * ratio })));
    expect(rounded([0.35, 0.475, 0.6, 0.85, 0.975, 1.1].map(at))).toEqual([0, 0.5, 1, 1, 0.5, 0]);
  });

  it('wants the secondary thinner than the main trunk', () => {
    expect(score('twin_trunk', withTrunks(secondary({ girthMm: 10 })))).toBe(0);
  });

  it('scores 0 when the secondary is wired back across the main trunk', () => {
    const movement: TrunkMovement[] = [2, 4, 6].map((y) => ({ y, angleDeg: 270 }));
    expect(secondaryTopOffset(withTrunks(secondary()), 0).y).toBeGreaterThan(0);
    const crossed = withTrunks(secondary({ movement }));
    expect(secondaryTopOffset(crossed, 0).y).toBeLessThan(0);
    expect(score('twin_trunk', crossed)).toBe(0);
  });
});

describe('clump', () => {
  const around = (headings: readonly number[], heightCm = 20) =>
    withTrunks(...headings.map((angleDeg) => secondary({ angleDeg, heightCm })));

  it('pins its constant', () => {
    expect(CLUMP_TRUNK_BAND).toEqual({ lo: 2, hi: 4, falloff: 2 });
  });

  it('scores two to four shorter secondaries spread evenly round the main trunk 1', () => {
    expect(score('clump', around([0, 180]))).toBeCloseTo(1, 9);
    expect(score('clump', around([0, 120, 240]))).toBeCloseTo(1, 9);
    expect(score('clump', around([0, 90, 180, 270]))).toBeCloseTo(1, 9);
  });

  it('scores no secondary or a lone one 0, and five half', () => {
    expect(score('clump', around([]))).toBe(0);
    expect(score('clump', around([0]))).toBe(0);
    expect(score('clump', around([0, 72, 144, 216, 288]))).toBeCloseTo(0.5, 9);
  });

  it('scales by the share of secondaries shorter than the main trunk', () => {
    expect(
      score(
        'clump',
        withTrunks(secondary({ angleDeg: 0 }), secondary({ angleDeg: 180, heightCm: 30 })),
      ),
    ).toBeCloseTo(0.5, 9);
  });

  it('scores tops all to one side near 0', () => {
    expect(score('clump', around([80, 90, 100]))).toBeLessThan(0.05);
  });
});

describe('root over rock', () => {
  const path = 14;
  const over = (count: number, exposedCm: number, girthMm: number) => {
    const tree = makeTree({});
    tree.trunk.girthMm = 40;
    tree.rock = { heightCm: 8, widthCm: 12, seed: 1 };
    tree.roots = Array.from({ length: count }, (_, i) => ({
      angleDeg: (i * 360) / count,
      lengthCm: path + 3,
      girthMm,
      exposedCm,
    }));
    return tree;
  };

  it('pins its constants', () => {
    expect(ROOT_OVER_ROCK_ROOT_BAND).toEqual({ lo: 3, hi: 5, falloff: 2 });
    expect(ROOT_OVER_ROCK_GIRTH_BAND).toEqual({ lo: 0.3, hi: 0.7, falloff: 0.3 });
  });

  it('scores a tree with no rock or no roots 0', () => {
    const noRock = over(4, path, 20);
    noRock.rock = null;
    expect(score('root_over_rock', noRock)).toBe(0);
    expect(score('root_over_rock', over(0, path, 20))).toBe(0);
  });

  it('scores buried roots 0', () => {
    expect(score('root_over_rock', over(4, 0, 20))).toBe(0);
  });

  it('scores 3 to 5 roots, bare to the soil and half the trunk girth, 1', () => {
    for (const n of [3, 4, 5]) expect(score('root_over_rock', over(n, path, 20))).toBeCloseTo(1, 9);
  });

  it('scores two roots half, and one or seven roots 0', () => {
    expect(score('root_over_rock', over(2, path, 20))).toBeCloseTo(0.5, 9);
    expect(score('root_over_rock', over(1, path, 20))).toBe(0);
    expect(score('root_over_rock', over(7, path, 20))).toBe(0);
  });

  it('scores a tree with a root added or removed by the count it is left with', () => {
    expect(score('root_over_rock', over(5, path, 20))).toBeGreaterThan(
      score('root_over_rock', over(6, path, 20)),
    );
    expect(score('root_over_rock', over(6, path, 20))).toBeGreaterThan(
      score('root_over_rock', over(7, path, 20)),
    );
    expect(score('root_over_rock', over(2, path, 20))).toBeLessThan(
      score('root_over_rock', over(3, path, 20)),
    );
  });

  it('scales by the share of the rock the roots bare', () => {
    expect(score('root_over_rock', over(4, path / 2, 20))).toBeCloseTo(0.5, 9);
  });

  it('clamps a root bare beyond the rock at 1', () => {
    expect(score('root_over_rock', over(4, path + 3, 20))).toBeCloseTo(1, 9);
    const mixed = over(4, path * 10, 20);
    const [first] = mixed.roots;
    if (first !== undefined) first.exposedCm = 0;
    expect(score('root_over_rock', mixed)).toBeCloseTo(0.75, 9);
  });

  it('scores roots thinner than the girth band by how far below it they are', () => {
    expect(score('root_over_rock', over(4, path, 6))).toBeCloseTo(0.5, 9);
    expect(score('root_over_rock', over(4, path, 12))).toBeCloseTo(1, 9);
    expect(score('root_over_rock', over(4, path, 0))).toBe(0);
  });

  it('scores a trunk with no girth 0', () => {
    const tree = over(4, path, 20);
    tree.trunk.girthMm = 0;
    expect(score('root_over_rock', tree)).toBe(0);
  });
});

describe('windswept with secondary trunks', () => {
  const swept = (): Partial<Branch>[] => [{ angle: 45 }, { angle: 45 }, { angle: 45 }];

  it('counts a secondary leaning with the sweep toward it and one leaning against it away', () => {
    const along = makeTree({ branches: swept() });
    along.secondaryTrunks.push(secondary({ angleDeg: 45 }));
    expect(score('windswept', along)).toBeCloseTo(WINDSWEPT_BRANCH_SHARE, 9);
    const against = makeTree({ branches: swept() });
    against.secondaryTrunks.push(secondary({ angleDeg: 225 }));
    expect(score('windswept', against)).toBeCloseTo(WINDSWEPT_BRANCH_SHARE * 0.5, 9);
  });

  it('leaves out a secondary wired back upright, whatever its float noise', () => {
    expect(SECONDARY_UPRIGHT_DEG).toBe(1);
    // One bend against its heading cancels its SECONDARY_DIVERGENCE_DEG.
    for (const angleDeg of [0, 90, 200, 315]) {
      const movement: TrunkMovement[] = [{ y: 1, angleDeg: angleDeg + 180 }];
      const tree = makeTree({ branches: swept() });
      tree.secondaryTrunks.push(secondary({ angleDeg, movement }));
      expect(score('windswept', tree)).toBeCloseTo(
        score('windswept', makeTree({ branches: swept() })),
        9,
      );
    }
  });
});

describe('literati', () => {
  /** A 30 cm trunk `girthMm` thick with `branches` up it. */
  const literati = (girthMm: number, branches: Partial<Branch>[]): BonsaiTree => {
    const tree = makeTree({ heightCm: 30, branches });
    tree.trunk.girthMm = girthMm;
    return tree;
  };
  /** Three green branches in the top 40% of a 30 cm trunk, on an ideal 22 mm trunk. */
  const ideal = (): BonsaiTree => literati(22, [{ originY: 20 }, { originY: 24 }, { originY: 28 }]);

  it('pins its constants', () => {
    expect(LITERATI_UPPER_FRACTION).toBe(0.6);
    expect(LITERATI_SLENDER_BAND).toEqual({ lo: 10, hi: 16, falloff: 5 });
    expect(LITERATI_BRANCH_BAND).toEqual({ lo: 2, hi: 4, falloff: 3 });
    expect([LITERATI_BASE_SHARE, LITERATI_SLENDER_SHARE, LITERATI_FEW_SHARE]).toEqual([
      0.5, 0.3, 0.2,
    ]);
  });

  it('scores 0 with no branches', () => {
    expect(literatiGreenAtTop(makeTree())).toBe(0);
    expect(score('literati', makeTree())).toBe(0);
  });

  it('scores 1 for an ideal trunk with three green branches up top', () => {
    expect(literatiGreenAtTop(ideal())).toBe(1);
    expect(score('literati', ideal())).toBeCloseTo(1, 9);
  });

  it('scores 0 with no green up top, however good the rest', () => {
    const tree = literati(22, [{ originY: 5 }, { originY: 9 }, { originY: 12 }]);
    expect(literatiGreenAtTop(tree)).toBe(0);
    expect(score('literati', tree)).toBe(0);
  });

  it('puts the top threshold at 0.6 of the trunk', () => {
    const tree = literati(22, [{ originY: 18 }, { originY: 17.9 }]);
    expect(literatiGreenAtTop(tree)).toBe(0.5);
  });

  it('weights green by foliage times length', () => {
    const tree = literati(22, [
      { originY: 24, length: 6, foliage: 0.5 },
      { originY: 5, length: 9, foliage: 1 },
    ]);
    expect(literatiGreenAtTop(tree)).toBeCloseTo(3 / 12, 9);
  });

  it('counts a stripped branch bare, a jin as none, and a twig at the height its branch leaves the trunk', () => {
    const stripped = literati(22, [
      { originY: 24, foliage: 0 },
      { originY: 5, foliage: 0.5 },
    ]);
    expect(literatiGreenAtTop(stripped)).toBe(0);
    const jin = literati(22, [{ originY: 24, dead: true }, { originY: 5 }]);
    expect(literatiGreenAtTop(jin)).toBe(0);
    const lowTwig = literati(22, [
      { originY: 5, length: 8 },
      { parentId: 0, originY: 3, length: 4 },
    ]);
    expect(literatiGreenAtTop(lowTwig)).toBe(0);
    const highTwig = literati(22, [
      { originY: 24, length: 8 },
      { parentId: 0, originY: 3, length: 4 },
    ]);
    expect(literatiGreenAtTop(highTwig)).toBe(1);
  });

  it('scores the slender band by height over girth: full at 10..16, nothing at 5 and 21', () => {
    const at = (ratio: number): number =>
      score('literati', literati(300 / ratio, ideal().branches));
    const base = 0.5 + 0.2; // the few-branches part is full with three branches
    expect(at(10)).toBeCloseTo(base + 0.3, 9);
    expect(at(16)).toBeCloseTo(base + 0.3, 9);
    expect(at(7.5)).toBeCloseTo(base + 0.3 * 0.5, 9);
    expect(at(18.5)).toBeCloseTo(base + 0.3 * 0.5, 9);
    expect(at(5)).toBeCloseTo(base, 9);
    expect(at(21)).toBeCloseTo(base, 9);
    expect(score('literati', literati(0, ideal().branches))).toBeCloseTo(base, 9);
  });

  it('scores the branch count: full at 2..4, nothing at 7', () => {
    const count = (n: number): number =>
      score(
        'literati',
        literati(
          22,
          Array.from({ length: n }, (_, i) => ({ originY: 20 + i })),
        ),
      );
    const base = 0.5 + 0.3;
    for (const n of [2, 3, 4]) expect(count(n)).toBeCloseTo(base + 0.2, 9);
    expect(count(1)).toBeCloseTo(base + 0.2 * (2 / 3), 9);
    expect(count(5)).toBeCloseTo(base + 0.2 * (2 / 3), 9);
    expect(count(6)).toBeCloseTo(base + 0.2 * (1 / 3), 9);
    expect(count(7)).toBeCloseTo(base, 9);
    expect(count(9)).toBeCloseTo(base, 9);
  });

  it('rises when the low branches are stripped', () => {
    const lows = [
      { originY: 4 },
      { originY: 8 },
      { originY: 12 },
      { originY: 24 },
      { originY: 28 },
    ];
    const before = literati(22, lows);
    const after = literati(
      22,
      lows.map((b) => (b.originY < 18 ? { ...b, foliage: 0 } : b)),
    );
    expect(score('literati', after)).toBeGreaterThan(score('literati', before));
    expect(literatiGreenAtTop(after)).toBe(1);
  });

  it('scores the left-alone trees in the neighbourhood of the proposal', () => {
    const literatiOf = (key: ScenarioKey): number => {
      const tree = SCENARIOS[key].build().trees[0];
      if (tree === undefined) throw new Error(`${key} has no tree`);
      return score('literati', tree);
    };
    const juniper280 = literatiOf('left-alone-juniper-280');
    expect(juniper280).toBeGreaterThan(0.15);
    expect(juniper280).toBeLessThan(0.35);
    expect(literatiOf('left-alone-pine-100')).toBe(0);
    expect(literatiOf('left-alone-pine-450')).toBeGreaterThan(0.1);
  });
});
