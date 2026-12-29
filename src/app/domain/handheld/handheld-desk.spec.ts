import {
  CODE_LASTS_MS,
  type HandheldRecord,
  judgeHandheld,
  PASS_LASTS_MS,
  readRecords,
} from '@axe/domain/handheld/handheld-desk';
import { asksForHandheld, buildHandheldLink, parseHandheldLink } from '@axe/domain/handheld/handheld-link';
import { readChanges, withChange } from '@axe/domain/handheld/held-changes';

const record = (more: Partial<HandheldRecord> = {}): HandheldRecord => ({
  code: 'code',
  way: 'screen',
  name: '',
  pieces: [],
  madeAt: 0,
  pass: '',
  userId: '',
  ...more,
});

describe('letting a phone in by a code', () => {
  it('lets in the first that reads it, and that one alone from then on', () => {
    const first = judgeHandheld([record()], { code: 'code', pass: 'mine' }, 1000);
    if (!first.isLetIn) throw new Error('was turned away');
    expect(judgeHandheld(first.records, { code: 'code', pass: 'mine' }, 2000).isLetIn).toBe(true);
    expect(judgeHandheld(first.records, { code: 'code', pass: 'another' }, 2000)).toEqual({
      isLetIn: false,
      reason: 'used',
    });
  });

  it('is good for a while where nobody has read it, and for a night to the phone that has', () => {
    expect(judgeHandheld([record()], { code: 'code', pass: 'mine' }, CODE_LASTS_MS).isLetIn).toBe(false);
    const read = [record({ pass: 'mine' })];
    expect(judgeHandheld(read, { code: 'code', pass: 'mine' }, PASS_LASTS_MS - 1).isLetIn).toBe(true);
    expect(judgeHandheld(read, { code: 'code', pass: 'mine' }, PASS_LASTS_MS).isLetIn).toBe(false);
  });

  it('knows nothing of a code it never handed out, or of a phone that gives no word of its own', () => {
    expect(judgeHandheld([record()], { code: 'made up', pass: 'mine' }, 0)).toEqual({
      isLetIn: false,
      reason: 'unknown',
    });
    expect(judgeHandheld([record()], { code: 'code', pass: '' }, 0)).toEqual({ isLetIn: false, reason: 'unknown' });
  });

  it('is read back as it was written down, less what is none', () => {
    const kept = record({ way: 'seat', name: 'あかり', pieces: ['a'], pass: 'mine', userId: 'u' });
    expect(readRecords(JSON.parse(JSON.stringify([kept, null, { code: 3 }, 'x'])))).toEqual([kept]);
    expect(readRecords('nothing')).toEqual([]);
  });
});

describe('the link a phone reads', () => {
  const link = {
    roomId: 'abc',
    roomName: '金曜の卓',
    roomKey: '',
    password: 'ひみつ',
    from: 'user',
    code: 'code',
    way: 'seat',
    name: 'あかり',
  } as const;

  it('says all of it, the password not in plain letters', () => {
    const written = buildHandheldLink('https://axe.example/app/?a=1#join?r=other', link);
    expect(written.startsWith('https://axe.example/app/?a=1#hand?')).toBe(true);
    expect(decodeURIComponent(written)).not.toContain('ひみつ');
    expect(parseHandheldLink(new URL(written).hash)).toEqual(link);
    const own = { ...link, way: 'screen', name: '', password: '' } as const;
    expect(parseHandheldLink(new URL(buildHandheldLink('https://axe.example/', own)).hash)).toEqual(own);
  });

  it('is told from others, and is none where something of it is missing', () => {
    expect(asksForHandheld('#hand?r=a')).toBe(true);
    expect(parseHandheldLink('#hand?r=a&n=b&f=c')).toBeNull();
    expect(asksForHandheld('#handle')).toBe(false);
  });
});

describe('what is pressed out of touch', () => {
  it('comes to one change of each number, and to none where it evens out', () => {
    const pressed = [1, 1, -5].reduce((changes, by) => withChange(changes, 'hp', by), withChange([], 'mp', 2));
    expect(pressed).toEqual([
      { element: 'mp', by: 2 },
      { element: 'hp', by: -3 },
    ]);
    expect(withChange(pressed, 'hp', 3)).toEqual([{ element: 'mp', by: 2 }]);
    expect(readChanges([...pressed, { element: 'x', by: 'y' }, null, { element: 'z', by: 0 }])).toEqual(pressed);
  });
});
