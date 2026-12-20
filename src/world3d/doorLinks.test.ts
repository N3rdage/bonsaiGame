import { describe, expect, it } from 'vitest';
import { KITCHEN_WINDOW_CX, ROOMS, SHED_WINDOW_CX } from '../world/gardenRoom';
import type { RoomKey } from '../world/shedRoom';
import { roomDetails } from './details';
import { toBabylon } from './meshes';
import { DOOR_HEIGHT, metres, roomPlan3d } from './plan';
import { portalPlanes, viewsFrom, wallCut } from './windowLinks';
import { linkedFaceCentres } from './windowLinkTable';

const roomOf = (key: RoomKey) => ROOMS[key];

describe("the study's glazed double doors and the garden's study door", () => {
  const study = viewsFrom('study', roomOf)[1];
  const garden = viewsFrom('garden', roomOf).find((v) => v.opening === 'door_garden');
  const door = ROOMS.garden.props.find((p) => p.key === 'door_study');
  const face = ROOMS.garden.furniture.find((f) => f.sheet.key === 'spr_house_face');
  if (study === undefined || garden === undefined || door === undefined || face === undefined) {
    throw new Error('the door link is missing');
  }

  it('looks from the study south onto the garden, through the door in the wall', () => {
    expect([study.room, study.neighbour, study.pieceKey]).toEqual([
      'study',
      'garden',
      'door_garden',
    ]);
    // 48 px wide at x 208..256, from the floor to the door's height, on the wall's outer (south) side.
    expect(study.portal).toMatchObject({
      x0: metres(208),
      x1: metres(256),
      z0: 0,
      z1: DOOR_HEIGHT,
    });
    expect(study.portal.y0).toBe(metres(ROOMS.study.bounds.y + ROOMS.study.bounds.h));
  });

  it("puts the garden door's centre on the study door's, floor on floor, the face's garden side on the wall's outer side", () => {
    expect(metres(door.x) + study.offset.x).toBeCloseTo(metres(232));
    expect(study.offset.z).toBe(0);
    expect(metres(face.y + face.h) + study.offset.y).toBeCloseTo(study.portal.y0);
  });

  it('looks from the garden north through the face into the study, by the inverse offset', () => {
    expect(viewsFrom('garden', roomOf)).toHaveLength(4);
    expect([garden.room, garden.neighbour, garden.opening]).toEqual([
      'garden',
      'study',
      'door_garden',
    ]);
    expect(garden.offset).toEqual({
      x: -study.offset.x,
      y: -study.offset.y,
      z: -study.offset.z,
    });
    const centre = (garden.portal.x0 + garden.portal.x1) / 2;
    expect(centre).toBeCloseTo(metres(door.x));
    expect(garden.portal).toMatchObject({ z0: 0, z1: DOOR_HEIGHT });
    expect((study.portal.x0 + study.portal.x1) / 2 + garden.offset.x).toBeCloseTo(centre);
    expect(study.portal.y0 + garden.offset.y).toBeCloseTo(garden.portal.y0);
  });

  it('is dropped while the eye is on the wrong side of the door', () => {
    const eyeAt = (y: number) => toBabylon({ x: study.portal.x0, y, z: 1.2 });
    // The study's eye must lie north of the wall's outer side, the garden's south of the face.
    expect(portalPlanes(study.portal, eyeAt(study.portal.y0 - 3))).toBeDefined();
    expect(portalPlanes(study.portal, eyeAt(study.portal.y0 + 3))).toBeUndefined();
    const gardenEye = toBabylon({ x: garden.portal.x0, y: garden.portal.y0 + 3, z: 1.2 });
    expect(portalPlanes(garden.portal, gardenEye)).toBeDefined();
    const inFace = toBabylon({ x: garden.portal.x0, y: garden.portal.y0 - 3, z: 1.2 });
    expect(portalPlanes(garden.portal, inFace)).toBeUndefined();
  });

  it('goes with the wall or the face the door is in', () => {
    expect(wallCut(['wall.5.lintel.door_garden'], study.pieceKey)).toBe(true);
    expect(wallCut(['wall.5'], study.pieceKey)).toBe(false);
    expect(wallCut([garden.pieceKey], garden.pieceKey)).toBe(true);
  });

  it('opens the house face over the door, and glazes the door leaves of both rooms', () => {
    expect(linkedFaceCentres('garden')).toEqual([KITCHEN_WINDOW_CX, SHED_WINDOW_CX, door.x]);
    const pieces = roomPlan3d(ROOMS.garden).furniture.filter(
      (b) => b.group === 'furniture.1.spr_house_face',
    );
    expect(pieces.some((b) => b.name.endsWith(`.lintel.door.${String(door.x)}`))).toBe(true);
    const gap = pieces.filter((b) => b.z0 < DOOR_HEIGHT && b.z1 > 0);
    expect(gap.some((b) => b.x0 < metres(door.x) && b.x1 > metres(door.x))).toBe(false);
    for (const room of [ROOMS.study, ROOMS.garden]) {
      const leaf = roomDetails(room, roomPlan3d(room)).find(
        (d) => d.name === (room === ROOMS.study ? 'door_garden' : 'door_study'),
      );
      expect(leaf?.parts.some((p) => p.glass === true)).toBe(true);
    }
  });

  it('cuts only the house block and the north ring wall behind the door, and the shed block at its windows (with the west fence band under its side window), each drawn as one group', () => {
    const { walls } = roomPlan3d(ROOMS.garden);
    const x = metres(door.x);
    const grouped = walls.filter((w) => w.group !== undefined);
    expect([...new Set(grouped.map((w) => w.group))].sort()).toEqual([
      'wall.0',
      'wall.2',
      'wall.4',
      'wall.5',
    ]);
    for (const w of grouped) expect(w.name.startsWith(`${String(w.group)}.`)).toBe(true);
    // Nothing of the house's walls stands in the door's gap below the lintel; the block's lintel does stay.
    for (const w of grouped.filter((w) => w.group !== 'wall.5'))
      expect(w.x0 < x && w.x1 > x && w.z0 < DOOR_HEIGHT).toBe(false);
    expect(grouped.some((w) => w.group === 'wall.4' && w.z0 > 0)).toBe(true);
    // Every other wall is whole: one piece, no group.
    for (const w of walls.filter((w) => w.group === undefined))
      expect(w.name).toMatch(/^wall\.\d$/);
  });
});
