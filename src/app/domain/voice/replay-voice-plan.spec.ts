import {
  EMPTY_REPLAY_VOICE_PLAN,
  planReplayVoices,
  replayVoiceCuesOf,
  type ReplayVoiceSpan,
  replayVoiceSpeakers,
} from '@axe/domain/voice/replay-voice-plan';

function span(id: number, startedAt: number, endedAt: number, userId = 'a', space = ''): ReplayVoiceSpan {
  return { id, userId, startedAt, endedAt, space };
}

describe('planReplayVoices', () => {
  it('is empty with no voice between the moments, or with no time between them', () => {
    expect(planReplayVoices([span(1, 0, 1_000)], 2_000, 5_000, 1_000)).toBe(EMPTY_REPLAY_VOICE_PLAN);
    expect(planReplayVoices([span(1, 0, 1_000)], 500, 500, 1_000)).toBe(EMPTY_REPLAY_VOICE_PLAN);
  });

  it('plays a voice where it fell, holding the pause before it to the longest given', () => {
    const plan = planReplayVoices([span(1, 10_000, 13_000, 'a', 'cave')], 9_500, 20_000, 1_000);

    expect(plan.lengthMs).toBe(500 + 3_000);
    expect(plan.parts).toEqual([{ pieceId: 1, userId: 'a', space: 'cave', atMs: 500, offsetMs: 0, durationMs: 3_000 }]);
  });

  it('cuts a long pause where no one speaks to the longest given', () => {
    const plan = planReplayVoices([span(1, 0, 2_000), span(2, 60_000, 61_000)], 0, 100_000, 1_000);

    expect(plan.parts.map((part) => part.atMs)).toEqual([0, 3_000]);
    expect(plan.lengthMs).toBe(4_000);
  });

  it('keeps a pause shorter than the longest as it was', () => {
    const plan = planReplayVoices([span(1, 0, 2_000), span(2, 2_400, 3_000)], 0, 10_000, 1_000);

    expect(plan.parts.map((part) => part.atMs)).toEqual([0, 2_400]);
    expect(plan.lengthMs).toBe(3_000);
  });

  it('plays voices heard together together, the plan running to the end of the last', () => {
    const plan = planReplayVoices([span(1, 1_000, 5_000, 'a'), span(2, 3_000, 8_000, 'b')], 0, 10_000, 500);

    expect(plan.parts).toEqual([
      { pieceId: 1, userId: 'a', space: '', atMs: 500, offsetMs: 0, durationMs: 4_000 },
      { pieceId: 2, userId: 'b', space: '', atMs: 2_500, offsetMs: 0, durationMs: 5_000 },
    ]);
    expect(plan.lengthMs).toBe(7_500);
  });

  it('takes a piece that runs over either moment from where the moments cut it', () => {
    const before = planReplayVoices([span(1, 0, 10_000)], 0, 4_000, 1_000);
    const after = planReplayVoices([span(1, 0, 10_000)], 4_000, 20_000, 1_000);

    expect(before.parts).toEqual([{ pieceId: 1, userId: 'a', space: '', atMs: 0, offsetMs: 0, durationMs: 4_000 }]);
    expect(after.parts).toEqual([{ pieceId: 1, userId: 'a', space: '', atMs: 0, offsetMs: 4_000, durationMs: 6_000 }]);
    expect(before.lengthMs + after.lengthMs).toBe(10_000);
  });

  it('places a piece inside one already heard at its own moment in it', () => {
    const plan = planReplayVoices([span(1, 0, 10_000, 'a'), span(2, 2_000, 3_000, 'b')], 0, 20_000, 1_000);

    expect(plan.parts.find((part) => part.pieceId === 2)?.atMs).toBe(2_000);
    expect(plan.lengthMs).toBe(10_000);
  });
});

describe('replayVoiceCuesOf', () => {
  it('places the voices of each stretch of a video from where it starts, in the space they rang in', () => {
    const spans = [span(1, 1_000, 3_000, 'a', 'cave'), span(2, 12_000, 13_000, 'b')];
    const asked: [number, number][] = [];
    const piecesOf = (fromAt: number, toAt: number) => {
      asked.push([fromAt, toAt]);
      return spans;
    };

    const cues = replayVoiceCuesOf(
      [
        { startMs: 0, fromAt: 0, toAt: 2_000 },
        { startMs: 5_000, fromAt: 2_000, toAt: 20_000 },
      ],
      piecesOf,
      1_000,
      0.8
    );

    expect(asked).toEqual([
      [0, 2_000],
      [2_000, 20_000],
    ]);
    expect(cues).toEqual([
      { pieceId: 1, startMs: 1_000, offsetMs: 0, durationMs: 1_000, gain: 0.8, space: 'cave' },
      { pieceId: 1, startMs: 5_000, offsetMs: 1_000, durationMs: 1_000, gain: 0.8, space: 'cave' },
      { pieceId: 2, startMs: 7_000, offsetMs: 0, durationMs: 1_000, gain: 0.8, space: '' },
    ]);
  });
});

describe('replayVoiceSpeakers', () => {
  it('lists each person once, in the order first heard, under the name of their last piece', () => {
    const speakers = replayVoiceSpeakers([
      { ...span(3, 5_000, 6_000, 'a'), name: 'Alice the Bold' },
      { ...span(1, 1_000, 3_000, 'a'), name: 'Alice' },
      { ...span(2, 2_000, 2_500, 'b'), name: 'Bob' },
    ]);

    expect(speakers).toEqual([
      { userId: 'a', name: 'Alice the Bold', heardMs: 3_000 },
      { userId: 'b', name: 'Bob', heardMs: 500 },
    ]);
  });
});
