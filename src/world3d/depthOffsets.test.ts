import { describe, expect, it } from 'vitest';
import { DepthOffsets } from './depthOffsets';

describe('DepthOffsets', () => {
  it("lays an offset on a material's own and lifts it back off", () => {
    const offsets = new DepthOffsets();
    const art = { zOffset: -2, zOffsetUnits: -2 };
    offsets.lay(art, 4);
    expect(art).toEqual({ zOffset: 2, zOffsetUnits: 2 });
    offsets.lift(art);
    expect(art).toEqual({ zOffset: -2, zOffsetUnits: -2 });
  });

  it('never stacks an offset on one laid before, so a draw that never finished costs nothing', () => {
    const offsets = new DepthOffsets();
    const wall = { zOffset: 0, zOffsetUnits: 0 };
    offsets.lay(wall, 4);
    offsets.lay(wall, 4);
    offsets.lay(wall, -4);
    expect(wall).toEqual({ zOffset: -4, zOffsetUnits: -4 });
    offsets.lift(wall);
    expect(wall).toEqual({ zOffset: 0, zOffsetUnits: 0 });
  });

  it('lifts every offset still laid at once, and lifting one not laid changes nothing', () => {
    const offsets = new DepthOffsets();
    const floor = { zOffset: 0, zOffsetUnits: 0 };
    const rug = { zOffset: -4, zOffsetUnits: -4 };
    offsets.lay(floor, -4);
    offsets.lay(rug, -4);
    offsets.liftAll();
    expect([floor, rug]).toEqual([
      { zOffset: 0, zOffsetUnits: 0 },
      { zOffset: -4, zOffsetUnits: -4 },
    ]);
    offsets.lift(floor);
    expect(floor).toEqual({ zOffset: 0, zOffsetUnits: 0 });
  });
});
