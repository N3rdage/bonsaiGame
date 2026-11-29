import { describe, expect, it } from 'vitest';
import { WALK_ANIM_STEP, WALK_FRAMES, footstepDue, stepPlayer, type PlayerState } from './player';
import type { Room } from './shedRoom';

describe('footstepDue', () => {
  it('sounds on entering a contact frame, 0 or 2, the wrap included', () => {
    expect(footstepDue(1.9, 2.04)).toBe(true);
    expect(footstepDue(3.96, 0.1)).toBe(true);
  });

  it('is silent on entering a stride frame, 1 or 3', () => {
    expect(footstepDue(0.9, 1.04)).toBe(false);
    expect(footstepDue(2.9, 3.04)).toBe(false);
  });

  it('is silent within a frame, on starting to walk and on stopping', () => {
    expect(footstepDue(2.1, 2.24)).toBe(false);
    expect(footstepDue(0, WALK_ANIM_STEP)).toBe(false);
    expect(footstepDue(1.5, 0)).toBe(false);
    expect(footstepDue(0, 0)).toBe(false);
  });

  it('sounds twice per walk cycle, at stepPlayer pace', () => {
    let anim = 0;
    let steps = 0;
    const cycles = 5;
    const n = Math.round((cycles * WALK_FRAMES) / WALK_ANIM_STEP);
    for (let i = 0; i < n; i += 1) {
      let next = anim + WALK_ANIM_STEP;
      if (next >= WALK_FRAMES) next -= WALK_FRAMES;
      if (footstepDue(anim, next)) steps += 1;
      anim = next;
    }
    expect(steps).toBeGreaterThanOrEqual(2 * cycles - 1);
    expect(steps).toBeLessThanOrEqual(2 * cycles);
  });
});

/** A room of one solid block, x 100..140 and y 100..120, in a 300 x 300 field. */
const BLOCK_ROOM = {
  bounds: { x: 0, y: 0, w: 300, h: 300 },
  edgeMargin: 0,
  walls: [{ x: 100, y: 100, w: 40, h: 20 }],
} as unknown as Room;
const at = (x: number, y: number): PlayerState => ({ x, y, facing: 'down', walkAnim: 0 });
const walk = (p: PlayerState, x: number, y: number, steps: number, half: number): PlayerState => {
  let next = p;
  for (let i = 0; i < steps; i += 1) next = stepPlayer(next, { x, y }, BLOCK_ROOM, half);
  return next;
};

describe('stepPlayer with a body', () => {
  it('collides a point when the body is 0, as the prototype did: it walks to the wall', () => {
    const end = walk(at(120, 60), 0, 1, 100, 0);
    expect(end.y).toBeGreaterThan(98);
    expect(end.y).toBeLessThan(100);
  });

  it('stops a body of half-extent 10 with its edge at the wall, from every side', () => {
    expect(walk(at(120, 60), 0, 1, 100, 10).y).toBeGreaterThan(80);
    expect(walk(at(120, 60), 0, 1, 100, 10).y).toBeLessThanOrEqual(90);
    expect(walk(at(120, 180), 0, -1, 100, 10).y).toBeGreaterThanOrEqual(130);
    expect(walk(at(120, 180), 0, -1, 100, 10).y).toBeLessThan(131.5);
    expect(walk(at(40, 110), 1, 0, 100, 10).x).toBeLessThanOrEqual(90);
    expect(walk(at(40, 110), 1, 0, 100, 10).x).toBeGreaterThan(88);
    expect(walk(at(220, 110), -1, 0, 100, 10).x).toBeGreaterThanOrEqual(150);
    expect(walk(at(220, 110), -1, 0, 100, 10).x).toBeLessThan(151.5);
  });

  it('slides along a wall it presses on, the body kept off it', () => {
    const end = walk(at(105, 60), 1, 1, 50, 10);
    expect(end.y).toBeLessThanOrEqual(90);
    expect(end.x).toBeGreaterThan(135);
  });

  it('lets a body that already overlaps a wall walk out, and not deeper', () => {
    // Standing 5 px inside the block's top edge's reach: the box overlaps it.
    const inside = at(120, 95);
    expect(walk(inside, 0, 1, 10, 10).y).toBe(95);
    expect(walk(inside, 0, -1, 10, 10).y).toBeLessThan(95);
    const out = walk(inside, 0, -1, 30, 10);
    expect(out.y).toBeLessThanOrEqual(90);
    // Along the edge it neither gets deeper nor stuck.
    expect(walk(inside, 1, 0, 10, 10).x).toBeGreaterThan(120);
    // From the middle of the block itself it can still walk out of it.
    expect(walk(at(120, 108), 0, -1, 40, 10).y).toBeLessThanOrEqual(90);
    expect(walk(at(120, 108), -1, 0, 80, 10).x).toBeLessThanOrEqual(90);
  });
});
