/**
 * The world's light on a StandardMaterial, as a material plugin. The plugin is
 * chosen over a ramp texture because StandardMaterial has no gradient-map
 * slot, and over a custom material because a plugin leaves the material's
 * vertex colours, thin instances and receive-shadows path as they are. It
 * replaces only the last step of the lit colour: the base colour (palette wash,
 * texture or vertex colour) times a hemisphere fill (the ground's colour below,
 * the sky's above, so a shadow has a hue; dimmer in cast shadow) plus the sun
 * through the soft ramp of `look.ts` for the signed N.L (which Babylon's own
 * diffuse term clamps away) times the shadow map's factor. The world has one
 * directional light; the fill stands in for the rest of the sky and the room.
 */

import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { LOOK, rampGlsl, type Rgb } from './look';
import type { Vec3 } from './meshes';
import { MAX_LAMPS, type LampGlow } from './roomLight';

/** The light every look material reads each time it binds: the renderer owns one and changes it in place. */
export interface LightState {
  /** The unit vector toward the sun in Babylon's frame. */
  toLight: Vec3;
  sun: Rgb;
  sky: Rgb;
  ground: Rgb;
  /** The lit lamps, at most `MAX_LAMPS`: soft point glows added to the lit colour, casting no shadow. */
  lamps: readonly LampGlow[];
}

const UNIFORMS = ['vLookToLight', 'vLookSun', 'vLookSky', 'vLookGround'] as const;
/** Each lamp slot's two vec4s: the position with the reach, and the colour with its fourth float unused. */
const LAMP_SLOTS = Array.from({ length: MAX_LAMPS }, (_, slot) => ({
  at: `vLookLamp${String(slot)}At`,
  colour: `vLookLamp${String(slot)}Colour`,
}));
const LAMP_UNIFORMS = LAMP_SLOTS.flatMap(({ at, colour }) => [at, colour]);

class LookPlugin extends MaterialPluginBase {
  constructor(
    material: Material,
    private readonly light: LightState,
  ) {
    super(material, 'Look', 200, { LOOK: false }, true, true);
  }

  override getClassName(): string {
    return 'LookPlugin';
  }

  override prepareDefines(defines: MaterialDefines): void {
    defines.LOOK = true;
  }

  override getUniforms(): {
    ubo: { name: string; size: number; type: string }[];
    fragment: string;
  } {
    return {
      ubo: [
        ...UNIFORMS.map((name) => ({ name, size: 3, type: 'vec3' })),
        ...LAMP_UNIFORMS.map((name) => ({ name, size: 4, type: 'vec4' })),
      ],
      fragment: [
        ...UNIFORMS.map((name) => `uniform vec3 ${name};`),
        ...LAMP_UNIFORMS.map((name) => `uniform vec4 ${name};`),
      ].join('\n'),
    };
  }

  override bindForSubMesh(uniformBuffer: UniformBuffer): void {
    const { toLight, sun, sky, ground, lamps } = this.light;
    LAMP_SLOTS.forEach(({ at, colour }, slot) => {
      const lamp = lamps[slot];
      const { x, y, z } = lamp?.position ?? { x: 0, y: 0, z: 0 };
      uniformBuffer.updateFloat4(at, x, y, z, lamp?.reach ?? 1);
      uniformBuffer.updateFloat4(colour, ...(lamp?.colour ?? [0, 0, 0]), 0);
    });
    uniformBuffer.updateFloat3('vLookToLight', toLight.x, toLight.y, toLight.z);
    uniformBuffer.updateFloat3('vLookSun', ...sun);
    uniformBuffer.updateFloat3('vLookSky', ...sky);
    uniformBuffer.updateFloat3('vLookGround', ...ground);
  }

  /** Called by the base constructor before this class's fields exist, so it reads only the look's constants. */
  override getCustomCode(shaderType: string): Record<string, string> | null {
    if (shaderType !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `${rampGlsl()}
        vec3 lookLamp(vec4 at, vec4 colour, vec3 position, vec3 normal) {
          vec3 offset = at.xyz - position;
          float falloff = 1.0 - clamp(length(offset) / at.w, 0.0, 1.0);
          float facing = clamp(dot(normal, normalize(offset)) * 0.5 + 0.5, 0.0, 1.0);
          return colour.rgb * (falloff * falloff * facing);
        }`,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        vec3 lookN = normalize(normalW);
        vec3 lookFill = mix(vLookGround, vLookSky, lookN.y * 0.5 + 0.5) * mix(${LOOK.shadowFill.toFixed(5)}, 1.0, shadow);
        vec3 lookLamps = ${LAMP_SLOTS.map(({ at, colour }) => `lookLamp(${at}, ${colour}, vPositionW, lookN)`).join(' + ')};
        color.rgb = baseColor.rgb * diffuseColor * (lookFill + lookLamps + vLookSun * lookRamp(dot(lookN, vLookToLight)) * shadow) + emissiveColor;`,
    };
  }
}

/** Lights `material` with the look, reading `light` as it stands at each draw. */
export function lookLit(material: Material, light: LightState): void {
  new LookPlugin(material, light);
}
