import {
  type SpeechClip,
  SpeechClipper,
  SpeechResampler,
  type SpeechStretch,
  wavOf,
} from '@axe/core/voice/speech-clip';
import { describe, expect, it } from 'vitest';

/** A rate of 1000 Hz, so that a sample is a millisecond. */
const RATE = 1000;
const SHORTEST_MS = 500;

/** A stretch of `ms` milliseconds, every sample the value given. */
const stretch = (ms: number, value: number) => new Float32Array(ms).fill(value);

describe('SpeechClipper', () => {
  function clipper() {
    const clips: SpeechClip[] = [];
    const cutter = new SpeechClipper(RATE, SHORTEST_MS, (clip) => clips.push(clip));
    let now = 0;
    const feed = (ms: number, kind: SpeechStretch, value = kind === 'voiced' ? 0.5 : 0.01) => {
      now += ms;
      for (let done = 0; done < ms; done += 50) cutter.push(stretch(Math.min(50, ms - done), value), kind, now);
    };
    return { cutter, clips, feed, at: () => now };
  }

  it('cuts a clip at a long enough pause, keeping a little of what came before and after the speech', () => {
    const { clips, feed } = clipper();
    feed(1000, 'quiet', 0.01);
    feed(600, 'voiced');
    feed(700, 'quiet', 0.02);
    expect(clips).toEqual([]);

    feed(100, 'quiet', 0.02);

    expect(clips).toHaveLength(1);
    const samples = clips[0].samples;
    expect(samples.length).toBe(300 + 600 + 300);
    expect(samples[0]).toBeCloseTo(0.01);
    expect(samples[300]).toBeCloseTo(0.5);
    expect(samples[899]).toBeCloseTo(0.5);
    expect(samples[900]).toBeCloseTo(0.02);
    expect(clips[0].endedAt).toBe(1600);
  });

  it('keeps a pause between words inside one clip', () => {
    const { clips, feed } = clipper();
    feed(400, 'voiced');
    feed(700, 'quiet');
    feed(400, 'voiced');
    feed(800, 'quiet');

    expect(clips).toHaveLength(1);
    expect(clips[0].samples.length).toBe(400 + 700 + 400 + 300);
  });

  it('drops a clip with too little speech in it, such as a cough', () => {
    const { clips, feed } = clipper();
    feed(250, 'voiced');
    feed(800, 'quiet');

    expect(clips).toEqual([]);
  });

  it('pads a short clip with silence to the shortest the route takes', () => {
    const { clips, feed } = clipper();
    feed(300, 'voiced');
    feed(50, 'off');

    expect(clips).toHaveLength(1);
    expect(clips[0].samples.length).toBe(SHORTEST_MS);
    expect(clips[0].samples[299]).toBeCloseTo(0.5);
    expect(clips[0].samples[300]).toBe(0);
  });

  it('cuts a long speech every 20 seconds, the rest going in the next clip', () => {
    const { clips, feed } = clipper();
    feed(25_000, 'voiced');

    expect(clips).toHaveLength(1);
    expect(clips[0].samples.length).toBe(20_000);
    feed(800, 'quiet');

    expect(clips).toHaveLength(2);
    expect(clips[1].samples.length).toBe(5_000 + 300);
  });

  it('ends the clip where the sound stops going out, and takes nothing that did not go out', () => {
    const { clips, feed } = clipper();
    feed(500, 'voiced');
    feed(200, 'off', 0.9);

    expect(clips).toHaveLength(1);
    expect(clips[0].samples.length).toBe(500);
    feed(500, 'off', 0.9);
    feed(400, 'voiced');
    feed(800, 'quiet');

    expect(clips).toHaveLength(2);
    expect(Array.from(clips[1].samples).every((sample) => sample !== 0.9)).toBe(true);
    expect(clips[1].samples.length).toBe(400 + 300);
  });

  it('sends what is under way when asked to finish, and nothing after a reset', () => {
    const { cutter, clips, feed } = clipper();
    feed(600, 'voiced');
    cutter.finish();
    expect(clips).toHaveLength(1);

    feed(600, 'voiced');
    cutter.reset();
    cutter.finish();
    expect(clips).toHaveLength(1);
  });
});

describe('SpeechResampler', () => {
  it('brings 48 kHz down to 16 kHz as the mean of each three samples, across stretches', () => {
    const resampler = new SpeechResampler(48_000, 16_000);

    const first = resampler.take(Float32Array.from([0.3, 0.6, 0.9, 0.1]));
    const second = resampler.take(Float32Array.from([0.2, 0.3, 1, 1, 1]));

    expect(Array.from(first)).toEqual([expect.closeTo(0.6)]);
    expect(Array.from(second).map((value) => Number(value.toFixed(4)))).toEqual([0.2, 1]);
  });

  it('gives as many samples out as the rates say over a long run, for a rate that does not divide', () => {
    const resampler = new SpeechResampler(44_100, 16_000);
    let made = 0;
    for (let i = 0; i < 100; i++) made += resampler.take(new Float32Array(441)).length;

    expect(made).toBe(16_000);
  });
});

describe('wavOf', () => {
  it('writes one channel of 16-bit PCM at the rate given, clamping what is too loud', () => {
    const buffer = wavOf(Float32Array.from([0, 1, -1, 2]), 16_000);
    const view = new DataView(buffer);
    const text = (at: number) => String.fromCharCode(...new Uint8Array(buffer, at, 4));

    expect(buffer.byteLength).toBe(44 + 8);
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(view.getUint32(4, true)).toBe(44 + 8 - 8);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint32(28, true)).toBe(32_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767]);
  });
});
