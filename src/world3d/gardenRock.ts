/**
 * The rock lying in the back garden's lawn (src/world/gardenRoom.ts
 * `GARDEN_ROCK`), as pure data: the tree viewer's rock builder
 * (src/viewer/rockMesh.ts) brings its craggy dome, at its real size, and
 * `worldMeshData` puts it in the world's frame. It is drawn while the live
 * room carries its prop, so it is gone once found.
 */

import type { Rock } from '../sim/types';
import { buildRockMesh } from '../viewer/rockMesh';
import { GARDEN_ROCK } from '../world/gardenRoom';
import type { Room } from '../world/shedRoom';
import { metres } from './plan';
import { worldMeshData, type WorldMeshData } from './treeMeshes';

/** The garden rock's look: 14 cm across and 7 cm tall, in the shop's rock bands (rock.ts), and the seed of its crags. */
export const GARDEN_ROCK_LOOK: Rock = { heightCm: 7, widthCm: 14, seed: 41 };

/** The garden rock's mesh in Babylon's frame and metres, its foot on y 0 about its middle. */
export function gardenRockMeshData(): WorldMeshData {
  return worldMeshData(buildRockMesh({ rock: GARDEN_ROCK_LOOK }));
}

/** Where `room`'s garden rock lies, its middle on the lawn in plan metres; undefined when the room has none (any room but the garden, or once it is found). */
export function gardenRockAt(room: Room): { x: number; y: number; z: number } | undefined {
  const prop = room.props.find((p) => p.key === GARDEN_ROCK.key);
  return prop === undefined ? undefined : { x: metres(prop.x), y: metres(prop.y), z: 0 };
}
