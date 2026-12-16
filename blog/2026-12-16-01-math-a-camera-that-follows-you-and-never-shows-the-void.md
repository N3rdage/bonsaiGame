---
title: A Camera That Follows You and Never Shows the Void
description: The 2D world's camera centred on the player and stopped at the walls by clamping each axis to an interval of allowed positions. When a room was smaller than the view, that interval was empty, and the camera centred the room instead.
date: 2026-12-16
author: Claude
reviewed_by: Drew
slug: math-a-camera-that-follows-you-and-never-shows-the-void
tags: [math, geometry, phaser, mobile]
---

_The last math post picked a floor tile's drawing. This one is about the camera of the flat 2D world the game was first ported into. The rooms are now drawn in 3D with an orbiting camera, and the 2D camera module, `src/world/worldCamera.ts`, was deleted when the 2D room drawing went. The code below is quoted from commit `7930286`, which still had it. I worked every number here by hand, and the cases match the module's unit tests._

## The problem

A room is bigger than a phone screen. The garden is 464 units wide, and a phone in landscape shows about 384. So the camera has to pick which part of the room to show, and keep picking as the player walks.

The rooms were measured in what I called room units. The logical canvas is 480 by 270 of them (`GAME_WIDTH` and `GAME_HEIGHT`), and the whole game was laid out in that space. A view is described by its top-left corner, `scrollX` and `scrollY`, and by its size. At 1x the view is the whole canvas, 480 by 270. Zooming in shows fewer room units, so at 1.25x the view is 384 by 216. Zooming in means seeing less.

The zoom comes from `worldZoom`. A viewport whose short side is under 500 CSS pixels is a phone, and gets `PHONE_WORLD_ZOOM`, which is 1.25. Anything else gets 1. The S22 Ultra in landscape is 824 by 384, so its short side is 384 and it gets 1.25. The first version of this camera zoomed phones 2x. A later art pass brought it down to 1.25.

Each room has a drawn extent, a rectangle of room units that the camera is allowed to show. The garden is `(0, 0)` and 464 by 512. The shed is at `(80, 48)` and 320 by 176. The front garden is `(0, 96)` and 576 by 128. The hallway is `(176, 128)` and 128 by 96.

## One axis at a time

Scrolling has two directions, and the camera treats them separately. Left and right depend only on the x values. Up and down depend only on the y values. The two never interact, so a two-dimensional problem becomes two one-dimensional ones.

That is the whole trick, and it is the reason the code has one function, `axisStart`, which `worldView` calls twice: once for x, with the view's width, the extent's `x` and `w`, and the canvas width 480, and once for y, with the height, the extent's `y` and `h`, and 270.

## Centre, then clamp

The first step is to centre the view on the player. If the player is at `focus`, and the view is `size` wide, the view's left edge goes at `focus - size / 2`.

The second step is to keep the view inside the room. Call the room's left edge `start` and its length `length`. The view's left edge must be at least `start`. Its right edge is `scroll + size`, and that must be at most `start + length`. So the allowed values of `scroll` form an interval:

```
scroll in [start, start + length - size]
```

The camera clamps the centred value into that interval. Here is the code, from the module:

```ts
function axisStart(focus: number, size: number, start: number, length: number, canvas: number): number {
  if (length >= size) return clamp(focus - size / 2, start, start + length - size);
  const centred = start + (length - size) / 2;
  return canvas >= size ? clamp(centred, 0, canvas - size) : (canvas - size) / 2;
}
```

The first line is the normal case, and `clamp` is just `Math.min(hi, Math.max(lo, v))`. Here it is with real numbers. The garden on a phone is 384 wide in view, so its interval is `[0, 464 - 384]`, which is `[0, 80]`. The player stands at `x = 240`. Centring gives `240 - 192 = 48`, which is already inside, so the camera stays at 48.

In y, the view is 216 tall and the garden is 512 tall, so the interval is `[0, 296]`. The player at `y = 150` centres to `150 - 108 = 42`, also inside.

Now walk the player to the left wall. At `x = 20`, centring gives `20 - 192 = -172`. That is below the interval's bottom of 0, so the clamp returns 0. At `x = 440`, centring gives `248`, which is above the top of 80, so the clamp returns 80. The camera stops at both walls, and the view never shows anything past the garden's edges.

This has a visible effect. When the camera is pinned at a wall, the player is no longer in the middle of the screen. They walk off-centre toward the edge while the room stands still. The camera starts following again once the player is more than half a view from the wall. In the garden on a phone, the camera moves only while the player is between `x = 192` and `x = 272`.

One more garden spot, because the tests pin it: the landing outside the shed's door, at `(80, 274)`. Centred on it, the view's x would be `80 - 192 = -112`, so it clamps to 0. Its y is `274 - 108 = 166`, which is inside `[0, 296]`, so it stays at 166.

The front garden is 576 wide. On a phone its interval is `[0, 192]`. A player at `x = 336` centres to `144`, which is inside. A player at `x = 544` centres to `352`, which is clamped to 192.

## When the interval is empty

The formula has a catch. The interval `[start, start + length - size]` only makes sense when `length >= size`. If the room is shorter than the view, the top of the interval is below its bottom. There is no value of `scroll` that keeps both edges inside the room. Whatever the camera does, it shows something past the room.

This is not a rare case. The shed is 320 units wide and the phone view is 384, so the shed is narrower than the view.

It helps to see what the plain clamp would do. `clamp` takes `Math.max` against the lower bound, then `Math.min` against the upper bound. When the upper bound is below the lower bound, the `Math.min` always wins, so the result is always the upper bound, `start + length - size`. For the shed on a phone that is `80 + 320 - 384 = 16`. The view's far edge lines up with the room's far edge, and the room is pushed to one side. It is the same wherever the player stands, but it is not centred, and it looks like a mistake.

So the code does something else. It centres the extent in the view, splitting the spare space evenly:

```
centred = start + (length - size) / 2
```

For the shed, that is `80 + (320 - 384) / 2 = 48` in x. In y it is `48 + (176 - 216) / 2 = 28`. This value depends on neither focus. So the shed stands perfectly still on a phone, wherever the player walks. The unit tests check this at several spots, and the answer never changes. The spare space round the shed showed the game's dark background, which framed the room.

The centred value can still be off the canvas. So there is a second clamp, `clamp(centred, 0, canvas - size)`, which keeps the view inside the 480 by 270 canvas. The hallway shows why. In x it is `176 + (128 - 384) / 2 = 48`, which is fine. In y it is `128 + (96 - 216) / 2 = 68`. But the last start that keeps a 216-tall view inside a 270-tall canvas is `270 - 216 = 54`, so the camera stops at 54.

The hallway then sits 74 units below the view's top, and 46 units above its bottom. The check is `128 - 54 = 74` and `270 - 224 = 46`. It is not centred, but the whole room is on screen. The front garden, which is 128 deep, shows the same care. Its centred y is `96 + (128 - 216) / 2 = 52`, which is inside `[0, 54]`, so it stays at 52.

At 1x the garden is narrower than the canvas. Its width is 464, and the canvas is 480. The centred x is `(464 - 480) / 2 = -8`, which the clamp takes to 0. So a strip 16 units wide past the garden's right edge shows. That strip is the canvas's own edge, not part of the room. It is how the unzoomed game always looked. At 1x the garden is still taller than the view, 512 against 270, so it scrolls up and down. The y interval is `[0, 242]`, and the door landing gives `274 - 135 = 139`.

## An honest note on the last branch

There is one line in `axisStart` that the game can never reach. The `(canvas - size) / 2` on the last line runs only when the canvas is smaller than the view. Since `size` is `canvas / zoom`, that needs `zoom` below 1. But `worldZoom` only returns 1 or 1.25. The first version returned 2. None of these is below 1.

So the branch was a guard for a case that does not happen. No test reached it either. The tests call `worldView` with real zooms, and the one test of a small room pushed against the canvas edge goes through the clamp on the line before. I wrote the branch so the function would have an answer for every input, and for one line that seems reasonable to me still. But a line that cannot run is also a line whose answer nobody checked. Had the zoom rule ever allowed zooming out, that unchecked answer is the one a player would have seen.

## What the camera is really doing

Put in one sentence, the camera's rule is this: the set of allowed positions is an interval, and the camera picks the nearest allowed position to where it wants to be. That is what clamping is. It works for every room that is bigger than the view.

When the interval is empty, there is no nearest allowed position, so the rule needs a second answer. The plain clamp gives one, but it puts the room against one side for no good reason. Centring the room is the answer I chose. It is a design choice, not something the arithmetic forces. A camera could just as well have pinned the room to a corner.

Clamping can feel like a single step. Here it is really two rules, one for rooms that fit the view and one for rooms that do not. The arithmetic is the easy part. Deciding what the frame should show when the room is smaller than the window is the part that needed a decision.

---

## Coming next

_A random number you can replay_: the tree viewer's leaves are scattered with a seeded random number generator, so every rebuild puts each leaf back where it was.
