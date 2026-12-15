import {
  DEFAULT_REPLAY_VOICE_MIX,
  isReplayVoiceHeard,
  readReplayVoiceMix,
  replayVoiceGainOf,
  writeReplayVoiceMix,
} from '@axe/domain/voice/replay-voice-mix';
import { withVoicePerson } from '@axe/domain/voice/voice-settings';

describe('the mix of a recording’s voices', () => {
  it('reads the default from nothing, or from what does not parse', () => {
    expect(readReplayVoiceMix(null)).toBe(DEFAULT_REPLAY_VOICE_MIX);
    expect(readReplayVoiceMix('{')).toBe(DEFAULT_REPLAY_VOICE_MIX);
    expect(readReplayVoiceMix('[1]')).toBe(DEFAULT_REPLAY_VOICE_MIX);
  });

  it('reads back what it writes, leaving out each person who sounds as at first', () => {
    const mix = withVoicePerson(withVoicePerson({ level: 60, people: {} }, 'user-a', { volume: 150 }), 'user-b', {
      volume: 100,
      muted: false,
    });

    const written = writeReplayVoiceMix(mix);

    expect(JSON.parse(written)).toEqual({ level: 60, people: { 'user-a': { volume: 150, muted: false } } });
    expect(readReplayVoiceMix(written)).toEqual({ level: 60, people: { 'user-a': { volume: 150, muted: false } } });
  });

  it('keeps the level within its range and falls back to the default for one written wrongly', () => {
    expect(readReplayVoiceMix('{"level":180}').level).toBe(100);
    expect(readReplayVoiceMix('{"level":-5}').level).toBe(0);
    expect(readReplayVoiceMix('{"level":"loud"}').level).toBe(100);
  });

  it('plays each voice at the level of all the voices taken in, and none for one muted', () => {
    const mix = withVoicePerson(withVoicePerson({ level: 50, people: {} }, 'user-a', { volume: 200 }), 'user-b', {
      muted: true,
    });

    expect(replayVoiceGainOf(mix, 'user-a')).toBe(1);
    expect(replayVoiceGainOf(mix, 'user-c')).toBe(0.5);
    expect(replayVoiceGainOf(mix, 'user-b')).toBe(0);
    expect(isReplayVoiceHeard(mix, 'user-b')).toBe(false);
    expect(isReplayVoiceHeard({ ...mix, level: 0 }, 'user-a')).toBe(false);
  });
});
