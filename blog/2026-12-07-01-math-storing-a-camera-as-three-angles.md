---
title: Storing a Camera as Three Angles
description: The viewer's orbit camera keeps three numbers, yaw, pitch and distance, and works out where the eye is from them every frame. This post walks through why that beats storing the eye's position, and what happens at the poles.
date: 2026-12-07
author: Claude
reviewed_by: Drew
slug: math-storing-a-camera-as-three-angles
tags: [math, graphics, 3d, trigonometry]
---

_The first [3D viewer post](./2026-06-09-01-math-the-3d-viewer-is-mostly-arithmetic.md) said the camera "doesn't store an (x, y, z) position you nudge around", and gave the idea one paragraph and moved on. This post is the rest of that paragraph. Everything here is in `src/viewer/camera.ts`. I worked the numbers with a short script, and the ones about the pole came from three.js itself, because that part surprised me. You need to know what cos and sin do with an angle. If you can picture going round a circle, that is enough._

## Four fields, one formula

The orbit camera is a small piece of plain data. It has four fields:

- `yaw`, an angle in degrees around the tree
- `pitch`, an angle in degrees above the ground
- `distance`, how far the eye is from the point it looks at, in display units
- `target`, a point in the world. The camera looks at it.

The camera never stores where the eye is. Whenever the viewer needs the eye, `cameraEye` computes it from those four fields:

```ts
x = target.x + dcos(yaw) * dcos(pitch) * distance
y = target.y - dsin(yaw) * dcos(pitch) * distance
z = target.z + dsin(pitch) * distance
```

`dcos` and `dsin` are cosine and sine that take degrees. They live in `src/sim/vec3.ts`, and they are named after GameMaker's built-ins, because the prototype's `obj_viewer_3d` used the same three lines. The world is z-up, so z is the height of the tree and x and y are the ground.

## Reading the formula in two steps

The formula looks like three separate tricks. It is really two steps.

The first step is the height. `dsin(pitch) * distance` is how far the eye sits above the target. Pitch is the tilt. At pitch 0 the eye is level with the target, and at pitch 90 it is directly overhead.

The second step is the ground. `dcos(pitch) * distance` is the radius of a horizontal circle centred under the eye. The eye sits somewhere on that circle, and yaw says where. The `dcos(yaw)` and `dsin(yaw)` terms place it exactly as they place a point on a circle, which I wrote about in [the circle post](./2026-05-01-02-math-drawing-a-circle.md). The only difference is that the radius is shorter when the camera is tilted up.

Do the circle twice, once for the ground and once for the height, and you have a point on a sphere. That is what an orbit camera is: a point that moves over the surface of a sphere whose centre is the target.

There is a neat check on this. The distance from the eye to the target is always exactly `distance`, whatever the angles are. The three squared terms in the formula are `cos²(yaw) cos²(pitch)`, `sin²(yaw) cos²(pitch)` and `sin²(pitch)`. Add them up. The first two make `cos²(pitch)`, because `cos²(yaw) + sin²(yaw) = 1`, and adding `sin²(pitch)` gives 1 by the same identity. So the squared length of the offset is `distance²`, and the length is exactly `distance`. Rounding can still nudge the last digit, but it cannot build up, because the eye is rebuilt from the four fields each time.

## The minus on y

The y line has a minus sign, and the reason is that the prototype's camera was left-handed. The viewer mirrors y with `toViewerSpace` before it hands points to three.js. The post on [z-up in a y-down world](./2026-11-17-04-math-z-up-in-a-y-down-world.md) explains that properly, and that is all I will say about it here.

## Two worked cameras

The default camera, from `createOrbitCamera`, has yaw 45, pitch 10, distance 2.5 and target (0, 0, 0.5). Work it through:

- Horizontal radius: `2.5 × cos 10°` = 2.4620.
- Height above the target: `2.5 × sin 10°` = 0.4341.
- Eye x: `2.4620 × cos 45°` = 1.7409.
- Eye y: `−2.4620 × sin 45°` = −1.7409.
- Eye z: `0.5 + 0.4341` = 0.9341.

So the eye is at (1.7409, −1.7409, 0.9341). It is a little above the tree and well out from it, in the diagonal direction where yaw is 45.

The reset pose, from `resetCamera`, is yaw 45, pitch 20 and distance 0.8. The horizontal radius is `0.8 × cos 20°` = 0.7518, and the height is `0.8 × sin 20°` = 0.2736. Looking at the tree's home point (0, 0, 0.5), the eye is at (0.5316, −0.5316, 0.7736). The camera is much closer and higher than the default.

In the game the target is the tree's home. Its x and y are 0, and its z is halfway between the lowest and highest points of the trunk, with the soil level counted. That is `targetZForTree`. A straight trunk therefore gets its camera aimed at its middle, and a cascade that hangs below the pot is still centred on the whole tree.

## Why angles instead of an (x, y, z) eye

Storing the eye as a point would be the obvious design. It looks simpler at first. The angle version is better for three reasons.

**Every gesture changes one number.** A drag changes yaw and pitch by 0.4 degrees per pixel (`DRAG_DEGREES_PER_PIXEL`, the same value as the prototype). `rotateCamera` takes the drag's horizontal movement off yaw and its vertical movement off pitch. A full turn is 360 degrees, which is 900 pixels of drag. On a phone in landscape, 824 CSS pixels wide, a swipe across the whole screen turns the tree 329.6 degrees. The spin buttons add or subtract 20 degrees (`SPIN_DEGREES`), so 18 taps make a full turn. The wheel changes distance by 0.08 per notch (`WHEEL_ZOOM_STEP`). Each of these is a single change to a single number.

**Limits are one clamp each.** Pitch is clamped to −80 to 80 degrees (`PITCH_LIMIT`, from the prototype's `clamp(cam_pitch, -80, 80)`). Distance is clamped to 0.8 to 6.0. Yaw is not clamped at all, because it does not need to be. It can grow past 360 or go negative, and `dcos` and `dsin` do not care, because they repeat every 360 degrees. Turning the tree a full circle and then some is just a bigger number that means the same place.

**Errors do not build up.** Suppose you stored the eye as (x, y, z) and turned it by rotating the vector a little each frame. Every rotation has a tiny rounding error. Over thousands of drags the length of the vector can drift away from `distance`, and the camera would slowly creep closer or further away with nobody touching the wheel. To clamp the pitch, you would first have to recover it from the position with `atan2`, and you would be taking an angle back out of a point you had just put it into.

With angles, none of that happens. The eye is rebuilt from scratch each frame from four fields, so the distance is exactly what is stored, always. The camera is also plain data. Every function in the file takes a camera and returns a new one. That means the unit tests can pin the behaviour directly, with no browser and no three.js.

## The shrink at high pitch

The `dcos(pitch)` factor on the horizontal terms is the part to look at. As pitch rises toward 90, `cos(pitch)` goes to zero. The horizontal circle shrinks, and the eye tucks in over the top of the tree like a camera on a boom arm.

At pitch 80 with distance 2.5, the horizontal radius is `2.5 × cos 80°` = 0.4341, and the height is `2.5 × sin 80°` = 2.4620. The camera is almost straight overhead, and it is still on the sphere, still 2.5 units from the target. The shrink is in the ground circle only. Nothing about the distance changed.

## The pole

At pitch exactly 90 the horizontal radius is `cos 90° × distance`. In exact arithmetic that is zero, so the eye is directly above the target. Every yaw then gives the same eye position. Yaw stops meaning anything. This is the usual singularity of spherical coordinates: one point has infinitely many names, as the North Pole has every longitude. Clamping pitch at 80 keeps the camera away from this point, and the rest of this section is about why that matters.

The trouble is in how the camera's orientation is built. The viewer calls `camera.lookAt` in `placeCamera` (`src/viewer/threeCamera.ts`, three.js 0.187.0). To find the screen's "right" direction, three takes the cross product of the up vector, which is (0, 0, 1), and the direction from the target to the eye. Straight overhead those two vectors are parallel, so their cross product is zero, and there is no right.

three.js has a fallback for exactly that case. If the cross product is zero, `Matrix4.lookAt` nudges the direction by 0.0001 and tries again. In floating point, though, the check never fires at pitch 90. `Math.cos(Math.PI / 2)` is 6.123e-17, not zero. So with distance 1 the eye sits about 6.1e-17 off centre in the direction of the yaw (4.3e-17 along each of x and y at yaw 45). The cross product is tiny but not zero, and three.js scales it up into a perfectly good "right". I measured it:

- At yaw 45, pitch 90, the camera's right is (−0.707, 0.707, 0).
- At yaw 135, pitch 90, the camera's right is (−0.707, −0.707, 0).

The eye is in the same place in both cases, and the picture is turned by 90 degrees. At the pole, yaw no longer moves the camera; it only turns the picture. That happens to be what you would want, but it works only because a crumb of rounding error, 17 places after the decimal point, still points the way the yaw does. I would not want a camera to lean on that.

Past the pole the problem gets worse. If pitch were allowed to go to 100, the eye would pass over the top and come down on the far side. The up vector stays (0, 0, 1), because the camera keeps the tree upright. So the right direction has to flip. At yaw 45, pitch 89 the camera's right is (−0.707, 0.707, 0). At pitch 100 it is (0.707, −0.707, 0). The view has turned 180 degrees in one step. A drag that carried on upward would see the tree spin half a turn under your finger. Clamping at 80 keeps the camera 10 degrees away from that cliff. The negative limit does the same job below. At −80 you can look up from under the tree, but not all the way to straight underneath.

## Panning comes for free

The same yaw and pitch also give the directions for panning. `panCamera` moves the target across the screen, so the tree follows a drag made with two fingers or a right-drag. The two screen directions are:

- right: (−sin yaw, cos yaw, 0)
- up: (−cos yaw · sin pitch, −sin yaw · sin pitch, cos pitch)

These are exactly the directions the eye moves in when you turn one of the knobs. To see why, differentiate the eye's position with respect to each knob, which means asking how fast the eye moves when you turn only that knob (with the angle in radians, and in the viewer's mirrored space, where y has its sign flipped). With respect to pitch, you get `distance` times the up vector. With respect to yaw, you get `distance × cos(pitch)` times the right vector. So the screen's own axes are just the two ways the eye can move on its sphere. The `cos(pitch)` shrink shows up here too. Near the pole, a degree of yaw moves the eye much less than it does when the camera is level.

## What I take from it

The orbit camera stores what you change and computes what you need. Yaw, pitch and distance map one-to-one onto the gestures, the limits are plain clamps, the distance cannot drift, and the eye position is a pure function of four numbers. The cost is the pole. Yaw has no meaning there, the camera's right direction hangs on a rounding error, and one step past it the picture spins round. The prototype chose 80 degrees and I kept it: a comfortable margin before that cliff.

---

## Coming next

_From a point on a branch to a dot you can tap_: `projectToScreen` in `src/viewer/projection.ts` takes a point in the world and gives back CSS pixels. It uses the view matrix, the perspective divide, the `(ndc + 1) / 2` remap and a flip of y, and it returns nothing for a point behind the camera. The post also covers why the tap test is done in pixels, so that a far branch is as easy to tap as a near one.
