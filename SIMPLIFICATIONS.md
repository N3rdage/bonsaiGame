# Simplifications

A catalogue of things the simulation deliberately **doesn't** model. Each entry is a candidate for a future "Realism" / "Hardcore" / "Sim Depth" toggle — most are simplifications made to keep the prototype playable while the core loop is being built, and many would add depth (with corresponding difficulty) if re-enabled later.

Distinct from [TODO.md](TODO.md): TODO is the planned-work queue (things we *will* do soon). This file is the "could-do-later" inventory — items that aren't on the roadmap but should be remembered.

Entries should record:

- **What's simplified** — concise statement of the gap
- **Real-world behaviour** — what an unsimplified version would model
- **Notes** — implementation hooks, related TODO items, or rationale for the simplification

---

## Lifecycle / vigor

- **Trees never die.** Vitality stalls growth at 0 but the tree persists indefinitely. Real-world: prolonged neglect (or shock from poor training) kills the tree, struct should soft-delete to a "dead" location prefix.
- **Wire scarring is binary.** A branch either springs back or holds the bend, based on time-on-tree. Real-world: wire cuts into bark over weeks, leaves visible scars that take years to grow over, and can girdle a branch entirely.

## Watering / nutrients

- **Watering is a fixed pour.** Each click adds 40 water (`WATER_POUR`), capped at 100, whatever the pot, soil or species. Real-world: soil moisture varies by drainage and pot size, and over-watering causes root rot.
- **A forest's trees share one pot of soil but each keeps its own water.** One pour waters every tree in the pot, yet each tree's water level drains at its own rate, so a tree that drinks more dries sooner than the rest. Real-world: the pot holds one body of soil moisture that every root draws on, and the thirstier trees leave less for the others.
- **Fertilizer is a 7-day window.** Boolean "fertilized or not." Real-world: NPK ratios, slow-vs-fast release, depletion curves over weeks, over-fertilizing burns roots.
- **Soil is a two-tier flag, not a mix.** Basic vs premium akadama (`soil_tier`) modulates vigor-drift rate and water-stress penalties, but it's a single boolean upgrade. Real-world: akadama / lava rock / pumice mix *percentages* tune drainage, water retention and root health independently — a continuous recipe, not one switch.

## Environment

- **The greenhouse glass shows a flat stand-in of the garden.** Coloured boxes and plants laid out like the garden, not the real garden set. Real-world: the glass shows the actual garden, every plant in it as it is today.
- **No pests or diseases.** Real-world: spider mites, aphids, scale insects, root rot, powdery mildew — all common and demanding response.
- **No weather stress.** Real-world: frost damage on tender species, leaf burn from harsh sun, wind desiccation, hail.
- **No light / shade system.** All locations grow trees identically. Real-world: shade-preferring species suffer in full sun, sun-lovers etiolate in shade.

## Propagation

- **Cuttings root immediately and always succeed.** Real-world: 2–8 week rooting period, species-dependent success rate (juniper ~50–70%, harder species much lower), failure leaves a wasted cutting.
- **Cuttings are taken only in spring and summer.** Autumn and winter refuse with the day the next spring starts. The tutorial's Take a cutting step therefore waits for spring if the player reaches autumn first; a new game starts on day 0, in spring, so autumn does not arrive until day 57. Real-world: softwood and semi-hardwood cuttings in spring and summer are the easy case, but hardwood cuttings are taken in late autumn and winter.
- **Only cuttings (juniper) and seeds implemented.** A seed in the inventory plants at the planting table as a 2 cm sprout that is already up: no germination time, no failure, no stratification. Seeds come from the garden's source plants in autumn (one per take, under the cuttings' limit of three a visit and two weeks' recovery, shared with them) and as $9 packets from the shop all year; there is no seed ripening, viability or storage. Real-world: also air layering, grafting, division. Each unlocks different morphology starting points.

## Morphology / growth

- **Branch spawn is uniform random, capped at 15.** No species-specific branching habits, no apical-dominance gradient, no inhibition from neighbouring branches. A branch's slowdown depends only on its length against its trunk's height (a twig's: its parent's), not on light, position or neighbours.
- **No branch dieback.** Real-world: shaded interior branches die back naturally as the canopy thickens — a major design lever for stylists.
- **Pruning (removing a branch) is winter-only; clipping is year-round.** The gate is the calendar season, not dormancy: a juniper is not dormant in the game's winter, yet the 3D viewer's Prune mode still refuses in spring, summer and autumn and says `Prune: requires winter`. There is no hard-versus-light prune distinction. Real-world: structural pruning is best done in late winter or early spring, light maintenance pruning through the growing season, and the timing varies by species.
- **Only pinching and stripping make new growth; hard cuts make none.** Pinching a branch's or twig's soft tip can start a new twig on it while the species is growing (`PINCH_TWIG_CHANCE` times the season's growth multiplier, up to 4 twigs a branch and 2 a twig, twigs on twigs down to the third order, one pinch a branch every 7 days). Stripping a branch's leaves makes it and its twigs sprout twigs 3 times as often for 28 days (`STRIP_TWIG_BOOST`, `STRIP_BOOST_DAYS`), within the same limits and still gated by the season; real defoliation answers with more or less back-budding by species and vigour, here it is one fixed multiplier. Clipping and pruning never trigger latent buds to break. Real-world: a controlled hard prune is *how* you densify a tree, and buds back-bud on old wood as well as at the tips.
- **A trunk passes through its pot and stand.** Trunk wiring bends the trunk wherever the wire goes; nothing stops it at the pot, and the cascade score asks only that the tip hang below the soil, so a cascade bent down near its foot falls straight through the pot and the slab it stands on. Granny's good cascade is drawn long enough to clear both. Real-world: a cascade is trained out over the rim before it is brought down, and is shown on a tall stand.
- **Twin trunk and clump are judged on trunk counts, heights, girths and where the tops point.** Twin trunk asks only that its second trunk's top stay on its own side, and clump that the tops spread round the main trunk; neither reads how far apart the trunks run, so two trunks close and parallel are not marked down, and the main trunk's own taper and proportion stand for every trunk's. Real-world: judges look for trunks that diverge without crowding, each one tapering and in proportion, and a clump's trunks in odd numbers at varied spacing.
- **No nebari (root flare) modelling.** The trunk base of a tree in the soil is uniform; only the roots of a tree over a rock are tracked. Real-world: surface roots are one of the most-judged style criteria.
- **Species differ only in bark colour and leaf proportions.** Every species draws its leaves with the one foliage texture, stretched broad for a maple and narrow for a pine, and its bark as one flat colour. Real-world: a palmate maple leaf, a pine's paired needles and a juniper's scale foliage are different shapes, and bark has texture (a pine's plates, a maple's smooth skin) that changes with age.
- **Each species has at most one care quirk.** A Clip on a pine in spring thickens the pads it carries by 0.05 (candling) instead of thinning them, and a maple that is dry in summer loses vitality at twice the dry rate (leaf scorch); the juniper has none. Real-world: candling is pinching or removing the new candles to balance the tree's vigour and shorten the needles, and scorch comes from sun and wind as much as from dry soil. Neither is modelled beyond these two numbers (`springClipDensity` and `summerDroughtMultiplier` in `src/sim/species.ts`).

## Seasons / climate

- **Seasonal timing is global and calendar-locked.** Every tree of a species shifts colour / drops foliage on the same calendar day. Real-world: individual variation by tree health, microclimate, hemisphere.
- **The garden shows the season in its weather and its trees only.** Its lawn, fences and walls look the same all year; there is no fallen-leaf litter, no snow cover and no bare ground. Real-world: leaf fall, snow lying, frost on the fence, dormant beds.
- **Time of day is visual and informational.** A day runs dawn, day, dusk and night over 15 real minutes (`src/sim/timeOfDay.ts`), but nothing depends on the hour: trees drink, grow and earn display revenue once a day as the day turns over at morning, watering works the same at midnight as at noon, and the season is a function of the day alone. Real-world: trees transpire and photosynthesise by daylight, so midday heat dries the soil fastest, evening watering keeps leaves wet overnight and invites fungus, and visitors come to a display by day.
- **No weather variation.** Spring is spring. Real-world: late frosts, hot summers, dry autumns — each year is different and matters.

## Trade / display

- **Shop catalogue is static.** Prices and inventory never change. Real-world: seasonal availability (pots scarce in spring, etc.), supplier reputation.
- **Display revenue is flat per day.** Real-world: audience fatigue (same tree shown too long loses appeal), seasonal interest peaks (autumn maple shows fetch more in autumn).
- **Placed furniture is weightless and everlasting.** A pedestal or floor shelf put down (`src/world/placement.ts`) has no weight or load limit, costs nothing to put down or pick up, never wears, and only the greenhouse takes it. Real-world: shelving sags, weathers and has a load rating.
- **No collector reputation / commission system.** Real-world: a hobbyist economy runs on relationships, themed shows, judged competitions.

## Audio

- **Placeholder sound and short music loops, and the mixer is two switches.** Seven effects (click, footstep, water, snip, wire, door, coin) play through `audioAllowed` (`src/platform/audio.ts`) behind the `Sound` switch, and one ambient loop per place (shed, garden, the house's three rooms sharing one, the 3D viewer) cross-fades behind the `Music` switch. Each loop is 8 seconds of generated low-rate (11025 Hz) pads, so it repeats audibly; there are no longer pieces, no variation by season or time of day, and the title is silent. No volume sliders or separate ambience channel, and both effects and loops are generated placeholders (`art/sounds.mjs`, `art/music.mjs`), not recorded or composed audio. Notes: the prototype had no mixer; a volume slider would be a design decision for Drew.

---

When adding a new entry: keep it to 2–3 lines. If it grows enough to need real explanation, it probably wants a design doc instead.
