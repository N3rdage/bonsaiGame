// The house rooms' wall caps, drawn in Inked (art/inked/README.md) and written
// to public/assets/, sizes in logical px:
//   spr_lounge_cap, spr_hallway_cap, spr_study_cap
//                           3 variants of the south wall's 8 px cap, 16 wide
//   spr_lounge_cap_v, spr_hallway_cap_v, spr_study_cap_v
//                           3 variants of the side walls' 8 px cap, 16 tall
// Each variant is on its own page and seed, joined into one strip, with its
// origin where its run starts in its room. Everything is seeded: a rerun
// reproduces the PNGs byte for byte.

import { capTile, variants, writeSheets } from './house.mjs';

/**
 * Per room: the seeds of its south and side caps (one per variant), the
 * origins where each run starts, and where each variant's crack runs along
 * its 16 px.
 */
const ROOMS = {
  lounge: {
    cap: [0x7a30, 0x7a31, 0x7a32],
    capV: [0x7a40, 0x7a41, 0x7a42],
    origin: [152, 208],
    originV: [152, 16],
    cracks: [4, 11, 8],
  },
  hallway: {
    cap: [0x7b20, 0x7b21, 0x7b22],
    capV: [0x7b30, 0x7b31, 0x7b32],
    origin: [184, 208],
    originV: [184, 96],
    cracks: [10, 5, 13],
  },
  study: {
    cap: [0x7c20, 0x7c21, 0x7c22],
    capV: [0x7c30, 0x7c31, 0x7c32],
    origin: [152, 208],
    originV: [152, 16],
    cracks: [12, 6, 3],
  },
};

writeSheets(
  Object.entries(ROOMS).flatMap(([name, room]) => [
    [
      `spr_${name}_cap`,
      () => variants((i) => capTile(room.cap[i], false, room.origin, room.cracks[i])),
    ],
    [
      `spr_${name}_cap_v`,
      () => variants((i) => capTile(room.capV[i], true, room.originV, room.cracks[i])),
    ],
  ]),
);
