import { describe, expect, it } from 'vitest';
import { createNewGameState } from '../sim/state';
import { pickUpTree } from '../sim/tree';
import { GREENHOUSE_ROOM } from './greenhouseRoom';
import { ghostFootprint } from './placement';
import { carryLine, ghostShown, placementGhost } from './sceneLogic';
import { SHED_ROOM } from './shedRoom';
import { treeLabel } from './treeSprites';

describe('carryLine', () => {
  it('is empty when nothing is carried', () => {
    expect(carryLine(createNewGameState())).toBe('');
  });

  it('names the carried tree', () => {
    const state = createNewGameState();
    const tree = state.trees[0];
    if (tree === undefined) throw new Error('a new game has its starter tree');
    expect(pickUpTree(state, tree)).toBe(true);
    expect(carryLine(state)).toBe(`Carrying: ${treeLabel(tree)}`);
  });
});

describe('placementGhost', () => {
  const player = { x: 144, y: 96, facing: 'right' as const };

  it('is the facing tile and ok where the kind can go down', () => {
    const state = createNewGameState();
    const ghost = placementGhost('pedestal', GREENHOUSE_ROOM, state, player);
    expect(ghost.rect).toEqual(ghostFootprint('pedestal', player));
    expect(ghost.check).toBe('ok');
  });

  it('carries the refusal where the room takes no furniture', () => {
    const state = createNewGameState();
    const ghost = placementGhost('pedestal', SHED_ROOM, state, player);
    expect(ghost.rect).toEqual(ghostFootprint('pedestal', player));
    expect(ghost.check).toBe('not here');
  });
});

describe('ghostShown', () => {
  const ghost = placementGhost('pedestal', GREENHOUSE_ROOM, createNewGameState(), {
    x: 240,
    y: 174,
    facing: 'down',
  });

  it('shows only with a ghost, the viewer closed and no modal panel', () => {
    expect(ghostShown(undefined, false, false)).toBe(false);
    expect(ghostShown(ghost, true, false)).toBe(false);
    expect(ghostShown(ghost, false, true)).toBe(false);
    expect(ghostShown(ghost, true, true)).toBe(false);
    expect(ghostShown(ghost, false, false)).toBe(true);
  });
});
