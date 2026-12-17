import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { fightSidesOf } from '@axe/application/adventure/fight-sides';
import { RulesWords } from '@axe/application/adventure/rules-words';

type Board = Pick<AdventureBoard, 'cast' | 'words'>;
type Cast = { mark: string; creature?: string; xp?: number; picture?: string; hideName?: boolean };

/** A floor with the party, who belong to no band, and some foes on it. */
function boardOf(heroes: string[], foes: Cast[]): Board {
  const one = (
    { mark, creature = mark, xp = 25, picture = `${creature}.webp`, hideName = false }: Cast,
    band: object | null
  ) => ({
    mark,
    piece: { name: mark, hideName, imageFile: { isEmpty: picture === '', url: picture } },
    band,
    fighter: { creature: { id: creature, name: `The ${creature}`, xp } },
  });
  const cast = [...heroes.map((mark) => one({ mark }, null)), ...foes.map((foe) => one(foe, {}))];
  return { cast: cast as unknown as Board['cast'], words: new RulesWords((key) => key, null) };
}

const everybody = () => true;

describe('who meets whom as a fight begins', () => {
  it('shows the party as they go about, and the foes by kind, the mightiest first', () => {
    const board = boardOf(
      ['ann', 'bob'],
      [
        { mark: 'f1', creature: 'kobold' },
        { mark: 'f2', creature: 'chimera', xp: 2300 },
        { mark: 'f3', creature: 'kobold' },
      ]
    );
    expect(fightSidesOf(board, { order: ['f1', 'bob', 'f3', 'f2', 'ann'] }, everybody)).toEqual({
      heroes: ['ann.webp', 'bob.webp'],
      foes: [
        { name: 'The chimera', picture: 'chimera.webp', count: 1 },
        { name: 'The kobold', picture: 'kobold.webp', count: 2 },
      ],
    });
  });

  it('leaves out who is not in the fight, and the foes the party do not see', () => {
    const board = boardOf(['ann', 'bob'], [{ mark: 'near' }, { mark: 'unseen' }, { mark: 'far' }]);
    const { heroes, foes } = fightSidesOf(board, { order: ['ann', 'near', 'unseen'] }, (mark) => mark !== 'unseen');
    expect(heroes).toEqual(['ann.webp']);
    expect(foes.map(({ name }) => name)).toEqual(['The near']);
  });

  it('does not tell the name of one whose name is kept back, nor show a picture that is not at hand', () => {
    const board = boardOf(['ann'], [{ mark: 'lich', hideName: true, picture: '' }]);
    expect(fightSidesOf(board, { order: ['ann', 'lich'] }, everybody).foes).toEqual([
      { name: '？？？', picture: '', count: 1 },
    ]);
  });
});
