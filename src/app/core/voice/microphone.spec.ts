import { listMicrophones, MicrophoneError, openMicrophone, stopStream } from '@axe/core/voice/microphone';

const OPTIONS = { deviceId: '', echoCancellation: true, noiseSuppression: false, autoGainControl: true };

function stubMediaDevices(devices: Partial<MediaDevices> | undefined): void {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, get: () => devices });
}

describe('the microphone', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');

  afterEach(() => {
    if (original) Object.defineProperty(navigator, 'mediaDevices', original);
    else delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  });

  it('asks for one channel of sound with the cleaning chosen and no picture', async () => {
    const stream = {} as MediaStream;
    const getUserMedia = vi.fn(async () => stream);
    stubMediaDevices({ getUserMedia } as Partial<MediaDevices>);

    await expect(openMicrophone(OPTIONS)).resolves.toBe(stream);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: false, autoGainControl: true },
      video: false,
    });
  });

  it('asks for the device chosen without insisting on it', async () => {
    const getUserMedia = vi.fn(async (_: MediaStreamConstraints) => ({}) as MediaStream);
    stubMediaDevices({ getUserMedia } as Partial<MediaDevices>);

    await openMicrophone({ ...OPTIONS, deviceId: 'mic-2' });

    expect((getUserMedia.mock.calls[0][0].audio as MediaTrackConstraints).deviceId).toEqual({ ideal: 'mic-2' });
  });

  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'missing'],
    ['OverconstrainedError', 'missing'],
    ['NotReadableError', 'busy'],
    ['AbortError', 'busy'],
    ['TypeError', 'failed'],
  ])('tells a %s apart as %s', async (name, trouble) => {
    const refusal = new DOMException('no', name);
    stubMediaDevices({ getUserMedia: vi.fn(async () => Promise.reject(refusal)) } as Partial<MediaDevices>);

    const error = await openMicrophone(OPTIONS).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(MicrophoneError);
    expect((error as MicrophoneError).trouble).toBe(trouble);
    expect((error as MicrophoneError).cause).toBe(refusal);
  });

  it('says the browser has no way to ask where it has no media devices', async () => {
    stubMediaDevices(undefined);

    await expect(openMicrophone(OPTIONS)).rejects.toMatchObject({ trouble: 'unsupported' });
    await expect(listMicrophones()).resolves.toEqual([]);
  });

  it('lists only the microphones, without the ones it cannot name an id for', async () => {
    const all = [
      { kind: 'audioinput', deviceId: 'default', label: '既定' },
      { kind: 'audioinput', deviceId: 'usb', label: 'USB マイク' },
      { kind: 'audiooutput', deviceId: 'speaker', label: 'スピーカー' },
      { kind: 'videoinput', deviceId: 'cam', label: 'カメラ' },
      { kind: 'audioinput', deviceId: '', label: '' },
    ];
    stubMediaDevices({ enumerateDevices: vi.fn(async () => all as MediaDeviceInfo[]) } as Partial<MediaDevices>);

    await expect(listMicrophones()).resolves.toEqual([
      { id: 'default', label: '既定' },
      { id: 'usb', label: 'USB マイク' },
    ]);
  });

  it('lists none where the browser will not say', async () => {
    stubMediaDevices({ enumerateDevices: vi.fn(async () => Promise.reject(new Error('no'))) } as Partial<MediaDevices>);

    await expect(listMicrophones()).resolves.toEqual([]);
  });

  it('stops every track of a stream, and does nothing without one', () => {
    const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];

    stopStream({ getTracks: () => tracks } as unknown as MediaStream);
    stopStream(null);

    expect(tracks.every((track) => track.stop.mock.calls.length === 1)).toBe(true);
  });
});
