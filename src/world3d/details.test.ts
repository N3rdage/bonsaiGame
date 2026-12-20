import { describe, expect, it } from 'vitest';
import { ROOMS } from '../world/gardenRoom';
import { AVATAR_SCALE, CHARACTER_HEIGHT } from './character';
import {
  countDetails,
  plantHeight,
  PLAYER_ART_PX,
  roomDetails,
  SOURCE_PLANT_ART_PX,
  type Detail,
} from './details';
import { GREENHOUSE_DOOR_KEY } from './glazingBars';
import {
  DOOR_HEIGHT,
  DOOR_WIDTH,
  FACE_RELIEF,
  type Box,
  KITCHEN_WINDOW_SILL,
  WINDOW_HEAD,
  WINDOW_SILL,
  heightMetres,
  isGlazedDoor,
  LOW_FENCE_HEIGHT_M,
  roomPlan3d,
} from './plan';

const detailsOf = (key: keyof typeof ROOMS): Detail[] =>
  roomDetails(ROOMS[key], roomPlan3d(ROOMS[key]));

const extent = (d: Detail): { x0: number; x1: number; y0: number; y1: number; z1: number } => ({
  x0: Math.min(...d.parts.map((p) => p.x0)),
  x1: Math.max(...d.parts.map((p) => p.x1)),
  y0: Math.min(...d.parts.map((p) => p.y0)),
  y1: Math.max(...d.parts.map((p) => p.y1)),
  z1: Math.max(...d.parts.map((p) => p.z1)),
});

describe('roomDetails', () => {
  it('gives the shed its two doors and its three windows, each hung from a wall piece', () => {
    const details = detailsOf('shed');
    expect(countDetails(details)).toEqual({ door: 2, window: 3 });
    const plan = roomPlan3d(ROOMS.shed);
    for (const detail of details) {
      expect(plan.walls.map((w) => w.name)).toContain(detail.host);
    }
  });

  it("fills the shed door's opening with a frame and a leaf, DOOR_HEIGHT high", () => {
    const door = detailsOf('shed').find((d) => d.name === 'door');
    const opening = roomPlan3d(ROOMS.shed).openings.find((o) => o.name === 'door');
    expect(door?.host).toMatch(/\.lintel\.door$/);
    expect(door?.parts.map((p) => p.wash)).toEqual(['wood', 'wood', 'wood', 'floor']);
    expect(door && extent(door)).toEqual({
      x0: opening?.x0,
      x1: opening?.x1,
      y0: opening?.y0,
      y1: opening?.y1,
      z1: DOOR_HEIGHT,
    });
  });

  it("sets the shed window's glass between its sill and head in a frame", () => {
    const window = detailsOf('shed').find((d) => d.kind === 'window');
    const opening = roomPlan3d(ROOMS.shed).openings.find((o) => o.kind === 'window');
    expect(window?.host).toMatch(/\.lintel\.window\.0$/);
    const glass = window?.parts.filter((p) => p.wash === 'studyPaper') ?? [];
    expect(glass).toHaveLength(1);
    expect(glass[0]?.z0).toBeGreaterThan(opening?.z0 ?? 1);
    expect(glass[0]?.z1).toBeLessThan(opening?.z1 ?? 0);
    expect(window?.parts.filter((p) => p.wash === 'paint').length).toBeGreaterThanOrEqual(4);
  });

  it("puts a box hedge on each of the front garden's beds, on the bed's footprint", () => {
    const hedges = detailsOf('frontGarden').filter((d) => d.kind === 'hedge');
    expect(hedges).toHaveLength(2);
    const first = hedges[0];
    expect(first && extent(first)).toMatchObject({
      x0: 4 + 0.04,
      x1: 11.5 - 0.04,
      y0: 3.5 + 0.04,
      y1: 4 - 0.04,
      z1: 0.25,
    });
  });

  it('keeps the hedges low enough to step over, as the plan lets the player walk over the beds', () => {
    const plan = roomPlan3d(ROOMS.frontGarden);
    const beds = plan.floor.concat(plan.furniture).filter((b) => b.name.endsWith('.spr_bed'));
    expect(beds.length).toBeGreaterThan(0);
    expect(beds.every((b) => !b.solid)).toBe(true);
    for (const hedge of detailsOf('frontGarden').filter((d) => d.kind === 'hedge')) {
      expect(extent(hedge).z1).toBeLessThanOrEqual(0.3);
    }
  });

  it("sizes a fence's door to its fence, and keeps a building's door full height", () => {
    for (const key of ['garden', 'frontGarden'] as const) {
      const plan = roomPlan3d(ROOMS[key]);
      const gates = detailsOf(key).filter(
        (d) =>
          d.kind === 'door' &&
          plan.openings.some((o) => o.name === d.name) &&
          plan.walls.some((w) => w.name === d.host),
      );
      expect(gates.length).toBeGreaterThan(0);
      for (const gate of gates) {
        const host = plan.walls.find((w) => w.name === gate.host);
        const opening = plan.openings.find((o) => o.name === gate.name);
        expect(host?.z1).toBeLessThan(opening?.z1 ?? 0);
        expect(extent(gate).z1).toBe(host?.z1);
      }
    }
    const shed = detailsOf('shed').find((d) => d.name === 'door');
    expect(shed && extent(shed).z1).toBe(DOOR_HEIGHT);
  });

  it("stands a shrub on each of the garden's source plants", () => {
    const plantings = detailsOf('garden').filter((d) => d.kind === 'planting');
    expect(plantings.map((d) => d.name)).toEqual(['source_juniper', 'source_maple', 'source_pine']);
    expect(plantings[0]?.host).toBeUndefined();
    expect(countDetails(detailsOf('garden'))).toEqual({ door: 4, window: 3, planting: 3 });
  });

  it("gives each garden source plant its species' tiers, its widest the prop's 0.75 m footprint", () => {
    const plants = ROOMS.garden.props.filter((p) => p.speciesKey !== undefined);
    expect(plants.map((p) => p.w)).toEqual([24, 24, 24]);
    const washes = { juniper: 'foliage', maple: 'mapleSummer', pine: 'pineSummer' };
    const tiers = { juniper: 3, maple: 3, pine: 4 };
    for (const prop of plants) {
      const key = prop.speciesKey ?? 'juniper';
      const planting = detailsOf('garden').find((d) => d.name === prop.key);
      const crown = planting?.parts.filter((p) => p.wash === washes[key]) ?? [];
      expect(crown).toHaveLength(tiers[key]);
      expect(Math.max(...crown.map((p) => p.x1 - p.x0))).toBeCloseTo(0.75, 9);
      expect(Math.max(...crown.map((p) => p.y1 - p.y0))).toBeCloseTo(0.75, 9);
      expect(Math.min(...crown.map((p) => p.x0))).toBeCloseTo(prop.x / 32 - 0.375, 9);
    }
  });

  it('stands each source plant as tall beside the 3D player as its 2D sprite is beside the 2D player', () => {
    for (const prop of ROOMS.garden.props) {
      if (prop.speciesKey === undefined) continue;
      const planting = detailsOf('garden').find((d) => d.name === prop.key);
      const top = Math.max(...(planting?.parts ?? []).map((p) => p.z1));
      const ratio2d = SOURCE_PLANT_ART_PX[prop.speciesKey] / PLAYER_ART_PX;
      expect(top / CHARACTER_HEIGHT / ratio2d).toBeGreaterThan(0.9);
      expect(top / CHARACTER_HEIGHT / ratio2d).toBeLessThan(1.1);
    }
  });

  it('sizes each source plant from the full-size figure, so the avatar scale does not shrink it', () => {
    for (const species of Object.keys(
      SOURCE_PLANT_ART_PX,
    ) as (keyof typeof SOURCE_PLANT_ART_PX)[]) {
      expect(plantHeight(species)).toBeCloseTo(
        (SOURCE_PLANT_ART_PX[species] / PLAYER_ART_PX) * CHARACTER_HEIGHT,
        9,
      );
      expect(plantHeight(species)).toBeGreaterThanOrEqual(CHARACTER_HEIGHT * AVATAR_SCALE * 0.9);
    }
  });

  it("hangs each garden door that has no opening on its building's face, recessed in a frame", () => {
    const room = ROOMS.garden;
    const plan = roomPlan3d(room);
    const faceDoors = room.props.filter(
      (p) => p.wall !== undefined && !plan.openings.some((o) => o.name === p.key),
    );
    expect(faceDoors.map((p) => p.key)).toEqual(['door', 'door_study', 'door_greenhouse']);
    const details = detailsOf('garden');
    for (const prop of faceDoors) {
      const matches = details.filter((d) => d.name === prop.key);
      expect(matches).toHaveLength(1);
      const door = matches[0] ?? { name: '', kind: 'door' as const, parts: [] };
      const face = plan.furniture.find((b) => (b.group ?? b.name) === door.host);
      expect(door.host).toMatch(/_face$/);
      const { x0, x1, y0, y1, z1 } = extent(door);
      if (prop.key !== GREENHOUSE_DOOR_KEY) expect(x1 - x0).toBeCloseTo(DOOR_WIDTH, 9);
      expect((x0 + x1) / 2).toBeCloseTo(prop.x / 32, 9);
      if (prop.key !== GREENHOUSE_DOOR_KEY) expect(z1).toBe(DOOR_HEIGHT);
      expect(z1).toBeLessThan(face?.z1 ?? 0);
      expect(y0).toBeCloseTo((face?.y0 ?? 0) - FACE_RELIEF, 9);
      expect(y1).toBeCloseTo((face?.y1 ?? 0) + FACE_RELIEF, 9);
      const leaf = door.parts.find((p) => p.wash === 'floor');
      if (isGlazedDoor(prop)) {
        expect(leaf).toBeUndefined();
        continue;
      }
      expect(leaf?.y0).toBeGreaterThan(y0);
      expect(leaf?.y1).toBeLessThan(y1);
    }
  });

  it('leaves the greenhouse door as glass alone in the dark glazing frame, and keeps wood on the other glazed doors', () => {
    const details = detailsOf('garden');
    const greenhouse = details.find((d) => d.name === GREENHOUSE_DOOR_KEY);
    expect(greenhouse?.parts.length).toBeGreaterThan(0);
    expect(greenhouse?.parts.every((p) => p.glass === true)).toBe(true);
    const study = ROOMS.garden.props.find((p) => p.key === 'door_study');
    expect(study && isGlazedDoor(study)).toBe(true);
    const wood = details.find((d) => d.name === 'door_study')?.parts ?? [];
    expect(wood.some((p) => p.wash === 'wood')).toBe(true);
  });

  it("hangs every door prop on a building's face from that face, DOOR_HEIGHT tall, whether or not the plan cuts an opening for it", () => {
    let count = 0;
    for (const [key, room] of Object.entries(ROOMS)) {
      const plan = roomPlan3d(room);
      const details = roomDetails(room, plan);
      for (const prop of room.props) {
        const faceIndex = room.furniture.findIndex(
          (f) =>
            f.sheet.key.endsWith('_face') &&
            f.x <= prop.x - prop.w / 2 &&
            f.x + f.w >= prop.x + prop.w / 2 &&
            f.y <= prop.y - prop.h / 2 &&
            f.y + f.h >= prop.y + prop.h / 2,
        );
        if (prop.wall === undefined || faceIndex < 0) continue;
        count += 1;
        const label = `${key} ${prop.key}`;
        const matches = details.filter((d) => d.name === prop.key);
        expect(matches, label).toHaveLength(1);
        const door = matches[0] ?? { name: '', kind: 'door' as const, parts: [] };
        expect(door.host, label).toBe(
          `furniture.${String(faceIndex)}.${room.furniture[faceIndex]?.sheet.key ?? ''}`,
        );
        const face = plan.furniture.find((b) => (b.group ?? b.name) === door.host);
        const { y0, y1, z1 } = extent(door);
        // The greenhouse's door is its glass alone, inside the frame the glazing bars draw.
        if (prop.key === GREENHOUSE_DOOR_KEY) expect(z1, label).toBeLessThan(DOOR_HEIGHT);
        else expect(z1, label).toBe(DOOR_HEIGHT);
        expect(y0, label).toBeCloseTo((face?.y0 ?? 0) - FACE_RELIEF, 9);
        expect(y1, label).toBeCloseTo((face?.y1 ?? 0) + FACE_RELIEF, 9);
        const leaf = door.parts.find((p) =>
          isGlazedDoor(prop) ? p.glass === true : p.wash === 'floor',
        );
        expect(leaf?.z1 ?? 0, label).toBeGreaterThan(DOOR_HEIGHT * 0.8);
      }
    }
    expect(count).toBeGreaterThanOrEqual(4);
  });

  it('keeps the front garden gate a gate as tall as the low fence, hung from the ring wall', () => {
    const room = ROOMS.frontGarden;
    const matches = roomDetails(room, roomPlan3d(room)).filter((d) => d.name === 'gate');
    expect(matches).toHaveLength(1);
    const gate = matches[0] ?? { name: '', kind: 'door' as const, parts: [] };
    expect(gate.host).toMatch(/^wall\./);
    expect(extent(gate).z1).toBe(LOW_FENCE_HEIGHT_M);
  });

  it('gives the gate, which has a plan opening, one door detail only', () => {
    expect(detailsOf('garden').filter((d) => d.name === 'gate')).toHaveLength(1);
  });

  it("sets the front garden's three windows, and the kitchen's and the shed's in their faces, from sill to head", () => {
    for (const [key, count] of [
      ['frontGarden', 3],
      ['garden', 2],
    ] as const) {
      const room = ROOMS[key];
      const plan = roomPlan3d(room);
      // The shed's east window hangs from the shed's roof box, its side, not from a face.
      const windows = detailsOf(key).filter(
        (d) => d.kind === 'window' && d.host?.includes('_roof') !== true,
      );
      expect(windows).toHaveLength(count);
      const faces = plan.furniture.filter((b) => b.name.includes('_face'));
      for (const window of windows) {
        const { x0, x1, y0, y1, z1 } = extent(window);
        const zs = window.parts.map((p) => p.z0);
        const kitchen = key === 'garden' && (x0 + x1) / 2 === 9.75;
        expect(Math.min(...zs)).toBe(kitchen ? KITCHEN_WINDOW_SILL : WINDOW_SILL);
        expect(z1).toBe(WINDOW_HEAD);
        // On a face (where it is open for a window, over its lintel), standing proud of it on both sides, and no taller than it.
        const face = faces
          .filter((f) => f.x0 < x1 && f.x1 > x0)
          .reduce<Box | undefined>((top, f) => (top && top.z1 >= f.z1 ? top : f), undefined);
        expect(face).toBeDefined();
        expect(y0).toBeCloseTo((face?.y0 ?? 0) - FACE_RELIEF, 9);
        expect(y1).toBeCloseTo((face?.y1 ?? 0) + FACE_RELIEF, 9);
        expect(z1).toBeLessThan(face?.z1 ?? 0);
        // It hangs from that face, so the camera's cut takes it away with the face.
        expect(window.host).toBe(face?.group ?? face?.name);
      }
    }
  });

  it("sets the shed's east window in the shed's east side, along y, from sill to head, glazed", () => {
    const sides = detailsOf('garden').filter(
      (d) => d.kind === 'window' && d.host?.includes('_roof') === true,
    );
    expect(sides).toHaveLength(1);
    const [side] = sides;
    if (side === undefined) throw new Error('no side window');
    const roof = roomPlan3d(ROOMS.garden).furniture.find((b) => b.group === side.host);
    const { x0, x1, y0, y1, z1 } = extent(side);
    expect([y0, y1]).toEqual([6.125, 7.375]);
    // Proud of the shed's east side (x 9 m), across the band of wall inside it.
    expect(x1).toBeCloseTo(9 + FACE_RELIEF, 9);
    expect(x0).toBeLessThan(9);
    expect(roof).toBeDefined();
    expect(Math.min(...side.parts.map((p) => p.z0))).toBe(WINDOW_SILL);
    expect(z1).toBe(WINDOW_HEAD);
    expect(side.parts.some((p) => p.glass === true)).toBe(true);
  });

  it("stands the garage's roller door its 40 px tall over its 2.4 m span, hung from the garage face", () => {
    const plan = roomPlan3d(ROOMS.frontGarden);
    const door = detailsOf('frontGarden').find((d) => d.name.endsWith('_roller_door'));
    if (door === undefined) throw new Error('no roller door');
    const garage = plan.furniture.find((b) => b.name.endsWith('_face'));
    expect(door).toMatchObject({ kind: 'door', host: garage?.name });
    const { x0, x1, y0, y1, z1 } = extent(door);
    expect(z1).toBe(heightMetres(40));
    expect(x1 - x0).toBeCloseTo(77 / 32, 9);
    expect(y0).toBeCloseTo((garage?.y0 ?? 0) - FACE_RELIEF, 9);
    expect(y1).toBeCloseTo((garage?.y1 ?? 0) + FACE_RELIEF, 9);
  });

  it('is empty for a room with nothing to model', () => {
    expect(countDetails([])).toEqual({});
  });
});
