import { describe, expect, it } from 'vitest';
import { LANDING_MARGIN, PLAYER_HALF, landing, wallDoor, type WallDoor } from './doors';
import { PLAYER_FEET, SHEETS, sheetPxPerLogical } from './assets';
import { GARDEN_ROOM, GREENHOUSE, HOUSE, ROOMS, SHED } from './gardenRoom';
import { GREENHOUSE_ROOM } from './greenhouseRoom';
import { HALLWAY_ROOM } from './hallwayRoom';
import { HALLWAY_BLOCK, LOUNGE_ROOM } from './loungeRoom';
import { DOOR_SLACK, INTERACT_RANGE, nearestInteractable } from './interactables';
import type { Facing } from './player';
import { SHED_ROOM, hitsWall, type Rect, type Room, type Wall } from './shedRoom';
import { STUDY_ROOM } from './studyRoom';
import { START_ROOM } from '../sim/state';

const INWARD: Record<Wall, Facing> = { N: 'down', S: 'up', E: 'left', W: 'right' };

/** The player sprite's drawn width, logical px. */
const SPRITE_W = SHEETS.player.frameWidth / sheetPxPerLogical(SHEETS.player);

const doors = Object.values(ROOMS).flatMap((room) =>
  room.props.flatMap((p) => (p.target ? [{ room, door: wallDoor(room, p.key) }] : [])),
);

/** True if the point lies inside or on the edge of `r`. */
const touches = (r: Rect, x: number, y: number): boolean =>
  x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** True if the landing is on the room's side of the door's wall. */
function inward(door: WallDoor, at: { x: number; y: number }): boolean {
  if (door.wall === 'N') return at.y > door.y;
  if (door.wall === 'S') return at.y < door.y;
  if (door.wall === 'E') return at.x < door.x;
  return at.x > door.x;
}

describe('doors', () => {
  it("sets the player down out of the door's reach, for a point and for the 3D body", () => {
    expect(DOOR_SLACK).toBeLessThan(LANDING_MARGIN);
    for (const { room, door } of doors) {
      const at = landing(room, door);
      expect(nearestInteractable(at, [door]), `${room.key}.${door.key}`).toBeUndefined();
      expect(nearestInteractable(at, [door], 50), `${room.key}.${door.key}`).toBeUndefined();
    }
  });

  it('gives every door a wall and a target door in the target room that leads back', () => {
    expect(doors).toHaveLength(18);
    for (const { room, door } of doors) {
      const name = `${room.key}.${door.key}`;
      const target = door.target;
      if (!target) throw new Error(`${name} has no target`);
      const to: Room | undefined = ROOMS[target.room];
      expect(to, name).toBeDefined();
      const far = wallDoor(to, target.door);
      expect(far.target, name).toEqual({ room: room.key, door: door.key });
    }
  });

  it('lands inside bounds, on the inner side of the far door, clear of every wall, facing in', () => {
    for (const { room, door } of doors) {
      const name = `${room.key}.${door.key}`;
      const at = landing(room, door);
      const b = room.bounds;
      expect(at.x > b.x && at.x < b.x + b.w && at.y > b.y && at.y < b.y + b.h, name).toBe(true);
      expect(inward(door, at), name).toBe(true);
      // The player's footprint, x ± half the sprite's width and y ± PLAYER_FEET, overlaps no wall.
      // (The head, rising above y - PLAYER_FEET, may draw over a north wall's face, as a figure in
      // front of a wall does in the three-quarter view.)
      // `landing` itself clears PLAYER_HALF (12) on every side; this box is the drawn figure's
      // footprint, narrower in x: it checks what is seen, not the landing's margin.
      for (const w of room.walls) {
        const grown = {
          x: w.x - SPRITE_W / 2,
          y: w.y - PLAYER_FEET,
          w: w.w + SPRITE_W,
          h: w.h + 2 * PLAYER_FEET,
        };
        expect(touches(grown, at.x, at.y), `${name} ${JSON.stringify(w)}`).toBe(false);
      }
      expect(Math.hypot(door.x - at.x, door.y - at.y), name).toBeGreaterThan(INTERACT_RANGE);
      expect(at.facing, name).toBe(INWARD[door.wall]);
    }
  });

  it('assigns each door the wall its prop sits in', () => {
    expect(doors.map(({ room, door }) => `${room.key}.${door.key}:${door.wall}`)).toEqual([
      'shed.door:S',
      'shed.door_lounge:N',
      'garden.door:N',
      'garden.door_study:N',
      'garden.door_greenhouse:N',
      'garden.gate:N',
      'frontGarden.door_house:S',
      'frontGarden.gate:S',
      'lounge.door:S',
      'lounge.door_hallway:E',
      'lounge.door_bedroom:W',
      'hallway.door_lounge:W',
      'hallway.door_front:N',
      'hallway.door_study:E',
      'study.door_hallway:W',
      'study.door_garden:S',
      'bedroom.door_lounge:E',
      'greenhouse.door_garden:S',
    ]);
  });

  it('pins the derived landing beside one door in each wall', () => {
    expect([PLAYER_HALF, LANDING_MARGIN, INTERACT_RANGE]).toEqual([12, 6, 20]);
    // N: the shed's lounge door (240, 56); its band's inner edge is 8 px below its centre.
    expect(landing(SHED_ROOM, wallDoor(SHED_ROOM, 'door_lounge'))).toEqual({
      x: 240,
      y: 82,
      facing: 'down',
    });
    // S: the greenhouse's door (240, 200).
    expect(landing(GREENHOUSE_ROOM, wallDoor(GREENHOUSE_ROOM, 'door_garden'))).toEqual({
      x: 240,
      y: 174,
      facing: 'up',
    });
    // S, 48 wide: the study's glass doors (232, 216).
    expect(landing(STUDY_ROOM, wallDoor(STUDY_ROOM, 'door_garden'))).toEqual({
      x: 232,
      y: 190,
      facing: 'up',
    });
    // E: the hallway's study door (296, 176).
    expect(landing(HALLWAY_ROOM, wallDoor(HALLWAY_ROOM, 'door_study'))).toEqual({
      x: 270,
      y: 176,
      facing: 'left',
    });
    // W: the hallway's lounge door (184, 176).
    expect(landing(HALLWAY_ROOM, wallDoor(HALLWAY_ROOM, 'door_lounge'))).toEqual({
      x: 210,
      y: 176,
      facing: 'right',
    });
  });

  it("steps the lounge's hallway door out from the hallway block's west face, not the ring's east band", () => {
    // Plan B3 row 4: the door (344, 96) is held by the block (x 336..432, y 64..128), the only solid
    // holding its centre, so it lands 26 px west of it on the floor, clear of the block, facing it.
    const d = wallDoor(LOUNGE_ROOM, 'door_hallway');
    expect([d.x, d.y, d.wall]).toEqual([344, 96, 'E']);
    expect(touches(HALLWAY_BLOCK, d.x, d.y)).toBe(true);
    expect(d.x - HALLWAY_BLOCK.x).toBe(8);
    const at = landing(LOUNGE_ROOM, d);
    expect(at).toEqual({ x: 318, y: 96, facing: 'left' });
    expect(at.x + PLAYER_HALF).toBeLessThan(HALLWAY_BLOCK.x);
  });

  it("steps a door in a building's face inside the garden out from that face, not the fence ring", () => {
    // Each face is one band deep, so the landing is 26 px below the door's centre as in a ring band.
    for (const [key, x, y, face] of [
      ['door', 144, 280, SHED],
      ['door_study', 408, 136, HOUSE],
      ['door_greenhouse', 400, 440, GREENHOUSE],
    ] as const) {
      const d = wallDoor(GARDEN_ROOM, key);
      expect([d.x, d.y, d.wall], key).toEqual([x, y, 'N']);
      expect(touches(face, d.x, d.y), key).toBe(true);
      expect(face.y + face.h - d.y, key).toBe(8);
      expect(landing(GARDEN_ROOM, d), key).toEqual({ x, y: y + 26, facing: 'down' });
    }
  });

  it('measures from the innermost solid holding the door, and from the ring where none does', () => {
    const base = { label: 'Door', prompt: 'Go', w: 16, h: 16 } as const;
    const room: Room = {
      ...SHED_ROOM,
      walls: [...SHED_ROOM.walls, { x: 200, y: 48, w: 32, h: 40 }],
      furniture: [{ sheet: SHEETS.desk, x: 280, y: 100, w: 32, h: 16, solid: true }],
    };
    // In the top band and a deeper wall overlapping it: stepped from the deeper one's edge, y 88.
    const deep: WallDoor = { ...base, key: 'a', x: 216, y: 56, wall: 'N' };
    expect(landing(room, deep)).toEqual({
      x: 216,
      y: 56 + 32 + PLAYER_HALF + LANDING_MARGIN,
      facing: 'down',
    });
    // In a solid piece of furniture's front edge, facing up into the room from its top (y 100).
    const desk: WallDoor = { ...base, key: 'b', x: 296, y: 108, wall: 'S' };
    expect(landing(room, desk)).toEqual({ x: 296, y: 82, facing: 'up' });
    // Held by no solid (outside the ring): the ring band's inner edge on its side, x 96 for W.
    const gap: WallDoor = { ...base, key: 'c', x: 70, y: 150, wall: 'W' };
    expect(landing(room, gap)).toEqual({
      x: 70 + 26 + PLAYER_HALF + LANDING_MARGIN,
      y: 150,
      facing: 'right',
    });
  });

  it('refuses a key that is not a door in a wall', () => {
    expect(() => wallDoor(SHED_ROOM, 'workbench')).toThrow('shed has no door workbench');
  });

  it("leads the back garden's gate, in the passage's north fence, to the front garden's", () => {
    const gate = wallDoor(GARDEN_ROOM, 'gate');
    expect([gate.label, gate.prompt, gate.x, gate.y, gate.w, gate.h, gate.wall]).toEqual([
      'Gate',
      'To Front Garden',
      496,
      8,
      16,
      16,
      'N',
    ]);
    expect([gate.target, gate.sheet]).toEqual([{ room: 'frontGarden', door: 'gate' }, SHEETS.gate]);
  });

  it('lands each way through the front door and the side gate (plan B3 rows 6, 10, 11, 12)', () => {
    const front = ROOMS.frontGarden;
    // Row 6, the hallway's front door (240, 136) in its top band: into the front garden just
    // inside its south edge, 26 px above its door to the hallway (400, 216), facing up.
    expect(landing(front, wallDoor(front, 'door_house'))).toEqual({
      x: 400,
      y: 190,
      facing: 'up',
    });
    // Row 10, the front garden's door to the hallway: into the hallway just below its front door, facing down.
    expect(landing(HALLWAY_ROOM, wallDoor(HALLWAY_ROOM, 'door_front'))).toEqual({
      x: 240,
      y: 162,
      facing: 'down',
    });
    // Row 11, the front garden's gate (608, 216): into the passage just below its gate (496, 8), facing down.
    expect(landing(GARDEN_ROOM, wallDoor(GARDEN_ROOM, 'gate'))).toEqual({
      x: 496,
      y: 34,
      facing: 'down',
    });
    // Row 12, the back garden's gate: into the front garden just above its gate, facing up.
    expect(landing(front, wallDoor(front, 'gate'))).toEqual({ x: 608, y: 190, facing: 'up' });
  });
});

describe('the lounge', () => {
  it('keeps both doors and their landings in place, on open floor inside its outline', () => {
    expect(LOUNGE_ROOM.bounds).toEqual({ x: 80, y: 48, w: 368, h: 176 });
    const toShed = wallDoor(LOUNGE_ROOM, 'door');
    const toHallway = wallDoor(LOUNGE_ROOM, 'door_hallway');
    expect([toShed.x, toShed.y, toShed.wall]).toEqual([240, 216, 'S']);
    expect([toHallway.x, toHallway.y, toHallway.wall]).toEqual([344, 96, 'E']);
    const landings = [landing(LOUNGE_ROOM, toShed), landing(LOUNGE_ROOM, toHallway)];
    expect(landings).toEqual([
      { x: 240, y: 190, facing: 'up' },
      { x: 318, y: 96, facing: 'left' },
    ]);
    for (const at of [LOUNGE_ROOM.playerStart, ...landings]) {
      for (const dx of [-PLAYER_HALF, PLAYER_HALF]) {
        for (const dy of [-PLAYER_HALF, PLAYER_HALF]) {
          expect(
            hitsWall(LOUNGE_ROOM, at.x + dx, at.y + dy),
            `${String(at.x)},${String(at.y)}`,
          ).toBe(false);
        }
      }
    }
  });
});

describe('the saved room', () => {
  it('is the shed in a new game and in every save from before version 8', () => {
    expect(START_ROOM).toBe(SHED_ROOM.key);
  });
});
