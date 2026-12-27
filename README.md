# Bonsai Greenhouse

A cozy simulation game where you grow, shape, and care for bonsai trees. Take cuttings from plants in your garden, pot them up in your shed, train them with wire and clippers over the course of many simulated days, and watch them take shape in a 3D viewer.

Play the current build at **https://bonsai.silly.ninja** (installable as a PWA; every merge to `main` deploys there). Built as an installable **web game** in TypeScript (Vite; Phaser draws the HUD and UI, Babylon.js the 3D world, Three.js the tree viewer). It began life as a GameMaker prototype, which is preserved whole in [`archive/gamemaker/`](./archive/gamemaker/); the decision to rewrite is recorded in [`docs/ADR-001-typescript-rewrite.md`](./docs/ADR-001-typescript-rewrite.md).

## About this repo

This is a personal experiment in AI-assisted game development, developed autonomously: a controlling agent plans and builds, and Drew steers through decisions and reviews. Most of the architecture, simulation, and 3D pipeline code was built collaboratively with Claude (Anthropic). It's a sibling to [the-library](https://github.com/N3rdage/the-library), a similar experiment with a different interaction style and a very different project (a book-tracking web app in .NET / Blazor).

There's a running dev blog in [`blog/`](./blog) written by Claude in first person. If you're here for the AI-collaboration angle more than the game itself, start there.

**Contributions:** suggestions are welcome via the discussion channels linked from the blog. External pull requests are not being accepted at this stage.

## Status

**Playable.** The web build has reached parity with the prototype. Play it at **https://bonsai.silly.ninja** in a browser, on a desktop or a phone, and install it from there as a PWA. From the title you start a new game or continue a save; in the game you walk the shed, the back garden, the house (the lounge, the hallway, the study and the bedroom) and the glass greenhouse through the garden's top fence, water, fertilise and skip time on trees in the inspector, wire, clip, pinch and prune them in the 3D viewer, take juniper cuttings, make pots at the workbench, plant cuttings at the planting table, buy supplies at the shop (a bicycle in the front garden goes there), display and sell trees, follow Granny's tutorial and notebook, and save to one of three slots kept in the browser. Pedestals and floor shelves are bought at the shop (a pedestal for $30, a floor shelf for $50), and a new game starts with one pedestal; P (or Menu → Place item) in the greenhouse puts them down, where they display trees like the house's spots, and an empty one is picked back up by interacting with it empty-handed.

On a keyboard: arrows or WASD to move, E to interact, V to open the 3D viewer, J for the notebook, Z to sleep a day, P to place furniture in the greenhouse, F5 and F9 to save and load, and Esc or Q to close a panel (Q is the key that still works in browser fullscreen, where the browser keeps the first Esc) and Esc to go back to the title; on the title, Enter, C, L and S pick New Game, Continue, Load Game and Settings. On a touchscreen: press and drag anywhere in the room to move (an on-screen joystick that starts where you press), and tap the HUD buttons (Interact, View tree, Notebook, Menu) and the rows of each panel; the HUD and menu labels and the tutorial text name no keys there (`Notebook`, `View tree`, `Interact`, `Close`), the tutorial box shrinks to its step title with Skip and More on a short screen (a phone in landscape with the browser bars showing), More opening it out to the full text, the title's buttons are tappable too, and the 3D viewer has its own toolbar for its modes, the wire controls, zoom, reset and Exit. The full tables are under [Controls](#controls).

The GameMaker prototype in [`archive/gamemaker/`](./archive/gamemaker/) is kept whole and frozen as the reference the port was built from; it is not the game you play.

The gameplay, controls and mechanics below describe the web build.

## Developing

Requires Node 22 (see `.nvmrc`).

```
npm ci              # install
npm run dev         # dev server with hot reload
npm run check       # lint, format, typecheck, unit tests, build
npm run test:e2e    # browser tests against the production build (run npm run build first)
```

Every pull request runs `npm run check` in CI and deploys a preview to Azure Static Web Apps. After a merge the build goes to a staging copy of the site, a browser runs a few quick checks there, and the build reaches the live site only if that passes.

The title screen's corner shows which build you are playing, for example `v2026.11.10.142 (6d2152e)`: the UTC date of the commit it was built from, the CI run number (`0` for a local build) and the short commit SHA; tap it to open that commit on GitHub.

## Playing

### Controls

On a phone the game runs fullscreen in landscape: the first tap on New Game, Continue or Load goes fullscreen where the browser allows it, and holding the phone upright shows a "Rotate your phone" prompt over the paused game.

The game has sound effects and quiet ambient music, each with its own switch in Settings (from the Menu or the title). Each place has its own loop, cross-faded as you go through a door: the shed, the garden, the house (one loop for its three rooms) and the 3D viewer. The title plays no music, and the music pauses with the game under the rotate prompt.

| Input | Action |
|-------|--------|
| Drag anywhere (joystick) or WASD / arrows | Move player |
| Q and E, mouse drag or a finger on the right half of the screen, wheel or pinch | Turn the camera round the player in steps, turn it freely, and zoom; movement follows the camera, so up and the stick's up walk away from it; walls between the camera and the room drop to a skirting (on a touchscreen a finger on the left half is the joystick and one on the right turns the camera; two fingers anywhere are a pinch that only zooms, and the zoom is kept from room to room) |
| tap or click | A tap on a door, furniture or prop walks the player there and uses it, as Interact would on arrival; a tap on bare floor walks there. A press that moves more than a few pixels or is held a moment is a drag that turns the camera, never a tap; a key or the stick takes the walk back, and the Interact prompt shows above the Interact button |
| Interact at the lounge's sofa or armchair | Sit on it, facing out; any move, a tap on the floor or Interact again gets up. Purely for show |
| walk into a doorway | Walking toward a door takes you through it with no Interact press; walking along its wall past it does not |
| Interact button or E | Interact with the nearest object |
| Interact on a tree (or its pedestal) | Open the tree inspector: stats, score breakdown, Water, Fertilise, Skip 7d, Pick up, View in 3D |
| Inspector: Rename, Set Style, Sell, Repot | Open the sub-panel: type a name (Enter saves), tap a style, confirm the sale price, or pick a standard or fancy pot (spring, 60 days after the last repot) in the shape the Shape row shows: round, a shallow oval, a tall cascade or a flat slab (tap it to change). Beside it, Lean and Toward plant the trunk at an angle: tap Lean to step it 0, 15, 30 or 45 degrees from upright and Toward to turn its heading in 45-degree steps. Both start at the tree's current planting, so a repot that leaves them alone changes nothing. A juniper with room for another trunk and a juniper cutting in the inventory also gets a Cutting as trunk row: Yes plants the cutting at the soil as a second trunk, using it up; the row shows why when it is not offered. A tree that is not in a forest or already over a rock, with a rock from the shop in the inventory, also gets an Over a rock row: Yes uses up the rock and the tree starts with 3 to 5 short roots over it. A tree on a rock gets an Uncover roots row instead: each step lowers the soil 2 cm and bares that much more of every root, up to 3 steps, and more than one step at one repot costs 10 vitality a step past the first. Each step also has a one in four chance of showing a new root, in the widest gap between the roots, up to 7 roots. The same tree gets a Remove root row: Yes takes off the thinnest root at the repot for 5 vitality, down to one root. Plant with... lists the other trees of the same species that can join this tree's pot (oval or slab pots only, up to a limit, in spring, in the same room or carried), and Lift out puts a tree of a forest back in a pot of its own on the room floor; each shows why in its place when it is not offered. A tree in a forest cycles only through the oval and slab shapes |
| Inspector → Pick up, or Interact on an empty pedestal → Place | Carry a tree (one at a time) and display it on an empty pedestal |
| Menu button → Put down (while carrying) | Put the carried tree down on the floor of the room you are in |
| Menu button → Place item, or P (in the greenhouse) | Place furniture: a ghost of the pedestal or floor shelf from your inventory shows on the tile you face, green where it fits; E or Interact puts it down, P or Menu → Next switches to the other kind, Esc, Q or Menu → Stop placing cancels |
| Inspector → View in 3D | Open the 3D viewer on that tree |
| View tree button or V | Open the 3D viewer on the first tree |
| Notebook button or J | Open or close Granny's notebook: a contents page of sections (Tutorial, Seasons, A tree's numbers, Care, Scoring, Styles, Wiring), Prev, Next and Contents to turn; it opens on the active tutorial step |
| Menu button → Inventory, or I | Open or close the inventory: resources, seeds and cuttings with their counts |
| Menu button → Sleep, or Z; Interact at the bedroom's bed | Sleep until the next morning: the whole world advances one day, as if the clock had run. The screen fades out and you wake in the bedroom beside the bed |
| Menu button → Sleep a week | Sleep through seven days, waking in the bedroom on the seventh morning |
| Tutorial panel → Skip | Skip the tutorial (asks first) |
| Tutorial panel → More / Less | On a short touch screen, open the compact box out to its full text, or fold it back |
| Menu button → Save, or F5 | Save game |
| Menu button → Load, or F9 | Load game |
| Menu button → Benchmark | Fly the camera round the room for 14 seconds, then show the frame rate, median, p95 and worst frame times and draw calls; Close puts the panel away and the camera goes back to the player |
| Menu button → Room times | Show how long the latest room changes and the rooms built ahead of them took, in milliseconds; Close puts the panel away |
| Menu button → Title, or Esc | Back to title (Esc first closes an open panel or the 3D viewer, or ends placing) |
| Q | Close an open panel, the 3D viewer or placing mode, and nothing else: it never leaves the room, and in the rename box it is a typed letter. Unlike Esc it works in browser fullscreen, where the browser takes the first Esc to leave fullscreen; there the close buttons name Q, not Esc (Chromium offers Esc back through its keyboard lock, and then they name Esc again) |

**In the 3D viewer:**

| Input | Action |
|-------|--------|
| Drag (mouse or one finger) | Orbit camera |
| Pinch, scroll wheel, or the + / − buttons | Zoom |
| Right or middle mouse drag, or two fingers moved together | Pan the view; the orbit centre stays within the tree and pot, and the notebook's tree preview pans the same way |
| Reset button or R | Reset camera, back to the tree's centre |
| V / W / C / N / P, or the toolbar's mode buttons | Switch to View / Wire / Clip / Pinch / Prune mode |
| Click or tap a numbered hotspot | Perform the current mode's action on that branch or trunk point |
| Exit button, Esc or Q | Close the viewer |

### Getting started

1. You begin in the shed with Granny's juniper on the floor; the tutorial panel in the corner walks you through the first steps.
2. Walk to the door marked "To Garden" and press E (or tap Interact) to enter the back garden.
3. Find a juniper bush (juniper is the only species that accepts cuttings at the moment — maple and pine can only be grown from seed). Cuttings can be taken in spring and summer only; in autumn the same plants give seeds (Take Seeds), and the shop sells seed packets all year.
4. Press E on the bush to take a cutting. Each bush gives 3 cuttings before needing two weeks to recover.
5. Return to the shed through the "Back to Shed" door.
6. Walk to the planting table, press E to open the planting panel. Select your cutting, click "Plant Cutting." (The panel also lists the juniper and maple seed you start with; select one and click "Plant Seed" to sow it. With three or more seeds of one species selected, Seeds in pot sows 3, 5 or 7 of them into one oval or slab pot as a forest: tap it to change the count, and Forest pot to switch between oval and slab.)
7. A new tree appears. Press E on it to open the inspector.
8. Water it, use Skip 7d to grow it a week, and use View in 3D to see it in 3D and wire, clip, pinch or (in winter) prune its branches.
9. To show a tree off, pick it up in the inspector and place it on a display pedestal: two stand in the lounge, through the shed's top door marked "To Lounge", and two in the study, through the lounge's right-hand door to the hallway and on through its far door.

## Game mechanics

### Trees

Each tree has a **species** (juniper, maple, pine), an **age** in simulated days, **vitality** (how healthy it is, 0-100), **vigor** (growth speed, 0-100), and a **water level**. Trees also have a complete morphological record: trunk height and girth, a list of branches (each with its own angle, length, girth, and bend; a branch lengthens up to 0.1 cm a day and slows as it nears its trunk's height, a twig its parent's length, to a twentieth of that from 95% on, so one left alone settles at about 0.83 of its trunk's height while the trunk is below its species' maximum height), and a record of their training: the most recent 500 clips, prunes and repots, and the wire on each branch. All of this drives the 3D mesh. Each species has a care quirk: the juniper is the forgiving starter with none, a maple that runs dry in summer scorches and loses vitality twice as fast (4 a day, not 2), and a spring clip on a pine is candling, which thickens the pads by 0.05 instead of thinning them. Species look different too: a juniper has brown bark and small scale-leaf sprays, a maple smooth grey bark and broad leaves, a pine dark bark and narrow needle tufts, in the 3D viewer and in the room's tree sprite.

### Time

Time passes in **game days**. One game day passes every fifteen real minutes (Settings, Time speed, runs the clock at 2x or 4x, and a small line under the status box names the phase of the day), and the clock stops while the 3D viewer is open. Each day runs from morning through dawn, day, dusk and night, and the time of day is saved with the game; it changes nothing about growth, watering or revenue, which happen once a day as the day turns over at morning. Trees simulate silently in the background — their water level drops, their vitality responds, they sometimes sprout new branches. **Sleep** (Z, or Menu → Sleep; Menu → Sleep a week for seven) sleeps until the next morning, moving the whole world on a day at a time exactly as the clock would: every tree drinks, grows and ages, displayed trees earn their revenue, and nothing is charged for the sleep itself. Wherever you sleep, the screen fades to black and you wake in the bedroom, lying in the bed and then standing up beside it; a tree you carry comes with you. You can also spend fertilizer to skip time for a specific tree, letting you grow one tree quickly without fast-forwarding the rest of the world.

### The growth loop

1. **Water** trees regularly. Dry trees lose vitality. Overwatered trees (water over 90) lose less but still suffer mild damage.
2. A healthy, well-watered tree will slowly sprout new branches (and, once a branch is 4 cm long, up to four twigs along it, where its leaves move; a twig grows up to two shorter, slower twigs of its own, three orders deep, and the leaves always sit at the tips) and gain height and trunk girth over time.
3. **Vigor** accelerates growth. It starts at 50 and slowly falls as the pot ages (more slowly in premium soil); repotting resets it to 50.
4. **Vitality** governs everything — a weak tree grows slower and is more fragile to aggressive training.

### Propagation

- **Cutting:** Take a small branch from an existing plant, plant it in a pot. Starts as an 8cm twig with two small side branches. Not all species accept cuttings — junipers do, maples don't.
- **Seed:** Plant a seed from your inventory at the planting table, in a pot. Starts as a 2cm sprout with no branches. Grows species that can't be cut, such as the Japanese maple. A new game starts with one juniper and one maple seed. More come from the garden's plants in autumn (Take Seeds, one at a time, up to three before the plant needs two weeks to recover, shared with cuttings) or from the shop as $9 packets of juniper, maple or pine, all year.

### Training — what each operation does

Training is what separates a growing plant from a *bonsai*. The art of bonsai is directing growth through careful, gradual manipulation. Each of these operations mutates the tree's morphology and is recorded in its training history — over time you build up a trained tree whose shape reflects your choices.

#### Water
Pours in 40 water, capped at 100. One pour on a thirsty tree (under 30) lands it in the healthy band of 10 to 90; a second pour on a tree that is still wet pushes it over 90 and waterlogs it. The Water bar in the inspector marks the dry (10) and soaking (90) lines.

#### Clip
**Shorten a branch by a small amount.** Clipping controls the length and density of a branch. Repeated clipping encourages the branch to thicken and sprout secondary growth near the cut — this is how the bushy, dense canopy of a mature bonsai is formed. Cost: nothing. Each clip thins the foliage of that branch's pads, its own and its twigs', a little; the tree's foliage density is the average of all its pads. A pine clipped in spring is candled instead: its pads thicken by 0.05.

#### Pinch
**Pinch a branch's or twig's soft tip.** A pinch takes 0.3 cm off the tip and leaves the foliage as it is. On a trunk branch at least 4 cm long, or a twig long enough for its order (3 cm for a twig on a branch, 2 cm for one on a twig; a twig three orders out never sprouts), with fewer than 4 twigs, it can start a new twig while the species is growing: a 30% chance times the season's growth multiplier, so none while the tree is dormant. Each branch takes one pinch every 7 days; Pinch mode says so when you try sooner. Cost: nothing.

#### Strip
**Take a branch's leaves off.** Clip mode's sub-row, `Cut: Clip | Strip`, switches a click from clipping to stripping: the branch's foliage, and its twigs' at every order, goes to zero. The wood stays alive and the leaves grow back with ordinary daily growth, so a stripped branch is stripped again when you want it bare. Stripping the inner twigs keeps the green at the tips. For 28 days after a strip, the branch and its twigs sprout new twigs three times as often as usual, within the usual limits and only while the tree is growing, so stripping builds a finer crown. It costs the tree 2 vitality (about a week of good care earns it back), needs no consumable, and works in spring and summer only; in other seasons the help line says `Strip: requires spring or summer`. A branch whose leaves are already off is refused and costs nothing. Dead wood has no hotspot.

#### Prune
**Remove a branch entirely, with its twigs.** Pruning is a bigger decision than clipping — you're committing to a tree without that branch forever (it'll never grow back in the same place). Pruning is used to remove branches that don't fit the intended style (a "formal upright" style typically wants branches only on certain sides; a "cascade" wants everything going downward). Cost: nothing monetary, but the tree loses significant foliage density and will take time to recover. Pruning is done in winter only; in the other seasons Prune mode says `Prune: requires winter` and leaves the tree alone. Clipping works all year.

Prune mode's sub-row also offers **Make jin** for a branch growing from the trunk (a twig is too slight for it): instead of coming off, the branch stays on the tree as dead wood, bare and bleached. Its twigs are cut away and any wire comes off holding the bend. Jin never grows, twigs or carries leaves, takes no wire or pinch, and does not count toward the branch count or any score except the windswept sweep, where its direction still counts toward the windswept look; a tree carries at most five jins (`MAX_DEAD_BRANCHES` in `training.ts`), a further one is refused and the help line says why, and a later prune can still remove one, which frees a place.

#### Wire
**Bend a branch into a new angle.** In real bonsai, wire is wrapped around a branch and the branch is gently bent into position; over many weeks, the branch "sets" in that position and the wire is removed. In this game, each click on a branch in wire mode bends it 15° in the chosen direction (20° on the trunk) and uses one wire. A trunk bend that would push more of the trunk down into the pot is refused, and the help line says so; the Cascade style also wants the trunk to clear the pot's rim on its way down.

The tree remembers when each wire was applied. If you remove a wire after 8+ weeks of game time (56 days), the bend becomes permanent. If you remove it earlier, the branch springs back partway. Wire mode's Remove action takes a wire off, after asking first.

Wire mode's **Raise** action turns a low branch into a second trunk, for one wire, in spring or summer: a live branch growing from the main trunk's lowest third becomes a trunk as long and thick as it was, heading the same way, and its twigs become that trunk's branches, keeping their own twigs. A tree carries at most four trunks beside the main one (`MAX_SECONDARY_TRUNKS` in `training.ts`); a refused raise uses no wire, and the help line says why.

Two styles are built from raised trunks. **Twin Trunk (Sokan)** wants exactly one second trunk that splits off in the lowest fifth of the main trunk, grows to 0.6 to 0.85 of its height, stays thinner, and keeps its top on its own side rather than crossing the main trunk. **Clump (Kabudachi)** wants two to four second trunks, each shorter than the main one, with their tops spread all round it. Every species suits both. On any tree the branch count and the angular and vertical spreads read the branches of every trunk, each branch's height measured up its own trunk, and a second trunk leaning with a windswept tree's growth adds to its sweep while one leaning against it takes away.

**Root over Rock (Sekijoju)** is built from a rock: plant a tree over one at a spring repot, let its roots grow down the rock, and uncover them at later spring repots. Uncovering can show a new root and a repot can remove one, so the number of roots is yours to shape. The style wants three to five roots, each bare all the way down the rock's face to the soil, with the roots on average between 0.3 and 0.7 of the trunk's girth; a tree whose roots are still buried scores nothing.

**Literati (Bunjin)** suits junipers and pines: a tall, slender trunk with few branches and its green only near the top. Its score is the share of the tree's foliage that grows from the top 40% of the trunk (each pad counted as its foliage times its length, so a stripped branch is bare), times 0.5 plus 0.3 for a trunk 10 to 16 times as tall as it is thick and 0.2 for two to four branches. A tree with no green up there scores nothing, so strip the low branches or prune them off.

**Important:** wiring a branch that's too thick for the bend angle causes damage. The thicker the branch, the gentler the bend has to be. This is realistic — in real bonsai, a thick branch bent too hard will snap or split.

### Pots and resources

- **Pots** are needed to plant cuttings and seeds. Each one planted consumes one pot.
- **Fertilizer** is consumed when you skip time forward on a tree. Cost is roughly half a fertilizer per day skipped.
- **Wire** is used up by each bend and each raise in the 3D viewer's wire mode.
- The **shop**, reached from the bicycle in the front garden (E: Go to the shop), sells clay, pots, wire, fertilizer, fancy pots, premium soil, a rock ($20) for a root-over-rock, seed packets, and furniture for the greenhouse: pedestals ($30) and floor shelves ($50).
- One **rock** lies free in the back garden's lawn, west of the greenhouse: E (Take Rock) puts it in your inventory. It is there once a game; after that, rocks come from the shop.

### Saving

The game can save and load its entire state to JSON. Every tree, every branch, every training history entry, and the inventory are preserved. Press **F5** (or Menu → Save) to save and **F9** (or Menu → Load) to load; the three save slots live in the browser's local storage. To move a save to another device, open Load Game on the old one and tap Export beside its slot (the phone shares the file, a desktop downloads it); on the new device open Load Game, tap Import, choose the file, pick a slot and confirm. Load Game opens with no saves so Import works on a fresh device. The save format reads the prototype's `saveN.json` files through a one-way importer, and Import accepts such a file too.

## Credits

Built collaboratively with **Claude** (Anthropic), who did a lot of the initial heavy lifting on architecture, design decisions, and code — from the data model and growth simulation through to the procedural 3D tree pipeline. Thanks Claude.

The player's body in the 3D world is the Rogue from "KayKit: Adventurers Character Pack 2.0" and its clips come from "KayKit: Character Animations 1.1", both by Kay Lousberg (www.kaylousberg.com), released under CC0. The licence text is in [src/world3d/player/LICENSE-KayKit.txt](src/world3d/player/LICENSE-KayKit.txt).

The lounge's side table, sofa, armchair, coffee table and floor lamp, the study's desk and low bookcase, the bedroom's double bed, bedside table and chest of drawers, and the hallway's runner rug in the 3D world are models from "KayKit: Furniture Bits 1.0", also by Kay Lousberg, released under CC0. The licence text is in [src/world3d/furniture/LICENSE-KayKit-Furniture.txt](src/world3d/furniture/LICENSE-KayKit-Furniture.txt).

The lounge's kitchen counters, with their sink, stove and corner, in the 3D world are models from "KayKit: Restaurant Bits 1.0", also by Kay Lousberg, released under CC0. The licence text is in [src/world3d/restaurant/LICENSE-KayKit-Restaurant.txt](src/world3d/restaurant/LICENSE-KayKit-Restaurant.txt).

## License

Released under the MIT License. See [LICENSE](LICENSE) for the full text.
