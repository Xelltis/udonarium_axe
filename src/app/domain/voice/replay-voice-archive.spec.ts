import {
  readReplayVoiceIndex,
  replayVoiceFileName,
  type ReplayVoiceIndexEntry,
  writeReplayVoiceIndex,
} from '@axe/domain/voice/replay-voice-archive';

const entry: ReplayVoiceIndexEntry = {
  file: '000000.webm',
  userId: 'cat',
  name: 'ねこ',
  startedAt: 1_000,
  endedAt: 3_000,
  space: 'cave',
  type: 'audio/webm;codecs=opus',
};

describe('replay-voice-archive', () => {
  it('names each piece’s file by its place, ending as its kind of file does', () => {
    expect(replayVoiceFileName(0, 'audio/webm;codecs=opus')).toBe('000000.webm');
    expect(replayVoiceFileName(12, 'audio/ogg;codecs=opus')).toBe('000012.ogg');
    expect(replayVoiceFileName(3, 'audio/mp4')).toBe('000003.m4a');
    expect(replayVoiceFileName(4, '')).toBe('000004.bin');
  });

  it('reads back the list it wrote', () => {
    expect(readReplayVoiceIndex(writeReplayVoiceIndex([entry]))).toEqual([entry]);
  });

  it('passes over a piece written wrongly, or naming a file outside its folder', () => {
    const text = JSON.stringify({
      version: 1,
      pieces: [
        entry,
        { ...entry, file: '../manifest.json' },
        { ...entry, file: 'sub/000001.webm' },
        { ...entry, file: '.hidden' },
        { ...entry, userId: '' },
        { ...entry, endedAt: 500 },
        { ...entry, startedAt: 'soon' },
        'not a piece',
      ],
    });

    expect(readReplayVoiceIndex(text)).toEqual([entry]);
  });

  it('fills in what a piece leaves out that it can do without', () => {
    const text = JSON.stringify({ version: 1, pieces: [{ file: 'a.webm', userId: 'u', startedAt: 0, endedAt: 1 }] });

    expect(readReplayVoiceIndex(text)).toEqual([
      { file: 'a.webm', userId: 'u', name: '', startedAt: 0, endedAt: 1, space: '', type: '' },
    ]);
  });

  it('lists nothing for text that does not parse, or a list from a later version', () => {
    expect(readReplayVoiceIndex('{not json')).toEqual([]);
    expect(readReplayVoiceIndex('[]')).toEqual([]);
    expect(readReplayVoiceIndex(JSON.stringify({ version: 2, pieces: [entry] }))).toEqual([]);
  });
});
