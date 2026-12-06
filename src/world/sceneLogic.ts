import { carriedTree } from '../sim/tree';
import type { GameState, PlaceableKind } from '../sim/types';
import { ghostFootprint, placementCheck } from './placement';
import type { Facing } from './player';
import type { Rect, Room } from './shedRoom';
import { treeLabel } from './treeSprites';

/** The placement ghost: the footprint on the tile the player faces and whether its kind can go down there. */
export interface PlacementGhost {
  rect: Rect;
  check: ReturnType<typeof placementCheck>;
}

/** The HUD's carry line: `Carrying: <label>` for the carried tree, empty when nothing is carried. */
export function carryLine(state: GameState): string {
  const carried = carriedTree(state);
  return carried ? `Carrying: ${treeLabel(carried)}` : '';
}

/** The ghost for `kind` at the player's facing tile in `room`, with the placement check of its footprint. */
export function placementGhost(
  kind: PlaceableKind,
  room: Room,
  state: GameState,
  player: { x: number; y: number; facing: Facing },
): PlacementGhost {
  const rect = ghostFootprint(kind, player);
  const check = placementCheck(room, state, kind, rect.x, rect.y, player);
  return { rect, check };
}

/** Whether the ghost shows: there is one, the 3D viewer is closed and no modal panel is open. */
export function ghostShown(
  ghost: PlacementGhost | undefined,
  viewerOpen: boolean,
  modalOpen: boolean,
): boolean {
  return ghost !== undefined && !viewerOpen && !modalOpen;
}
