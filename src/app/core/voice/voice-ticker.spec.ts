import { startVoiceTicking } from '@axe/core/voice/voice-ticker';

class FakeWorker {
  static made: FakeWorker[] = [];
  readonly posted: unknown[] = [];
  readonly listeners = new Set<() => void>();
  terminated = false;

  constructor() {
    FakeWorker.made.push(this);
  }

  addEventListener(_type: string, listener: () => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: string, listener: () => void): void {
    this.listeners.delete(listener);
  }

  postMessage(message: unknown): void {
    this.posted.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  tick(): void {
    for (const listener of this.listeners) listener();
  }
}

describe('the ticking that keeps the voice call in time', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    FakeWorker.made = [];
  });

  it('keeps time in a worker, asking it to tick at the interval', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const tick = vi.fn();

    const stop = startVoiceTicking(50, tick);
    const worker = FakeWorker.made[0];
    worker.tick();
    worker.tick();

    expect(worker.posted).toEqual([50]);
    expect(tick).toHaveBeenCalledTimes(2);
    stop();
  });

  it('stops hearing the worker and lets it go once stopped', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const tick = vi.fn();

    startVoiceTicking(50, tick)();
    const worker = FakeWorker.made[0];
    worker.tick();

    expect(tick).not.toHaveBeenCalled();
    expect(worker.terminated).toBe(true);
  });

  it('keeps time on the page where no worker can be had, until stopped', () => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', undefined);
    const tick = vi.fn();

    const stop = startVoiceTicking(50, tick);
    vi.advanceTimersByTime(160);
    stop();
    vi.advanceTimersByTime(200);

    expect(tick).toHaveBeenCalledTimes(3);
  });

  it('keeps time on the page where starting a worker throws', () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('refused');
        }
      }
    );
    const tick = vi.fn();

    const stop = startVoiceTicking(100, tick);
    vi.advanceTimersByTime(100);
    stop();

    expect(tick).toHaveBeenCalledTimes(1);
  });
});
