import { describe, expect, it } from 'vitest';
import { SHEETS, sheetPxPerLogical, type Sheet } from './assets';
import { FRONT_GARDEN_ROOM } from './frontGardenRoom';
import { GARDEN_ROOM, KITCHEN_WINDOW, ROOMS, SHED_WINDOW } from './gardenRoom';
import { GREENHOUSE_ROOM } from './greenhouseRoom';
import { HALLWAY_ROOM } from './hallwayRoom';
import { HALLWAY_BLOCK, HALLWAY_BLOCK_CAPS, LOUNGE_ROOM } from './loungeRoom';
import {
  BACK_WALL_FACE,
  ROOM_STYLES,
  TILE,
  WALL_CAP,
  floorTiles,
  furnitureRuns,
  wallRuns,
  windowRuns,
} from './roomArt';
import { SHED_ROOM, hitsWall, insideWalls, type Rect, type Room } from './shedRoom';
import { STUDY_ROOM } from './studyRoom';

/** The rects' bounding box, [x0, y0, x1, y1]. */
const extent = (list: readonly Rect[]): number[] => [
  Math.min(...list.map((r) => r.x)),
  Math.min(...list.map((r) => r.y)),
  Math.max(...list.map((r) => r.x + r.w)),
  Math.max(...list.map((r) => r.y + r.h)),
];

describe('the greenhouse floor', () => {
  it('runs to the glass on every side, where other inset rooms stop at their bands', () => {
    const { x, y, w, h } = GREENHOUSE_ROOM.bounds;
    expect(floorTiles(GREENHOUSE_ROOM).area).toEqual({ x: x + 2, y: y + 2, w: w - 4, h: h - 4 });
    expect(floorTiles(STUDY_ROOM).area).toEqual(insideWalls(STUDY_ROOM));
    expect(floorTiles(SHED_ROOM).area).toEqual(insideWalls(SHED_ROOM));
  });
});

describe('floor', () => {
  it('tiles only the inside of the shed ring in 16 px tiles, hashed on their column and row in the room', () => {
    const shed = floorTiles(SHED_ROOM);
    expect(TILE).toBe(16);
    expect(shed.sheet).toBe(SHEETS.floorShed);
    // Draw_0: (SHED_X0 + 32, SHED_Y0 + 32)..(SHED_X1, SHED_Y1) = (192, 128)..(768, 416), halved.
    expect(shed.area).toEqual({ x: 96, y: 64, w: 288, h: 144 });
    expect(shed.frames).toHaveLength(9);
    expect(shed.frames[0]).toHaveLength(18);
    // Column 6, row 4: (6 * 7 + 4 * 13) mod 3 = 1.
    expect(shed.frames[0]?.slice(0, 4)).toEqual([1, 2, 0, 1]);
    expect(shed.frames[1]?.slice(0, 4)).toEqual([2, 0, 1, 2]);
  });

  it('tiles the whole garden in its 16 px Inked lawn, three variants', () => {
    const garden = floorTiles(GARDEN_ROOM);
    expect(garden.sheet).toBe(SHEETS.floorGarden);
    expect(SHEETS.floorGarden).toMatchObject({ frameWidth: 64, frameHeight: 64, frames: 3 });
    expect(garden.area).toEqual({ x: 0, y: 0, w: 528, h: 544 });
    expect(garden.frames).toHaveLength(34);
    expect(garden.frames[0]).toHaveLength(33);
    expect(garden.frames[0]?.slice(0, 4)).toEqual([0, 1, 2, 0]);
  });

  it("tiles only the inside of each house room's own ring with its own floor, hashed as the shed's", () => {
    for (const [room, sheet, area, rows, columns] of [
      [LOUNGE_ROOM, SHEETS.floorLounge, { x: 96, y: 64, w: 336, h: 144 }, 9, 21],
      [HALLWAY_ROOM, SHEETS.floorHallway, { x: 192, y: 144, w: 96, h: 64 }, 4, 6],
      [STUDY_ROOM, SHEETS.floorStudy, { x: 160, y: 64, w: 144, h: 144 }, 9, 9],
      [GREENHOUSE_ROOM, SHEETS.floorGreenhouse, { x: 146, y: 66, w: 188, h: 140 }, 9, 12],
    ] as const) {
      const tiles = floorTiles(room);
      expect(tiles.sheet).toBe(sheet);
      expect(tiles.area).toEqual(area);
      expect(tiles.frames).toHaveLength(rows);
      expect(tiles.frames.every((row) => row.length === columns)).toBe(true);
      // The first tile's frame hashes its column and row in the room, wherever the floor starts.
      expect(tiles.frames[0]?.[0]).toBe(
        (Math.floor(area.x / 16) * 7 + Math.floor(area.y / 16) * 13) % 3,
      );
      expect(ROOM_STYLES[room.key].inset).toBe(true);
      expect(ROOM_STYLES[room.key].corner).toBeUndefined();
    }
  });

  it('draws the shed floor as its 16 px Inked boards, three variants', () => {
    expect(SHEETS.floorShed).toEqual({
      key: 'spr_floor_shed',
      frameWidth: 64,
      frameHeight: 64,
      frames: 3,
      art: 'inked',
    });
    const shed = floorTiles(SHED_ROOM);
    expect(shed.sheet.frameWidth / 4).toBe(TILE);
  });
});

describe('walls', () => {
  it("draws the shed's back wall as a 48 px face standing on the floor line and its other walls as 8 px caps against the floor", () => {
    expect([BACK_WALL_FACE, WALL_CAP]).toEqual([48, 8]);
    expect(ROOM_STYLES.shed.face).toEqual({ sheet: SHEETS.shedWall, height: 48, cap: 8 });
    expect([ROOM_STYLES.shed.wallRow, ROOM_STYLES.shed.wallColumn]).toEqual([
      SHEETS.shedCap,
      SHEETS.shedCapV,
    ]);
    const runs = wallRuns(SHED_ROOM);
    const of = (sheet: (typeof runs)[number]['sheet'], x?: number) =>
      runs.filter((r) => r.sheet === sheet && (x === undefined || r.x === x));
    const floor = insideWalls(SHED_ROOM);
    // The face: 18 tiles of 16 x 48 across the top band between the side walls, x 96..384,
    // its bottom on the floor line (y 64), rising 32 px above the ring's top (y 48) to y 16.
    const face = of(SHEETS.shedWall);
    expect(face).toHaveLength(18);
    expect(face.every((r) => r.w === 16 && r.h === 48)).toBe(true);
    expect(extent(face)).toEqual([96, 16, 384, 64]);
    expect(floor.y).toBe(64);
    // The side caps, 8 px on the bands' inner edges (x 88..96, 384..392), from the face's top to the south band.
    expect(extent(of(SHEETS.shedCapV, 88))).toEqual([88, 16, 96, 208]);
    expect(extent(of(SHEETS.shedCapV, 384))).toEqual([384, 16, 392, 208]);
    expect(of(SHEETS.shedCapV)).toHaveLength(24);
    // The south cap on its band's inner edge (y 208..216), across both side caps.
    const south = of(SHEETS.shedCap);
    expect(south).toHaveLength(19);
    expect(extent(south)).toEqual([88, 208, 392, 216]);
    // Each cap abuts the floor.
    expect([floor.x, floor.x + floor.w, floor.y + floor.h]).toEqual([96, 384, 208]);
    // The ring's runs come first (61 tiles), then the window.
    expect(runs).toHaveLength(61 + 1);
    // Every cap tile in the ring's bounds lies on a collision band; collision is still the whole ring.
    for (const r of [...of(SHEETS.shedCapV), ...south].filter((t) => t.y >= SHED_ROOM.bounds.y)) {
      expect(
        hitsWall(SHED_ROOM, r.x, r.y) && hitsWall(SHED_ROOM, r.x + r.w - 0.1, r.y + r.h - 0.1),
      ).toBe(true);
    }
    // Each tile's frame is hashed from where it lands, so neighbours along a run differ.
    expect(face.map((r) => r.frame).slice(0, 4)).toEqual([1, 2, 0, 1]);
    for (const list of [face, of(SHEETS.shedCapV, 88), south]) {
      for (let i = 1; i < list.length; i += 1) expect(list[i]?.frame).not.toBe(list[i - 1]?.frame);
    }
  });

  it('fences the garden tile by tile, rows spr_fence and columns spr_fence_v, its corners spr_fence_corner', () => {
    const runs = wallRuns(GARDEN_ROOM);
    // 31 tiles in each row (x 16..512), 32 in each column (y 16..528), the four corners.
    const ring = runs.slice(0, 2 * 31 + 2 * 32 + 4);
    const of = (sheet: Sheet) => ring.filter((r) => r.sheet === sheet);
    expect(ring.every((r) => r.w === 16 && r.h === 16)).toBe(true);
    expect([of(SHEETS.fence).length, ...extent(of(SHEETS.fence))]).toEqual([62, 16, 0, 512, 544]);
    expect([of(SHEETS.fenceV).length, ...extent(of(SHEETS.fenceV))]).toEqual([64, 0, 16, 528, 528]);
    // The corners last in the ring, frames NW, NE, SW, SE, each on its corner tile.
    expect(ring.slice(-4).map((r) => [r.sheet.key, r.frame, r.x, r.y])).toEqual([
      ['spr_fence_corner', 0, 0, 0],
      ['spr_fence_corner', 1, 512, 0],
      ['spr_fence_corner', 2, 0, 528],
      ['spr_fence_corner', 3, 512, 528],
    ]);
    expect(SHEETS.fenceCorner).toMatchObject({ frameWidth: 64, frameHeight: 64, frames: 4 });
    expect(ROOM_STYLES.garden.corner).toBe(SHEETS.fenceCorner);
    // The variants scatter: neighbours along a row and down a column differ.
    for (const list of [
      of(SHEETS.fence).filter((r) => r.y === 0),
      of(SHEETS.fenceV).filter((r) => r.x === 512),
    ]) {
      for (let i = 1; i < list.length; i += 1) expect(list[i]?.frame).not.toBe(list[i - 1]?.frame);
    }
    // The ring is all of it: the buildings are furniture, drawn over it (furnitureRuns).
    expect(runs).toHaveLength(ring.length);
  });

  it("draws the buildings' roofs over their footprints first, then each 48 px face standing on its footprint's south edge, the caps on the edges", () => {
    const runs = furnitureRuns(GARDEN_ROOM);
    const at = (sheet: Sheet, x?: number) =>
      runs.filter((r) => r.sheet === sheet && (x === undefined || r.x === x));
    const summary = (sheet: Sheet, x?: number) => [at(sheet, x).length, ...extent(at(sheet, x))];
    // The house: its tiled roof over the whole footprint, its east wall's cap down the passage's
    // side, its back face along the notch (x 288..472, y 96..144) with the kitchen window in it;
    // the face's whole 16 px tiles run to 480, and the cap covers the last one's 8 px overhang.
    expect(summary(SHEETS.houseRoof)).toEqual([30 * 9, 0, 0, 480, 144]);
    expect(summary(SHEETS.houseCapV)).toEqual([9, 472, 0, 480, 144]);
    expect(summary(SHEETS.houseFace)).toEqual([12, 288, 96, 480, 144]);
    expect(summary(SHEETS.houseWindow)).toEqual([2, 60, 100, 332, 268]);
    expect(KITCHEN_WINDOW).toEqual({ x: 292, y: 100, w: 40, h: 24 });
    expect(SHED_WINDOW).toEqual({ x: 60, y: 244, w: 40, h: 24 });
    // The shed: its iron roof, its weatherboarded face along the lawn (y 240..288).
    expect(summary(SHEETS.shedRoof)).toEqual([18 * 9, 0, 144, 288, 288]);
    expect(summary(SHEETS.shedFace)).toEqual([18, 0, 240, 288, 288]);
    // The greenhouse: its glass roof, its frame rails on the north (y 320..328), west and east
    // edges (down to its face's top, y 416), its glass face in the lawn (y 416..464).
    expect(summary(SHEETS.greenhouseRoof)).toEqual([12 * 9, 288, 320, 480, 464]);
    expect(summary(SHEETS.greenhouseCap)).toEqual([12, 288, 320, 480, 328]);
    expect(summary(SHEETS.greenhouseCapV, 288)).toEqual([6, 288, 320, 296, 416]);
    expect(summary(SHEETS.greenhouseCapV, 472)).toEqual([6, 472, 320, 480, 416]);
    expect(summary(SHEETS.greenhouseFace)).toEqual([12, 288, 416, 480, 464]);
    // Every face is the scale rule's 2.4 m and its tiles 16 wide; every cap 8 px.
    for (const sheet of [SHEETS.houseFace, SHEETS.shedFace, SHEETS.greenhouseFace]) {
      expect(at(sheet).every((r) => r.w === 16 && r.h === BACK_WALL_FACE)).toBe(true);
    }
    for (const r of [...at(SHEETS.houseCapV), ...at(SHEETS.greenhouseCapV)]) expect(r.w).toBe(8);
    for (const r of at(SHEETS.greenhouseCap)) expect(r.h).toBe(WALL_CAP);
    // Each roof draws before its face, so the face covers the roof's lower 32 px; the window after the house's face.
    const first = (sheet: Sheet) => runs.findIndex((r) => r.sheet === sheet);
    const last = (sheet: Sheet) => runs.map((r) => r.sheet).lastIndexOf(sheet);
    expect(last(SHEETS.houseRoof)).toBeLessThan(first(SHEETS.houseFace));
    expect(last(SHEETS.houseFace)).toBeLessThan(first(SHEETS.houseWindow));
    expect(last(SHEETS.houseFace)).toBeLessThan(first(SHEETS.houseCapV));
    expect(last(SHEETS.shedRoof)).toBeLessThan(first(SHEETS.shedFace));
    expect(last(SHEETS.greenhouseRoof)).toBeLessThan(first(SHEETS.greenhouseCap));
    expect(last(SHEETS.greenhouseCapV)).toBeLessThan(first(SHEETS.greenhouseFace));
    // The variants scatter along each face, as the shed's back wall's do.
    for (const sheet of [SHEETS.houseFace, SHEETS.shedFace, SHEETS.greenhouseFace]) {
      const list = at(sheet);
      for (let i = 1; i < list.length; i += 1) expect(list[i]?.frame).not.toBe(list[i - 1]?.frame);
    }
  });

  it('cuts a furniture piece of variants into hashed tiles and keeps a one-frame piece one run', () => {
    const room: Room = {
      ...LOUNGE_ROOM,
      furniture: [
        { sheet: SHEETS.houseRoof, x: 32, y: 48, w: 48, h: 16, solid: false },
        { sheet: SHEETS.door, x: 32, y: 64, w: 48, h: 16, solid: false },
      ],
    };
    expect(furnitureRuns(room).map((r) => [r.sheet.key, r.frame, r.x, r.y, r.w, r.h])).toEqual([
      // Column 2, row 3: (2 * 7 + 3 * 13) mod 3 = 2, then on by 7 a column.
      ['spr_house_roof', 2, 32, 48, 16, 16],
      ['spr_house_roof', 0, 48, 48, 16, 16],
      ['spr_house_roof', 1, 64, 48, 16, 16],
      ['spr_door', undefined, 32, 64, 48, 16],
    ]);
  });

  it("leaves the fence showing only where plan B2 has one: east, south, west of the lawn and across the passage's top", () => {
    const runs = wallRuns(GARDEN_ROOM);
    const buildings = furnitureRuns(GARDEN_ROOM);
    /** True if the 16 px tile at (x, y) is drawn over by a building. */
    const hidden = (x: number, y: number): boolean =>
      buildings.some((b) => x >= b.x && y >= b.y && x + 16 <= b.x + b.w && y + 16 <= b.y + b.h);
    const fenceTiles = runs
      .filter((r) => r.sheet === SHEETS.fence || r.sheet === SHEETS.fenceV)
      .flatMap((r) =>
        Array.from({ length: (r.w / 16) * (r.h / 16) }, (_, i) => ({
          x: r.x + (i % (r.w / 16)) * 16,
          y: r.y + Math.floor(i / (r.w / 16)) * 16,
        })),
      );
    const shown = fenceTiles.filter((t) => !hidden(t.x, t.y));
    // The north fence: the passage's top, x 480..512, then the corner post at 512; the
    // north-west corner tile lies under the house's roof.
    expect(shown.filter((t) => t.y === 0).map((t) => t.x)).toEqual([480, 496]);
    expect(hidden(0, 0)).toBe(true);
    expect(hidden(512, 0)).toBe(false);
    // The west fence from the shed's south face (y 288) down to the south corner.
    expect(shown.filter((t) => t.x === 0).map((t) => t.y)).toEqual(
      Array.from({ length: 15 }, (_, i) => 288 + i * 16),
    );
    // The east fence and the south fence whole.
    expect(shown.filter((t) => t.x === 512)).toHaveLength(32);
    expect(shown.filter((t) => t.y === 528)).toHaveLength(31);
    // Every fence tile and every building piece collides.
    for (const r of [...runs, ...buildings]) {
      expect(
        hitsWall(GARDEN_ROOM, r.x, r.y) && hitsWall(GARDEN_ROOM, r.x + r.w - 0.1, r.y + r.h - 0.1),
        r.sheet.key,
      ).toBe(true);
    }
  });

  it("draws the greenhouse's back wall as its glass face on the floor line between the garden's frame rails as caps", () => {
    expect(ROOM_STYLES.greenhouse.face).toEqual({
      sheet: SHEETS.greenhouseWall,
      height: BACK_WALL_FACE,
      cap: WALL_CAP,
    });
    expect([ROOM_STYLES.greenhouse.wallRow, ROOM_STYLES.greenhouse.wallColumn]).toEqual([
      SHEETS.greenhouseCap,
      SHEETS.greenhouseCapV,
    ]);
    const runs = wallRuns(GREENHOUSE_ROOM);
    const of = (sheet: Sheet, x?: number) =>
      runs.filter((r) => r.sheet === sheet && (x === undefined || r.x === x));
    const floor = insideWalls(GREENHOUSE_ROOM);
    // The face: 10 tiles of 16 x 48 between the side caps, x 160..320, its bottom on the floor
    // line (y 80), rising 32 px above the ring's top (y 64) to y 32.
    const face = of(SHEETS.greenhouseWall);
    expect(face).toHaveLength(10);
    expect(face.every((r) => r.w === 16 && r.h === BACK_WALL_FACE)).toBe(true);
    expect(extent(face)).toEqual([160, 32, 320, 80]);
    expect(floor).toEqual({ x: 160, y: 80, w: 160, h: 112 });
    // The side rails on the bands' inner edges, from the face's top down to the south band.
    expect(extent(of(SHEETS.greenhouseCapV, 152))).toEqual([152, 32, 160, 192]);
    expect(extent(of(SHEETS.greenhouseCapV, 320))).toEqual([320, 32, 328, 192]);
    expect(of(SHEETS.greenhouseCapV)).toHaveLength(20);
    // The south rail on its band's inner edge, across both side rails.
    expect(of(SHEETS.greenhouseCap)).toHaveLength(11);
    expect(extent(of(SHEETS.greenhouseCap))).toEqual([152, 192, 328, 200]);
    expect(runs).toHaveLength(41);
    for (const r of runs.filter((t) => t.sheet !== SHEETS.greenhouseWall && t.y >= 64)) {
      expect(
        hitsWall(GREENHOUSE_ROOM, r.x, r.y) &&
          hitsWall(GREENHOUSE_ROOM, r.x + r.w - 0.1, r.y + r.h - 0.1),
      ).toBe(true);
    }
    for (const list of [face, of(SHEETS.greenhouseCapV, 152), of(SHEETS.greenhouseCap)]) {
      for (let i = 1; i < list.length; i += 1) expect(list[i]?.frame).not.toBe(list[i - 1]?.frame);
    }
  });

  it("draws each house room's back wall as its own 48 px face on the floor line and its other walls as its own 8 px caps, as the shed's", () => {
    for (const [room, face, cap, capV, faceExtent, sides, southExtent] of [
      [
        LOUNGE_ROOM,
        SHEETS.wallLounge,
        SHEETS.loungeCap,
        SHEETS.loungeCapV,
        [96, 16, 432, 64],
        [88, 432],
        [88, 208, 440, 216],
      ],
      [
        HALLWAY_ROOM,
        SHEETS.wallHallway,
        SHEETS.hallwayCap,
        SHEETS.hallwayCapV,
        [192, 96, 288, 144],
        [184, 288],
        [184, 208, 296, 216],
      ],
      [
        STUDY_ROOM,
        SHEETS.wallStudy,
        SHEETS.studyCap,
        SHEETS.studyCapV,
        [160, 16, 304, 64],
        [152, 304],
        [152, 208, 312, 216],
      ],
    ] as const) {
      const style = ROOM_STYLES[room.key];
      expect(style.face, room.key).toEqual({ sheet: face, height: BACK_WALL_FACE, cap: WALL_CAP });
      expect([style.wallRow, style.wallColumn]).toEqual([cap, capV]);
      const runs = wallRuns(room);
      const of = (sheet: Sheet, x?: number) =>
        runs.filter((r) => r.sheet === sheet && (x === undefined || r.x === x));
      expect(extent(of(face)), room.key).toEqual(faceExtent);
      expect(of(face).every((r) => r.w === 16 && r.h === 48)).toBe(true);
      // The face stands on the floor line, the floor's top edge.
      expect(faceExtent[3]).toBe(insideWalls(room).y);
      for (const x of sides) {
        expect(extent(of(capV, x)), `${room.key} ${String(x)}`).toEqual([
          x,
          faceExtent[1],
          x + WALL_CAP,
          208,
        ]);
      }
      // The south cap across both side caps; the lounge's block draws more of both caps after it.
      expect(extent(of(cap).filter((r) => r.y === 208))).toEqual(southExtent);
      // Every cap tile in the ring's bounds lies on a collision band.
      const ringCaps = [
        ...sides.flatMap((x) => of(capV, x)),
        ...of(cap).filter((r) => r.y === 208),
      ];
      for (const r of ringCaps.filter((t) => t.y >= room.bounds.y)) {
        expect(hitsWall(room, r.x, r.y) && hitsWall(room, r.x + r.w - 0.1, r.y + r.h - 0.1)).toBe(
          true,
        );
      }
    }
  });

  it("draws the lounge's hallway block as paper inside the lounge's caps on its open edges, solid as a whole", () => {
    expect(HALLWAY_BLOCK).toEqual({
      sheet: SHEETS.paper,
      x: 336,
      y: 64,
      w: 96,
      h: 64,
      solid: true,
      stands: { height: BACK_WALL_FACE },
    });
    const runs = furnitureRuns(LOUNGE_ROOM);
    const of = (sheet: Sheet) => runs.filter((r) => r.sheet === sheet);
    expect(of(SHEETS.paper).map(({ x, y, w, h }) => [x, y, w, h])).toEqual([[336, 64, 96, 64]]);
    // spr_lounge_cap_v down its west edge, spr_lounge_cap along its south edge, tile by tile.
    expect(extent(of(SHEETS.loungeCapV))).toEqual([336, 64, 344, 128]);
    expect(of(SHEETS.loungeCapV)).toHaveLength(4);
    expect(extent(of(SHEETS.loungeCap))).toEqual([336, 120, 432, 128]);
    expect(of(SHEETS.loungeCap)).toHaveLength(6);
    for (const list of [of(SHEETS.loungeCapV), of(SHEETS.loungeCap)]) {
      for (let i = 1; i < list.length; i += 1) expect(list[i]?.frame).not.toBe(list[i - 1]?.frame);
    }
    // The caps are drawn, not collision; the block is collision whole.
    expect(HALLWAY_BLOCK_CAPS.every((f) => !f.solid)).toBe(true);
    for (const [x, y] of [
      [336, 64],
      [431, 127],
      [380, 100],
    ] as const) {
      expect(hitsWall(LOUNGE_ROOM, x, y)).toBe(true);
    }
  });

  it('keeps every inset room on the 16 px tile grid, so its floor and wall tiles hash and repeat whole', () => {
    for (const room of Object.values(ROOMS).filter((r) => ROOM_STYLES[r.key].inset)) {
      const { x, y, w, h } = room.bounds;
      expect(
        [x, y, w, h].map((n) => n % TILE),
        room.key,
      ).toEqual([0, 0, 0, 0]);
    }
  });

  it('has four windows in the lounge, one in the study and the shed, none in the hallway, the garden or the glass greenhouse', () => {
    // The lounge's north two both west of the hallway block (x 336), either side of the fireplace (x 224..256).
    expect(LOUNGE_ROOM.windows).toEqual([
      { x: 112, w: 32 },
      { x: 288, w: 32 },
      { wall: 'S', x: 392, w: 32 },
      { wall: 'S', x: 264, w: 32 },
    ]);
    // The study's between the desk (x 160..192) and the bookcase (x 256..304).
    expect(STUDY_ROOM.windows).toEqual([{ x: 208, w: 32 }]);
    // The shed's is its own Inked window on the back wall's face: 32 x 24, its top 44 px above
    // the floor line (y 64), its sill 20 px (0.94 m) above it, inside the face (y 16..64).
    expect(windowRuns(SHED_ROOM).map(({ sheet, x, y, w, h }) => [sheet.key, x, y, w, h])).toEqual([
      ['spr_shed_window', 264, 20, 32, 24],
    ]);
    expect(ROOM_STYLES.shed.window).toEqual({ sheet: SHEETS.shedWindow, top: 44 });
    expect(wallRuns(SHED_ROOM).at(-1)).toEqual(windowRuns(SHED_ROOM)[0]);
    for (const room of [HALLWAY_ROOM, GARDEN_ROOM, FRONT_GARDEN_ROOM, GREENHOUSE_ROOM]) {
      expect(room.windows).toEqual([]);
      expect(ROOM_STYLES[room.key].window).toBeUndefined();
      expect(windowRuns(room)).toEqual([]);
    }
  });

  it("draws each house window as its room's own Inked window on the face, as the shed's, after the face, inside the side caps", () => {
    for (const [room, sheet] of [
      [LOUNGE_ROOM, SHEETS.loungeWindow],
      [STUDY_ROOM, SHEETS.studyWindow],
    ] as const) {
      expect(ROOM_STYLES[room.key].window).toEqual({ sheet, top: 44 });
      const runs = windowRuns(room);
      // Each 32 x 24 on the face (y 16..64), its sill 20 px above the floor line, y 64.
      expect(runs.map(({ sheet: s, x, y, w, h }) => [s.key, x, y, w, h])).toEqual(
        room.windows.filter((w) => w.wall !== 'S').map(({ x, w }) => [sheet.key, x, 20, w, 24]),
      );
      const all = wallRuns(room);
      const lastFace = all
        .map((r) => r.sheet)
        .lastIndexOf(ROOM_STYLES[room.key].face?.sheet ?? sheet);
      for (const r of runs) {
        expect(all.findIndex((w) => w.sheet === sheet && w.x === r.x)).toBeGreaterThan(lastFace);
        expect(r.x).toBeGreaterThanOrEqual(room.bounds.x + TILE);
        expect(r.x + r.w).toBeLessThanOrEqual(room.bounds.x + room.bounds.w - TILE);
      }
    }
  });

  it("runs each room's furniture, each sheet over its rect", () => {
    const furniture = (room: Room) =>
      furnitureRuns(room).map(({ sheet, x, y, w, h }) => [sheet.key, x, y, w, h]);
    // The lounge's unsorted pieces: the kitchen's tiles (6 x 5), the hallway block's paper and its
    // caps (4 down its west edge, 6 along its south edge); its furniture is sorted.
    const lounge = furniture(LOUNGE_ROOM);
    expect(lounge).toHaveLength(30 + 1 + 4 + 6);
    expect(extent(furnitureRuns(LOUNGE_ROOM).slice(0, 30))).toEqual([336, 128, 432, 208]);
    expect(lounge.slice(0, 30).every(([key]) => key === 'spr_floor_kitchen')).toBe(true);
    expect(lounge[30]).toEqual(['spr_paper', 336, 64, 96, 64]);
    // The study's desk, bookcase and standing dressing are sorted; its rug and the hallway's runner are drawn as runs.
    expect(furniture(STUDY_ROOM)).toEqual([['spr_study_rug', 240, 104, 52, 36]]);
    expect(furniture(HALLWAY_ROOM)).toEqual([['spr_runner', 200, 184, 60, 24]]);
    for (const room of Object.values(ROOMS)) {
      for (const r of furnitureRuns(room)) {
        // A one-frame piece is its sheet's logical size; a run is whole tiles of it, a row
        // indoors, rows and columns outdoors. The lounge's hallway block is the paper over it,
        // its grain cropped to the block.
        const outdoor = room === GARDEN_ROOM || room === FRONT_GARDEN_ROOM;
        const px = sheetPxPerLogical(r.sheet);
        if (r.sheet === SHEETS.paper) {
          expect([r.x, r.y, r.w, r.h]).toEqual([336, 64, 96, 64]);
          continue;
        }
        expect((r.w * px) % r.sheet.frameWidth, `${room.key} ${r.sheet.key}`).toBe(0);
        if (outdoor) expect((r.h * px) % r.sheet.frameHeight).toBe(0);
        else expect(r.h * px).toBe(r.sheet.frameHeight);
        // Indoors, on the floor clear of the walls' bands; in the garden, over a building's solid
        // footprint; in the front garden, anywhere on its canvas (the road and roofs outside bounds).
        const f = insideWalls(room);
        const onFloor =
          r.x >= f.x && r.x + r.w <= f.x + f.w && r.y >= f.y && r.y + r.h <= f.y + f.h;
        const onSolid = room.walls.some(
          (w) => r.x >= w.x && r.x + r.w <= w.x + w.w && r.y >= w.y && r.y + r.h <= w.y + w.h,
        );
        const onCanvas =
          r.x >= 0 && r.y >= 0 && r.x + r.w <= room.width && r.y + r.h <= room.height;
        // The shed's wall shelf, the one run there, stands against the back wall, its frame's top face over the wall.
        const inBounds =
          r.x >= f.x && r.x + r.w <= f.x + f.w && r.y >= room.bounds.y && r.y + r.h <= f.y + f.h;
        const placed =
          room === GARDEN_ROOM
            ? onSolid
            : room === FRONT_GARDEN_ROOM
              ? onCanvas
              : r.sheet === SHEETS.shelf && room === SHED_ROOM
                ? inBounds
                : onFloor;
        expect(placed, `${room.key} ${r.sheet.key}`).toBe(true);
      }
    }
    // The shed's floor clutter is sorted against the player; only the shelf is a run.
    expect(furniture(SHED_ROOM)).toEqual([['spr_shelf', 268, 52, 24, 20]]);
    // The garden's thirteen buildings' pieces and four of dressing, cut into their tiles but the one-frame kitchen and shed windows (the dressing is sorted, so no run, and the shed's east window is edge-on, so none).
    expect(GARDEN_ROOM.furniture).toHaveLength(17);
    expect(furniture(GARDEN_ROOM)).toHaveLength(
      270 + 12 + 9 + 1 + 162 + 18 + 108 + 12 + 12 + 12 + 1,
    );
  });
});
