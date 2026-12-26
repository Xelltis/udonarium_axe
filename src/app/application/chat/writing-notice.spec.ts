import {
  WRITING_MARK_HOLD_MS,
  WRITING_NOTICE_KEEP_MS,
  WRITING_NOTICE_REST_MS,
  WritingNotice,
  writingNoticePeersOf,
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
    expect(box.tell('main', ['peer-b', 'peer-c'], 'alice')).toBe(false);
    vi.advanceTimersByTime(1);
    expect(box.resting).toBe(false);
    expect(box.tell('main', ['peer-b', 'peer-c'], 'alice')).toBe(true);

    expect(sent).toEqual([
      ['main', undefined, 'alice'],
      ['main', undefined, 'goblin'],
      ['main', 'peer-b', 'alice'],
      ['main', 'peer-c', 'alice'],
    ]);
  });

  it('sends nothing, and does not rest, where there is nobody to tell', () => {
    const sent: unknown[][] = [];
    const box = new WritingNotice((...notice) => sent.push(notice));

    expect(box.tell('main', [], 'alice')).toBe(false);
    expect(box.resting).toBe(false);
    expect(sent).toEqual([]);
  });

  it('keeps a writer at work shown at least twice in the while the mark holds, and no oftener', () => {
    expect(WRITING_NOTICE_KEEP_MS * 2).toBeLessThanOrEqual(WRITING_MARK_HOLD_MS);
    expect(WRITING_NOTICE_KEEP_MS).toBeGreaterThanOrEqual(WRITING_MARK_HOLD_MS / 2);
  });
});

describe('writingNoticePeersOf', () => {
  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('tells the whole room of a line to nobody in particular, and of a whisper the seats it is to that are here', () => {
    const seat = (peerId: string) => {
      const cursor = new PeerCursor();
      cursor.peerId = peerId;
      cursor.initialize();
      return cursor;
    };
    const bob = seat('peer-of-bob');
    const carol = seat('peer-of-carol');

    expect(writingNoticePeersOf('')).toBeUndefined();
    expect(writingNoticePeersOf(bob.identifier)).toEqual(['peer-of-bob']);
    expect(writingNoticePeersOf(`${bob.identifier} ${carol.identifier}`)).toEqual(['peer-of-bob', 'peer-of-carol']);
    bob.destroy();
    expect(writingNoticePeersOf(`${bob.identifier} ${carol.identifier}`)).toEqual(['peer-of-carol']);
    expect(writingNoticePeersOf(bob.identifier)).toEqual([]);
    expect(writingNoticePeersOf('nobody-here')).toEqual([]);
  });
});
