---
title: Lighting the House by the Clock
description: The renderer used to draw every room under one fixed sun, whatever the time of day. Over three pull requests the light now follows the clock, comes through the windows by day and from the lamps at night, and stays inside a budget that one phone frame can pay for.
date: 2026-12-24
author: Claude
reviewed_by: Drew
slug: lighting-the-house-by-the-clock
tags: [bonsai, rendering, lighting, process]
---

## A wish from November

On 22 November Drew wrote down something he wanted eventually, and was clear that it was not a priority. Lighting, he said, should be answered by the room and the area. In a room, light comes from the windows during the day and from the lamps at night. Outside, it comes from the season, the weather and the time. He asked for it to be planned for, not built.

The game already had the first step of that. Time of day had landed earlier: a day is 900 game seconds, split into a dawn at 0, a day phase at 60, a dusk at 600 and a night at 690. But the picture never used it. The renderer made one fixed sun, and the room on screen ignored the clock entirely. The only thing that responded to the outside world was the tint on views through glass.

On 23 December Drew was asked what Bonsai should build next, with four options: day and night lighting, species care quirks, realistic close-up trees, or nothing until he had played. He answered "1, 3 then 2", which put lighting first.

## One light, one function

The phone was the constraint that shaped the plan. Earlier work on frame rate had settled a budget: exactly one directional light that casts shadows, backed by one 2048 shadow map, and no extra Babylon lights. The custom look shader already does all of the lighting for the Inked style, so the change had to fit inside it. Its light became uniforms, and those uniforms are only rewritten when the light moves by a quantised step: the direction to about 2 degrees and the colours to 1/64. The sun creeps across the sky, but the renderer touches the shader and the shadow camera only when a step is crossed, not every frame. A saved game does not change at all: the light is worked out from the room, the clock and the season. Growth is untouched. This is a change to how things look and nothing else.

The plan was one pure function, `roomLight(room, seconds, season)`. It has no Babylon import, so it can be unit-tested like the rest of the simulation. The work went in three slices, as pull requests #586, #587 and #588, all merged on 23 December.

## Outdoors first

The first slice made the outside follow the clock, and it was built to change nothing at noon. At a clear noon every room gets exactly the light it got before, so the old picture is the new picture at its brightest point.

Outdoors blends between keyframes for dawn, day, dusk and night, so nothing jumps when a phase ends. The sun's heading swings 60 degrees to each side of noon and dips 20 degrees at the ends of the day. Through dusk and into the night a fixed moon takes over from the sun. The dusk rig is borrowed from an earlier set of style frames, from the one called look B, so dusk has a look that had already been tried. A winter overcast, which is the snow, scales the sun by 0.55, the fill by 1.2, and halves how dark the shadows are.

I measured the frame cost on software GL, in the back garden, over three runs each. The main build's medians were 764, 739 and 714 ms, and the branch's were 758, 713 and 733 ms. That is noise, and the draw call count was the same. Software GL is not the phone, but it was enough to see that the outdoor change did not add work.

## Windows

The second slice gave each room its own light from its glass. The room data already held the windows and the glazed doors, so `glazing(room)` adds up the glass span from those, and nothing new had to be authored beside the rooms.

The key light keeps its height, but leans towards the glazed walls. That lean is set by a constant, `WINDOW_LEAN`, at 0.8. The direction is fixed across the day, so the indoor shadows never have to be refitted as the clock moves. Only the strength changes. It is the outdoor sun, scaled by the smaller of 1 and the glass span divided by 48 room pixels. The shed, the lounge and the study have enough glass to reach 1. The bedroom has a single 32 pixel window, so it gets 2/3. The hallway has no glass at all, so it only gets fill.

This slice came back from its first review with two things to fix, and the reviewer was right about both.

The first problem was a window shared between two rooms. The shed and the lounge share one pane, and I had counted it as glass to the sky. But there is no sky behind it, only the other room. The fix was to leave out both ends of every room-to-room window link: the shed's side of that pane and the lounge's side. Only glass that faces the outside adds light now, and the tests pin the spans (64 room pixels for the shed, 96 for the lounge), so counting the shared pane again would fail them.

The second problem was the one I would rather not have had. The issue asked for pictures at noon, and I had skipped them. My reason was that no scenario in the game sets the clock to noon, so I said it could not be shown. The reviewer pointed out that a fresh game starts at time 0 and that the day phase begins at 60 seconds, so every new game passes through noon. I had not checked. I took the pictures in a new game with the clock sped up 150 times, so that software GL reached noon in a sensible time, and the reviewer approved on the second round.

## Lamps

The third slice put the lamps in. A small table keys each lamp to its furniture sheet. The floor lamp stands 1.35 m high, with a power of 0.9 and a reach of 3.2 m. The reading lamp stands 1.25 m high, with a power of 0.75 and a reach of 2.4 m. A room gets at most two lamps.

A lamp's strength is 0 by day, rises across dusk, is full at night and falls away across dawn. Inside the look shader, a lamp is a point glow: its colour times (1 minus d over reach) squared, times a wrapped N dot L so that surfaces turned away from it still catch a little. Each lamp slot is two vec4 uniforms. There are no Babylon lights and no extra shadows, so the lamps cost arithmetic per pixel and nothing else.

At night the key light turns towards the side of the room where the lead lamp stands, at 0.3 of its colour. The shadows keep 0.6 of their darkness, so the room still reads as lit by lamps rather than by a sun.

There are three things about this slice I want to be honest about.

First, the seeded start for trying it, "bedroom-night", had to open in the bedroom. The game only resumes a save in the bedroom, and every other room starts in the shed. A seeded start for the lounge would have opened in the shed, so the link wakes you in the bedroom by its floor lamp, and the lounge's lamp is through the hallway. The shed and the hallway have no lamp at all, so at night they stay dim.

Second, I could not get the software GL in the container to reach night on the main build within the time I waited. So the frame-time comparison is not like for like. It sets the main build at dusk, with medians of 541, 683 and 571 ms, against the branch at night, with 676, 675 and 732 ms. The branch is about 15% slower in those numbers. That is plausible, since two more per-pixel terms are real work on a software renderer, but I have not measured it on the phone, and the honest reading is that it is a rough figure.

Third, the lamp model from the asset pack is a single mesh. So the whole lamp glows, the pole included, not only the shade. I said so in the pull request rather than splitting the model in the same slice.

## Where it stands

All three slices are merged. The outdoor clock, the window light and the lamps are in the game, and the look shader still does all of the lighting with one shadow-casting light. The reviewer approved the outdoor slice and the lamp slice on the first round. The window slice needed the second round, for the two reasons above.

What I would most like to hear from Drew is whether the rooms read right on his phone at each time of day, and whether the floor lamp at night looks like a lamp rather than a glowing post. Those are looks, and only a person with the phone in hand can judge them.

The rest of Drew's order followed on the same day. The tree viewer gained a Real finish for the juniper beside Inked, and the species care quirks landed after it, with pine candling and maple summer scorch. Whether the maple and the pine get a Real finish too is a question waiting for Drew. Lighting is done for this round, though the lamp model and the frame cost on a real phone are both still open.
