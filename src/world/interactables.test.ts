import { describe, expect, it } from 'vitest';
import { FRONT_GARDEN_ROOM, SHOP_VEHICLE_KEY } from './frontGardenRoom';
import { DOOR_SLACK, INTERACT_RANGE, nearestInteractable, promptFor } from './interactables';
import { LOUNGE_ROOM } from './loungeRoom';
import { SHED_ROOM, type Prop } from './shedRoom';

function prop(key: string): Prop {
  const p = SHED_ROOM.props.find((q) => q.key === key);
  if (!p) throw new Error(key);
  return p;
}

describe('interactables', () => {
  it('ports interact_range 40 prototype px as 20 logical px', () => {
    expect(INTERACT_RANGE).toBe(20);
  });

  it('finds a prop at the range and not beyond it', () => {
    const bench = prop('workbench');
    expect(nearestInteractable({ x: bench.x, y: bench.y + 20 }, SHED_ROOM.props)?.key).toBe(
      'workbench',
    );
    expect(nearestInteractable({ x: bench.x, y: bench.y + 20.5 }, SHED_ROOM.props)).toBeUndefined();
  });

  it('finds nothing at the player start', () => {
    expect(nearestInteractable(SHED_ROOM.playerStart, SHED_ROOM.props)).toBeUndefined();
  });

  it('picks the nearest when two props are in range', () => {
    // Workbench (124, 74) and planting table (180, 74) are 56 apart: each reaches 20 px from its middle.
    const y = prop('workbench').y;
    expect(nearestInteractable({ x: 140, y }, SHED_ROOM.props)?.key).toBe('workbench');
    expect(nearestInteractable({ x: 164, y }, SHED_ROOM.props)?.key).toBe('planting_table');
    expect(nearestInteractable({ x: 152, y }, SHED_ROOM.props)).toBeUndefined();
  });

  it("prompts with the prototype objects' prompt strings", () => {
    expect(SHED_ROOM.props.map((p) => [p.key, promptFor(p)])).toEqual([
      ['workbench', 'E: Make Pot'],
      ['planting_table', 'E: Plant Cutting'],
      ['door', 'E: To Garden'],
      ['door_lounge', 'E: To Lounge'],
    ]);
    expect(FRONT_GARDEN_ROOM.props.map((p) => [p.key, promptFor(p)])).toContainEqual([
      SHOP_VEHICLE_KEY,
      'E: Go to the shop',
    ]);
    expect(LOUNGE_ROOM.props.map(promptFor).slice(0, 2)).toEqual([
      'E: Use Mantel',
      'E: Use Pedestal',
    ]);
  });
});

describe('nearestInteractable with a body', () => {
  const prop = { key: 'p', prompt: 'Use', x: 100, y: 100 };
  const door = { ...prop, key: 'd', wall: 'N' as const };

  it('adds the slack to a prop range, and to a door range up to DOOR_SLACK', () => {
    const player = { x: 100, y: 100 + INTERACT_RANGE + 5 };
    expect(nearestInteractable(player, [prop])).toBeUndefined();
    expect(nearestInteractable(player, [prop], 10)).toBe(prop);
    expect(nearestInteractable(player, [door], 10)).toBeUndefined();
    const atDoorSlack = { x: 100, y: 100 + INTERACT_RANGE + DOOR_SLACK };
    expect(nearestInteractable(atDoorSlack, [door])).toBeUndefined();
    expect(nearestInteractable(atDoorSlack, [door], 10)).toBe(door);
    expect(nearestInteractable(atDoorSlack, [door], 1)).toBeUndefined();
  });

  it('picks the nearer of a door and a prop, both in the body-extended range', () => {
    const player = { x: 100, y: 124 };
    const nearDoor = { ...door, y: 108 };
    const farProp = { ...prop, key: 'far', y: 100 };
    expect(nearestInteractable(player, [nearDoor, farProp], 10)).toBe(nearDoor);
    expect(nearestInteractable(player, [farProp, { ...nearDoor, y: 104 }], 10)?.key).toBe('d');
    expect(nearestInteractable(player, [{ ...nearDoor, y: 99 }, farProp], 10)).toBe(farProp);
  });
});
