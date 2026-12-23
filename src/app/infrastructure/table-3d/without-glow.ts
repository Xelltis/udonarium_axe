import { mrt, output, vec4 } from 'three/tsl';
import type { MRTNode } from 'three/webgpu';

/** What the picture a scene is drawn into goes by where that is the canvas, with no finishing to go through. */
const CANVAS = '';

/**
 * What a material writes that gives off none of the light a table glows with, and covers the glow of what is behind it
 * as far as it covers its colour (see `TablePost`). It writes its colour as well where the scene is drawn straight onto
 * the canvas, which has no place for the glow: told of the glow alone, a material draws nothing there.
 */
export function withoutGlow(): MRTNode {
  return mrt({ [CANVAS]: output, glow: vec4(0, 0, 0, output.a) });
}
