import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../sim/scenarios';
import { SEASONS } from '../sim/seasons';
import type { BonsaiTree, PotShape, PotTier } from '../sim/types';
import { buildFoliageMesh } from './foliageMesh';
import type { MeshArrays } from './meshArrays';
import { buildPotGeometry } from './potGeometry';
import { VIEWER_FIXTURES } from './viewerFixtures';

/** FNV-1a over the raw bytes of every array of a mesh, so any change to any vertex changes it. */
function digest(mesh: MeshArrays): string {
  let h = 0x811c9dc5;
  for (const a of [mesh.positions, mesh.normals, mesh.colors, mesh.uvs]) {
    for (const byte of new Uint8Array(a.buffer, a.byteOffset, a.byteLength)) {
      h = Math.imul(h ^ byte, 0x01000193) >>> 0;
    }
  }
  return `${String(mesh.positions.length / 3)}:${h.toString(16)}`;
}

function scenarioTree(): BonsaiTree {
  const tree = SCENARIOS['ramified-juniper'].build().trees[0];
  if (!tree) throw new Error('no tree');
  return tree;
}

describe('the Inked meshes are pinned', () => {
  it('foliage of the ramified juniper, per season', () => {
    const tree = scenarioTree();
    expect(SEASONS.map((s) => digest(buildFoliageMesh(tree, s)))).toEqual([
      '4572:c3143517',
      '4572:a0bba93f',
      '4572:a0bba93f',
      '4572:61ee437f',
    ]);
  });

  it('foliage of the maple, pine and twigs fixtures in summer', () => {
    expect(
      (['maple', 'pine', 'twigs'] as const).map((k) =>
        digest(buildFoliageMesh(VIEWER_FIXTURES[k]().tree, 'summer')),
      ),
    ).toEqual(['1344:b47cb334', '2484:54fa9ea6', '2376:3c525318']); // pine fixture 18 cm: its needles are sqrt(k) the full size (maple and twigs fixtures 20 cm scale by k)
  });

  it('the pot geometry of each tier and shape', () => {
    const cases: [PotTier, PotShape][] = [
      [0, 'round'],
      [1, 'round'],
      [0, 'oval'],
      [1, 'oval'],
      [0, 'cascade'],
      [0, 'slab'],
    ];
    expect(cases.map(([t, s]) => digest(buildPotGeometry(t, s)))).toEqual([
      '672:af9fd7e1',
      '792:911937c1',
      '672:ebbccff3',
      '792:ee910f7',
      '672:be94b0b3',
      '672:68582ff7',
    ]);
  });
});
