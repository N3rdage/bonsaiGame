import { describe, expect, it } from 'vitest';
import { createNewGameState } from '../sim/state';
import { addTree } from '../sim/pots';
import { createTree } from '../sim/tree';
import type { GameState } from '../sim/types';
import { DRESSING, GARDEN_ROOM, ROOMS } from '../world/gardenRoom';
import { DRESSING as FRONT_DRESSING, FRONT_GARDEN_ROOM } from '../world/frontGardenRoom';
import { GREENHOUSE_ROOM } from '../world/greenhouseRoom';
import {
  BOOT_TRAY,
  COAT_RACK,
  HALLWAY_ROOM,
  HALL_TABLE,
  UMBRELLA_STAND,
} from '../world/hallwayRoom';
import { LOUNGE_ROOM } from '../world/loungeRoom';
import {
  PLACEABLES,
  placeItem,
  pickUpItem,
  placedFurniture,
  placedProps,
} from '../world/placement';
import { SHED_ROOM, type Room } from '../world/shedRoom';
import {
  CATALOGUE_BOX,
  DESK_CHAIR,
  READING_LAMP,
  STUDY_ROOM,
  STUDY_RUG,
  WASTE_BASKET,
} from '../world/studyRoom';
import {
  FURNITURE_VERTEX_BUDGET,
  furnitureByKind,
  furniturePieces,
  furnitureVertices,
} from './furniture';
import {
  FURNITURE_MODELS,
  MODELLED_SHEETS,
  modelVertices,
  type FurnitureKind,
  type FurniturePart,
} from './furnitureModels';
import { OBJECTS } from './look';
import { COUNTER_TOP, isPackKind } from './packModels';
import { MANTEL_HEIGHT, heightMetres, metres, roomPlan3d } from './plan';
import { meshSpecs } from './meshes';
import { treeStands } from './trees';

/** The greenhouse as the world scene shows it, less its dressing: the room with the state's placed items in it. */
function live(state: GameState): Room {
  return {
    ...GREENHOUSE_ROOM,
    props: [...GREENHOUSE_ROOM.props, ...placedProps(state, GREENHOUSE_ROOM, false)],
    furniture: placedFurniture(state, GREENHOUSE_ROOM),
  };
}

const player = { x: 0, y: 0 };

describe('furniturePieces', () => {
  it("stands the shed's clutter on its foot, as tall as the room data says it stands", () => {
    const pieces = furniturePieces(SHED_ROOM);
    expect(pieces.map((p) => p.kind)).toEqual([
      'shelf',
      'tools',
      'hose_reel',
      'watering_can',
      'bucket',
      'storage',
      'lawnmower',
      'wheelbarrow',
      'workbench',
      'planting_table',
    ]);
    // spr_shelf: (268, 52, 24, 20) px, 12 px tall on the bottom 8 px of its frame, against the back wall.
    expect(pieces[0]).toMatchObject({
      x: (268 / 32 + 292 / 32) / 2,
      y: (64 / 32 + 72 / 32) / 2,
      w: 0.75,
      d: 0.25,
      h: heightMetres(12),
      rotation: 0,
    });
  });

  it("stands the lounge's furniture over its 2D footprints, each as tall as its sprite stands, the counter and mantel at their feel heights", () => {
    const [fireplace, sideTable, sofa, table, chair, bookcase, lamp, plant, counter, counterV] =
      furniturePieces(LOUNGE_ROOM);
    expect(furniturePieces(LOUNGE_ROOM)).toHaveLength(10);
    expect(counter).toMatchObject({ kind: 'counter', w: 3, d: 0.625, h: COUNTER_TOP });
    expect(counterV).toMatchObject({ kind: 'counter_v', w: 0.625, d: 1.875, h: COUNTER_TOP });
    expect(sofa).toMatchObject({
      kind: 'sofa',
      x: metres(112 + 14),
      y: metres(98 + 30),
      w: 0.875,
      d: 1.875,
      h: heightMetres(20),
      rotation: 0,
    });
    // The mantel is 1 m by 0.75 m and drawn at the mantel's height, so the model needs no scaling.
    expect(fireplace).toMatchObject({
      kind: 'fireplace',
      x: metres(240),
      y: metres(76),
      w: 1,
      d: 0.75,
      h: MANTEL_HEIGHT,
    });
    expect(sideTable).toMatchObject({
      kind: 'side_table',
      x: metres(104),
      y: metres(72),
      w: 0.5,
      d: 0.5,
      h: heightMetres(8),
    });
    expect(table).toMatchObject({ kind: 'coffee_table', w: 0.625, d: 1, h: heightMetres(8) });
    expect(chair).toMatchObject({ kind: 'armchair', w: 0.75, d: 0.75, h: heightMetres(20) });
    expect(bookcase).toMatchObject({
      kind: 'bookcase',
      x: metres(258 + 14),
      y: metres(64 + 6),
      w: 0.875,
      d: 0.375,
      h: heightMetres(38),
    });
    expect(lamp).toMatchObject({
      kind: 'floor_lamp',
      w: 0.4375,
      d: 0.4375,
      h: heightMetres(32),
    });
    expect(plant).toMatchObject({
      kind: 'potted_plant',
      w: 0.625,
      d: 0.5,
      h: heightMetres(24),
    });
  });

  it("keeps the lounge's furniture solid in the plan, where the renderer collides with it", () => {
    const boxes = roomPlan3d(LOUNGE_ROOM).furniture.filter((b) => b.model !== undefined);
    expect(boxes.map((b) => [b.model, b.solid])).toEqual([
      ['fireplace', true],
      ['side_table', true],
      ['sofa', true],
      ['coffee_table', true],
      ['armchair', true],
      ['bookcase', true],
      ['floor_lamp', true],
      ['potted_plant', true],
      ['counter', true],
      ['counter_v', true],
    ]);
    expect(boxes.map((b) => [b.x0, b.x1, b.y0, b.y1])).toEqual([
      [7, 8, 2, 2.75],
      [3, 3.5, 2, 2.5],
      [3.5, 4.375, 3.0625, 4.9375],
      [4.5625, 5.1875, 3.5, 4.5],
      [5.8125, 6.5625, 3.5, 4.25],
      [8.0625, 8.9375, 2, 2.375],
      [3.5625, 4, 5.0625, 5.5],
      [9.1875, 9.8125, 2, 2.5],
      [10.5, 13.5, 5.875, 6.5],
      [12.875, 13.5, 4, 5.875],
    ]);
  });

  it('leaves the modelled pieces out of the plan boxes the renderer draws', () => {
    const plan = roomPlan3d(SHED_ROOM);
    expect(plan.furniture.filter((b) => b.model !== undefined)).toHaveLength(10);
    expect(
      meshSpecs(plan)
        .map((spec) => spec.name)
        .filter((name) => name.startsWith('furniture.')),
    ).toEqual([]);
  });

  it('puts every placed item at its footprint, at the height its sheet stands', () => {
    const state = createNewGameState();
    state.inventory.pedestal = 1;
    state.inventory.floor_shelf = 1;
    placeItem(state, GREENHOUSE_ROOM, 'pedestal', 224, 128, player);
    placeItem(state, GREENHOUSE_ROOM, 'floor_shelf', 256, 96, player);
    const [pedestal, shelf] = furniturePieces(live(state));
    expect(pedestal).toMatchObject({
      kind: 'pedestal',
      x: metres(224 + 8),
      y: metres(128 + 8),
      w: metres(PLACEABLES.pedestal.w),
      d: metres(PLACEABLES.pedestal.h),
    });
    expect(shelf).toMatchObject({ kind: 'floor_shelf', w: 1, d: 0.5 });
  });

  it('gives a piece a new key when it is placed elsewhere and the same key while it stays', () => {
    const state = createNewGameState();
    state.inventory.pedestal = 2;
    placeItem(state, GREENHOUSE_ROOM, 'pedestal', 224, 128, player);
    const [before] = furniturePieces(live(state));
    placeItem(state, GREENHOUSE_ROOM, 'pedestal', 256, 128, player);
    const pieces = furniturePieces(live(state));
    expect(pieces).toHaveLength(2);
    expect(pieces[0]?.key).toBe(before?.key);
    expect(pieces[1]?.key).not.toBe(before?.key);
  });

  it('drops a picked-up item from the pieces', () => {
    const state = createNewGameState();
    state.inventory.pedestal = 1;
    const placed = placeItem(state, GREENHOUSE_ROOM, 'pedestal', 224, 128, player);
    expect(furniturePieces(live(state))).toHaveLength(1);
    if (typeof placed === 'string') throw new Error(placed);
    expect(pickUpItem(state, placed.id)).toBe('ok');
    expect(furniturePieces(live(state))).toEqual([]);
  });

  it("draws a placed item's top at the height a tree on it stands", () => {
    const state = createNewGameState();
    state.inventory.pedestal = 1;
    const placed = placeItem(state, GREENHOUSE_ROOM, 'pedestal', 224, 128, player);
    if (typeof placed === 'string') throw new Error(placed);
    state.trees = [];
    addTree(state, createTree('juniper', 'cutting', 0), 'displayed:placed_0');
    const [stand] = treeStands(state, live(state), 'spring');
    const [piece] = furniturePieces(live(state));
    expect(piece?.h).toBeGreaterThan(0);
    expect(stand?.z).toBe(piece?.h);
  });
});

describe('the furniture vertex budget', () => {
  it.each(Object.entries(ROOMS))('%s draws its furniture within the budget', (_key, room) => {
    expect(furnitureVertices(room)).toBeLessThanOrEqual(FURNITURE_VERTEX_BUDGET);
  });

  it("counts each piece's model once: the shed's pieces add up", () => {
    const kinds = furniturePieces(SHED_ROOM).map((p) => p.kind);
    expect(furnitureVertices(SHED_ROOM)).toBe(
      kinds.reduce((sum, kind) => sum + modelVertices(kind), 0),
    );
    expect(furnitureVertices(SHED_ROOM)).toBe(13026);
  });

  it("counts the lounge's ten pieces: 11,117 vertices, inside the budget", () => {
    expect(furnitureVertices(LOUNGE_ROOM)).toBe(11117);
    expect(furnitureVertices(LOUNGE_ROOM)).toBeLessThanOrEqual(FURNITURE_VERTEX_BUDGET);
  });

  it('counts the fireplace: ten rounded boxes, under 2,500 vertices', () => {
    expect(FURNITURE_MODELS.fireplace.parts).toHaveLength(10);
    expect(modelVertices('fireplace')).toBe(2160);
  });

  it('counts a lamp from its file and a plant from its round parts', () => {
    // The lamp is the pack's `lamp_standing`, 304 vertices.
    expect(modelVertices('floor_lamp')).toBe(304);
    // The pot, rim, soil and stem are cylinders; four balls of foliage.
    expect(modelVertices('potted_plant')).toBe(4 * 22 + 4 * 42);
  });
});

describe('the fireplace model', () => {
  const { size, parts } = FURNITURE_MODELS.fireplace;
  const shelf = parts.reduce((top, p) => (p.z1 > top.z1 ? p : top));
  const firebox = parts.filter((p) => p.object === 'soot');

  it('is the footprint and the drawn height of the lounge fireplace', () => {
    expect(MODELLED_SHEETS.spr_fireplace).toBe('fireplace');
    expect(size).toEqual({ w: 1, d: 0.75, h: MANTEL_HEIGHT });
  });

  it('ends in a mantel shelf of wood, wider than the surround and overhanging its front', () => {
    expect(shelf.object).toBe('wood');
    expect(shelf.z1).toBe(MANTEL_HEIGHT);
    const surround = parts.filter((p) => p.object === 'stone' && p.z0 > 0);
    for (const p of surround) {
      expect(shelf.x1 - shelf.x0).toBeGreaterThan(p.x1 - p.x0 - 1e-9);
      expect(shelf.y1).toBeGreaterThan(p.y1);
      expect(shelf.y0).toBeCloseTo(p.y0, 9);
    }
  });

  it('opens its dark firebox to the front (+y), the way the room faces', () => {
    const [back, floor] = [...firebox].sort((a, b) => b.z1 - a.z1);
    // The back is against the north edge; the floor runs out from it, and nothing but the hearth is in front.
    expect(back?.y0).toBeCloseTo(-size.d / 2, 9);
    const front = Math.max(...parts.filter((p) => p.z0 > 0.05).map((p) => p.y1));
    expect(floor?.y1).toBeLessThan(front);
    const jambs = parts.filter((p) => p.object === 'stone' && p.z0 > 0 && p.z1 < size.h - 0.1);
    expect(jambs).toHaveLength(2);
    expect(Math.max(...jambs.map((j) => j.x0))).toBeCloseTo(back?.x1 ?? 0, 9);
    expect(Math.min(...jambs.map((j) => j.x1))).toBeCloseTo(back?.x0 ?? 0, 9);
  });

  it('steps a hearth out in front of the surround and lays logs in the firebox', () => {
    const hearthTop = 0.06;
    const hearth = parts[0];
    expect(hearth).toMatchObject({ object: 'stone', z0: 0, y1: size.d / 2 });
    const surroundFront = Math.max(...parts.filter((p) => p.z0 >= hearthTop).map((p) => p.y1));
    expect(hearth?.y1).toBeGreaterThan(surroundFront);
    expect(hearth?.z1).toBe(hearthTop);
    const logs = parts.filter((p) => p.object === 'bark' || p.object === 'woodDark');
    expect(logs).toHaveLength(3);
  });

  it('stands the mantel tree on the shelf top, at its drawn height', () => {
    const state = createNewGameState();
    state.trees = [];
    addTree(state, createTree('juniper', 'cutting', 0), 'displayed:lounge_mantel');
    expect(treeStands(state, LOUNGE_ROOM, 'spring')[0]?.z).toBe(shelf.z1);
  });
});

const HUNG_KINDS: readonly FurnitureKind[] = ['hanging_basket', 'thermometer'];

describe('furniture models', () => {
  const kinds = Object.keys(FURNITURE_MODELS) as FurnitureKind[];

  it('has a model for every kind a sheet maps to, and a sheet or a shed prop for every model', () => {
    const propKinds: FurnitureKind[] = ['workbench', 'planting_table', 'bicycle'];
    expect(new Set([...Object.values(MODELLED_SHEETS), ...propKinds])).toEqual(new Set(kinds));
  });

  it('colours every part from the object palette', () => {
    for (const kind of kinds) {
      for (const { object } of FURNITURE_MODELS[kind].parts) {
        expect(object in OBJECTS, `${kind}: ${object}`).toBe(true);
        expect(OBJECTS[object]).toEqual(expect.any(Number));
      }
    }
  });

  it.each(kinds)(
    '%s: parts stand on the floor inside the footprint and end at the height',
    (kind) => {
      const { size, parts } = FURNITURE_MODELS[kind];
      expect(parts.length).toBeGreaterThan(0);
      // A piece hung on the glass frame reaches out of its footprint, the band, by up to 0.16 m.
      const eps = 1e-9 + (HUNG_KINDS.includes(kind) ? 0.16 : 0);
      for (const part of parts) {
        expect(part.z0).toBeGreaterThanOrEqual(0);
        expect(part.z1).toBeGreaterThan(part.z0);
        expect(Math.min(part.x0, part.x1)).toBeGreaterThanOrEqual(-size.w / 2 - eps);
        expect(Math.max(part.x0, part.x1)).toBeLessThanOrEqual(size.w / 2 + eps);
        expect(part.y0).toBeGreaterThanOrEqual(-size.d / 2 - eps);
        expect(part.y1).toBeLessThanOrEqual(size.d / 2 + eps);
        if (isPackKind(kind)) {
          // A pack kind's box is the sharp wood one the plan drew, over the model's extent.
          expect(part.radius).toBeUndefined();
        } else if (part.shape === undefined) {
          const thinnest = Math.min(part.x1 - part.x0, part.y1 - part.y0, part.z1 - part.z0);
          if (part.radius === undefined) {
            // Only a plank, pole or bar (furnitureModels.ts's `slat`) is a sharp box: too slim to show a rounded edge.
            expect(thinnest).toBeLessThanOrEqual(0.05);
          } else {
            expect(part.radius).toBeGreaterThan(0);
            expect(part.radius).toBeLessThanOrEqual(thinnest / 2);
          }
        } else {
          expect(part.radius).toBeUndefined();
        }
        if (part.shape === 'cone') {
          expect(part.taper ?? 0).toBeGreaterThanOrEqual(0);
          expect(part.taper ?? 0).toBeLessThanOrEqual(1);
        } else {
          expect(part.taper).toBeUndefined();
        }
      }
      const lowest = Math.min(...parts.map((p) => p.z0));
      if (HUNG_KINDS.includes(kind)) expect(lowest).toBeGreaterThanOrEqual(1.35);
      else expect(lowest).toBe(0);
      expect(Math.max(...parts.map((p) => p.z1))).toBeCloseTo(size.h, 9);
    },
  );
});

describe("the hallway's console table model", () => {
  const { size, parts } = FURNITURE_MODELS.hall_table;

  it('is the piece: 0.5 x 0.375 m, its top 0.75 m high and a bonsai on it to 1.09 m, in the object palette', () => {
    expect(MODELLED_SHEETS.spr_hall_table).toBe('hall_table');
    expect(size).toEqual({ w: 0.5, d: 0.375, h: 1.09 });
    const [piece] = furniturePieces(HALLWAY_ROOM).filter((p) => p.kind === 'hall_table');
    expect([piece?.w, piece?.d, piece?.h]).toEqual([size.w, size.d, size.h]);
    expect(HALL_TABLE.solid).toBe(false);
  });

  it('is a top on four legs with a drawer front and a knob, and a bonsai in a glazed pot on the top: twelve parts', () => {
    expect(parts).toHaveLength(12);
    expect(parts.filter((p) => p.z0 === 0)).toHaveLength(4);
    const top = parts.find((p) => p.object === 'wood' && p.z1 === 0.75);
    expect(top).toMatchObject({ x0: -0.25, x1: 0.25 });
    const bonsai = parts.filter((p) => p.z0 >= 0.75);
    expect(bonsai.map((p) => p.object).sort()).toEqual(
      ['bark', 'glaze', 'leaf', 'leafDark', 'soil'].sort(),
    );
    expect(Math.max(...bonsai.map((p) => p.z1))).toBeCloseTo(1.09, 9);
  });

  it('draws a rug, a table with its bonsai, a coat rack, a boot tray and an umbrella stand in the hallway, well inside the budget', () => {
    expect(modelVertices('runner_rug')).toBe(48);
    expect(modelVertices('hall_table')).toBe(1662);
    expect(furnitureVertices(HALLWAY_ROOM)).toBe(
      48 +
        modelVertices('hall_table') +
        modelVertices('coat_rack') +
        modelVertices('boot_tray') +
        modelVertices('umbrella_stand'),
    );
    expect(furnitureVertices(HALLWAY_ROOM)).toBe(2188);
    expect(furnitureVertices(HALLWAY_ROOM)).toBeLessThanOrEqual(FURNITURE_VERTEX_BUDGET);
  });

  it('stands the coat rack, boot tray and umbrella stand at the heights of their sprites, none solid', () => {
    const heights: Record<string, [number, number, number]> = {
      coat_rack: [0.375, 0.3125, 1.6875],
      boot_tray: [0.5, 0.25, 0.28125],
      umbrella_stand: [0.3125, 0.3125, 0.5625],
    };
    for (const [kind, [w, d, h]] of Object.entries(heights)) {
      const [piece] = furniturePieces(HALLWAY_ROOM).filter((p) => p.kind === kind);
      expect([piece?.w, piece?.d, piece?.h], kind).toEqual([w, d, h]);
    }
    for (const f of [COAT_RACK, BOOT_TRAY, UMBRELLA_STAND]) expect(f.solid).toBe(false);
  });
});

describe("the study's dressing models", () => {
  it('draws a desk, a bookcase, a rug, a chair, a basket, a lamp and a catalogue box in the study, well inside the budget', () => {
    expect(modelVertices('desk')).toBe(260);
    expect(modelVertices('low_bookcase')).toBe(648);
    expect(modelVertices('study_rug')).toBe(72);
    expect(modelVertices('desk_chair')).toBe(576);
    expect(modelVertices('waste_basket')).toBe(86);
    expect(modelVertices('reading_lamp')).toBe(66);
    expect(modelVertices('catalogue_box')).toBe(312);
    expect(furnitureVertices(STUDY_ROOM)).toBe(2020);
    expect(furnitureVertices(STUDY_ROOM)).toBeLessThanOrEqual(FURNITURE_VERTEX_BUDGET);
  });

  it('stands the pieces at the heights of their sprites, the rug a flat slab, none solid', () => {
    const sizes: Record<string, [number, number, number]> = {
      study_rug: [1.625, 1.125, 0.01],
      desk_chair: [0.375, 0.375, 0.890625],
      waste_basket: [0.25, 0.25, 0.328125],
      reading_lamp: [0.25, 0.25, 1.40625],
      catalogue_box: [0.4375, 0.3125, 0.234375],
    };
    for (const [kind, [w, d, h]] of Object.entries(sizes)) {
      const [piece] = furniturePieces(STUDY_ROOM).filter((p) => p.kind === kind);
      expect([piece?.w, piece?.d, piece?.h], kind).toEqual([w, d, h]);
    }
    for (const f of [STUDY_RUG, DESK_CHAIR, WASTE_BASKET, READING_LAMP, CATALOGUE_BOX]) {
      expect(f.solid).toBe(false);
    }
  });

  it("colours the decor from names of its own, not the sofa's, the cushions' or the lounge chair's", () => {
    const lounge = new Set(['sofa', 'sofaLight', 'cushionA', 'cushionB', 'chair', 'chairLight']);
    for (const kind of ['coat_rack', 'umbrella_stand', 'desk_chair'] as const) {
      for (const { object } of FURNITURE_MODELS[kind].parts) {
        expect(lounge.has(object), `${kind}: ${object}`).toBe(false);
      }
    }
  });
});

describe("the greenhouse's dressing models", () => {
  it('draws a bag, a stack of pots, a can and hose, two baskets and a thermometer, well inside the budget', () => {
    expect(modelVertices('compost_bag')).toBe(456);
    expect(modelVertices('clay_pot_stack')).toBe(176);
    expect(modelVertices('can_and_hose')).toBe(354);
    expect(modelVertices('hanging_basket')).toBe(136);
    expect(modelVertices('thermometer')).toBe(90);
    expect(furnitureVertices(GREENHOUSE_ROOM)).toBe(1348);
    expect(furnitureVertices(GREENHOUSE_ROOM)).toBeLessThanOrEqual(FURNITURE_VERTEX_BUDGET);
  });

  it('stands the pieces at the heights of their sprites, none solid', () => {
    const sizes: Record<string, [number, number, number]> = {
      compost_bag: [0.5, 0.375, 0.5625],
      clay_pot_stack: [0.3125, 0.3125, 0.65625],
      can_and_hose: [0.625, 0.4375, 0.375],
      hanging_basket: [0.25, 0.4375, 2.015625],
      thermometer: [0.4375, 0.125, 1.78125],
    };
    for (const [kind, [w, d, h]] of Object.entries(sizes)) {
      const [piece] = furniturePieces(GREENHOUSE_ROOM).filter((p) => p.kind === kind);
      expect([piece?.w, piece?.d, piece?.h], kind).toEqual([w, d, h]);
    }
    expect(furniturePieces(GREENHOUSE_ROOM)).toHaveLength(6);
    for (const f of GREENHOUSE_ROOM.furniture) expect(f.solid).toBe(false);
  });
});

describe("the back garden's dressing models", () => {
  it('draws a rain butt, a bench, a birdbath and a trio of pots, well inside the budget', () => {
    expect(modelVertices('water_butt')).toBe(308);
    expect(modelVertices('garden_bench')).toBe(168);
    expect(modelVertices('bird_bath')).toBe(88);
    expect(modelVertices('terracotta_pots')).toBe(172);
    expect(furnitureVertices(GARDEN_ROOM)).toBe(736);
    expect(furnitureVertices(GARDEN_ROOM)).toBeLessThanOrEqual(FURNITURE_VERTEX_BUDGET);
  });

  it('stands the pieces at the heights of their sprites, none solid', () => {
    const sizes: Record<string, [number, number, number]> = {
      water_butt: [0.4375, 0.375, 0.9375],
      garden_bench: [1.25, 0.375, 0.84375],
      bird_bath: [0.4375, 0.4375, 0.84375],
      terracotta_pots: [0.875, 0.4375, 0.5625],
    };
    for (const [kind, [w, d, h]] of Object.entries(sizes)) {
      const [piece] = furniturePieces(GARDEN_ROOM).filter((p) => p.kind === kind);
      expect([piece?.w, piece?.d, piece?.h], kind).toEqual([w, d, h]);
    }
    expect(furniturePieces(GARDEN_ROOM)).toHaveLength(4);
    for (const f of DRESSING) expect(f.solid).toBe(false);
  });
});

describe("the front garden's dressing models", () => {
  it('draws a planter, a wheelie bin and a letterbox, well inside the budget', () => {
    expect(modelVertices('front_planter')).toBe(300);
    expect(modelVertices('wheelie_bin')).toBe(504);
    expect(modelVertices('letterbox')).toBe(262);
    expect(furnitureVertices(FRONT_GARDEN_ROOM)).toBe(2638);
    expect(furnitureVertices(FRONT_GARDEN_ROOM)).toBeLessThanOrEqual(FURNITURE_VERTEX_BUDGET);
  });

  it('stands the pieces at the heights of their sprites, none solid', () => {
    const sizes: Record<string, [number, number, number]> = {
      front_planter: [0.5, 0.4375, 0.75],
      wheelie_bin: [0.4375, 0.5, 0.9375],
      letterbox: [0.3125, 0.25, 1.125],
    };
    for (const [kind, [w, d, h]] of Object.entries(sizes)) {
      const [piece] = furniturePieces(FRONT_GARDEN_ROOM).filter((p) => p.kind === kind);
      expect([piece?.w, piece?.d, piece?.h], kind).toEqual([w, d, h]);
    }
    // The four of dressing and the shop's bicycle.
    expect(furniturePieces(FRONT_GARDEN_ROOM)).toHaveLength(5);
    for (const f of FRONT_DRESSING) expect(f.solid).toBe(false);
  });
});

describe('furnitureByKind', () => {
  it('groups the shed furniture by kind, every modelled piece once, in the room order', () => {
    const byKind = furnitureByKind(SHED_ROOM);
    const pieces = furniturePieces(SHED_ROOM);
    expect(pieces.length).toBeGreaterThan(0);
    expect([...byKind.values()].flat()).toHaveLength(pieces.length);
    for (const [kind, group] of byKind) {
      expect(group).toEqual(pieces.filter((piece) => piece.kind === kind));
    }
  });

  it('includes a neighbour furniture and the pieces the player placed in it', () => {
    const state = createNewGameState();
    state.inventory.pedestal = 2;
    placeItem(state, GREENHOUSE_ROOM, 'pedestal', 224, 128, player);
    placeItem(state, GREENHOUSE_ROOM, 'pedestal', 256, 128, player);
    const own = furnitureByKind(GREENHOUSE_ROOM).get('pedestal')?.length ?? 0;
    expect(furnitureByKind(live(state)).get('pedestal')).toHaveLength(own + 2);
    expect(furnitureByKind(LOUNGE_ROOM).size).toBeGreaterThan(0);
  });
});

describe('every built model', () => {
  /** Whether a part ends in a flat top: a box's, a cylinder's, or a cone's cut by a taper. */
  function flatTop({ shape, taper }: FurniturePart): boolean {
    if (shape === undefined || shape === 'cylinder') return true;
    return shape === 'cone' && (taper ?? 0) > 0;
  }

  /** Whether a round part's cap reaches into the rectangle [x0, x1] by [y0, y1]; a box's top always does. */
  function reaches(part: FurniturePart, x0: number, x1: number, y0: number, y1: number): boolean {
    if (part.shape === undefined) return true;
    const [cx, cy] = [(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2];
    const dx = Math.max(x0 - cx, 0, cx - x1);
    const dy = Math.max(y0 - cy, 0, cy - y1);
    return Math.hypot(dx, dy) < (part.x1 - part.x0) / 2;
  }

  it('gives no round cap the height of another top over the same ground, where the two would fight in a pinwheel', () => {
    const fights: string[] = [];
    for (const [kind, model] of Object.entries(FURNITURE_MODELS)) {
      const tops = model.parts.filter(flatTop);
      tops.forEach((a, i) => {
        for (const b of tops.slice(i + 1)) {
          if (a.shape === undefined && b.shape === undefined) continue;
          const [x0, x1] = [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1)];
          const [y0, y1] = [Math.max(a.y0, b.y0), Math.min(a.y1, b.y1)];
          const meet =
            x1 > x0 && y1 > y0 && reaches(a, x0, x1, y0, y1) && reaches(b, x0, x1, y0, y1);
          if (meet && Math.abs(a.z1 - b.z1) < 1e-6) {
            fights.push(`${kind}: ${a.object} and ${b.object} at ${String(a.z1)}`);
          }
        }
      });
    }
    expect(fights).toEqual([]);
  });
});
