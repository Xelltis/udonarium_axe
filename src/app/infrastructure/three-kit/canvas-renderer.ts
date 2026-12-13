import { WebGPURenderer } from 'three/webgpu';

/** How a renderer is made on a canvas. */
export interface CanvasRendererOptions {
  /** Whether the canvas is see-through, clearing to nothing rather than to its background. */
  readonly alpha: boolean;
  /** The colour a canvas that is not see-through clears to; black where none is given. */
  readonly background?: number;
  /** Whether to draw through WebGL2 even where WebGPU is to be had. */
  readonly forceWebGL?: boolean;
}

/**
 * A renderer readied on a canvas, through WebGPU where it can draw and WebGL2 elsewhere:
 * antialiased, and clearing to nothing where it is see-through or to its background otherwise.
 * It counts its frames only as it draws them (see {@link countFramesAsDrawn}).
 */
export async function createCanvasRenderer(
  canvas: HTMLCanvasElement,
  options: CanvasRendererOptions
): Promise<WebGPURenderer> {
  const renderer = new WebGPURenderer({
    canvas,
    antialias: true,
    alpha: options.alpha,
    forceWebGL: options.forceWebGL,
  });
  await renderer.init();
  renderer.setClearColor(options.background ?? 0x000000, options.alpha ? 0 : 1);
  countFramesAsDrawn(renderer);
  return renderer;
}

/** The loop three keeps a renderer's frames counted by, as far as it is let go of here. */
interface FrameLoop {
  start(): void;
  stop(): void;
  getAnimationLoop(): unknown;
}

/**
 * Has a renderer count a frame for each task that draws, rather than for every frame the screen
 * shows. Three starts a loop of its own as a renderer draws, and keeps it asking for frame after
 * frame from then on, only to count them and to read the clock: a page with nothing moving on it was
 * woken every frame. The loop is let go of at the end of the task that drew, and the next drawing
 * starts it again, the clock read afresh, so all a task draws is drawn as one frame, as it was. A
 * renderer drawn through `setAnimationLoop` keeps its loop. Where three keeps no such loop, the
 * renderer is left as it is.
 */
export function countFramesAsDrawn(renderer: object): void {
  const loop = (renderer as { _animation?: Partial<FrameLoop> })._animation;
  if (
    typeof loop?.start !== 'function' ||
    typeof loop.stop !== 'function' ||
    typeof loop.getAnimationLoop !== 'function'
  ) {
    return;
  }
  const { start, stop, getAnimationLoop } = loop as FrameLoop;
  let lettingGo = false;
  loop.start = function (this: FrameLoop) {
    start.call(this);
    if (lettingGo) return;
    lettingGo = true;
    queueMicrotask(() => {
      lettingGo = false;
      if (getAnimationLoop.call(this) === null) stop.call(this);
    });
  };
}
