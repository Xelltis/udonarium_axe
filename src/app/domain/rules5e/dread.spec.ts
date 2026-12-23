import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { conditionsOf, hasCondition } from '@axe/domain/rules5e/conditions';
import { isCuredBy } from '@axe/domain/rules5e/curing';
import { beholdDread, type DreadId, standDread } from '@axe/domain/rules5e/dread';
import { grant } from '@axe/domain/rules5e/harm';
import { ROUNDS_A_MINUTE, ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

type Die = readonly [face: number, sides: number];

const d20 = (face: number): Die => [face, 20];
const dice = (count: number, face: number): Die[] => Array.from({ length: count }, () => [face, 6] as const);

/** Two of a party with no fight on, neither better at a wisdom save than the die. */
function party(turn = ''): { battle: Battle; me: Fighter; pal: Fighter } {
  const battle = battleOf([
    ['me', dummy({ hp: 90 }), 1, 1],
    ['pal', dummy({ hp: 90 }), 3, 1],
  ]);
  battle.turn = turn;
  const [me, pal] = battle.fighters;
  return { battle, me, pal };
}

const stand = (battle: Battle, of: DreadId, those: Fighter[], ...faces: Die[]): Beat[] =>
  standDread(battle, of, those, { name: of, at: 7 }, rolls(...faces));

describe('something that terrifies', () => {
  it.each<[DreadId, number]>([
    ['apparition', 10],
    ['terrors', 15],
    ['nightmare-gate', 20],
  ])('frightens whoever fails a wisdom save, for a %s against %d', (of, dc) => {
    const { battle, me, pal } = party();
    const beats = stand(battle, of, [me, pal], d20(dc - 1), d20(dc));
    expect(beats.filter(({ is }) => is === 'save')).toMatchObject([
      { who: 'me', ability: 'wis', dc, made: false },
      { who: 'pal', ability: 'wis', dc, made: true },
    ]);
    expect([me, pal].map((one) => [...conditionsOf(one)])).toEqual([['frightened'], []]);
    expect([me.hp, pal.hp]).toEqual([90, 90]);
  });

  it('is at a place, and is over with a save made at the end of a turn', () => {
    const { battle, me } = party('me');
    stand(battle, 'terrors', [me], d20(3));
    expect(me.effects).toMatchObject([
      { condition: 'frightened', from: 'me', spot: 7, save: { ability: 'wis', dc: 15 } },
    ]);
    endTurn(battle, me, rolls(d20(14)));
    expect(hasCondition(me, 'frightened')).toBe(true);
    beginTurn(battle, me, rolls());
    endTurn(battle, me, rolls(d20(15)));
    expect(hasCondition(me, 'frightened')).toBe(false);
  });

  it('is shaken off so with no fight on as well, as time goes by', () => {
    const { battle, me } = party();
    stand(battle, 'apparition', [me], d20(3));
    wearBetweenFights(battle, 2, rolls(d20(2), d20(18)));
    expect(hasCondition(me, 'frightened')).toBe(false);
  });
});

describe('something that frays the mind', () => {
  it.each<[DreadId, number, number]>([
    ['strange-water', 10, 1],
    ['fiendish-idol', 15, 3],
    ['rift', 20, 9],
  ])('takes hit points of whoever stands a %s, half of them where the save comes to %d', (of, dc, count) => {
    const { battle, me, pal } = party();
    stand(battle, of, [pal], ...dice(count, 5), d20(dc));
    expect(pal.hp).toBe(90 - Math.floor((count * 5) / 2));
    expect(pal.effects).toEqual([]);
    const marks: Die[] =
      of === 'strange-water'
        ? []
        : [
            [1, 3],
            [4, 10],
          ];
    stand(battle, of, [me], ...dice(count, 5), d20(dc - 1), ...marks);
    expect(me.hp).toBe(90 - count * 5);
    expect(me.effects).toHaveLength(of === 'strange-water' ? 0 : 1);
  });

  it.each([
    [1, 'frightened'],
    [2, 'incapacitated'],
    [3, 'stunned'],
  ] as const)(
    'leaves one it is too much for in a bad way for some minutes, by a die that comes to %d %s',
    (face, condition) => {
      const { battle, me } = party();
      const beats = stand(battle, 'fiendish-idol', [me], ...dice(3, 1), d20(2), [face, 3], [4, 10]);
      expect(beats).toContainEqual(expect.objectContaining({ is: 'madness', who: 'me', kind: 'short', lasts: 4 }));
      expect(hasCondition(me, condition)).toBe(true);
      expect(me.effects[0]).toMatchObject({ mad: { kind: 'short' }, turns: 4 * ROUNDS_A_MINUTE });
      expect(me.effects[0].flees).toBeUndefined();
      wearBetweenFights(battle, 4 * ROUNDS_A_MINUTE, rolls());
      expect(me.effects).toEqual([]);
    }
  );

  it.each<[number, unknown]>([
    [1, ['str']],
    [2, ['cha']],
    [3, true],
  ])(
    'has the worst of it be worse at some or all ability checks for tens of hours, by a die that comes to %d',
    (face, checksBadly) => {
      const { battle, me } = party();
      stand(battle, 'rift', [me], ...dice(9, 1), d20(2), [face, 3], [3, 10]);
      expect(me.effects).toMatchObject([{ mad: { kind: 'long' }, boon: { checksBadly }, turns: 30 * ROUNDS_AN_HOUR }]);
    }
  );

  it('lasts till it is cured on one that was not itself yet', () => {
    const { battle, me } = party();
    stand(battle, 'rift', [me], ...dice(9, 1), d20(2), [1, 3], [3, 10]);
    const beats = stand(battle, 'rift', [me], ...dice(9, 1), d20(2), [2, 3]);
    expect(beats).toContainEqual({ is: 'madness', who: 'me', name: 'rift', kind: 'indefinite', of: 'wary' });
    const [long, forGood] = me.effects;
    expect([long.until, forGood.until, forGood.turns]).toEqual(['spell', 'cured', undefined]);
    const cures = (id: string) => [long, forGood].map((one) => isCuredBy(battle, { id }, one));
    expect(cures('lesser-restoration')).toEqual([true, false]);
    expect(cures('greater-restoration')).toEqual([true, true]);
  });

  it('is laid aside while the feelings of the one it is on are calmed', () => {
    const { battle, me } = party();
    stand(battle, 'rift', [me], ...dice(9, 1), d20(2), [1, 3], [3, 10]);
    const spell = rulesShelf('5.2.1').spellOf('calm-emotions')!;
    expect(spell.id).toBe('calm-emotions');
    grant(
      battle,
      me,
      { proofAgainst: ['charmed', 'frightened'], suspends: true, stillsMad: true },
      { name: spell.id, by: 'pal', turns: 10 },
      rolls()
    );
    expect(me.effects.some(({ mad }) => mad)).toBe(false);
    expect(me.suspended).toMatchObject([{ mad: { kind: 'long' } }]);
    wearBetweenFights(battle, 10, rolls());
    expect(me.effects).toMatchObject([{ mad: { kind: 'long' } }]);
  });
});

describe('a rift', () => {
  it('has whoever sets it off gone till the end of its next turn', () => {
    const { battle, me } = party('me');
    const beats = stand(battle, 'rift', [me], ...dice(9, 1), d20(20));
    expect(beats).toContainEqual({ is: 'gone', who: 'me' });
    expect(me.gone).toBe(true);
    endTurn(battle, me, rolls());
    expect(me.gone).toBe(true);
    battle.turn = 'me';
    beginTurn(battle, me, rolls());
    endTurn(battle, me, rolls());
    expect(me.gone).toBeUndefined();
  });

  it('is there and back with no fight on', () => {
    const { battle, me } = party();
    const beats = stand(battle, 'rift', [me], ...dice(9, 1), d20(20));
    expect(beats.map(({ is }) => is).slice(-2)).toEqual(['gone', 'back']);
    expect([me.gone, me.effects]).toEqual([undefined, []]);
  });

  it('shows itself first to all who stand it, and to nobody where there is nobody', () => {
    const battle = battleOf([
      ['a', dummy(), 0, 0],
      ['b', dummy(), 1, 0],
    ]);
    expect(beholdDread(battle, 'apparition', battle.fighters, 7, rolls([1, 20], [20, 20]))).toMatchObject([
      { is: 'beholds', who: 'a', name: 'apparition', at: 7, whom: ['a', 'b'] },
      { is: 'save', who: 'a', made: false },
      { is: 'condition', who: 'a', condition: 'frightened' },
      { is: 'save', who: 'b', made: true },
    ]);
    expect(beholdDread(battle, 'apparition', [], 7, rolls())).toEqual([]);
  });
});
