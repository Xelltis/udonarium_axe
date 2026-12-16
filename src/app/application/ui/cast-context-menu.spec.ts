import { buildCastMenu, type CastMove } from '@axe/application/ui/cast-context-menu';
import type { GameCharacter } from '@axe/domain/character/game-character';

describe('buildCastMenu', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key);
  const [waiting, aside, playing, fixed] = ['waiting', 'aside', 'playing', 'fixed'].map(
    (name) => ({ name }) as GameCharacter
  );
  const ways = new Map<GameCharacter, CastMove[]>([
    [waiting, ['enter']],
    [aside, ['enter', 'leave']],
    [playing, ['leave']],
  ]);
  const move = vi.fn();
  const menuOf = (pieces: readonly GameCharacter[]) =>
    buildCastMenu(pieces, { movesOf: (piece) => ways.get(piece) ?? [], move }, t);

  beforeEach(() => move.mockClear());

  it('offers one piece each way it may go, and nothing where it may go neither', () => {
    expect(menuOf([waiting]).map(({ name }) => name)).toEqual(['feature.castPlace.menu.enter']);
    expect(menuOf([playing]).map(({ name }) => name)).toEqual(['feature.castPlace.menu.leave']);
    expect(menuOf([aside]).map(({ name }) => name)).toEqual([
      'feature.castPlace.menu.enter',
      'feature.castPlace.menu.leave',
    ]);
    expect(menuOf([fixed])).toEqual([]);
  });

  it('offers several each way with how many it takes, and takes those alone', () => {
    const menu = menuOf([waiting, aside, playing, fixed]);

    expect(menu.map(({ name }) => name)).toEqual([
      'feature.castPlace.menu.enterAll:{"count":2}',
      'feature.castPlace.menu.leaveAll:{"count":2}',
    ]);
    menu[0].action!();
    expect(move).toHaveBeenCalledExactlyOnceWith([waiting, aside], 'enter');
  });
});
