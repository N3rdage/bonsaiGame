import { describe, expect, it } from 'vitest';
import {
  ROCK_HEIGHT_MAX_CM,
  ROCK_HEIGHT_MIN_CM,
  ROCK_WIDTH_MAX_CM,
  ROCK_WIDTH_MIN_CM,
} from '../sim/rock';
import { GARDEN_ROCK, GARDEN_ROOM, ROOMS } from '../world/gardenRoom';
import { SHED_ROOM, type Prop } from '../world/shedRoom';
import { GARDEN_ROCK_LOOK, gardenRockAt, gardenRockMeshData } from './gardenRock';
import { viewsFrom } from './windowLinks';

/** The extent of every third value of `values` from `offset`: x, y or z of a position list. */
function extent(values: Float32Array, offset: number): number {
  const axis = Array.from(values).filter((_, i) => i % 3 === offset);
  return Math.max(...axis) - Math.min(...axis);
}

describe('the garden rock in 3D', () => {
  it('is a stone of the shop rock bands, 14 cm across and 7 cm tall', () => {
    expect(GARDEN_ROCK_LOOK).toEqual({ heightCm: 7, widthCm: 14, seed: 41 });
    expect(GARDEN_ROCK_LOOK.heightCm).toBeGreaterThanOrEqual(ROCK_HEIGHT_MIN_CM);
    expect(GARDEN_ROCK_LOOK.heightCm).toBeLessThanOrEqual(ROCK_HEIGHT_MAX_CM);
    expect(GARDEN_ROCK_LOOK.widthCm).toBeGreaterThanOrEqual(ROCK_WIDTH_MIN_CM);
    expect(GARDEN_ROCK_LOOK.widthCm).toBeLessThanOrEqual(ROCK_WIDTH_MAX_CM);
  });

  it('is drawn at its real size, its foot on the ground', () => {
    const { positions } = gardenRockMeshData();
    // Babylon's frame: y up, metres.
    const ys = Array.from(positions).filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBeCloseTo(0, 6);
    expect(Math.max(...ys)).toBeCloseTo(0.07, 3);
    expect(extent(positions, 0)).toBeLessThanOrEqual(0.14 + 1e-6);
    expect(extent(positions, 0)).toBeGreaterThan(0.1);
    expect(extent(positions, 2)).toBeLessThanOrEqual(0.14 + 1e-6);
  });

  it('lies where the live garden has its prop, and nowhere once it is gone', () => {
    const live = { ...GARDEN_ROOM, props: [...GARDEN_ROOM.props, GARDEN_ROCK] };
    expect(gardenRockAt(live)).toEqual({ x: 7, y: 15, z: 0 });
    expect(gardenRockAt(GARDEN_ROOM)).toBeUndefined();
    expect(gardenRockAt(SHED_ROOM)).toBeUndefined();
  });
});

describe("the garden rock in a window's view of the garden", () => {
  const view = viewsFrom('study', (key) => ROOMS[key]).find((v) => v.neighbour === 'garden');
  if (view === undefined) throw new Error('the study has no view onto the garden');
  const neighbour = ROOMS[view.neighbour];
  const seenWith = (props: readonly Prop[]) =>
    gardenRockAt({ ...neighbour, props: [...neighbour.props, ...props] });

  it('is laid in the view while the garden still has it, where the garden has it', () => {
    expect(seenWith([GARDEN_ROCK])).toEqual({ x: 7, y: 15, z: 0 });
  });

  it('is gone from the view once it is found', () => {
    expect(seenWith([])).toBeUndefined();
  });
});
