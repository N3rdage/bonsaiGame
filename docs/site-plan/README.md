# Site plan

The whole property seen from above with north up, in which every door pair agrees with the drawing. The rooms' door positions and the arrival points in the game follow the door table below.

## Rules every plan obeys

- North is up in every room, so a room's top wall is its north wall.
- A door pair is mutually consistent: leaving a room through its south wall arrives through the north side of the room that lies south of it, and the same for the other three directions.
- A door in a north or south wall is drawn front-on; a door in an east or west wall is drawn side-on, and the player passes through it sideways.
- Arrival is just inside the far door, facing into the room.
- Room sizes are real metres. The scale rule turns them into tiles at 1 tile = 16 logical px = 50 cm.

Coordinates below are metres, x east and y south, with the house's north-west corner at 0, 0. Door positions are the centre of the door in metres along the wall from its west end (north and south walls) or its north end (east and west walls). Each door's number in the drawing is its row in the door table, written inside the room the row belongs to. Glazed doors are the 1.6 m blue double gap; every other door is a 0.8 m gap. The room table's rects are held as data in `src/world/sitePlan.ts`.

## Plan B3: Hallway and kitchen

![Plan B3: Hallway and kitchen](./plan-b3-hallway-kitchen.png)

The house is a row of lounge, hallway and study (0 .. 15 x 0 .. 4.5): the hallway is 3 m wide by 2 m deep, flush with the front of the house, with a kitchen behind it, open plan to the lounge, and a window onto the back garden. The shed lies south of the lounge, the bedroom west of the lounge and the closed garage behind it; the front garden runs along the road to the north, and the back garden wraps the house's east end and the shed's south side, with a freestanding greenhouse in its lawn. The buildings are drawn as solids with shadows because they are objects seen from the gardens. In the drawing the hallway is labelled HALL to fit beside its three doors, the kitchen is the darker floor behind a dashed line that marks where the lounge ends (no wall, no door), and each window is a blue gap 1 m wide with a pane line, in the wall it looks through: the lounge's two and the study's in the house's north wall, the kitchen's in its south wall, the shed's three, and the bedroom's in its west wall.

| Room | x | y | Interior |
| --- | --- | --- | --- |
| Lounge (walkable with the kitchen as one room) | 0 .. 7.5 | 0 .. 4.5 | 7.5 x 4.5 |
| Hallway | 7.5 .. 10.5 | 0 .. 2 | 3.0 x 2.0 |
| Kitchen (open plan, part of the lounge) | 7.5 .. 10.5 | 2 .. 4.5 | 3.0 x 2.5 |
| Study | 10.5 .. 15 | 0 .. 4.5 | 4.5 x 4.5 |
| Shed | 0 .. 9 | 4.5 .. 9 | 9.0 x 4.5 |
| Bedroom (the garage's converted front half) | −3.5 .. 0 | 0 .. 4.5 | 3.5 x 4.5 |
| Garage (closed, no room) | −3.5 .. 0 | 4.5 .. 9 | 3.5 x 4.5 |
| Front garden | −3.5 .. 16.5 | −4 .. 0 | 20.0 x 4.0: drive (x −3.5 .. 0), 0.8 m path at x 9 (paving 8.6 .. 9.4), lawn |
| Back garden | 15 .. 16.5, 9 .. 16.5 and 0 .. 16.5 | 0 .. 4.5, 4.5 .. 9 and 9 .. 17 | 1.5 x 4.5 passage, 7.5 x 4.5 notch and 16.5 x 8.0 lawn |
| Greenhouse | 9 .. 15 | 10 .. 14.5 | 6.0 x 4.5 (freestanding in the lawn) |
| Road (drawn, not walked) | −3.5 .. 16.5 | −7 .. −4 | 20.0 x 3.0 |

**The kitchen is part of the lounge, not a room of its own.** The lounge-kitchen is one walkable room keyed `lounge`, an L whose footprint is the rectangle 0 .. 10.5 x 0 .. 4.5 with the hallway's rectangle (7.5 .. 10.5 x 0 .. 2) solid, the same trick the back garden uses for the house and shed footprints. The lounge's door to the hallway (row 4) is then a door in that solid rect's west face, which `landing()` measures from. A separate kitchen room with an open edge to the lounge would need a doorless room transition the room model does not have, and walking from the sofa to the kettle would cut the screen; one room keeps the walk continuous and adds no room key. The room's interior is drawn 21 x 9 tiles, the same size as this footprint.

Sizes at 1 tile = 50 cm: the lounge-kitchen footprint is 21 x 9 tiles with a 6 x 4 tile bite out of its north-east corner, the hallway 6 x 4 tiles (room for its runner and console table along the south wall between the side doors), the kitchen 6 x 5 tiles (a 60 cm counter run under the window and up the east wall leaves about 4.5 x 3.5 tiles of floor), the study 9 x 9 tiles.

| # | Room | Wall | Position | Leads to | Arrival |
| --- | --- | --- | --- | --- | --- |
| 1 | Shed | N | 4.5 | Lounge, S wall at 4.5 | just inside the lounge's south door, facing north |
| 2 | Shed | S | 4.5 | Back garden, the shed's S face at x 4.5 (y 9) | just inside the lawn's north edge, facing south |
| 3 | Lounge | S | 4.5 | Shed, N wall at 4.5 | just inside the shed's north door, facing south |
| 4 | Lounge | E (the hallway's W wall, x 7.5) | 1.0 | Hallway, W wall at 1.0 | just inside the hallway's west door, facing east |
| 5 | Hallway | W | 1.0 | Lounge, E wall at 1.0 (x 7.5) | just inside the lounge's east door, facing west |
| 6 | Hallway | N (front door) | 1.5 (x 9) | Front garden, S edge at x 9 (y 0), the top of the path | just inside the front garden's south edge, facing north |
| 7 | Hallway | E | 1.0 | Study, W wall at 1.0 | just inside the study's west door, facing east |
| 8 | Study | W | 1.0 | Hallway, E wall at 1.0 | just inside the hallway's east door, facing west |
| 9 | Study | S (glazed double) | 2.25 (x 12.75) | Back garden, N edge of the notch at x 12.75 (y 4.5) | just inside the notch's north edge, facing south |
| 10 | Front garden | S edge | x 9 (y 0) | Hallway, N wall at 1.5 | just inside the hallway's front door, facing south |
| 11 | Front garden | S edge (side gate) | x 15.5 (y 0) | Back garden, N edge of the passage at x 15.5 | just inside the gate, in the passage, facing south |
| 12 | Back garden | N edge of the passage (side gate) | x 15.5 (y 0) | Front garden, S edge at x 15.5 | just inside the gate, facing north |
| 13 | Back garden | the shed's S face, on the lawn's north edge | x 4.5 (y 9) | Shed, S wall at 4.5 | just inside the shed's south door, facing north |
| 14 | Back garden | N edge of the notch | x 12.75 (y 4.5) | Study, S glazed doors at 2.25 | just inside the study's glazed doors, facing north |
| 15 | Back garden | the greenhouse's S face, in the lawn | x 12 (y 14.5) | Greenhouse, S wall at 3 | just inside the greenhouse's south door, facing north |
| 16 | Greenhouse | S | 3 of the 6 m band-inclusive wall (x 12) | Back garden, the lawn just south of the greenhouse at x 12 | just outside the greenhouse's door, facing south |
| 17 | Lounge | W | 4.0 | Bedroom, E wall at 4.0 | just inside the bedroom's east door, facing west |
| 18 | Bedroom | E | 4.0 | Lounge, W wall at 4.0 | just inside the lounge's west door, facing east |
| W | Lounge (the kitchen) | S (window, 1 m) | 9.75 (the kitchen's stretch east of the shed) | nothing: a window, not a door; it looks onto the notch's north edge, seen from the back garden as glass in the house's back face at x 9.75, east of the shed | none |
| W2 | Shed | S (window, 1 m) | 2.5 | nothing: a window, not a door; it looks onto the lawn, west of the shed's south door (x 4.5), seen from the back garden as glass in the shed's south face at x 2.5 | none |
| W3 | Shed and Lounge | the shed's N wall, the lounge's S wall (window, 1 m) | 5.75 | nothing: a window, not a door; it is in the wall the two rooms share, east of the lounge door (x 4.5), and each room sees the other through it | none |
| W4 | Shed | E (window, 1 m) | 2.25 (y 6.75, the middle of the shed's east wall at x 9) | nothing: a window, not a door; it looks onto the notch, seen from the back garden as glass in the shed's east side at y 6.75 | none |
| W5 | Lounge | N (windows, 1 m each) | 1.0 and 6.5 | nothing: windows, not doors; they look onto the front garden, seen from it as glass in the house's front face at x 1.0 and 6.5 | none |
| W6 | Study | N (window, 1 m) | 2.0 (x 12.5) | nothing: a window, not a door; it looks onto the front garden, seen from it as glass in the house's front face at x 12.5 | none |
| W7 | Bedroom | W (window, 1 m) | 3.0 | nothing: a window, not a door; it looks onto a stand-in side yard that has no room, so it has no other side | none |

The side gate stands at x 15.5, the middle of the passage's walkable metre: the east fence's band takes the passage's last 0.5 m, so at 15.75 the landing in the passage would overlap the fence.

The front garden is 20 m wide, so its front door (x 9, the middle of the hallway) and its side gate (x 15.5) stand where their partners do. The house's front face has three windows, each at the offset of its room's own window: the lounge's two at x 1.0 and 6.5 and the study's at x 12.5, and each is seen through from its room.

The loop closes: in at the front door (10) to the hallway, west into the lounge (5) and south through the shed (3, then 2) to the back garden, or east into the study (7) and out of its glazed doors (9); up the passage, through the gate (12) into the front garden and back in at the front door (10). The garage's roller door (N wall, 2.4 m, centred at x −1.75, onto the drive) is drawn closed from the front garden and the road and opens onto nothing walkable: the garage's front half behind it is converted to the bedroom, reached from the lounge, and its back half stays the closed garage. West of the lounge, door 17 leads to the bedroom, a dead end with its own door back (18) and its window in its west wall. A new game starts in the shed.

Saves: trees are keyed by display-spot names and room keys, and the kitchen is part of `lounge`, so the layout needs no tree migration; placed greenhouse furniture sits on the greenhouse's 10 x 7 placement grid, which the version 6 migration fits saves to.

## How to regenerate

`npm run art:site-plan`, deterministic.
