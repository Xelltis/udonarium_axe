import { WRITING_NOTICE_REST_MS, WritingNotice } from '@axe/application/chat/writing-notice';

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
});
