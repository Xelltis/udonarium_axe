import {
  WRITING_MARK_HOLD_MS,
  WRITING_NOTICE_KEEP_MS,
  WRITING_NOTICE_REST_MS,
  WritingNotice,
  writingNoticePeerOf,
} from '@axe/application/chat/writing-notice';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

describe('WritingNotice', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tells the room at most once a rest, each writer resting apart', () => {
    const sent: unknown[][] = [];
    const box = new WritingNotice((...notice) => sent.push(notice));
    const ai = new WritingNotice((...notice) => sent.push(notice));

    expect(box.tell('main', undefined, 'alice')).toBe(true);
    expect(box.resting).toBe(true);
    expect(box.tell('main', undefined, 'alice')).toBe(false);
    expect(ai.tell('main', undefined, 'goblin')).toBe(true);

    vi.advanceTimersByTime(WRITING_NOTICE_REST_MS - 1);
    expect(box.tell('main', 'peer-b', 'alice')).toBe(false);
    vi.advanceTimersByTime(1);
    expect(box.resting).toBe(false);
    expect(box.tell('main', 'peer-b', 'alice')).toBe(true);

    expect(sent).toEqual([
      ['main', undefined, 'alice'],
      ['main', undefined, 'goblin'],
      ['main', 'peer-b', 'alice'],
    ]);
  });

  it('keeps a writer at work shown at least twice in the while the mark holds, and no oftener', () => {
    expect(WRITING_NOTICE_KEEP_MS * 2).toBeLessThanOrEqual(WRITING_MARK_HOLD_MS);
    expect(WRITING_NOTICE_KEEP_MS).toBeGreaterThanOrEqual(WRITING_MARK_HOLD_MS / 2);
  });
});

describe('writingNoticePeerOf', () => {
  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('tells the whole room of a line to nobody in particular, the seat alone of a whisper, and nobody of one to a seat gone', () => {
    const bob = new PeerCursor();
    bob.peerId = 'peer-of-bob';
    bob.initialize();

    expect(writingNoticePeerOf('')).toBeUndefined();
    expect(writingNoticePeerOf(bob.identifier)).toBe('peer-of-bob');
    bob.destroy();
    expect(writingNoticePeerOf(bob.identifier)).toBeNull();
    expect(writingNoticePeerOf('nobody-here')).toBeNull();
  });
});
