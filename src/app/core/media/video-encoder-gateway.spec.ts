import { Logger } from '@axe/core/logging/logger';
import type { VideoEncodeRequest } from '@axe/core/media/video-encoder';
import { VideoEncoderGateway } from '@axe/core/media/video-encoder-gateway';
import { BorrowedGlobals } from '@axe/testing/borrowed-globals';
import { loadedBy } from '@axe/testing/module-imports';

describe('VideoEncoderGateway', () => {
  const borrowed = new BorrowedGlobals();
  const gateway = new VideoEncoderGateway();
  let canvases: [number, number][];

  class NoContextCanvas {
    constructor(width: number, height: number) {
      canvases.push([width, height]);
    }
    getContext(): null {
      return null;
    }
  }

  function request(): VideoEncodeRequest {
    return { width: 64, height: 36, fps: 30, frameCount: 1, paint: vi.fn() };
  }

  function lendWebCodecs(): void {
    borrowed.lend('VideoEncoder', class {});
    borrowed.lend('VideoFrame', class {});
    borrowed.lend('OffscreenCanvas', NoContextCanvas);
  }

  function takeEveryEncoderAway(): void {
    for (const name of ['VideoEncoder', 'VideoFrame', 'OffscreenCanvas', 'MediaRecorder'])
      borrowed.lend(name, undefined);
  }

  beforeEach(() => {
    canvases = [];
  });

  afterEach(() => {
    borrowed.giveBack();
    vi.restoreAllMocks();
  });

  it('loads neither encoder with itself, so neither is in the code the page starts with', () => {
    const loaded = loadedBy('src/app/core/media/video-encoder-gateway.ts');

    expect(loaded).not.toContain('@axe/core/media/video-encoder');
    expect(loaded).not.toContain('@axe/core/media/media-recorder-encoder');
  });

  it('tells whether a video can be made, and how, before either encoder is fetched', () => {
    lendWebCodecs();
    expect(gateway.isSupported).toBe(true);
    expect(gateway.isRealtimeOnly).toBe(false);

    takeEveryEncoderAway();
    expect(gateway.isSupported).toBe(false);
    expect(gateway.isRealtimeOnly).toBe(false);
  });

  it('fetches the WebCodecs encoder with the first video in a browser that has it', async () => {
    lendWebCodecs();

    await expect(gateway.encode(request())).resolves.toBeNull();
    expect(canvases).toEqual([[64, 36]]);
  });

  it('fetches the real-time recorder with the first video in a browser without WebCodecs', async () => {
    takeEveryEncoderAway();
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    await expect(gateway.encode(request())).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith('[MediaRecorder] この環境では動画を書き出せません');
    expect(canvases).toEqual([]);
  });
});
