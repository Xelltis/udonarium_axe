import { makeReplayVideoVoices, REPLAY_VIDEO_VOICE_GAIN } from '@axe/application/voice/replay-video-voice-maker';
import type { ReplayVoicePiece } from '@axe/core/voice/replay-voice-store';
import type { VoiceChainMaker } from '@axe/core/voice/voice-outlet';
import { voiceRoomChainOf } from '@axe/domain/voice/voice-room-space';

function piece(id: number, userId: string, startedAt: number, endedAt: number, space = ''): ReplayVoicePiece {
  return { id, recordingId: 7, userId, name: userId, startedAt, endedAt, space, type: 'audio/webm', byteSize: 1 };
}

describe('makeReplayVideoVoices', () => {
  const read = async (pieceId: number) => new Blob([`piece ${pieceId}`]);

  it('says how long the voices between two moments take, with each pause held to eight seconds', () => {
    const voices = makeReplayVideoVoices(
      7,
      [piece(2, 'fox', 40_000, 41_000), piece(1, 'cat', 1_000, 3_000), piece(3, 'cat', 70_000, 75_000)],
      read
    );

    expect(voices.recordingId).toBe(7);
    expect(voices.heardMsOf(0, 60_000)).toBe(1_000 + 2_000 + 8_000 + 1_000);
    expect(voices.heardMsOf(Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY)).toBe(
      8_000 * 3 + 2_000 + 1_000 + 5_000
    );
    expect(voices.heardMsOf(42_000, 69_000)).toBe(0);
  });

  it('finds a long piece begun well before the stretch it runs into', () => {
    const voices = makeReplayVideoVoices(7, [piece(1, 'cat', 0, 30_000), piece(2, 'fox', 29_000, 29_500)], read);

    expect(voices.heardMsOf(29_000, 40_000)).toBe(1_000);
  });

  it('places the voices of each stretch from where it starts in the video', () => {
    const voices = makeReplayVideoVoices(
      7,
      [piece(1, 'cat', 1_000, 3_000, 'cave'), piece(2, 'fox', 12_000, 13_000)],
      read
    );

    const cues = voices.cuesOf([
      { startMs: 0, fromAt: 0, toAt: 2_000 },
      { startMs: 5_000, fromAt: 2_000, toAt: 20_000 },
    ]);

    expect(cues).toEqual([
      { pieceId: 1, startMs: 1_000, offsetMs: 0, durationMs: 1_000, gain: REPLAY_VIDEO_VOICE_GAIN, space: 'cave' },
      { pieceId: 1, startMs: 5_000, offsetMs: 1_000, durationMs: 1_000, gain: REPLAY_VIDEO_VOICE_GAIN, space: 'cave' },
      {
        pieceId: 2,
        startMs: 5_000 + 1_000 + 8_000,
        offsetMs: 0,
        durationMs: 1_000,
        gain: REPLAY_VIDEO_VOICE_GAIN,
        space: '',
      },
    ]);
  });

  it('reads a piece as its bytes, and nothing for one that cannot be read', async () => {
    const voices = makeReplayVideoVoices(7, [], async (pieceId) => (pieceId === 1 ? new Blob(['abc']) : null));

    expect(new TextDecoder().decode((await voices.mixing.read(1))!)).toBe('abc');
    expect(await voices.mixing.read(2)).toBeNull();
  });

  it('sends a voice of no space straight out, and one of a space through the chain that rings as it does', async () => {
    const applied: unknown[] = [];
    const made: [unknown, unknown][] = [];
    const loadChain = vi.fn(async (): Promise<VoiceChainMaker> => (_context, input, output) => {
      made.push([input, output]);
      return { apply: async (plan) => void applied.push(plan), dispose: () => undefined };
    });
    const input = { kind: 'input' };
    const context = { createGain: () => input } as unknown as BaseAudioContext;
    const output = { kind: 'output' } as unknown as AudioNode;
    const voices = makeReplayVideoVoices(7, [], read, loadChain);

    expect(await voices.mixing.spaceOf(context, '', output)).toBe(output);
    expect(await voices.mixing.spaceOf(context, 'none', output)).toBe(output);
    expect(loadChain).not.toHaveBeenCalled();

    expect(await voices.mixing.spaceOf(context, 'chapel', output)).toBe(input);
    expect(made).toEqual([[input, output]]);
    expect(applied).toEqual([voiceRoomChainOf('chapel')]);
  });

  it('says how long a space rings on after a voice ends', () => {
    const voices = makeReplayVideoVoices(7, [], read);

    expect(voices.mixing.tailOf('')).toBe(0);
    expect(voices.mixing.tailOf('chapel')).toBe(4.5);
    expect(voices.mixing.tailOf('echo')).toBeGreaterThan(2);
  });
});
