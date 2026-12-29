import { readYokiLink, writeYokiLink } from '@axe/domain/yoki/yoki-link';
import { readYokiSession } from '@axe/domain/yoki/yoki-session';

const handed = {
  type: 'yoki:session',
  v: 1,
  nonce: 'abc',
  group: { name: '金曜の卓', url: 'https://yoki.example/g/1' },
  session: {
    id: 'S012',
    name: '霧の館',
    system: 'CoC7',
    date: '2027-01-10',
    start: '21:00',
    end: '24:00',
    zone: 'Asia/Tokyo',
    gms: ['しん'],
    members: ['あかり', 'ゆう', ''],
    watch: [],
  },
  slots: [
    { pos: 1, label: '探偵', summary: '館に招かれた。', secret: '依頼人は姉だ。', assigned: 'あかり' },
    { pos: 2, label: '', summary: '', secret: '', assigned: '' },
  ],
  sheets: [
    { member: 'あかり', pc: '三島', url: 'https://charasheet.vampire-blood.net/123' },
    { member: 'ゆう', pc: '牧野', url: 'javascript:alert(1)' },
  ],
};

describe('a session handed over by Yoki', () => {
  it('is read as it was handed, its hour by the zone it was written in', () => {
    const session = readYokiSession(handed)!;
    expect(session).toMatchObject({ id: 'S012', name: '霧の館', groupUrl: 'https://yoki.example/g/1', end: '24:00' });
    expect(new Date(session.at!).toISOString()).toBe('2027-01-10T12:00:00.000Z');
    expect(session.members).toEqual(['あかり', 'ゆう']);
    expect(session.slots).toEqual([handed.slots[0]]);
    expect(session.sheets).toEqual([handed.sheets[0]]);
  });

  it('has no hour where the day or the time is not settled', () => {
    for (const change of [{ date: '' }, { start: '' }, { date: '2027-13-40' }, { start: 21 }]) {
      expect(readYokiSession({ ...handed, session: { ...handed.session, ...change } })?.at).toBeNull();
    }
  });

  it('cuts what is too long and leaves out what is nothing of the kind', () => {
    const session = readYokiSession({
      session: { name: 'x'.repeat(5000), members: 'everybody' },
      slots: Array.from({ length: 40 }, () => ({ label: 'a', secret: 's'.repeat(20_000), assigned: {} })),
      sheets: [null, 3, { url: 'https://a.example' }],
    })!;
    expect(session.name).toHaveLength(100);
    expect(session.members).toEqual([]);
    expect(session.slots).toHaveLength(12);
    expect(session.slots[0]).toMatchObject({ pos: 0, assigned: '' });
    expect(session.slots[0].secret).toHaveLength(8000);
    expect(session.sheets).toEqual([{ member: '', pc: '', url: 'https://a.example' }]);
  });

  it('is none where nothing says which it is', () => {
    for (const other of [null, 'text', [], {}, { session: { id: 3 } }]) expect(readYokiSession(other)).toBeNull();
  });
});

describe('what a room remembers of its session', () => {
  const link = {
    id: 'S012',
    name: '霧の館',
    url: 'https://yoki.example/g/1',
    room: '',
    made: [{ url: 'u', name: '三島' }],
  };

  it('is read back as it was written', () => {
    expect(readYokiLink(writeYokiLink(link))).toEqual(link);
  });

  it('is none for what was not written so, and opens nothing but a page', () => {
    for (const other of ['', '{', '[]', 'null', undefined]) expect(readYokiLink(other)).toBeNull();
    expect(readYokiLink(JSON.stringify({ ...link, url: 'javascript:alert(1)', made: [null, { name: 'x' }] }))).toEqual({
      ...link,
      url: '',
      made: [],
    });
  });
});
