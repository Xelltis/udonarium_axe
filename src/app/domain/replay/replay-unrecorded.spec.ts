import { isUnrecordedAlias, recordedSyncData } from '@axe/domain/replay/replay-unrecorded';

describe('what a recording keeps out', () => {
  it('keeps out the tables of the minigames altogether, and nothing else', () => {
    expect(isUnrecordedAlias('chohan-table')).toBe(true);
    expect(isUnrecordedAlias('sicbo-table')).toBe(true);
    expect(isUnrecordedAlias('safety-line')).toBe(true);
    expect(isUnrecordedAlias('character')).toBe(false);
    expect(isUnrecordedAlias('PeerCursor')).toBe(false);
  });

  it("keeps a seat's bets out of its cursor and leaves the rest", () => {
    const cursor = { name: 'アリス', chohanBet: '{"r":"r1"}', sicboBets: '{"r":"r2"}', role: 'pl' };

    expect(recordedSyncData('PeerCursor', cursor)).toEqual({ name: 'アリス', role: 'pl' });
    expect(cursor.chohanBet).toBe('{"r":"r1"}');
  });

  it('keeps where a seat stands in the voice call out of its cursor', () => {
    const cursor = {
      name: 'アリス',
      voice: 'on',
      voiceTrack: 'session/track',
      voiceSpeakAs: 'character-17',
      voiceCharacter: 'character-17',
      voiceRecording: true,
      role: 'pl',
    };

    expect(recordedSyncData('PeerCursor', cursor)).toEqual({ name: 'アリス', role: 'pl' });
  });

  it('hands back the very same data where it keeps nothing out', () => {
    const piece = { name: 'ゴブリン' };
    const cursor = { name: 'ボブ' };

    expect(recordedSyncData('character', piece)).toBe(piece);
    expect(recordedSyncData('PeerCursor', cursor)).toBe(cursor);
  });
});
