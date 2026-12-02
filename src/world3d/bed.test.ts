import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BED, WAKE_SPOT } from '../world/bedroomRoom';
import { BED_TOP, HIPS_ALONG, LIE_HEADING, LIE_HIPS_FORWARD, bedPlace } from './bed';
import { readClips, readGlb } from './glb';
import { metres } from './plan';

const SCALE = 1;
const standing = { x: metres(WAKE_SPOT.x), y: metres(WAKE_SPOT.y), heading: 0 };

describe('the body in the bed', () => {
  it('stands on the floor at blend 0, as the player stands', () => {
    expect(bedPlace(standing, 0, SCALE)).toEqual({ ...standing, z: 0 });
  });

  it('lies with the hips over the mattress centre line, lifted to its top, head to the north wall', () => {
    const lying = bedPlace(standing, 1, SCALE);
    expect(lying.z).toBeCloseTo(0.515625, 6);
    expect(lying.z).toBe(BED_TOP);
    expect(lying.heading).toBeCloseTo(LIE_HEADING, 9);
    // The hips are LIE_HIPS_FORWARD ahead of the origin along the heading.
    const hipsX = lying.x + Math.cos(lying.heading) * LIE_HIPS_FORWARD * SCALE;
    const hipsY = lying.y + Math.sin(lying.heading) * LIE_HIPS_FORWARD * SCALE;
    expect(hipsX).toBeCloseTo(metres(BED.x + BED.w / 2), 9);
    expect(hipsY).toBeCloseTo(metres(BED.y + BED.h * HIPS_ALONG), 9);
  });

  it('blends between the two, turning the short way', () => {
    const half = bedPlace(standing, 0.5, SCALE);
    expect(half.z).toBeCloseTo(BED_TOP / 2, 9);
    expect(half.heading).toBeCloseTo(Math.PI / 4, 9);
  });

  it('lays the hips between 0.45 and 0.7 of the bed, the head toward the north wall', () => {
    const scale = 0.556;
    const lying = bedPlace(standing, 1, scale);
    const hipsY = lying.y + Math.sin(lying.heading) * LIE_HIPS_FORWARD * scale;
    const along = (hipsY - metres(BED.y)) / metres(BED.h);
    expect(along).toBeGreaterThan(0.45);
    expect(along).toBeLessThan(0.7);
    // Facing south, the head is behind the hips: north.
    expect(Math.sin(lying.heading)).toBeGreaterThan(0);
  });

  it('reads Lie_Idle as keying the hips at z +0.119', () => {
    const bytes = readFileSync(new URL('./player/animations.glb', import.meta.url));
    const clips = readClips(
      readGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
    );
    const hips = clips.get('Lie_Idle')?.nodes.get('hips')?.translation;
    expect(hips?.values[2]).toBeCloseTo(0.119, 2);
  });
});
