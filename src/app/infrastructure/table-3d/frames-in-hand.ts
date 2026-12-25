/** What of a way of drawing tells how far the graphics card has come: the queue of WebGPU, or the context of WebGL2. */
interface Backend {
  readonly device?: { readonly queue: Pick<GPUQueue, 'onSubmittedWorkDone'> };
  readonly gl?: Pick<
    WebGL2RenderingContext,
    | 'fenceSync'
    | 'flush'
    | 'getSyncParameter'
    | 'deleteSync'
    | 'isContextLost'
    | 'SYNC_GPU_COMMANDS_COMPLETE'
    | 'SYNC_STATUS'
    | 'SIGNALED'
  >;
}

/**
 * Keeps count of the frames handed to the graphics card that it has not finished drawing. The page hands a
 * frame over and goes on at once, so one that hands them over faster than a slow card draws them has it fall
 * further and further behind what is asked of it, and everything done on the table shows seconds late.
 */
export class FramesInHand {
  private waiting = 0;
  private fences: WebGLSync[] = [];

  constructor(private readonly backend: Backend) {}

  /** Notes that a frame has just been handed over. */
  handed(): void {
    const { device, gl } = this.backend;
    if (device) {
      this.waiting++;
      const finished = () => void this.waiting--;
      device.queue.onSubmittedWorkDone().then(finished, finished);
      return;
    }
    const fence = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!gl || !fence) return;
    gl.flush();
    this.fences.push(fence);
  }

  /** How many it has still to finish; none for a card that was lost, which finishes nothing any more. */
  count(): number {
    const { gl } = this.backend;
    if (gl?.isContextLost()) this.fences = [];
    while (gl && this.fences.length > 0 && gl.getSyncParameter(this.fences[0], gl.SYNC_STATUS) === gl.SIGNALED) {
      gl.deleteSync(this.fences.shift()!);
    }
    return this.waiting + this.fences.length;
  }
}
