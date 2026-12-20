import { describe, expect, it } from 'vitest';
import { ROOMS } from '../world/gardenRoom';
import { BACK_WALL_FACE, FENCE_HEIGHT, LOW_FENCE_HEIGHT } from '../world/roomArt';
import { furnitureWalls, type RoomKey } from '../world/shedRoom';
import { AVATAR_SCALE } from './character';
import {
  BICYCLE_SCALE,
  FURNITURE_MODELS,
  PLANTING_TABLE_HEIGHT,
  TABLE_HEIGHT,
  WORKBENCH_HEIGHT,
} from './furnitureModels';
import { roomDetails } from './details';
import { PLAYER_HEIGHT } from './meshes';
import { viewsFrom } from './windowLinks';
import {
  ANCHOR_HEIGHT,
  DOOR_HEIGHT,
  FACE_RELIEF,
  FENCE_HEIGHT_M,
  GLASS_DEPTH,
  LOW_FENCE_HEIGHT_M,
  ROOF_OVERHANG,
  ROOF_PITCH,
  ROOF_RISE_MAX,
  ROOF_STRIP_LOW,
  WALL_HEIGHT,
  KITCHEN_WINDOW_SILL,
  WINDOW_HEAD,
  WINDOW_SILL,
  drawnRect,
  isGreenhousePiece,
  heightMetres,
  metres,
  roofOf,
  roomPlan3d,
  type Box,
} from './plan';

const KEYS = Object.keys(ROOMS) as RoomKey[];

/** A footprint, metres. */
interface Foot {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const covers = (feet: readonly Foot[], x: number, y: number): boolean =>
  feet.some((f) => x > f.x0 && x < f.x1 && y > f.y0 && y < f.y1);

/** The first cell of the grid the two sets' edges make that one covers and the other does not, or undefined. */
function firstDifference(a: readonly Foot[], b: readonly Foot[]): string | undefined {
  const all = [...a, ...b];
  const xs = [...new Set(all.flatMap((f) => [f.x0, f.x1]))].sort((p, q) => p - q);
  const ys = [...new Set(all.flatMap((f) => [f.y0, f.y1]))].sort((p, q) => p - q);
  for (let i = 0; i + 1 < xs.length; i += 1) {
    for (let j = 0; j + 1 < ys.length; j += 1) {
      const x = ((xs[i] ?? 0) + (xs[i + 1] ?? 0)) / 2;
      const y = ((ys[j] ?? 0) + (ys[j + 1] ?? 0)) / 2;
      if (covers(a, x, y) !== covers(b, x, y)) return `(${String(x)}, ${String(y)}) m`;
    }
  }
  return undefined;
}

const wallBox = (key: RoomKey, name: string): Box => {
  const found = roomPlan3d(ROOMS[key]).walls.find((w) => w.name === name);
  if (found === undefined) throw new Error(`${key} has no ${name}`);
  return found;
};

describe('roomPlan3d scale', () => {
  it('draws 32 room px to the metre, and heights at the scale rule 21.33 px to the metre', () => {
    expect(metres(32)).toBe(1);
    expect(metres(16)).toBe(0.5);
    expect(heightMetres(64)).toBe(3);
    expect(heightMetres(FENCE_HEIGHT)).toBe(FENCE_HEIGHT_M);
    expect(heightMetres(LOW_FENCE_HEIGHT)).toBeCloseTo(LOW_FENCE_HEIGHT_M, 1);
  });

  it('puts the player start in metres', () => {
    expect(roomPlan3d(ROOMS.shed).playerStart).toEqual({ x: 7.5, y: 135 / 32 });
  });
});

describe('roomPlan3d walls', () => {
  // One uncut ring wall per room, by its numbers: the 2D rect in px is in the comment.
  const cases: [RoomKey, string, Partial<Box> & { side: string }][] = [
    // (384, 48, 16, 176)
    // Up to the east window (y 3.75..4.75 m, shed frame).
    ['shed', 'wall.3.0', { x0: 12, x1: 12.5, y0: 1.5, y1: 3.75, z1: WALL_HEIGHT, side: 'E' }],
    // (512, 0, 16, 544)
    ['garden', 'wall.3', { x0: 16, x1: 16.5, y0: 0, y1: 17, z1: FENCE_HEIGHT_M, side: 'E' }],
    // (624, 96, 16, 128)
    ['frontGarden', 'wall.3', { x0: 19.5, x1: 20, y0: 3, y1: 7, z1: FENCE_HEIGHT_M, side: 'E' }],
    // (432, 48, 16, 176)
    ['lounge', 'wall.3', { x0: 13.5, x1: 14, y0: 1.5, y1: 7, z1: WALL_HEIGHT, side: 'E' }],
    // (176, 208, 128, 16)
    ['hallway', 'wall.1', { x0: 5.5, x1: 9.5, y0: 6.5, y1: 7, z1: WALL_HEIGHT, side: 'S' }],
    // (304, 48, 16, 176)
    ['study', 'wall.3', { x0: 9.5, x1: 10, y0: 1.5, y1: 7, z1: WALL_HEIGHT, side: 'E' }],
    // (320, 64, 16, 144), drawn as the glass pane at its outer edge, GLASS_DEPTH deep
    [
      'greenhouse',
      'wall.3',
      { x0: 10.5 - GLASS_DEPTH, x1: 10.5, y0: 2, y1: 6.5, z1: WALL_HEIGHT, side: 'E' },
    ],
  ];

  it.each(cases)('%s: %s is the 2D rect extruded', (key, name, expected) => {
    expect(wallBox(key, name)).toMatchObject({ z0: 0, solid: true, ...expected });
  });

  it("stands the front garden's low fence along its rows", () => {
    expect(wallBox('frontGarden', 'wall.0')).toMatchObject({ z1: LOW_FENCE_HEIGHT_M, side: 'N' });
  });

  it('gives every room a floor and walls, and marks its ring by side', () => {
    for (const key of KEYS) {
      const plan = roomPlan3d(ROOMS[key]);
      expect(plan.floor.length, key).toBeGreaterThan(0);
      expect(plan.walls.length, key).toBeGreaterThan(0);
      expect(plan.floor[0], key).toMatchObject({ name: 'floor', z1: 0 });
      for (const side of ['N', 'S', 'E', 'W']) {
        expect(
          plan.walls.some((w) => w.side === side),
          `${key} ${side}`,
        ).toBe(true);
      }
    }
  });

  it('stands the garden buildings at 2.4 m against the edge they touch', () => {
    expect(wallBox('garden', 'wall.4.0')).toMatchObject({ z1: WALL_HEIGHT, side: 'N' });
    expect(wallBox('garden', 'wall.5.back.2.window.E.216.0')).toMatchObject({
      z1: WALL_HEIGHT,
      side: 'W',
    });
  });

  it("opens the garden's building blocks through at each window another room looks through, so nothing of them stands in the pane", () => {
    const plan = roomPlan3d(ROOMS.garden);
    const boxes = [...plan.walls, ...plan.furniture];
    for (const view of viewsFrom('garden', (key) => ROOMS[key])) {
      const { x0, x1, y0, y1, z0, z1, facing } = view.portal;
      // The pane's middle, a little way behind it as the garden looks through it.
      const step = {
        N: { x: 0, y: -0.2 },
        S: { x: 0, y: 0.2 },
        E: { x: 0.2, y: 0 },
        W: { x: -0.2, y: 0 },
      }[facing];
      const at = { x: (x0 + x1) / 2 + step.x, y: (y0 + y1) / 2 + step.y, z: (z0 + z1) / 2 };
      const inside = boxes.filter(
        (b) =>
          b.x0 < at.x && at.x < b.x1 && b.y0 < at.y && at.y < b.y1 && b.z0 < at.z && at.z < b.z1,
      );
      expect(
        inside.map((b) => b.name),
        `${view.neighbour} ${view.opening}`,
      ).toEqual([]);
    }
  });

  it("hollows the garden's house and shed behind each face another room looks through, floor to head, a metre either side of each opening", () => {
    const plan = roomPlan3d(ROOMS.garden);
    const blocks = [...plan.walls, ...plan.furniture].filter((b) =>
      /^(wall\.[45]|furniture\.\d+\.spr_(house|shed)_roof)\./.test(b.name),
    );
    // The kitchen window, the study's glazed door and the shed's south window, each behind its face's 0.5 m band.
    const openings = [
      { name: 'kitchen window', x0: 9.125, x1: 10.375, y0: 0, y1: 4 },
      { name: 'study door', x0: 12.25, x1: 13.25, y0: 0, y1: 4 },
      { name: 'shed window', x0: 1.875, x1: 3.125, y0: 4.5, y1: 8.5 },
    ];
    for (const o of openings) {
      const behind = blocks.filter(
        (b) =>
          b.x0 < o.x1 + 1 &&
          b.x1 > o.x0 - 1 &&
          b.y0 < o.y1 &&
          b.y1 > o.y0 &&
          b.z0 < WINDOW_HEAD &&
          b.z1 > 0,
      );
      expect(
        behind.map((b) => b.name),
        o.name,
      ).toEqual([]);
    }
    // Over the head the block stands whole, the building's top under its roof.
    expect(blocks.find((b) => b.name === 'wall.4.back.lintel.hollow')).toMatchObject({
      x0: 0.5,
      x1: 14.5,
      y0: 0,
      y1: 4,
      z0: WINDOW_HEAD,
      z1: WALL_HEIGHT,
      group: 'wall.4',
    });
  });

  it("keeps the garden house's face and the band of its block behind it as they were, cut only at the kitchen window and the study door", () => {
    const plan = roomPlan3d(ROOMS.garden);
    const band = (prefix: string): string[] =>
      [...plan.walls, ...plan.furniture]
        .filter((b) => b.name.startsWith(prefix) && b.y0 === 4 && b.y1 === 4.5)
        .map(
          (b) =>
            `${b.name.slice(prefix.length)} ${String(b.x0)}..${String(b.x1)} z ${String(b.z0)}..${String(b.z1)}`,
        );
    expect(band('furniture.1.spr_house_face')).toEqual([
      '.0 9..9.125 z 0..2.4',
      '.sill.window.312 9.125..10.375 z 0..0.9',
      '.lintel.window.312 9.125..10.375 z 2.2..2.4',
      '.3 10.375..12.25 z 0..2.4',
      '.lintel.door.408 12.25..13.25 z 1.6..2.4',
      '.5 13.25..14.75 z 0..2.4',
    ]);
    expect(band('wall.4')).toEqual([
      '.0 0..9.125 z 0..2.4',
      '.sill.window.312 9.125..10.375 z 0..0.9',
      '.lintel.window.312 9.125..10.375 z 2.2..2.4',
      '.3 10.375..12.25 z 0..2.4',
      '.lintel.door.408 12.25..13.25 z 1.6..2.4',
      '.5 13.25..15 z 0..2.4',
    ]);
    // The greenhouse stands across the kitchen window's x further down the lawn; the window opens only the house.
    const greenhouse = [...plan.furniture, ...plan.roofs].filter((b) =>
      b.name.includes('spr_greenhouse'),
    );
    expect(greenhouse.length).toBeGreaterThan(0);
    expect(greenhouse.filter((b) => b.name.includes('window'))).toEqual([]);
    // Its ends stand whole, so neither side of the house shows the hollow.
    for (const [x0, x1] of [
      [0, 0.5],
      [14.5, 15],
    ]) {
      expect(plan.walls.filter((w) => w.group === 'wall.4' && w.x0 === x0 && w.x1 === x1)).toEqual([
        expect.objectContaining({ y0: 0, y1: 4, z0: 0, z1: WALL_HEIGHT }),
      ]);
    }
  });
});

describe('roomPlan3d openings', () => {
  it("opens the shed's south wall for the door: 1 m wide, DOOR_HEIGHT high, a lintel over it", () => {
    const plan = roomPlan3d(ROOMS.shed);
    expect(plan.openings.find((o) => o.name === 'door')).toEqual({
      name: 'door',
      kind: 'door',
      x0: 7,
      x1: 8,
      y0: 6.5,
      y1: 7,
      z0: 0,
      z1: DOOR_HEIGHT,
    });
    expect(wallBox('shed', 'wall.1.lintel.door')).toMatchObject({
      x0: 7,
      x1: 8,
      z0: DOOR_HEIGHT,
      z1: WALL_HEIGHT,
      side: 'S',
    });
    const south = plan.walls.filter((w) => w.name.startsWith('wall.1'));
    expect(south.filter((w) => w.z0 === 0).map((w) => [w.x0, w.x1])).toEqual([
      [2.5, 5],
      // Under the south window (x 5..6 m, shed frame), whose sill is above the floor.
      [5, 6],
      [6, 7],
      [8, 12.5],
    ]);
    // Nothing stands in the doorway between the floor and the lintel.
    expect(south.some((w) => w.x0 <= 7.5 && w.x1 >= 7.5 && w.z0 < DOOR_HEIGHT)).toBe(false);
  });

  it("anchors each prop at the player's hand, level with the shed's table tops", () => {
    expect(ANCHOR_HEIGHT).toBe(0.7);
    expect(ANCHOR_HEIGHT).toBeGreaterThanOrEqual(TABLE_HEIGHT);
    for (const anchor of roomPlan3d(ROOMS.shed).anchors) expect(anchor.z).toBe(ANCHOR_HEIGHT);
  });

  it("draws every room's walkable doors 1.6 m high, 1.3 times the player", () => {
    expect(DOOR_HEIGHT).toBe(1.6);
    expect(DOOR_HEIGHT / (PLAYER_HEIGHT * AVATAR_SCALE)).toBeCloseTo(1.3, 1);
    for (const key of KEYS) {
      for (const door of roomPlan3d(ROOMS[key]).openings.filter((o) => o.kind === 'door')) {
        expect(door.z1, `${key} ${door.name}`).toBeLessThanOrEqual(DOOR_HEIGHT);
      }
    }
    expect(
      roomPlan3d(ROOMS.shed)
        .openings.filter((o) => o.kind === 'door')
        .map((o) => o.z1),
    ).toEqual([DOOR_HEIGHT, DOOR_HEIGHT]);
  });

  it.each(KEYS)(
    '%s: the wall above each door meets the opening, with no gap, and reaches the wall top',
    (key) => {
      const plan = roomPlan3d(ROOMS[key]);
      const E = 1e-6;
      for (const door of plan.openings.filter((o) => o.kind === 'door')) {
        const label = `${key} ${door.name}`;
        const beside = (w: Box): boolean =>
          w.x0 <= door.x1 + E && w.x1 >= door.x0 - E && w.y0 <= door.y1 + E && w.y1 >= door.y0 - E;
        // The door's own wall: the pieces beside it that run through the opening's whole depth or width.
        const aligned = (w: Box): boolean =>
          (Math.abs(w.y0 - door.y0) < E && Math.abs(w.y1 - door.y1) < E) ||
          (Math.abs(w.x0 - door.x0) < E && Math.abs(w.x1 - door.x1) < E);
        const height = Math.max(
          ...plan.walls.filter((w) => beside(w) && aligned(w)).map((w) => w.z1),
        );
        const over = plan.walls.filter(
          (w) =>
            w.x0 < door.x1 - E && w.x1 > door.x0 + E && w.y0 < door.y1 - E && w.y1 > door.y0 + E,
        );
        // Nothing stands in the clear span below the door's head.
        expect(
          over.every((w) => w.z0 >= door.z1),
          label,
        ).toBe(true);
        if (height <= door.z1) {
          // A fence under the head: the opening is the whole of its height, with no wall over it.
          expect(over, label).toEqual([]);
          continue;
        }
        // The wall above starts at the head and reaches the wall's top, over the opening's footprint.
        expect(over, label).toHaveLength(1);
        expect(over[0], label).toMatchObject({
          x0: door.x0,
          x1: door.x1,
          y0: door.y0,
          y1: door.y1,
          z0: door.z1,
          z1: height,
        });
      }
    },
  );

  it("opens the front garden's low south wall for the front door and the gate", () => {
    const plan = roomPlan3d(ROOMS.frontGarden);
    expect(plan.openings.find((o) => o.name === 'door_house')).toMatchObject({
      x0: 12,
      x1: 13,
      y0: 6.5,
      y1: 7,
      z0: 0,
      z1: DOOR_HEIGHT,
    });
    expect(plan.openings.find((o) => o.name === 'gate')).toMatchObject({ x0: 18.5, x1: 19.5 });
    // The wall there is the 0.5 m fence, under the door's head: the pieces leave it clear, no lintel.
    expect(plan.walls.some((w) => w.name.includes('lintel'))).toBe(false);
    const south = plan.walls.filter((w) => w.name.startsWith('wall.1'));
    expect(south.some((w) => w.x0 < 12.5 && w.x1 > 12.5)).toBe(false);
  });

  it('sets every window 0.6 m to 2.2 m, but the kitchen window, which is 0.9 m to 2.2 m on both sides of the linked pair', () => {
    expect([WINDOW_SILL, WINDOW_HEAD, KITCHEN_WINDOW_SILL]).toEqual([0.6, 2.2, 0.9]);
    const sills = (key: RoomKey): number[] =>
      roomPlan3d(ROOMS[key])
        .openings.filter((o) => o.kind === 'window')
        .map((o) => o.z0);
    expect(sills('lounge')).toEqual([0.6, 0.6, 0.9, 0.6]);
    expect(sills('shed')).toEqual([0.6, 0.6, 0.6]);
    const kitchen = roomPlan3d(ROOMS.garden).furniture.find(
      (b) => b.name === 'furniture.1.spr_house_face.sill.window.312',
    );
    expect(kitchen).toMatchObject({ z0: 0, z1: KITCHEN_WINDOW_SILL });
  });

  it('cuts a window in the top wall from its sill to its head', () => {
    const plan = roomPlan3d(ROOMS.shed);
    expect(plan.openings.find((o) => o.kind === 'window')).toMatchObject({
      x0: 8.25,
      x1: 9.25,
      y0: 1.5,
      y1: 2,
      z0: WINDOW_SILL,
      z1: WINDOW_HEAD,
    });
    expect(wallBox('shed', 'wall.0.sill.window.0')).toMatchObject({ z0: 0, z1: WINDOW_SILL });
    expect(wallBox('shed', 'wall.0.lintel.window.0')).toMatchObject({
      z0: WINDOW_HEAD,
      z1: WALL_HEIGHT,
    });
  });

  it("cuts the shed's east-wall window along y, from its sill to its head", () => {
    const plan = roomPlan3d(ROOMS.shed);
    expect(plan.openings.find((o) => o.name === 'window.2')).toMatchObject({
      x0: 12,
      x1: 12.5,
      y0: 3.75,
      y1: 4.75,
      z0: WINDOW_SILL,
      z1: WINDOW_HEAD,
    });
    expect(wallBox('shed', 'wall.3.sill.window.2')).toMatchObject({ y0: 3.75, y1: 4.75 });
    expect(wallBox('shed', 'wall.3.3')).toMatchObject({ y0: 4.75, y1: 7 });
  });

  it('cuts a west-wall window along y, from its sill to its head', () => {
    const plan = roomPlan3d(ROOMS.bedroom);
    const opening = plan.openings.find((o) => o.kind === 'window');
    expect(opening).toMatchObject({
      x0: 4.5,
      x1: 5,
      y0: 4.5,
      y1: 5.5,
      z0: WINDOW_SILL,
      z1: WINDOW_HEAD,
    });
    const pieces = plan.walls.filter((w) => w.name.includes('.window.0'));
    expect(pieces.map((w) => [w.z0, w.z1]).sort()).toEqual(
      [
        [0, WINDOW_SILL],
        [WINDOW_HEAD, WALL_HEIGHT],
      ].sort(),
    );
    for (const w of pieces) expect([w.y0, w.y1]).toEqual([4.5, 5.5]);
  });

  it('cuts a door in a side wall along y, and none in a building the door stands against', () => {
    const hallway = roomPlan3d(ROOMS.hallway);
    expect(hallway.openings.find((o) => o.name === 'door_lounge')).toMatchObject({
      x0: 5.5,
      x1: 6,
      y0: 5,
      y1: 6,
    });
    const garden = roomPlan3d(ROOMS.garden);
    expect(garden.openings.map((o) => o.name)).toEqual(['gate']);
    expect(garden.anchors.map((a) => a.key)).toContain('door_study');
  });

  it('anchors every prop with its wall, in metres', () => {
    const plan = roomPlan3d(ROOMS.shed);
    expect(plan.anchors.find((a) => a.key === 'door')).toMatchObject({
      x: 7.5,
      y: 6.75,
      wall: 'S',
    });
    expect(plan.anchors.find((a) => a.key === 'workbench')).not.toHaveProperty('wall');
    expect(plan.anchors).toHaveLength(ROOMS.shed.props.length);
  });
});

describe('roomPlan3d furniture', () => {
  it('stands solid furniture at its height and keeps it solid', () => {
    const solid = roomPlan3d(ROOMS.lounge).furniture.filter((f) => f.solid);
    expect(solid.length).toBeGreaterThan(0);
    expect(solid.map((f) => f.z1)).toContain(heightMetres(20));
    expect(solid.every((f) => f.z0 === 0)).toBe(true);
  });

  it("washes the lounge's hallway mass as the room's wallpaper, 3 x 2 x 2.25 m and solid", () => {
    const mass = roomPlan3d(ROOMS.lounge).furniture.find((f) => f.name.endsWith('spr_paper'));
    expect(mass).toMatchObject({
      wash: 'wallpaper',
      x0: 10.5,
      x1: 13.5,
      y0: 2,
      y1: 4,
      z0: 0,
      z1: 2.25,
      solid: true,
    });
  });

  it('washes furniture wood unless it is a papered wall', () => {
    const wood = roomPlan3d(ROOMS.lounge).furniture.filter((f) => !f.name.endsWith('spr_paper'));
    expect(wood.some((f) => f.wash === 'wood')).toBe(true);
    expect(wood.every((f) => f.wash !== 'wallpaper')).toBe(true);
  });

  it('lays flat furniture as a slab, and the road beyond the bounds as floor', () => {
    const plan = roomPlan3d(ROOMS.frontGarden);
    expect(plan.floor.find((f) => f.wash === 'asphalt')).toMatchObject({
      x0: 0,
      x1: 20,
      y0: 0,
      y1: 3,
      z1: 0,
    });
    expect(plan.furniture.find((f) => f.wash === 'soil')).toMatchObject({ z0: 0, z1: 0.01 });
  });

  it('puts the shed clutter on its foot, not the whole frame', () => {
    // spr_shelf: (268, 52, 24, 20), 12 px tall on the bottom 8 px, against the back wall.
    const shelf = roomPlan3d(ROOMS.shed).furniture[0];
    expect(shelf).toMatchObject({ x0: 268 / 32, x1: 292 / 32, y0: 2, y1: 72 / 32, solid: false });
    expect(shelf?.z1).toBe(heightMetres(12));
  });
});

describe('roomPlan3d pieces on a building face', () => {
  it('draws no box for a wall cap or a window, which the walls and the face details stand for', () => {
    for (const key of KEYS) {
      const names = roomPlan3d(ROOMS[key]).furniture.map((b) => b.name);
      expect(names.filter((n) => /_cap(_v)?$|spr_house_window$/.test(n))).toEqual([]);
    }
  });
});

describe('roomPlan3d shed furniture props', () => {
  const standing = (key: string): Box | undefined =>
    roomPlan3d(ROOMS.shed).furniture.find((b) => b.name === `prop.${key}`);

  it.each([
    ['workbench', 56, 20, WORKBENCH_HEIGHT],
    ['planting_table', 48, 20, PLANTING_TABLE_HEIGHT],
  ] as const)(
    '%s: stands on its %i x %i px footprint, its top at the waist of the player',
    (key, w, d, height) => {
      const prop = ROOMS.shed.props.find((p) => p.key === key);
      const box = standing(key);
      expect(prop).toBeDefined();
      expect(TABLE_HEIGHT).toBe(0.65);
      // The box is as tall as the model: the tabletop and what stands on it.
      expect(box).toMatchObject({ z0: 0, z1: height, solid: false });
      expect(height).toBe(FURNITURE_MODELS[key].size.h);
      expect(height).toBeGreaterThan(TABLE_HEIGHT - 0.05);
      expect(height).toBeLessThan(TABLE_HEIGHT + 0.25);
      expect(TABLE_HEIGHT).toBeLessThan(PLAYER_HEIGHT * AVATAR_SCALE);
      expect((box?.x1 ?? 0) - (box?.x0 ?? 0)).toBeCloseTo(metres(w), 9);
      expect((box?.y1 ?? 0) - (box?.y0 ?? 0)).toBeCloseTo(metres(d), 9);
      expect(((box?.x0 ?? 0) + (box?.x1 ?? 0)) / 2).toBeCloseTo(metres(prop?.x ?? 0), 9);
      expect(((box?.y0 ?? 0) + (box?.y1 ?? 0)) / 2).toBeCloseTo(metres(prop?.y ?? 0), 9);
    },
  );

  it('stands the bicycle at 70% of its 54 x 8 px footprint and 22 px frame, about the footprint middle', () => {
    const box = roomPlan3d(ROOMS.frontGarden).furniture.find((b) => b.name === 'prop.shop_bicycle');
    expect(BICYCLE_SCALE).toBe(0.7);
    expect(box).toMatchObject({ z0: 0, solid: false, model: 'bicycle' });
    expect(box?.z1 ?? 0).toBeCloseTo(heightMetres(22) * 0.7, 9);
    expect((box?.x1 ?? 0) - (box?.x0 ?? 0)).toBeCloseTo(metres(54) * 0.7, 9);
    expect((box?.y1 ?? 0) - (box?.y0 ?? 0)).toBeCloseTo(metres(8) * 0.7, 9);
    expect(((box?.x0 ?? 0) + (box?.x1 ?? 0)) / 2).toBeCloseTo(metres(348), 9);
    expect(((box?.y0 ?? 0) + (box?.y1 ?? 0)) / 2).toBeCloseTo(metres(196), 9);
    // Its top, the handlebars, is about the player's waist, 0.72 m of their 1.21 m.
    expect(box?.z1 ?? 0).toBeLessThan(0.75);
    expect(roomPlan3d(ROOMS.shed).furniture.some((b) => b.name === 'prop.shop_kiosk')).toBe(false);
  });

  it('lays no rug on the shed floor', () => {
    expect(roomPlan3d(ROOMS.shed).furniture.filter((b) => b.name.includes('rug'))).toEqual([]);
  });
});

describe('roomPlan3d building faces', () => {
  it('draws the front garden faces WALL_HEIGHT tall over the south band', () => {
    const pieces = roomPlan3d(ROOMS.frontGarden).furniture.filter((b) => b.name.includes('_face'));
    // The house's is in pieces round its linked windows, one face by `group`.
    const faces = Map.groupBy(pieces, (b) => b.group ?? b.name);
    expect(faces.size).toBe(2);
    for (const parts of faces.values()) {
      expect(Math.max(...parts.map((b) => b.z1))).toBe(WALL_HEIGHT);
      for (const part of parts) {
        expect(part).toMatchObject({ wash: 'render', solid: false });
        expect(part.y1 - part.y0).toBe(0.5);
      }
    }
  });
});

describe('roomPlan3d collision', () => {
  it.each(KEYS)('%s: the solid footprints and the door openings are the 2D collision', (key) => {
    const room = ROOMS[key];
    const plan = roomPlan3d(room);
    // A ring wall is drawn as deep as the room draws it (the greenhouse's glass is a pane at the
    // band's outer edge); room.walls, which the player collides with, keep the whole band.
    const collision: Foot[] = [
      ...room.walls.map((r) => drawnRect(room, r)),
      ...furnitureWalls(room.furniture),
    ].map((r) => ({
      x0: metres(r.x),
      x1: metres(r.x + r.w),
      y0: metres(r.y),
      y1: metres(r.y + r.h),
    }));
    const solid = [...plan.walls, ...plan.furniture].filter((b) => b.solid);
    const doors = plan.openings.filter((o) => o.kind === 'door');
    // A door is a prop to interact with, not a gap to walk through: the 2D wall is solid across it,
    // so the wall's pieces and the door's own opening together are the collision, no more and no less.
    expect(firstDifference([...solid, ...doors], collision)).toBeUndefined();
    // And every opening lies inside that collision: no door or window is walkable.
    expect(firstDifference([...plan.openings, ...collision], collision)).toBeUndefined();
  });
});

describe('roomPlan3d roofs', () => {
  const garden = roomPlan3d(ROOMS.garden);
  const eaves = heightMetres(BACK_WALL_FACE);
  /** The room's roof run by sheet key, in metres. */
  const run = (key: RoomKey, sheet: string): Foot => {
    const r = ROOMS[key].furniture.find((f) => f.sheet.key === sheet);
    if (r === undefined) throw new Error(sheet);
    return { x0: metres(r.x), x1: metres(r.x + r.w), y0: metres(r.y), y1: metres(r.y + r.h) };
  };
  const roofOver = (sheet: string, plan = garden) => {
    const roof = plan.roofs.find((r) => r.name.endsWith(sheet));
    if (roof === undefined) throw new Error(sheet);
    return roof;
  };

  it.each([
    ['spr_house_roof', 'tile'],
    ['spr_shed_roof', 'tile'],
    ['spr_greenhouse_roof', 'paint'],
  ] as const)('%s: a gable on its walls, ridge along its longer axis', (sheet, wash) => {
    const foot = run('garden', sheet);
    const roof = roofOver(sheet);
    expect(roof.wash).toBe(wash);
    expect(roof.form).toEqual({ kind: 'gable', axis: 'x' });
    expect(roof.low).toBeCloseTo(eaves);
    expect(roof.x0).toBeCloseTo(foot.x0 - ROOF_OVERHANG);
    expect(roof.x1).toBeCloseTo(foot.x1 + ROOF_OVERHANG);
    expect(roof.y0).toBeCloseTo(foot.y0 - ROOF_OVERHANG);
    expect(roof.y1).toBeCloseTo(foot.y1 + ROOF_OVERHANG);
    const half = (roof.y1 - roof.y0) / 2;
    expect(roof.high - roof.low).toBeCloseTo(Math.min(ROOF_RISE_MAX, half * Math.tan(ROOF_PITCH)));
    // The box under the roof still stands at the eaves.
    expect(garden.furniture.find((b) => b.name.includes(sheet))?.z1).toBeCloseTo(eaves);
  });

  it('caps the rise of a deep footprint, the house and the greenhouse alike', () => {
    for (const sheet of ['spr_house_roof', 'spr_greenhouse_roof']) {
      const roof = roofOver(sheet);
      expect(roof.high - roof.low, sheet).toBeCloseTo(ROOF_RISE_MAX);
    }
  });

  it('runs the ridge of a footprint longer north-south along y', () => {
    const box: Box = {
      name: 'b',
      wash: 'tile',
      x0: 0,
      x1: 2,
      y0: 0,
      y1: 6,
      z0: 0,
      z1: eaves,
      solid: false,
    };
    const roof = roofOf('r', box, false);
    expect(roof.form).toEqual({ kind: 'gable', axis: 'y' });
    expect(roof.high - roof.low).toBeCloseTo((1 + ROOF_OVERHANG) * Math.tan(ROOF_PITCH));
  });

  it("falls the front garden's roof strip from the face's top to a low south edge", () => {
    const front = roomPlan3d(ROOMS.frontGarden);
    const foot = run('frontGarden', 'spr_house_roof');
    const roof = roofOver('spr_house_roof', front);
    expect(front.roofs).toHaveLength(1);
    expect(roof.form).toEqual({ kind: 'slope', high: 'N' });
    expect(roof.high).toBeCloseTo(eaves);
    expect(roof.low).toBe(ROOF_STRIP_LOW);
    expect(roof).toMatchObject(foot);
    // No slab is left where the strip lies.
    expect(front.furniture.some((b) => b.name.endsWith('spr_house_roof'))).toBe(false);
  });
});

describe('the garden greenhouse', () => {
  it('names its pieces in the garden plan and no others', () => {
    const plan = roomPlan3d(ROOMS.garden);
    const names = [...plan.walls, ...plan.furniture, ...plan.roofs].map((p) => p.name);
    const glass = names.filter(isGreenhousePiece);
    expect(glass.some((n) => n.startsWith('roof.'))).toBe(true);
    expect(glass.some((n) => n.endsWith('spr_greenhouse_face'))).toBe(true);
    expect(glass.every((n) => n.includes('spr_greenhouse_'))).toBe(true);
    expect(names.filter((n) => n.includes('spr_greenhouse_') && !glass.includes(n))).toEqual([]);
  });

  it('leaves the house, the shed and the fences alone', () => {
    for (const name of ['furniture.0.spr_house_face', 'roof.4.spr_shed_roof', 'wall.3']) {
      expect(isGreenhousePiece(name)).toBe(false);
    }
  });

  it('has a south face a glass pane deep, on the footprint edge, which the garden door is set in', () => {
    const plan = roomPlan3d(ROOMS.garden);
    const face = plan.furniture.filter((b) => b.name.includes('spr_greenhouse_face'));
    expect(face.length).toBeGreaterThan(0);
    for (const part of face) {
      expect(part.y1 - part.y0).toBeCloseTo(GLASS_DEPTH);
      expect(part.y1).toBeCloseTo(14.5);
    }
  });

  it('sets its door a pane deep with the relief either side, not a band', () => {
    const door = roomDetails(ROOMS.garden, roomPlan3d(ROOMS.garden)).find(
      (d) => d.name === 'door_greenhouse',
    );
    expect(door?.parts.length).toBeGreaterThan(0);
    for (const part of door?.parts ?? []) {
      expect(part.y1 - part.y0).toBeLessThanOrEqual(GLASS_DEPTH + 2 * FACE_RELIEF + 1e-9);
    }
  });

  it('keeps the shed face a band deep', () => {
    const plan = roomPlan3d(ROOMS.garden);
    const shed = plan.furniture.filter((b) => b.name.includes('spr_shed_face'));
    expect(shed.length).toBeGreaterThan(0);
    for (const part of shed) expect(part.y1 - part.y0).toBeCloseTo(0.5);
  });
});
