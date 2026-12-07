/**
 * A polygon offset laid on a material for one draw and taken off after it. Pure: it touches only the two
 * numbers it is given, so it holds for any material with them (Babylon's `Material`).
 */

/** The part of a material this touches: its polygon offset, factor and units. */
export interface DepthOffset {
  zOffset: number;
  zOffsetUnits: number;
}

/**
 * The materials offset now, each with its own offset to go back to. `lay` sets a material's offset to its
 * own plus the one given, never on top of one laid before, so a draw that was started but never finished
 * (Babylon returns from a mesh's render, after its before-render hooks, while its material is not ready, and
 * so never runs its after-render hooks) cannot make the offset grow. `lift` puts one back; `liftAll` puts back
 * every one still laid, once a frame, so a missed `lift` lasts no longer than that frame.
 */
export class DepthOffsets {
  private readonly own = new Map<DepthOffset, readonly [number, number]>();

  lay(material: DepthOffset, offset: number): void {
    let own = this.own.get(material);
    if (own === undefined) {
      own = [material.zOffset, material.zOffsetUnits];
      this.own.set(material, own);
    }
    material.zOffset = own[0] + offset;
    material.zOffsetUnits = own[1] + offset;
  }

  lift(material: DepthOffset): void {
    const own = this.own.get(material);
    if (own === undefined) return;
    material.zOffset = own[0];
    material.zOffsetUnits = own[1];
    this.own.delete(material);
  }

  liftAll(): void {
    for (const material of [...this.own.keys()]) this.lift(material);
  }
}
