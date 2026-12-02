import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INTERACT_RANGE, nearestInteractable } from '../world/interactables';
import { seatTargets } from './seats';
import { LOUNGE_ROOM } from '../world/loungeRoom';
import { ROOMS } from '../world/gardenRoom';
import { createPlayer, MOVE_SPEED, stepPlayer, type PlayerState } from '../world/player';
import { hitsWall, type Prop, type Rect, type Room } from '../world/shedRoom';
import { furniturePieces, type FurniturePiece } from './furniture';
import { FURNITURE_MODELS } from './furnitureModels';
import { readGlb, type Glb } from './glb';
import { BODY_HALF } from './move';
import { bodyRoom, bodyTargets } from './solids';
import { crowded, routeInput, standingSpot } from './tap';
import { PACK_MODELS, isPackKind, packGeometry, type PackModel } from './packModels';
import { metres, pixels } from './plan';

/**
 * How far a drawn model may stand outside its collision rect, metres. The body is kept a box
 * `BODY_HALF` from the rect, so a mesh poking out of it by more than this is walked into.
 */
const OVERHANG = 0.02;

const FOLDERS = {
  furniture: new URL('./furniture/', import.meta.url),
  restaurant: new URL('./restaurant/', import.meta.url),
} as const;

/** Every file of a pack model, by name. */
function glbsOf(model: PackModel): Record<string, Glb> {
  return Object.fromEntries(
    model.parts.map((part) => {
      const bytes = readFileSync(new URL(part.file, FOLDERS[model.atlas]));
      return [
        part.file,
        readGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
      ];
    }),
  );
}

interface Footprint {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

/** The plan footprint, metres, a piece's drawn model covers, set where the renderer sets it. */
function drawnFootprint(piece: FurniturePiece): Footprint {
  if (isPackKind(piece.kind)) {
    const { positions } = packGeometry(PACK_MODELS[piece.kind], glbsOf(PACK_MODELS[piece.kind]));
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y] = [piece.x + (positions[i] ?? 0), piece.y - (positions[i + 2] ?? 0)];
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
    }
    return { x0, x1, y0, y1 };
  }
  const { size, parts } = FURNITURE_MODELS[piece.kind];
  const [sx, sy] = [piece.w / size.w, piece.d / size.d];
  return {
    x0: piece.x + Math.min(...parts.map((p) => p.x0)) * sx,
    x1: piece.x + Math.max(...parts.map((p) => p.x1)) * sx,
    y0: piece.y + Math.min(...parts.map((p) => p.y0)) * sy,
    y1: piece.y + Math.max(...parts.map((p) => p.y1)) * sy,
  };
}

/** A piece's collision rect: the room's wall rect its middle stands in, or undefined for a piece the player walks over. */
function rectOf(room: Room, piece: FurniturePiece): Rect | undefined {
  const [px, py] = [pixels(piece.x), pixels(piece.y)];
  return room.walls.find(
    (r) => px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h && r.w < 400 && r.h < 400,
  );
}

/** The greenhouse's pieces hung on its glass frame, 1.35 m or more up: no body meets them, so no wall holds them. */
const HUNG = new Set(['tool_shelf', 'hanging_basket', 'thermometer']);

const SOLIDS = Object.values(ROOMS).flatMap((room) =>
  furniturePieces(room)
    .filter((piece) => !HUNG.has(piece.kind))
    .flatMap((piece) => {
      const rect = rectOf(room, piece);
      return rect === undefined ? [] : [{ room, piece, rect, name: `${room.key} ${piece.kind}` }];
    }),
);

describe('the drawn solid furniture and its collision rects', () => {
  it('finds the lounge solids this is about', () => {
    const kinds = SOLIDS.filter((s) => s.room === LOUNGE_ROOM).map((s) => s.piece.kind);
    for (const kind of ['sofa', 'armchair', 'coffee_table', 'counter', 'counter_v']) {
      expect(kinds).toContain(kind);
    }
  });

  it.each(SOLIDS)('draws the $name within its rect, give or take $OVERHANG', ({ piece, rect }) => {
    const drawn = drawnFootprint(piece);
    expect(drawn.x0).toBeGreaterThanOrEqual(metres(rect.x) - OVERHANG);
    expect(drawn.x1).toBeLessThanOrEqual(metres(rect.x + rect.w) + OVERHANG);
    expect(drawn.y0).toBeGreaterThanOrEqual(metres(rect.y) - OVERHANG);
    expect(drawn.y1).toBeLessThanOrEqual(metres(rect.y + rect.h) + OVERHANG);
  });

  /**
   * Walks a player into `rect` from the open floor off one of its sides (the middle, then along
   * it, `gap` px away) and returns where the body ends; undefined when no start is clear.
   */
  function walkInto(room: Room, rect: Rect, side: 'N' | 'S' | 'E' | 'W'): PlayerState | undefined {
    const dir = {
      N: { x: 0, y: 1 },
      S: { x: 0, y: -1 },
      W: { x: 1, y: 0 },
      E: { x: -1, y: 0 },
    }[side];
    const box = (p: { x: number; y: number }): boolean =>
      [-1, 1].some((sx) =>
        [-1, 1].some((sy) => hitsWall(room, p.x + sx * BODY_HALF, p.y + sy * BODY_HALF)),
      );
    for (const gap of [24, 16, BODY_HALF + 2]) {
      for (const along of [0.5, 0.25, 0.75, 0.1, 0.9]) {
        const start = {
          N: { x: rect.x + rect.w * along, y: rect.y - gap },
          S: { x: rect.x + rect.w * along, y: rect.y + rect.h + gap },
          W: { x: rect.x - gap, y: rect.y + rect.h * along },
          E: { x: rect.x + rect.w + gap, y: rect.y + rect.h * along },
        }[side];
        if (box(start)) continue;
        let player: PlayerState = { ...createPlayer(room), ...start };
        for (let i = 0; i < 120; i += 1) player = stepPlayer(player, dir, room, BODY_HALF);
        return player;
      }
    }
    return undefined;
  }

  it.each(SOLIDS)(
    'keeps the body out of the drawn $name from every open side',
    ({ room, piece, rect }) => {
      const drawn = drawnFootprint(piece);
      let walked = 0;
      for (const side of ['N', 'S', 'E', 'W'] as const) {
        const end = walkInto(room, rect, side);
        if (end === undefined) continue;
        walked += 1;
        const [bx, by] = [metres(end.x), metres(end.y)];
        const b = metres(BODY_HALF);
        const [ox, oy] = [
          Math.min(bx + b, drawn.x1) - Math.max(bx - b, drawn.x0),
          Math.min(by + b, drawn.y1) - Math.max(by - b, drawn.y0),
        ];
        expect(Math.min(ox, oy), `${side} side`).toBeLessThanOrEqual(OVERHANG);
      }
      expect(walked).toBeGreaterThan(0);
    },
  );

  const MODEL_PROPS = Object.values(ROOMS).flatMap((room) =>
    bodyRoom(room)
      .walls.slice(room.walls.length)
      .map((rect) => ({ room, rect, name: `${room.key} at ${String(rect.x)}` })),
  );

  it('makes the workbench, the planting table and the bicycle solid, and no other prop', () => {
    expect(MODEL_PROPS.map((s) => s.room.key)).toEqual(['shed', 'shed', 'frontGarden']);
  });

  it.each(MODEL_PROPS)('keeps the body out of the model prop in $name', ({ room, rect }) => {
    const solid = bodyRoom(room);
    let walked = 0;
    for (const side of ['N', 'S', 'E', 'W'] as const) {
      const end = walkInto(solid, rect, side);
      if (end === undefined) continue;
      walked += 1;
      const ox = Math.min(end.x + BODY_HALF, rect.x + rect.w) - Math.max(end.x - BODY_HALF, rect.x);
      const oy = Math.min(end.y + BODY_HALF, rect.y + rect.h) - Math.max(end.y - BODY_HALF, rect.y);
      expect(Math.min(ox, oy), `${side} side`).toBeLessThanOrEqual(0.001);
    }
    expect(walked).toBeGreaterThan(0);
  });

  it.each(Object.values(ROOMS).map((room) => ({ room, name: room.key })))(
    'leaves the start of the $name clear of every model prop',
    ({ room }) => {
      const { x, y } = room.playerStart;
      const crowded = bodyRoom(room)
        .walls.slice(room.walls.length)
        .some(
          (r) =>
            x + BODY_HALF > r.x &&
            x - BODY_HALF < r.x + r.w &&
            y + BODY_HALF > r.y &&
            y - BODY_HALF < r.y + r.h,
        );
      expect(crowded).toBe(false);
    },
  );
});

describe('a tap beside a solid', () => {
  const shed = bodyRoom(ROOMS.shed);
  const bench = shed.walls[shed.walls.length - 2] ?? { x: 0, y: 0, w: 0, h: 0 };
  const under = { x: bench.x + bench.w / 2, y: bench.y + bench.h + 2 };

  it('keeps a goal where the body fits', () => {
    const goal = { x: 240, y: 135 };
    expect(standingSpot(shed, goal, BODY_HALF)).toEqual(goal);
  });

  it('moves a goal against the workbench to where the body stands at its front edge', () => {
    const spot = standingSpot(shed, under, BODY_HALF);
    expect(spot.y).toBeGreaterThanOrEqual(bench.y + bench.h + BODY_HALF);
    expect(spot.y).toBeLessThan(bench.y + bench.h + BODY_HALF + 1);
    expect(Math.abs(spot.x - under.x)).toBeLessThan(1);
  });

  it('is reached by walking the route to it', () => {
    const goal = standingSpot(shed, under, BODY_HALF);
    let player: PlayerState = { ...createPlayer(shed), x: 240, y: 200 };
    for (let i = 0; i < 200; i += 1) {
      const route = routeInput(player, goal);
      if (route.arrived) break;
      player = stepPlayer(player, route.input, shed, BODY_HALF);
    }
    expect(Math.hypot(player.x - goal.x, player.y - goal.y)).toBeLessThan(0.5);
  });
});

/**
 * The cells (2 px apart) of `room` a body of `half` reaches from the player's start, as a set of
 * keys. A body is tested as a whole box against the walls (tap.ts `crowded`), so a wall thinner
 * than it (the bicycle) is not stepped through between its corners.
 */
function reachable(room: Room, half: number): Set<string> {
  const STEP = 2;
  const free = (x: number, y: number): boolean =>
    half === 0 ? !hitsWall(room, x, y) : !crowded(room, x, y, half);
  const { x: sx, y: sy } = room.playerStart;
  const seen = new Set<string>([`${String(sx)},${String(sy)}`]);
  const queue: [number, number][] = [[sx, sy]];
  while (queue.length > 0) {
    const [x, y] = queue.pop() ?? [0, 0];
    for (const [dx, dy] of [
      [STEP, 0],
      [-STEP, 0],
      [0, STEP],
      [0, -STEP],
    ] as const) {
      const key = `${String(x + dx)},${String(y + dy)}`;
      if (seen.has(key) || !free(x + dx, y + dy)) continue;
      seen.add(key);
      queue.push([x + dx, y + dy]);
    }
  }
  return seen;
}

describe('what the body can still reach', () => {
  it.each(Object.values(ROOMS).map((room) => ({ room, name: room.key })))(
    'uses every prop of the $name from somewhere the body stands that a point could',
    ({ room }) => {
      const point = [...reachable(room, 0)].map((k) => k.split(',').map(Number));
      const body = [...reachable(bodyRoom(room), BODY_HALF)].map((k) => k.split(',').map(Number));
      const near = (cells: number[][], target: Prop, half: number): boolean =>
        cells.some(([x = 0, y = 0]) => nearestInteractable({ x, y }, [target], half) !== undefined);
      const props = [...room.props, ...seatTargets(room.key, true)];
      const asBody = bodyTargets(room, props);
      props.forEach((prop, i) => {
        if (near(point, prop, 0)) {
          expect(near(body, asBody[i] ?? prop, BODY_HALF), `${room.key}/${prop.key}`).toBe(true);
        }
      });
    },
  );
});

describe('a door under the wall that stops the body', () => {
  it.each([
    { room: 'hallway', key: 'door_front' },
    { room: 'shed', key: 'door_lounge' },
  ] as const)('is in reach of the $room body across a span of x, not at one point', (at) => {
    const room = bodyRoom(ROOMS[at.room]);
    const door = ROOMS[at.room].props.find((p) => p.key === at.key);
    if (door === undefined) throw new Error(at.key);
    const inReach: number[] = [];
    for (let x = door.x - 40; x <= door.x + 40; x += 1) {
      let player: PlayerState = { ...createPlayer(room), x, y: door.y + 60 };
      for (let i = 0; i < 120; i += 1) {
        player = stepPlayer(player, { x: 0, y: -1 }, room, BODY_HALF);
      }
      if (nearestInteractable(player, ROOMS[at.room].props, BODY_HALF)?.key === at.key) {
        inReach.push(x);
      }
    }
    expect(inReach.length).toBeGreaterThanOrEqual(12);
    expect(inReach).toContain(door.x);
  });
});

/** Every model prop's solid, with the room it stands in and its prop reached from the footprint. */
const MODEL_SOLIDS = Object.values(ROOMS).flatMap((room) =>
  bodyTargets(room, room.props).flatMap((prop) =>
    prop.edge === undefined
      ? []
      : [{ room, prop, rect: prop.edge, name: `${room.key}/${prop.key}` }],
  ),
);

describe('a model prop the body walks up to', () => {
  it('finds the three model props', () => {
    expect(MODEL_SOLIDS.map((s) => s.name)).toEqual([
      'shed/workbench',
      'shed/planting_table',
      'frontGarden/shop_bicycle',
    ]);
  });

  it.each(MODEL_SOLIDS)(
    'is in reach wherever the body stops against the $name',
    ({ room, rect }) => {
      const solid = bodyRoom(room);
      const props = bodyTargets(room, room.props);
      // Every start whose straight walk in brings the body's box against the rect, 1 px apart.
      const span = (from: number, to: number): number[] => {
        const first = Math.ceil(from - BODY_HALF + 0.5);
        return Array.from(
          { length: Math.floor(to + BODY_HALF - 0.5) - first + 1 },
          (_, k) => first + k,
        );
      };
      const starts = [
        ...span(rect.x, rect.x + rect.w).flatMap((x) => [
          { x, y: rect.y - 24, dir: { x: 0, y: 1 } },
          { x, y: rect.y + rect.h + 24, dir: { x: 0, y: -1 } },
        ]),
        ...span(rect.y, rect.y + rect.h).flatMap((y) => [
          { x: rect.x - 24, y, dir: { x: 1, y: 0 } },
          { x: rect.x + rect.w + 24, y, dir: { x: -1, y: 0 } },
        ]),
      ].filter((s) => !crowded(solid, s.x, s.y, BODY_HALF));
      // The body stops within a step of a rect it walks into.
      const against = (p: PlayerState, r: Rect): boolean =>
        Math.max(
          Math.max(r.x - BODY_HALF - p.x, p.x - BODY_HALF - (r.x + r.w)),
          Math.max(r.y - BODY_HALF - p.y, p.y - BODY_HALF - (r.y + r.h)),
        ) <= MOVE_SPEED;
      let touched = 0;
      for (const start of starts) {
        let player: PlayerState = { ...createPlayer(solid), x: start.x, y: start.y };
        for (let i = 0; i < 60; i += 1) player = stepPlayer(player, start.dir, solid, BODY_HALF);
        // A walk stopped short by another wall never reached this prop.
        if (!against(player, rect)) continue;
        touched += 1;
        // Against two props at once (the gap between the shed's tables), either may be the one in reach.
        const touching = props.flatMap((p) =>
          p.edge !== undefined && against(player, p.edge) ? [p.key] : [],
        );
        const at = `from ${String(start.x)},${String(start.y)}`;
        expect(touching, at).toContain(nearestInteractable(player, props, BODY_HALF)?.key);
      }
      expect(touched).toBeGreaterThan(0);
    },
  );

  it('reaches the bicycle from a stop at its end further than a range from its middle', () => {
    const bike = MODEL_SOLIDS.find((s) => s.prop.key === 'shop_bicycle');
    if (bike === undefined) throw new Error('no bicycle');
    const { room, prop, rect } = bike;
    const solid = bodyRoom(room);
    let player: PlayerState = { ...createPlayer(solid), x: rect.x - 24, y: rect.y - 8 };
    for (let i = 0; i < 60; i += 1) player = stepPlayer(player, { x: 1, y: 0 }, solid, BODY_HALF);
    expect(player.x).toBeGreaterThan(rect.x - BODY_HALF - MOVE_SPEED);
    expect(Math.hypot(player.x - prop.x, player.y - prop.y)).toBeGreaterThan(
      INTERACT_RANGE + BODY_HALF,
    );
    expect(nearestInteractable(player, [prop], BODY_HALF)?.key).toBe(prop.key);
  });
});
