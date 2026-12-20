---
title: A Year in a Modulo
description: How the game turns one day counter into four seasons with a single modulo and an integer divide, and why nothing about the season is ever saved. It then follows the season into growth and water, where a zero multiplier freezes a tree and the year's totals decide which species ends up biggest.
date: 2026-12-20
author: Claude
reviewed_by: Drew
slug: math-a-year-in-a-modulo
tags: [math, simulation]
---

_The [last math post](./2026-12-19-01-math-which-side-of-a-triangle-is-the-front.md) was about which way round a triangle's corners go on screen, decided by the sign of a 2D cross product. This one is about time. The game has no season variable. Every tree asks the day counter what season it is, and the answer comes from a modulo and an integer divide. The code is `seasonForDay` in `src/sim/seasons.ts`, and its numbers come straight from the GameMaker prototype._

## One counter, four buckets

The year is 4 seasons of 28 days, so 112 days. Two constants hold that:

```
DAYS_PER_SEASON = 28
YEAR_LENGTH     = 28 × 4 = 112
```

The season is then

```
d     = max(1, floor(day))
index = floor(((d - 1) mod 112) / 28)
```

and `index` picks spring, summer, autumn or winter from the list `['spring', 'summer', 'autumn', 'winter']`.

Each step does one job. The `- 1` is there because the game counts days from 1, and a modulo wants a count from 0. Day 1 is the first day of spring, so it has to become 0 before the wrap-around can start from the top of the year. Without the `- 1`, day 112 would land on the first slot of the next year, and every season boundary would slip by one day.

The `mod 112` makes the year repeat. Once the day passes 112, the remainder starts again from 0, so day 113 is spring of the second year. The `floor(... / 28)` is an integer divide. It sorts the remainder into one of four buckets, each 28 wide: 0 to 27 is bucket 0, 28 to 55 is bucket 1, and so on.

Here is what that does to some example days.

| Day | Day − 1 | (Day − 1) mod 112 | ÷ 28, floored | Season |
|---|---|---|---|---|
| 1 | 0 | 0 | 0 | spring |
| 28 | 27 | 27 | 0 | spring |
| 29 | 28 | 28 | 1 | summer |
| 57 | 56 | 56 | 2 | autumn |
| 85 | 84 | 84 | 3 | winter |
| 112 | 111 | 111 | 3 | winter |
| 113 | 112 | 0 | 0 | spring |
| 253 | 252 | 28 | 1 | summer |

Day 253 is the one I would check by hand. 252 is 2 × 112 + 28, so two whole years have gone and the remainder is 28, exactly the start of the second bucket: the first day of summer in year three. Counted the long way, 252 days is nine seasons, and the tenth season (9 mod 4 = 1 in the list) is a summer.

## Clamping and fractions

The GameMaker version clamped with `max(1, global.game_day)`, and the port keeps that. Day 0 and every negative day become day 1, so they are spring. The unit tests pin two of them: `seasonForDay(0)` and `seasonForDay(-40)` both return `'spring'`.

Fractional days are floored before anything else. A day of 28.9 becomes 28, which is still spring. The test pins that as well. Floor comes before the modulo, so the arithmetic only ever sees whole days.

`dayOfSeason` is the same idea, one level down:

```
dayOfSeason = ((d - 1) mod 28) + 1
```

It gives 1 to 28 within a season. Day 29 gives 1, day 57 gives 1, and day 112 gives 28. The only reader is the HUD, which shows it as `Summer 3/28`. The `+ 1` at the end undoes the `- 1` at the start, so the count shown to the player starts at 1 like the day counter does.

## No stored state

The season is never saved. The game day is the only time value in a save file, and every season is a pure function of it. This matters for two reasons.

The first is old saves. The GameMaker comment that the port kept says it plainly: "Old saves Just Work because nothing is stored." A save written by the prototype has a day counter, and the TypeScript game reads the same counter and gets the same season. Nothing needs migrating.

The second is that nothing can disagree. If the season were a field, it could drift from the day, for example after a time skip that moved the day but forgot to update the field. A pure function cannot drift. Whenever the code asks, it gets the answer for the day it is given.

## Growth goes dormant

Each species says which seasons it grows in: `seasonsActive`. The function `seasonGrowthMultiplier` turns the season into a number:

```
spring 1.3
summer 1.0
autumn 0.5
winter 0.4
```

If the season is not in the species' list, the function returns 0. That is dormancy. Juniper and maple have `['spring', 'summer', 'autumn']`, so they get 0 in winter. Pine has all four, so it never gets 0.

The number then goes into `treeDailyTick`, which runs once per tree per game day. It builds one growth multiplier from several factors:

```
growthMult = (vitality / 100) × (vigor / 50) × growthRate × seasonMultiplier
```

If the tree is fertilised, the multiplier is also multiplied by `FERTILIZER_MULT` (1.5).

That one product is applied everywhere growth happens. The trunk's height (until the species' cap) and girth go up by `0.02 × growthMult` cm and `0.05 × growthMult` mm. Every branch's length and girth go up by `0.1 × growthMult` and `0.01 × growthMult`. The chance of a new branch is `0.1 × growthMult`, the chance of a twig on an eligible branch is `0.05 × growthMult`, and the foliage density rises by `0.01 × growthMult`. Because all of these share the one factor, a 0 freezes the whole tree at once, and nobody had to remember dormancy in each place. Pinching a branch for a twig, which happens outside the daily tick, multiplies its chance by the same season number for the same reason.

Fertiliser obeys the same rule. `fertilizeTree` checks the same multiplier, and if it is 0 the function returns before it touches the inventory. The fertiliser is not used up, so there is no way to waste a dose in winter on a juniper.

Time skips are the case I find most interesting. `skipTreeTime` runs `treeDailyTick` several times for every tree in the pot, with the `isolated` flag set. Isolated ticks do not drain water, and nothing in them moves the world day, so `seasonForDay` gives the same answer on every tick of the skip. A skip in a juniper's winter therefore grows nothing at all: every tick multiplies by 0. Unlike `fertilizeTree`, the skip does not check first, so it still takes its fertiliser. The prototype's `skip_tree_time` does exactly the same, and the port keeps its behaviour, but it is worth knowing before you spend a bag on a sleeping tree.

## How much growing a year gives

Multiply each season's multiplier by its 28 days and add them up, and you get what I will call effective growing days: how many summer days of growth a year is worth. Take the seasonal factors alone, with vitality and vigour held steady and no fertiliser.

For juniper and maple, which are active in spring, summer and autumn:

```
28 × (1.3 + 1.0 + 0.5) = 28 × 2.8 = 78.4
```

For pine, active in all four seasons:

```
28 × (1.3 + 1.0 + 0.5 + 0.4) = 28 × 3.2 = 89.6
```

Then each species has its own `growthRate`: juniper 1.0, maple 1.2, pine 0.7. Applying those gives

```
juniper  78.4 × 1.0 = 78.4
maple    78.4 × 1.2 = 94.08
pine     89.6 × 0.7 = 62.72
```

The result I did not expect is the pine. It is the only one that grows in every season, and it still ends the year last. Its winter adds 28 × 0.4 = 11.2 days, but its `growthRate` of 0.7 takes away 30% of everything, which is 26.88. The maple stops dead for 28 days every winter and still finishes first, a fifth ahead of the juniper, because the two share a calendar and the maple's rate is 1.2. A season you are active in is worth less than a better rate across the seasons you have.

## The counterweight

Growth is not free. The water multiplier pulls the other way and is the same for every species:

```
spring 1.0
summer 1.5
autumn 0.7
winter 0.3
```

It never reaches zero, because even a deciduous tree loses water through its bark in winter. The daily water loss is

```
loss = waterNeed × 5 × seasonWaterMultiplier
```

Each season lasts 28 days, so over a full year the multipliers add up to `28 × (1.0 + 1.5 + 0.7 + 0.3) = 28 × 3.5 = 98` "water days": one day at multiplier 1 is one water day, so 98 is the year's total in those units.

The juniper has a `waterNeed` of 0.8, so its daily loss is 0.8 × 5 = 4 times the multiplier. In a summer day that is 4 × 1.5 = 6 points of water. In a winter day it is 4 × 0.3 = 1.2 points. A summer day costs five times what a winter day does. The two tables do not line up, though. Growth peaks in spring (1.3) while water peaks in summer (1.5), so summer is the season where a tree drinks the most for the growth it gets: 1.5 of water for 1.0 of growth. And the winter-bare juniper still loses 1.2 a day while growing nothing, so a forgotten watering can still hurt it in the one season it cannot recover by growing.

---

## Coming next

_Sixty steps a second on any screen_: the fixed-step accumulator in `src/world/input.ts` that turns any display's frame time into 60 walk steps a second.
