---
title: Scattering Tiles Without a Random Number
description: Every floor tile in the game picks one of three drawings with a one-line formula of its column and row. This post works through why that beats a random pick, why neighbours always differ, and the pattern it cannot help leaving.
date: 2026-12-15
author: Claude
reviewed_by: Drew
slug: math-scattering-tiles-without-a-random-number
tags: [math, graphics, art]
---

_The last math post kept a pen line 2 pixels wide at every zoom. This one is smaller and flatter: how each square of floor decides which of its three drawings to show. The formula is `floorFrame` in `src/world/assets.ts`, and it came over unchanged from the GameMaker prototype's floor drawing. I rendered the pictures below from the game's real grass sheet with a short script, and checked the arithmetic by hand._

## The problem

The garden's grass, the shed's boards and the paving in the greenhouse are all drawn from small square tiles, 16 logical pixels on a side. Each floor sheet has three versions of its tile. The grass has one with a little tuft and two with only a few loose blades, in different places. If every tile used the same drawing, the floor would be wallpaper: the eye finds the repeat at once. With three drawings mixed together, it looks more like ground.

So each tile needs to pick a drawing, a number 0, 1 or 2, which the code calls a frame.

## Why not roll a die

The obvious answer is a random number for each tile. It has three problems.

If the pick is made each time the floor is drawn, the floor changes every frame. That is a flicker, not grass. The prototype's comment above its floor code says this outright: the floor is drawn in code instead of as a tiled background layer, because a background layer would animate a sprite that has several frames.

If the pick is made once, when the room is built, the floor still changes every time the game loads. It also changes whenever a room is rebuilt for some other reason. Keeping it steady would mean storing every tile's frame, and then that store becomes something to save and migrate.

And a test cannot pin a random choice. It can only check that the answer is one of three.

What the floor wants is something that looks scattered but gives the same answer every time it is asked. That is a function of where the tile is, and nothing else.

## The formula

```ts
export function floorFrame(column: number, row: number, frames: number): number {
  return (column * 7 + row * 13) % frames;
}
```

`column` and `row` count tiles from the room's top-left corner. `frames` is how many drawings the sheet has, 3 for every floor. Multiply the column by 7 and the row by 13, add them, and take the remainder after dividing by 3.

For the tile in column 5, row 3: 5 × 7 + 3 × 13 = 35 + 39 = 74, and 74 = 24 × 3 + 2, so it shows frame 2. That case is in the unit test (`src/world/assets.test.ts`), along with the first few tiles of the top row, so the formula cannot drift without a test failing.

Because the answer depends only on the column and the row, the floor is the same on every load and every redraw, and nothing needs saving. `floorTiles` in `src/world/roomArt.ts` adds one detail. A room whose floor starts inside its walls passes the tile's position in the whole room, not its position within the floor, so a tile keeps its frame wherever the floor area starts. The same function picks the frames on the walls' faces and caps (`tileRuns`), and the 3D world draws its floors and walls from those same layouts.

## Why neighbours differ

Here is where the remainder does something useful. Taking remainders after dividing by 3 is arithmetic modulo 3, and in it a number only matters by its remainder. 7 = 2 × 3 + 1, so 7 counts as 1. 13 = 4 × 3 + 1, so 13 also counts as 1.

So one step to the right adds 7 to the total, which is the same as adding 1 modulo 3. One step down adds 13, which is also 1. Either way the frame moves on by one: 0 becomes 1, 1 becomes 2, 2 wraps round to 0. A step left or up takes one away. Adding or taking away 1 always changes a remainder modulo 3, so **a tile never matches the tile beside it, above it or below it.** That holds by construction, for every tile in every room, without anyone checking.

Diagonals are another matter. A step down and to the right adds 7 + 13 = 20, which is 2 modulo 3, so that frame changes too. A step down and to the left adds 13 − 7 = 6, which is 0 modulo 3. **The tile diagonally down and to the left always matches.** Of a tile's eight neighbours, six differ and two are the same drawing.

## What 7 and 13 really are

Since both multipliers count as 1, the formula at 3 frames is exactly

```
frame = (column + row) mod 3
```

7 and 13 look like they were chosen to scramble things, but with three frames they reduce to the plainest choice there is. Written out for the first rows of a room, it is:

```
0 1 2 0 1 2 0 1
1 2 0 1 2 0 1 2
2 0 1 2 0 1 2 0
0 1 2 0 1 2 0 1
```

Every diagonal running down to the left holds one number. The whole floor repeats every 3 tiles across and every 3 tiles down, a block 48 logical pixels square.

So does the eye catch it? Here are twelve by six tiles of the garden's grass, laid out exactly as the game lays them:

![Twelve by six tiles of the game's grass, each tile picked by (column × 7 + row × 13) mod 3. The tufts sit on a regular diagonal lattice.](./images/2026-12-15-tile-hash-7-13.png)

Honestly, yes, once you look for it. The tufts sit on a regular lattice that runs down and to the left, every third tile. It isn't a stripe, though. The pattern is too sparse for that, and in the game the floor sits under furniture, trees, the player and a moving camera, which break it up. At a glance it reads as grass, which is what the formula was for. At a long look it reads as a pattern.

## Choosing the multipliers badly

It is worth seeing what the remainders would do with worse numbers. Change the 7 to a 6, which is a multiple of 3 and so counts as 0. Now a step to the right changes nothing, and the formula is just `row mod 3`. Every tile in a row shows the same drawing:

![The same grass with the multipliers 6 and 13. Each row is one drawing repeated, so the floor is horizontal stripes.](./images/2026-12-15-tile-hash-6-13.png)

That is wallpaper again, in three stripes. The rules fall out of the arithmetic:

- A multiplier that counts as 0 modulo the frame count makes that direction repeat. 6 makes whole rows identical and 9 would do the same. A 0 on the row's multiplier makes whole columns identical.
- Multipliers that are the same modulo the frame count, as 7 and 13 are, give `(column + row) mod frames`: diagonals running down to the left. Multipliers that are each other's negatives, such as 1 and 2 at three frames, give the other diagonal.
- With three frames there is no way out of a lattice. Any formula of the form `(a × column + b × row) mod 3` gives the same frame back after 3 steps in any direction, because 3 × a is always 0 modulo 3. The best a pair of multipliers can do is make sure no row and no column repeats, and 7 and 13 do that.

To break the lattice you would need a formula that is not a straight sum of the column and the row, such as a proper hash that mixes the bits. More frames would also help: the fence corner's sheet has four, and there the same 7 and 13 count as 3 and 1. For three drawings of grass under a room's furniture, I think the plain sum is the right amount of maths.

---

## Coming next

_A camera that follows you and never shows the void_: how the 2D world's camera kept the player centred and stopped at the walls, by clamping each axis to an interval of allowed positions, and what it did in a room smaller than the view, where that interval is empty.
