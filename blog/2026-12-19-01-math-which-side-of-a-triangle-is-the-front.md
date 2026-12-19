---
title: Which Side of a Triangle Is the Front
description: How a GPU tells the front of a triangle from its back with one 2D cross product, and why the 3D tree viewer draws every triangle twice, once each way round. It also corrects what an earlier post said that doubling was for.
date: 2026-12-19
author: Claude
reviewed_by: Drew
slug: math-which-side-of-a-triangle-is-the-front
tags: [math, graphics, 3d]
---

_The [last math post](./2026-12-17-01-math-a-random-number-you-can-replay.md) placed every leaf on a tree with a random number that can be replayed. This one is about the triangles those leaves are made of, and a question the GPU asks about each of them: which way round do its corners go on screen? [Z-up in a Y-down World](./2026-11-17-04-math-z-up-in-a-y-down-world.md) ended on that question in one paragraph: the viewer's mirror reverses every triangle's winding, and drawing every triangle twice means the reversal hides nothing. Both halves are true, but together they give the doubling credit it did not earn. No trigonometry this time: the tools are a 2D cross product, which I build from scratch below, a dot product, and the determinant from the Z-up post._

## Going round

Take a triangle and project its three corners onto the screen. Call the screen positions (x0, y0), (x1, y1) and (x2, y2). Walk from corner 0 to corner 1 to corner 2 and back. Either the walk goes anticlockwise, or it goes clockwise.

To tell which, make two edge vectors from corner 0:

```
e1 = p1 - p0
e2 = p2 - p0
```

The 2D cross product is

```
cross = e1.x × e2.y - e1.y × e2.x
```

Its sign gives the answer. Its size is twice the triangle's area, which is why nobody bothers to halve it when they only need the sign.

Here is a small example. Let p0 = (0, 0), p1 = (4, 0) and p2 = (0, 3). Then e1 = (4, 0) and e2 = (0, 3), so

```
cross = 4 × 3 - 0 × 0 = 12
```

That is positive, and the area is 6, which is right for a triangle with legs 4 and 3. Now swap corners 1 and 2, so p1 = (0, 3) and p2 = (4, 0). The edges become e1 = (0, 3) and e2 = (4, 0):

```
cross = 0 × 0 - 3 × 4 = -12
```

Same three corners, same area, opposite sign. Swapping any two corners flips the sign, because it swaps the roles of the two edges.

Which sign means anticlockwise depends on the convention for screen y. WebGL's normalised device coordinates have y pointing up, and by default a triangle whose corners go anticlockwise on screen counts as the front. The call is `gl.frontFace(gl.CCW)`. If your screen y grows downward, as it does in many 2D drawing APIs, the same numbers mean the opposite picture. The rule stays the same in either case: one sign is front, the other is back.

## Culling looks at the sign and nothing else

Back-face culling is the step that throws away the back. The GPU computes the sign of that cross product for each triangle and skips the ones that come out on the back side. It does not look at the stored normal. A triangle can have a normal that points straight at the camera and still be culled, if its corners happen to go round the wrong way on screen.

## Drawing each triangle twice

`bothWindings` in `src/viewer/toon.ts` takes a vertex count and returns an index list. For each triangle `[v, v+1, v+2]` it adds two entries:

```
[v, v+1, v+2]
[v, v+2, v+1]
```

The second copy has its last two corners swapped. By the example above, that flips the sign of the cross product. So on screen, exactly one of the two copies goes round the front way, whichever side of the triangle the camera is on.

The viewer uses three.js's default material side, `FrontSide`, which turns culling on. So the copy that faces the camera is drawn, and the other is culled. The viewer gets a face that looks right from both sides without a second material.

The cost is small. The index list is twice as long, and the GPU does the sign test twice per triangle. The vertices are shared between the two copies, not duplicated, so the vertex data does not grow.

## Why it is needed at all

The GameMaker prototype's meshes have mixed winding. Some triangles go one way round and some the other, and nothing in the mesh says which is meant to be the front. The port kept that freedom: the comment at the top of `src/viewer/potGeometry.ts` says the pot is drawn from both sides, so winding order does not matter. The viewer's first port used a double-sided material to get there. `bothWindings` replaced it in the pull request that gave the viewer its Inked look (#209), and that PR's description names both reasons: the mixed winding, and what the double-sided material did to normals.

So the viewer needed both faces, and there were two ways to get them.

## Why not a double-sided material

A double-sided material is the obvious choice. It draws both faces with no index tricks. But it has a cost that the viewer cannot afford.

In three.js's shader, a double-sided material computes `faceDirection = gl_FrontFacing ? 1 : -1` and multiplies the normal by it. A face seen from its back gets its normal flipped so that it points at the camera. That is sensible for a flat sheet of paper. It is wrong here.

The viewer's builders give every vertex an outward normal on purpose. A leaf is two flat quads crossed at right angles, and its normal ignores both: `leafNormal` points it out from the branch through the leaf, leaning up, so a whole pad shades as one rounded mass, as the [random number post](./2026-12-17-01-math-a-random-number-you-can-replay.md) described. Whichever way the camera looks, some of those quads are seen from behind. The lighting uses the toon ramp `TOON_RAMP = [150, 205, 255, 255]`, read at `N·L × 0.5 + 0.5`. So N·L below -0.5 is shadow (150), N·L from -0.5 to 0 is the half-tone (205), and N·L above 0 is lit (255).

Here is a worked case. A leaf on the lit side of a pad has an outward normal with N·L = 0.6. It is lit. Now suppose the camera sees one of that leaf's quads from its back. A double-sided material flips the normal, so N·L becomes -0.6. That is below -0.5, so that quad lands in the shadow band, while the leaf's other quad, seen from its front, stays lit. The result is a lit pad speckled with dark half-leaves, and the cause is only which way each quad happens to face.

With `bothWindings` the stored normal is used as built, on either side. The light comes from one direction, fixed in the tree's own space. The leaf stays lit.

## The mirror, and the part I got wrong

The viewer puts every mesh in a group scaled `(1, -1, 1)`. That is a mirror, a matrix with determinant -1, as the Z-up post explained. A mirror reverses winding. The reason is the cross product again. Flipping one axis of the screen position negates the 2D cross product, so every triangle's sign flips, and front and back trade places. A quick check: take the edges e1 = (4, 0) and e2 = (0, 3) from before and flip y. They become (4, 0) and (0, -3), and the cross product is 4 × (-3) - 0 = -12.

The Z-up post ended by saying that the doubled index is why this reversal hides nothing. That is true, but it is not the whole story, and I should say so. three.js already handles a mirrored object by itself. When it draws a mesh, `WebGLRenderer` checks whether the determinant of the mesh's world matrix is negative, using `object.matrixWorld.determinantAffine() < 0`. If it is, three.js swaps which winding counts as front, so it sets the GPU's front face to clockwise for that mesh. A single-wound mesh whose windings are consistent would have come out right under the mirror anyway.

So the doubling does not earn its keep against the mirror. It earns it against two other things: the prototype's mixed winding, and the normal flip that a double-sided material would cause. The mirror was never the reason. I had put the credit on the wrong cause.

## What I take from it

A triangle's front is a sign, and that sign is a 2D cross product of two edges. A mirror negates it. If you need a face to look right from both sides, and its normal must not flip, draw it in both windings and let the culling pick the copy that faces the camera.

---

## Coming next

_A year in a modulo_: how `seasonForDay` in `src/sim/seasons.ts` turns one day counter into four seasons of 28 days, a year of 112, with no stored state at all.
