import { castGroundMark, gatheredNames } from '@axe/domain/tabletop/cast-place/cast-notice';

type Place = Parameters<typeof castGroundMark>[1][number];

const placeOf = (identifier: string, place: string, x = 0): Place => ({
  identifier,
  place,
  benchTakes: '',
  benchSeenBy: '',
  location: { x, y: 0 },
  width: 6,
  height: 3,
  rotate: 0,
  posZ: 0,
});
const table = { identifier: 'table', gridSize: 50 };

describe('castGroundMark()', () => {
  it('is empty with no table or no place for characters on it', () => {
    expect(castGroundMark(null, [placeOf('a', 'stage')])).toBe('');
    expect(castGroundMark(table, [])).toBe('');
  });

  it('changes as a stage is moved, and as the table or the size of its cells does', () => {
    const mark = castGroundMark(table, [placeOf('a', 'stage')]);
    expect(castGroundMark(table, [placeOf('a', 'stage', 50)])).not.toBe(mark);
    expect(castGroundMark({ ...table, identifier: 'other' }, [placeOf('a', 'stage')])).not.toBe(mark);
    expect(castGroundMark({ ...table, gridSize: 60 }, [placeOf('a', 'stage')])).not.toBe(mark);
  });

  it('stays as a bench is moved, as who waits on one goes with it, and in whatever order the places come', () => {
    const mark = castGroundMark(table, [placeOf('a', 'stage'), placeOf('b', 'bench')]);
    expect(castGroundMark(table, [placeOf('b', 'bench', 100), placeOf('a', 'stage')])).toBe(mark);
    expect(castGroundMark(table, [placeOf('a', 'stage')])).not.toBe(mark);
  });
});

describe('gatheredNames()', () => {
  it('says each name once in the order given, with how many go by it', () => {
    expect(gatheredNames(['アキラ', 'ゴブリン', 'ミナ', 'ゴブリン'])).toBe('アキラ、ゴブリン×2、ミナ');
  });
});
