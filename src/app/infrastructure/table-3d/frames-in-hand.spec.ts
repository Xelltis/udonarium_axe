import { FramesInHand } from '@axe/infrastructure/table-3d/frames-in-hand';

describe('FramesInHand', () => {
  it('counts the frames a queue has not worked off yet, whether each comes to an end or is given up', async () => {
    const waits: { done: () => void; fail: () => void }[] = [];
    const frames = new FramesInHand({
      device: {
        queue: {
          onSubmittedWorkDone: () =>
            new Promise<undefined>((resolve, reject) => {
              waits.push({ done: () => resolve(undefined), fail: () => reject(new Error('lost')) });
            }),
        },
      },
    });
    expect(frames.count()).toBe(0);
    frames.handed();
    frames.handed();
    expect(frames.count()).toBe(2);

    waits[0].done();
    await Promise.resolve();
    await Promise.resolve();
    expect(frames.count()).toBe(1);
    waits[1].fail();
    await Promise.resolve();
    await Promise.resolve();
    expect(frames.count()).toBe(0);
  });

  function context() {
    const drawn = new Set<object>();
    const fences: object[] = [];
    let isLost = false;
    const gl = {
      SYNC_GPU_COMMANDS_COMPLETE: 0x9117 as const,
      SYNC_STATUS: 0x9114 as const,
      SIGNALED: 0x9119 as const,
      fenceSync: () => {
        const fence = {};
        fences.push(fence);
        return fence as WebGLSync;
      },
      flush: vi.fn(),
      getSyncParameter: (fence: WebGLSync) => (drawn.has(fence) ? 0x9119 : 0x9118),
      deleteSync: vi.fn(),
      isContextLost: () => isLost,
    };
    return { gl, fences, drawn, lose: () => (isLost = true) };
  }

  it('counts the frames a context has not come past the fence of, and lets go of the fences it has', () => {
    const { gl, fences, drawn } = context();
    const frames = new FramesInHand({ gl });
    frames.handed();
    frames.handed();
    expect(frames.count()).toBe(2);
    expect(gl.flush).toHaveBeenCalledTimes(2);

    drawn.add(fences[0]);
    expect(frames.count()).toBe(1);
    expect(gl.deleteSync).toHaveBeenCalledExactlyOnceWith(fences[0]);
  });

  it('waits for nothing of a context that was lost, nor of a way of drawing that tells nothing', () => {
    const { gl, lose } = context();
    const frames = new FramesInHand({ gl });
    frames.handed();
    lose();
    expect(frames.count()).toBe(0);

    const silent = new FramesInHand({});
    silent.handed();
    expect(silent.count()).toBe(0);
  });
});
