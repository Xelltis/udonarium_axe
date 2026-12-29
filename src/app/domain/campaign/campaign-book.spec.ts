import {
  type CampaignBook,
  type CampaignSession,
  campaignToHandRound,
  newCampaignBook,
  readCampaignBook,
  withNote,
  withSessionChanged,
  withSessionClosed,
} from '@axe/domain/campaign/campaign-book';

function sessionOf(id: string, playedAt: number, extra: Partial<CampaignSession> = {}): CampaignSession {
  return { id, title: id, playedAt, members: [], recap: '', memo: '', sheets: [], room: null, ...extra };
}

function bookOf(extra: Partial<CampaignBook> = {}): CampaignBook {
  return { ...newCampaignBook('b1', '霧の港', 1), ...extra };
}

describe('a campaign book', () => {
  it('puts a session closed in the order it was played, and clears what was written of it before', () => {
    const jotted = bookOf({
      now: { title: '', memo: '合言葉は月' },
      sessions: [sessionOf('s1', 10), sessionOf('s3', 30)],
    });

    const closed = withSessionClosed(jotted, sessionOf('s2', 20));

    expect(closed.sessions.map(({ id }) => id)).toEqual(['s1', 's2', 's3']);
    expect(closed.now).toEqual({ title: '', memo: '' });
    expect(withSessionChanged(closed, 's1', { playedAt: 40 }).sessions.map(({ id }) => id)).toEqual(['s2', 's3', 's1']);
  });

  it('writes a note over the one it was, and adds one that was not there', () => {
    const note = { id: 'n1', kind: 'person', name: 'ヨハン', word: '', state: 'open', secret: false } as const;
    const once = withNote(bookOf(), note);

    expect(withNote(once, { ...note, state: 'gone' }).notes).toEqual([{ ...note, state: 'gone' }]);
    expect(withNote(once, { ...note, id: 'n2' }).notes).toHaveLength(2);
  });

  it('hands round nothing the keeper wrote for themselves, no sheet and no room', () => {
    const book = bookOf({
      now: { title: '', memo: '黒幕は町長' },
      sessions: [
        sessionOf('s1', 10, {
          recap: '灯台で日誌を見つけた',
          memo: '黒幕は町長',
          sheets: [{ name: 'アキラ', numbers: { STR: 12 } }],
          room: 'r1',
        }),
      ],
      notes: [
        { id: 'n1', kind: 'person', name: 'ヨハン', word: '灯台守', state: 'open', secret: false },
        { id: 'n2', kind: 'thread', name: '黒幕は町長', word: '', state: 'open', secret: true },
      ],
    });

    const written = JSON.stringify(campaignToHandRound(book));

    expect(written).toContain('灯台で日誌を見つけた');
    expect(written).toContain('ヨハン');
    for (const kept of ['黒幕', 'STR', 'r1']) expect(written).not.toContain(kept);
  });

  it('reads back what it wrote, and leaves out what of a file it cannot make out', () => {
    const book = bookOf({
      sessions: [sessionOf('s1', 10, { sheets: [{ name: 'アキラ', numbers: { STR: 12 } }], room: 'r1' })],
      notes: [{ id: 'n1', kind: 'thread', name: '日誌', word: '', state: 'settled', secret: true }],
    });
    expect(readCampaignBook(JSON.parse(JSON.stringify(book)))).toEqual(book);

    const odd = readCampaignBook({
      id: 'b2',
      name: ' 港 ',
      sessions: [
        7,
        { id: '../x' },
        { id: 's1', title: 5, members: ['ミナ', 3], sheets: [{ name: 'A', numbers: { a: 'x', b: 2 } }] },
      ],
      notes: [
        { id: 'n', name: '' },
        { id: 'n', name: '猫', state: '?' },
      ],
    });
    expect(odd?.name).toBe('港');
    expect(odd?.sessions).toEqual([
      sessionOf('s1', 0, { title: '', members: ['ミナ'], sheets: [{ name: 'A', numbers: { b: 2 } }] }),
    ]);
    expect(odd?.notes).toEqual([{ id: 'n', kind: 'person', name: '猫', word: '', state: 'open', secret: false }]);
    for (const none of [null, [], 'book', { id: 'b' }, { name: '港' }]) expect(readCampaignBook(none)).toBeNull();
  });
});
