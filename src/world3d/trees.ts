/**
 * Where the 3D world stands its trees, as pure data: the same trees on the
 * spots src/world/treeSprites.ts lays out, turned into plan
 * metres (plan.ts's frame: x east, y south, z up from the floor). The tree's
 * shape is not decided here: the renderer builds it from the tree viewer's
 * mesh builders, so a tree is one model in both.
 */

import type { Season } from '../sim/seasons';
import { potOf, type PotView } from '../sim/pots';
import { treeOnPedestal } from '../sim/tree';
import type { BonsaiTree, GameState } from '../sim/types';
import { matesOf } from '../viewer/forest';
import { treeSprites } from '../world/treeSprites';
import type { Furniture, Room, RoomKey } from '../world/shedRoom';
import { metres, standHeight } from './plan';

/** A tree standing in the room: its feet (the middle of the bottom of the pot, on the surface it stands on) in plan metres. */
export interface TreeStand {
  readonly tree: BonsaiTree;
  /** The pot the tree stands in. */
  readonly pot: PotView;
  /** The other trees in the same pot, drawn with it: a pot is one stand. Empty for a tree alone. */
  readonly mates: readonly BonsaiTree[];
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Changes exactly when the tree's meshes must be rebuilt (`treeKey`). */
  readonly key: string;
}

/**
 * What the tree's meshes are a function of: the tree (its id, `revision`,
 * which every morphology change bumps, and the trunk height, foliage density
 * and pot, which the builders read and growth moves between revisions) and the
 * season the foliage is coloured for. Equal keys mean equal meshes.
 */
export function treeKey(
  tree: BonsaiTree,
  pot: Pick<PotView, 'tier' | 'shape'>,
  season: Season,
  mates: readonly BonsaiTree[] = [],
): string {
  const one = ({ id, revision, trunk, foliageDensity, potPosCm }: BonsaiTree): string =>
    [id, revision, trunk.heightCm, foliageDensity, potPosCm.x, potPosCm.y].join(',');
  return [one(tree), pot.tier, pot.shape, season, ...mates.map(one)].join('|');
}

const contains = (f: Furniture, x: number, y: number): boolean =>
  x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h;

/** The height of the tallest piece of furniture whose rect covers the room px point, metres; the floor, 0, under none. */
function surfaceAt(room: Room, x: number, y: number): number {
  const heights = room.furniture
    .filter((f) => f.flat !== true && contains(f, x, y))
    .map(standHeight);
  return Math.max(0, ...heights);
}

/**
 * A stand for every tree the 2D world draws in `room`: a floor tree where its
 * sprite stands; a displayed tree in the middle of its spot, on the top of the
 * furniture the spot is on, since the sprite's stand on the spot's top edge is
 * a drawing's depth, not a place on the surface.
 */
export function treeStands(state: GameState, room: Room, season: Season): TreeStand[] {
  // A pot's trees are one stand, led by the first of them the room draws.
  const potsSeen = new Set<number>();
  const sprites = treeSprites(state, room).filter(({ tree }) => {
    if (potsSeen.has(tree.potId)) return false;
    potsSeen.add(tree.potId);
    return true;
  });
  return sprites.map((sprite) => {
    const spot =
      sprite.pedestalKey === undefined
        ? undefined
        : room.props.find((p) => p.pedestalKey === sprite.pedestalKey);
    const at = spot ?? sprite;
    const pot = potOf(state, sprite.tree);
    const mates = matesOf(state, sprite.tree);
    return {
      tree: sprite.tree,
      pot,
      mates,
      x: metres(at.x),
      y: metres(at.y),
      z: spot ? surfaceAt(room, spot.x, spot.y) : 0,
      key: treeKey(sprite.tree, pot, season, mates),
    };
  });
}

/** The stands a window onto room `key` draws: that room's own trees, none for the room shown, whose trees the shown room draws itself. */
export function viewStands(
  state: GameState,
  shown: RoomKey,
  key: RoomKey,
  roomOf: (key: RoomKey) => Room,
  season: Season,
): TreeStand[] {
  return key === shown ? [] : treeStands(state, roomOf(key), season);
}

/** A mat marking an empty display spot: its middle on the top of the furniture, in plan metres, where a displayed tree would stand. */
export interface SpotMat {
  /** The spot's `pedestalKey`. */
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A mat for every display spot of `room` (a prop with a `pedestalKey`) that holds no tree, at the stand a tree there would have. */
export function spotMats(state: GameState, room: Room): SpotMat[] {
  return room.props.flatMap((spot) =>
    spot.pedestalKey === undefined || treeOnPedestal(state, spot.pedestalKey) !== undefined
      ? []
      : [
          {
            key: spot.pedestalKey,
            x: metres(spot.x),
            y: metres(spot.y),
            z: surfaceAt(room, spot.x, spot.y),
          },
        ],
  );
}
