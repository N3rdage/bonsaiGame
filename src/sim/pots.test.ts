import { describe, expect, it } from 'vitest';
import { POT_DIMENSIONS, POT_SHAPES, nextPotShape, potShape, potShapeLabel } from './pots';

describe('pot shapes', () => {
  it('pins each shape, round being the prototype pot', () => {
    expect(POT_SHAPES).toEqual(['round', 'oval', 'cascade', 'slab']);
    expect(POT_DIMENSIONS).toEqual({
      round: {
        rTopCm: 10,
        rBotCm: 7.2,
        depthCm: 6,
        lipCm: 1.4,
        lipHCm: 1.6,
        soilDropCm: 1.2,
        soilInsetCm: 1,
        footHalfCm: 2.2,
        footHCm: 2.6,
        aspect: 1,
      },
      oval: {
        rTopCm: 12,
        rBotCm: 10,
        depthCm: 4,
        lipCm: 1.2,
        lipHCm: 1.2,
        soilDropCm: 0.8,
        soilInsetCm: 1,
        footHalfCm: 2,
        footHCm: 1.8,
        aspect: 0.65,
      },
      cascade: {
        rTopCm: 7,
        rBotCm: 6,
        depthCm: 16,
        lipCm: 1.2,
        lipHCm: 1.6,
        soilDropCm: 1.2,
        soilInsetCm: 0.8,
        footHalfCm: 1.8,
        footHCm: 2.4,
        aspect: 1,
      },
      slab: {
        rTopCm: 14,
        rBotCm: 13,
        depthCm: 2,
        lipCm: 0.6,
        lipHCm: 0.8,
        soilDropCm: 0.4,
        soilInsetCm: 0.8,
        footHalfCm: 1.8,
        footHCm: 1.2,
        aspect: 0.75,
      },
    });
  });

  it('is shallow for the oval and slab, tall and narrow for the cascade', () => {
    const { round, oval, cascade, slab } = POT_DIMENSIONS;
    expect(oval.depthCm).toBeLessThan(round.depthCm);
    expect(slab.depthCm).toBeLessThan(oval.depthCm);
    expect(slab.rTopCm).toBeGreaterThan(round.rTopCm);
    expect(cascade.depthCm).toBeGreaterThan(2 * cascade.rTopCm);
    for (const d of Object.values(POT_DIMENSIONS)) {
      expect(d.soilDropCm).toBeLessThan(d.depthCm);
      expect(d.rBotCm).toBeLessThanOrEqual(d.rTopCm);
    }
  });

  it('reads anything that is not a shape as round', () => {
    expect(potShape('slab')).toBe('slab');
    for (const v of ['square', '', 3, undefined, null, {}]) expect(potShape(v)).toBe('round');
  });

  it('cycles round, oval, cascade, slab and labels them', () => {
    expect(POT_SHAPES.map(nextPotShape)).toEqual(['oval', 'cascade', 'slab', 'round']);
    expect(potShapeLabel('cascade')).toBe('Cascade');
  });
});
