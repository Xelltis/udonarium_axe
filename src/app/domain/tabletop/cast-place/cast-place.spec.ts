import {
  benchFor,
  benchTakesOf,
  type CastBoard,
  type CastPiece,
  castPlaceOf,
  isInScene,
  isMastersBench,
  keepsCast,
} from '@axe/domain/tabletop/cast-place/cast-place';

function board(identifier: string, over: Partial<CastBoard> = {}): CastBoard {
  return { identifier, place: '', benchTakes: '', benchSeenBy: '', ...over };
}

function piece(name: string, surface?: string, isNpc = false): CastPiece {
  return { location: { name, ...(surface ? { surface } : {}) }, isNpc };
}

describe('castPlaceOf()', () => {
  it('reads a bench and a stage, and any other word as a board like any other', () => {
    expect(castPlaceOf({ place: 'bench' })).toBe('bench');
    expect(castPlaceOf({ place: 'stage' })).toBe('stage');
    expect(castPlaceOf({ place: '' })).toBeNull();
    expect(castPlaceOf({ place: 'gallery' })).toBeNull();
  });

  it('reads a board from a version that says nothing of such places as a board like any other', () => {
    expect(castPlaceOf({ place: undefined as unknown as string })).toBeNull();
  });
});

describe('isMastersBench()', () => {
  it('is so for a bench said to be the master’s, and for no other board, whatever it says', () => {
    expect(isMastersBench(board('a', { place: 'bench', benchSeenBy: 'gm' }))).toBe(true);
    expect(isMastersBench(board('a', { place: 'bench' }))).toBe(false);
    expect(isMastersBench(board('a', { place: 'stage', benchSeenBy: 'gm' }))).toBe(false);
    expect(isMastersBench(board('a', { benchSeenBy: 'gm' }))).toBe(false);
  });
});

describe('benchFor()', () => {
  const anybody = board('anybody', { place: 'bench' });
  const players = board('players', { place: 'bench', benchTakes: 'pc' });
  const masters = board('masters', { place: 'bench', benchTakes: 'npc', benchSeenBy: 'gm' });

  it('sends a piece to the bench of its own kind before one that takes anybody', () => {
    const boards = [board('plain'), anybody, players, masters];

    expect(benchFor({ isNpc: false }, boards)?.identifier).toBe('players');
    expect(benchFor({ isNpc: true }, boards)?.identifier).toBe('masters');
  });

  it('falls back on a bench that takes anybody, and on none where none takes the piece', () => {
    expect(benchFor({ isNpc: true }, [players, anybody])?.identifier).toBe('anybody');
    expect(benchFor({ isNpc: true }, [players, board('stage', { place: 'stage' })])).toBeNull();
  });

  it('takes a bench that says a kind it does not know as one for anybody', () => {
    expect(benchTakesOf({ benchTakes: 'mounts' })).toBe('any');
  });
});

describe('isInScene()', () => {
  const bench = board('bench', { place: 'bench' });
  const stage = board('stage', { place: 'stage' });
  const plain = board('plain');
  const elsewhere = board('elsewhere', { place: 'bench' });
  const boardOf = (asked: CastPiece) =>
    [bench, stage, plain, elsewhere].find((one) => one.identifier === asked.location.surface) ?? null;
  const standing = new Set<CastPiece>();
  const ground = { boardOf, isOnStage: (asked: CastPiece) => standing.has(asked) };
  const inScene = (asked: CastPiece, boards: readonly CastBoard[]) => isInScene(asked, boards, ground);

  beforeEach(() => standing.clear());

  it('counts everything out on the table but on a bench, where the table has no stage', () => {
    const boards = [bench, plain];

    expect(inScene(piece('table'), boards)).toBe(true);
    expect(inScene(piece('table', 'north-wall'), boards)).toBe(true);
    expect(inScene(piece('table', 'plain'), boards)).toBe(true);
    expect(inScene(piece('table', 'bench'), boards)).toBe(false);
  });

  it('counts only what stands on the ground of a stage of the table, where it has one', () => {
    const boards = [bench, stage, plain];
    const onStage = piece('table');
    const onWall = piece('table', 'north-wall');
    standing.add(onStage).add(onWall);

    expect(inScene(onStage, boards)).toBe(true);
    expect(inScene(onWall, boards)).toBe(false);
    expect(inScene(piece('table'), boards)).toBe(false);
    expect(inScene(piece('table', 'plain'), boards)).toBe(false);
    expect(inScene(piece('table', 'bench'), boards)).toBe(false);
  });

  it('counts what a version knowing nothing of stages put on one as on a board', () => {
    expect(inScene(piece('table', 'stage'), [stage])).toBe(true);
  });

  it('does not count a piece on the bench of another table, nor one put away, out of sight or in the graveyard', () => {
    expect(inScene(piece('table', 'elsewhere'), [plain])).toBe(false);
    for (const name of ['common', 'graveyard', 'concealed', 'peer-1']) {
      expect(inScene(piece(name), [plain])).toBe(false);
    }
  });

  it('says a table keeps such places only where one of its boards is set out for them', () => {
    expect(keepsCast([plain])).toBe(false);
    expect(keepsCast([plain, stage])).toBe(true);
  });
});
