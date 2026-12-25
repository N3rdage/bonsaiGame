# Generated assets

The scripts here write the committed assets the game loads. Each is deterministic: a rerun writes the same bytes.

The prototype's sprite spec, [`archive/gamemaker/ART_SPEC.md`](../archive/gamemaker/ART_SPEC.md), is the reference for the sizes the rooms are described in (`src/world/assets.ts`).

## Textures

The 3D world loads sixteen PNG strips from `public/assets/`, each its variants side by side. All are drawn in Inked, the game's art direction; `inked/README.md` is its style spec (the scale rule, knobs, palette, how to keep the wobble varied). A generator imports `createPage`, `finish` and `finishCutOut` from `inked/index.mjs` and `writePng` from `inked/canvas.mjs`.

| Script | Run with | Writes |
|--------|----------|--------|
| `inked/garden.mjs` | `npm run art:garden` | `spr_floor_garden` (3 variants of a 16 x 16 lawn tile), `spr_fence`, `spr_fence_v` (3 variants each, 16 x 16), `spr_fence_corner` (4 corners), `spr_greenhouse_cap` (3 variants, 16 x 8) and `spr_greenhouse_cap_v` (3 variants, 8 x 16) |
| `inked/frontGarden.mjs` | `npm run art:front-garden` | `spr_fence_low`, the front garden's low fence (3 variants, 16 x 16, cut out) |
| `inked/shed.mjs` | `npm run art:shed` | the shed's wall caps, `spr_shed_cap` (16 x 8) and `spr_shed_cap_v` (8 x 16), 3 variants each |
| `inked/houseCaps.mjs` | `npm run art:house-caps` | the lounge's, hallway's and study's wall caps, `spr_<room>_cap` and `spr_<room>_cap_v`, 3 variants each |
| `inked/greenhouse.mjs` | `npm run art:greenhouse` | `spr_greenhouse_wall`, the back wall's face from inside (3 variants, 16 x 48) |
| `inked/viewer.mjs` | `npm run art:viewer` | the 3D viewer's leaf cards (scale, palmate, needle) and bark textures |

`real/juniper.mjs` (`npm run art:real`) is not drawn in Inked: it generates, from seeded noise, the textures of the viewer's Real finish for junipers, maples and pines into `src/viewer/`: `realBark.png` and `realBarkNormal.png` (stringy peeling juniper bark and the normal map of its height field), `realMapleBark.png` and `realMapleBarkNormal.png` (smooth, fine-grained grey maple bark with faint streaks along the grain, lenticel marks and lighter and darker patches, and its gentler normal map), `realPineBark.png` and `realPineBarkNormal.png` (plated, craggy pine bark: staggered plates, long down the grain, with dark fissures between them, and its normal map), `realLeafCards.png` (the leaf atlas, darker: the juniper's whipcord in the scale slot, tight bunches of short cords of scales that each curl back toward their bunch, six bundles of long, hair-thin needles fanning from a short sheath in the needle slot, and small maple leaves of five pointed lobes on thin petioles, clear of the card's middle where a tuft folds it, in the palmate slot), `realGround.png` (a wood slab with the pot's soft shadow), `realBackdrop.png` (a soft studio neutral) and `realPot.png` with `realPotRoughness.png` (the pot atlas and its roughness map: the soil and fired clay in one quarter each, the glaze in the other two).

`inked/house.mjs` holds the drawing the house caps and the greenhouse share. Sizes are logical px at 4 sheet px each.

## Sound, music and models

- `sounds.mjs` (`npm run art:sounds`) synthesises the sound effects, one WAV per key of `SOUND_KEYS` in `src/platform/audio.ts`, into `public/assets/audio/`.
- `music.mjs` (`npm run art:music`) synthesises the ambient loops, one per key of `MUSIC_KEYS`, into the same folder.
- `furnitureGlb.mjs` (`npm run art:furniture`) packs the KayKit furniture models the 3D rooms use into `.glb` files under `src/world3d/`.
- `sitePlan.mjs` (`npm run art:site-plan`) draws the site plan under `docs/site-plan/` from the rooms, doors and windows in `sitePlan.json`, which `src/world/sitePlanDrawing.test.ts` pins to the game's rooms.
