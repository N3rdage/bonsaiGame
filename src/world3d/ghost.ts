/**
 * The placement ghost in the 3D world: the footprint of the item being put
 * down, a flat translucent quad just above the floor, green where it can go
 * and red where it is refused. Pure: the 2D rect and the verdict of the
 * placement check (`ghostFootprint` and `placementCheck`, which the HUD prompt
 * uses too) go in; the quad's centre, size and colour come out in plan metres.
 */
import { metres } from './plan';

/** The ghost's colour where its kind can go down (0xRRGGBB), the 2D ghost's. */
export const GHOST_OK = 0x5ad26a;
/** The ghost's colour where it is refused (0xRRGGBB), the 2D ghost's. */
export const GHOST_REFUSED = 0xd25a5a;
/** How opaque the quad is. */
export const GHOST_ALPHA = 0.45;
/** The quad's height above the floor, metres: over a rug (`FLAT_THICKNESS`), under anything standing. */
export const GHOST_LIFT = 0.03;

/** A footprint in room px, as the test hook reports it, and whether the item can go there. */
export interface GhostRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly ok: boolean;
}

/** The quad: its centre in plan metres (x east, y south, z up), its size and its colour. */
export interface GhostQuad {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** East-west size, metres. */
  readonly w: number;
  /** North-south size, metres. */
  readonly d: number;
  readonly colour: number;
  readonly alpha: number;
}

/** The quad for a footprint (room px, top-left) and its verdict. */
export function ghostQuad(rect: GhostRect): GhostQuad {
  return {
    x: metres(rect.x + rect.w / 2),
    y: metres(rect.y + rect.h / 2),
    z: GHOST_LIFT,
    w: metres(rect.w),
    d: metres(rect.h),
    colour: rect.ok ? GHOST_OK : GHOST_REFUSED,
    alpha: GHOST_ALPHA,
  };
}

/** A colour as unit red, green and blue. */
export function colourRgb(colour: number): readonly [number, number, number] {
  return [((colour >> 16) & 255) / 255, ((colour >> 8) & 255) / 255, (colour & 255) / 255];
}
