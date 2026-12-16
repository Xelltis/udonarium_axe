import { buildCastMenu, type CastMove } from '@axe/application/ui/cast-context-menu';
import type { GameCharacter } from '@axe/domain/character/game-character';

describe('buildCastMenu', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key);
  const [waiting, another, playing, fixed] = ['waiting', 'another', 'playing', 'fixed'].map(
    (name) => ({ name }) as GameCharacter
  );
  const ways = new Map<GameCharacter, CastMove>([
    [waiting, 'enter'],
    [another, 'enter'],
    [playing, 'leave'],
  ]);
  const move = vi.fn();
  const menuOf = (pieces: readonly GameCharacter[]) =>
    buildCastMenu(pieces, { moveOf: (piece) => ways.get(piece) ?? null, move }, t);

  beforeEach(() => move.mockClear());

  it('offers one piece the way it may go, and nothing where it may go neither', () => {
    expect(menuOf([waiting]).map(({ name }) => name)).toEqual(['feature.castPlace.menu.enter']);
    expect(menuOf([playing]).map(({ name }) => name)).toEqual(['feature.castPlace.menu.leave']);
    expect(menuOf([fixed])).toEqual([]);
  });

  it('offers several each way with how many it takes, and takes those alone', () => {
    const menu = menuOf([waiting, another, playing, fixed]);

    expect(menu.map(({ name }) => name)).toEqual([
      'feature.castPlace.menu.enterAll:{"count":2}',
      'feature.castPlace.menu.leaveAll:{"count":1}',
    ]);
    menu[0].action!();
    expect(move).toHaveBeenCalledExactlyOnceWith([waiting, another], 'enter');
  });
});
