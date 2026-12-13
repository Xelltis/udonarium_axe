import { countFramesAsDrawn } from '@axe/infrastructure/three-kit/canvas-renderer';

/** A loop counting frames as three's does: started once until stopped, asking for frame after frame. */
class FrameLoopDouble {
  frames = 0;
  asked = 0;
  stops = 0;
  animationLoop: (() => void) | null = null;
  private pending = false;

  start(): void {
    if (this.pending) return;
    this.pending = true;
    this.frames++;
    this.asked++;
  }

  stop(): void {
    this.stops++;
    this.pending = false;
  }

  getAnimationLoop(): (() => void) | null {
    return this.animationLoop;
  }

  get running(): boolean {
    return this.pending;
  }
}

function rendererWith(loop: FrameLoopDouble): { _animation: FrameLoopDouble } {
  const renderer = { _animation: loop };
  countFramesAsDrawn(renderer);
  return renderer;
}

async function endOfTask(): Promise<void> {
  await Promise.resolve();
}

describe('countFramesAsDrawn', () => {
  it('lets the loop go at the end of the task that drew, one frame counted however often it drew', async () => {
    const loop = new FrameLoopDouble();
    const renderer = rendererWith(loop);

    renderer._animation.start();
    renderer._animation.start();
    renderer._animation.start();
    expect(loop.running).toBe(true);
    expect(loop.stops).toBe(0);

    await endOfTask();
    expect(loop.running).toBe(false);
    expect(loop.stops).toBe(1);
    expect(loop.frames).toBe(1);
  });

  it('counts a frame again as a later task draws, and lets the loop go again', async () => {
    const loop = new FrameLoopDouble();
    const renderer = rendererWith(loop);
    renderer._animation.start();
    await endOfTask();

    renderer._animation.start();
    expect(loop.frames).toBe(2);
    expect(loop.asked).toBe(2);
    await endOfTask();
    expect(loop.running).toBe(false);
    expect(loop.stops).toBe(2);
  });

  it('keeps the loop of a renderer drawn through setAnimationLoop', async () => {
    const loop = new FrameLoopDouble();
    loop.animationLoop = () => undefined;
    const renderer = rendererWith(loop);

    renderer._animation.start();
    await endOfTask();
    expect(loop.running).toBe(true);
    expect(loop.stops).toBe(0);
  });

  it('leaves a renderer that keeps no such loop as it is', () => {
    const start = (): void => undefined;
    const stop = (): void => undefined;
    const getAnimationLoop = (): null => null;
    const noStart: { _animation: { start?: () => void; stop(): void; getAnimationLoop(): null } } = {
      _animation: { stop, getAnimationLoop },
    };
    const noStop = { _animation: { start, getAnimationLoop } };
    const noLoopToRead = { _animation: { start, stop } };

    for (const renderer of [noStart, noStop, noLoopToRead, { _animation: null }, {}]) {
      expect(() => countFramesAsDrawn(renderer)).not.toThrow();
    }
    expect(noStart._animation.start).toBeUndefined();
    expect(noStop._animation.start).toBe(start);
    expect(noLoopToRead._animation.start).toBe(start);
  });
});
