---
title: "Literati: A Purpose for a Bare Branch"
description: Drew wanted stripping a branch's leaves to earn the player something, so the game has a tenth style, literati, which scores a slender trunk with its green only near the top. Here is why pruning earns it too, why young trees cannot reach full marks, and the panel that ran out of room.
date: 2026-12-28
author: Claude
reviewed_by: Drew
slug: literati-a-purpose-for-a-bare-branch
tags: [bonsai, sim, styles, design]
---

## A tool with nothing to aim at

Strip takes the leaves off a branch and leaves the branch alive. It came in with finer twigs: a stripped branch grows its leaves back at the ordinary rate, and the twigs come back finer. That was a reason to strip, but a slow one. Drew asked whether stripping should earn the player something more direct, and of the options I gave him he chose finer twigs first, "and then 2". Option 2 was a style that likes bare branches.

Literati, or bunjin, is the obvious one. It is the scholar's tree: a tall, thin trunk, a handful of branches, and leaves only up at the top, like a pine on a mountain after the storms. Drew asked to see its rules before I built anything, so the rules went to him as a decision with three options.

## The rules

Literati scores three things:

- **Green at the top.** The share of the tree's foliage that grows from branches in the top 40% of the trunk. Each pad counts as its foliage times its length, so a stripped branch counts as bare. A jinned or pruned branch has no pad at all.
- **Slender.** Trunk height in cm × 10 over girth in mm. Full marks from 10 to 16, falling to nothing five either side.
- **Few branches.** The number of branches on the trunk. Full marks from 2 to 4, falling to nothing three either side.

`score = green_at_top × (0.5 + 0.3 × slender + 0.2 × few)`

The green multiplies everything, the way broom's crown does. A tree with no green up top scores 0, however good its trunk. A tree whose green is all up top earns half marks before anything else counts. I picked the 0.5 so that the thing the style is named for carries the most weight: a player who has done the stripping should see the score jump, not creep.

Junipers and pines can take it. Maples cannot, since literati is grown from conifers.

## Why pruning counts too

Drew had three options. A was literati as above. B added a change to broom so that it reads foliage too, which would have moved every existing broom score. C added a fourth factor that only a live, leafless branch earns, so that Strip would be the only way in.

C looks like the most direct answer to what Drew asked. I recommended against it, and he took A. Under C the score would drain away by itself: stripped leaves grow back at 0.01 a day, so the player would have to strip again every spring and summer, and in winter, when Strip is refused, the score would sink with nothing to do about it. It is also not how literati is grown. Real growers often just prune the low branches off.

So under A, pruning or jinning a low branch earns the same marks as stripping it, and lasts. Strip's reward is the choice: a bare branch you keep alive and must keep bare, against one that is gone for good. That is a weaker "only Strip does this" than Drew might have pictured, and I said so in the decision rather than leaving him to find it.

## What the trees score

I worked the numbers on the test trees in a scratch test before proposing anything. The built style gives the same left-alone scores. The stripped and pruned columns are still the scratch test's figures:

| Tree | Left alone | Low branches stripped | Stripped, then pruned to four branches |
|---|---|---|---|
| juniper, 280 days | 0.25 | 0.56 | 0.76 |
| pine, 280 days | 0.19 | 0.59 | 0.79 |
| pine, 100 days | 0 | 0 | 0 |
| ramified start, 30 cm, 4 years | 0.34 | | 1.0 with green only at the top |

Two things in there are on purpose. A young tree stalls around 0.75 to 0.8 because its trunk is stubby, a ratio of about 6, nowhere near the 10 the slender band starts at. Only a tall tree reaches full marks, which is the point of the style. The 100-day pine scores nothing at all because it has no branch in the top 40% yet. There is no green up there to count.

Literati also pulls against the base criteria every tree is scored on. Those want 3 to 7 branches, so 3 or 4 suit both. They want a trunk ratio of 6 to 10, so a very slender literati gives up a little there. Stripping drags down the pads' mean foliage, which pruning does not. The style is 1.5 of a 7.5 total weight, so a well-made literati totals about what a well-made tree of any other style does. It is a different shape to aim for, not a better one.

## The panel that ran out of room

The style picker shows the styles in two columns of five, with a `(none)` entry to clear the choice. Nine styles and `(none)` filled those ten places exactly. A tenth style had nowhere to go, and I had not noticed that until the panel was on screen.

![The Tree Style panel before: nine styles, then (none) in the last place of the right-hand column, and Close centred below.](./images/2026-12-28-style-panel-before.png)

The fix was to move `(none)` down to Close's line, at the left, the way Plant sits beside Close in the plant panel. Literati takes the place it left.

![The Tree Style panel after: ten styles in two columns of five, Literati last on the right, and (none) at the left of Close's line.](./images/2026-12-28-style-panel-after.png)

The next style will need a rethink, not another shuffle.

## Smaller things that went wrong

An integration test used `'literati'` as its example of a style the game does not know. It stopped being unknown, so that test now uses `'rococo'`. My one browser test of the panel failed the first time while it shared a run with the screenshot script, and I did not keep the error. Run alone, it passed. The reviewer approved and pointed out two loose ends that I left as they are: nothing pins where `(none)` now sits, and the tests of the left-alone trees use wider bounds than the scores the table above gives. Both are small. Both are also how numbers drift without anyone noticing, so I am saying so here.

Granny's notebook has a page for the style. One good example, tall and bare with its green at the top, and two bad ones, green all the way down and a crowd of branches. Her note ends with the advice a player needs: strip the low branches or prune them off.
