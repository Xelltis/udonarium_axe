import { isUnrecordedAlias, recordedSyncData } from '@axe/domain/replay/replay-unrecorded';

describe('what a recording keeps out', () => {
  it('keeps out the chō-han table altogether, and nothing else', () => {
    expect(isUnrecordedAlias('chohan-table')).toBe(true);
    expect(isUnrecordedAlias('character')).toBe(false);
    expect(isUnrecordedAlias('PeerCursor')).toBe(false);
  });

  it("keeps a seat's bet out of its cursor and leaves the rest", () => {
    const cursor = { name: 'アリス', chohanBet: '{"r":"r1"}', role: 'pl' };

    expect(recordedSyncData('PeerCursor', cursor)).toEqual({ name: 'アリス', role: 'pl' });
    expect(cursor.chohanBet).toBe('{"r":"r1"}');
  });

  it('hands back the very same data where it keeps nothing out', () => {
    const piece = { name: 'ゴブリン' };
    const cursor = { name: 'ボブ' };

    expect(recordedSyncData('character', piece)).toBe(piece);
    expect(recordedSyncData('PeerCursor', cursor)).toBe(cursor);
  });
});
