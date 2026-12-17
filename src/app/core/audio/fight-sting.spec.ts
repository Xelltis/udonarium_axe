import { FIGHT_STING_MEETS, scheduleFightSting } from '@axe/core/audio/fight-sting';

interface Heard {
  readonly starts: number[];
  readonly stops: number[];
  readonly peaks: number[];
  readonly outputs: unknown[];
}

/** Enough of an audio context to schedule the sting on, writing down when its voices sound and where they go. */
function fakeContext(): { context: BaseAudioContext; heard: Heard } {
  const heard: Heard = { starts: [], stops: [], peaks: [], outputs: [] };
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn((value: number) => {
      if (!(value > 0)) throw new RangeError('a level may not come to nothing this way');
      heard.peaks.push(value);
    }),
  });
  const node = (more: object = {}) => ({
    connect: vi.fn((to: unknown) => {
      heard.outputs.push(to);
      return to;
    }),
    ...more,
  });
  const voice = () =>
    node({
      frequency: param(),
      start: (at: number) => heard.starts.push(at),
      stop: (at: number) => heard.stops.push(at),
    });
  const context = {
    sampleRate: 4000,
    createGain: () => node({ gain: param() }),
    createWaveShaper: () => node(),
    createDynamicsCompressor: () =>
      node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createConvolver: () => node(),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createStereoPanner: () => node({ pan: param() }),
    createBufferSource: voice,
    createOscillator: voice,
    createBuffer: (channels: number, length: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { getChannelData: (channel: number) => data[channel] };
    },
  };
  return { context: context as unknown as BaseAudioContext, heard };
}

describe('the sting of a fight beginning', () => {
  it('draws the air in at once, strikes as the two sides meet, and leaves no voice going', () => {
    const { context, heard } = fakeContext();
    scheduleFightSting(context, {} as AudioNode, 10);
    expect(Math.min(...heard.starts)).toBe(10);
    expect(heard.starts.filter((at) => Math.abs(at - 10 - FIGHT_STING_MEETS) < 1e-9).length).toBeGreaterThan(20);
    expect(heard.starts).toHaveLength(heard.stops.length);
    expect(Math.max(...heard.stops)).toBeLessThan(13);
  });

  it('comes out where it is sent, and nowhere else', () => {
    const { context, heard } = fakeContext();
    const channel = { name: 'effects' } as unknown as AudioNode;
    scheduleFightSting(context, channel, 0);
    expect(heard.outputs.filter((to) => to === channel)).toHaveLength(1);
  });
});
