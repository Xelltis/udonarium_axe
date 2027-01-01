import { FACING_UP, lyingShare } from '@axe/infrastructure/table-3d/lying-faces';
import { readyThings } from '@axe/infrastructure/table-3d/readying';
import type { Table3dQualityPlan } from '@axe/infrastructure/table-3d/table-3d-quality';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import {
  float,
  max,
  mix,
  mrt,
  normalView,
  output,
  packNormalToRGB,
  pass,
  sample,
  smoothstep,
  unpackRGBToNormal,
  vec4,
} from 'three/tsl';
import {
  BlendMode,
  type Camera,
  type Node,
  NormalBlending,
  type Object3D,
  type PassNode,
  RenderPipeline,
  type Scene,
  Vector2,
  type WebGPURenderer,
} from 'three/webgpu';

/** How strongly the light of what glows spills round it, how far, and from how bright on. */
const BLOOM_STRENGTH = 0.7;
const BLOOM_RADIUS = 0.35;
const BLOOM_THRESHOLD = 0;
/**
 * How much of the spilled light what does not glow itself takes, and how bright a thing glows to take
 * all of it. It is spilled over the screen, whatever stands before what: taken whole by a wall or a piece
 * standing before lit ground, it would lie over them as a haze.
 */
const SPILL_TAKEN_UNLIT = 0.2;
const SPILL_TAKEN_WHOLE_FROM = 0.01;
/** How many samples each pixel of the scene is drawn with, smoothing the edges as the canvas itself does. */
const SAMPLES = 4;
/** How large the shading of corners and creases is worked out, beside the screen. */
const AO_SCALE = 0.5;

const drawingSize = new Vector2();

interface Disposable {
  dispose(): void;
}

/** The count of the frames it draws a renderer keeps to itself, which it may not have yet. */
interface FrameCount {
  readonly _nodes?: { readonly nodeFrame?: { update(): void } } | null;
}

/**
 * Has the renderer take what is drawn next for a frame of its own. The renderer draws the scene's pass
 * of the finishing, and the glow spilled from it, once in a frame, and counts its frames by the page's
 * own; a canvas drawn at once, as for a page whose clock is held, may be drawn more than once before
 * the page's next frame, and a scene drawn again in the same frame would show through the finishing
 * as it was drawn before.
 */
function beginFrame(renderer: WebGPURenderer): void {
  (renderer as unknown as FrameCount)._nodes?.nodeFrame?.update();
}

/**
 * Draws the scene through the finishing the quality the table is drawn at asks for: the light of what
 * glows spilling round it, and at high quality the corners and creases shaded. What glows is the glow
 * given, written on an output of its own for every point of the scene, so a white card is never haloed
 * for being white, and for what lies flat alone, as it is the ground round a lamp that glows. What is
 * drawn through covers the glow of what lies behind it as far as it covers its colour, and no further. A
 * quality that asks for neither draws the scene straight onto the canvas.
 */
export class TablePost {
  private pipeline: RenderPipeline | null = null;
  /** The pass the scene is drawn in through the finishing, while there is any. */
  private scenePass: PassNode | null = null;
  /** What the finishing laid draws into pictures of its own, which are to be let go of with it. */
  private drawing: Disposable[] = [];
  /** What finishings taken down drew into pictures of their own, until the scene has been drawn without them. */
  private outgoing: Disposable[] = [];
  private laidKey = '';

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly glow: Node<'vec3'>
  ) {}

  render(scene: Scene, camera: Camera, plan: Table3dQualityPlan): void {
    this.lay(scene, camera, plan);
    beginFrame(this.renderer);
    if (this.pipeline) this.pipeline.render();
    else this.renderer.render(scene, camera);
    this.letGoOfOutgoing();
  }

  /**
   * Lets go of the pictures of the finishings taken down, which a renderer does not do with its pipeline: each is some as
   * large as the screen and drawn at several samples a pixel, and the finishing changes as often as the last lamp that
   * glows goes out of sight and comes back. It is done once the scene has been drawn through what came after, so that
   * nothing drawn goes by a picture let go of.
   */
  private letGoOfOutgoing(): void {
    for (const one of this.outgoing.splice(0)) one.dispose();
  }

  /**
   * Readies the graphics card to draw things new to the scene through the finishing, drawing nothing,
   * so the frame that first draws them does not stop to build what drawing them asks for. A few are
   * readied one by one, as the dice of a roll, rather than the whole scene with them: readying gives
   * way to the frames being drawn, and on a slow machine a whole scene takes many of them. One taken
   * out of the scene while those before it were readied is passed over: readied after it was disposed
   * of, what the renderer built for it would never be let go of.
   */
  async compileAsync(
    scene: Scene,
    camera: Camera,
    plan: Table3dQualityPlan,
    things: readonly Object3D[]
  ): Promise<void> {
    this.lay(scene, camera, plan);
    const renderer = this.renderer;
    const pass = this.scenePass;
    const whole = () => (pass ? pass.compileAsync(renderer) : renderer.compileAsync(scene, camera));
    const one = (thing: Object3D) => this.throughFinishing(() => renderer.compileAsync(thing, camera, scene));
    await readyThings(things, scene, { one, whole });
  }

  /**
   * Readies the graphics card to draw a thing standing apart from the scene, in a scene of its own, as
   * it would be drawn in the scene through the finishing: a die built ahead of the first that wears
   * its material, which no frame drawn meanwhile shows.
   */
  async compileApart(scene: Scene, camera: Camera, plan: Table3dQualityPlan, thing: Object3D): Promise<void> {
    this.lay(scene, camera, plan);
    await this.throughFinishing(() => this.renderer.compileAsync(thing, camera, scene));
  }

  /**
   * Begins readying the card with the scene's pass of the finishing as what is drawn into, and the
   * outputs it writes, as the frames are drawn. The renderer keeps by what it was told as a readying
   * began, so it is told to draw onto the canvas again as soon as this one has begun: a frame drawn
   * before the readying is over would be drawn into the pass and never seen.
   */
  private throughFinishing<T>(begin: () => Promise<T>): Promise<T> {
    const renderer = this.renderer;
    const pass = this.scenePass;
    const target = renderer.getRenderTarget();
    const mrt = renderer.getMRT();
    if (pass) {
      pass.renderTarget.samples = SAMPLES;
      renderer.getDrawingBufferSize(drawingSize);
      pass.setSize(drawingSize.width, drawingSize.height);
      renderer.setRenderTarget(pass.renderTarget);
      renderer.setMRT(pass.getMRT());
    }
    try {
      return begin();
    } finally {
      renderer.setRenderTarget(target);
      renderer.setMRT(mrt);
    }
  }

  /** Takes the finishing down, so the next frame is drawn plain until it is laid again. */
  dispose(): void {
    this.takeDown();
    this.pipeline = null;
    this.letGoOfOutgoing();
  }

  private takeDown(): void {
    this.pipeline?.dispose();
    this.scenePass = null;
    this.outgoing.push(...this.drawing);
    this.drawing = [];
  }

  /** Builds the finishing again where the camera or the quality asks for another. */
  private lay(scene: Scene, camera: Camera, plan: Table3dQualityPlan): void {
    const key = plan.bloom || plan.ambientOcclusion ? `${camera.uuid}|${plan.bloom}|${plan.ambientOcclusion}` : '';
    if (key === this.laidKey) return;
    this.laidKey = key;
    this.takeDown();
    this.pipeline = key ? this.build(scene, camera, plan) : null;
  }

  private build(scene: Scene, camera: Camera, plan: Table3dQualityPlan): RenderPipeline {
    const scenePass = pass(scene, camera, { samples: SAMPLES });
    this.scenePass = scenePass;
    this.drawing.push(scenePass);
    scenePass.setMRT(
      mrt({
        output,
        glow: vec4(this.glow.mul(lyingShare(FACING_UP)), output.a),
        ...(plan.ambientOcclusion ? { normal: packNormalToRGB(normalView) } : {}),
      }).setBlendMode('glow', new BlendMode(NormalBlending))
    );
    let colour: Node<'vec4'> = scenePass.getTextureNode('output');
    if (plan.ambientOcclusion) {
      const packed = scenePass.getTextureNode('normal');
      const normals = sample((uv) => unpackRGBToNormal(packed.sample(uv)));
      const shading = ao(scenePass.getTextureNode('depth'), normals, camera);
      shading.resolutionScale = AO_SCALE;
      this.drawing.push(shading);
      colour = vec4(colour.rgb.mul(shading.getTextureNode().r), colour.a);
    }
    if (plan.bloom) {
      const glowing = scenePass.getTextureNode('glow');
      const spilled = bloom(glowing, BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD);
      this.drawing.push(spilled);
      const own = max(glowing.r, max(glowing.g, glowing.b));
      const taken = mix(float(SPILL_TAKEN_UNLIT), float(1), smoothstep(0, SPILL_TAKEN_WHOLE_FROM, own));
      colour = vec4(colour.rgb.add(spilled.rgb.mul(taken)), colour.a);
    }
    const pipeline = new RenderPipeline(this.renderer);
    pipeline.outputNode = colour;
    return pipeline;
  }
}
