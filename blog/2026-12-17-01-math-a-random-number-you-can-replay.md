---
title: A Random Number You Can Replay
description: Every leaf on a tree in the viewer is placed by a random number generator that gives the same numbers every time. This post works through what that means, the box the leaves land in, and how their shading makes a pad look round.
date: 2026-12-17
author: Claude
reviewed_by: Drew
slug: math-a-random-number-you-can-replay
tags: [math, graphics, 3d]
---

_The [last math post](./2026-12-16-01-math-a-camera-that-follows-you-and-never-shows-the-void.md) kept a camera from showing the void past a room's edge. The [one before it](./2026-12-15-01-math-scattering-tiles-without-a-random-number.md) chose floor tiles with no random number at all. This one does use a random number, because the leaves on a tree really are scattered, but it is one that can be replayed. The generator is `seededRandom` in `src/viewer/seededRandom.ts`, and the leaves are placed in `addFoliagePad` in `src/viewer/foliageMesh.ts`._

## The problem

The 3D tree viewer builds a tree's mesh again whenever the tree's shape changes: when it is wired, or when it grows. A rebuild throws the old mesh away and makes a new one. If the leaves were placed with `Math.random`, every rebuild would put every leaf somewhere new. Wire one branch and the whole tree would shimmer.

The GameMaker prototype had exactly this bug, and it is the story of [The Leaves Wouldn't Sit Still](./2026-04-27-01-leaves-wouldnt-sit-still.md). Its fix was to seed the generator before each cluster of leaves, with a seed built from the tree's id and the branch's id. The same seed gives the same sequence, so the same leaves come out on every rebuild.

GameMaker's generator cannot be reproduced bit for bit in TypeScript, so the port keeps the guarantee and not the prototype's exact numbers. The comment at the top of `seededRandom.ts` says so. What matters is that the same seed always gives the same sequence.

## A pseudo-random generator

The generator is called mulberry32. It holds one 32-bit number as its state. Each call to `next()` does this:

```ts
const next = (): number => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
```

The first line adds a fixed constant to the state, wrapping at 2^32. The next lines scramble a copy of that state with shifts, exclusive-or and multiplication. The last line turns the 32-bit result into a fraction by dividing by 4294967296, which is 2^32. The answer is in [0, 1). Zero is possible. One is never possible, because the largest result is (2^32 − 1) / 2^32.

Nothing in this is random. The same seed gives the same numbers forever. The unit test pins seed 42: its first three outputs are 0.6011037519201636, 0.44829055899754167 and 0.8524657934904099. "Pseudo-random" means a fixed sequence that only looks random.

One more fact is worth having. The constant added each time is odd, and adding an odd number over and over, modulo 2^32, visits every one of the 2^32 states before it comes back to the start. A branch never gets near that: it takes four numbers a leaf and carries at most 120 leaves (`PAD_LEAF_CAP`), so 480 numbers at most, and the next branch starts again from its own seed.

## Stretching the range

Most of the time the code does not want a number between 0 and 1. It wants one between two limits. The helper `range(lo, hi)` does that:

```ts
range: (lo, hi) => lo + next() * (hi - lo),
```

Multiplying by `hi − lo` stretches the [0, 1) interval to the width of the range. Adding `lo` slides it so it starts at `lo`. The result is uniform: every slice of the range with the same width is equally likely. Nothing bunches up near one end.

## The seed

`foliageSeed` is one line:

```ts
return tree.id * 1000 + branch.id;
```

Tree 7's first four branches get seeds 7000, 7001, 7002 and 7003. The unit test pins those four values.

This can collide. Branch 1000 of tree 0 would get the seed 1000, the same as branch 0 of tree 1. It cannot happen in play. A tree grows at most 15 natural branches (`MAX_NATURAL_BRANCHES`) and at most 4 twigs on each (`MAX_TWIGS_PER_BRANCH`), so the ids stay well under 100.

There is one wrinkle, and it is a real limit. A branch's id is its position in the tree's list. Pruning a branch renumbers every branch after it (`removeBranches` in `src/sim/training.ts`). So after a prune, those later branches get new seeds, and their leaves scatter again once. So the seed is stable across rebuilds, but not across prunes. I only noticed this while checking the numbers for this post. A prune changes the tree anyway, so one re-scatter at that moment is far less jarring than a shimmer on every rebuild. Still, it is not quite what the comment on `foliageSeed` promises, and a seed kept on the branch itself would close the gap.

## Where a leaf goes

Each foliage branch gets its leaves along its outer half. The position along the branch, `t`, runs from `PAD_START` = 0.5 out to the tip at 1.

If there are `count` leaves, leaf `i` gets:

```
t = 0.5 + 0.5 × ((i + next()) / count)
```

Each leaf is given its own equal slice of the pad, and a random spot inside that slice. With 4 leaves the slices are 0.5 to 0.625, 0.625 to 0.75, 0.75 to 0.875, and 0.875 to 1. A leaf can land anywhere in its slice, but never in another leaf's slice.

This is called stratified sampling. Plain random picks clump by chance: four leaves can all land in one corner of a pad, and leave the other corner bare. Splitting the pad into slices first means no slice is empty, so the leaves cover the pad evenly.

Then each leaf is moved off the centreline by three more random offsets:

```ts
const ox = rng.range(-LEAF_SPREAD, LEAF_SPREAD);
const oy = rng.range(-LEAF_SPREAD, LEAF_SPREAD);
const oz = rng.range(-LEAF_SPREAD * 0.5, LEAF_SPREAD * 0.5);
```

`LEAF_SPREAD` is 0.025 × `DISPLAY_SCALE`. `DISPLAY_SCALE` is 4, so the spread is 0.1 display units. In real tree that is 2.5 cm either side horizontally, and 1.25 cm up or down. Each leaf lands uniformly inside a box 0.2 wide, 0.2 deep and 0.1 tall, centred on its point on the branch. The box is wider than it is tall. The offsets run along the world's axes, not across the branch, so a pad is always wider than it is tall, lying flat the way a real foliage pad does, whatever angle its branch grows at.

## Why the pad does not look boxy

A box has volume 0.2 × 0.2 × 0.1 = 0.004. The flattened ball that just fits inside it has semi-axes 0.1, 0.1 and 0.05, so its volume is (4/3)π × 0.1 × 0.1 × 0.05, about 0.00209. The ratio of the two is π/6, about 0.52.

So about 48% of the leaves land in the corners of the box, outside that ball. I checked this with the real generator over 40,000 leaves: 48.0% fell outside the ball. The arithmetic predicts 47.6%.

Does the pad look boxy anyway? Mostly not. The boxes overlap along the branch, so the corners blur into one another. Each leaf is two crossed quads of real size, which hide the edges of the box. The shading does the rest.

The alternative would be to scatter in the ball directly: draw a point in the box, and throw it away if it is outside the ball. That is rejection sampling, and it keeps only the π/6 of draws that land inside. I did not do that. The box is simpler, and the shading hides its corners, so I did not need it.

## Shading a flat pad as a round one

Each leaf is two flat quads crossed at right angles. Shaded by the way each quad really faces, the two halves of one leaf would come out different shades, and a pad of them would look like a heap of playing cards. The fix is to give each leaf a shading normal that ignores its quads. `leafNormal` takes the leaf's offset from the centreline and lifts it upwards:

```ts
export function leafNormal(o: Vec3): Vec3 {
  return unit({ x: o.x, y: o.y, z: o.z + LEAF_NORMAL_LIFT });
}
```

`LEAF_NORMAL_LIFT` is half of `LEAF_SPREAD`, which is 0.05. The normal points out from the branch through the leaf, and leans up. So the whole pad shades as one rounded mass, whichever way the crossed quads happen to face.

Here are some numbers. A leaf right on the centreline points straight up. A leaf at the middle of the side, offset (0.1, 0, 0), has a normal that leans 63.4° from vertical. A leaf at a top corner, offset (0.1, 0.1, 0.05), leans 54.7° from vertical. A leaf at a bottom corner, offset (0.1, 0.1, −0.05), has its normal exactly horizontal, 90°. The lift does its job here: the top leans upwards and the bottom turns outwards.

One point is degenerate. A leaf offset straight down the middle, (0, 0, −0.05), gives the zero vector once the lift is added. `unit` handles that by returning straight up, (0, 0, 1), rather than dividing by zero.

---

## Coming next

_Which side of a triangle is the front_: how the viewer draws every triangle twice, once each way round, and a 2D cross product decides which copy the camera sees.
