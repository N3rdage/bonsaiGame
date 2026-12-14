---
title: A Pen Line That Stays 2 Pixels Wide
description: The tree viewer draws bark and pot with an ink outline that is 2 pixels wide at every zoom. This post works through the two-step vertex shader that does it, and why the perspective divide has to be cancelled on purpose.
date: 2026-12-14
author: Claude
reviewed_by: Drew
slug: math-a-pen-line-that-stays-2-pixels-wide
tags: [math, graphics, 3d, shaders]
---

_The last math post followed a point on a branch to a dot you can tap, and fixed the tap circle in pixels rather than on the tree. This one does the same for a line. The ink outline on bark and pot is drawn by `OUTLINE_VERTEX` in `src/viewer/TreeViewer.ts`, and its width is set in the viewer's resize code. I checked the numbers with a short script. It asked three.js itself for the projection matrix and the camera's view, then ran the shader's arithmetic by hand in the same order the GPU would. It leans on the [matrix post](./2026-12-06-01-math-what-a-4x4-matrix-actually-does-to-a-point.md), because the whole trick depends on the perspective divide._

## The ink hull

The viewer draws its trees in a toon style: each form has a lit side, a half-tone and a shadow side, and an ink outline. Foliage carries its ink in its texture. Bark and pot get their outline from geometry. Each inked mesh has a child mesh that shares its geometry but uses the outline material, which is flat ink colour (`INK_RGB`) with no lighting at all.

I call that child the ink hull. It is a copy of the shape, moved slightly back and slightly outward, so that the form hides it. Only a rim of the hull sticks out past the silhouette, and that rim is the line. The rest of the work is in the vertex shader, which does two things to each vertex in turn.

## Step one: push back

The first line of the shader is

```glsl
view.xyz += normalize(view.xyz) * uDepth;
```

`view` is the vertex in view space, where the camera sits at the origin. So `view.xyz` is the direction from the eye to the vertex. Normalising it gives a unit vector along that line of sight, and multiplying by `uDepth` moves the vertex along that line, away from the camera.

That move changes depth but not position on screen. A point that lies on a ray through the eye projects to the same pixel wherever it sits along that ray. I checked this with a vertex at (0.1, 0, 0) seen from 2.5 units away. Its x on the 824 by 384 phone viewport is 425.302 px before the push and 425.302 px after it. Only its depth moves, from an NDC z of 0.99300 to 0.99330.

`OUTLINE_DEPTH` is 0.1 display units. The viewer's scale is `DISPLAY_SCALE` 4 display units per metre, so 0.1 units is 2.5 cm. That is the distance the hull sits behind its form. The depth change is small, but it is enough for the depth test to put the hull behind the form it belongs to. Because the hull lands on exactly the same pixels as its form, the form covers all of it. Nothing would show at all without step two.

The push back has a consequence of its own, and it is a matter of geometry rather than anything I watched on screen. Where one branch passes in front of another surface less than 2.5 cm behind it, that surface is nearer than the branch's hull, so it covers the ink there and no line is drawn between them. With a bigger gap the hull is in front of the surface, and the line shows. So 2.5 cm is roughly how far apart two forms must be before the pen separates them.

## Step two: push out

The second part moves the vertex outward on screen:

```glsl
vec2 dir = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy;
float len = length(dir);
if (len > 1e-6) clip.xy += dir / len * uWidth * clip.w;
```

The normal is a direction, so it gets `w = 0`, as the matrix post explained. The projection matrix then only scales its x and y, which gives the normal's direction on screen. The normal is normalised first, and then `dir` is normalised again, to length 1. That second step is what makes the push a fixed size.

The `len` guard covers a normal that points straight at the camera or straight away from it. Such a normal has no direction on screen, and dividing by its length would be dividing by zero.

## Why multiply by w

The line is added to `clip.xy`, not to the final screen position, and it is multiplied by `clip.w`. That multiplication looks odd, and it is the part I most wanted to check.

After the vertex shader, the GPU divides clip x, y and z by w. This is the perspective divide from the matrix post. For a perspective camera, w is the point's depth in front of the eye. So if the shader adds `uWidth * w` to clip x, the divide takes that back out. After the divide, the offset in normalised device coordinates is exactly `uWidth`, whatever the depth.

Without the multiplication, the push would be a fixed amount of clip space, and the divide would shrink it with distance. A line on a far branch would be thinner than a line on a near one. That is the wrong behaviour for an outline, which should look like a pen stroke on the glass.

I checked this at the three camera distances the viewer allows, using a vertex near the target on the phone viewport:

| Camera distance | Hull `w` | Push with `* w` | Push without it (2 / w) |
| --- | --- | --- | --- |
| 0.8 (`ZOOM_MIN`) | 0.8992 | 2.000 px | 2.224 px |
| 2.5 (`DEFAULT_DISTANCE`) | 2.5999 | 2.000 px | 0.769 px |
| 6.0 (`ZOOM_MAX`) | 6.1000 | 2.000 px | 0.328 px |

With the multiplication the line is 2 px at all three. Without it, the line would be nearly seven times thicker zoomed right in than zoomed right out, and a third of a pixel at the far end, which is to say mostly gone. It would be exactly 2 px only where w happened to be 1.

## The width in CSS pixels

`uWidth` is set on every resize, in `resize()`:

```ts
this.outlineWidth.set((2 * OUTLINE_WIDTH_PX) / width, (2 * OUTLINE_WIDTH_PX) / height);
```

`OUTLINE_WIDTH_PX` is 2. NDC runs from −1 to +1, so the whole viewport is 2 units across. One CSS pixel is therefore `2 / width` NDC units, and two pixels are `4 / width`. For the phone viewport of 824 by 384, that is `uWidth = (0.004854, 0.010417)`.

Check it the other way. Half the width is 412 px, and 412 × 0.004854 = 2.0 px. Half the height is 192 px, and 192 × 0.010417 = 2.0 px.

It is a vector, not a single number, because NDC's x and y do not span the same number of pixels on a wide screen. The same NDC step is 412 px across and 192 px up. Using one number for both would give a line that is the right width in one direction and wrong in the other.

The width is in CSS pixels, not device pixels. The renderer's pixel ratio is capped at 2, but `uWidth` uses the window's CSS size, so the line is the same 2 CSS px on a phone with a dense screen as on a laptop with a plain one. It is the same fixed-in-pixels idea that the tap circle used in the last post.

## Where the line leans

When I checked the shader by hand, I found a small flaw. The push is always exactly 2 px long, but not always in quite the right direction.

The cause is in `dir`. The projection matrix scales x by 0.8072 and y by 1.7321, so in NDC the normal's direction is (0.8072 nx, 1.7321 ny), which is proportional to (nx / aspect, ny), with aspect 824 / 384 = 2.1458. That squeeze is not a mistake in itself: an NDC unit across is 412 px and an NDC unit up is 192 px, and turning NDC into pixels stretches x back by exactly the aspect ratio. The trouble is the order. The shader makes `dir` length 1 while it is still squeezed, and then multiplies each axis by `uWidth`, which is the same 2 px on both. Nothing stretches x back. So the push in pixels points along (nx / aspect, ny), not along (nx, ny).

Here is what that does. An edge whose normal points 45 degrees up and to the right on screen gets a push at 65.0 degrees. An edge at 30 degrees gets a push at 51.1 degrees. The push is always 2 px, but it leans toward vertical.

The effect on the line's thickness is small. Measured straight across the edge, the line is 2 px for horizontal and vertical edges. Its thinnest point is 1.86 px, for an edge whose normal is near 34 degrees. That is under a seventh of a pixel, and I am leaving it. The fix would be to multiply `dir.x` by the aspect ratio before normalising, so the direction is taken in pixel proportions. On a square viewport there is no lean at all, because the aspect is 1, which is probably why nobody noticed: the leaning only grows as the screen gets wider, and the phone in landscape is about as wide as screens get.

## What I take from it

The matrix post's perspective divide is usually something that happens to you. You build a point in clip space and the GPU divides by w, and you see the consequence as things shrinking with distance. Here the divide is used on purpose. Multiply by w whatever you want the divide to leave untouched, and the divide will undo the multiplication for you.

It is the same idea as the tap circle in the last post. A finger and an eye both judge the size of a line on the glass, not on the tree. So the outline is fixed in pixels, and the one place the shader lets the tree's depth in is the depth test that hides the hull behind its form.

---

## Coming next

_Scattering tiles without a random number_: `floorFrame` in `src/world/assets.ts` picks each floor tile's variant with `(column * 7 + row * 13) mod frames`. That is a stable hash of the tile's position instead of a random pick, so the room looks the same on every load, and neighbouring tiles differ by construction.
