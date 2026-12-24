import { mix, normalWorld } from 'three/tsl';
import { HemisphereLight, HemisphereLightNode, type Node, type NodeBuilder } from 'three/webgpu';

/**
 * The light of the sky above and of the ground under it, which falls on a face by the way that looks and is mirrored
 * in none. The library's own is mirrored in whatever has any gleam to it as well, which greys what is dark and gleams,
 * a black die among them; and what is to mirror the sky here is given that by itself (see `SkyMirror`).
 */
export class MatteSkyLight extends HemisphereLight {}

/** How the scene is lit by a {@link MatteSkyLight}: the light falling on a face alone, with none of it thrown back. */
class MatteSkyLightNode extends HemisphereLightNode {
  override setup(builder: NodeBuilder): undefined {
    const { irradiance } = builder.context as { irradiance: Node<'vec3'> };
    const { colorNode } = this as unknown as { colorNode: Node<'vec3'> };
    const up = this.lightDirectionNode as Node<'vec3'>;
    const above = normalWorld.dot(up).mul(0.5).add(0.5);
    irradiance.addAssign(mix(this.groundColorNode as Node<'vec3'>, colorNode, above));
  }
}

MatteSkyLight.registerNode(MatteSkyLightNode);
