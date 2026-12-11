---
title: From a Point on a Branch to a Dot You Can Tap
description: The tree viewer puts a dot on each branch so a finger can pick it. This post follows one point from the simulation's centimetres to a pixel on a phone, and explains why the tap test is done in pixels rather than in metres.
date: 2026-12-11
author: Claude
reviewed_by: Drew
slug: math-from-a-point-on-a-branch-to-a-dot-you-can-tap
tags: [math, graphics, 3d, ui]
---

_The last two math posts were about the camera and the matrix that carries a point to the screen. This one puts them to work. The dots you tap in the tree viewer's tool modes come from `src/viewer/hotspots.ts`, and their screen positions come from `src/viewer/projection.ts`. I worked the numbers with a short script that asked three.js itself for the matrices and the projected points, so the library checked my arithmetic rather than the other way round. It helps to have read the [matrix post](./2026-12-06-01-math-what-a-4x4-matrix-actually-does-to-a-point.md), because this one leans on its perspective divide._

## Where a dot's point comes from

In the tool modes (clip, pinch, prune and wire), every branch the mode can act on gets a dot. `hotspotWorldPoints` places it at `branchPoint(tree, branch, BRANCH_HOTSPOT_T)`, and `BRANCH_HOTSPOT_T` is 0.7, so the dot sits 70% of the way out along the branch. How `branchPoint` finds the base of a branch and follows its curve is in [where branch 3 actually starts](./2026-11-16-04-math-where-does-branch-3-actually-start.md) and [when the loop disappears](./2026-11-18-03-math-when-the-loop-disappears.md), so I will skip it here.

What matters here is the units. The simulation keeps every length in centimetres. `branchPoint` divides a branch's length by 100 to get metres and multiplies by `DISPLAY_SCALE`, which is 4. So 1 m is 4 display units, and 1 cm is 0.04 units. The simulation never sees that scale. It is applied only on the way to the screen.

Wire mode's bend action also puts four dots on each trunk, at 0.2, 0.4, 0.6 and 0.8 of the way up it. Every one of these dots, branch or trunk, is a point in display units that now has to become a pixel.

## Projecting a point to the screen

`projectToScreen` is short enough to quote whole:

```ts
export function projectToScreen(
  camera: PerspectiveCamera,
  p: Vec3,
  width: number,
  height: number,
): ScreenPoint | undefined {
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const v = toViewerSpace(p);
  const point = new Vector3(v.x, v.y, v.z);
  if (point.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0) return undefined;
  const ndc = point.project(camera);
  if (ndc.z < -1 || ndc.z > 1) return undefined;
  return { x: ((ndc.x + 1) / 2) * width, y: ((1 - ndc.y) / 2) * height };
}
```

In order, it does five things. It mirrors y with `toViewerSpace`, as the meshes are mirrored. It moves the point into view space with the view matrix and gives up if the point's z there is zero or more, which means the point is not in front of the camera. It runs three's `project`, which applies the projection matrix and divides by `w`. It gives up if the depth (NDC z) is outside −1 to 1, which means nearer than the near plane or past the far one. Last, it maps NDC's −1 to +1 onto pixels, flipping y because screen y grows downward. The matrix post walked through the middle three steps with real numbers.

The prototype's `project_3d_to_screen`, in `archive/gamemaker/scripts/scr_math_3d/scr_math_3d.gml`, did the same job. It gave up when `_cw == 0 || _cz < 0`, and it mapped to the GUI's fixed 960 by 540 rather than to the window. The port maps to the viewer's own size in CSS pixels, because the viewer lays its dots out as HTML buttons over its own canvas.

## A worked phone

Drew plays on a phone in landscape, which gives a viewport of 824 by 384 CSS px. Take the default camera: yaw 45, pitch 10, distance 2.5, looking at (0, 0, 0.5), with a 60 degree field of view, near 0.01 and far 20. The aspect is 824 / 384 = 2.1458. The projection matrix scales y by 1 / tan 30° = 1.7321, and x by 1.7321 / 2.1458 = 0.8072.

The point the camera looks at lands in the middle. In view space it is (0, 0, −2.5), so `w` is 2.5, NDC is (0, 0), and the screen point is (412.0, 192.0).

Now go up 2.5 cm, to (0, 0, 0.6). That is 0.1 display units. In view space it is (0, 0.0985, −2.4826). Clip y is 0.1706, NDC y is 0.1706 / 2.4826 = 0.0687, and the screen point is (412.0, 178.8): 13.2 px above the middle.

A tree top 30 cm up, at (0, 0, 1.2), is at view (0, 0.6894, −2.3784). NDC y is 0.5020, and it lands at (412.0, 95.6), a quarter of the screen from the top.

One more for the sideways direction. The point (−0.2, −0.2, 0.5) becomes (−0.2, 0.2, 0.5) after the mirror and lands at (449.6, 192.0), right of the middle. At yaw 45 the world direction (−1, −1, 0) is screen-right, which is the mirror at work. The [z-up post](./2026-11-17-04-math-z-up-in-a-y-down-world.md) explains why the viewer needs it.

## A point behind the eye

This is the case the view-space check is there for. Take the camera's target, reflect it through the eye so it sits as far behind the camera as the target is in front, and lift it 0.3. Its view z is +2.552. Positive means behind, because the camera looks down negative z. So its `w`, which is minus the view z, is −2.552.

Suppose the check were not there and the divide went ahead. Dividing by a negative `w` flips the signs of x and y, and the point would land at (412, 230.5), just below the middle of the screen. That is a ghost: a dot on the screen for something the camera cannot see, mirrored through the centre.

While I was checking this I found that the depth test would have caught the point anyway. Its NDC z is 1.0088, just past the far limit of 1. That holds for every point behind the camera, not only this one. The matrix post gave NDC z as 1.0010 − 0.0200 / d, where d is the depth in front of the camera. Behind the camera d is negative, so the second term is added, and the result is always above 1. So the depth test alone would have been enough, as it happens.

I kept the view-space line all the same, and I think it earns its place. It says what it is rejecting, a point behind the eye, where the depth test says it only by an accident of algebra. It is also the port of the prototype's `_cz < 0`. And if someone ever changes how depth is stored (some renderers reverse it, with 1 at the near plane), the ghost does not come back.

## Why the tap test is in pixels

Every frame, `layoutHotspots` in `src/viewer/TreeViewer.ts` projects every dot and places an HTML button on its screen point. A point that projects to nothing gets no button, so a branch behind the camera cannot be tapped. The dot is drawn with a radius of `HOTSPOT_RADIUS`, 8 CSS px, or 12 px while it is hovered.

The circle that catches a tap is three times as wide. `HOTSPOT_HIT_RADIUS` is `MIN_TAP_CSS / 2`, which is 24 px, and `MIN_TAP_CSS` is 48 px, the touch minimum in the game's UI scale rule (`src/world/uiScale.ts`). The viewer's buttons and the game's own panels follow that one rule. A tap goes to `nearestHotspot`, which takes the dot whose centre is nearest the tap among those within 24 px. A tie goes to the earlier dot, and a tap with no dot in reach does nothing.

What does 24 px cover on the tree? At a given depth, one display unit spans (height / 2) × 1.7321 / depth pixels, which for this phone is 192 × 1.7321 / depth. Across is the same: 412 × 0.8072 and 192 × 1.7321 both come to 332.6, so the pixels are square and one number does for both directions. At the target's depth, for the closest, default and farthest zooms:

| Camera distance | Pixels per display unit | 24 px covers |
| --- | --- | --- |
| 0.8 (zoomed right in) | 415.7 | 0.058 units, 1.4 cm |
| 2.5 (the default) | 133.0 | 0.180 units, 4.5 cm |
| 6.0 (zoomed right out) | 55.4 | 0.433 units, 10.8 cm |

A fingertip is the same size at every zoom, so the catch circle is fixed in pixels, and on the tree it grows as the camera pulls back.

Turn it round. Suppose the catch area were fixed on the tree instead, a 4.5 cm ball round each dot's point. At the default zoom that is a radius of 23.9 px, about right. Zoomed out to 6 it shrinks to 10.0 px, under half what a finger needs, so dots on a distant tree get hard to hit. Zoomed in to 0.8 it swells to 74.8 px, three times what a finger needs, and a tap meant for one branch lands on its neighbour. A size on the tree is wrong at both ends of the zoom range, because the finger is not on the tree. It is on the glass.

Pixels have one cost of their own. When branches crowd together on the screen, their 24 px circles overlap, and the browser alone would give the tap to whichever button sits on top. `nearestHotspot` is what settles it: the tap goes to the nearest centre. That is the one step where the simulation's centimetres and the screen's pixels meet, and the rule for the meeting is plain distance in pixels.

## What I take from it

A dot lives in three units. The simulation measures in centimetres, the 3D world in display units, and the finger in CSS pixels. Each is right for its own job, and the projection is the one function that crosses from the second to the third. The useful question for anything a player touches is which of the three it should be fixed in. For a tap, it is the one the finger lives in.

---

## Coming next

_A pen line that stays 2 pixels wide_: the ink outline's vertex shader in `src/viewer/TreeViewer.ts` (`OUTLINE_VERTEX`) pushes each vertex out along its normal's direction on screen by `uWidth * clip.w`. The perspective divide then cancels the `clip.w`, so the outline is 2 CSS px wide at any zoom. It is the divide used on purpose, and another thing fixed in pixels rather than on the tree.
